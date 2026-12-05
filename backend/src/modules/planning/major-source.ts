import { normalize } from '../../lib/normalize';
import type { Tx } from '../../lib/soft-delete';

/** Tên danh mục chứa chuyên ngành (so khớp không dấu, không phân biệt hoa thường). */
export const MAJOR_CATALOG_NAME = 'Chuyên ngành';
const MAJOR_KEY = normalize(MAJOR_CATALOG_NAME);

export type MajorSourceStatus = 'OK' | 'NO_PRO_SOURCE' | 'NO_MAJOR_FIELD';

export interface MajorSource {
  status: MajorSourceStatus;
  /** Chức năng nguồn Trình độ chuyên môn (`null` khi `NO_PRO_SOURCE`). */
  functionId: number | null;
  functionName: string | null;
  /** Trường Danh mục chứa chuyên ngành (`null` khi chưa có). */
  fieldId: number | null;
  fieldKey: string | null;
  catalogId: number | null;
}

const NONE: Omit<MajorSource, 'status'> = { functionId: null, functionName: null, fieldId: null, fieldKey: null, catalogId: null };

interface Candidate { id: number; key: string; label: string; catalogId: number; catalogName: string; sortOrder: number }

/**
 * Nguồn chuyên ngành = trường kiểu Danh mục trong chức năng đang là nguồn PRO (chưa xóa), khác trường PRO, có danh mục:
 * ưu tiên (1) danh mục tên "Chuyên ngành", (2) trường có nhãn chứa "chuyên ngành"; nhiều ứng viên → theo `sort_order`, `id`.
 * Không lấy trường danh mục đầu tiên làm dự phòng (tránh chọn nhầm "Loại bằng").
 */
export async function findMajorSource(tx: Tx): Promise<MajorSource> {
  const source = await tx.selectFrom('criteria_sources as s')
    .innerJoin('functions as f', 'f.id', 's.function_id')
    .innerJoin('function_fields as pf', 'pf.id', 's.field_id')
    .select(['f.id as functionId', 'f.name as functionName', 'pf.id as proFieldId'])
    .where('s.criterion', '=', 'PRO').where('f.deleted_at', 'is', null).where('pf.deleted_at', 'is', null)
    .executeTakeFirst();
  if (!source) return { status: 'NO_PRO_SOURCE', ...NONE };
  const base = { functionId: source.functionId, functionName: source.functionName };
  const fields = await tx.selectFrom('function_fields').select(['id', 'key', 'label', 'options', 'sort_order'])
    .where('function_id', '=', source.functionId).where('type', '=', 'catalog').where('deleted_at', 'is', null).where('id', '!=', source.proFieldId)
    .orderBy('sort_order').orderBy('id').execute();
  const catalogs = await tx.selectFrom('function_catalogs').select(['id', 'name']).where('function_id', '=', source.functionId).where('deleted_at', 'is', null).execute();
  const catalogName = new Map(catalogs.map((c) => [c.id, c.name]));
  const candidates: Candidate[] = [];
  for (const f of fields) {
    const catalogId = (JSON.parse(f.options) as { catalogId?: number }).catalogId;
    const name = catalogId === undefined ? undefined : catalogName.get(catalogId);
    if (catalogId !== undefined && name !== undefined) candidates.push({ id: f.id, key: f.key, label: f.label, catalogId, catalogName: name, sortOrder: f.sort_order });
  }
  const chosen = candidates.find((c) => normalize(c.catalogName) === MAJOR_KEY) ?? candidates.find((c) => normalize(c.label).includes(MAJOR_KEY));
  if (!chosen) return { status: 'NO_MAJOR_FIELD', ...base, fieldId: null, fieldKey: null, catalogId: null };
  return { status: 'OK', ...base, fieldId: chosen.id, fieldKey: chosen.key, catalogId: chosen.catalogId };
}
