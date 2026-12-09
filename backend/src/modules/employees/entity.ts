import { sql } from 'kysely';
import { conflict } from '../../lib/errors';
import { addChild, affected, newOutcome, purgeRecordsWhere } from '../../lib/purge-helpers';
import { DbRow, PurgeOutcome, registerSoftDeleteEntity, Tx } from '../../lib/soft-delete';
import { auditViewOfEmployee } from './service';

/** Xóa vĩnh viễn hồ sơ: bản ghi chức năng (+ giá trị lọc, tệp), mục quy hoạch, lịch sử mã CBVC, ảnh đại diện. */
async function purgeEmployee(tx: Tx, row: DbRow): Promise<PurgeOutcome> {
  const outcome = newOutcome();
  addChild(outcome, 'trainingCourses', await affected(tx, sql`DELETE FROM training_courses WHERE employee_id = ${row.id}`));
  await purgeRecordsWhere(tx, outcome, sql`employee_id = ${row.id}`);
  addChild(outcome, 'filterValues', await affected(tx, sql`DELETE FROM record_filter_values WHERE employee_id = ${row.id}`));
  addChild(outcome, 'planningEntries', await affected(tx, sql`DELETE FROM planning_entries WHERE employee_id = ${row.id}`));
  addChild(outcome, 'staffCodeHistory', await affected(tx, sql`DELETE FROM staff_code_history WHERE employee_id = ${row.id}`));
  if (row.photo_file_id !== null) {
    const photo = (await sql<{ uuid: string }>`SELECT uuid FROM files WHERE id = ${row.photo_file_id}`.execute(tx)).rows[0];
    await sql`UPDATE employees SET photo_file_id = NULL WHERE id = ${row.id}`.execute(tx);
    addChild(outcome, 'photos', await affected(tx, sql`DELETE FROM files WHERE id = ${row.photo_file_id}`));
    if (photo) outcome.files.push({ kind: 'PHOTO', uuid: photo.uuid });
  }
  return outcome;
}

/** Hồ sơ nhân sự: xác nhận bằng cách gõ lại Mã CBVC; Mã CBVC vẫn bị giữ sau khi xóa (A7). */
export function registerEmployeeEntity(): void {
  registerSoftDeleteEntity({
    entity: 'employee',
    table: 'employees',
    routePath: 'employees',
    label: (row) => `${row.staff_code} — ${row.full_name}`,
    confirmText: (row) => String(row.staff_code),
    impact: async (tx, row) => {
      const { rows } = await sql<{ n: number }>`
        SELECT COUNT(*) AS n FROM function_records WHERE employee_id = ${row.id} AND deleted_at IS NULL`.execute(tx);
      return `Hồ sơ "${row.full_name}" (Mã CBVC ${row.staff_code}) có ${rows[0].n} bản ghi chức năng; hồ sơ và các bản ghi sẽ bị ẩn khỏi mọi danh sách và thống kê`;
    },
    canRestore: async (tx, row) => {
      if (row.id_number === null) return;
      const { rows } = await sql`
        SELECT 1 FROM employees WHERE id_number = ${row.id_number} AND deleted_at IS NULL AND id <> ${row.id}`.execute(tx);
      if (rows.length > 0) {
        const message = 'Không khôi phục được: số CCCD/CMND đã thuộc hồ sơ khác đang hoạt động';
        throw conflict(message, { idNumber: message }, 'ID_NUMBER_DUPLICATE');
      }
    },
    purge: purgeEmployee,
    auditView: auditViewOfEmployee,
    employeeId: (row) => row.id,
  });
}
