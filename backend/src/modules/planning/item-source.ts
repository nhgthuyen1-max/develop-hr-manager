import type { Tx } from '../../lib/soft-delete';
import { isLookupType } from '../lookups/types';

/**
 * Nguồn mục danh mục của tiêu chí/tiêu chuẩn quy hoạch: danh mục riêng của chức năng (kiểu `catalog`, cũ) hoặc danh mục
 * thống nhất (kiểu `lookup` trỏ danh mục ngoài 15 loại hệ thống — kết quả của chuyển đổi CATALOG_UNIFY_V1 và của cài mới).
 */
export type ItemSource = { kind: 'catalog'; catalogId: number } | { kind: 'lookup'; lookupType: string };

export interface SourceItem { id: number; code: string; name: string; is_active: number }

/** Nguồn mục của trường chức năng; null nếu trường không phải trường danh mục dùng làm nguồn. */
export function itemSourceOf(type: string, optionsJson: string | null): ItemSource | null {
  const options = JSON.parse(optionsJson ?? '{}') as { catalogId?: number; lookupType?: string };
  if (type === 'catalog' && options.catalogId !== undefined) return { kind: 'catalog', catalogId: options.catalogId };
  if (type === 'lookup' && options.lookupType !== undefined && !isLookupType(options.lookupType)) return { kind: 'lookup', lookupType: options.lookupType };
  return null;
}

/** Mục chưa xóa của nguồn (lọc theo `ids` nếu có). */
export async function loadLiveItems(tx: Tx, source: ItemSource, ids?: number[]): Promise<SourceItem[]> {
  if (ids !== undefined && ids.length === 0) return [];
  if (source.kind === 'catalog') {
    let query = tx.selectFrom('function_catalog_items').select(['id', 'code', 'name', 'is_active']).where('catalog_id', '=', source.catalogId).where('deleted_at', 'is', null);
    if (ids !== undefined) query = query.where('id', 'in', ids);
    return query.execute();
  }
  let query = tx.selectFrom('lookup_items').select(['id', 'code', 'name', 'is_active']).where('type', '=', source.lookupType).where('deleted_at', 'is', null);
  if (ids !== undefined) query = query.where('id', 'in', ids);
  return query.execute();
}

/** Tên danh mục của nguồn (chưa xóa); undefined nếu không còn. */
export async function sourceCatalogName(tx: Tx, source: ItemSource): Promise<string | undefined> {
  if (source.kind === 'catalog') {
    return (await tx.selectFrom('function_catalogs').select('name').where('id', '=', source.catalogId).where('deleted_at', 'is', null).executeTakeFirst())?.name;
  }
  return (await tx.selectFrom('lookup_catalogs').select('name').where('code', '=', source.lookupType).where('deleted_at', 'is', null).executeTakeFirst())?.name;
}

/** Id danh mục của nguồn: `function_catalogs.id` (cũ) hoặc `lookup_catalogs.id` (mới). */
export async function sourceCatalogId(tx: Tx, source: ItemSource): Promise<number | null> {
  if (source.kind === 'catalog') return source.catalogId;
  return (await tx.selectFrom('lookup_catalogs').select('id').where('code', '=', source.lookupType).executeTakeFirst())?.id ?? null;
}

/** Tên các mục theo id, chỉ trong các nguồn đã cho (id thuộc nguồn nào thì lấy tên ở nguồn đó). */
export async function itemNamesIn(tx: Tx, sources: readonly ItemSource[], ids: readonly number[]): Promise<Map<number, string>> {
  const names = new Map<number, string>();
  if (ids.length === 0) return names;
  const catalogIds = [...new Set(sources.flatMap((s) => (s.kind === 'catalog' ? [s.catalogId] : [])))];
  const lookupTypes = [...new Set(sources.flatMap((s) => (s.kind === 'lookup' ? [s.lookupType] : [])))];
  if (catalogIds.length > 0) {
    const rows = await tx.selectFrom('function_catalog_items').select(['id', 'name']).where('catalog_id', 'in', catalogIds).where('id', 'in', [...ids]).execute();
    for (const r of rows) names.set(r.id, r.name);
  }
  if (lookupTypes.length > 0) {
    const rows = await tx.selectFrom('lookup_items').select(['id', 'name']).where('type', 'in', lookupTypes).where('id', 'in', [...ids]).execute();
    for (const r of rows) names.set(r.id, r.name);
  }
  return names;
}
