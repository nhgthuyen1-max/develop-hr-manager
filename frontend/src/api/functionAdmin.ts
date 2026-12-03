import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';
import { FUNCTIONS_QUERY_KEY, type CatalogItem, type FieldOptions, type FieldType, type FunctionDefinition, type FunctionField } from './functions';
import { normalizeText } from '../utils/normalize';

/** Danh sách chức năng cho ADMIN (gồm chức năng đang tắt). Khóa nằm dưới `['functions']` nên invalidate chung được. */
export const ADMIN_FUNCTIONS_QUERY_KEY = [...FUNCTIONS_QUERY_KEY, 'admin'] as const;

export const fetchAdminFunctions = async (): Promise<FunctionDefinition[]> =>
  (await apiFetch<{ data: FunctionDefinition[] }>('/functions', { query: { includeInactive: true } })).data;

export const useAdminFunctions = () => useQuery({ queryKey: ADMIN_FUNCTIONS_QUERY_KEY, queryFn: fetchAdminFunctions });

export const MAX_FIELDS = 40;
export const MAX_FILTERABLE = 8;
export const SLUG_MAX_LENGTH = 50;

/** Giống `slugify` của backend: "Năm tốt nghiệp" → `nam_tot_nghiep`. */
export function slugify(input: string): string {
  return normalizeText(input)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/_+$/, '');
}

export interface FunctionInput {
  name: string;
  code?: string;
  description?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}
export type FunctionSummary = Omit<FunctionDefinition, 'fields' | 'catalogs'>;

export const createFunction = (input: FunctionInput): Promise<FunctionSummary> => apiFetch('/functions', { method: 'POST', body: input });
export const updateFunction = (id: number, input: Partial<Omit<FunctionInput, 'code'>>): Promise<FunctionSummary> =>
  apiFetch(`/functions/${id}`, { method: 'PATCH', body: input });

export interface FieldInput {
  label: string;
  type: FieldType;
  required: boolean;
  filterable: boolean;
  showInList: boolean;
  options: FieldOptions;
}
export interface FieldSaveResult extends FunctionField {
  /** Chỉ có khi sửa (PATCH): ví dụ "12 bản ghi đang thiếu giá trị". */
  warnings?: string[];
}

export const createField = (functionId: number, input: FieldInput): Promise<FunctionField> =>
  apiFetch(`/functions/${functionId}/fields`, { method: 'POST', body: input });
export const updateField = (fieldId: number, input: Partial<FieldInput>): Promise<FieldSaveResult> =>
  apiFetch(`/fields/${fieldId}`, { method: 'PATCH', body: input });
export const reorderFields = (functionId: number, fieldIds: number[]): Promise<{ data: FunctionField[] }> =>
  apiFetch(`/functions/${functionId}/fields/order`, { method: 'PUT', body: { fieldIds } });

export const createCatalog = (functionId: number, name: string): Promise<{ id: number; name: string }> =>
  apiFetch(`/functions/${functionId}/catalogs`, { method: 'POST', body: { name } });
export const renameCatalog = (catalogId: number, name: string): Promise<{ id: number; name: string }> =>
  apiFetch(`/catalogs/${catalogId}`, { method: 'PATCH', body: { name } });

export interface CatalogItemInput {
  code?: string;
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
}
export const createCatalogItem = (catalogId: number, input: CatalogItemInput & { code: string; name: string }): Promise<CatalogItem> =>
  apiFetch(`/catalogs/${catalogId}/items`, { method: 'POST', body: input });
export const updateCatalogItem = (itemId: number, input: Omit<CatalogItemInput, 'code'>): Promise<CatalogItem> =>
  apiFetch(`/catalog-items/${itemId}`, { method: 'PATCH', body: input });
