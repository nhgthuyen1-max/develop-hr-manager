import { Kysely, Migration, sql } from 'kysely';
import { applyPlanningDefaults } from '../seed/planning-defaults';
import type { Database } from '../schema';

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

/**
 * Dựng lại `function_fields` để CHECK nhận thêm `'lookup'` (SQLite không sửa được CHECK).
 * Chép sang bảng tạm → xóa → tạo lại cùng tên → chép về: giữ nguyên id, và các dòng `record_filter_values` bị coi là
 * vi phạm FK khi DROP được "hóa giải" ngay khi chèn lại (kiểm tra FK hoãn đến COMMIT nhờ `defer_foreign_keys`).
 */
const REBUILD_FUNCTION_FIELDS: string[] = [
  `CREATE TABLE function_fields_backup AS SELECT ${FUNCTION_FIELD_COLUMNS} FROM function_fields`,
  `DROP TABLE function_fields`,
  `CREATE TABLE function_fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    function_id INTEGER NOT NULL REFERENCES functions(id),
    key TEXT NOT NULL,
    label TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('text','number','date','catalog','checkbox','file','lookup')),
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
];

const STATEMENTS: string[] = [
  `ALTER TABLE lookup_items ADD COLUMN rank_level INTEGER CHECK (rank_level IS NULL OR (rank_level BETWEEN 1 AND 20))`,
  ...REBUILD_FUNCTION_FIELDS,

  `CREATE TABLE data_conversions (
    name TEXT PRIMARY KEY,
    status TEXT NOT NULL CHECK (status IN ('DONE','SKIPPED','NOT_NEEDED','FAILED')),
    details TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (${NOW}),
    updated_at TEXT NOT NULL DEFAULT (${NOW})
  )`,

  `CREATE TABLE library_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid TEXT NOT NULL UNIQUE,
    original_name TEXT NOT NULL,
    display_name TEXT,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    search_text TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS}
  )`,
  `CREATE UNIQUE INDEX ux_library_files_sha256 ON library_files(sha256) WHERE deleted_at IS NULL`,

  `CREATE TABLE criteria_sources (
    criterion TEXT PRIMARY KEY CHECK (criterion IN ('PRO','POLITICAL','MGMT_CERT','EXPERIENCE')),
    function_id INTEGER NOT NULL REFERENCES functions(id),
    field_id INTEGER REFERENCES function_fields(id),
    field_map TEXT,
    updated_at TEXT NOT NULL DEFAULT (${NOW}),
    updated_by INTEGER REFERENCES users(id)
  )`,

  `CREATE TABLE criteria_item_ranks (
    criterion TEXT NOT NULL CHECK (criterion IN ('PRO','POLITICAL','MGMT_CERT')),
    catalog_item_id INTEGER NOT NULL REFERENCES function_catalog_items(id),
    rank_value INTEGER NOT NULL CHECK (rank_value BETWEEN 1 AND 20),
    PRIMARY KEY (criterion, catalog_item_id)
  )`,

  `CREATE TABLE position_standards (
    position_id INTEGER PRIMARY KEY REFERENCES lookup_items(id),
    min_pro_item_id INTEGER REFERENCES function_catalog_items(id),
    min_political_item_id INTEGER REFERENCES function_catalog_items(id),
    cert_mode TEXT NOT NULL DEFAULT 'NONE' CHECK (cert_mode IN ('NONE','ANY','SPECIFIC')),
    require_lower_experience INTEGER NOT NULL DEFAULT 0 CHECK (require_lower_experience IN (0,1)),
    min_lower_years REAL NOT NULL DEFAULT 0 CHECK (min_lower_years >= 0),
    note TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (${NOW}),
    updated_by INTEGER REFERENCES users(id)
  )`,

  `CREATE TABLE position_standard_certs (
    position_id INTEGER NOT NULL REFERENCES position_standards(position_id),
    catalog_item_id INTEGER NOT NULL REFERENCES function_catalog_items(id),
    PRIMARY KEY (position_id, catalog_item_id)
  )`,

  `CREATE TABLE planning_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id),
    slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 3),
    position_id INTEGER NOT NULL REFERENCES lookup_items(id),
    department_id INTEGER NOT NULL REFERENCES departments(id),
    term_start_year INTEGER NOT NULL CHECK (term_start_year BETWEEN 2000 AND 2100),
    term_end_year INTEGER NOT NULL CHECK (term_end_year BETWEEN 2000 AND 2100),
    decision_no TEXT,
    library_file_id INTEGER REFERENCES library_files(id),
    version INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS},
    CHECK (term_end_year >= term_start_year)
  )`,
  `CREATE UNIQUE INDEX ux_planning_employee_slot ON planning_entries(employee_id, slot) WHERE deleted_at IS NULL`,
  `CREATE UNIQUE INDEX ux_planning_employee_target ON planning_entries(employee_id, position_id, department_id) WHERE deleted_at IS NULL`,
  `CREATE INDEX ix_planning_position_department ON planning_entries(position_id, department_id)`,
  `CREATE INDEX ix_planning_library_file ON planning_entries(library_file_id)`,
];

export const migration005Planning: Migration = {
  async up(db: Kysely<unknown>) {
    // Một transaction: lỗi giữa chừng không để lại bảng dở; `defer_foreign_keys` chỉ có tác dụng trong transaction.
    await db.transaction().execute(async (tx) => {
      await sql.raw('PRAGMA defer_foreign_keys = ON').execute(tx);
      for (const statement of STATEMENTS) await sql.raw(statement).execute(tx);
      // DB mới tinh để seed cơ bản lo (cài mới có định nghĩa riêng); chỉ DB đã có dữ liệu mới nâng cấp tại đây.
      const hasData = await sql<{ n: number }>`SELECT (SELECT COUNT(*) FROM lookup_items) + (SELECT COUNT(*) FROM functions) AS n`.execute(tx);
      if (Number(hasData.rows[0].n) > 0) await applyPlanningDefaults(tx as unknown as Kysely<Database>);
    });
  },
};
