import { sql } from 'kysely';
import { auditViewOf, countEmployeesUsing, countPlanningEntries } from '../../lib/code-list';
import { conflict } from '../../lib/errors';
import { blockIfUsed, countOf, newOutcome } from '../../lib/purge-helpers';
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
      const groups = await countOf(tx, sql<{ n: number }>`SELECT COUNT(*) AS n FROM position_standard_group_departments WHERE department_id = ${row.id}`);
      return `Khoa/phòng "${row.name}" đang được ${employees} hồ sơ sử dụng, ${planning} mục quy hoạch, ${groups} nhóm tiêu chuẩn chức vụ`;
    },
    canRestore: async (tx, row) => {
      const { rows } = await sql`SELECT 1 FROM units WHERE id = ${row.unit_id} AND deleted_at IS NULL`.execute(tx);
      if (rows.length === 0) throw conflict('Đơn vị của khoa/phòng này đã bị xóa, hãy khôi phục đơn vị trước');
    },
    purge: async (tx, row) => {
      const employees = await countOf(tx, sql<{ n: number }>`SELECT COUNT(*) AS n FROM employees WHERE department_id = ${row.id}`);
      const planning = await countOf(tx, sql<{ n: number }>`SELECT COUNT(*) AS n FROM planning_entries WHERE department_id = ${row.id}`);
      const groups = await countOf(tx, sql<{ n: number }>`SELECT COUNT(*) AS n FROM position_standard_group_departments WHERE department_id = ${row.id}`);
      blockIfUsed(`Khoa/phòng "${row.name}"`, [[employees, 'hồ sơ nhân sự'], [planning, 'mục quy hoạch'], [groups, 'nhóm tiêu chuẩn chức vụ']]);
      return newOutcome();
    },
    auditView: (row) => auditViewOf(row, { unitId: row.unit_id }),
  });
}
