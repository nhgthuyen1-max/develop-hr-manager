import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';
import { downloadBlob, type DownloadedFile } from './download';
import type { FunctionDefinition } from './functions';

/** Phạm vi học (UI-SPEC 25.2): `null` = lớp cũ chưa ghi. */
export type CourseScope = 'DOMESTIC' | 'FOREIGN';

/** 8 nội dung bồi dưỡng ở nước ngoài, đúng thứ tự và nhãn của biểu BNV (UI-SPEC 25.2.1). */
export const FOREIGN_CONTENT_LABELS = {
  QL_KTXH: 'Quản lý, điều hành chương trình KT - XH',
  QL_HCC: 'Quản lý hành chính công',
  QLNN_CHUYEN_NGANH: 'Quản lý nhà nước, chuyên ngành, lĩnh vực',
  PT_NGUON_NHAN_LUC: 'Xây dựng và phát triển nguồn nhân lực',
  QL_NSNN: 'Quản lý ngân sách nhà nước',
  PHUONG_PHAP_GIANG_DAY: 'Phương pháp giảng dạy',
  NGOAI_NGU: 'Ngoại ngữ',
  KHAC: 'Nội dung khác',
} as const;
export type ForeignContent = keyof typeof FOREIGN_CONTENT_LABELS;
export const FOREIGN_CONTENTS = Object.keys(FOREIGN_CONTENT_LABELS) as ForeignContent[];
export const SCOPE_LABEL: Record<CourseScope, string> = { DOMESTIC: 'Trong nước', FOREIGN: 'Nước ngoài' };
export const NOTE_MAX = 1000;
/** Kinh phí tối thiểu (`costMin`) tối đa 10^12. */
export const COST_FILTER_MAX = 1_000_000_000_000;
/** Số người tối đa khi thêm một lớp cho nhiều người (`POST /training-courses/bulk`). */
export const BULK_MAX_EMPLOYEES = 200;

export type LinkStatus = 'LINKED' | 'NOT_COMPLETED' | 'NO_LINK';
/** Loại hình có liên kết sang hồ sơ (mã mục `LOAI_HINH_DAO_TAO` hệ thống). */
export type LinkTypeCode = 'CHUYEN_MON' | 'LY_LUAN_CHINH_TRI' | 'CHUNG_CHI_QUAN_LY';

export interface TrainingType {
  id: number;
  code: string;
  name: string;
}

/** Dòng danh sách lớp (`GET /training-courses`). */
export interface TrainingCourseRow {
  id: number;
  employeeId: number;
  staffCode: string;
  fullName: string;
  /** `WORKING` hoặc `LEFT`. */
  status: string;
  unit: { id: number; name: string };
  department: { id: number; name: string };
  type: TrainingType;
  className: string;
  startDate: string | null;
  endDate: string | null;
  schoolName: string | null;
  cost: number | null;
  dossierDate: string | null;
  completed: boolean;
  linkStatus: LinkStatus;
  /** Tên mục mức của phần văn bằng (vd "Thạc sĩ"); null khi không liên kết hoặc chưa nhập. */
  levelName: string | null;
  scope: CourseScope | null;
  /** Kinh phí nguồn khác (ngoài NSNN). */
  costOther: number | null;
  note: string | null;
  /** Chức vụ, chức danh nghề nghiệp, loại nhân viên theo hồ sơ hiện tại. */
  positionName: string | null;
  professionalTitleName: string | null;
  employeeTypeName: string | null;
}

export interface TrainingCoursePage {
  data: TrainingCourseRow[];
  total: number;
  page: number;
  pageSize: number;
  /** Tổng kinh phí NSNN của mọi lớp khớp bộ lọc (không chỉ trang này); nguồn khác nằm ở `costOther` từng dòng. */
  totalCost: number;
}

export interface LinkedRecordRef {
  id: number;
  functionId: number;
  functionName: string;
}

