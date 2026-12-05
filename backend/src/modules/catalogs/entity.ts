import { sql } from 'kysely';
import { conflict } from '../../lib/errors';
import { registerSoftDeleteEntity } from '../../lib/soft-delete';
import { formatCount } from '../functions/shared';
import { catalogAuditView } from './service';

/** Danh mục (định nghĩa) trong khung xóa an toàn; chặn xóa khi đang dùng và xóa vĩnh viễn thuộc DM-B07. */
export function registerLookupCatalogEntity(): void {
  registerSoftDeleteEntity({
    entity: 'lookupCatalog',
    table: 'lookup_catalogs',
    routePath: 'lookup-catalogs',
    label: (row) => `Danh mục: ${row.code} — ${row.name}`,
    confirmText: (row) => String(row.code),
    impact: async (tx, row) => {
      const { rows } = await sql<{ n: number }>`
        SELECT COUNT(*) AS n FROM lookup_items WHERE type = ${row.code} AND deleted_at IS NULL`.execute(tx);
      return `Danh mục "${row.name}" có ${formatCount(rows[0].n)} biểu ghi`;
    },
    guardDelete: (row) => {
      if (row.is_system === 1) throw conflict('Danh mục hệ thống, không xóa được');
    },
    auditView: catalogAuditView,
  });
}
