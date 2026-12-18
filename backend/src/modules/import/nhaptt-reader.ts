import ExcelJS from 'exceljs';
import { AppError } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import type { RawCell } from './cells';
import { assertNhapTtColumns, HEADER_SCAN_ROWS, keyOfTitle, NHAP_TT_NAME } from './nhaptt-columns';
import { checkUploadBasics, inspectZip, toRawCell } from './xlsx-reader';
import type { ParsedSheet, ReaderLimits, SheetColumn, SheetRow, UploadedXlsx } from './xlsx-reader';

const invalidFile = (message: string) => new AppError(400, 'INVALID_FILE', message);

/** Ô công thức lấy kết quả đã lưu (chưa tính hoặc lỗi → trống): các cột nhập tay của NHAP TT hiếm khi là công thức, cột tính sẵn thì bị bỏ qua. */
function plain(raw: RawCell): RawCell {
  if (raw === null || typeof raw !== 'object' || raw.type !== 'formula') return raw;
  const { result } = raw;
  return result === undefined || (result !== null && typeof result === 'object' && result.type === 'error') ? null : result;
}

const cellText = (value: ExcelJS.CellValue): string => {
  const raw = plain(toRawCell(value));
  return raw === null || typeof raw === 'object' ? '' : String(raw);
};

/** Sheet "NHAP TT" (không phân biệt hoa/thường); không có → sheet đầu tiên không phải `_meta`. */
function pickSheet(workbook: ExcelJS.Workbook): ExcelJS.Worksheet {
  const wanted = normalize(NHAP_TT_NAME);
  const named = workbook.worksheets.find((sheet) => normalize(sheet.name) === wanted);
  const sheet = named ?? workbook.worksheets.find((s) => s.name !== '_meta');
  if (!sheet) throw invalidFile('Tệp không có sheet dữ liệu');
  return sheet;
}

interface Header { rowNumber: number; columns: SheetColumn[] }

/** Cột nhận ra ở một dòng: mỗi khóa chỉ lấy lần xuất hiện đầu tiên (tiêu đề lặp bị bỏ). */
function columnsOfRow(sheet: ExcelJS.Worksheet, rowNumber: number): SheetColumn[] {
  const row = sheet.getRow(rowNumber);
  const taken = new Set<string>();
  const columns: SheetColumn[] = [];
  for (let index = 1; index <= sheet.columnCount; index += 1) {
    const label = cellText(row.getCell(index).value).trim();
    const key = label === '' ? null : keyOfTitle(label);
    if (key === null || taken.has(key)) continue;
    taken.add(key);
    columns.push({ index, key, label });
  }
  return columns;
}

/** Dòng tiêu đề = dòng có nhiều cột nhận ra nhất trong `HEADER_SCAN_ROWS` dòng đầu (hòa → dòng trên); không nhận ra cột nào → dòng 1. */
function findHeader(sheet: ExcelJS.Worksheet): Header {
  let best: Header = { rowNumber: 1, columns: [] };
  const last = Math.min(HEADER_SCAN_ROWS, Math.max(sheet.rowCount, 1));
  for (let rowNumber = 1; rowNumber <= last; rowNumber += 1) {
    const columns = columnsOfRow(sheet, rowNumber);
    if (columns.length > best.columns.length) best = { rowNumber, columns };
  }
  return best;
}

const isBlank = (cell: RawCell): boolean => cell === null || (typeof cell === 'string' && cell.trim() === '');

/** Dòng mã kỹ thuật của tệp lỗi do hệ thống xuất (ngay dưới dòng tiêu đề): mọi ô có giá trị đều bằng khóa cột. */
function isTechnicalRow(cells: Record<string, RawCell>): boolean {
  const filled = Object.entries(cells).filter(([, value]) => !isBlank(value));
  return filled.length > 0 && filled.every(([key, value]) => value === key);
}

function collectRows(sheet: ExcelJS.Worksheet, header: Header, maxRows: number): SheetRow[] {
  const rows: SheetRow[] = [];
  for (let rowNumber = header.rowNumber + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const cells: Record<string, RawCell> = {};
    for (const column of header.columns) cells[column.key] = plain(toRawCell(row.getCell(column.index).value));
    if (Object.values(cells).every(isBlank)) continue;
    if (rowNumber === header.rowNumber + 1 && isTechnicalRow(cells)) continue;
    if (rows.length >= maxRows) throw new AppError(400, 'TOO_MANY_ROWS', `Tệp có quá ${maxRows} dòng dữ liệu`, { maxRows });
    rows.push({ rowNumber, cells });
  }
  if (rows.length === 0) throw new AppError(400, 'NO_DATA_ROWS', 'Tệp không có dòng dữ liệu nào');
  return rows;
}

/**
 * Đọc tệp Excel thống kê đào tạo cũ (sheet NHAP TT): cùng kiểm tra tệp/zip như mọi lần nhập, nhưng dòng tiêu đề được tìm trong
 * `HEADER_SCAN_ROWS` dòng đầu và cột nhận theo tiêu đề (không cần cột Mã CBVC, không có hàng mã kỹ thuật).
 */
export async function readNhapTtUpload(file: UploadedXlsx, limits: Pick<ReaderLimits, 'maxRows' | 'maxBytes'>): Promise<ParsedSheet> {
  checkUploadBasics(file, limits);
  await inspectZip(file.buffer);
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(file.buffer as unknown as ExcelJS.Buffer);
  } catch {
    throw invalidFile('Không đọc được tệp Excel (tệp hỏng hoặc không đúng định dạng .xlsx)');
  }
  const sheet = pickSheet(workbook);
  const header = findHeader(sheet);
  assertNhapTtColumns(header.columns.map((c) => c.key));
  const rows = collectRows(sheet, header, limits.maxRows);
  return { sheetName: sheet.name, hasTechnicalRow: false, columns: header.columns, rows, meta: {} };
}
