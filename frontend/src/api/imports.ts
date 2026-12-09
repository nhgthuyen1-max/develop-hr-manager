import { apiFetch } from './client';
import { downloadBlob, saveBlob, type DownloadedFile } from './download';
import type { Page } from './employees';
import { todayCompact } from '../utils/date';

export type ImportTarget = 'employees' | 'function' | 'catalog' | 'training';
export type ImportMode = 'CREATE' | 'UPDATE' | 'UPSERT';
export type DuplicatePolicy = 'SKIP' | 'ALLOW';
export type ImportStatus = 'VALIDATED' | 'COMMITTING' | 'COMMITTED' | 'ROLLED_BACK' | 'FAILED' | 'RESTORE_FAILED' | 'EXPIRED';

/** Một lỗi ô/dòng; `row` là số hàng thật trong Excel. */
export interface RowIssue {
  row: number;
  column: string;
  key: string;
  label: string;
  value: string | null;
  message: string;
}

export type PreviewStatus = 'OK' | 'ERROR' | 'DUPLICATE' | 'CREATE' | 'UPDATE' | 'UNCHANGED';

export interface PreviewRow {
  row: number;
  status: PreviewStatus;
  values: Record<string, string | null>;
  errors: string[];
}

export interface ValidateResult {
  importId: string;
  status: ImportStatus;
  target: ImportTarget;
  mode: ImportMode;
  duplicatePolicy: DuplicatePolicy;
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  toCreate: number;
  toUpdate: number;
  unchanged: number;
  warnings: string[];
  errors: RowIssue[];
  errorsTruncated: boolean;
  preview: PreviewRow[];
}

export interface ValidateParams {
  target: ImportTarget;
  functionId?: number;
  /** Chỉ khi `target = 'catalog'`: danh mục nhận biểu ghi (mỗi tệp một danh mục). */
  catalogId?: number;
  /** Chỉ khi `target = 'training'`: mã loại hình (mỗi tệp một loại hình). */
  trainingType?: string;
  mode: ImportMode;
  duplicatePolicy: DuplicatePolicy;
}

export interface CommitResult {
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  backupId: string;
}

export interface ImportSummary {
  id: string;
  target: ImportTarget;
  functionId: number | null;
  catalogId?: number | null;
  mode: ImportMode;
  duplicatePolicy: DuplicatePolicy;
  fileName: string;
  status: ImportStatus;
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  createdAt: string;
  expiresAt: string | null;
  committedAt: string | null;
  finishedAt: string | null;
}

export interface ImportHistoryRow extends ImportSummary {
  user: { id: number; fullName: string };
  functionName: string | null;
  catalogName?: string | null;
  trainingTypeName?: string | null;
}

export interface ImportDetail extends ImportSummary {
  backupId: string | null;
  failedRow: number | null;
  rollbackMethod: 'TRANSACTION' | 'SNAPSHOT' | string | null;
  message: string | null;
  /** Chỉ ADMIN. */
  backupPath?: string;
  warnings: string[];
  filesAvailable: boolean;
  errors: Page<RowIssue>;
}

export interface HistoryFilters {
  userId?: number;
  target?: ImportTarget;
  status?: ImportStatus;
  from?: string;
  to?: string;
}

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

export const templatePath = (target: ImportTarget, id?: number): string => {
  if (target === 'employees') return '/imports/templates/employees';
  return target === 'catalog' ? `/imports/templates/catalogs/${id}` : `/imports/templates/functions/${id}`;
};

/** Tải biểu mẫu và lưu xuống máy; tên lấy từ `Content-Disposition`, không có thì tự đặt. */
export async function downloadTemplate(target: ImportTarget, functionId?: number, functionCode?: string): Promise<void> {
  const file = await downloadBlob(templatePath(target, functionId));
  const fallback = target === 'employees' ? `mau-nhap-ho-so-${todayCompact()}.xlsx` : `mau-nhap-${functionCode ?? functionId}-${todayCompact()}.xlsx`;
  saveBlob(file.blob, file.fileName ?? fallback);
}

/** Tải biểu mẫu nhập lớp đào tạo, bồi dưỡng của một loại hình (`typeCode` = mã mục `LOAI_HINH_DAO_TAO`). */
export async function downloadTrainingTemplate(typeCode: string): Promise<void> {
  const file = await downloadBlob(`/imports/templates/training/${encodeURIComponent(typeCode)}`);
  saveBlob(file.blob, file.fileName ?? `mau-nhap-dao-tao-${typeCode.toLowerCase()}-${todayCompact()}.xlsx`);
}

/** Tải biểu mẫu nhập biểu ghi của một danh mục (chỉ ADMIN); tên tệp lấy từ máy chủ. */
export async function downloadCatalogTemplate(catalogId: number, catalogCode: string): Promise<void> {
  const file = await downloadBlob(templatePath('catalog', catalogId));
  saveBlob(file.blob, file.fileName ?? `mau-nhap-danh-muc-${catalogCode.toLowerCase()}-${todayCompact()}.xlsx`);
}

export const errorFilePath = (importId: string): string => `/imports/${encodeURIComponent(importId)}/error-file`;

export const downloadErrorFile = (importId: string): Promise<DownloadedFile> => downloadBlob(errorFilePath(importId));

export function validateImport(file: File, params: ValidateParams): Promise<ValidateResult> {
  const form = new FormData();
  form.append('file', file);
  form.append('target', params.target);
  if (params.functionId !== undefined) form.append('functionId', String(params.functionId));
  if (params.catalogId !== undefined) form.append('catalogId', String(params.catalogId));
  if (params.trainingType !== undefined) form.append('trainingType', params.trainingType);
  form.append('mode', params.mode);
  form.append('duplicatePolicy', params.duplicatePolicy);
  return apiFetch('/imports/validate', { method: 'POST', body: form });
}

export const commitImport = (importId: string): Promise<CommitResult> => apiFetch(`/imports/${encodeURIComponent(importId)}/commit`, { method: 'POST' });

export const fetchImportDetail = (importId: string, page = 1, pageSize = 100): Promise<ImportDetail> =>
  apiFetch(`/imports/${encodeURIComponent(importId)}`, { query: { page, pageSize } });

export const fetchImports = (filters: HistoryFilters, page: number, pageSize: number): Promise<Page<ImportHistoryRow>> =>
  apiFetch('/imports', { query: { ...filters, page, pageSize } });

export const STATUS_LABEL: Record<ImportStatus, string> = {
  VALIDATED: 'Chờ xác nhận',
  COMMITTING: 'Đang nhập',
  COMMITTED: 'Thành công',
  ROLLED_BACK: 'Đã khôi phục',
  FAILED: 'Thất bại',
  RESTORE_FAILED: 'Khôi phục thất bại',
  EXPIRED: 'Hết hạn',
};
