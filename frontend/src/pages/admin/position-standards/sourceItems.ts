import { useFunctions, type FunctionDefinition, type FunctionField } from '../../../api/functions';
import { useLookupItems, type LookupItem } from '../../../api/lookups';
import { useCriteriaSources, type CriterionSource } from '../../../api/planning';
import { useCertSource, useMajorSource } from '../../../api/positionStandards';
import type { ComboboxOption } from '../../../components/ui/Combobox';

export interface RankedItem {
  id: number;
  name: string;
  code: string;
  rank: number;
  isActive: boolean;
}

/** Danh mục chức vụ dùng cho cấp bậc, không làm nguồn xếp bậc tiêu chí (UI-SPEC 20.10, điểm mở U4). */
const POSITION_LOOKUP = 'POSITION';

/** Danh mục đích của một trường kiểu Danh mục (`lookup`); `undefined` với kiểu khác. */
export const lookupTypeOf = (field: FunctionField | undefined): string | undefined => (field?.type === 'lookup' ? field.options.lookupType : undefined);

/** Trường kiểu Danh mục đủ điều kiện làm nguồn PRO/POLITICAL/MGMT_CERT/loại kinh nghiệm: `lookup` có đích khác Chức vụ. */
export const isSourceField = (field: FunctionField): boolean => {
  const type = lookupTypeOf(field);
  return type !== undefined && type !== POSITION_LOOKUP;
};

export const sourceFieldsOf = (definition: FunctionDefinition | undefined): FunctionField[] => (definition?.fields ?? []).filter(isSourceField);

/** Mã danh mục đích của nguồn đã lưu (PRO, POLITICAL); `undefined` khi chưa cấu hình hoặc trường không còn. */
export function sourceLookupType(source: CriterionSource | undefined, functions: FunctionDefinition[] | undefined): string | undefined {
  if (!source || source.functionId === null || source.fieldId === null) return undefined;
  const definition = functions?.find((fn) => fn.id === source.functionId);
  return lookupTypeOf(definition?.fields.find((candidate) => candidate.id === source.fieldId));
}

/** Các mục đã xếp bậc của một nguồn (PRO, POLITICAL), tên lấy từ danh mục đích của trường nguồn; sắp theo bậc tăng. */
export function rankedItemsFrom(source: CriterionSource | undefined, items: LookupItem[] | undefined): RankedItem[] {
  if (!source) return [];
  const rankOf = new Map(source.ranks.map((rank) => [rank.catalogItemId, rank.rankValue]));
  return (items ?? [])
    .filter((item) => rankOf.has(item.id) && !item.deleted)
    .map((item) => ({ id: item.id, name: item.name, code: item.code, rank: rankOf.get(item.id) as number, isActive: item.isActive }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'vi'));
}

/** Mục đã xếp bậc của nguồn, nạp tên từ `GET /lookups/:type` (kể cả mục đã ẩn). */
export function useRankedItems(source: CriterionSource | undefined, functions: FunctionDefinition[] | undefined) {
  const query = useLookupItems(sourceLookupType(source, functions) ?? '');
  return { items: rankedItemsFrom(source, query.data), isError: query.isError, refetch: query.refetch };
}

/** Tra tên mục theo id cho tiêu chuẩn: PRO/POLITICAL/loại từ danh mục của nguồn, chứng chỉ và chuyên ngành từ nguồn của chúng; mục ẩn kèm "(đã ẩn)". */
export function useItemNames(): (id: number) => string {
  const sources = useCriteriaSources();
  const functions = useFunctions();
  const cert = useCertSource();
  const major = useMajorSource();
  const find = (criterion: CriterionSource['criterion']) => sources.data?.find((source) => source.criterion === criterion);
  const pro = useLookupItems(sourceLookupType(find('PRO'), functions.data) ?? '');
  const political = useLookupItems(sourceLookupType(find('POLITICAL'), functions.data) ?? '');
  const names = new Map<number, string>();
  const add = (items: Array<{ id: number; name: string; isActive: boolean }> | undefined) => {
    for (const item of items ?? []) names.set(item.id, item.isActive ? item.name : `${item.name} (đã ẩn)`);
  };
  add(pro.data);
  add(political.data);
  add(cert.data?.items);
  add(major.data?.items);
  return (id) => names.get(id) ?? `Mục #${id}`;
}

export interface CertItem {
  id: number;
  name: string;
  code: string;
  isActive: boolean;
}

export const CRITERION_TITLES = {
  PRO: 'Trình độ chuyên môn',
  POLITICAL: 'Lý luận chính trị',
  EXPERIENCE: 'Kinh nghiệm giữ chức vụ',
} as const;

export const NO_SOURCE_MESSAGE = 'Chưa chọn nguồn dữ liệu — cấu hình ở Quản trị › Nguồn dữ liệu tiêu chí.';

/** Tùy chọn Combobox cho mục đã xếp bậc, loại các mục đang bị ô khác chiếm (`exclude`); `keep` mất xếp bậc vẫn hiện để bỏ được. */
export function rankedOptions(items: RankedItem[], keep: number | null, exclude: number | null = null): ComboboxOption[] {
  const options: ComboboxOption[] = items
    .filter((item) => item.id !== exclude)
    .map((item) => ({ value: item.id, label: item.name, code: item.code, isActive: item.isActive, description: `bậc ${item.rank}` }));
  if (keep !== null && !options.some((option) => option.value === keep)) options.push({ value: keep, label: `Mục #${keep} (không còn xếp bậc)`, isActive: false });
  return options;
}
