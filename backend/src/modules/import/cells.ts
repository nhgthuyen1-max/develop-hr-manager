import { normalize } from '../../lib/normalize';
import { normalizeStaffCode, STAFF_CODE_MAX_LENGTH } from '../../lib/staff-code';

/**
 * Giá trị thô của một ô sau khi `xlsx-reader` đơn giản hóa (JSON được, lưu được vào rows.json).
 * Rich text/hyperlink đã thành chuỗi; ô ngày thành `date` (ISO UTC); công thức giữ kết quả đã lưu.
 */
export type RawCell =
  | string
  | number
  | boolean
  | null
  | { type: 'date'; iso: string }
  | { type: 'formula'; result: RawCell | undefined }
  | { type: 'error'; error: string };

export type CellResult<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): CellResult<T> => ({ ok: true, value });
const fail = <T>(error: string): CellResult<T> => ({ ok: false, error });

/** Bóc công thức/lỗi để còn giá trị thật; trống → null. */
function unwrap(raw: RawCell | undefined): CellResult<string | number | boolean | { type: 'date'; iso: string } | null> {
  let value = raw;
  if (value !== null && typeof value === 'object' && value.type === 'formula') {
    if (value.result === undefined) return fail('Ô chứa công thức chưa tính');
    value = value.result;
  }
  if (value !== null && typeof value === 'object' && value.type === 'error') {
    return fail(`Ô chứa giá trị lỗi (${value.error})`);
  }
  if (value === undefined || value === null) return ok(null);
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return ok(trimmed === '' ? null : trimmed);
  }
  return ok(value as string | number | boolean | { type: 'date'; iso: string });
}

/** `true` khi ô trống (không có giá trị sau khi trim). */
export function isEmptyCell(raw: RawCell | undefined): boolean {
  const result = unwrap(raw);
  return result.ok && result.value === null;
}

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

/** `YYYY-MM-DD` nếu (y, m, d) là ngày có thật, ngược lại null. */
function isoDate(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function convertText(raw: RawCell | undefined, options: { maxLength?: number } = {}): CellResult<string | null> {
  const cell = unwrap(raw);
  if (!cell.ok) return cell;
  const { value } = cell;
  if (value === null) return ok(null);
  let text: string;
  if (typeof value === 'string') text = value;
  else if (typeof value === 'number') text = String(value);
  else if (typeof value === 'boolean') return fail('Ô logic không phải văn bản');
  else {
    const day = convertDate(value);
    if (!day.ok) return fail(day.error);
    const [y, m, d] = day.value!.split('-');
    text = `${d}/${m}/${y}`;
  }
  if (options.maxLength !== undefined && text.length > options.maxLength) {
    return fail(`Dài tối đa ${options.maxLength} ký tự`);
  }
  return ok(text);
}

const NUMBER_TEXT = /^-?\d+(?:[.,]\d+)?$/;

export function convertNumber(
  raw: RawCell | undefined,
  options: { integer?: boolean; min?: number; max?: number } = {},
): CellResult<number | null> {
  const cell = unwrap(raw);
  if (!cell.ok) return cell;
  const { value } = cell;
  if (value === null) return ok(null);
  let num: number;
  if (typeof value === 'number') {
    num = value;
  } else if (typeof value === 'string') {
    if (!NUMBER_TEXT.test(value)) return fail('Không phải số hợp lệ (không dùng dấu phân cách hàng nghìn)');
    if (options.integer && /[.,]/.test(value)) return fail('Phải là số nguyên (không có dấu thập phân)');
    num = Number(value.replace(',', '.'));
  } else {
    return fail('Không phải số hợp lệ');
  }
  if (!Number.isFinite(num)) return fail('Không phải số hợp lệ');
  if (options.integer && !Number.isInteger(num)) return fail('Phải là số nguyên');
  if (options.min !== undefined && num < options.min) return fail(`Phải ≥ ${options.min}`);
  if (options.max !== undefined && num > options.max) return fail(`Phải ≤ ${options.max}`);
  return ok(num);
}

const DATE_TEXT = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
/** Số ngày từ 30/12/1899 (gốc hệ 1900 đã bù lỗi năm nhuận 1900) đến mốc Unix. */
const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;
const MAX_EXCEL_SERIAL = 2_958_465; // 31/12/9999

export function convertDate(raw: RawCell | undefined): CellResult<string | null> {
  const cell = unwrap(raw);
  if (!cell.ok) return cell;
  const { value } = cell;
  if (value === null) return ok(null);
  const invalid = 'Ngày không hợp lệ (dùng dd/MM/yyyy)';
  if (typeof value === 'object') {
    const date = new Date(value.iso);
    if (Number.isNaN(date.getTime())) return fail(invalid);
    // exceljs trả Date UTC: lấy thành phần UTC để không lệch múi giờ.
    const result = isoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    return result ? ok(result) : fail(invalid);
  }
  if (typeof value === 'string') {
    const match = DATE_TEXT.exec(value);
    const result = match ? isoDate(Number(match[3]), Number(match[2]), Number(match[1])) : null;
    return result ? ok(result) : fail(invalid);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 1 || value > MAX_EXCEL_SERIAL) return fail(invalid);
    const date = new Date(EXCEL_EPOCH_UTC + Math.floor(value) * DAY_MS);
    const result = isoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    return result ? ok(result) : fail(invalid);
  }
  return fail(invalid);
}

