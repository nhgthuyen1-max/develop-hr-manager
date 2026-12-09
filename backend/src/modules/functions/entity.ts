import { sql } from 'kysely';
import { conflict } from '../../lib/errors';
import { addChild, affected, newOutcome, purgeRecordsWhere } from '../../lib/purge-helpers';
import { DbRow, PurgeOutcome, registerSoftDeleteEntity, Tx } from '../../lib/soft-delete';
import { fieldAuditView, siblingsUsing } from './fields-service';
import { rebuildFieldIndex } from '../records/indexer';
import { MAX_FIELDS_PER_FUNCTION, MAX_FILTERABLE_FIELDS } from './schemas';
import { countRecordsByValue, formatCount } from './shared';
import { functionAuditView } from './service';
import { assertNotCriteriaSource } from '../planning/criteria';
import { assertNotTrainingLinkTarget } from '../training/link-config';

async function oneRow(tx: Tx, query: ReturnType<typeof sql<DbRow>>): Promise<DbRow | undefined> {
  return (await query.execute(tx)).rows[0];
}

async function assertParentAlive(tx: Tx, table: 'functions', id: number, message: string): Promise<void> {
  const row = await oneRow(tx, sql<DbRow>`SELECT deleted_at FROM ${sql.table(table)} WHERE id = ${id}`);
  if (!row || row.deleted_at) throw conflict(message);
}

/** Trường `lookup` chỉ khôi phục được khi danh mục đích còn (chưa xóa). */
async function assertTargetCatalogAlive(tx: Tx, lookupType: string): Promise<void> {
  const row = await oneRow(tx, sql<DbRow>`SELECT deleted_at FROM lookup_catalogs WHERE code = ${lookupType}`);
  if (!row || row.deleted_at) throw conflict('Danh mục của trường đã bị xóa, hãy khôi phục danh mục trước');
}

const legacyCatalogsOf = (functionId: number) => sql`catalog_id IN (SELECT id FROM function_catalogs WHERE function_id = ${functionId})`;

/**
 * Xóa vĩnh viễn chức năng: bản ghi (+ giá trị lọc, tệp), trường, dòng danh mục riêng cũ (bảng chỉ đọc sau chuyển đổi); phiên nhập giữ lại,
 * bỏ liên kết. Danh mục đã chuyển từ chức năng giữ nguyên (chỉ bỏ liên kết nguồn gốc) vì là danh mục độc lập.
 */
async function purgeFunction(tx: Tx, row: DbRow): Promise<PurgeOutcome> {
  await assertNotCriteriaSource(tx, { functionId: row.id });
  const outcome = newOutcome();
  await purgeRecordsWhere(tx, outcome, sql`function_id = ${row.id}`);
  addChild(outcome, 'filterValues', await affected(tx, sql`DELETE FROM record_filter_values WHERE field_id IN (SELECT id FROM function_fields WHERE function_id = ${row.id})`));
  addChild(outcome, 'catalogItems', await affected(tx, sql`DELETE FROM function_catalog_items WHERE ${legacyCatalogsOf(row.id)}`));
  addChild(outcome, 'catalogs', await affected(tx, sql`DELETE FROM function_catalogs WHERE function_id = ${row.id}`));
  addChild(outcome, 'fields', await affected(tx, sql`DELETE FROM function_fields WHERE function_id = ${row.id}`));
  await sql`UPDATE lookup_catalogs SET origin_function_id = NULL WHERE origin_function_id = ${row.id}`.execute(tx);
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
    onDelete: async (tx, row) => {
      await assertNotCriteriaSource(tx, { functionId: row.id });
      await assertNotTrainingLinkTarget(tx, { functionId: row.id });
    },
    purge: purgeFunction,
    auditView: functionAuditView,
  });
}

/** Trường đang là nguồn `filter`/`lookup_attr` của trường khác trong chức năng thì không xóa được (409 `FIELD_IN_USE`). */
async function assertFieldNotReferenced(tx: Tx, row: DbRow): Promise<void> {
  const users = await siblingsUsing(tx, row.function_id, row.key);
  if (users.length > 0) throw conflict(`Trường đang được ${users.length} trường khác tham chiếu, không xóa được: ${users.join('; ')}`, { usages: users }, 'FIELD_IN_USE');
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
    assertDeletable: assertFieldNotReferenced,
    onDelete: async (tx, row) => {
      await assertNotCriteriaSource(tx, { functionId: row.function_id, fieldId: row.id });
      await assertNotTrainingLinkTarget(tx, { functionId: row.function_id, fieldId: row.id });
    },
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
      if (row.type === 'lookup') await assertTargetCatalogAlive(tx, JSON.parse(row.options ?? '{}').lookupType);
      // Bản ghi lưu khi trường đang bị xóa không cập nhật chỉ mục của trường này → dựng lại.
      if (row.filterable === 1) await rebuildFieldIndex(tx, row as Parameters<typeof rebuildFieldIndex>[1], true);
    },
    auditView: fieldAuditView,
  });
}

/** Chức năng và trường vào khung xóa an toàn; danh mục riêng cũ đã gộp vào `lookupCatalog` (DM-B06). */
export function registerFunctionEntities(): void {
  registerFunction();
  registerField();
}
