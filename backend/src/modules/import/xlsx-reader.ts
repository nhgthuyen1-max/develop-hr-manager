import path from 'node:path';
import ExcelJS from 'exceljs';
import yauzl from 'yauzl';
import { AppError } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import type { RawCell } from './cells';

export const MB = 1024 * 1024;
export const MAX_UNCOMPRESSED_BYTES = 100 * MB;
export const MAX_ZIP_ENTRIES = 1000;
export const MAX_COLUMNS = 60;
export const DATA_SHEET_NAME = 'Dữ liệu';
export const META_SHEET_NAME = '_meta';
export const ERRORS_COLUMN_KEY = '_errors';
export const STAFF_CODE_KEY = 'staffCode';

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface UploadedXlsx {
  originalname: string;
  buffer: Buffer;
}

/** Cột định danh bắt buộc của tệp: hồ sơ/chức năng dùng `staffCode`, danh mục dùng `code`. */
export interface IdentityColumn {
  key: string;
  /** Nhãn hàng 1 (không dấu * ) để nhận diện khi tệp chỉ có hàng nhãn. */
  label: string;
  /** Tên hiển thị trong thông báo thiếu cột. */
  displayLabel: string;
}

export const STAFF_IDENTITY: IdentityColumn = { key: STAFF_CODE_KEY, label: 'Mã CBVC', displayLabel: 'Mã CBVC' };
export const CATALOG_CODE_KEY = 'code';
export const CATALOG_IDENTITY: IdentityColumn = { key: CATALOG_CODE_KEY, label: 'Mã', displayLabel: 'Mã' };

export interface ReaderLimits {
  maxRows: number;
  maxBytes: number;
  /** Mặc định `STAFF_IDENTITY`. */
  identity?: IdentityColumn;
}

const invalidFile = (message: string, details?: Record<string, unknown>) =>
  new AppError(400, 'INVALID_FILE', message, details);

/** Lỗi cấu trúc tệp (400, không tạo phiên): mỗi loại một mã riêng để frontend/test phân biệt. */
const structureError = (code: string, message: string, details?: Record<string, unknown>) =>
  new AppError(400, code, message, details);

/** Bước 1–3 của 5.9.2: đuôi tệp, kích thước, chữ ký ZIP. `mimetype` do trình duyệt gửi không được tin. */
export function checkUploadBasics(file: UploadedXlsx, limits: Pick<ReaderLimits, 'maxBytes'>): void {
  const extension = path.extname(file.originalname).toLowerCase();
  if (extension !== '.xlsx') {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE_TYPE',
      'Chỉ nhận tệp Excel .xlsx. Với tệp .xls/.csv, hãy mở bằng Excel và chọn "Lưu thành → Excel Workbook (.xlsx)".',
    );
  }
  if (file.buffer.length > limits.maxBytes) {
    throw new AppError(400, 'FILE_TOO_LARGE', `Tệp vượt quá ${Math.round(limits.maxBytes / MB)} MB`);
  }
  if (!ZIP_SIGNATURE.every((byte, i) => file.buffer[i] === byte)) {
    throw invalidFile('Tệp không phải Excel .xlsx hợp lệ (có thể là tệp CSV/XLS bị đổi tên)');
  }
}

const tooLargeUncompressed = () => invalidFile(`Dung lượng giải nén vượt quá ${MAX_UNCOMPRESSED_BYTES / MB} MB`);

/**
 * Đọc thật từng mục qua `openReadStream`, đếm byte giải nén thực tế (không tin kích thước khai báo).
 * Hủy ngay khi tổng vượt giới hạn hoặc mục có byte thật khác kích thước khai báo.
 */
function drainEntry(zip: yauzl.ZipFile, entry: yauzl.Entry, budget: number): Promise<number> {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (streamError, stream) => {
      if (streamError || !stream) {
        return reject(invalidFile('Tệp không phải Excel .xlsx hợp lệ (không giải nén được một mục bên trong)'));
      }
      let counted = 0;
      let settled = false;
      const fail = (error: AppError) => {
        if (settled) return;
        settled = true;
        stream.destroy();
        reject(error);
      };
      stream.on('data', (chunk: Buffer) => {
        counted += chunk.length;
        if (counted > budget) fail(tooLargeUncompressed());
        else if (counted > entry.uncompressedSize) fail(invalidFile('Tệp .xlsx có kích thước giải nén khai báo sai (nghi tệp độc hại)'));
      });
      stream.on('error', () => fail(invalidFile('Tệp không phải Excel .xlsx hợp lệ (dữ liệu nén bị hỏng hoặc khai báo sai kích thước)')));
      stream.on('end', () => {
        if (settled) return;
        if (counted !== entry.uncompressedSize) {
          return fail(invalidFile('Tệp .xlsx có kích thước giải nén khai báo sai (nghi tệp độc hại)'));
        }
        settled = true;
        resolve(counted);
      });
    });
  });
}

