import { addTableSheet, CellValue, createWorkbook, formatDateVN, workbookToBuffer } from '../../lib/excel';
import type { CheckResult, CheckRow } from './check';
import { addConditionSheet } from './export-common';

export const checkExportName = (year: number): string => `kiem-tra-du-lieu-dao-tao-${year}.xlsx`;

const HEADERS = ['STT', 'Mã CBVC', 'Họ tên', 'Khoa/phòng', 'Tên lớp', 'Ngày bắt đầu', 'Mức độ', 'Thông tin cần bổ sung'];

const toRows = (rows: CheckRow[], level: string): CellValue[][] =>
  rows.map((r, i) => [i + 1, r.staffCode, r.fullName, r.departmentName, r.className, formatDateVN(r.startDate), level, r.reasons.join('; ')]);

/** Xuất kiểm tra thiếu dữ liệu: sheet "Thiếu dữ liệu" (chặn), "Cảnh báo" và "Điều kiện". Mỗi dòng có Mã CBVC. */
export async function buildCheckExport(result: CheckResult, exportedBy: string): Promise<Buffer> {
  const workbook = createWorkbook();
  addTableSheet(workbook, 'Thiếu dữ liệu', HEADERS, toRows(result.blocking, 'Chặn xuất biểu'));
  addTableSheet(workbook, 'Cảnh báo', HEADERS, toRows(result.warnings, 'Cảnh báo'));
  addConditionSheet(workbook, {
    year: result.year, exportedBy,
    extra: [['Số lượt thiếu dữ liệu', String(result.blocking.length)], ['Số lượt cảnh báo', String(result.warnings.length)],
      ['Cấu hình báo cáo', result.configIncomplete ? result.configReasons.join('; ') : 'Đủ']],
  });
  return workbookToBuffer(workbook);
}
