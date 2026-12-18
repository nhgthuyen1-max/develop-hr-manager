import type ExcelJS from 'exceljs';
import { CellValue, createWorkbook, formatDateVN, safeCell, workbookToBuffer } from '../../lib/excel';
import { addConditionSheet, profileNote } from './export-common';
import type { BoiDuongList, ChuyenMonList, ListRow } from './lists';

export const boiDuongExportName = (year: number): string => `danh-sach-boi-duong-${year}.xlsx`;
export const chuyenMonExportName = (year: number): string => `danh-sach-dao-tao-chuyen-mon-${year}.xlsx`;

const BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' },
};

/** Dòng tiêu đề (gộp ngang), chú thích hồ sơ nhân sự (GA8) và một dòng trống; trả về số dòng đã dùng. */
function addTitle(sheet: ExcelJS.Worksheet, title: string, lastColumn: number, year: number): number {
  sheet.mergeCells(1, 1, 1, lastColumn);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { bold: true, size: 13 };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  sheet.getRow(1).height = 36;
  sheet.mergeCells(2, 1, 2, lastColumn);
  sheet.getCell(2, 1).value = profileNote(year);
  sheet.getCell(2, 1).font = { italic: true };
  return 3;
}

function styleHeader(sheet: ExcelJS.Worksheet, fromRow: number, toRow: number, columns: number): void {
  for (let r = fromRow; r <= toRow; r += 1) {
    for (let c = 1; c <= columns; c += 1) {
      const cell = sheet.getCell(r, c);
      cell.font = { bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = BORDER;
    }
  }
}

function addDataRows(sheet: ExcelJS.Worksheet, rows: CellValue[][]): void {
  for (const values of rows) {
    const row = sheet.addRow(values.map(safeCell));
    row.eachCell({ includeEmpty: true }, (cell) => { cell.border = BORDER; });
  }
}

const baseCells = (r: ListRow): CellValue[] => [r.stt, r.fullName, r.departmentName, r.titleOrPosition, r.className, formatDateVN(r.startDate), formatDateVN(r.endDate), r.schoolName, r.cost];

function setWidths(sheet: ExcelJS.Worksheet, widths: number[]): void {
  widths.forEach((width, i) => { sheet.getColumn(i + 1).width = width; });
}

const peopleLine = (label: string, count: number, total: number | null, percentValue: number | null): string =>
  `   - Số lượng ${label} đã cử tham gia đào tạo, bồi dưỡng nâng cao chuyên môn, nghiệp vụ: ${count}${total === null ? '' : `/${total}`} ${label}${percentValue === null ? '' : `, đạt ${percentValue}%`}`;

/** Xuất danh sách cử đi bồi dưỡng (9 cột in của BC BD + Loại hình, CDNN) kèm số bác sĩ/điều dưỡng; tỷ lệ chỉ hiện khi đã nhập mẫu số. */
export async function buildBoiDuongExport(list: BoiDuongList, exportedBy: string): Promise<Buffer> {
  const workbook = createWorkbook();
  const sheet = workbook.addWorksheet('Danh sách bồi dưỡng');
  const headers = ['STT', 'HỌ VÀ TÊN', 'KHOA PHÒNG', 'CHỨC DANH/ CHỨC VỤ', 'TÊN LỚP', 'NGÀY BẮT ĐẦU', 'NGÀY KẾT THÚC', 'TÊN TRƯỜNG', 'KINH PHÍ', 'Loại hình', 'CDNN để thống kê'];
  let next = addTitle(sheet, `DANH SÁCH VIÊN CHỨC, NGƯỜI LAO ĐỘNG ĐƯỢC CỬ THAM GIA BỒI DƯỠNG NĂM ${list.year}`, headers.length, list.year);
  sheet.addRow([]);
  next += 1;
  sheet.addRow(headers);
  styleHeader(sheet, next, next, headers.length);
  addDataRows(sheet, list.rows.map((r) => [...baseCells(r), r.typeName, r.professionalTitleName]));
  sheet.addRow([]);
  sheet.addRow([peopleLine('Bác sĩ', list.doctorCount, list.totalDoctors, list.doctorPercent)]);
  sheet.addRow([peopleLine('Điều dưỡng', list.nurseCount, list.totalNurses, list.nursePercent)]);
  setWidths(sheet, [6, 26, 22, 26, 36, 14, 14, 28, 16, 22, 26]);
  addConditionSheet(workbook, { year: list.year, exportedBy });
  return workbookToBuffer(workbook);
}

/** Xuất danh sách đào tạo chuyên môn: TÊN LỚP chia ĐẠI HỌC / SAU ĐẠI HỌC / KHÁC, TÊN TRƯỜNG chia TRONG NƯỚC / NGOÀI NƯỚC (như BC CM). */
export async function buildChuyenMonExport(list: ChuyenMonList, exportedBy: string): Promise<Buffer> {
  const workbook = createWorkbook();
  const sheet = workbook.addWorksheet('Danh sách đào tạo');
  const columns = 11;
  const top = addTitle(sheet, `DANH SÁCH VIÊN CHỨC, NGƯỜI LAO ĐỘNG ĐƯỢC CỬ THAM GIA ĐÀO TẠO NÂNG CAO TRÌNH ĐỘ CHUYÊN MÔN NĂM ${list.year}`, columns, list.year);
  sheet.addRow([]);
  const head1 = top + 1;
  sheet.addRow(['STT', 'HỌ VÀ TÊN', 'KHOA PHÒNG', 'CHỨC DANH', 'TÊN LỚP', null, null, 'NGÀY BẮT ĐẦU', 'NGÀY KẾT THÚC', 'TÊN TRƯỜNG', null]);
  sheet.addRow([null, null, null, null, 'ĐẠI HỌC', 'SAU ĐẠI HỌC', 'KHÁC', null, null, 'TRONG NƯỚC', 'NGOÀI NƯỚC']);
  for (const col of [1, 2, 3, 4, 8, 9]) sheet.mergeCells(head1, col, head1 + 1, col);
  sheet.mergeCells(head1, 5, head1, 7);
  sheet.mergeCells(head1, 10, head1, 11);
  styleHeader(sheet, head1, head1 + 1, columns);
  addDataRows(sheet, list.rows.map((r) => {
    const byDegree = (column: string): string | null => (r.degreeColumn === column ? r.className : null);
    const foreign = r.scope === 'FOREIGN';
    return [r.stt, r.fullName, r.departmentName, r.titleOrPosition, byDegree('DAI_HOC'), byDegree('SAU_DAI_HOC'), byDegree('KHAC'),
      formatDateVN(r.startDate), formatDateVN(r.endDate), foreign ? null : r.schoolName, foreign ? r.schoolName : null];
  }));
  setWidths(sheet, [6, 26, 22, 26, 30, 30, 30, 14, 14, 26, 26]);
  addConditionSheet(workbook, { year: list.year, exportedBy });
  return workbookToBuffer(workbook);
}