/**
 * Bước 4: đọc central directory rồi giải nén từng mục để đếm byte thực TRƯỚC khi exceljs nạp tệp.
 * Tệp qua được bước này có mọi mục đúng bằng kích thước khai báo và tổng ≤ 100 MB, nên exceljs
 * (dùng cùng bộ đệm bất biến) không thể giải nén vượt giới hạn.
 */
export function inspectZip(buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (openError, zip) => {
      if (openError || !zip) return reject(invalidFile('Tệp không phải Excel .xlsx hợp lệ (không đọc được cấu trúc nén)'));
      const names = new Set<string>();
      let declaredBytes = 0;
      let actualBytes = 0;
      let finished = false;
      const finish = (error?: AppError) => {
        if (finished) return;
        finished = true;
        zip.close();
        if (error) reject(error);
        else resolve();
      };
      zip.on('error', () => finish(invalidFile('Tệp không phải Excel .xlsx hợp lệ (cấu trúc nén bị hỏng)')));
      zip.on('entry', (entry: yauzl.Entry) => {
        names.add(entry.fileName);
        declaredBytes += entry.uncompressedSize;
        if (names.size > MAX_ZIP_ENTRIES) return finish(invalidFile(`Tệp chứa quá ${MAX_ZIP_ENTRIES} mục bên trong`));
        if (declaredBytes > MAX_UNCOMPRESSED_BYTES) return finish(tooLargeUncompressed());
        if (entry.fileName.endsWith('/')) return zip.readEntry();
        drainEntry(zip, entry, MAX_UNCOMPRESSED_BYTES - actualBytes).then(
          (bytes) => {
            actualBytes += bytes;
            zip.readEntry();
          },
          (error: AppError) => finish(error),
        );
      });
      zip.on('end', () => {
        if (names.has('xl/vbaProject.bin')) return finish(invalidFile('Tệp có chứa macro (vbaProject.bin), không được chấp nhận'));
        if (!names.has('[Content_Types].xml') || !names.has('xl/workbook.xml')) {
          return finish(invalidFile('Tệp không phải Excel .xlsx hợp lệ (thiếu xl/workbook.xml)'));
        }
        finish();
      });
      zip.readEntry();
    });
  });
}

/** Chuyển giá trị ô của exceljs thành RawCell (đơn giản, JSON được). */
export function toRawCell(value: ExcelJS.CellValue): RawCell {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : { type: 'date', iso: value.toISOString() };
  if (typeof value !== 'object') return value as string | number | boolean;
  if ('richText' in value) return value.richText.map((part) => part.text).join('');
  if ('error' in value) return { type: 'error', error: String(value.error) };
  if ('formula' in value || 'sharedFormula' in value) {
    const result = (value as { result?: ExcelJS.CellValue }).result;
    return { type: 'formula', result: result === undefined || result === null ? undefined : toRawCell(result) };
  }
  if ('text' in value) return toRawCell(value.text as ExcelJS.CellValue); // hyperlink
  return null;
}

const isBlank = (cell: RawCell): boolean => {
  if (cell === null) return true;
  if (typeof cell === 'string') return cell.trim() === '';
  return false;
};

/** Nhãn so khớp dự phòng: bỏ dấu, không phân biệt hoa thường, bỏ hậu tố " *". */
export function normalizeLabel(label: string): string {
  return normalize(label.replace(/\s*\*\s*$/, ''));
}

export interface SheetColumn {
  /** Số cột trong Excel (A = 1). */
  index: number;
  /** Mã kỹ thuật (hàng 2) hoặc nhãn đã chuẩn hóa (dự phòng) — `staffCode` luôn là mã. */
  key: string;
  /** Nhãn gốc ở hàng 1 (để hiển thị trong tệp lỗi/thông báo). */
  label: string;
}

export interface SheetRow {
  /** Số hàng thật trong Excel (đã tính 2 hàng tiêu đề). */
  rowNumber: number;
  /** key cột → giá trị thô. */
  cells: Record<string, RawCell>;
}

export interface ParsedSheet {
  sheetName: string;
  /** true: hàng 2 là mã kỹ thuật; false: dự phòng theo nhãn hàng 1. */
  hasTechnicalRow: boolean;
  columns: SheetColumn[];
  rows: SheetRow[];
  /** Nội dung sheet ẩn `_meta` (cột A = khóa, cột B = giá trị) nếu có. */
  meta: Record<string, string>;
}

function readMeta(workbook: ExcelJS.Workbook): Record<string, string> {
  const sheet = workbook.getWorksheet(META_SHEET_NAME);
  const meta: Record<string, string> = Object.create(null);
  sheet?.eachRow((row) => {
    const key = toText(row.getCell(1).value);
    if (key && !FORBIDDEN_KEYS.has(key)) meta[key] = toText(row.getCell(2).value);
  });
  return { ...meta };
}

function toText(value: ExcelJS.CellValue): string {
  const raw = toRawCell(value);
  if (raw === null) return '';
  if (typeof raw === 'object') return raw.type === 'formula' && typeof raw.result !== 'object' ? String(raw.result ?? '') : '';
  return String(raw).trim();
}

