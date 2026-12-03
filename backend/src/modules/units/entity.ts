import { sql } from 'kysely';
import { auditViewOf, countEmployeesUsing } from '../../lib/code-list';
import { conflict } from '../../lib/errors';
import { registerSoftDeleteEntity, Tx } from '../../lib/soft-delete';

async function countDepartments(tx: Tx, unitId: number): Promise<number> {
  const { rows } = await sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM departments WHERE unit_id = ${unitId} AND deleted_at IS NULL`.execute(tx);
  return rows[0].n;
}

export function registerUnitEntity(): void {
  registerSoftDeleteEntity({
    entity: 'unit',
    table: 'units',
    routePath: 'units',
    label: (row) => `${row.code} — ${row.name}`,
    confirmText: (row) => String(row.code),
    impact: async (tx, row) => {
      const departments = await countDepartments(tx, row.id);
      const employees = await countEmployeesUsing(tx, 'unit_id', row.id);
      return `Đơn vị "${row.name}" có ${departments} khoa/phòng. Đang được ${employees} hồ sơ sử dụng`;
    },
    onDelete: async (tx, row) => {
      const departments = await countDepartments(tx, row.id);
      if (departments > 0) {
        throw conflict(`Đơn vị còn ${departments} khoa/phòng chưa xóa, hãy xóa các khoa/phòng trước`);
      }
    },
    auditView: (row) => auditViewOf(row),
  });
}
