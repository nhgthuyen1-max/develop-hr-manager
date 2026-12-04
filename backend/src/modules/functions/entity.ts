import { sql } from 'kysely';
import { auditViewOf } from '../../lib/code-list';
import { conflict } from '../../lib/errors';
import {
  addChild, affected, assertCatalogItemsUnused, blockIfUsed, countOf, deleteRanksOfItems, newOutcome, purgeRecordsWhere,
} from '../../lib/purge-helpers';
import { DbRow, PurgeOutcome, registerSoftDeleteEntity, Tx } from '../../lib/soft-delete';
import { catalogAuditView } from './catalogs-service';
import { fieldAuditView } from './fields-service';
import { rebuildFieldIndex } from '../records/indexer';
import { MAX_FIELDS_PER_FUNCTION, MAX_FILTERABLE_FIELDS } from './schemas';
import { countRecordsByValue, countRecordsUsingItem, formatCount } from './shared';
import { functionAuditView } from './service';
import { assertNotCriteriaSource } from '../planning/criteria';

async function oneRow(tx: Tx, query: ReturnType<typeof sql<DbRow>>): Promise<DbRow | undefined> {
  return (await query.execute(tx)).rows[0];
}

async function assertParentAlive(tx: Tx, table: 'functions' | 'function_catalogs', id: number, message: string): Promise<void> {
  const row = await oneRow(tx, sql<DbRow>`SELECT deleted_at FROM ${sql.table(table)} WHERE id = ${id}`);
  if (!row || row.deleted_at) throw conflict(message);
}

const catalogsOf = (functionId: number) => sql`catalog_id IN (SELECT id FROM function_catalogs WHERE function_id = ${functionId})`;

/** Xóa vĩnh viễn chức năng: bản ghi (+ giá trị lọc, tệp), trường, mục danh mục, danh mục; phiên nhập giữ lại, bỏ liên kết. */
async function purgeFunction(tx: Tx, row: DbRow): Promise<PurgeOutcome> {
  await assertNotCriteriaSource(tx, { functionId: row.id });
  await assertCatalogItemsUnused(tx, `Danh mục của chức năng "${row.name}"`, catalogsOf(row.id));
  const outcome = newOutcome();
  await purgeRecordsWhere(tx, outcome, sql`function_id = ${row.id}`);
  addChild(outcome, 'filterValues', await affected(tx, sql`DELETE FROM record_filter_values WHERE field_id IN (SELECT id FROM function_fields WHERE function_id = ${row.id})`));
  await deleteRanksOfItems(tx, outcome, catalogsOf(row.id));
  addChild(outcome, 'catalogItems', await affected(tx, sql`DELETE FROM function_catalog_items WHERE ${catalogsOf(row.id)}`));
  addChild(outcome, 'catalogs', await affected(tx, sql`DELETE FROM function_catalogs WHERE function_id = ${row.id}`));
  addChild(outcome, 'fields', await affected(tx, sql`DELETE FROM function_fields WHERE function_id = ${row.id}`));
  await sql`UPDATE import_jobs SET function_id = NULL WHERE function_id = ${row.id}`.execute(tx);
  return outcome;
}

/** Xóa vĩnh viễn trường: chỉ bỏ giá trị lọc; giá trị trong JSON `data` của bản ghi giữ nguyên và không còn hiển thị. */
async function purgeField(tx: Tx, row: DbRow): Promise<PurgeOutcome> {
  await assertNotCriteriaSource(tx, { functionId: row.function_id, fieldId: row.id });
  const outcome = newOutcome();
  addChild(outcome, 'filterValues', await affected(tx, sql`DELETE FROM record_filter_values WHERE field_id = ${row.id}`));
  return outcome;
}

