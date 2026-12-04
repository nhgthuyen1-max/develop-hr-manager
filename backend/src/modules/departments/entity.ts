import { sql } from 'kysely';
import { auditViewOf, countEmployeesUsing, countPlanningEntries } from '../../lib/code-list';
import { conflict } from '../../lib/errors';
import { registerSoftDeleteEntity } from '../../lib/soft-delete';

export function registerDepartmentEntity(): void {
  registerSoftDeleteEntity({
    entity: 'department',
    table: 'departments',
    routePath: 'departments',
    label: (row) => `${row.code} — ${row.name}`,
    confirmText: (row) => String(row.code),
    impact: async (tx, row) => {
      const employees = await countEmployeesUsing(tx, 'department_id', row.id);
      const planning = await countPlanningEntries(tx, 'department_id', row.id);
      return `Khoa/phòng "${row.name}" đang được ${employees} hồ sơ sử dụng, ${planning} mục quy hoạch`;
    },
    canRestore: async (tx, row) => {
      const { rows } = await sql`SELECT 1 FROM units WHERE id = ${row.unit_id} AND deleted_at IS NULL`.execute(tx);
      if (rows.length === 0) throw conflict('Đơn vị của khoa/phòng này đã bị xóa, hãy khôi phục đơn vị trước');
    },
    auditView: (row) => auditViewOf(row, { unitId: row.unit_id }),
  });
}
