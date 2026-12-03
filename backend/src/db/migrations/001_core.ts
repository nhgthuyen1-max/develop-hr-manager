import { Kysely, Migration, sql } from 'kysely';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ','now')`;

/** Cột audit + xóa mềm dùng chung cho bảng nghiệp vụ (PLAN 5.3). */
const AUDIT_COLUMNS = `
  created_at TEXT NOT NULL DEFAULT (${NOW}),
  created_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (${NOW}),
  updated_by INTEGER REFERENCES users(id),
  deleted_at TEXT,
  deleted_by INTEGER REFERENCES users(id)`;

const lookupRef = (column: string) => `${column} INTEGER REFERENCES lookup_items(id)`;

const STATEMENTS: string[] = [
  `CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('ADMIN','USER')),
    is_active INTEGER NOT NULL DEFAULT 1,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    created_at TEXT NOT NULL DEFAULT (${NOW}),
    updated_at TEXT NOT NULL DEFAULT (${NOW})
  )`,

  `CREATE TABLE sessions (
    sid TEXT PRIMARY KEY,
    user_id INTEGER REFERENCES users(id),
    data TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE INDEX ix_sessions_expires_at ON sessions(expires_at)`,
  `CREATE INDEX ix_sessions_user_id ON sessions(user_id)`,

  `CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id),
    action TEXT NOT NULL CHECK (action IN
      ('CREATE','UPDATE','DELETE','RESTORE','LOGIN_FAILED','BACKUP','IMPORT','IMPORT_ROLLBACK')),
    entity TEXT NOT NULL,
    entity_id INTEGER,
    employee_id INTEGER,
    before TEXT,
    after TEXT,
    created_at TEXT NOT NULL DEFAULT (${NOW})
  )`,
  `CREATE INDEX ix_audit_entity ON audit_logs(entity, entity_id)`,
  `CREATE INDEX ix_audit_employee ON audit_logs(employee_id)`,
  `CREATE INDEX ix_audit_created_at ON audit_logs(created_at)`,

  `CREATE TABLE delete_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    entity TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    confirm_text TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  )`,

  `CREATE TABLE units (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS}
  )`,

  `CREATE TABLE departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    unit_id INTEGER NOT NULL REFERENCES units(id),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS}
  )`,
  `CREATE INDEX ix_departments_unit ON departments(unit_id)`,

  `CREATE TABLE lookup_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS},
    UNIQUE (type, code)
  )`,

  `CREATE TABLE files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid TEXT NOT NULL UNIQUE,
    original_name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('PHOTO','ATTACHMENT')),
    record_id INTEGER,
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (${NOW})
  )`,

  `CREATE TABLE employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    staff_code TEXT NOT NULL CHECK (length(staff_code) BETWEEN 1 AND 20 AND staff_code = trim(staff_code)),
    code2 TEXT,
    alias TEXT,
    gender TEXT NOT NULL CHECK (gender IN ('MALE','FEMALE')),
    date_of_birth TEXT NOT NULL,
    photo_file_id INTEGER REFERENCES files(id),
    unit_id INTEGER NOT NULL REFERENCES units(id),
    department_id INTEGER NOT NULL REFERENCES departments(id),
    ${lookupRef('position_id')},
    ${lookupRef('professional_title_id')},
    employee_type_id INTEGER NOT NULL REFERENCES lookup_items(id),
    ${lookupRef('labor_type_id')},
    ${lookupRef('main_job_id')},
    official_date TEXT,
    start_date TEXT,
    status TEXT NOT NULL DEFAULT 'WORKING' CHECK (status IN ('WORKING','LEFT')),
    left_date TEXT,
    email TEXT,
    phone TEXT,
    ${lookupRef('ethnicity_id')},
    ${lookupRef('nationality_id')},
    ${lookupRef('religion_id')},
    id_number TEXT,
    id_issue_date TEXT,
    ${lookupRef('id_issue_place_id')},
    social_insurance_no TEXT,
    social_insurance_date TEXT,
    health_insurance_no TEXT,
    ${lookupRef('marital_status_id')},
    ${lookupRef('education_level_id')},
    permanent_address TEXT,
    temporary_address TEXT,
    hometown TEXT,
    birth_place TEXT,
    ${lookupRef('medical_specialty_type_id')},
    ${lookupRef('specialty_group_id')},
    ${lookupRef('state_mgmt_group_id')},
    ${lookupRef('leadership_group_id')},
    note TEXT,
    evaluation TEXT,
    search_text TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    ${AUDIT_COLUMNS}
  )`,
  // A7: UNIQUE không điều kiện deleted_at — hồ sơ đã xóa mềm vẫn giữ mã.
  `CREATE UNIQUE INDEX ux_employees_staff_code ON employees(staff_code)`,
  // CCCD: duy nhất khi có giá trị, chỉ xét hồ sơ chưa xóa.
  `CREATE UNIQUE INDEX ux_employees_id_number ON employees(id_number)
     WHERE id_number IS NOT NULL AND deleted_at IS NULL`,
  `CREATE INDEX ix_employees_search_text ON employees(search_text)`,
  `CREATE INDEX ix_employees_department ON employees(department_id)`,
  `CREATE INDEX ix_employees_unit ON employees(unit_id)`,
  `CREATE INDEX ix_employees_type ON employees(employee_type_id)`,
  `CREATE INDEX ix_employees_gender ON employees(gender)`,
  `CREATE INDEX ix_employees_status ON employees(status)`,
  `CREATE INDEX ix_employees_dob ON employees(date_of_birth)`,
  `CREATE INDEX ix_employees_deleted_at ON employees(deleted_at)`,

  `CREATE TABLE staff_code_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id),
    old_code TEXT NOT NULL UNIQUE,
    new_code TEXT NOT NULL,
    changed_by INTEGER REFERENCES users(id),
    changed_at TEXT NOT NULL DEFAULT (${NOW})
  )`,
  `CREATE INDEX ix_staff_code_history_employee ON staff_code_history(employee_id)`,
];

export const migration001Core: Migration = {
  async up(db: Kysely<unknown>) {
    for (const statement of STATEMENTS) {
      await sql.raw(statement).execute(db);
    }
  },
};
