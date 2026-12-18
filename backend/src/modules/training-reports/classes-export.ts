import { addTableSheet, CellValue, createWorkbook, formatDateVN, workbookToBuffer } from '../../lib/excel';
import type { ClassesResult } from './classes';
import { addConditionSheet } from './export-common';

export const classesExportName = (year: number): string => `thong-ke-theo-lop-${year}.xlsx`;

const HEADERS = [
  'TT', 'Lớp đào tạo, bồi dưỡng', 'Đơn vị tổ chức', 'Thời gian', 'Loại hình', 'VCQL', 'VCQH', 'VC', 'NLĐ', 'Tổng', 'Số lượt', 'Kinh phí NSNN viên chức (đồng)',
];
const NOTES = [
  'VCQL: lượt giữ chức vụ lãnh đạo, quản lý. VCQH: lượt không quản lý nhưng thuộc quy hoạch còn hiệu lực (người đã tính ở VCQL không tính lại ở VCQH).',
  'VC: lượt viên chức không quản lý, không thuộc quy hoạch. NLĐ: lượt không phải viên chức (kể cả người có chức vụ/quy hoạch nên có thể trùng với VCQL, VCQH).',
  'Tổng = VCQL + VCQH + VC + NLĐ (như tệp Excel nên có thể lớn hơn số lượt thực của lớp). Cùng tên lớp và cùng ngày bắt đầu được gộp thành một dòng.',
];

const period = (start: string, end: string | null): string => (end ? `${formatDateVN(start)} - ${formatDateVN(end)}` : formatDateVN(start));

/** Xuất thống kê theo lớp: bảng, dòng tổng cộng, chú thích cách tính; sheet "Điều kiện" kèm chú thích hồ sơ nhân sự. */
export async function buildClassesExport(result: ClassesResult, exportedBy: string): Promise<Buffer> {
  const rows = result.rows.map((r, i): CellValue[] => [
    i + 1, r.className, r.schoolName, period(r.startDate, r.endDate), r.typeName, r.vcql, r.vcqh, r.vc, r.nld, r.total, r.turns, r.costVc,
  ]);
  const t = result.totals;
  const totalRow: CellValue[] = [null, 'Tổng cộng', null, null, null, t.vcql, t.vcqh, t.vc, t.nld, t.total, t.turns, t.costVc];
  const workbook = createWorkbook();
  const sheet = addTableSheet(workbook, 'Thống kê theo lớp', HEADERS, [...rows, totalRow]);
  sheet.addRow([]);
  for (const note of NOTES) sheet.addRow([note]);
  addConditionSheet(workbook, { year: result.year, exportedBy });
  return workbookToBuffer(workbook);
}
