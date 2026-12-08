import { sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { jsonExtract } from '../../db/dialect';
import { CodeListItem, createItemRow, toItem, updateItemRow } from '../../lib/code-list';
import type { CreateItemInput, RowExtras, UpdateItemInput, UpdateOptions } from '../../lib/code-list';
import { badRequest, conflict } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { VERSION_CONFLICT } from '../employees/service';
import { LOOKUP_SPEC } from '../lookups/specs';
import {
  buildSearchText, enrichData, Enrichment, ItemData, loadValueFields, parseItemData, validateItemData, ValueField,
} from './values';

/** Biểu ghi danh mục động trả cho giao diện: thêm giá trị trường, biểu ghi liên kết, thông tin theo liên kết, phiên bản. */
export interface LookupItemView extends CodeListItem, Enrichment {
  data: ItemData;
  version: number;
}

export const lookupListQuerySchema = z.object({
  active: z.enum(['true', 'false']).optional(),
  includeDeleted: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(200, 'Từ khóa tối đa 200 ký tự').optional(),
  filterField: z.string().trim().min(1).optional(),
  filterValue: z.string().trim().optional(),
});
export type LookupListQuery = z.infer<typeof lookupListQuerySchema>;

function toView(row: DbRow, enrichment: Enrichment): LookupItemView {
  return { ...toItem(row), data: parseItemData(row), version: row.version, refs: enrichment.refs, attrs: enrichment.attrs };
}

/** Điều kiện lọc phụ thuộc: `filterField` phải là trường `lookup` của danh mục, `filterValue` là id biểu ghi. */
function filterCondition(fields: ValueField[], query: LookupListQuery) {
  if (query.filterField === undefined && query.filterValue === undefined) return null;
  if (query.filterField === undefined || query.filterValue === undefined) {
    throw badRequest('filterField và filterValue phải đi cùng nhau', { [query.filterField === undefined ? 'filterField' : 'filterValue']: 'Thiếu tham số' });
  }
  if (!fields.some((f) => f.key === query.filterField && f.type === 'lookup')) {
    throw badRequest('filterField phải là trường liên kết danh mục của danh mục này', { filterField: 'Không phải trường liên kết danh mục' });
  }
  const value = Number(query.filterValue);
  if (!Number.isInteger(value) || value <= 0) throw badRequest('filterValue không hợp lệ', { filterValue: 'Phải là id biểu ghi' });
  return sql`${jsonExtract('data', query.filterField)} = ${value}`;
}

export async function listLookupItems(catalog: DbRow, query: LookupListQuery): Promise<LookupItemView[]> {
  const db = getDb();
  const fields = await loadValueFields(db, catalog.id);
  const conditions = [sql`type = ${catalog.code}`];
  if (query.includeDeleted !== 'true') conditions.push(sql`deleted_at IS NULL`);
  if (query.active === 'true') conditions.push(sql`is_active = 1`);
  const filter = filterCondition(fields, query);
  if (filter) conditions.push(filter);
  const { rows } = await sql<DbRow>`
    SELECT * FROM lookup_items WHERE ${sql.join(conditions, sql` AND `)} ORDER BY sort_order, name, id`.execute(db);
  const enrichments = await enrichData(db, fields, rows.map(parseItemData));
  const tokens = query.q ? normalize(query.q).split(' ').filter(Boolean) : [];
  const views: LookupItemView[] = [];
  for (const [index, row] of rows.entries()) {
    if (tokens.length > 0) {
      const text = buildSearchText({ code: row.code, name: row.name }, fields, parseItemData(row), enrichments[index].refs);
      if (!tokens.every((t) => text.includes(t))) continue;
    }
    views.push(toView(row, enrichments[index]));
  }
  return views;
}

/** Cột `data`/`search_text` cho dòng sắp ghi; kiểm tra giá trị trong cùng transaction. */
async function prepareData(tx: Tx, catalog: DbRow, base: { code: string; name: string }, input: unknown, existing: ItemData, selfId: number | null): Promise<{ data: ItemData; search: string }> {
  const fields = await loadValueFields(tx, catalog.id, true);
  const data = input === undefined ? existing : await validateItemData(tx, { code: catalog.code }, fields, input, existing, selfId);
  const live = fields.filter((f) => !f.deleted);
  const [enrichment] = await enrichData(tx, live, [data]);
  return { data, search: buildSearchText(base, live, data, enrichment.refs) };
}

export async function createLookupItem(
  actorId: number,
  catalog: DbRow,
  input: CreateItemInput & { data?: Record<string, unknown> },
): Promise<LookupItemView> {
  const prepare = async (tx: Tx): Promise<RowExtras> => {
    const { data, search } = await prepareData(tx, catalog, input, input.data ?? {}, {}, null);
    return { columns: { data: JSON.stringify(data), search_text: search, version: 1 }, auditAfter: { data } };
  };
  const row = await createItemRow(LOOKUP_SPEC, actorId, input, { scope: { type: catalog.code }, auditExtra: { type: catalog.code }, prepare });
  const [enrichment] = await enrichData(getDb(), await loadValueFields(getDb(), catalog.id), [parseItemData(row)]);
  return toView(row, enrichment);
}

/** `version` lệch → 409; không gửi `version` vẫn nhận (tương thích giao diện cũ). Mỗi lần sửa tăng `version`. */
export async function updateLookupItem(
  actorId: number,
  catalog: DbRow,
  id: number,
  input: UpdateItemInput & { data?: Record<string, unknown>; version?: number },
  guard: UpdateOptions['guard'],
): Promise<LookupItemView> {
  const prepare = async (tx: Tx, before: DbRow): Promise<RowExtras> => {
    if (input.version !== undefined && input.version !== before.version) {
      throw conflict('Biểu ghi đã được người khác thay đổi, hãy tải lại', { version: before.version }, VERSION_CONFLICT);
    }
    const existing = parseItemData(before);
    const { data, search } = await prepareData(tx, catalog, { code: before.code, name: input.name ?? before.name }, input.data, existing, before.id);
    return {
      columns: { data: JSON.stringify(data), search_text: search, version: before.version + 1 },
      auditBefore: { data: existing },
      auditAfter: { data },
    };
  };
  const row = await updateItemRow(LOOKUP_SPEC, actorId, id, input, { scope: { type: catalog.code }, auditExtra: { type: catalog.code }, guard, prepare });
  const [enrichment] = await enrichData(getDb(), await loadValueFields(getDb(), catalog.id), [parseItemData(row)]);
  return toView(row, enrichment);
}
