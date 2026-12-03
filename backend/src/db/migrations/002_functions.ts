import { Kysely, Migration, sql } from 'kysely';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ','now')`;

const AUDIT_COLUMNS = `
  created_at TEXT NOT NULL DEFAULT (${NOW}),
  created_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (${NOW}),
  updated_by INTEGER REFERENCES users(id),
  deleted_at TEXT,
  deleted_by INTEGER REFERENCES users(id)`;

/** Chức năng động (PLAN 5.4.3): định nghĩa chức năng/trường/danh mục riêng, bản ghi JSON, chỉ mục lọc. */
const STATEMENTS: string[] = [
  `CREATE TABLE functions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS}
  )`,

  `CREATE TABLE function_catalogs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    function_id INTEGER NOT NULL REFERENCES functions(id),
    name TEXT NOT NULL,
    ${AUDIT_COLUMNS},
    UNIQUE (function_id, name)
  )`,

  `CREATE TABLE function_catalog_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    catalog_id INTEGER NOT NULL REFERENCES function_catalogs(id),
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS},
    UNIQUE (catalog_id, code)
  )`,

  `CREATE TABLE function_fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    function_id INTEGER NOT NULL REFERENCES functions(id),
    key TEXT NOT NULL,
    label TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('text','number','date','catalog','checkbox','file')),
    required INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    filterable INTEGER NOT NULL DEFAULT 0,
    show_in_list INTEGER NOT NULL DEFAULT 0,
    options TEXT NOT NULL DEFAULT '{}',
    ${AUDIT_COLUMNS}
  )`,
  // key duy nhất trong các trường chưa xóa (khôi phục trường trùng key → 409 ở tầng ứng dụng).
  `CREATE UNIQUE INDEX ux_function_fields_key ON function_fields(function_id, key) WHERE deleted_at IS NULL`,

  `CREATE TABLE function_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    function_id INTEGER NOT NULL REFERENCES functions(id),
    employee_id INTEGER NOT NULL REFERENCES employees(id),
    data TEXT NOT NULL DEFAULT '{}',
    search_text TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS}
  )`,
  `CREATE INDEX ix_function_records_employee ON function_records(employee_id, function_id)`,
  `CREATE INDEX ix_function_records_function ON function_records(function_id)`,

  `CREATE TABLE record_filter_values (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id INTEGER NOT NULL REFERENCES function_records(id),
    field_id INTEGER NOT NULL REFERENCES function_fields(id),
    employee_id INTEGER NOT NULL REFERENCES employees(id),
    v_text TEXT,
    v_num REAL,
    v_date TEXT
  )`,
  `CREATE INDEX ix_rfv_field_num ON record_filter_values(field_id, v_num)`,
  `CREATE INDEX ix_rfv_field_date ON record_filter_values(field_id, v_date)`,
  `CREATE INDEX ix_rfv_field_text ON record_filter_values(field_id, v_text)`,
  `CREATE INDEX ix_rfv_employee ON record_filter_values(employee_id)`,
  `CREATE INDEX ix_rfv_record ON record_filter_values(record_id)`,
];

export const migration002Functions: Migration = {
  async up(db: Kysely<unknown>) {
    for (const statement of STATEMENTS) {
      await sql.raw(statement).execute(db);
    }
  },
};
