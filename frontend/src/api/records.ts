import { useQueries, useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';
import type { LinkedRef } from './lookups';

export interface RecordDto {
  id: number;
  functionId: number;
  employeeId: number;
  staffCode: string;
  data: Record<string, unknown>;
  /** Biểu ghi liên kết của trường `lookup` (theo khóa trường): tên hiển thị, đã ẩn/xóa. */
  refs?: Record<string, LinkedRef>;
  /** Giá trị trường `lookup_attr` theo danh mục hiện hành (theo khóa trường). */
  attrs?: Record<string, unknown>;
  /** Lớp đào tạo sinh ra bản ghi (chỉ đọc ở hồ sơ); null nếu nhập trực tiếp. */
  trainingCourseId?: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export const recordsKey = (employeeId: number, functionId: number) => ['records', employeeId, functionId] as const;

export const fetchRecords = async (employeeId: number, functionId: number): Promise<RecordDto[]> =>
  (await apiFetch<{ data: RecordDto[] }>(`/employees/${employeeId}/records`, { query: { functionId } })).data;

export const createRecord = (employeeId: number, functionId: number, data: Record<string, unknown>): Promise<RecordDto> =>
  apiFetch(`/employees/${employeeId}/records`, { method: 'POST', body: { functionId, data } });

export const updateRecord = (employeeId: number, recordId: number, data: Record<string, unknown>, version: number): Promise<RecordDto> =>
  apiFetch(`/employees/${employeeId}/records/${recordId}`, { method: 'PATCH', body: { data, version } });

/** Bản ghi của một chức năng (tải khi component dùng nó được mount — tức khi mở tab lần đầu). */
export const useRecords = (employeeId: number, functionId: number) =>
  useQuery({ queryKey: recordsKey(employeeId, functionId), queryFn: () => fetchRecords(employeeId, functionId) });

/** Bản ghi đã tải của từng chức năng (chỉ đọc cache, không tự gọi API). */
export function useLoadedRecordLists(employeeId: number, functionIds: number[]): Map<number, RecordDto[]> {
  const results = useQueries({
    queries: functionIds.map((functionId) => ({
      queryKey: recordsKey(employeeId, functionId),
      queryFn: () => fetchRecords(employeeId, functionId),
      enabled: false,
    })),
  });
  return new Map(functionIds.flatMap((id, index) => (results[index].data ? [[id, results[index].data as RecordDto[]] as [number, RecordDto[]]] : [])));
}

/** Số bản ghi đã tải của từng chức năng — hiện cạnh tên tab. */
export function useLoadedRecordCounts(employeeId: number, functionIds: number[]): Map<number, number> {
  const lists = useLoadedRecordLists(employeeId, functionIds);
  return new Map([...lists].map(([id, list]) => [id, list.length]));
}
