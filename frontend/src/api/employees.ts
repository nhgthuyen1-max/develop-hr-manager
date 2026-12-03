import { apiFetch, apiRequest, type RequestOptions } from './client';

export type Gender = 'MALE' | 'FEMALE';
export type EmployeeStatus = 'WORKING' | 'LEFT';
export type StatusFilter = EmployeeStatus | 'ALL';

/** Tham chiếu (đơn vị, khoa/phòng, danh mục chung) kèm cờ đã xóa. */
export interface Ref {
  id: number;
  code: string;
  name: string;
  deleted: boolean;
}

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface EmployeeSummary {
  id: number;
  staffCode: string;
  fullName: string;
  alias: string | null;
  gender: Gender;
  dateOfBirth: string;
  age: number;
  status: EmployeeStatus;
  photoUrl: string | null;
  unit: Ref | null;
  department: Ref | null;
  employeeType: Ref | null;
  position: Ref | null;
  professionalTitle: Ref | null;
}

/** Khóa danh mục (id) của hồ sơ → khóa đối tượng tham chiếu backend trả kèm (bỏ hậu tố `Id`). */
export const LOOKUP_ID_KEYS = [
  'positionId',
  'professionalTitleId',
  'employeeTypeId',
  'laborTypeId',
  'mainJobId',
  'ethnicityId',
  'nationalityId',
  'religionId',
  'idIssuePlaceId',
  'maritalStatusId',
  'educationLevelId',
  'medicalSpecialtyTypeId',
  'specialtyGroupId',
  'stateMgmtGroupId',
  'leadershipGroupId',
] as const;
export type LookupIdKey = (typeof LOOKUP_ID_KEYS)[number];
type RefKey<K extends string> = K extends `${infer Base}Id` ? Base : never;

export const TEXT_KEYS = [
  'code2', 'alias', 'email', 'phone', 'idNumber', 'socialInsuranceNo', 'healthInsuranceNo',
  'permanentAddress', 'temporaryAddress', 'hometown', 'birthPlace', 'note', 'evaluation',
] as const;
export const DATE_KEYS = ['dateOfBirth', 'officialDate', 'startDate', 'leftDate', 'idIssueDate', 'socialInsuranceDate'] as const;

type TextKey = (typeof TEXT_KEYS)[number];
type DateKey = (typeof DATE_KEYS)[number];

/** Hồ sơ đầy đủ (`GET /api/employees/:id`): mọi cột + đối tượng tham chiếu + `version`. */
export type EmployeeDetail = {
  id: number;
  staffCode: string;
  fullName: string;
  gender: Gender;
  status: EmployeeStatus;
  unitId: number;
  departmentId: number;
  unit: Ref | null;
  department: Ref | null;
  age: number;
  photoFileId: number | null;
  photoUrl: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
} & Record<TextKey | DateKey, string | null> &
  Record<LookupIdKey, number | null> &
  Record<RefKey<LookupIdKey>, Ref | null>;

/** Giá trị gửi lên khi tạo/sửa: khóa camelCase của backend. */
export type EmployeeInput = Record<string, string | number | null>;

export interface ListParams {
  [key: string]: string | undefined;
}

export const DEFAULT_PAGE_SIZE = 50;
export const EXPORT_MAX_EMPLOYEES = 5000;
export const EXPORT_MAX_FUNCTIONS = 5;
export const EXPORT_TOO_MANY_MESSAGE = 'Vui lòng thu hẹp bộ lọc';

/** Chỉ giữ các cặp có giá trị để gửi lên query string. */
const toQuery = (params: ListParams): RequestOptions['query'] =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ''));

export const fetchEmployees = (params: ListParams, signal?: AbortSignal): Promise<Page<EmployeeSummary>> =>
  apiFetch('/employees', { query: toQuery(params), signal });

export const fetchEmployee = (id: number): Promise<EmployeeDetail> => apiFetch(`/employees/${id}`);

export const fetchEmployeeByCode = (staffCode: string): Promise<EmployeeDetail> =>
  apiFetch(`/employees/by-code/${encodeURIComponent(staffCode)}`);

export const createEmployee = (input: EmployeeInput): Promise<EmployeeDetail> => apiFetch('/employees', { method: 'POST', body: input });

export const updateEmployee = (id: number, input: EmployeeInput & { version: number }): Promise<EmployeeDetail> =>
  apiFetch(`/employees/${id}`, { method: 'PATCH', body: input });

export const uploadPhoto = (id: number, file: File): Promise<{ photoFileId: number; photoUrl: string }> => {
  const body = new FormData();
  body.append('file', file);
  return apiFetch(`/employees/${id}/photo`, { method: 'PUT', body });
};

export interface DownloadedFile {
  blob: Blob;
  fileName: string | null;
}

/** Tên tệp từ `Content-Disposition` (ưu tiên `filename*=UTF-8''…`). */
export function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* rơi xuống filename thường */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : null;
}

/** Tải tệp bằng `fetch` → blob để bắt được lỗi JSON (400 "thu hẹp bộ lọc"…). */
export async function downloadBlob(path: string, query?: RequestOptions['query']): Promise<DownloadedFile> {
  const response = await apiRequest(path, { query });
  return { blob: await response.blob(), fileName: fileNameFromDisposition(response.headers.get('Content-Disposition')) };
}

export const exportEmployees = (params: ListParams, functionIds: number[]): Promise<DownloadedFile> =>
  downloadBlob('/employees/export', {
    ...toQuery({ ...params, page: undefined, pageSize: undefined }),
    functions: functionIds.length > 0 ? functionIds.join(',') : undefined,
  });

/** Lưu blob xuống máy qua thẻ `<a download>` tạm. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
