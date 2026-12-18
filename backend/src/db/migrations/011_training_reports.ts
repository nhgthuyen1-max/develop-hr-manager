import { Kysely, Migration, sql } from 'kysely';
import { FOREIGN_CONTENTS } from '../../modules/training-reports/constants';
import { ensureDefaultReportConfig, ensureNewTrainingTypes } from '../../modules/training-reports/defaults';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ','now')`;
const quoted = (values: readonly string[]): string => values.map((v) => `'${v}'`).join(',');

/**
 * Báo cáo đào tạo (PLAN-EXCEL-DAO-TAO mục 3.1): 4 cột mới của lớp (`ALTER TABLE ADD COLUMN`, dữ liệu cũ để trống),
 * bảng cấu hình báo cáo 1 dòng, 5 loại hình mới (Bồi dưỡng, ANQP đối tượng 2/3/4, Bồi dưỡng theo tiêu chuẩn CDNN) và cấu hình mặc định.
 */
const STATEMENTS: string[] = [
  `ALTER TABLE training_courses ADD COLUMN scope TEXT CHECK (scope IS NULL OR scope IN ('DOMESTIC','FOREIGN'))`,
  `ALTER TABLE training_courses ADD COLUMN foreign_content TEXT CHECK (foreign_content IS NULL OR foreign_content IN (${quoted(FOREIGN_CONTENTS)}))`,
  `ALTER TABLE training_courses ADD COLUMN cost_other INTEGER CHECK (cost_other IS NULL OR cost_other >= 0)`,
  `ALTER TABLE training_courses ADD COLUMN note TEXT`,
  `CREATE TABLE training_report_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    updated_by INTEGER REFERENCES users(id),
    updated_at TEXT NOT NULL DEFAULT (${NOW})
  )`,
];

export const migration011TrainingReports: Migration = {
  async up(db: Kysely<unknown>) {
    await db.transaction().execute(async (tx) => {
      for (const statement of STATEMENTS) await sql.raw(statement).execute(tx);
      const executor = tx as unknown as Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      await ensureDefaultReportConfig(executor, await ensureNewTrainingTypes(executor));
    });
  },
};
