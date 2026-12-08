import { getDb } from '../../db/connection';
import { todayVN } from '../../lib/age';
import { addTableSheet, CellValue, createWorkbook, workbookToBuffer } from '../../lib/excel';
import { loadCriteriaItemSources, reviewPlanning, type ReviewEntryDto, type ReviewOptions, type ReviewPersonDto, type ReviewResult } from './loader';
import { itemNamesIn } from '../planning/item-source';
import type { GroupDto } from '../position-standards/service';
import type { CriterionKey, CriterionResult, CriterionStatus, OverallStatus } from './review';

export const QUALIFIED_SHEET = 'Đạt tiêu chuẩn';
export const NOT_QUALIFIED_SHEET = 'Chưa đạt';
export const STANDARD_SHEET = 'Tiêu chuẩn áp dụng';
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

type ItemNames = ReadonlyMap<number, string>;
const nameOf = (names: ItemNames, id: number): string => names.get(id) ?? `#${id}`;
const NOT_REQUIRED_TEXT = 'Không yêu cầu';

function proText(standard: GroupDto, names: ItemNames): string {
  if (standard.proOptions.length === 0) return NOT_REQUIRED_TEXT;
  return standard.proOptions.map((o) => {
    const majors = o.majorItemIds.length > 0 ? ` (chuyên ngành: ${o.majorItemIds.map((id) => nameOf(names, id)).join(', ')})` : '';
    return `tối thiểu ${nameOf(names, o.minItemId)}${majors}`;
  }).join(' hoặc ');
}

function certText(standard: GroupDto, names: ItemNames): string {
  const list = (ids: number[]) => ids.map((id) => nameOf(names, id)).join(', ');
  const parts = [
    ...(standard.certAnyItemIds.length > 0 ? [`ít nhất 1 trong: ${list(standard.certAnyItemIds)}`] : []),
    ...(standard.certAllItemIds.length > 0 ? [`đủ: ${list(standard.certAllItemIds)}`] : []),
  ];
  return parts.length > 0 ? parts.join('; ') : NOT_REQUIRED_TEXT;
}

function experienceText(standard: GroupDto): string {
  if (!standard.requireLowerExperience) return NOT_REQUIRED_TEXT;
  return standard.minLowerYears > 0 ? `từ ${String(standard.minLowerYears).replace('.', ',')} năm giữ chức vụ cấp liền kề` : 'đã từng giữ chức vụ cấp liền kề';
}

/** Sheet "Tiêu chuẩn áp dụng": chức vụ, khoa/phòng, nhóm tiêu chuẩn và 4 tiêu chí (câu chữ như trang Rà soát). */
function standardRows(result: ReviewResult, names: ItemNames): CellValue[][] {
  const { standard } = result;
  const configured = result.standardConfigured;
  const text = (value: string): string => (configured ? value : NOT_REQUIRED_TEXT);
  return [
    ['Chức vụ', result.position.name],
    ['Khoa/phòng', result.department.name],
    ['Nhóm tiêu chuẩn', configured ? standard.name : `${standard.name} (chưa khai báo tiêu chuẩn)`],
    ['Trình độ chuyên môn', text(proText(standard, names))],
    ['Lý luận chính trị', text(standard.minPoliticalItemId === null ? NOT_REQUIRED_TEXT : `tối thiểu ${nameOf(names, standard.minPoliticalItemId)}`)],
    ['Chứng chỉ quản lý', text(certText(standard, names))],
    ['Kinh nghiệm cấp liền kề', text(experienceText(standard))],
  ];
}

export function buildReviewWorkbook(result: ReviewResult, names: ItemNames = new Map()) {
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
  addTableSheet(workbook, STANDARD_SHEET, ['Mục', 'Nội dung'], standardRows(result, names));
  return workbook;
}

/** Tên các mục danh mục xuất hiện trong tiêu chuẩn áp dụng. */
async function standardItemNames(standard: GroupDto): Promise<Map<number, string>> {
  const ids = [...new Set([
    ...standard.proOptions.flatMap((o) => [o.minItemId, ...o.majorItemIds]), ...(standard.minPoliticalItemId === null ? [] : [standard.minPoliticalItemId]),
    ...standard.certAnyItemIds, ...standard.certAllItemIds,
  ])];
  if (ids.length === 0) return new Map();
  return getDb().transaction().execute(async (tx) => itemNamesIn(tx, await loadCriteriaItemSources(tx), ids));
}

/** Chạy rà soát như API `/review` rồi xuất 2 sheet; tên tệp theo mã chức vụ + mã khoa/phòng. */
export async function buildReviewExport(options: ReviewOptions): Promise<{ buffer: Buffer; fileName: string }> {
  const result = await reviewPlanning(options);
  const dept = await getDb().selectFrom('departments').select('code').where('id', '=', result.department.id).executeTakeFirst();
  return {
    buffer: await workbookToBuffer(buildReviewWorkbook(result, await standardItemNames(result.standard))),
    fileName: reviewExportFileName(result.position.code, dept?.code ?? String(result.department.id)),
  };
}
