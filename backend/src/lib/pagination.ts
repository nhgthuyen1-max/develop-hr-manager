export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

export interface PageParams {
  page: number;
  pageSize: number;
  offset: number;
}

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

function toPositiveInt(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/** pageSize mặc định 50, lớn hơn tối đa thì ép về tối đa (PLAN US-11). */
export function parsePagination(
  query: { page?: unknown; pageSize?: unknown },
  defaults: { pageSize?: number; maxPageSize?: number } = {},
): PageParams {
  const maxPageSize = defaults.maxPageSize ?? MAX_PAGE_SIZE;
  const page = toPositiveInt(query.page) ?? 1;
  const requested = toPositiveInt(query.pageSize) ?? defaults.pageSize ?? DEFAULT_PAGE_SIZE;
  const pageSize = Math.min(requested, maxPageSize);
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function toPage<T>(data: T[], total: number, params: PageParams): Page<T> {
  return { data, total, page: params.page, pageSize: params.pageSize };
}