function pickSheet(workbook: ExcelJS.Workbook): ExcelJS.Worksheet {
  const named = workbook.getWorksheet(DATA_SHEET_NAME);
  if (named) return named;
  const first = workbook.worksheets.find((sheet) => sheet.name !== META_SHEET_NAME);
  if (!first) throw invalidFile('Tệp không có sheet dữ liệu');
  return first;
}

function buildColumns(sheet: ExcelJS.Worksheet, identity: IdentityColumn): { columns: SheetColumn[]; hasTechnicalRow: boolean } {
  const lastColumn = Math.max(sheet.columnCount, sheet.getRow(1).cellCount);
  const hasTechnicalRow = toText(sheet.getCell(2, 1).value) === identity.key;
  const columns: SheetColumn[] = [];
  for (let index = 1; index <= lastColumn; index += 1) {
    const label = toText(sheet.getCell(1, index).value);
    const technical = hasTechnicalRow ? toText(sheet.getCell(2, index).value) : '';
    const rawKey = hasTechnicalRow ? technical : normalizeLabel(label);
    if (rawKey === '' && label === '') continue; // cột trống hoàn toàn ở tiêu đề
    const key = !hasTechnicalRow && rawKey === normalizeLabel(identity.label) ? identity.key : rawKey;
    // Cột "Lỗi" (`_errors`) của tệp lỗi: bỏ qua.
    if (key === ERRORS_COLUMN_KEY || (!hasTechnicalRow && key === normalizeLabel('Lỗi'))) continue;
    columns.push({ index, key, label });
  }
  return { columns, hasTechnicalRow };
}

function checkColumns(columns: SheetColumn[], hasTechnicalRow: boolean, identity: IdentityColumn): void {
  const seen = new Set<string>();
  for (const column of columns) {
    if (column.key === '') {
      const where = hasTechnicalRow ? 'mã kỹ thuật (hàng 2)' : 'tiêu đề';
      throw structureError('INVALID_COLUMNS', `Cột ${column.index} thiếu ${where}`, { column: column.index });
    }
    if (FORBIDDEN_KEYS.has(column.key)) {
      throw structureError('INVALID_COLUMNS', `Mã cột không hợp lệ: ${column.key}`, { column: column.index });
    }
    if (seen.has(column.key)) {
      throw structureError('DUPLICATE_COLUMN', `Cột bị trùng: ${column.label || column.key}`, { column: column.index });
    }
    seen.add(column.key);
  }
  if (!seen.has(identity.key)) {
    throw structureError('MISSING_STAFF_CODE_COLUMN', `Thiếu cột "${identity.displayLabel}"`);
  }
  if (columns.length > MAX_COLUMNS) {
    throw structureError('TOO_MANY_COLUMNS', `Tệp có quá ${MAX_COLUMNS} cột`);
  }
}

function collectRows(sheet: ExcelJS.Worksheet, columns: SheetColumn[], firstDataRow: number, maxRows: number): SheetRow[] {
  const rows: SheetRow[] = [];
  const lastRow = sheet.rowCount;
  for (let rowNumber = firstDataRow; rowNumber <= lastRow; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const cells: Record<string, RawCell> = {};
    let blank = true;
    for (const column of columns) {
      const cell = toRawCell(row.getCell(column.index).value);
      cells[column.key] = cell;
      if (!isBlank(cell)) blank = false;
    }
    if (blank) continue;
    if (rows.length >= maxRows) {
      throw structureError('TOO_MANY_ROWS', `Tệp có quá ${maxRows} dòng dữ liệu`, { maxRows });
    }
    rows.push({ rowNumber, cells });
  }
  if (rows.length === 0) throw structureError('NO_DATA_ROWS', 'Tệp không có dòng dữ liệu nào');
  return rows;
}

/** Bước 5 của 5.9.2 + nhận diện cột + gom dòng. Dòng trống bị bỏ, `rowNumber` giữ số hàng thật. */
export async function parseWorkbook(buffer: Buffer, limits: Pick<ReaderLimits, 'maxRows' | 'identity'>): Promise<ParsedSheet> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  } catch {
    throw invalidFile('Không đọc được tệp Excel (tệp hỏng hoặc không đúng định dạng .xlsx)');
  }
  const sheet = pickSheet(workbook);
  const identity = limits.identity ?? STAFF_IDENTITY;
  const { columns, hasTechnicalRow } = buildColumns(sheet, identity);
  checkColumns(columns, hasTechnicalRow, identity);
  const rows = collectRows(sheet, columns, hasTechnicalRow ? 3 : 2, limits.maxRows);
  return { sheetName: sheet.name, hasTechnicalRow, columns, rows, meta: readMeta(workbook) };
}

/** Toàn bộ quy trình đọc tệp tải lên: kiểm tra → zip → exceljs. */
export async function readXlsxUpload(file: UploadedXlsx, limits: ReaderLimits): Promise<ParsedSheet> {
  checkUploadBasics(file, limits);
  await inspectZip(file.buffer);
  return parseWorkbook(file.buffer, limits);
}
