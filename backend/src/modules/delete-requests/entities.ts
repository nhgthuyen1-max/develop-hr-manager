import { sql } from 'kysely';
import { registerSoftDeleteEntity } from '../../lib/soft-delete';

/**
 * Đối tượng đã đăng ký vào khung xóa an toàn. Giai đoạn B05 chỉ có `unit` (mẫu để kiểm thử);
 * các task B06–B13 bổ sung đầy đủ ràng buộc nghiệp vụ và đối tượng còn lại.
 */
export function registerBuiltInEntities(): void {
  registerSoftDeleteEntity({
    entity: 'unit',
    table: 'units',
    routePath: 'units',
    label: (row) => `${row.code} — ${row.name}`,
    confirmText: (row) => String(row.code),
    impact: async (tx, row) => {
      const { rows } = await sql<{ n: number }>`
        SELECT COUNT(*) AS n FROM departments WHERE unit_id = ${row.id} AND deleted_at IS NULL`.execute(tx);
      return `Đơn vị "${row.name}" có ${rows[0].n} khoa/phòng`;
    },
    auditView: (row) => ({ code: row.code, name: row.name, sortOrder: row.sort_order, isActive: row.is_active === 1 }),
  });
}
