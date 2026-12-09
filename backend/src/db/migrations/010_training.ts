import { Kysely, Migration, sql } from 'kysely';
import { runTrainingConversion } from '../../conversions/training-from-records';
import { normalize } from '../../lib/normalize';
import { LOOKUP_TYPES } from '../../modules/lookups/types';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ','now')`;

const AUDIT_COLUMNS = `
  created_at TEXT NOT NULL DEFAULT (${NOW}),
  created_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (${NOW}),
  updated_by INTEGER REFERENCES users(id),
  deleted_at TEXT,
  deleted_by INTEGER REFERENCES users(id)`;

const IMPORT_JOB_COLUMNS = `id, uuid, user_id, target, function_id, catalog_id, mode, duplicate_policy, original_name, size, status,
  total_rows, valid_rows, error_rows, duplicate_rows, created_count, updated_count, unchanged_count, skipped_count, definition_hash,
  backup_id, backup_path, pre_fingerprint, failed_row, rollback_method, message, created_at, expires_at, commit_started_at,
  committed_at, finished_at`;

const TRAINING_CATALOG_CODE = 'LOAI_HINH_DAO_TAO';
const TRAINING_CATALOG_NAME = 'Loại hình đào tạo';
const SYSTEM_NAME_SUFFIX = ' (hệ thống)';

/** 4 mục cố định của danh mục "Loại hình đào tạo" (DT-US2). */
const TRAINING_TYPE_ITEMS = [
  { code: 'CHUYEN_MON', name: 'Đào tạo chuyên môn', sortOrder: 10 },
  { code: 'LY_LUAN_CHINH_TRI', name: 'Lý luận chính trị', sortOrder: 20 },
  { code: 'CHUNG_CHI_QUAN_LY', name: 'Chứng chỉ quản lý', sortOrder: 30 },
  { code: 'CHUNG_CHI_KHAC', name: 'Chứng chỉ khác', sortOrder: 40 },
] as const;

/**
 * Đào tạo, bồi dưỡng (PLAN-DAO-TAO mục 3): bảng `training_courses`, `training_link_config`, dựng lại `import_jobs`
 * (CHECK `target` nhận `TRAINING`, cột `training_type`; cách của 009: chép sang bảng tạm → xóa → tạo lại → chép về, FK hoãn đến COMMIT)
 * danh mục hệ thống "Loại hình đào tạo" + 4 mục cố định, rồi chuyển bản ghi cũ thành lớp (`TRAINING_FROM_RECORDS_V1`, cùng transaction).
 */
const STATEMENTS: string[] = [
  `CREATE TABLE training_courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id),
    type_item_id INTEGER NOT NULL REFERENCES lookup_items(id),
    class_name TEXT NOT NULL,
    start_date TEXT,
    end_date TEXT,
    school_name TEXT,
    cost INTEGER CHECK (cost IS NULL OR cost >= 0),
    dossier_date TEXT,
    completed INTEGER NOT NULL DEFAULT 1 CHECK (completed IN (0,1)),
    link_data TEXT NOT NULL DEFAULT '{}',
    linked_record_id INTEGER REFERENCES function_records(id),
    link_status TEXT NOT NULL DEFAULT 'NO_LINK' CHECK (link_status IN ('LINKED','NOT_COMPLETED','NO_LINK')),
    search_text TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS},
    CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
  )`,
  `CREATE UNIQUE INDEX ux_training_courses_linked_record ON training_courses(linked_record_id) WHERE linked_record_id IS NOT NULL`,
  `CREATE INDEX ix_training_courses_employee_type ON training_courses(employee_id, type_item_id)`,
  `CREATE INDEX ix_training_courses_type ON training_courses(type_item_id)`,
  `CREATE INDEX ix_training_courses_start ON training_courses(start_date)`,
  `CREATE INDEX ix_training_courses_deleted ON training_courses(deleted_at)`,

  `CREATE TABLE training_link_config (
    type_code TEXT PRIMARY KEY CHECK (type_code IN ('CHUYEN_MON','LY_LUAN_CHINH_TRI','CHUNG_CHI_QUAN_LY')),
    field_map TEXT NOT NULL DEFAULT '{}',
    updated_by INTEGER REFERENCES users(id),
    updated_at TEXT NOT NULL DEFAULT (${NOW})
  )`,

  `CREATE TABLE import_jobs_backup AS SELECT ${IMPORT_JOB_COLUMNS} FROM import_jobs`,
  `DROP TABLE import_jobs`,
  `CREATE TABLE import_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    target TEXT NOT NULL CHECK (target IN ('EMPLOYEE','FUNCTION_RECORD','CATALOG','TRAINING')),
    function_id INTEGER REFERENCES functions(id),
    catalog_id INTEGER REFERENCES lookup_catalogs(id),
    training_type TEXT,
    mode TEXT NOT NULL DEFAULT 'CREATE' CHECK (mode IN ('CREATE','UPDATE','UPSERT')),
    duplicate_policy TEXT NOT NULL DEFAULT 'SKIP' CHECK (duplicate_policy IN ('SKIP','ALLOW')),
    original_name TEXT NOT NULL,
    size INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'VALIDATED' CHECK (status IN
      ('VALIDATED','COMMITTING','COMMITTED','ROLLED_BACK','FAILED','RESTORE_FAILED','EXPIRED')),
    total_rows INTEGER NOT NULL DEFAULT 0,
    valid_rows INTEGER NOT NULL DEFAULT 0,
    error_rows INTEGER NOT NULL DEFAULT 0,
    duplicate_rows INTEGER NOT NULL DEFAULT 0,
    created_count INTEGER NOT NULL DEFAULT 0,
    updated_count INTEGER NOT NULL DEFAULT 0,
    unchanged_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    definition_hash TEXT,
    backup_id TEXT,
    backup_path TEXT,
    pre_fingerprint TEXT,
    failed_row INTEGER,
    rollback_method TEXT CHECK (rollback_method IN ('TRANSACTION','SNAPSHOT')),
    message TEXT,
    created_at TEXT NOT NULL DEFAULT (${NOW}),
    expires_at TEXT NOT NULL,
    commit_started_at TEXT,
    committed_at TEXT,
    finished_at TEXT
  )`,
  `INSERT INTO import_jobs (${IMPORT_JOB_COLUMNS}) SELECT ${IMPORT_JOB_COLUMNS} FROM import_jobs_backup`,
  `DROP TABLE import_jobs_backup`,
  `CREATE INDEX ix_import_jobs_user_created ON import_jobs(user_id, created_at)`,
  `CREATE INDEX ix_import_jobs_created ON import_jobs(created_at)`,
  `CREATE INDEX ix_import_jobs_status ON import_jobs(status)`,
];

