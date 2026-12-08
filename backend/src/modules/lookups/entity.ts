import { sql } from 'kysely';
import { auditViewOf, isSystemLookupRow } from '../../lib/code-list';
import { conflict } from '../../lib/errors';
import { deleteRanksOfItems, newOutcome } from '../../lib/purge-helpers';
import { DbRow, PurgeOutcome, registerSoftDeleteEntity, Tx } from '../../lib/soft-delete';
import { assertItemDeletable, describeUsageCounts, itemUsages, singleItem } from '../catalogs/usages';
import { LOOKUP_TYPES } from './types';

const typeLabel = (type: string): string => LOOKUP_TYPES.find((t) => t.type === type)?.label ?? type;

/** Chặn xóa vĩnh viễn khi hồ sơ, mục quy hoạch, tiêu chuẩn, bản ghi, biểu ghi khác hoặc nguồn tiêu chí (kể cả dòng đã xóa mềm) còn dùng biểu ghi. */
async function purgeLookup(tx: Tx, row: DbRow): Promise<PurgeOutcome> {
  const usages = await itemUsages(tx, row.type, singleItem(row.id), 'all');
  if (usages.length > 0) throw conflict(`Mục danh mục "${row.name}" đang được ${describeUsageCounts(usages)} sử dụng, không thể xóa vĩnh viễn`);
  const outcome = newOutcome();
  await deleteRanksOfItems(tx, outcome, singleItem(row.id));
  await sql`DELETE FROM catalog_item_map WHERE new_item_id = ${row.id}`.execute(tx);
  return outcome;
}

/** Biểu ghi chỉ khôi phục được khi danh mục chứa nó còn (chưa xóa). */
async function assertCatalogAlive(tx: Tx, row: DbRow): Promise<void> {
  const { rows } = await sql<DbRow>`SELECT deleted_at FROM lookup_catalogs WHERE code = ${row.type}`.execute(tx);
  if (rows.length > 0 && rows[0].deleted_at) throw conflict('Danh mục chứa biểu ghi này đã bị xóa, hãy khôi phục danh mục trước');
}

/**
 * Biểu ghi danh mục (mọi danh mục, kể cả 15 loại hệ thống); DELETE đi qua route lồng `/api/lookups/:type/:id` nên không có routePath.
 * Chặn xóa khi đang được dùng (409 `CATALOG_ITEM_IN_USE`, gợi ý Ẩn) ở bước 1.
 */
export function registerLookupEntity(): void {
  registerSoftDeleteEntity({
    entity: 'lookup',
    table: 'lookup_items',
    trashSelect: '(SELECT name FROM lookup_catalogs c WHERE c.code = t.type) AS catalog_name',
    label: (row) => `${row.catalog_name ?? typeLabel(row.type)}: ${row.code} — ${row.name}`,
    confirmText: (row) => String(row.code),
    impact: async (_tx, row) => `Mục "${row.name}" (${typeLabel(row.type)}) chưa được hồ sơ, bản ghi hay danh mục nào dùng; có thể khôi phục từ Thùng rác`,
    guardDelete: (row) => {
      if (isSystemLookupRow(row)) throw conflict('Mục hệ thống, không xóa được');
    },
    assertDeletable: assertItemDeletable,
    canRestore: assertCatalogAlive,
    purge: purgeLookup,
    auditView: (row) => auditViewOf(row, { type: row.type }),
  });
}
