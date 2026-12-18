import type ExcelJS from 'exceljs';
import { createWorkbook, workbookToBuffer } from '../../lib/excel';
import { COLUMN_HEADERS, COLUMNS } from './bnv-0208b';
import type { BnvResult } from './bnv-service';
import { addConditionSheet, profileNote } from './export-common';

export const bnvExportName = (year: number, draft: boolean): string => `bieu-0208b-dao-tao-boi-duong-${year}${draft ? '-NHAP' : ''}.xlsx`;

/** Nội dung dòng đỏ của bản nháp (Q2). */
export function draftBanner(result: Pick<BnvResult, 'blockingCount' | 'configReasons'>): string {
  const parts = [...result.configReasons];
  if (result.blockingCount > 0) parts.push(`còn ${result.blockingCount} lượt thiếu thông tin`);
  return `BẢN NHÁP — ${parts.join('; ')}`;
}

const LAST_COLUMN = 14;
const FIRST_DATA_COLUMN = 3;
const HEADER_ROWS = 11;
const BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' },
};
const CENTER: Partial<ExcelJS.Alignment> = { horizontal: 'center', vertical: 'middle', wrapText: true };

/** Ghi giá trị vào ô đầu của vùng gộp; nhãn/tiêu đề là hằng của mẫu nên không qua `safeCell` (nhãn bắt đầu bằng "-"). */
function mergedText(sheet: ExcelJS.Worksheet, r1: number, c1: number, r2: number, c2: number, text: string, alignment: Partial<ExcelJS.Alignment>, bold = false): void {
  sheet.mergeCells(r1, c1, r2, c2);
  const cell = sheet.getCell(r1, c1);
  cell.value = text;
  cell.alignment = alignment;
  cell.font = { bold };
}

/** Khối đầu biểu: mã biểu, tên biểu, đơn vị, dòng đơn vị tính, tiêu đề 12 cột và dòng mã cột (dòng 1–11 của mẫu, lệch `top` dòng khi có dòng nháp). */
function addHeader(sheet: ExcelJS.Worksheet, year: number, top: number): void {
  const left: Partial<ExcelJS.Alignment> = { vertical: 'top', wrapText: true };
  mergedText(sheet, top + 1, 1, top + 6, 3,
    'Biểu số: 0208b.N.CBCCVC\nBan hành theo Thông tư số 18/2025/TT-BNV\nngày 08/10/2025 của Bộ trưởng Bộ Nội vụ\nNgày nhận báo cáo:', left);
  mergedText(sheet, top + 1, 4, top + 6, 8, `SỐ LƯỢT VIÊN CHỨC ĐƯỢC\nĐÀO TẠO, BỒI DƯỠNG\nNĂM ${year}`, CENTER, true);
  mergedText(sheet, top + 1, 9, top + 6, LAST_COLUMN, 'Đơn vị báo cáo:\nĐơn vị nhận báo cáo:', left);
  mergedText(sheet, top + 7, 1, top + 7, LAST_COLUMN, 'Đơn vị tính: Số lượt; Kinh phí: Triệu đồng.', { horizontal: 'center' });
  const h = top + 8;
  mergedText(sheet, h, 1, h + 2, 1, COLUMN_HEADERS.content, CENTER, true);
  mergedText(sheet, h, 2, h + 2, 2, COLUMN_HEADERS.codeColumn, CENTER, true);
  mergedText(sheet, h, 3, h + 2, 3, COLUMN_HEADERS.total, CENTER, true);
  mergedText(sheet, h, 4, h, LAST_COLUMN, COLUMN_HEADERS.detail, CENTER, true);
  mergedText(sheet, h + 1, 4, h + 2, 4, COLUMN_HEADERS.leader, CENTER, true);
  mergedText(sheet, h + 1, 5, h + 1, 9, COLUMN_HEADERS.nonLeader, CENTER, true);
  mergedText(sheet, h + 1, 10, h + 1, LAST_COLUMN, COLUMN_HEADERS.ageGroup, CENTER, true);
  COLUMNS.slice(2).forEach((col, i) => {
    const cell = sheet.getCell(h + 2, 5 + i);
    cell.value = col.label;
    cell.alignment = CENTER;
    cell.font = { bold: true };
  });
  ['A', 'B', ...COLUMNS.map((c) => c.code)].forEach((code, i) => {
    const cell = sheet.getCell(top + HEADER_ROWS, i + 1);
    cell.value = code;
    cell.alignment = CENTER;
  });
  for (let r = h; r <= top + HEADER_ROWS; r += 1) for (let c = 1; c <= LAST_COLUMN; c += 1) sheet.getCell(r, c).border = BORDER;
  sheet.getRow(h + 2).height = 42;
}