interface CatalogRow { id: number; code: string; name: string; is_system: number; origin: string }

/** Tên danh mục chưa bị chiếm (không dấu, không phân biệt hoa/thường, kể cả danh mục đã xóa): trùng → thêm hậu tố " (hệ thống)". */
function freeCatalogName(existing: CatalogRow[]): string {
  const taken = new Set(existing.map((c) => normalize(c.name)));
  return taken.has(normalize(TRAINING_CATALOG_NAME)) ? `${TRAINING_CATALOG_NAME}${SYSTEM_NAME_SUFFIX}` : TRAINING_CATALOG_NAME;
}

/** Thêm danh mục hệ thống thứ 16 (idempotent theo mã); mã đã thuộc danh mục khác → ném lỗi để migration ROLLBACK. */
async function ensureTrainingCatalog(tx: Kysely<unknown>): Promise<void> {
  const { rows } = await sql<CatalogRow>`SELECT id, code, name, is_system, origin FROM lookup_catalogs`.execute(tx);
  const sameCode = rows.find((c) => c.code === TRAINING_CATALOG_CODE);
  if (sameCode) {
    if (sameCode.is_system === 1 && sameCode.origin === 'SYSTEM') return;
    throw new Error(
      `Đã có danh mục mã "${TRAINING_CATALOG_CODE}" (tên "${sameCode.name}") không phải danh mục hệ thống. `
      + 'Hãy đổi mã danh mục đó (hoặc xóa nếu không dùng) rồi chạy lại. Migration đã ROLLBACK, CSDL giữ nguyên.',
    );
  }
  const sortOrder = (LOOKUP_TYPES.length + 1) * 10;
  await sql`
    INSERT INTO lookup_catalogs (code, name, sort_order, is_system, employee_column, origin)
    VALUES (${TRAINING_CATALOG_CODE}, ${freeCatalogName(rows)}, ${sortOrder}, 1, NULL, 'SYSTEM')`.execute(tx);
}

/** 4 mục cố định: chèn nếu chưa có mã; đã có (xóa mềm/ẩn) → khôi phục, `is_active = 1`. */
async function ensureTrainingTypeItems(tx: Kysely<unknown>): Promise<void> {
  for (const item of TRAINING_TYPE_ITEMS) {
    const existing = await sql<{ id: number }>`
      SELECT id FROM lookup_items WHERE type = ${TRAINING_CATALOG_CODE} AND code = ${item.code}`.execute(tx);
    if (existing.rows.length > 0) {
      await sql`UPDATE lookup_items SET deleted_at = NULL, deleted_by = NULL, is_active = 1 WHERE id = ${existing.rows[0].id}`.execute(tx);
      continue;
    }
    await sql`
      INSERT INTO lookup_items (type, code, name, sort_order, search_text)
      VALUES (${TRAINING_CATALOG_CODE}, ${item.code}, ${item.name}, ${item.sortOrder}, ${normalize(`${item.code} ${item.name}`)})`.execute(tx);
  }
}

export const migration010Training: Migration = {
  async up(db: Kysely<unknown>) {
    await db.transaction().execute(async (tx) => {
      await sql.raw('PRAGMA defer_foreign_keys = ON').execute(tx);
      for (const statement of STATEMENTS) await sql.raw(statement).execute(tx);
      await ensureTrainingCatalog(tx);
      await ensureTrainingTypeItems(tx);
      await runTrainingConversion(tx as unknown as Kysely<any>); // eslint-disable-line @typescript-eslint/no-explicit-any
    });
  },
};
