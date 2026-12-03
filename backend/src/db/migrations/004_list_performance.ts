import { Kysely, Migration, sql } from 'kysely';

/**
 * Chỉ mục bổ sung cho bộ lọc theo trường chức năng (đo tải B18): `EXISTS (... WHERE employee_id = ? AND field_id = ? AND v_num = ?)`
 * tra thẳng một chỉ mục thay vì duyệt mọi dòng lọc của nhân sự. Thay `ix_rfv_employee` (là tiền tố của chỉ mục mới).
 */
const STATEMENTS: string[] = [
  `DROP INDEX ix_rfv_employee`,
  `CREATE INDEX ix_rfv_employee_field ON record_filter_values(employee_id, field_id, v_num, v_date, v_text)`,
];

export const migration004ListPerformance: Migration = {
  async up(db: Kysely<unknown>) {
    for (const statement of STATEMENTS) {
      await sql.raw(statement).execute(db);
    }
  },
};
