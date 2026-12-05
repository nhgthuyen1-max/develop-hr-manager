import { apiFetch } from './client';
import type { Page } from './employees';

export interface TrashItem {
  entity: string;
  id: number;
  label: string;
  deletedAt: string;
  deletedBy: number | null;
  deletedByName: string | null;
}

export const fetchTrash = (entity: string, page: number, pageSize: number): Promise<Page<TrashItem>> => apiFetch('/trash', { query: { entity, page, pageSize } });
export const restoreTrashItem = (entity: string, id: number): Promise<{ id: number; restored: true }> =>
  apiFetch(`/trash/${encodeURIComponent(entity)}/${id}/restore`, { method: 'POST' });

export interface PurgeRequestResult {
  token: string;
  confirmText: string;
  /** Mô tả bằng chữ số bản ghi/tệp sẽ bị xóa theo. */
  impact: string;
}

/** Xóa vĩnh viễn 2 bước (chỉ ADMIN, chỉ mục đang ở Thùng rác): bước 1 lấy token + mã xác nhận. */
export const requestPurge = (entity: string, id: number): Promise<PurgeRequestResult> =>
  apiFetch(`/trash/${encodeURIComponent(entity)}/${id}/purge-request`, { method: 'POST' });

export const confirmPurge = (entity: string, id: number, confirmToken: string, confirmText: string): Promise<{ id: number; purged: true }> =>
  apiFetch(`/trash/${encodeURIComponent(entity)}/${id}`, { method: 'DELETE', body: { confirmToken, confirmText } });
