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
