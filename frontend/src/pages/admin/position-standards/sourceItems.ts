import type { FunctionDefinition, FunctionField } from '../../../api/functions';
import type { CriterionSource } from '../../../api/planning';
import type { ComboboxOption } from '../../../components/ui/Combobox';

export interface RankedItem {
  id: number;
  name: string;
  code: string;
  rank: number;
  isActive: boolean;
}

/** Trường catalog của một chức năng (chỉ chức năng/ trường còn dùng được). */
export const catalogFieldsOf = (definition: FunctionDefinition | undefined): FunctionField[] =>
  (definition?.fields ?? []).filter((field) => field.type === 'catalog');

/** Các mục đã xếp bậc của một nguồn (PRO, POLITICAL), tên lấy từ danh mục của trường nguồn; sắp theo bậc tăng. */
export function rankedItemsOf(source: CriterionSource | undefined, functions: FunctionDefinition[] | undefined): RankedItem[] {
  if (!source || source.functionId === null || source.fieldId === null) return [];
  const definition = functions?.find((fn) => fn.id === source.functionId);
  const field = definition?.fields.find((candidate) => candidate.id === source.fieldId);
  const catalog = definition?.catalogs.find((candidate) => candidate.id === field?.options.catalogId);
  const rankOf = new Map(source.ranks.map((rank) => [rank.catalogItemId, rank.rankValue]));
  return (catalog?.items ?? [])
    .filter((item) => rankOf.has(item.id) && !item.deleted)
    .map((item) => ({ id: item.id, name: item.name, code: item.code, rank: rankOf.get(item.id) as number, isActive: item.isActive }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'vi'));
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
