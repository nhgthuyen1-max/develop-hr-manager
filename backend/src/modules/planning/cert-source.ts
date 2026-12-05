import { normalize } from '../../lib/normalize';
import type { Tx } from '../../lib/soft-delete';

/** Tên chức năng chứa chứng chỉ quản lý (so khớp không dấu, không phân biệt hoa thường). */
export const CERT_FUNCTION_NAME = 'Chứng chỉ quản lý';

export interface CertSource {
  functionId: number;
  fieldId: number;
  fieldKey: string;
  catalogId: number;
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
  const fields = await tx.selectFrom('function_fields').select(['id', 'key', 'label', 'options'])
    .where('function_id', '=', fn.id).where('type', '=', 'catalog').where('deleted_at', 'is', null).orderBy('sort_order').orderBy('id').execute();
  const catalogOf = (options: string): number | null => (JSON.parse(options) as { catalogId?: number }).catalogId ?? null;
  const usable = fields.filter((f) => catalogOf(f.options) !== null);
  const field = usable.find((f) => normalize(f.label).includes('chung chi')) ?? usable[0];
  if (!field) return null;
  return { functionId: fn.id, fieldId: field.id, fieldKey: field.key, catalogId: catalogOf(field.options) as number };
}
