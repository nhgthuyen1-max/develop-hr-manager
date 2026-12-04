import { getDb } from '../../db/connection';
import { todayVN } from '../../lib/age';
import { addTableSheet, CellValue, createWorkbook, workbookToBuffer } from '../../lib/excel';
import { reviewPlanning, type ReviewEntryDto, type ReviewOptions, type ReviewPersonDto, type ReviewResult } from './loader';
import type { CriterionKey, CriterionResult, CriterionStatus, OverallStatus } from './review';

export const QUALIFIED_SHEET = 'Đạt tiêu chuẩn';
export const NOT_QUALIFIED_SHEET = 'Chưa đạt';
const GROUP_SAME = 'Quy hoạch tại chính khoa/phòng';
const GROUP_ELSEWHERE = 'Quy hoạch cấp tương đương tại khoa/phòng khác';

const CRITERIA_ORDER: readonly CriterionKey[] = ['PRO', 'POLITICAL', 'MGMT_CERT', 'EXPERIENCE'];
const CRITERIA_HEADERS = ['Trình độ chuyên môn', 'Lý luận chính trị', 'Chứng chỉ quản lý', 'Kinh nghiệm cấp liền kề'];
const STATUS_LABEL: Record<CriterionStatus, string> = {
  PASS: 'Đạt', FAIL: 'Không đạt', NO_DATA: 'Chưa đủ dữ liệu', NOT_REQUIRED: 'Không yêu cầu',
};
const OVERALL_LABEL: Record<OverallStatus, string> = {
  QUALIFIED: 'Đạt tiêu chuẩn', NOT_QUALIFIED: 'Chưa đạt tiêu chuẩn', INSUFFICIENT_DATA: 'Chưa đủ dữ liệu',
};

const fileSafe = (code: string): string => code.replace(/[^\p{L}\p{N}_-]+/gu, '_');

export const reviewExportFileName = (positionCode: string, departmentCode: string, today = todayVN()): string =>
  `ra-soat-${fileSafe(positionCode)}-${fileSafe(departmentCode)}-${today.replace(/-/g, '')}.xlsx`;

const formatEntry = (e: ReviewEntryDto): string => `${e.positionName} - ${e.departmentName} (${e.termStartYear}–${e.termEndYear})`;
const entriesText = (p: ReviewPersonDto): string => p.entries.map(formatEntry).join('; ');
const criterionOf = (p: ReviewPersonDto, key: CriterionKey): CriterionResult | undefined => p.criteria.find((c) => c.key === key);
const warningsText = (p: ReviewPersonDto): string => p.criteria.flatMap((c) => c.warnings).join('; ');
const reasonsText = (p: ReviewPersonDto): string =>
  p.criteria.filter((c) => c.status === 'FAIL' || c.status === 'NO_DATA').map((c) => (c.reason ? c.reason : `${c.label}: ${STATUS_LABEL[c.status]}`)).join('; ');

const identity = (p: ReviewPersonDto): CellValue[] => [p.staffCode, p.fullName, p.departmentName, entriesText(p)];

export function buildReviewWorkbook(result: ReviewResult) {
  const workbook = createWorkbook();
  const qualifiedRows: CellValue[][] = [
    ...result.qualified.sameDepartment.map((p) => [GROUP_SAME, ...identity(p), warningsText(p)]),
    ...result.qualified.equivalentElsewhere.map((p) => [GROUP_ELSEWHERE, ...identity(p), warningsText(p)]),
  ];
  addTableSheet(workbook, QUALIFIED_SHEET, ['Nhóm', 'Mã CBVC', 'Họ và tên', 'Khoa/phòng', 'Quy hoạch', 'Cảnh báo'], qualifiedRows);
  const notQualifiedRows = result.notQualified.map((p): CellValue[] => [
    ...identity(p), OVERALL_LABEL[p.overall],
    ...CRITERIA_ORDER.map((key) => { const c = criterionOf(p, key); return c ? STATUS_LABEL[c.status] : null; }),
    reasonsText(p), warningsText(p),
  ]);
  addTableSheet(workbook, NOT_QUALIFIED_SHEET,
    ['Mã CBVC', 'Họ và tên', 'Khoa/phòng', 'Quy hoạch', 'Kết luận', ...CRITERIA_HEADERS, 'Lý do', 'Cảnh báo'], notQualifiedRows);
  return workbook;
}

/** Chạy rà soát như API `/review` rồi xuất 2 sheet; tên tệp theo mã chức vụ + mã khoa/phòng. */
export async function buildReviewExport(options: ReviewOptions): Promise<{ buffer: Buffer; fileName: string }> {
  const result = await reviewPlanning(options);
  const dept = await getDb().selectFrom('departments').select('code').where('id', '=', result.department.id).executeTakeFirst();
  return {
    buffer: await workbookToBuffer(buildReviewWorkbook(result)),
    fileName: reviewExportFileName(result.position.code, dept?.code ?? String(result.department.id)),
  };
}
