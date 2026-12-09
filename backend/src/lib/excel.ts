import ExcelJS from 'exceljs';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type CellValue = string | number | null;

const SHEET_NAME_MAX = 31;
const FORBIDDEN_SHEET_CHARS = /[\\/?*[\]:]/g;
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** `YYYY-MM-DD` → `dd/MM/yyyy`; giá trị rỗng/không đúng dạng ngày trả chuỗi rỗng. */
export function formatDateVN(ymd: string | null | undefined): string {
  const match = typeof ymd === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

/** Chặn chèn công thức: ô văn bản bắt đầu bằng `= + - @` được thêm dấu `'` phía trước (số giữ nguyên kiểu số). */
export function safeCell(value: CellValue): CellValue {
  return typeof value === 'string' && FORMULA_PREFIX.test(value) ? `'${value}` : value;
}

/** Tên sheet hợp lệ của Excel (≤ 31 ký tự, không có `\ / ? * [ ] :`), không trùng tên đã dùng (không phân biệt hoa/thường). */
export function uniqueSheetName(wanted: string, used: ReadonlySet<string>): string {
  const base = wanted.replace(FORBIDDEN_SHEET_CHARS, ' ').replace(/^'+|'+$/g, '').trim().slice(0, SHEET_NAME_MAX) || 'Sheet';
  const taken = new Set([...used].map((n) => n.toLowerCase()));
  let candidate = base;
  for (let n = 2; taken.has(candidate.toLowerCase()); n += 1) {
    const suffix = ` (${n})`;
    candidate = `${base.slice(0, SHEET_NAME_MAX - suffix.length)}${suffix}`;
  }
  return candidate;
}

/** Thêm một sheet: dòng tiêu đề in đậm, cố định hàng đầu, mỗi dòng dữ liệu là mảng ô theo thứ tự cột. */
export function addTableSheet(
  workbook: ExcelJS.Workbook,
  name: string,
  headers: readonly string[],
  rows: Iterable<readonly CellValue[]>,
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.addRow(headers.map(safeCell)).font = { bold: true };
  for (const row of rows) sheet.addRow(row.map(safeCell));
  headers.forEach((header, index) => {
    sheet.getColumn(index + 1).width = Math.min(Math.max(header.length + 4, 14), 40);
  });
  return sheet;
}

export async function workbookToBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export const createWorkbook = (): ExcelJS.Workbook => new ExcelJS.Workbook();
