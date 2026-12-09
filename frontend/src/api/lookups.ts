import { useQuery } from '@tanstack/react-query';
import type { ComboboxOption } from '../components/ui/Combobox';
import { apiFetch } from './client';

/** Mục của đơn vị, khoa/phòng, danh mục chung (backend `CodeListItem`). */
export interface CodeItem {
  id: number;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  deleted: boolean;
  /** Cấp bậc 1–20 (chỉ danh mục Chức vụ; `null` = chưa có cấp). */
  rankLevel?: number | null;
  /** Mục hệ thống (vd Chức vụ "Không"): không xóa/ẩn/gán cấp. */
  isSystem?: boolean;
}

/** Biểu ghi liên kết do backend nạp sẵn (`refs[khóa trường]`). */
export interface LinkedRef {
  id: number;
  code: string;
  name: string;
  /** Giá trị hiển thị theo `displayFieldKey` của trường (mặc định = tên). */
  display: string;
  isActive: boolean;
  deleted: boolean;
}

/** Biểu ghi danh mục động (`/lookups/:type`): thêm giá trị trường, liên kết, thông tin theo liên kết, phiên bản. */
export interface LookupItem extends CodeItem {
  data: Record<string, unknown>;
  refs: Record<string, LinkedRef>;
  attrs: Record<string, unknown>;
  version: number;
}

export interface Department extends CodeItem {
  unitId: number;
}

/** 15 loại danh mục hệ thống gắn với cột hồ sơ; danh mục tùy biến có mã tự do nên `LookupType | string` ở mọi API. */
export type LookupType =
  | 'POSITION'
  | 'PROFESSIONAL_TITLE'
  | 'EMPLOYEE_TYPE'
  | 'LABOR_TYPE'
  | 'MAIN_JOB'
  | 'ETHNICITY'
  | 'NATIONALITY'
  | 'RELIGION'
  | 'ISSUE_PLACE'
  | 'MARITAL_STATUS'
  | 'EDUCATION_LEVEL'
  | 'MEDICAL_SPECIALTY_TYPE'
  | 'SPECIALTY_GROUP'
  | 'STATE_MGMT_GROUP'
  | 'LEADERSHIP_GROUP';

// Lấy cả mục ẩn/đã xóa để giá trị hiện tại của hồ sơ vẫn hiện "(đã ẩn)"/"(đã xóa)"; Combobox tự giấu chúng khỏi danh sách chọn.
const WITH_HIDDEN = { includeDeleted: true } as const;

export const fetchUnits = async (): Promise<CodeItem[]> => (await apiFetch<{ data: CodeItem[] }>('/units', { query: WITH_HIDDEN })).data;

export const fetchDepartments = async (unitId: number): Promise<Department[]> =>
  (await apiFetch<{ data: Department[] }>('/departments', { query: { ...WITH_HIDDEN, unitId } })).data;

/** Mọi khoa/phòng của mọi đơn vị (kèm `unitId`); mục ẩn/xóa vẫn có để giá trị cũ hiện "(đã ẩn)". */
export const fetchAllDepartments = async (): Promise<Department[]> =>
  (await apiFetch<{ data: Department[] }>('/departments', { query: WITH_HIDDEN })).data;

export const fetchLookupItems = async (type: LookupType | string): Promise<LookupItem[]> =>
  (await apiFetch<{ data: LookupItem[] }>(`/lookups/${type}`, { query: WITH_HIDDEN })).data;

export const toOptions = (items: CodeItem[] | undefined): ComboboxOption[] =>
  (items ?? []).map((item) => ({ value: item.id, label: item.name, code: item.code, isActive: item.isActive, deleted: item.deleted }));

export const useUnits = () => useQuery({ queryKey: ['units'], queryFn: fetchUnits });

export const useDepartments = (unitId: number | null) =>
  useQuery({ queryKey: ['departments', unitId], queryFn: () => fetchDepartments(unitId as number), enabled: unitId !== null });

export const useLookupItems = (type: LookupType | string) => useQuery({ queryKey: ['lookups', type], queryFn: () => fetchLookupItems(type), enabled: type !== '' });

export const useAllDepartments = () => useQuery({ queryKey: ['departments', 'all'], queryFn: fetchAllDepartments });