function addBody(sheet: ExcelJS.Worksheet, result: BnvResult, top: number): number {
  result.rows.forEach((row, index) => {
    const r = top + HEADER_ROWS + 1 + index;
    const label = sheet.getCell(r, 1);
    label.value = row.label;
    label.alignment = { vertical: 'middle', wrapText: true, indent: Math.max(row.indent - 1, 0) };
    sheet.getCell(r, 2).value = row.code;
    sheet.getCell(r, 2).alignment = { horizontal: 'center', vertical: 'middle' };
    row.cells.forEach((value, i) => {
      const cell = sheet.getCell(r, FIRST_DATA_COLUMN + i);
      cell.value = value;
      if (value !== null) cell.numFmt = row.isCost ? '#,##0.000' : '#,##0';
    });
    for (let c = 1; c <= LAST_COLUMN; c += 1) {
      const cell = sheet.getCell(r, c);
      cell.border = BORDER;
      if (row.indent <= 1) cell.font = { bold: true };
    }
  });
  return top + HEADER_ROWS + result.rows.length;
}

/** Xuất biểu BNV 0208b theo bố cục mẫu (dòng đầu, tiêu đề, 12 cột, mã dòng 01..), chú thích hồ sơ nhân sự (GA8) và chân biểu; bản nháp có dòng đỏ ở đầu. */
export async function buildBnvExport(result: BnvResult, exportedBy: string, draft: boolean): Promise<Buffer> {
  const workbook = createWorkbook();
  const sheet = workbook.addWorksheet('MAU BC BNV');
  const showBanner = draft && result.status === 'INCOMPLETE';
  const top = showBanner ? 1 : 0;
  if (showBanner) {
    sheet.mergeCells(1, 1, 1, LAST_COLUMN);
    const banner = sheet.getCell(1, 1);
    banner.value = draftBanner(result);
    banner.font = { bold: true, size: 14, color: { argb: 'FFFF0000' } };
    banner.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.getRow(1).height = 26;
  }
  addHeader(sheet, result.year, top);
  const last = addBody(sheet, result, top);
  sheet.mergeCells(last + 2, 1, last + 2, LAST_COLUMN);
  sheet.getCell(last + 2, 1).value = profileNote(result.year);
  sheet.getCell(last + 2, 1).font = { italic: true };
  mergedText(sheet, last + 4, 1, last + 4, 4, 'Người lập bảng', { horizontal: 'center' }, true);
  mergedText(sheet, last + 4, 9, last + 4, LAST_COLUMN, 'GIÁM ĐỐC', { horizontal: 'center' }, true);
  sheet.getColumn(1).width = 62;
  sheet.getColumn(2).width = 8;
  for (let c = FIRST_DATA_COLUMN; c <= LAST_COLUMN; c += 1) sheet.getColumn(c).width = 12;
  sheet.views = [{ state: 'frozen', xSplit: 2, ySplit: top + HEADER_ROWS }];
  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  addConditionSheet(workbook, {
    year: result.year, exportedBy,
    extra: [['Trạng thái', showBanner ? draftBanner(result) : 'Chính thức']],
  });
  return workbookToBuffer(workbook);
}
