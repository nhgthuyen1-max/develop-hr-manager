import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';

/** Khoa/phòng thuộc một nhóm tự đặt (backend `GroupDepartmentDto`). */
export interface GroupDepartment {
  id: number;
  name: string;
  unitName: string;
  isActive: boolean;
  deleted: boolean;
}

/** Một phương án trình độ chuyên môn: trình độ tối thiểu + tập chuyên ngành (rỗng = không yêu cầu). */
export interface ProOption {
  minItemId: number;
  majorItemIds: number[];
}

/** Một nhóm tiêu chuẩn (backend `GroupDto`). `id = null` = nhóm mặc định chưa lưu (giá trị mặc định, `version = 0`). */
export interface StandardGroup {
  id: number | null;
  isDefault: boolean;
  name: string;
  /** Rỗng với nhóm mặc định. */
  departments: GroupDepartment[];
  /** 0–2 phương án thay thế nhau (chỉ cần đạt 1). */
  proOptions: ProOption[];
  minPoliticalItemId: number | null;
  /** Nhóm "Có 1 trong các chứng chỉ" (rỗng = nhóm tắt, tối đa 3). */
  certAnyItemIds: number[];
  /** Nhóm "Phải có đủ các chứng chỉ" (rỗng = nhóm tắt, tối đa 3). */
  certAllItemIds: number[];
  requireLowerExperience: boolean;
  minLowerYears: number;
  note: string | null;
  configured: boolean;
  version: number;
  updatedAt: string | null;
}

/** Tiêu chuẩn của một chức vụ có cấp (backend `PositionStandardDto`); `configured` ⇔ nhóm mặc định đã lưu. */
export interface PositionStandard {
  positionId: number;
  code: string;
  name: string;
  rankLevel: number;
  isActive: boolean;
  configured: boolean;
  /** Nhóm mặc định đứng đầu, sau đó các nhóm tự đặt. */
  groups: StandardGroup[];
}

/** Tiêu chí của một nhóm khi lưu. */
export interface CriteriaInput {
  proOptions: ProOption[];
  minPoliticalItemId: number | null;
  certAnyItemIds: number[];
  certAllItemIds: number[];
  requireLowerExperience: boolean;
  minLowerYears: number;
  note: string | null;
}

export interface DefaultGroupInput extends CriteriaInput {
  version?: number;
}

export interface CustomGroupInput extends CriteriaInput {
  name: string;
  departmentIds: number[];
}

/** Số nhóm tự đặt tối đa mỗi chức vụ, số chuyên ngành tối đa mỗi phương án, số phương án tối đa. */
export const MAX_CUSTOM_GROUPS = 30;
export const MAX_MAJORS_PER_OPTION = 50;
export const MAX_PRO_OPTIONS = 2;
export const DEFAULT_GROUP_NAME = 'Các khoa/phòng còn lại';

export const POSITION_STANDARDS_QUERY_KEY = ['position-standards'] as const;

export const fetchPositionStandards = async (): Promise<PositionStandard[]> =>
  (await apiFetch<{ data: PositionStandard[] }>('/position-standards')).data;

export const usePositionStandards = () => useQuery({ queryKey: POSITION_STANDARDS_QUERY_KEY, queryFn: fetchPositionStandards });

const groupsPath = (positionId: number) => `/position-standards/${positionId}/groups`;

/** Tạo hoặc sửa nhóm mặc định "Các khoa/phòng còn lại". */
export const saveDefaultGroup = (positionId: number, input: DefaultGroupInput): Promise<PositionStandard> =>
  apiFetch<PositionStandard>(`${groupsPath(positionId)}/default`, { method: 'PUT', body: input });

export const createGroup = (positionId: number, input: CustomGroupInput): Promise<PositionStandard & { groupId: number }> =>
  apiFetch<PositionStandard & { groupId: number }>(groupsPath(positionId), { method: 'POST', body: input });

export const updateGroup = (positionId: number, groupId: number, input: CustomGroupInput & { version?: number }): Promise<PositionStandard> =>
  apiFetch<PositionStandard>(`${groupsPath(positionId)}/${groupId}`, { method: 'PUT', body: input });

export const deleteGroup = (positionId: number, groupId: number, version: number): Promise<{ id: number; deleted: true }> =>
  apiFetch<{ id: number; deleted: true }>(`${groupsPath(positionId)}/${groupId}`, { method: 'DELETE', body: { version } });

/** Nguồn chứng chỉ: chức năng "Chứng chỉ quản lý" (backend `CertSourceDto`); `functionId = null` = chưa có chức năng. */
export interface CertSource {
  functionId: number | null;
  fieldId: number | null;
  items: Array<{ id: number; code: string; name: string; isActive: boolean }>;
}

export const CERT_SOURCE_QUERY_KEY = [...POSITION_STANDARDS_QUERY_KEY, 'cert-source'] as const;

export const useCertSource = () =>
  useQuery({ queryKey: CERT_SOURCE_QUERY_KEY, queryFn: () => apiFetch<CertSource>('/position-standards/cert-source'), staleTime: 0 });

export interface CatalogSourceItem {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
}

/** Nguồn chuyên ngành: danh mục "Chuyên ngành" trong chức năng nguồn Trình độ chuyên môn (backend `MajorSourceDto`). */
export interface MajorSource {
  status: 'OK' | 'NO_PRO_SOURCE' | 'NO_MAJOR_FIELD';
  functionId: number | null;
  functionName: string | null;
  fieldId: number | null;
  catalogId: number | null;
  items: CatalogSourceItem[];
}

export const MAJOR_SOURCE_QUERY_KEY = [...POSITION_STANDARDS_QUERY_KEY, 'major-source'] as const;

export const useMajorSource = () =>
  useQuery({ queryKey: MAJOR_SOURCE_QUERY_KEY, queryFn: () => apiFetch<MajorSource>('/position-standards/major-source') });
