import { normalize } from '../../lib/normalize';
import type { Tx } from '../../lib/soft-delete';
import { itemSourceOf, sourceCatalogId, type ItemSource } from './item-source';

/** Tên chức năng chứa chứng chỉ quản lý (so khớp không dấu, không phân biệt hoa thường). */
export const CERT_FUNCTION_NAME = 'Chứng chỉ quản lý';

export interface CertSource {
  functionId: number;
  fieldId: number;
  fieldKey: string;
  /** `function_catalogs.id` (nguồn cũ) hoặc `lookup_catalogs.id` (nguồn thống nhất). */
  catalogId: number;
  itemSource: ItemSource;
}

/**
 * Nguồn chứng chỉ quản lý = chức năng chưa xóa có tên "Chứng chỉ quản lý". Trường nguồn là trường danh mục (catalog)
 * chưa xóa có tên chứa "chứng chỉ", nếu không có thì trường danh mục đầu tiên (theo thứ tự hiển thị).
 * Không có chức năng hoặc không có trường danh mục → `null`.
 */
export async function findCertSource(tx: Tx): Promise<CertSource | null> {
  const wanted = normalize(CERT_FUNCTION_NAME);
  const functions = await tx.selectFrom('functions').select(['id', 'name']).where('deleted_at', 'is', null).orderBy('id').execute();
  const fn = functions.find((f) => normalize(f.name) === wanted);
  if (!fn) return null;
  const fields = await tx.selectFrom('function_fields').select(['id', 'key', 'label', 'type', 'options'])
    .where('function_id', '=', fn.id).where('type', 'in', ['catalog', 'lookup']).where('deleted_at', 'is', null).orderBy('sort_order').orderBy('id').execute();
  const usable = fields.flatMap((f) => { const itemSource = itemSourceOf(f.type, f.options); return itemSource === null ? [] : [{ ...f, itemSource }]; });
  const field = usable.find((f) => normalize(f.label).includes('chung chi')) ?? usable[0];
  if (!field) return null;
  return { functionId: fn.id, fieldId: field.id, fieldKey: field.key, catalogId: (await sourceCatalogId(tx, field.itemSource)) as number, itemSource: field.itemSource };
}
