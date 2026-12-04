import type { FunctionDefinition, FunctionField } from '../../../api/functions';
import type { CriterionSource } from '../../../api/planning';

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

/** Các mục đã xếp bậc của một nguồn (PRO, POLITICAL, MGMT_CERT), tên lấy từ danh mục của trường nguồn; sắp theo bậc tăng. */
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

/** Mọi mục chưa xóa của danh mục nguồn (không cần xếp bậc), sắp theo tên; rỗng khi chưa đặt nguồn. */
export function allItemsOf(source: CriterionSource | undefined, functions: FunctionDefinition[] | undefined): CertItem[] {
  if (!source || source.functionId === null || source.fieldId === null) return [];
  const definition = functions?.find((fn) => fn.id === source.functionId);
  const field = definition?.fields.find((candidate) => candidate.id === source.fieldId);
  const catalog = definition?.catalogs.find((candidate) => candidate.id === field?.options.catalogId);
  return (catalog?.items ?? [])
    .filter((item) => !item.deleted)
    .map((item) => ({ id: item.id, name: item.name, code: item.code, isActive: item.isActive }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

export const CRITERION_TITLES = {
  PRO: 'Trình độ chuyên môn',
  POLITICAL: 'Lý luận chính trị',
  MGMT_CERT: 'Chứng chỉ quản lý',
  EXPERIENCE: 'Kinh nghiệm giữ chức vụ',
} as const;

export const NO_SOURCE_MESSAGE = 'Chưa chọn nguồn dữ liệu — cấu hình ở tab Nguồn tiêu chí.';