/** Xóa vĩnh viễn danh mục riêng: chặn khi còn trường (kể cả đã xóa) gắn với nó hoặc mục đang được dùng; xóa các mục của nó. */
async function purgeCatalog(tx: Tx, row: DbRow): Promise<PurgeOutcome> {
  const fields = await countOf(tx, sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM function_fields WHERE type = 'catalog' AND json_extract(options, '$.catalogId') = ${row.id}`);
  blockIfUsed(`Danh mục "${row.name}"`, [[fields, 'trường (kể cả trường đã xóa)']]);
  const items = sql`catalog_id = ${row.id}`;
  await assertCatalogItemsUnused(tx, `Mục của danh mục "${row.name}"`, items, row.id);
  const outcome = newOutcome();
  await deleteRanksOfItems(tx, outcome, items);
  addChild(outcome, 'catalogItems', await affected(tx, sql`DELETE FROM function_catalog_items WHERE ${items}`));
  return outcome;
}

async function purgeCatalogItem(tx: Tx, row: DbRow): Promise<PurgeOutcome> {
  const scope = sql`id = ${row.id}`;
  await assertCatalogItemsUnused(tx, `Mục danh mục "${row.name}"`, scope, row.catalog_id);
  const outcome = newOutcome();
  await deleteRanksOfItems(tx, outcome, scope);
  return outcome;
}

function registerFunction(): void {
  registerSoftDeleteEntity({
    entity: 'function',
    table: 'functions',
    routePath: 'functions',
    label: (row) => `${row.code} — ${row.name}`,
    confirmText: (row) => String(row.code),
    impact: async (tx, row) => {
      const stats = await oneRow(tx, sql<DbRow>`
        SELECT COUNT(*) AS records, COUNT(DISTINCT r.employee_id) AS employees FROM function_records r
        JOIN employees e ON e.id = r.employee_id AND e.deleted_at IS NULL
        WHERE r.function_id = ${row.id} AND r.deleted_at IS NULL`) as DbRow;
      return `Chức năng có ${formatCount(stats.records)} bản ghi của ${formatCount(stats.employees)} nhân sự`;
    },
    onDelete: (tx, row) => assertNotCriteriaSource(tx, { functionId: row.id }),
    purge: purgeFunction,
    auditView: functionAuditView,
  });
}

function registerField(): void {
  registerSoftDeleteEntity({
    entity: 'field',
    table: 'function_fields',
    routePath: 'fields',
    label: (row) => `${row.label} (${row.key})`,
    confirmText: (row) => String(row.key),
    impact: async (tx, row) => {
      const n = await countRecordsByValue(tx, row.function_id, row.key, 'present');
      return `Trường "${row.label}" có giá trị ở ${formatCount(n)} bản ghi (giá trị được giữ lại, không hiển thị)`;
    },
    onDelete: (tx, row) => assertNotCriteriaSource(tx, { functionId: row.function_id, fieldId: row.id }),
    purge: purgeField,
    canRestore: async (tx, row) => {
      await assertParentAlive(tx, 'functions', row.function_id, 'Chức năng chứa trường này đã bị xóa, hãy khôi phục chức năng trước');
      const clash = await oneRow(tx, sql<DbRow>`
        SELECT 1 AS x FROM function_fields WHERE function_id = ${row.function_id} AND key = ${row.key} AND deleted_at IS NULL`);
      if (clash) throw conflict(`Đã có trường khác dùng khóa "${row.key}", không khôi phục được`, { key: 'Khóa đã được trường khác sử dụng' });
      const counts = await oneRow(tx, sql<DbRow>`
        SELECT COUNT(*) AS total, COALESCE(SUM(filterable), 0) AS filterable FROM function_fields
        WHERE function_id = ${row.function_id} AND deleted_at IS NULL`) as DbRow;
      if (counts.total >= MAX_FIELDS_PER_FUNCTION) throw conflict(`Chức năng đã đủ ${MAX_FIELDS_PER_FUNCTION} trường`);
      if (row.filterable === 1 && counts.filterable >= MAX_FILTERABLE_FIELDS) {
        throw conflict(`Chức năng đã đủ ${MAX_FILTERABLE_FIELDS} trường cho phép lọc`);
      }
      if (row.type === 'catalog') {
        const catalogId = JSON.parse(row.options ?? '{}').catalogId;
        await assertParentAlive(tx, 'function_catalogs', catalogId, 'Danh mục của trường đã bị xóa, hãy khôi phục danh mục trước');
      }
      // Bản ghi lưu khi trường đang bị xóa không cập nhật chỉ mục của trường này → dựng lại.
      if (row.filterable === 1) await rebuildFieldIndex(tx, row as Parameters<typeof rebuildFieldIndex>[1], true);
    },
    auditView: fieldAuditView,
  });
}

function registerCatalog(): void {
  registerSoftDeleteEntity({
    entity: 'catalog',
    table: 'function_catalogs',
    routePath: 'catalogs',
    label: (row) => row.name,
    confirmText: (row) => String(row.name),
    impact: async (tx, row) => {
      const stats = await oneRow(tx, sql<DbRow>`
        SELECT COUNT(*) AS n FROM function_catalog_items WHERE catalog_id = ${row.id} AND deleted_at IS NULL`) as DbRow;
      return `Danh mục "${row.name}" có ${formatCount(stats.n)} mục`;
    },
    onDelete: async (tx, row) => {
      const field = await oneRow(tx, sql<DbRow>`
        SELECT label FROM function_fields
        WHERE function_id = ${row.function_id} AND deleted_at IS NULL AND type = 'catalog'
          AND json_extract(options, '$.catalogId') = ${row.id} LIMIT 1`);
      if (field) throw conflict(`Đang gắn với trường "${field.label}"`, { catalog: `Đang gắn với trường ${field.label}` });
    },
    canRestore: (tx, row) => assertParentAlive(tx, 'functions', row.function_id, 'Chức năng chứa danh mục này đã bị xóa, hãy khôi phục chức năng trước'),
    purge: purgeCatalog,
    auditView: catalogAuditView,
  });
}

function registerCatalogItem(): void {
  registerSoftDeleteEntity({
    entity: 'catalogItem',
    table: 'function_catalog_items',
    routePath: 'catalog-items',
    label: (row) => `${row.code} — ${row.name}`,
    confirmText: (row) => String(row.code),
    impact: async (tx, row) => {
      const catalog = await oneRow(tx, sql<DbRow>`SELECT function_id FROM function_catalogs WHERE id = ${row.catalog_id}`) as DbRow;
      const { rows: fields } = await sql<DbRow>`
        SELECT key FROM function_fields
        WHERE function_id = ${catalog.function_id} AND type = 'catalog' AND json_extract(options, '$.catalogId') = ${row.catalog_id}`.execute(tx);
      let used = 0;
      for (const field of fields) used += await countRecordsUsingItem(tx, catalog.function_id, field.key, row.id);
      return `Mục "${row.name}" đang được ${formatCount(used)} bản ghi sử dụng`;
    },
    canRestore: (tx, row) => assertParentAlive(tx, 'function_catalogs', row.catalog_id, 'Danh mục chứa mục này đã bị xóa, hãy khôi phục danh mục trước'),
    purge: purgeCatalogItem,
    auditView: (row) => auditViewOf(row, { catalogId: row.catalog_id }),
  });
}

/** Chức năng, trường, danh mục riêng và mục danh mục riêng vào khung xóa an toàn (B05). */
export function registerFunctionEntities(): void {
  registerFunction();
  registerField();
  registerCatalog();
  registerCatalogItem();
}
