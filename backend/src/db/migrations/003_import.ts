import { Kysely, Migration, sql } from 'kysely';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ','now')`;

/** Nhập dữ liệu từ Excel (PLAN 5.4.4): bảng phiên nhập + cột `audit_logs.import_job_id`. */
const STATEMENTS: string[] = [
  `CREATE TABLE import_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    target TEXT NOT NULL CHECK (target IN ('EMPLOYEE','FUNCTION_RECORD')),
    function_id INTEGER REFERENCES functions(id),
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
  `CREATE INDEX ix_import_jobs_user_created ON import_jobs(user_id, created_at)`,
  `CREATE INDEX ix_import_jobs_created ON import_jobs(created_at)`,
  `CREATE INDEX ix_import_jobs_status ON import_jobs(status)`,

  // Nhật ký: action IMPORT/IMPORT_ROLLBACK đã có trong CHECK của migration 001.
  `ALTER TABLE audit_logs ADD COLUMN import_job_id INTEGER REFERENCES import_jobs(id)`,
  `CREATE INDEX ix_audit_import_job ON audit_logs(import_job_id)`,
];

export const migration003Import: Migration = {
  async up(db: Kysely<unknown>) {
    for (const statement of STATEMENTS) {
      await sql.raw(statement).execute(db);
    }
  },
};
