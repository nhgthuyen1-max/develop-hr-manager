import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';
import type { LookupItem } from './lookups';

export type CatalogOrigin = 'SYSTEM' | 'FUNCTION' | 'CUSTOM';

/** Danh mục (định nghĩa) — `GET /lookup-catalogs`. */
export interface LookupCatalog {
  id: number;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  isSystem: boolean;
  origin: CatalogOrigin;
  /** Chức năng đã sinh ra danh mục này (danh mục chuyển từ "Danh mục riêng"). */
  originFunction: { id: number; code: string; name: string } | null;
  version: number;
  deleted: boolean;
  itemCount: number;
  fieldCount: number;
}

/** Kiểu trường của danh mục (không có `file`). */
export type CatalogFieldType = 'text' | 'number' | 'date' | 'checkbox' | 'lookup' | 'lookup_attr';

export interface CatalogFieldOptions {
  multiline?: boolean;
  maxLength?: number;
  integer?: boolean;
  min?: number;
  max?: number;
  /** `lookup`: mã danh mục đích. */
  lookupType?: string;
  /** `lookup`: trường của danh mục đích dùng làm nội dung hiển thị (mặc định Tên). */
  displayFieldKey?: string;
  /** `lookup`: chỉ hiện lựa chọn có `target` của biểu ghi đích = giá trị của trường `source` trong cùng nơi. */
  filter?: { sourceFieldKey: string; targetFieldKey: string };
  /** `lookup_attr`: trường liên kết cùng nơi và trường cần lấy từ biểu ghi được liên kết. */
  sourceFieldKey?: string;
  targetFieldKey?: string;
}

export interface CatalogField {
  id: number;
  key: string;
  label: string;
  type: CatalogFieldType;
  sortOrder: number;
  showInList: boolean;
  options: CatalogFieldOptions;
}

export interface CatalogDetail extends LookupCatalog {
  fields: CatalogField[];
}

/** Một dòng "nơi dùng" (409 xóa, `GET /lookup-catalogs/:id/usages`): nơi trỏ tới danh mục hoặc số lượng dùng biểu ghi. */
export type UsageEntry =
  | { kind: 'catalogField'; catalog: string; field: string }
  | { kind: 'functionField'; function: string; field: string }
  | { kind: 'criteriaSource'; criterion: string; function: string }
  | { kind: string; label?: string; count?: number; [extra: string]: unknown };

export interface UsageList {
  usages: UsageEntry[];
  /** Số nơi dùng không liệt kê hết (backend cắt ở 20 dòng). */
  more: number;
}

export const CATALOGS_KEY = ['lookup-catalogs'] as const;

export interface CatalogInput {
  name: string;
  code?: string;
  description?: string | null;
}
export type CatalogPatch = Partial<Pick<CatalogInput, 'name' | 'description'>> & { sortOrder?: number; isActive?: boolean; version?: number };

export const fetchCatalogs = async (includeInactive = true): Promise<LookupCatalog[]> =>
  (await apiFetch<{ data: LookupCatalog[] }>('/lookup-catalogs', { query: { includeInactive } })).data;
export const fetchCatalog = (id: number): Promise<CatalogDetail> => apiFetch(`/lookup-catalogs/${id}`);
export const fetchCatalogUsages = (id: number): Promise<UsageList> => apiFetch(`/lookup-catalogs/${id}/usages`);
export const createCatalog = (input: CatalogInput): Promise<LookupCatalog> => apiFetch('/lookup-catalogs', { method: 'POST', body: input });
export const updateCatalog = (id: number, input: CatalogPatch): Promise<LookupCatalog> => apiFetch(`/lookup-catalogs/${id}`, { method: 'PATCH', body: input });

export interface CatalogFieldInput {
  label: string;
  type: CatalogFieldType;
  showInList?: boolean;
  options?: CatalogFieldOptions;
}
export const createCatalogField = (catalogId: number, input: CatalogFieldInput): Promise<CatalogField> =>
  apiFetch(`/lookup-catalogs/${catalogId}/fields`, { method: 'POST', body: input });
export const updateCatalogField = (fieldId: number, input: Partial<CatalogFieldInput & { sortOrder: number }>): Promise<CatalogField> =>
  apiFetch(`/lookup-fields/${fieldId}`, { method: 'PATCH', body: input });
export const reorderCatalogFields = async (catalogId: number, fieldIds: number[]): Promise<CatalogField[]> =>
  (await apiFetch<{ data: CatalogField[] }>(`/lookup-catalogs/${catalogId}/fields/order`, { method: 'PUT', body: { fieldIds } })).data;

export interface ItemWrite {
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
  rankLevel?: number | null;
  data?: Record<string, unknown>;
  version?: number;
}
export interface ItemListQuery {
  q?: string;
  active?: boolean;
  includeDeleted?: boolean;
  filterField?: string;
  filterValue?: number | string;
}
export const fetchCatalogItems = async (code: string, query: ItemListQuery = {}): Promise<LookupItem[]> =>
  (await apiFetch<{ data: LookupItem[] }>(`/lookups/${encodeURIComponent(code)}`, { query: { ...query } })).data;
export const createCatalogItem = (code: string, input: ItemWrite & { code: string; name: string }): Promise<LookupItem> =>
  apiFetch(`/lookups/${encodeURIComponent(code)}`, { method: 'POST', body: input });
export const updateCatalogItem = (code: string, id: number, input: ItemWrite): Promise<LookupItem> =>
  apiFetch(`/lookups/${encodeURIComponent(code)}/${id}`, { method: 'PATCH', body: input });

export const useCatalogs = () => useQuery({ queryKey: [...CATALOGS_KEY, 'list'], queryFn: () => fetchCatalogs() });
export const useCatalog = (id: number | null) =>
  useQuery({ queryKey: [...CATALOGS_KEY, 'detail', id], queryFn: () => fetchCatalog(id as number), enabled: id !== null });

export const catalogItemsKey = (code: string) => ['admin-lookups', 'items', code] as const;
export const useCatalogItems = (code: string | null, query: ItemListQuery = {}) =>
  useQuery({ queryKey: [...catalogItemsKey(code ?? ''), query], queryFn: () => fetchCatalogItems(code as string, { includeDeleted: false, ...query }), enabled: code !== null });

/** Sau khi sửa danh mục/trường/biểu ghi: tải lại mọi nơi đọc danh mục (quản trị, ô chọn trong hồ sơ, định nghĩa chức năng). */
export function useInvalidateCatalogs(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all(
      ['lookup-catalogs', 'admin-lookups', 'units', 'departments', 'lookups', 'functions'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );
  };
}
