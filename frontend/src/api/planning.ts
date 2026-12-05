import { useQuery } from '@tanstack/react-query';
import { ApiError, apiFetch } from './client';

/* ---------- Mục quy hoạch ---------- */

export interface PlanningEntry {
  id: number;
  employeeId: number;
  staffCode: string;
  employeeName: string;
  employeeStatus: 'WORKING' | 'LEFT';
  slot: number;
  positionId: number;
  positionCode: string;
  positionName: string;
  rankLevel: number | null;
  departmentId: number;
  departmentName: string;
  unitId: number;
  termStartYear: number;
  termEndYear: number;
  decisionNo: string | null;
  libraryFile: { id: number; name: string } | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlanningEntryInput {
  positionId: number;
  departmentId: number;
  termStartYear: number;
  termEndYear: number;
  decisionNo: string | null;
  libraryFileId: number | null;
}

export const PLANNING_MAX_ENTRIES = 3;
export const PLANNING_QUERY_KEY = ['planning-entries'] as const;
export const employeePlanningKey = (employeeId: number) => [...PLANNING_QUERY_KEY, 'employee', employeeId] as const;

export const fetchEmployeePlanning = async (employeeId: number): Promise<PlanningEntry[]> =>
  (await apiFetch<{ data: PlanningEntry[] }>(`/employees/${employeeId}/planning-entries`)).data;

export const useEmployeePlanning = (employeeId: number, enabled = true) =>
  useQuery({ queryKey: employeePlanningKey(employeeId), queryFn: () => fetchEmployeePlanning(employeeId), enabled });

/** Số mục quy hoạch đã tải (chỉ đọc cache, không tự gọi API) — hiện ở nhãn tab "Quy hoạch (n/3)". */
export const useLoadedPlanningCount = (employeeId: number): number | undefined =>
  useQuery({ queryKey: employeePlanningKey(employeeId), queryFn: () => fetchEmployeePlanning(employeeId), enabled: false }).data?.length;

export const createPlanningEntry = (employeeId: number, input: PlanningEntryInput): Promise<PlanningEntry> =>
  apiFetch<PlanningEntry>(`/employees/${employeeId}/planning-entries`, { method: 'POST', body: input });

export const updatePlanningEntry = (employeeId: number, entryId: number, input: Partial<PlanningEntryInput> & { version: number }): Promise<PlanningEntry> =>
  apiFetch<PlanningEntry>(`/employees/${employeeId}/planning-entries/${entryId}`, { method: 'PATCH', body: input });

export interface PlanningListParams {
  positionId?: number;
  departmentId?: number;
  unitId?: number;
  q?: string;
  activeOnly?: boolean;
  page?: number;
  pageSize?: number;
}

export interface PlanningPage {
  data: PlanningEntry[];
  total: number;
  page: number;
  pageSize: number;
}

export const fetchPlanningEntries = (params: PlanningListParams): Promise<PlanningPage> =>
  apiFetch<PlanningPage>('/planning-entries', { query: { ...params, activeOnly: params.activeOnly === undefined ? undefined : String(params.activeOnly) } });

export const usePlanningEntries = (params: PlanningListParams) =>
  useQuery({ queryKey: [...PLANNING_QUERY_KEY, 'list', params], queryFn: () => fetchPlanningEntries(params), placeholderData: (previous) => previous });

/* ---------- Chuẩn hóa chức vụ cũ ---------- */

export interface PendingGroup {
  text: string;
  sample: string[];
  rowCount: number;
  employeeCount: number;
}

export interface PendingRow {
  recordId: number;
  employeeId: number;
  staffCode: string;
  fullName: string;
  departmentId: number;
  legacyText: string;
  fromDate: string | null;
  toDate: string | null;
}

export interface PendingPage<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const PENDING_QUERY_KEY = ['planning-pending'] as const;

export interface PendingTextParams {
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface PendingRowParams extends PendingTextParams {
  text: string;
  departmentId?: number;
}

export const fetchPendingGroups = (params: PendingTextParams): Promise<PendingPage<PendingGroup>> =>
  apiFetch('/planning/work-history/pending', { query: { view: 'text', ...params } });

/** `text` rỗng là giá trị hợp lệ (nhóm "không có ghi cũ") nên tự dựng query string (`buildUrl` bỏ giá trị rỗng). */
export function fetchPendingRows(params: PendingRowParams): Promise<PendingPage<PendingRow>> {
  const query = new URLSearchParams({ view: 'row', text: params.text });
  const optional = { departmentId: params.departmentId, q: params.q, page: params.page, pageSize: params.pageSize };
  for (const [key, value] of Object.entries(optional)) if (value !== undefined && value !== '') query.set(key, String(value));
  return apiFetch(`/planning/work-history/pending?${query.toString()}`);
}

export const usePendingGroups = (params: PendingTextParams, enabled = true) =>
  useQuery({ queryKey: [...PENDING_QUERY_KEY, 'text', params], queryFn: () => fetchPendingGroups(params), placeholderData: (previous) => previous, retry: false, enabled });

export const usePendingRows = (params: PendingRowParams | null) =>
  useQuery({
    queryKey: [...PENDING_QUERY_KEY, 'row', params],
    queryFn: () => fetchPendingRows(params as PendingRowParams),
    enabled: params !== null,
    placeholderData: (previous) => previous,
    retry: false,
  });

export interface BulkAssignInput {
  text: string;
  positionId: number;
  expectedCount: number;
}

export const bulkAssignPosition = (input: BulkAssignInput): Promise<{ updated: number }> =>
  apiFetch('/planning/work-history/bulk-assign', { method: 'POST', body: input });

/** Số chuỗi ghi cũ còn chờ (huy hiệu sidebar). `null` = ẩn mục (409 chưa chuyển đổi, hoặc 0). */
export async function fetchPendingBadge(): Promise<number | null> {
  try {
    const page = await fetchPendingGroups({ pageSize: 1 });
    return page.total > 0 ? page.total : null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return null;
    throw error;
  }
}

export const usePendingBadge = () =>
  useQuery({ queryKey: [...PENDING_QUERY_KEY, 'badge'], queryFn: fetchPendingBadge, staleTime: 60_000, retry: false });

/* ---------- Trạng thái chuyển đổi ---------- */

export type ConversionStatus = 'DONE' | 'SKIPPED' | 'NOT_NEEDED' | 'FAILED';

export interface DataConversion {
  name: string;
  status: ConversionStatus;
  details: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export const fetchConversions = async (): Promise<DataConversion[]> => (await apiFetch<{ data: DataConversion[] }>('/planning/conversions')).data;
export const useConversions = () => useQuery({ queryKey: ['planning-conversions'], queryFn: fetchConversions });

/* ---------- Nguồn tiêu chí ---------- */

/** Chứng chỉ quản lý không có nguồn riêng: lấy từ chức năng "Chứng chỉ quản lý" (`useCertSource`). */
export type CriterionCode = 'PRO' | 'POLITICAL' | 'EXPERIENCE';

export interface ExperienceFieldMap {
  fromFieldId: number;
  toFieldId: number;
  positionFieldId: number;
  typeFieldId: number | null;
  excludedTypeItemIds: number[];
}

export interface CriterionSource {
  criterion: CriterionCode;
  functionId: number | null;
  fieldId: number | null;
  ranks: Array<{ catalogItemId: number; rankValue: number }>;
  fieldMap: ExperienceFieldMap | null;
  updatedAt: string | null;
}

export const CRITERIA_SOURCES_QUERY_KEY = ['criteria-sources'] as const;

export const fetchCriteriaSources = async (): Promise<CriterionSource[]> => (await apiFetch<{ data: CriterionSource[] }>('/planning/criteria-sources')).data;
export const useCriteriaSources = () => useQuery({ queryKey: CRITERIA_SOURCES_QUERY_KEY, queryFn: fetchCriteriaSources });

export const saveCatalogSource = (
  criterion: Exclude<CriterionCode, 'EXPERIENCE'>,
  input: { functionId: number; fieldId: number; ranks?: CriterionSource['ranks'] },
): Promise<CriterionSource> => apiFetch(`/planning/criteria-sources/${criterion}`, { method: 'PUT', body: input });

export const saveExperienceSource = (input: { functionId: number; fieldMap: ExperienceFieldMap }): Promise<CriterionSource> =>
  apiFetch('/planning/criteria-sources/EXPERIENCE', { method: 'PUT', body: input });
