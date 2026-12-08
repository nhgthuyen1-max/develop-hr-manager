import { Kysely, Migration, sql } from 'kysely';
import { runCatalogUnify } from '../../conversions/catalog-unify';
import { normalize } from '../../lib/normalize';
import { LOOKUP_EMPLOYEE_FIELDS } from '../../modules/lookups/columns';
import { LOOKUP_TYPES } from '../../modules/lookups/types';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ','now')`;

const AUDIT_COLUMNS = `
  created_at TEXT NOT NULL DEFAULT (${NOW}),
  created_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (${NOW}),
  updated_by INTEGER REFERENCES users(id),
  deleted_at TEXT,
  deleted_by INTEGER REFERENCES users(id)`;

const FUNCTION_FIELD_COLUMNS = `id, function_id, key, label, type, required, sort_order, filterable, show_in_list, options,
  created_at, created_by, updated_at, updated_by, deleted_at, deleted_by`;

const IMPORT_JOB_COLUMNS = `id, uuid, user_id, target, function_id, mode, duplicate_policy, original_name, size, status, total_rows,
  valid_rows, error_rows, duplicate_rows, created_count, updated_count, unchanged_count, skipped_count, definition_hash, backup_id,
  backup_path, pre_fingerprint, failed_row, rollback_method, message, created_at, expires_at, commit_started_at, committed_at, finished_at`;

/**
 * Danh mục tùy biến (PLAN-DANH-MUC mục 2): bảng định nghĩa danh mục/trường, cột mới của `lookup_items`
 * (giữ nguyên bảng vì `employees` và bảng quy hoạch có FK tới nó), dựng lại `function_fields` (CHECK nhận `lookup_attr`)
 * và `import_jobs` (target `CATALOG`, cột `catalog_id`). Dựng lại theo cách của 005/006: chép sang bảng tạm → xóa → tạo lại
 * → chép về; `defer_foreign_keys` hoãn kiểm tra FK đến COMMIT.
 */
