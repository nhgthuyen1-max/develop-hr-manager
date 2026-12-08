import { sql } from 'kysely';
import { conflict } from '../../lib/errors';
import { addChild, affected, deleteRanksOfItems, newOutcome } from '../../lib/purge-helpers';
import { DbRow, PurgeOutcome, registerSoftDeleteEntity, Tx } from '../../lib/soft-delete';
import { formatCount } from '../functions/shared';
import { catalogFieldAuditView, findFieldReferences } from './fields-service';
import { MAX_CATALOG_FIELDS } from './schemas';
import { catalogAuditView } from './service';
import { assertCatalogDeletable, catalogUsageList, capUsages, describeUsageList, itemsOfCatalog } from './usages';

const firstRow = async (tx: Tx, query: ReturnType<typeof sql<DbRow>>): Promise<DbRow | undefined> => (await query.execute(tx)).rows[0];

/** Xóa vĩnh viễn danh mục: chỉ khi không trường/nguồn nào (kể cả đã xóa mềm) trỏ tới và không biểu ghi nào còn được dùng; xóa kèm trường, biểu ghi. */
async function purgeCatalog(tx: Tx, row: DbRow): Promise<PurgeOutcome> {
  const usages = capUsages(await catalogUsageList(tx, row, 'all'));
  if (usages.usages.length > 0) {
    throw conflict(`Danh mục "${row.name}" đang được dùng (${describeUsageList(usages.usages)}), không thể xóa vĩnh viễn`, usages, 'CATALOG_IN_USE');
  }
  const outcome = newOutcome();
  const items = itemsOfCatalog(row.code, 'all');
  await deleteRanksOfItems(tx, outcome, items);
  await sql`DELETE FROM catalog_item_map WHERE new_item_id IN ${items} OR new_catalog_id = ${row.id}`.execute(tx);
  addChild(outcome, 'lookupItems', await affected(tx, sql`DELETE FROM lookup_items WHERE type = ${row.code}`));
  addChild(outcome, 'fields', await affected(tx, sql`DELETE FROM lookup_catalog_fields WHERE catalog_id = ${row.id}`));
  await sql`UPDATE import_jobs SET catalog_id = NULL WHERE catalog_id = ${row.id}`.execute(tx);
  return outcome;
}

/** Danh mục (định nghĩa) trong khung xóa an toàn: chặn xóa khi đang dùng (409 `CATALOG_IN_USE` kèm nơi dùng) và xóa vĩnh viễn. */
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
    assertDeletable: assertCatalogDeletable,
    purge: purgeCatalog,
    auditView: catalogAuditView,
  });
}

/** Trường danh mục chỉ khôi phục được khi danh mục chứa nó (và danh mục đích) còn, khóa chưa bị trường khác dùng, chưa vượt giới hạn. */
async function assertFieldRestorable(tx: Tx, row: DbRow): Promise<void> {
  const catalog = await firstRow(tx, sql<DbRow>`SELECT deleted_at FROM lookup_catalogs WHERE id = ${row.catalog_id}`);
  if (!catalog || catalog.deleted_at) throw conflict('Danh mục chứa trường này đã bị xóa, hãy khôi phục danh mục trước');
  const clash = await firstRow(tx, sql<DbRow>`
    SELECT 1 AS x FROM lookup_catalog_fields WHERE catalog_id = ${row.catalog_id} AND key = ${row.key} AND deleted_at IS NULL`);
  if (clash) throw conflict(`Đã có trường khác dùng khóa "${row.key}", không khôi phục được`, { key: 'Khóa đã được trường khác sử dụng' });
  const live = await firstRow(tx, sql<DbRow>`SELECT COUNT(*) AS n FROM lookup_catalog_fields WHERE catalog_id = ${row.catalog_id} AND deleted_at IS NULL`) as DbRow;
  if (live.n >= MAX_CATALOG_FIELDS) throw conflict(`Danh mục đã đủ ${MAX_CATALOG_FIELDS} trường`);
  const target = row.type === 'lookup' ? (JSON.parse(row.options ?? '{}') as { lookupType?: string }).lookupType : undefined;
  if (target !== undefined) {
    const targetCatalog = await firstRow(tx, sql<DbRow>`SELECT deleted_at FROM lookup_catalogs WHERE code = ${target}`);
    if (!targetCatalog || targetCatalog.deleted_at) throw conflict('Danh mục đích của trường đã bị xóa, hãy khôi phục danh mục đó trước');
  }
}

/** Trường đang được trường khác tham chiếu (lọc, thông tin theo liên kết, trường hiển thị) thì không xóa được (409 `FIELD_IN_USE`). */
async function assertFieldDeletable(tx: Tx, row: DbRow): Promise<void> {
  const catalog = await firstRow(tx, sql<DbRow>`SELECT * FROM lookup_catalogs WHERE id = ${row.catalog_id}`) as DbRow;
  const usages = await findFieldReferences(tx, catalog, row.key);
  if (usages.length === 0) return;
  throw conflict(`Trường đang được ${usages.length} nơi tham chiếu, không xóa được: ${usages.slice(0, 5).join('; ')}`, { usages }, 'FIELD_IN_USE');
}

/** Trường thông tin của danh mục trong khung xóa an toàn; giá trị JSON của biểu ghi giữ nguyên khi xóa (khôi phục được). */
export function registerLookupFieldEntity(): void {
  registerSoftDeleteEntity({
    entity: 'lookupField',
    table: 'lookup_catalog_fields',
    routePath: 'lookup-fields',
    trashSelect: '(SELECT name FROM lookup_catalogs WHERE id = t.catalog_id) AS catalog_name',
    label: (row) => `Trường: ${row.catalog_name ?? 'Danh mục'} › ${row.label} (${row.key})`,
    confirmText: (row) => String(row.key),
    impact: async (tx, row) => {
      const { rows } = await sql<{ n: number }>`
        SELECT COUNT(*) AS n FROM lookup_items WHERE type = (SELECT code FROM lookup_catalogs WHERE id = ${row.catalog_id})
          AND json_extract(data, ${`$.${row.key}`}) IS NOT NULL`.execute(tx);
      return `Trường "${row.label}" có giá trị ở ${formatCount(rows[0].n)} biểu ghi (giá trị được giữ lại, không hiển thị)`;
    },
    assertDeletable: assertFieldDeletable,
    canRestore: assertFieldRestorable,
    purge: async () => newOutcome(),
    auditView: catalogFieldAuditView,
  });
}
