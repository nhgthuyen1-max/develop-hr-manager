import { getDb } from '../../db/connection';
import type { Tx } from '../../lib/soft-delete';
import type { CourseScope } from './constants';
import { loadFacts, type Fact } from './facts';

type Db = Tx | ReturnType<typeof getDb>;

/** Cột trình độ ở danh sách đào tạo chuyên môn (GA4): Đại học / Sau đại học (TS, CKII, ThS, CKI) / Khác (cả khi chưa rõ). */
export type DegreeColumn = 'DAI_HOC' | 'SAU_DAI_HOC' | 'KHAC';

export interface ListRow {
  stt: number;
  courseId: number;
  employeeId: number;
  staffCode: string;
  fullName: string;
  departmentName: string;
  /** Chức vụ nếu giữ chức vụ có cấp bậc, ngược lại chức danh nghề nghiệp (hồ sơ hiện tại). */
  titleOrPosition: string | null;
  className: string;
  startDate: string;
  endDate: string | null;
  schoolName: string | null;
  scope: CourseScope | null;
  /** Kinh phí NSNN (đồng). */
  cost: number | null;
}

export interface BoiDuongRow extends ListRow {
  typeName: string;
  professionalTitleName: string | null;
}

export interface BoiDuongList {
  year: number;
  rows: BoiDuongRow[];
  /** Số người khác nhau (hồ sơ hiện tại) có CDNN được đánh dấu bác sĩ / điều dưỡng, trong các lượt của danh sách. */
  doctorCount: number;
  nurseCount: number;
  /** Mẫu số nhập tay ở Cấu hình báo cáo; null = chưa nhập (không hiện tỷ lệ). */
  totalDoctors: number | null;
  totalNurses: number | null;
  /** `doctorCount / totalDoctors × 100`, làm tròn 2 chữ số; null khi chưa có mẫu số (hoặc mẫu số 0). */
  doctorPercent: number | null;
  nursePercent: number | null;
}

export interface ChuyenMonRow extends ListRow {
  degreeColumn: DegreeColumn;
}

export interface ChuyenMonList { year: number; rows: ChuyenMonRow[] }

const DEGREE_COLUMN: Record<string, DegreeColumn> = { DAI_HOC: 'DAI_HOC', THS_CKI: 'SAU_DAI_HOC', TS_CKII: 'SAU_DAI_HOC' };

const titleOrPosition = (f: Fact): string | null => (f.isManager ? f.positionName : (f.titleName ?? f.positionName));

function toListRow(f: Fact, stt: number): ListRow {
  return {
    stt, courseId: f.courseId, employeeId: f.employeeId, staffCode: f.staffCode, fullName: f.fullName, departmentName: f.departmentName,
    titleOrPosition: titleOrPosition(f), className: f.className, startDate: f.startDate, endDate: f.endDate, schoolName: f.schoolName,
    scope: f.scope, cost: f.hasCost ? f.costNsnn : null,
  };
}

const percent = (count: number, total: number | null): number | null =>
  total === null || total === 0 ? null : Math.round((count / total) * 10000) / 100;

const distinctPeople = (facts: Fact[], marker: 'DOCTOR' | 'NURSE'): number =>
  new Set(facts.filter((f) => f.marker === marker).map((f) => f.employeeId)).size;

/**
 * `GET /api/training-reports/lists/boi-duong`: mọi lượt của năm không thuộc "Đào tạo" (kể cả người lao động và lượt chưa xếp nhóm,
 * như sheet BC BD), STT liên tục, kèm số bác sĩ/điều dưỡng đã cử (người duy nhất).
 */
export async function boiDuongList(year: number, db: Db = getDb()): Promise<BoiDuongList> {
  const { facts, config } = await loadFacts(year, db);
  const picked = facts.filter((f) => f.group !== 'DT');
  const doctorCount = distinctPeople(picked, 'DOCTOR');
  const nurseCount = distinctPeople(picked, 'NURSE');
  return {
    year,
    rows: picked.map((f, i): BoiDuongRow => ({ ...toListRow(f, i + 1), typeName: f.typeName, professionalTitleName: f.titleName })),
    doctorCount, nurseCount, totalDoctors: config.totalDoctors, totalNurses: config.totalNurses,
    doctorPercent: percent(doctorCount, config.totalDoctors), nursePercent: percent(nurseCount, config.totalNurses),
  };
}

/** `GET /api/training-reports/lists/chuyen-mon`: lượt thuộc nhóm "A. Đào tạo" của năm, chia cột trình độ theo GA4. */
export async function chuyenMonList(year: number, db: Db = getDb()): Promise<ChuyenMonList> {
  const { facts } = await loadFacts(year, db);
  const rows = facts.filter((f) => f.group === 'DT')
    .map((f, i): ChuyenMonRow => ({ ...toListRow(f, i + 1), degreeColumn: DEGREE_COLUMN[f.level ?? ''] ?? 'KHAC' }));
  return { year, rows };
}