const STATEMENTS: string[] = [
  `CREATE TABLE lookup_catalogs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
    is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0,1)),
    employee_column TEXT,
    origin TEXT NOT NULL DEFAULT 'CUSTOM' CHECK (origin IN ('SYSTEM','FUNCTION','CUSTOM')),
    origin_function_id INTEGER REFERENCES functions(id),
    version INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS}
  )`,
  `CREATE INDEX ix_lookup_catalogs_active_sort ON lookup_catalogs(is_active, sort_order)`,

  `CREATE TABLE lookup_catalog_fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    catalog_id INTEGER NOT NULL REFERENCES lookup_catalogs(id),
    key TEXT NOT NULL,
    label TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('text','number','date','checkbox','lookup','lookup_attr')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    show_in_list INTEGER NOT NULL DEFAULT 0 CHECK (show_in_list IN (0,1)),
    options TEXT NOT NULL DEFAULT '{}',
    ${AUDIT_COLUMNS}
  )`,
  `CREATE UNIQUE INDEX ux_lookup_catalog_fields_key ON lookup_catalog_fields(catalog_id, key) WHERE deleted_at IS NULL`,
  `CREATE INDEX ix_lookup_catalog_fields_catalog ON lookup_catalog_fields(catalog_id)`,

  `ALTER TABLE lookup_items ADD COLUMN data TEXT NOT NULL DEFAULT '{}'`,
  `ALTER TABLE lookup_items ADD COLUMN search_text TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE lookup_items ADD COLUMN version INTEGER NOT NULL DEFAULT 1`,

  // Ánh xạ id mục danh mục riêng của chức năng → biểu ghi mới; chỉ được ghi khi chuyển đổi (DM-B02).
  `CREATE TABLE catalog_item_map (
    old_item_id INTEGER PRIMARY KEY,
    new_item_id INTEGER NOT NULL REFERENCES lookup_items(id),
    old_catalog_id INTEGER NOT NULL,
    new_catalog_id INTEGER NOT NULL REFERENCES lookup_catalogs(id)
  )`,

  `CREATE TABLE function_fields_backup AS SELECT ${FUNCTION_FIELD_COLUMNS} FROM function_fields`,
  `DROP TABLE function_fields`,
  `CREATE TABLE function_fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    function_id INTEGER NOT NULL REFERENCES functions(id),
    key TEXT NOT NULL,
    label TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('text','number','date','catalog','checkbox','file','lookup','lookup_attr')),
    required INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    filterable INTEGER NOT NULL DEFAULT 0,
    show_in_list INTEGER NOT NULL DEFAULT 0,
    options TEXT NOT NULL DEFAULT '{}',
    ${AUDIT_COLUMNS}
  )`,
  `INSERT INTO function_fields (${FUNCTION_FIELD_COLUMNS}) SELECT ${FUNCTION_FIELD_COLUMNS} FROM function_fields_backup`,
  `DROP TABLE function_fields_backup`,
  `CREATE UNIQUE INDEX ux_function_fields_key ON function_fields(function_id, key) WHERE deleted_at IS NULL`,

  `CREATE TABLE import_jobs_backup AS SELECT ${IMPORT_JOB_COLUMNS} FROM import_jobs`,
  `DROP TABLE import_jobs`,
  `CREATE TABLE import_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    target TEXT NOT NULL CHECK (target IN ('EMPLOYEE','FUNCTION_RECORD','CATALOG')),
    function_id INTEGER REFERENCES functions(id),
    catalog_id INTEGER REFERENCES lookup_catalogs(id),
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

  // 5 bảng quy hoạch lưu id mục danh mục riêng của chức năng: dựng lại; dữ liệu chép lại (đổi id qua catalog_item_map) trong
  // `runCatalogUnify`. Cột id mục KHÔNG còn FK tới function_catalog_items; chưa đặt FK tới lookup_items vì giao diện/API cũ
  // (kiểu `catalog`, đến DM-B06) vẫn ghi id mục danh mục riêng vào các cột này — DM-B06/B07 đặt FK → lookup_items.
  // Xóa theo thứ tự con → cha (FK ghép pro_majors → pro_options).
  `CREATE TABLE criteria_item_ranks_old AS SELECT * FROM criteria_item_ranks`,
  `CREATE TABLE position_standard_groups_old AS SELECT * FROM position_standard_groups`,
  `CREATE TABLE position_standard_pro_options_old AS SELECT * FROM position_standard_pro_options`,
  `CREATE TABLE position_standard_pro_majors_old AS SELECT * FROM position_standard_pro_majors`,
  `CREATE TABLE position_standard_certs_old AS SELECT * FROM position_standard_certs`,
  `DROP TABLE position_standard_certs`,
  `DROP TABLE position_standard_pro_majors`,
  `DROP TABLE position_standard_pro_options`,
  `DROP TABLE position_standard_groups`,
  `DROP TABLE criteria_item_ranks`,
  `CREATE TABLE criteria_item_ranks (
    criterion TEXT NOT NULL CHECK (criterion IN ('PRO','POLITICAL','MGMT_CERT')),
    catalog_item_id INTEGER NOT NULL,
    rank_value INTEGER NOT NULL CHECK (rank_value BETWEEN 1 AND 20),
    PRIMARY KEY (criterion, catalog_item_id)
  )`,
  `CREATE TABLE position_standard_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    position_id INTEGER NOT NULL REFERENCES lookup_items(id),
    is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    min_political_item_id INTEGER,
    require_lower_experience INTEGER NOT NULL DEFAULT 0 CHECK (require_lower_experience IN (0,1)),
    min_lower_years REAL NOT NULL DEFAULT 0 CHECK (min_lower_years >= 0),
    note TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (${NOW}),
    updated_by INTEGER REFERENCES users(id),
    UNIQUE (position_id, name)
  )`,
  `CREATE UNIQUE INDEX ux_standard_groups_default ON position_standard_groups(position_id) WHERE is_default = 1`,
  `CREATE TABLE position_standard_pro_options (
    group_id INTEGER NOT NULL REFERENCES position_standard_groups(id),
    slot INTEGER NOT NULL CHECK (slot IN (1,2)),
    min_item_id INTEGER NOT NULL,
    PRIMARY KEY (group_id, slot)
  )`,
  `CREATE TABLE position_standard_pro_majors (
    group_id INTEGER NOT NULL,
    slot INTEGER NOT NULL,
    catalog_item_id INTEGER NOT NULL,
    PRIMARY KEY (group_id, slot, catalog_item_id),
    FOREIGN KEY (group_id, slot) REFERENCES position_standard_pro_options(group_id, slot)
  )`,
  `CREATE TABLE position_standard_certs (
    group_id INTEGER NOT NULL REFERENCES position_standard_groups(id),
    cert_group TEXT NOT NULL CHECK (cert_group IN ('ANY','ALL')),
    catalog_item_id INTEGER NOT NULL,
    PRIMARY KEY (group_id, cert_group, catalog_item_id)
  )`,
];

/** Chèn 15 danh mục hệ thống (id biểu ghi `lookup_items` không đổi) và danh mục CUSTOM cho loại lạ đang có biểu ghi. */
async function seedSystemCatalogs(tx: Kysely<unknown>): Promise<void> {
  for (const [index, { type, label }] of LOOKUP_TYPES.entries()) {
    await sql`
      INSERT INTO lookup_catalogs (code, name, sort_order, is_system, employee_column, origin)
      VALUES (${type}, ${label}, ${(index + 1) * 10}, 1, ${LOOKUP_EMPLOYEE_FIELDS[type].column}, 'SYSTEM')`.execute(tx);
  }
  const known = new Set<string>(LOOKUP_TYPES.map((t) => t.type));
  const extra = await sql<{ type: string }>`SELECT DISTINCT type FROM lookup_items ORDER BY type`.execute(tx);
  let order = (LOOKUP_TYPES.length + 1) * 10;
  for (const { type } of extra.rows.filter((r) => !known.has(r.type))) {
    await sql`INSERT INTO lookup_catalogs (code, name, sort_order, origin) VALUES (${type}, ${type}, ${order}, 'CUSTOM')`.execute(tx);
    order += 10;
  }
}

/** `search_text` của biểu ghi cũ = normalize(mã + tên). */
async function buildItemSearchText(tx: Kysely<unknown>): Promise<void> {
  const items = await sql<{ id: number; code: string; name: string }>`SELECT id, code, name FROM lookup_items`.execute(tx);
  for (const item of items.rows) {
    await sql`UPDATE lookup_items SET search_text = ${normalize(`${item.code} ${item.name}`)} WHERE id = ${item.id}`.execute(tx);
  }
}

/** Chuyển đổi dữ liệu cũ; lỗi → ném lại kèm hướng dẫn (migration ROLLBACK, CSDL y nguyên). */
async function convertCatalogs(tx: Kysely<unknown>): Promise<void> {
  try {
    await runCatalogUnify(tx as Kysely<any>); // eslint-disable-line @typescript-eslint/no-explicit-any
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Chuyển đổi danh mục (CATALOG_UNIFY_V1) thất bại: ${reason}. Migration đã ROLLBACK, CSDL giữ nguyên; nếu cần hãy khôi phục bản sao lưu "premigrate" bằng restore.cmd.`, { cause: err });
  }
}

export const migration009DynamicCatalogs: Migration = {
  async up(db: Kysely<unknown>) {
    await db.transaction().execute(async (tx) => {
      await sql.raw('PRAGMA defer_foreign_keys = ON').execute(tx);
      for (const statement of STATEMENTS) await sql.raw(statement).execute(tx);
      await seedSystemCatalogs(tx);
      await buildItemSearchText(tx);
      await convertCatalogs(tx);
    });
  },
};
