import { sql } from 'kysely';
import { conflict } from '../../lib/errors';
import { registerSoftDeleteEntity } from '../../lib/soft-delete';
import { auditViewOfEmployee } from './service';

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
    auditView: auditViewOfEmployee,
    employeeId: (row) => row.id,
  });
}
