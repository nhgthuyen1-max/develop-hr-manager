import type { JobGroup, ReportGroup, TitleMarker } from '../../../api/trainingReports';

export const HEADCOUNT_MAX = 1_000_000;

/** 8 lựa chọn nhóm của loại hình (không có ANQP đối tượng 1: máy chủ từ chối). */
export const GROUP_OPTIONS: { value: ReportGroup; label: string }[] = [
  { value: 'NONE', label: 'Chưa xếp' },
  { value: 'DT', label: 'A. Đào tạo' },
  { value: 'LLCT', label: 'B. Lý luận chính trị' },
  { value: 'ANQP_2', label: 'B. ANQP đối tượng 2' },
  { value: 'ANQP_3', label: 'B. ANQP đối tượng 3' },
  { value: 'ANQP_4', label: 'B. ANQP đối tượng 4' },
  { value: 'CDNN', label: 'B. Theo tiêu chuẩn chức danh nghề nghiệp' },
  { value: 'VTVL', label: 'B. Theo vị trí việc làm' },
];

export const RANK_OPTIONS = [{ value: '', label: '— Chưa có' }, ...[1, 2, 3, 4, 5].map((rank) => ({ value: String(rank), label: `Hạng ${['I', 'II', 'III', 'IV', 'V'][rank - 1]}` }))];

export const JOB_GROUP_OPTIONS: { value: JobGroup | ''; label: string }[] = [
  { value: '', label: '— Chưa có' },
  { value: 'CM', label: 'Chức danh nghề nghiệp chuyên ngành' },
  { value: 'HC', label: 'Chức danh nghề nghiệp chuyên môn dùng chung' },
  { value: 'HTPV', label: 'Hỗ trợ, phục vụ' },
];

export const MARKER_OPTIONS: { value: TitleMarker | ''; label: string }[] = [
  { value: '', label: 'Không' },
  { value: 'DOCTOR', label: 'Bác sĩ' },
  { value: 'NURSE', label: 'Điều dưỡng' },
];
