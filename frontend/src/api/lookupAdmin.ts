import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';
import type { CodeItem, Department } from './lookups';

export interface LookupTypeInfo {
  type: string;
  label: string;
}

/** Nhóm danh mục đang chọn ở trang quản trị. */
export type LookupGroup = { kind: 'unit' } | { kind: 'department' } | { kind: 'lookup'; type: string };

export const groupKey = (group: LookupGroup): string => (group.kind === 'lookup' ? `lookup:${group.type}` : group.kind);

export const fetchLookupTypes = async (): Promise<LookupTypeInfo[]> => (await apiFetch<{ data: LookupTypeInfo[] }>('/lookups/types')).data;
export const useLookupTypes = () => useQuery({ queryKey: ['admin-lookups', 'types'], queryFn: fetchLookupTypes, staleTime: Infinity });

/** Liệt kê mục của một nhóm (không gồm mục đã xóa — chúng nằm ở Thùng rác; mục ẩn vẫn có `isActive=false`). */
export async function fetchGroupItems(group: LookupGroup, unitId: number | null): Promise<Array<CodeItem | Department>> {
  const path = group.kind === 'unit' ? '/units' : group.kind === 'department' ? '/departments' : `/lookups/${group.type}`;
  const query = group.kind === 'department' ? { unitId } : undefined;
  return (await apiFetch<{ data: Array<CodeItem | Department> }>(path, { query })).data;
}

export const useGroupItems = (group: LookupGroup, unitId: number | null) =>
  useQuery({
    queryKey: ['admin-lookups', groupKey(group), unitId],
    queryFn: () => fetchGroupItems(group, unitId),
    enabled: group.kind !== 'department' || unitId !== null,
  });

export interface ItemInput {
  code?: string;
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
  unitId?: number;
  /** Chỉ danh mục Chức vụ (PATCH): 1–20 hoặc `null` để bỏ cấp. */
  rankLevel?: number | null;
}

const basePath = (group: LookupGroup): string => (group.kind === 'unit' ? '/units' : group.kind === 'department' ? '/departments' : `/lookups/${group.type}`);

export const createGroupItem = (group: LookupGroup, input: ItemInput & { code: string; name: string }): Promise<CodeItem> =>
  apiFetch(basePath(group), { method: 'POST', body: input });
export const updateGroupItem = (group: LookupGroup, id: number, input: Omit<ItemInput, 'code' | 'unitId'>): Promise<CodeItem> =>
  apiFetch(`${basePath(group)}/${id}`, { method: 'PATCH', body: input });

/** Sau khi sửa danh mục: tải lại cả bảng quản trị lẫn các danh sách chọn ở form hồ sơ/bộ lọc. */
export function useInvalidateLookups(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all(['admin-lookups', 'units', 'departments', 'lookups'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  };
}
