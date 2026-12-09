import { apiFetch } from './client';

/** Tên `entity` hợp lệ của `POST /api/delete-requests` (PLAN mục 5.6). */
export type DeleteEntity =
  | 'employee'
  | 'record'
  | 'function'
  | 'field'
  | 'catalog'
  | 'catalogItem'
  | 'lookup'
  | 'lookupCatalog'
  | 'lookupField'
  | 'unit'
  | 'department'
  | 'libraryFile'
  | 'planningEntry'
  | 'trainingCourse';

export interface DeleteRequestResult {
  token: string;
  confirmText: string;
  impact: string;
}

export interface DeleteTarget {
  entity: DeleteEntity;
  id: number;
  /** Bắt buộc khi `entity = 'lookup'` (đường dẫn lồng `/lookups/:type/:id`). */
  lookupType?: string;
}

const ROUTE_PREFIX: Record<Exclude<DeleteEntity, 'lookup'>, string> = {
  employee: '/employees',
  record: '/records',
  function: '/functions',
  field: '/fields',
  catalog: '/catalogs',
  catalogItem: '/catalog-items',
  lookupCatalog: '/lookup-catalogs',
  lookupField: '/lookup-fields',
  unit: '/units',
  department: '/departments',
  libraryFile: '/library',
  planningEntry: '/planning-entries',
  trainingCourse: '/training-courses',
};

/** Đường dẫn DELETE của bước 2 theo entity (khớp backend `routePath`). */
export function deletePath({ entity, id, lookupType }: DeleteTarget): string {
  if (entity === 'lookup') {
    if (!lookupType) throw new Error('Thiếu lookupType khi xóa mục danh mục chung');
    return `/lookups/${encodeURIComponent(lookupType)}/${id}`;
  }
  return `${ROUTE_PREFIX[entity]}/${id}`;
}

/** Bước 1: xin token xác nhận + chuỗi cần gõ lại + mô tả tác động. */
export const requestDelete = ({ entity, id }: DeleteTarget): Promise<DeleteRequestResult> =>
  apiFetch<DeleteRequestResult>('/delete-requests', { method: 'POST', body: { entity, id } });

/** Bước 2: xóa mềm kèm token và chuỗi xác nhận. */
export const confirmDelete = (target: DeleteTarget, confirmToken: string, confirmText: string): Promise<{ id: number; deleted: true }> =>
  apiFetch(deletePath(target), { method: 'DELETE', body: { confirmToken, confirmText } });
