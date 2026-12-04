import { RawBuilder, sql } from 'kysely';
import { jsonExtract } from '../db/dialect';
import { conflict } from './errors';
import type { PurgeOutcome, Tx } from './soft-delete';

/** Nhãn tiếng Việt cho các khóa trong `PurgeOutcome.children` (dùng ở hộp xác nhận). */
export const PURGE_CHILD_LABEL: Record<string, string> = {
  records: 'bản ghi chức năng',
  filterValues: 'giá trị lọc',
  attachments: 'tệp đính kèm',
  photos: 'ảnh đại diện',
  planningEntries: 'mục quy hoạch',
  staffCodeHistory: 'lịch sử mã CBVC',
  fields: 'trường',
  catalogs: 'danh mục',
  catalogItems: 'mục danh mục',
  ranks: 'dòng xếp bậc',
};

export const newOutcome = (): PurgeOutcome => ({ children: {}, files: [] });

/** Chạy câu lệnh ghi và trả số dòng bị tác động. */
export async function affected(tx: Tx, query: RawBuilder<unknown>): Promise<number> {
  return Number((await query.execute(tx)).numAffectedRows ?? 0);
}

export async function countOf(tx: Tx, query: RawBuilder<{ n: number }>): Promise<number> {
  return Number((await query.execute(tx)).rows[0].n);
}

/** Cộng số dòng đã xóa vào kết quả (bỏ qua 0). */
export function addChild(outcome: PurgeOutcome, key: string, count: number): void {
  if (count > 0) outcome.children[key] = (outcome.children[key] ?? 0) + count;
}

/** Ném 409 "<subject> đang được 12 bản ghi, 3 hồ sơ sử dụng" nếu có ít nhất một số đếm > 0. */
export function blockIfUsed(subject: string, usages: [count: number, noun: string][]): void {
  const used = usages.filter(([count]) => count > 0).map(([count, noun]) => `${count} ${noun}`);
  if (used.length > 0) throw conflict(`${subject} đang được ${used.join(', ')} sử dụng, không thể xóa vĩnh viễn`);
}

/**
 * Xóa giá trị lọc và tệp đính kèm của các bản ghi chức năng thỏa `where` (điều kiện trên cột của `function_records`),
 * chưa xóa chính bản ghi. Tệp trên đĩa chỉ được ghi vào `outcome.files`; việc xóa thật làm sau khi transaction thành công.
 */
export async function purgeRecordDependents(tx: Tx, outcome: PurgeOutcome, where: RawBuilder<unknown>): Promise<void> {
  const ownedBy = sql`record_id IN (SELECT id FROM function_records WHERE ${where})`;
  const files = await sql<{ uuid: string; kind: 'ATTACHMENT' | 'PHOTO' }>`SELECT uuid, kind FROM files WHERE ${ownedBy}`.execute(tx);
  outcome.files.push(...files.rows.map((f) => ({ kind: f.kind, uuid: f.uuid })));
  addChild(outcome, 'filterValues', await affected(tx, sql`DELETE FROM record_filter_values WHERE ${ownedBy}`));
  addChild(outcome, 'attachments', await affected(tx, sql`DELETE FROM files WHERE ${ownedBy}`));
}

/** Xóa các bản ghi chức năng thỏa `where` cùng giá trị lọc và tệp đính kèm. */
export async function purgeRecordsWhere(tx: Tx, outcome: PurgeOutcome, where: RawBuilder<unknown>): Promise<void> {
  await purgeRecordDependents(tx, outcome, where);
  addChild(outcome, 'records', await affected(tx, sql`DELETE FROM function_records WHERE ${where}`));
}

/** Số bản ghi chức năng (kể cả đã xóa mềm) mà trường `key` của chức năng `functionId` thỏa `valueCondition`. */
async function countRecordsWhereField(tx: Tx, functionId: number, key: string, valueCondition: RawBuilder<unknown>): Promise<number> {
  return countOf(tx, sql<{ n: number }>`SELECT COUNT(*) AS n FROM function_records WHERE function_id = ${functionId} AND ${jsonExtract('data', key)} ${valueCondition}`);
}

/** Số bản ghi (kể cả đã xóa mềm) đang chọn mục danh mục riêng thỏa `itemCondition` ở các trường gắn với danh mục `catalogId`. */
export async function countRecordsUsingCatalogItems(tx: Tx, catalogId: number, itemCondition: RawBuilder<unknown>): Promise<number> {
  const fields = await sql<{ function_id: number; key: string }>`
    SELECT function_id, key FROM function_fields WHERE type = 'catalog' AND json_extract(options, '$.catalogId') = ${catalogId}`.execute(tx);
  let total = 0;
  for (const f of fields.rows) total += await countRecordsWhereField(tx, f.function_id, f.key, itemCondition);
  return total;
}

