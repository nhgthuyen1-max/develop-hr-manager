import { sql } from 'kysely';
import { conflict } from '../../lib/errors';
import { newOutcome, purgeRecordDependents } from '../../lib/purge-helpers';
import { DbRow, registerSoftDeleteEntity, Tx } from '../../lib/soft-delete';
import { assertRecordNotLinked } from '../training/managed';
import { recordAuditView } from './service';

export const RECORD_CONFIRM_TEXT = 'XOA';

async function oneRow(tx: Tx, query: ReturnType<typeof sql<DbRow>>): Promise<DbRow | undefined> {
  return (await query.execute(tx)).rows[0];
}

/** Bản ghi chức năng vào khung xóa an toàn (B05): gõ `XOA` để xác nhận; chỉ mục lọc được giữ, truy vấn loại bản ghi đã xóa. */
export function registerRecordEntity(): void {
  registerSoftDeleteEntity({
    entity: 'record',
    table: 'function_records',
    routePath: 'records',
    label: (row) => `Bản ghi #${row.id}`,
    confirmText: () => RECORD_CONFIRM_TEXT,
    impact: async (tx, row) => {
      const info = await oneRow(tx, sql<DbRow>`
        SELECT f.name AS function_name, e.full_name, e.staff_code FROM function_records r
        JOIN functions f ON f.id = r.function_id JOIN employees e ON e.id = r.employee_id
        WHERE r.id = ${row.id}`) as DbRow;
      return `Bản ghi "${info.function_name}" của ${info.full_name} (Mã CBVC ${info.staff_code}) sẽ bị ẩn khỏi hồ sơ, tìm kiếm và thống kê`;
    },
    assertDeletable: (tx, row) => assertRecordNotLinked(tx, row.id, 'xóa'),
    canRestore: async (tx, row) => {
      const course = await oneRow(tx, sql<DbRow>`SELECT id FROM training_courses WHERE linked_record_id = ${row.id}`);
      if (course) throw conflict('Bản ghi thuộc một lớp đào tạo đã xóa, hãy khôi phục lớp đào tạo từ Thùng rác', { trainingCourseId: course.id });
      const parents = await oneRow(tx, sql<DbRow>`
        SELECT f.deleted_at AS function_deleted, e.deleted_at AS employee_deleted FROM function_records r
        JOIN functions f ON f.id = r.function_id JOIN employees e ON e.id = r.employee_id WHERE r.id = ${row.id}`) as DbRow;
      if (parents.function_deleted) throw conflict('Chức năng chứa bản ghi đã bị xóa, hãy khôi phục chức năng trước');
      if (parents.employee_deleted) throw conflict('Hồ sơ nhân sự đã bị xóa, hãy khôi phục hồ sơ trước');
    },
    purge: async (tx, row) => {
      const outcome = newOutcome();
      await purgeRecordDependents(tx, outcome, sql`id = ${row.id}`);
      return outcome;
    },
    auditView: recordAuditView,
    employeeId: (row) => row.employee_id,
  });
}