const CHECKBOX_TRUE = new Set(['co', 'x', '1', 'true']);
const CHECKBOX_FALSE = new Set(['khong', '0', 'false']);

/** Checkbox: trống = không; chấp nhận Có/Không, x, 1/0, TRUE/FALSE (kể cả ô logic). */
export function convertCheckbox(raw: RawCell | undefined): CellResult<boolean> {
  const cell = unwrap(raw);
  if (!cell.ok) return cell;
  const { value } = cell;
  if (value === null) return ok(false);
  if (typeof value === 'boolean') return ok(value);
  const key = normalize(typeof value === 'object' ? '' : String(value));
  if (CHECKBOX_TRUE.has(key)) return ok(true);
  if (CHECKBOX_FALSE.has(key)) return ok(false);
  return fail('Giá trị checkbox không hợp lệ (dùng Có/Không, x, 1/0, TRUE/FALSE)');
}

/** Mã danh mục: trim, giữ dấu, so khớp không phân biệt hoa/thường ở `resolveCatalogCode`. */
export function convertCode(raw: RawCell | undefined): CellResult<string | null> {
  return convertText(raw, { maxLength: 100 });
}

export interface CatalogEntry {
  id: number;
  code: string;
  name: string;
}

/** Tra MÃ trong danh sách mục đang hoạt động, chưa xóa của đúng danh mục (người gọi lọc sẵn). */
export function resolveCatalogCode<T extends CatalogEntry>(
  code: string,
  items: readonly T[],
  catalogName: string,
): CellResult<T> {
  const wanted = code.trim().toLowerCase();
  const found = items.find((item) => item.code.toLowerCase() === wanted);
  if (found) return ok(found);
  return fail(`Mã '${code}' không có trong danh mục '${catalogName}' (xem sheet Danh mục)`);
}

/** Mã CBVC: trống lỗi bắt buộc; > 20 ký tự lỗi; còn lại qua normalizeStaffCode. */
export function convertStaffCode(raw: RawCell | undefined): CellResult<string> {
  const cell = unwrap(raw);
  if (!cell.ok) return cell;
  const { value } = cell;
  if (value === null) return fail('Mã CBVC là bắt buộc');
  if (typeof value !== 'string' && typeof value !== 'number') return fail('Mã CBVC không hợp lệ');
  const code = normalizeStaffCode(String(value));
  if (code === '') return fail('Mã CBVC là bắt buộc');
  if (code.length > STAFF_CODE_MAX_LENGTH) return fail(`Mã CBVC dài tối đa ${STAFF_CODE_MAX_LENGTH} ký tự`);
  return ok(code);
}