/** Một lớp đầy đủ (`GET/POST/PATCH /training-courses`, `GET /employees/:id/training-courses`). */
export interface TrainingCourse {
  id: number;
  employeeId: number;
  staffCode: string;
  fullName: string;
  type: TrainingType;
  className: string;
  startDate: string | null;
  endDate: string | null;
  schoolName: string | null;
  cost: number | null;
  dossierDate: string | null;
  completed: boolean;
  /** Phần văn bằng/chứng chỉ theo khóa trường của chức năng đích. */
  linkData: Record<string, unknown>;
  scope: CourseScope | null;
  foreignContent: ForeignContent | null;
  costOther: number | null;
  note: string | null;
  linkStatus: LinkStatus;
  linkedRecord: LinkedRecordRef | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** Điều kiện lọc danh sách/xuất Excel (đúng như trên URL). */
export interface TrainingListParams {
  q?: string;
  typeItemId?: number;
  unitId?: number;
  departmentId?: number;
  employeeId?: number;
  completed?: boolean;
  linkStatus?: LinkStatus;
  startFrom?: string;
  startTo?: string;
  includeLeft?: boolean;
  /** Lọc theo hồ sơ nhân sự hiện tại. */
  professionalTitleId?: number;
  employeeTypeId?: number;
  /** Kinh phí tối thiểu (NSNN + nguồn khác). */
  costMin?: number;
  planned?: boolean;
  scope?: CourseScope;
  /** Năm của ngày bắt đầu (2000–2100). */
  year?: number;
  sort?: TrainingSort;
  page?: number;
  pageSize?: number;
}

export type TrainingSort = '-startDate' | 'startDate' | 'staffCode' | 'className';

export const TRAINING_PAGE_SIZES = [20, 50, 100];
export const DEFAULT_TRAINING_PAGE_SIZE = 50;
export const DEFAULT_TRAINING_SORT: TrainingSort = '-startDate';
/** Quá ngưỡng này máy chủ từ chối xuất Excel (400). */
export const TRAINING_EXPORT_MAX_ROWS = 20000;
/** Mã danh mục loại hình đào tạo. */
export const TRAINING_TYPE_LOOKUP = 'LOAI_HINH_DAO_TAO';

/** Dữ liệu gửi khi thêm lớp. */
export interface CreateCourseBody {
  employeeId: number;
  typeItemId: number;
  className: string;
  startDate?: string | null;
  endDate?: string | null;
  schoolName?: string | null;
  cost?: number | null;
  dossierDate?: string | null;
  completed?: boolean;
  linkData?: Record<string, unknown>;
  scope?: CourseScope | null;
  /** Chỉ hợp lệ khi `scope = FOREIGN`; gửi `null` khi đổi sang Trong nước. */
  foreignContent?: ForeignContent | null;
  costOther?: number | null;
  note?: string | null;
}

/** Thêm một lớp cho nhiều người: mọi trường như tạo lớp, `employeeIds` thay `employeeId`. */
export type BulkCourseBody = Omit<CreateCourseBody, 'employeeId'> & { employeeIds: number[] };

/** Dữ liệu gửi khi sửa lớp: không đổi `employeeId`; `linkData` thay toàn bộ phần văn bằng. */
export type UpdateCourseBody = Partial<Omit<CreateCourseBody, 'employeeId'>> & { version: number };

const flag = (value: boolean | undefined) => (value === undefined ? undefined : value ? 'true' : 'false');

const toQuery = (params: TrainingListParams) => ({
  q: params.q || undefined,
  typeItemId: params.typeItemId,
  unitId: params.unitId,
  departmentId: params.departmentId,
  employeeId: params.employeeId,
  completed: flag(params.completed),
  linkStatus: params.linkStatus,
  startFrom: params.startFrom,
  startTo: params.startTo,
  includeLeft: params.includeLeft ? 'true' : undefined,
  professionalTitleId: params.professionalTitleId,
  employeeTypeId: params.employeeTypeId,
  costMin: params.costMin,
  planned: params.planned === undefined ? undefined : params.planned ? '1' : '0',
  scope: params.scope,
  year: params.year,
  sort: params.sort,
  page: params.page,
  pageSize: params.pageSize,
});

export const trainingKeys = {
  all: ['training-courses'] as const,
  list: (params: TrainingListParams) => ['training-courses', 'list', params] as const,
  one: (id: number) => ['training-courses', 'one', id] as const,
  ofEmployee: (employeeId: number) => ['training-courses', 'employee', employeeId] as const,
  linkConfig: ['training', 'link-config'] as const,
};

export const listCourses = (params: TrainingListParams, signal?: AbortSignal): Promise<TrainingCoursePage> =>
  apiFetch<TrainingCoursePage>('/training-courses', { query: toQuery(params), signal });

export const getCourse = (id: number): Promise<TrainingCourse> => apiFetch<TrainingCourse>(`/training-courses/${id}`);

export const createCourse = (body: CreateCourseBody): Promise<TrainingCourse> =>
  apiFetch<TrainingCourse>('/training-courses', { method: 'POST', body });

/** Một giao dịch: lỗi một người (400 `employeeIds.<i>`) thì không lớp nào được tạo. */
export const createCoursesBulk = (body: BulkCourseBody): Promise<{ created: number[] }> =>
  apiFetch<{ created: number[] }>('/training-courses/bulk', { method: 'POST', body });

export const updateCourse = (id: number, body: UpdateCourseBody): Promise<TrainingCourse> =>
  apiFetch<TrainingCourse>(`/training-courses/${id}`, { method: 'PATCH', body });

/** Xuất Excel đúng điều kiện đang lọc (không `page`/`pageSize`). */
export const exportCourses = (params: TrainingListParams): Promise<DownloadedFile> =>
  downloadBlob('/training-courses/export', toQuery({ ...params, page: undefined, pageSize: undefined }));

export const listEmployeeCourses = async (employeeId: number): Promise<TrainingCourse[]> =>
  (await apiFetch<{ data: TrainingCourse[] }>(`/employees/${employeeId}/training-courses`)).data;

/** Lớp của một nhân sự (tab "Đào tạo, bồi dưỡng" trong hồ sơ). */
export const useEmployeeCourses = (employeeId: number, enabled = true) =>
  useQuery({ queryKey: trainingKeys.ofEmployee(employeeId), queryFn: () => listEmployeeCourses(employeeId), enabled });

/** Cấu hình liên kết lớp → hồ sơ (`GET /training/link-config`, mọi vai trò đọc được). */
export type MapKey = 'SCHOOL' | 'END_DATE' | 'END_YEAR' | 'START_DATE' | 'CLASS_NAME';

export interface LinkConfigRow {
  typeCode: LinkTypeCode;
  typeName: string;
  /** `NO_TARGET`: chưa có chức năng nhận (xem `reason`). */
  status: 'OK' | 'NO_TARGET';
  reason: string | null;
  warnings: string[];
  target: { functionId: number; functionName: string; levelFieldKey: string; levelFieldLabel: string } | null;
  /** Ánh xạ thông tin lớp → khóa trường của chức năng đích. */
  fieldMap: Partial<Record<MapKey, string>>;
  /** Đang dùng ánh xạ mặc định (chưa lưu cấu hình). */
  isDefault: boolean;
  /** Trường văn bằng chưa bị ánh xạ chiếm (không dùng để dựng form — xem UI-SPEC 22.15 X3). */
  formFields: { key: string; label: string; type: string; required: boolean; isLevel: boolean }[];
  linkedCount: number;
  /** Định nghĩa chức năng đích, kể cả khi chức năng đang tắt (null khi chưa có đích). */
  targetDefinition: FunctionDefinition | null;
}

export const getLinkConfig = async (): Promise<LinkConfigRow[]> => (await apiFetch<{ data: LinkConfigRow[] }>('/training/link-config')).data;

export const useLinkConfig = () => useQuery({ queryKey: trainingKeys.linkConfig, queryFn: getLinkConfig });

export interface ResyncResult {
  resynced: number;
  unchanged: number;
}

/** Lưu ánh xạ của một loại hình (`null`/thiếu = không ánh xạ) rồi máy chủ đồng bộ lại các bản ghi liên kết. */
export const putLinkConfig = (typeCode: string, fieldMap: Partial<Record<MapKey, string | null>>): Promise<ResyncResult> =>
  apiFetch<ResyncResult>(`/training/link-config/${encodeURIComponent(typeCode)}`, { method: 'PUT', body: { fieldMap } });
