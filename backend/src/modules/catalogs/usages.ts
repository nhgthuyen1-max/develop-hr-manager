import { RawBuilder, sql } from 'kysely';
import { jsonExtract } from '../../db/dialect';
import { conflict } from '../../lib/errors';
import { countOf } from '../../lib/purge-helpers';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { LOOKUP_EMPLOYEE_FIELDS } from '../lookups/columns';
import { isLookupType } from '../lookups/types';

/**
 * Nơi dùng của danh mục/biểu ghi (DM-US8): dùng để chặn xóa (409), chặn xóa vĩnh viễn và trả `GET /lookup-catalogs/:id/usages`.
 * `live` chỉ tính nơi dùng còn hoạt động (chặn xóa mềm); `all` tính cả dòng đã xóa mềm (chặn xóa vĩnh viễn).
 */
export type UsageScope = 'live' | 'all';

/** Số lượng nơi dùng của biểu ghi: `label` là danh từ tiếng Việt ("hồ sơ nhân sự", "biểu ghi Bậc lương", ...). */
export interface UsageCount {
  kind: 'employees' | 'planning' | 'standards' | 'ranks' | 'experience' | 'records' | 'items' | 'courses';
  label: string;
  count: number;
}

/** Nơi dùng của danh mục: trường (của danh mục khác hoặc của chức năng) hoặc nguồn tiêu chí trỏ tới danh mục. */
export type CatalogRefUsage =
  | { kind: 'catalogField'; catalog: string; field: string }
  | { kind: 'functionField'; function: string; field: string }
  | { kind: 'criteriaSource'; criterion: string; function: string };

export const MAX_USAGES_LISTED = 20;

/** Tập id biểu ghi dùng sau `IN`: một biểu ghi hoặc mọi biểu ghi (chưa xóa với `live`) của danh mục. */
export const singleItem = (id: number): RawBuilder<unknown> => sql`(${id})`;
export const itemsOfCatalog = (code: string, scope: UsageScope): RawBuilder<unknown> =>
  sql`(SELECT id FROM lookup_items WHERE type = ${code} ${scope === 'live' ? sql`AND deleted_at IS NULL` : sql``})`;

const liveOnly = (scope: UsageScope, alias: string): RawBuilder<unknown> =>
  scope === 'live' ? sql`AND ${sql.ref(`${alias}.deleted_at`)} IS NULL` : sql``;

async function countEmployees(tx: Tx, type: string, items: RawBuilder<unknown>, scope: UsageScope): Promise<UsageCount[]> {
  if (!isLookupType(type)) return [];
  const column = LOOKUP_EMPLOYEE_FIELDS[type].column;
  const count = await countOf(tx, sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM employees e WHERE e.${sql.ref(column)} IN ${items} ${liveOnly(scope, 'e')}`);
  return [{ kind: 'employees', label: 'hồ sơ nhân sự', count }];
}

async function countPlanning(tx: Tx, type: string, items: RawBuilder<unknown>, scope: UsageScope): Promise<UsageCount[]> {
  if (type !== 'POSITION') return [];
  const count = await countOf(tx, sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM planning_entries p WHERE p.position_id IN ${items} ${liveOnly(scope, 'p')}`);
  return [{ kind: 'planning', label: 'mục quy hoạch', count }];
}

/** Số nhóm tiêu chuẩn chức vụ chọn biểu ghi (LLCT, trình độ, chuyên ngành, chứng chỉ) hoặc thuộc chức vụ đó. */
async function countStandards(tx: Tx, type: string, items: RawBuilder<unknown>): Promise<UsageCount[]> {
  const count = await countOf(tx, sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM (
      SELECT id AS group_id FROM position_standard_groups WHERE min_political_item_id IN ${items}
      UNION SELECT id FROM position_standard_groups WHERE ${type === 'POSITION' ? sql`position_id IN ${items}` : sql`0`}
      UNION SELECT group_id FROM position_standard_pro_options WHERE min_item_id IN ${items}
      UNION SELECT group_id FROM position_standard_pro_majors WHERE catalog_item_id IN ${items}
      UNION SELECT group_id FROM position_standard_certs WHERE catalog_item_id IN ${items})`);
  return [{ kind: 'standards', label: 'nhóm tiêu chuẩn chức vụ', count }];
}

async function countRanks(tx: Tx, items: RawBuilder<unknown>): Promise<UsageCount[]> {
  const count = await countOf(tx, sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM criteria_item_ranks WHERE criterion IN ('PRO', 'POLITICAL') AND catalog_item_id IN ${items}`);
  return [{ kind: 'ranks', label: 'dòng xếp bậc tiêu chí', count }];
}

