import { useQuery, type QueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';
import { downloadBlob, type DownloadedFile } from './download';
import type { CourseScope } from './training';

/** Trạng thái biểu: API trả `OK` (đủ) hoặc `INCOMPLETE` (UI-SPEC 26.11 X13). */
export type BnvStatus = 'OK' | 'INCOMPLETE';

export interface BnvRow {
  code: string;
  label: string;
  indent: number;
  isCost: boolean;
  /** 12 ô theo `columns`; dòng tiêu đề nhóm: toàn `null`. */
  cells: (number | null)[];
}

export type BalanceRule = 'LEADERSHIP_RANKS' | 'AGE_GROUPS' | 'PARENT_CHILDREN';

export interface BalanceItem {
  rule: BalanceRule;
  code: string;
  label: string;
  expected: number;
  actual: number;
  ok: boolean;
}

export interface BnvReport {
  year: number;
  status: BnvStatus;
  blockingCount: number;
  configIncomplete: boolean;
  configReasons: string[];
  columns: { code: string; label: string }[];
  rows: BnvRow[];
  balance: BalanceItem[];
  balanced: boolean;
}

/** Một lượt thiếu thông tin/cảnh báo. Lý do là chuỗi tiếng Việt (chưa có mã) và chưa có `employeeId` (X14). */
export interface CheckRow {
  courseId: number;
  staffCode: string;
  fullName: string;
  departmentName: string;
  className: string;
  startDate: string | null;
  reasons: string[];
}

export interface CheckResult {
  year: number;
  blocking: CheckRow[];
  warnings: CheckRow[];
  byReason: Record<string, number>;
  configIncomplete: boolean;
  configReasons: string[];
}

export interface ClassRow {
  className: string;
  typeName: string;
  startDate: string;
  endDate: string | null;
  schoolName: string | null;
  vcql: number;
  vcqh: number;
  vc: number;
  nld: number;
  total: number;
  turns: number;
  costVc: number;
}

export interface ClassesResult {
  year: number;
  rows: ClassRow[];
  totals: { vcql: number; vcqh: number; vc: number; nld: number; total: number; turns: number; costVc: number };
}

export interface ClassesParams {
  year: number;
  typeItemId?: number;
  q?: string;
}

export interface ListRow {
  stt: number;
  courseId: number;
  employeeId: number;
  staffCode: string;
  fullName: string;
  departmentName: string;
  titleOrPosition: string | null;
  className: string;
  startDate: string;
  endDate: string | null;
  schoolName: string | null;
  scope: CourseScope | null;
  cost: number | null;
}

export interface BoiDuongRow extends ListRow {
  typeName: string;
  professionalTitleName: string | null;
}

export interface BoiDuongList {
  year: number;
  rows: BoiDuongRow[];
  doctorCount: number;
  nurseCount: number;
  totalDoctors: number | null;
  totalNurses: number | null;
  doctorPercent: number | null;
  nursePercent: number | null;
}

export type DegreeColumn = 'DAI_HOC' | 'SAU_DAI_HOC' | 'KHAC';

export interface ChuyenMonRow extends ListRow {
  degreeColumn: DegreeColumn;
}

export interface ChuyenMonList {
  year: number;
  rows: ChuyenMonRow[];
}

export type ReportGroup = 'NONE' | 'DT' | 'LLCT' | 'ANQP_2' | 'ANQP_3' | 'ANQP_4' | 'CDNN' | 'VTVL';
export type JobGroup = 'CM' | 'HC' | 'HTPV';
export type TitleMarker = 'DOCTOR' | 'NURSE';

export interface TypeGroupConfig {
  typeItemId: number;
  code: string;
  name: string;
  group: ReportGroup;
}

export interface TitleConfig {
  titleId: number;
  name: string;
  rank: number | null;
  jobGroup: JobGroup | null;
  marker: TitleMarker | null;
}

export interface ReportConfig {
  typeGroups: TypeGroupConfig[];
  titles: TitleConfig[];
  civilServantTypeIds: number[];
  majorityEthnicityIds: number[];
  totalDoctors: number | null;
  totalNurses: number | null;
  version: number;
  unconfigured: {
    typeGroups: { typeItemId: number; name: string }[];
    titlesWithoutRank: { titleId: number; name: string }[];
    titlesWithoutJobGroup: { titleId: number; name: string }[];
    civilServantTypes: boolean;
    majorityEthnicities: boolean;
  };
}

/** Thân `PUT /training-reports/config`: thay toàn bộ cấu hình. */
export interface ReportConfigInput {
  typeGroups: { typeItemId: number; group: ReportGroup }[];
  titles: { titleId: number; rank: number | null; jobGroup: JobGroup | null; marker: TitleMarker | null }[];
  civilServantTypeIds: number[];
  majorityEthnicityIds: number[];
  totalDoctors: number | null;
  totalNurses: number | null;
  version: number;
}

/** Mã lỗi 409 khi xuất chính thức mà biểu chưa đủ. */
export const REPORT_INCOMPLETE_CODE = 'TRAINING_REPORT_INCOMPLETE';
export const REPORT_YEAR_MIN = 2000;
export const REPORT_YEAR_MAX = 2100;

export const reportKeys = {
  all: ['training-reports'] as const,
  bnv: (year: number) => ['training-reports', 'bnv', year] as const,
  check: (year: number) => ['training-reports', 'check', year] as const,
  boiDuong: (year: number) => ['training-reports', 'boi-duong', year] as const,
  chuyenMon: (year: number) => ['training-reports', 'chuyen-mon', year] as const,
  classes: (params: ClassesParams) => ['training-reports', 'classes', params] as const,
  config: ['training-reports', 'config'] as const,
};

const base = '/training-reports';
const yearQuery = (year: number) => ({ year });
const classesQuery = (params: ClassesParams) => ({ year: params.year, typeItemId: params.typeItemId, q: params.q || undefined });

export const getBnv = (year: number, signal?: AbortSignal): Promise<BnvReport> => apiFetch(`${base}/bnv`, { query: yearQuery(year), signal });
export const getCheck = (year: number, signal?: AbortSignal): Promise<CheckResult> => apiFetch(`${base}/check`, { query: yearQuery(year), signal });
export const getBoiDuong = (year: number, signal?: AbortSignal): Promise<BoiDuongList> => apiFetch(`${base}/lists/boi-duong`, { query: yearQuery(year), signal });
export const getChuyenMon = (year: number, signal?: AbortSignal): Promise<ChuyenMonList> => apiFetch(`${base}/lists/chuyen-mon`, { query: yearQuery(year), signal });
export const getClasses = (params: ClassesParams, signal?: AbortSignal): Promise<ClassesResult> => apiFetch(`${base}/classes`, { query: classesQuery(params), signal });
export const getReportConfig = (): Promise<ReportConfig> => apiFetch(`${base}/config`);
export const putReportConfig = (body: ReportConfigInput): Promise<ReportConfig> => apiFetch(`${base}/config`, { method: 'PUT', body });

export const exportBnv = (year: number, draft: boolean): Promise<DownloadedFile> =>
  downloadBlob(`${base}/bnv/export`, { year, draft: draft ? '1' : undefined });
export const exportBoiDuong = (year: number): Promise<DownloadedFile> => downloadBlob(`${base}/lists/boi-duong/export`, yearQuery(year));
export const exportChuyenMon = (year: number): Promise<DownloadedFile> => downloadBlob(`${base}/lists/chuyen-mon/export`, yearQuery(year));
export const exportCheck = (year: number): Promise<DownloadedFile> => downloadBlob(`${base}/check/export`, yearQuery(year));
export const exportClasses = (params: ClassesParams): Promise<DownloadedFile> => downloadBlob(`${base}/classes/export`, classesQuery(params));

/** Truy vấn báo cáo luôn tải lại khi quay lại cửa sổ (sửa hồ sơ ở tab khác — UI-SPEC 26.2). */
const live = { refetchOnWindowFocus: true } as const;

export const useBnv = (year: number) => useQuery({ queryKey: reportKeys.bnv(year), queryFn: ({ signal }) => getBnv(year, signal), ...live });
export const useCheck = (year: number) => useQuery({ queryKey: reportKeys.check(year), queryFn: ({ signal }) => getCheck(year, signal), ...live });
export const useBoiDuong = (year: number, enabled = true) =>
  useQuery({ queryKey: reportKeys.boiDuong(year), queryFn: ({ signal }) => getBoiDuong(year, signal), enabled, ...live });
export const useChuyenMon = (year: number, enabled = true) =>
  useQuery({ queryKey: reportKeys.chuyenMon(year), queryFn: ({ signal }) => getChuyenMon(year, signal), enabled, ...live });
export const useClasses = (params: ClassesParams) =>
  useQuery({ queryKey: reportKeys.classes(params), queryFn: ({ signal }) => getClasses(params, signal), placeholderData: (previous) => previous, ...live });
export const useReportConfig = () => useQuery({ queryKey: reportKeys.config, queryFn: getReportConfig });

/** Sau khi sửa lớp/hồ sơ: làm mới mọi truy vấn báo cáo trừ cấu hình. */
export const invalidateReports = (client: QueryClient): Promise<void> =>
  client.invalidateQueries({ queryKey: reportKeys.all, predicate: (query) => query.queryKey[1] !== 'config' });