/** Số bản ghi (kể cả đã xóa mềm) đang chọn mục danh mục chung `itemId` qua các trường `lookup` cùng loại. */
export async function countRecordsUsingLookupItem(tx: Tx, lookupType: string, itemId: number): Promise<number> {
  const fields = await sql<{ function_id: number; key: string }>`
    SELECT function_id, key FROM function_fields WHERE type = 'lookup' AND json_extract(options, '$.lookupType') = ${lookupType}`.execute(tx);
  let total = 0;
  for (const f of fields.rows) total += await countRecordsWhereField(tx, f.function_id, f.key, sql`= ${itemId}`);
  return total;
}

/** Danh sách mục danh mục riêng theo điều kiện `scope` (trên cột của `function_catalog_items`), dùng như tập con SQL. */
const itemsIn = (scope: RawBuilder<unknown>): RawBuilder<unknown> => sql`(SELECT id FROM function_catalog_items WHERE ${scope})`;

async function countExcludedExperienceTypes(tx: Tx, scope: RawBuilder<unknown>): Promise<number> {
  const source = await sql<{ field_map: string | null }>`SELECT field_map FROM criteria_sources WHERE criterion = 'EXPERIENCE'`.execute(tx);
  const excluded = source.rows[0]?.field_map ? (JSON.parse(source.rows[0].field_map) as { excludedTypeItemIds?: number[] }).excludedTypeItemIds ?? [] : [];
  if (excluded.length === 0) return 0;
  return countOf(tx, sql<{ n: number }>`SELECT COUNT(*) AS n FROM function_catalog_items WHERE id IN (${sql.join(excluded)}) AND ${scope}`);
}

/** Số nhóm tiêu chuẩn chức vụ chọn mục thỏa `scope` (LLCT, trình độ, chuyên ngành hoặc chứng chỉ). */
async function countStandardsUsing(tx: Tx, scope: RawBuilder<unknown>): Promise<number> {
  const items = itemsIn(scope);
  return countOf(tx, sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM (
      SELECT id AS group_id FROM position_standard_groups WHERE min_political_item_id IN ${items}
      UNION SELECT group_id FROM position_standard_pro_options WHERE min_item_id IN ${items}
      UNION SELECT group_id FROM position_standard_pro_majors WHERE catalog_item_id IN ${items}
      UNION SELECT group_id FROM position_standard_certs WHERE catalog_item_id IN ${items})`);
}

/**
 * Chặn (409) khi mục danh mục riêng thỏa `scope` còn được tiêu chuẩn chức vụ, bậc PRO/POLITICAL, loại trừ kinh nghiệm
 * hoặc (nếu có `catalogId`) bản ghi chức năng chọn. Bậc MGMT_CERT không còn được đọc nên bị xóa theo, không chặn.
 */
export async function assertCatalogItemsUnused(tx: Tx, subject: string, scope: RawBuilder<unknown>, catalogId?: number): Promise<void> {
  const items = itemsIn(scope);
  blockIfUsed(subject, [
    [catalogId === undefined ? 0 : await countRecordsUsingCatalogItems(tx, catalogId, sql`IN ${items}`), 'bản ghi'],
    [await countOf(tx, sql<{ n: number }>`SELECT COUNT(*) AS n FROM criteria_item_ranks WHERE criterion IN ('PRO','POLITICAL') AND catalog_item_id IN ${items}`), 'dòng xếp bậc tiêu chí'],
    [await countStandardsUsing(tx, scope), 'nhóm tiêu chuẩn chức vụ'],
    [await countExcludedExperienceTypes(tx, scope), 'cấu hình loại trừ kinh nghiệm'],
  ]);
}

/** Xóa dòng xếp bậc (MGMT_CERT còn sót) của các mục thỏa `scope`; phải gọi trước khi xóa mục. */
export async function deleteRanksOfItems(tx: Tx, outcome: PurgeOutcome, scope: RawBuilder<unknown>): Promise<void> {
  addChild(outcome, 'ranks', await affected(tx, sql`DELETE FROM criteria_item_ranks WHERE catalog_item_id IN ${itemsIn(scope)}`));
}
