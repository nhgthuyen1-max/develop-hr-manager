/** Hằng số dùng chung của phân hệ báo cáo đào tạo (cấu hình, bộ tính lượt, biểu BNV). */

/** Nhóm xếp loại hình vào dòng biểu; `NONE` = chưa xếp (báo thiếu dữ liệu). ANQP_1 luôn 0 vì không có loại hình ANQP đối tượng 1 (quyết định 10.3) nên không được xếp loại hình vào đó. */
export const REPORT_GROUPS = ['DT', 'LLCT', 'ANQP_1', 'ANQP_2', 'ANQP_3', 'ANQP_4', 'CDNN', 'VTVL', 'NONE'] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];
/** Nhóm không có dòng con trong biểu (ANQP đối tượng 1): không cho xếp loại hình vào đây. */
export const UNASSIGNABLE_GROUPS: readonly ReportGroup[] = ['ANQP_1'];
export const CONFIG_INCOMPLETE_MESSAGE = 'Chưa cấu hình loại nhân viên Viên chức / dân tộc đa số — vào Cấu hình báo cáo';

/** Thiếu cấu hình ở cấp báo cáo: không có loại nhân viên Viên chức hoặc dân tộc đa số. */
export function configGaps(config: Pick<ReportConfigData, 'civilServantTypeIds' | 'majorityEthnicityIds'>): string[] {
  const gaps: string[] = [];
  if (config.civilServantTypeIds.length === 0) gaps.push('Chưa cấu hình loại nhân viên Viên chức');
  if (config.majorityEthnicityIds.length === 0) gaps.push('Chưa cấu hình dân tộc đa số');
  return gaps;
}

/** Nhóm vị trí việc làm của chức danh nghề nghiệp: chuyên môn, dùng chung, hỗ trợ phục vụ (mã `HC` theo CSDL của Excel). */
export const JOB_GROUPS = ['CM', 'HC', 'HTPV'] as const;
export type JobGroup = (typeof JOB_GROUPS)[number];

/** Đánh dấu để đếm số bác sĩ / điều dưỡng ở danh sách bồi dưỡng. */
export const TITLE_MARKERS = ['DOCTOR', 'NURSE'] as const;
export type TitleMarker = (typeof TITLE_MARKERS)[number];

export const RANK_MIN = 1;
export const RANK_MAX = 5;

/** Phạm vi học. */
export const COURSE_SCOPES = ['DOMESTIC', 'FOREIGN'] as const;
export type CourseScope = (typeof COURSE_SCOPES)[number];

/** 8 nội dung bồi dưỡng ở nước ngoài (nhãn biểu: xem `MAU-BNV-0208b.md` mục 8.1 #15). */
export const FOREIGN_CONTENTS = [
  'QL_KTXH', 'QL_HCC', 'QLNN_CHUYEN_NGANH', 'PT_NGUON_NHAN_LUC', 'QL_NSNN', 'PHUONG_PHAP_GIANG_DAY', 'NGOAI_NGU', 'KHAC',
] as const;
export type ForeignContent = (typeof FOREIGN_CONTENTS)[number];

/** Tổng số bác sĩ / điều dưỡng nhập tay tối đa (làm mẫu số "x/154" ở danh sách bồi dưỡng). */
export const HEADCOUNT_MAX = 1_000_000;

export interface TitleConfig {
  rank?: number;
  jobGroup?: JobGroup;
  marker?: TitleMarker;
}

/** Nội dung cột `data` của bảng `training_report_config`. */
export interface ReportConfigData {
  typeGroups: Record<string, ReportGroup>;
  titles: Record<string, TitleConfig>;
  civilServantTypeIds: number[];
  majorityEthnicityIds: number[];
  /** Tổng số bác sĩ của đơn vị (nhập tay, quyết định 10.6); null = chưa nhập. */
  totalDoctors: number | null;
  /** Tổng số điều dưỡng của đơn vị (nhập tay, quyết định 10.6); null = chưa nhập. */
  totalNurses: number | null;
}
