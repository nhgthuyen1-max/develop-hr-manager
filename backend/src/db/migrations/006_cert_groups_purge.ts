import { Kysely, Migration, sql } from 'kysely';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ','now')`;

const AUDIT_LOG_COLUMNS = 'id, user_id, action, entity, entity_id, employee_id, before, after, created_at, import_job_id';
const STANDARD_COLUMNS =
  'position_id, min_pro_item_id, min_political_item_id, require_lower_experience, min_lower_years, note, version, updated_at, updated_by';

/**
 * Dựng lại 3 bảng (SQLite không sửa được CHECK/cột): chép sang bảng tạm → xóa → tạo lại cùng tên → chép về.
 * `defer_foreign_keys` hoãn kiểm tra FK đến COMMIT nên việc DROP bảng đang được tham chiếu không gây lỗi.
 */
const REBUILD_STANDARDS: string[] = [
  `CREATE TABLE position_standard_certs_old AS SELECT c.position_id, c.catalog_item_id, s.cert_mode
     FROM position_standard_certs c JOIN position_standards s ON s.position_id = c.position_id`,
  `CREATE TABLE position_standards_old AS SELECT ${STANDARD_COLUMNS} FROM position_standards`,
  `DROP TABLE position_standard_certs`,
  `DROP TABLE position_standards`,
  `CREATE TABLE position_standards (
    position_id INTEGER PRIMARY KEY REFERENCES lookup_items(id),
    min_pro_item_id INTEGER REFERENCES function_catalog_items(id),
    min_political_item_id INTEGER REFERENCES function_catalog_items(id),
    require_lower_experience INTEGER NOT NULL DEFAULT 0 CHECK (require_lower_experience IN (0,1)),
    min_lower_years REAL NOT NULL DEFAULT 0 CHECK (min_lower_years >= 0),
    note TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (${NOW}),
    updated_by INTEGER REFERENCES users(id)
  )`,
  `CREATE TABLE position_standard_certs (
    position_id INTEGER NOT NULL REFERENCES position_standards(position_id),
    cert_group TEXT NOT NULL CHECK (cert_group IN ('ANY','ALL')),
    catalog_item_id INTEGER NOT NULL REFERENCES function_catalog_items(id),
    PRIMARY KEY (position_id, cert_group, catalog_item_id)
  )`,
  `INSERT INTO position_standards (${STANDARD_COLUMNS}) SELECT ${STANDARD_COLUMNS} FROM position_standards_old`,
  `INSERT INTO position_standard_certs (position_id, cert_group, catalog_item_id)
     SELECT position_id, CASE cert_mode WHEN 'ANY' THEN 'ANY' ELSE 'ALL' END, catalog_item_id
     FROM position_standard_certs_old WHERE cert_mode IN ('ANY','SPECIFIC')`,
  `DROP TABLE position_standard_certs_old`,
  `DROP TABLE position_standards_old`,
];

/** Dựng lại `audit_logs` để CHECK `action` nhận thêm `'PURGE'`; giữ id, cột `import_job_id` và các index. */
const REBUILD_AUDIT_LOGS: string[] = [
  `CREATE TABLE audit_logs_old AS SELECT ${AUDIT_LOG_COLUMNS} FROM audit_logs`,
  `DROP TABLE audit_logs`,
  `CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id),
    action TEXT NOT NULL CHECK (action IN
      ('CREATE','UPDATE','DELETE','RESTORE','LOGIN_FAILED','BACKUP','IMPORT','IMPORT_ROLLBACK','PURGE')),
    entity TEXT NOT NULL,
    entity_id INTEGER,
    employee_id INTEGER,
    before TEXT,
    after TEXT,
    created_at TEXT NOT NULL DEFAULT (${NOW}),
    import_job_id INTEGER REFERENCES import_jobs(id)
  )`,
  `INSERT INTO audit_logs (${AUDIT_LOG_COLUMNS}) SELECT ${AUDIT_LOG_COLUMNS} FROM audit_logs_old`,
  `DROP TABLE audit_logs_old`,
  `CREATE INDEX ix_audit_entity ON audit_logs(entity, entity_id)`,
  `CREATE INDEX ix_audit_employee ON audit_logs(employee_id)`,
  `CREATE INDEX ix_audit_created_at ON audit_logs(created_at)`,
  `CREATE INDEX ix_audit_import_job ON audit_logs(import_job_id)`,
];

const MGMT_CERT_CATALOG_NAME = 'chung chi';
const PRO_FUNCTION_CODE = 'trinh_do_chuyen_mon';

/** So khớp tên danh mục không dấu, không phân biệt hoa thường. */
const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').trim().toLowerCase();

/**
 * CS-Q1: trỏ nguồn MGMT_CERT sang "Trình độ chuyên môn" khi chức năng này có ĐÚNG 1 trường danh mục dùng danh mục
 * "Chứng chỉ" và chưa có tiêu chuẩn nào chọn chứng chỉ; còn lại giữ nguyên.
 */
async function repointCertSource(tx: Kysely<unknown>, hadCertStandards: boolean): Promise<void> {
  if (hadCertStandards) return;
  const fn = await sql<{ id: number }>`SELECT id FROM functions WHERE code = ${PRO_FUNCTION_CODE} AND deleted_at IS NULL`.execute(tx);
  if (fn.rows.length === 0) return;
  const fields = await sql<{ id: number; options: string }>`
    SELECT id, options FROM function_fields WHERE function_id = ${fn.rows[0].id} AND type = 'catalog' AND deleted_at IS NULL`.execute(tx);
  const catalogs = await sql<{ id: number; name: string }>`
    SELECT id, name FROM function_catalogs WHERE function_id = ${fn.rows[0].id} AND deleted_at IS NULL`.execute(tx);
  const certCatalogIds = new Set(catalogs.rows.filter((c) => fold(c.name) === MGMT_CERT_CATALOG_NAME).map((c) => c.id));
  const matches = fields.rows.filter((f) => certCatalogIds.has((JSON.parse(f.options) as { catalogId?: number }).catalogId as number));
  if (matches.length !== 1) return;
  await sql`
    INSERT INTO criteria_sources (criterion, function_id, field_id, field_map) VALUES ('MGMT_CERT', ${fn.rows[0].id}, ${matches[0].id}, NULL)
    ON CONFLICT (criterion) DO UPDATE SET function_id = excluded.function_id, field_id = excluded.field_id, field_map = NULL,
      updated_at = ${new Date().toISOString()}`.execute(tx);
}

export const migration006CertGroupsPurge: Migration = {
  async up(db: Kysely<unknown>) {
    await db.transaction().execute(async (tx) => {
      await sql.raw('PRAGMA defer_foreign_keys = ON').execute(tx);
      const certs = await sql<{ n: number }>`SELECT COUNT(*) AS n FROM position_standard_certs`.execute(tx);
      for (const statement of [...REBUILD_STANDARDS, ...REBUILD_AUDIT_LOGS]) await sql.raw(statement).execute(tx);
      await repointCertSource(tx, Number(certs.rows[0].n) > 0);
    });
  },
};
