import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';
import { downloadBlob, type DownloadedFile } from './download';

export type MissingGroup = 'general' | 'photo' | 'functions' | 'training';

export interface MissingFieldItem {
  key: string;
  label: string;
  group: MissingGroup;
}

export interface MissingFunctionGroup {
  functionId: number;
  name: string;
  items: MissingFieldItem[];
}

export interface MissingFieldCatalog {
  general: MissingFieldItem[];
  photo: MissingFieldItem[];
  functions: MissingFunctionGroup[];
  training: MissingFieldItem[];
}

export interface MissingInfoRow {
  id: number;
  staffCode: string;
  fullName: string;
  status: string;
  unit: { id: number; name: string };
  department: { id: number; name: string };
  /** Khóa các trường còn thiếu, theo thứ tự đã chọn. */
  missing: string[];
  missingCount: number;
}

export interface MissingInfoPageResult {
  data: MissingInfoRow[];
  total: number;
  page: number;
  pageSize: number;
}

/** Điều kiện rà soát (đúng như trên URL). */
export interface MissingInfoParams {
  fields: string[];
  unitId?: number;
  departmentId?: number;
  employeeTypeId?: number;
  includeLeft?: boolean;
  q?: string;
  page?: number;
  pageSize?: number;
}

export const MAX_MISSING_FIELDS = 30;
/** Quá ngưỡng này máy chủ từ chối xuất Excel (400). */
export const EXPORT_MAX_ROWS = 5000;
export const MISSING_PAGE_SIZES = [20, 50, 100];
export const DEFAULT_MISSING_PAGE_SIZE = 50;

const toQuery = (params: MissingInfoParams) => ({
  fields: params.fields.join(','),
  unitId: params.unitId,
  departmentId: params.departmentId,
  employeeTypeId: params.employeeTypeId,
  includeLeft: params.includeLeft ? 'true' : undefined,
  q: params.q,
  page: params.page,
  pageSize: params.pageSize,
});

export const getFields = (): Promise<MissingFieldCatalog> => apiFetch<MissingFieldCatalog>('/missing-info/fields');

export const getMissing = (params: MissingInfoParams, signal?: AbortSignal): Promise<MissingInfoPageResult> =>
  apiFetch<MissingInfoPageResult>('/missing-info', { query: toQuery(params), signal });

export const exportMissing = (params: MissingInfoParams): Promise<DownloadedFile> =>
  downloadBlob('/missing-info/export', toQuery({ ...params, page: undefined, pageSize: undefined }));

const FIELDS_STALE_MS = 5 * 60 * 1000;

export const useMissingFields = () => useQuery({ queryKey: ['missing-info', 'fields'], queryFn: getFields, staleTime: FIELDS_STALE_MS });