async function countExcludedExperience(tx: Tx, items: RawBuilder<unknown>): Promise<UsageCount[]> {
  const source = await sql<{ field_map: string | null }>`SELECT field_map FROM criteria_sources WHERE criterion = 'EXPERIENCE'`.execute(tx);
  const excluded = source.rows[0]?.field_map ? (JSON.parse(source.rows[0].field_map) as { excludedTypeItemIds?: number[] }).excludedTypeItemIds ?? [] : [];
  if (excluded.length === 0) return [];
  const count = await countOf(tx, sql<{ n: number }>`SELECT COUNT(*) AS n FROM lookup_items WHERE id IN (${sql.join(excluded)}) AND id IN ${items}`);
  return [{ kind: 'experience', label: 'cấu hình loại trừ kinh nghiệm', count }];
}

/** Lớp đào tạo, bồi dưỡng dùng biểu ghi làm loại hình (chỉ danh mục `LOAI_HINH_DAO_TAO`). */
async function countTrainingCourses(tx: Tx, type: string, items: RawBuilder<unknown>, scope: UsageScope): Promise<UsageCount[]> {
  if (type !== 'LOAI_HINH_DAO_TAO') return [];
  const count = await countOf(tx, sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM training_courses c WHERE c.type_item_id IN ${items} ${liveOnly(scope, 'c')}`);
  return [{ kind: 'courses', label: 'lớp đào tạo', count }];
}

/** Bản ghi chức năng chọn biểu ghi, qua mọi trường `lookup` trỏ danh mục `type` (mỗi chức năng một dòng). */
async function countRecords(tx: Tx, type: string, items: RawBuilder<unknown>, scope: UsageScope): Promise<UsageCount[]> {
  const { rows: fields } = await sql<{ function_id: number; key: string; function_name: string }>`
    SELECT ff.function_id, ff.key, fn.name AS function_name FROM function_fields ff JOIN functions fn ON fn.id = ff.function_id
    WHERE ff.type = 'lookup' AND ${jsonExtract('ff.options', 'lookupType')} = ${type}
      ${scope === 'live' ? sql`AND ff.deleted_at IS NULL AND fn.deleted_at IS NULL` : sql``}`.execute(tx);
  const perFunction = new Map<string, number>();
  for (const f of fields) {
    const count = await countOf(tx, sql<{ n: number }>`
      SELECT COUNT(*) AS n FROM function_records r
      WHERE r.function_id = ${f.function_id} AND ${jsonExtract('r.data', f.key)} IN ${items} ${liveOnly(scope, 'r')}`);
    perFunction.set(f.function_name, (perFunction.get(f.function_name) ?? 0) + count);
  }
  return [...perFunction].map(([name, count]) => ({ kind: 'records', label: `bản ghi ${name}`, count }));
}

/** Biểu ghi của danh mục khác (JSON `data`) liên kết tới biểu ghi, qua mọi trường `lookup` trỏ danh mục `type`. */
async function countLinkingItems(tx: Tx, type: string, items: RawBuilder<unknown>, scope: UsageScope, exceptCatalogCode?: string): Promise<UsageCount[]> {
  const { rows: fields } = await sql<{ key: string; catalog_code: string; catalog_name: string }>`
    SELECT f.key, c.code AS catalog_code, c.name AS catalog_name FROM lookup_catalog_fields f JOIN lookup_catalogs c ON c.id = f.catalog_id
    WHERE f.type = 'lookup' AND ${jsonExtract('f.options', 'lookupType')} = ${type}
      ${scope === 'live' ? sql`AND f.deleted_at IS NULL AND c.deleted_at IS NULL` : sql``}`.execute(tx);
  const perCatalog = new Map<string, number>();
  for (const f of fields.filter((x) => x.catalog_code !== exceptCatalogCode)) {
    const count = await countOf(tx, sql<{ n: number }>`
      SELECT COUNT(*) AS n FROM lookup_items i
      WHERE i.type = ${f.catalog_code} AND ${jsonExtract('i.data', f.key)} IN ${items} ${liveOnly(scope, 'i')}`);
    perCatalog.set(f.catalog_name, (perCatalog.get(f.catalog_name) ?? 0) + count);
  }
  return [...perCatalog].map(([name, count]) => ({ kind: 'items', label: `biểu ghi ${name}`, count }));
}

/**
 * Nơi dùng của các biểu ghi `items` thuộc danh mục `type`: hồ sơ nhân sự (danh mục hệ thống), mục quy hoạch/tiêu chuẩn (chức vụ),
 * bản ghi chức năng, biểu ghi danh mục khác, bậc/loại trừ của nguồn tiêu chí. Chỉ trả dòng có số lượng > 0.
 * `exceptCatalogCode`: bỏ qua biểu ghi của chính danh mục đó (khi xóa cả danh mục, các biểu ghi tự tham chiếu đi cùng).
 */
export async function itemUsages(
  tx: Tx, type: string, items: RawBuilder<unknown>, scope: UsageScope, exceptCatalogCode?: string,
): Promise<UsageCount[]> {
  const all = [
    ...(await countLinkingItems(tx, type, items, scope, exceptCatalogCode)),
    ...(await countRecords(tx, type, items, scope)),
    ...(await countTrainingCourses(tx, type, items, scope)),
    ...(await countEmployees(tx, type, items, scope)),
    ...(await countPlanning(tx, type, items, scope)),
    ...(await countStandards(tx, type, items)),
    ...(await countRanks(tx, items)),
    ...(await countExcludedExperience(tx, items)),
  ];
  return all.filter((u) => u.count > 0);
}

export const describeUsageCounts = (usages: readonly UsageCount[]): string => usages.map((u) => `${u.count} ${u.label}`).join(', ');

/** Nguồn tiêu chí (PRO/POLITICAL qua `field_id`, EXPERIENCE qua `typeFieldId`) dùng một trong các trường chức năng đã cho. */
async function criteriaSourceRefs(tx: Tx, fieldIds: ReadonlySet<number>): Promise<CatalogRefUsage[]> {
  if (fieldIds.size === 0) return [];
  const { rows } = await sql<{ criterion: string; field_id: number | null; field_map: string | null; function_name: string }>`
    SELECT s.criterion, s.field_id, s.field_map, fn.name AS function_name FROM criteria_sources s JOIN functions fn ON fn.id = s.function_id`.execute(tx);
  return rows
    .filter((s) => (s.field_id !== null && fieldIds.has(s.field_id))
      || (s.field_map !== null && fieldIds.has((JSON.parse(s.field_map) as { typeFieldId?: number | null }).typeFieldId ?? -1)))
    .map((s): CatalogRefUsage => ({ kind: 'criteriaSource', criterion: s.criterion, function: s.function_name }));
}

/** Trường (của danh mục khác hoặc của chức năng) và nguồn tiêu chí trỏ tới danh mục; trường của chính danh mục đi cùng nên bỏ qua. */
export async function catalogRefUsages(tx: Tx, catalog: DbRow, scope: UsageScope): Promise<CatalogRefUsage[]> {
  const refs: CatalogRefUsage[] = [];
  const { rows: catalogFields } = await sql<{ catalog_name: string; label: string }>`
    SELECT c.name AS catalog_name, f.label FROM lookup_catalog_fields f JOIN lookup_catalogs c ON c.id = f.catalog_id
    WHERE f.type = 'lookup' AND ${jsonExtract('f.options', 'lookupType')} = ${catalog.code} AND f.catalog_id != ${catalog.id}
      ${scope === 'live' ? sql`AND f.deleted_at IS NULL AND c.deleted_at IS NULL` : sql``}
    ORDER BY c.name, f.sort_order, f.id`.execute(tx);
  for (const f of catalogFields) refs.push({ kind: 'catalogField', catalog: f.catalog_name, field: f.label });
  const { rows: functionFields } = await sql<{ id: number; function_name: string; label: string }>`
    SELECT ff.id, fn.name AS function_name, ff.label FROM function_fields ff JOIN functions fn ON fn.id = ff.function_id
    WHERE ff.type = 'lookup' AND ${jsonExtract('ff.options', 'lookupType')} = ${catalog.code}
      ${scope === 'live' ? sql`AND ff.deleted_at IS NULL AND fn.deleted_at IS NULL` : sql``}
    ORDER BY fn.name, ff.sort_order, ff.id`.execute(tx);
  for (const f of functionFields) refs.push({ kind: 'functionField', function: f.function_name, field: f.label });
  refs.push(...(await criteriaSourceRefs(tx, new Set(functionFields.map((f) => f.id)))));
  return refs;
}

export function describeRefUsage(u: CatalogRefUsage): string {
  if (u.kind === 'catalogField') return `Danh mục ${u.catalog} › ${u.field}`;
  if (u.kind === 'functionField') return `Chức năng ${u.function} › ${u.field}`;
  return `Nguồn tiêu chí ${u.criterion} (${u.function})`;
}

/** Một dòng nơi dùng của danh mục: trường/nguồn tiêu chí trỏ tới, hoặc số nơi dùng các biểu ghi của nó. */
export type UsageEntry = CatalogRefUsage | UsageCount;

/** Nơi dùng của danh mục `catalog`: trường/nguồn tiêu chí trỏ tới + nơi dùng các biểu ghi của danh mục (trừ tự tham chiếu). */
export async function catalogUsageList(tx: Tx, catalog: DbRow, scope: UsageScope): Promise<UsageEntry[]> {
  return [
    ...(await catalogRefUsages(tx, catalog, scope)),
    ...(await itemUsages(tx, catalog.code, itemsOfCatalog(catalog.code, scope), scope, catalog.code)),
  ];
}

/** Tối đa 20 dòng kèm số dòng còn lại (`more`) cho `details.usages` của lỗi 409 và `GET /lookup-catalogs/:id/usages`. */
export function capUsages(list: readonly UsageEntry[]): { usages: UsageEntry[]; more: number } {
  return { usages: list.slice(0, MAX_USAGES_LISTED), more: Math.max(0, list.length - MAX_USAGES_LISTED) };
}

const isCount = (u: UsageEntry): u is UsageCount => 'count' in u;
export const describeUsageList = (list: readonly UsageEntry[]): string => list.map((u) => (isCount(u) ? `${u.count} ${u.label}` : describeRefUsage(u))).join('; ');

/** Chặn xóa mềm danh mục đang được dùng (409 `CATALOG_IN_USE`): gợi ý gỡ liên kết hoặc ẩn. */
export async function assertCatalogDeletable(tx: Tx, row: DbRow): Promise<void> {
  const usages = capUsages(await catalogUsageList(tx, row, 'live'));
  if (usages.usages.length === 0) return;
  throw conflict(`Danh mục đang được dùng: ${describeUsageList(usages.usages)}. Hãy gỡ liên kết hoặc ẩn danh mục thay vì xóa`, usages, 'CATALOG_IN_USE');
}

/** Chặn xóa mềm biểu ghi đang được dùng (409 `CATALOG_ITEM_IN_USE`): gợi ý ẩn. */
export async function assertItemDeletable(tx: Tx, row: DbRow): Promise<void> {
  const usages = await itemUsages(tx, row.type, singleItem(row.id), 'live');
  if (usages.length === 0) return;
  throw conflict(`Đang được dùng: ${describeUsageCounts(usages)}. Hãy ẩn thay vì xóa`, { usages: usages.slice(0, MAX_USAGES_LISTED), more: Math.max(0, usages.length - MAX_USAGES_LISTED) }, 'CATALOG_ITEM_IN_USE');
}
