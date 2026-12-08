import { badRequest } from '../../lib/errors';
import type { FieldType } from '../../db/schema';
import { TEXT_MAX_MULTILINE, TEXT_MAX_SINGLE_LINE } from '../functions/schemas';
import type { FieldOptions } from '../functions/schemas';

export type RecordData = Record<string, unknown>;

/** Định nghĩa một trường như validator cần (gồm cả trường đã xóa để nhận ra khóa cũ). */
export interface FieldDef {
  id: number;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  filterable: boolean;
  options: FieldOptions;
  deleted: boolean;
}

export interface CatalogItemInfo {
  catalogId: number;
  name: string;
  /** Mục còn dùng được: đang bật và chưa xóa. */
  usable: boolean;
}

export interface LookupItemInfo {
  type: string;
  name: string;
  /** Mục còn dùng được: đang bật và chưa xóa. */
  usable: boolean;
}

export interface AttachedFileInfo {
  kind: string;
  recordId: number | null;
  originalName: string;
}

/** Dữ liệu tham chiếu đã nạp sẵn để validator chạy đồng bộ, không chạm DB (dễ test). */
export interface ValidatorContext {
  fields: FieldDef[];
  items: Map<number, CatalogItemInfo>;
  /** Mục danh mục chung (`lookup_items`) theo id, cho trường kiểu `lookup`. */
  lookups: Map<number, LookupItemInfo>;
  files: Map<number, AttachedFileInfo>;
  /** Id bản ghi đang sửa; null khi tạo mới. Tệp đã gắn bản ghi này vẫn hợp lệ. */
  recordId: number | null;
}

export type FieldErrors = Record<string, string>;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const isBlank = (value: unknown): boolean => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

type Outcome = { value: unknown } | { error: string };

function checkText(field: FieldDef, raw: unknown): Outcome {
  if (typeof raw !== 'string') return { error: `${field.label} phải là văn bản` };
  const value = raw.trim();
  const hardLimit = field.options.multiline ? TEXT_MAX_MULTILINE : TEXT_MAX_SINGLE_LINE;
  const limit = Math.min(field.options.maxLength ?? hardLimit, hardLimit);
  if (value.length > limit) return { error: `${field.label} tối đa ${limit} ký tự` };
  return { value };
}

function checkNumber(field: FieldDef, raw: unknown): Outcome {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return { error: `${field.label} phải là số` };
  const { integer, min, max } = field.options;
  if (integer && !Number.isInteger(raw)) return { error: `${field.label} phải là số nguyên` };
  if (min !== undefined && raw < min) return { error: `${field.label} phải ≥ ${min}` };
  if (max !== undefined && raw > max) return { error: `${field.label} phải ≤ ${max}` };
  return { value: raw };
}

function checkDate(field: FieldDef, raw: unknown): Outcome {
  if (typeof raw !== 'string' || !isValidDate(raw)) return { error: `${field.label} phải là ngày hợp lệ dạng YYYY-MM-DD` };
  return { value: raw };
}

function checkCheckbox(field: FieldDef, raw: unknown): Outcome {
  if (typeof raw !== 'boolean') return { error: `${field.label} phải là true/false` };
  return { value: raw };
}

function checkCatalog(field: FieldDef, raw: unknown, ctx: ValidatorContext, unchanged: boolean): Outcome {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return { error: `${field.label} phải là mã mục danh mục` };
  const item = ctx.items.get(raw);
  if (!item || item.catalogId !== field.options.catalogId) return { error: `${field.label}: mục không thuộc danh mục của trường` };
  if (!item.usable && !unchanged) return { error: `${field.label}: mục danh mục đã bị ẩn hoặc xóa` };
  return { value: raw };
}

function checkFile(field: FieldDef, raw: unknown, ctx: ValidatorContext, unchanged: boolean): Outcome {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return { error: `${field.label} phải là mã tệp đã tải lên` };
  if (unchanged) return { value: raw };
  const file = ctx.files.get(raw);
  if (!file || file.kind !== 'ATTACHMENT') return { error: `${field.label}: tệp không tồn tại` };
  if (file.recordId !== null && file.recordId !== ctx.recordId) return { error: `${field.label}: tệp đã được gắn vào bản ghi khác` };
  return { value: raw };
}

function checkLookup(field: FieldDef, raw: unknown, ctx: ValidatorContext, unchanged: boolean): Outcome {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return { error: `${field.label} phải là mã mục danh mục` };
  const item = ctx.lookups.get(raw);
  if (!item || item.type !== field.options.lookupType) return { error: `${field.label}: mục không thuộc loại danh mục của trường` };
  if (!item.usable && !unchanged) return { error: `${field.label}: mục danh mục đã bị ẩn hoặc xóa` };
  return { value: raw };
}

function checkValue(field: FieldDef, raw: unknown, ctx: ValidatorContext, existing: RecordData): Outcome {
  const unchanged = hasOwn(existing, field.key) && sameValue(existing[field.key], raw);
  switch (field.type) {
    case 'text': return checkText(field, raw);
    case 'number': return checkNumber(field, raw);
    case 'date': return checkDate(field, raw);
    case 'checkbox': return checkCheckbox(field, raw);
    case 'catalog': return checkCatalog(field, raw, ctx, unchanged);
    case 'file': return checkFile(field, raw, ctx, unchanged);
    case 'lookup': return checkLookup(field, raw, ctx, unchanged);
    case 'lookup_attr': return { error: `${field.label}: trường chỉ đọc` };
  }
}

/**
 * Kiểm tra `input` theo định nghĩa trường hiện hành (US-08). Trả `data` = giá trị các trường chưa xóa
 * (theo thứ tự `ctx.fields`) cộng giá trị cũ của trường đã xóa/không còn định nghĩa trong `existing`
 * (giữ nguyên để khôi phục được). Khóa của trường đã xóa trong `input` bị bỏ qua; khóa lạ → lỗi.
 */
export function validateRecordData(
  ctx: ValidatorContext,
  input: unknown,
  existing: RecordData = {},
): { data: RecordData; errors: FieldErrors } {
  // Đối tượng không prototype để khóa lạ như `__proto__` vẫn được ghi nhận là lỗi.
  const errors: FieldErrors = Object.create(null);
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { data: {}, errors: { data: 'Dữ liệu bản ghi phải là một đối tượng' } };
  }
  const source = input as RecordData;
  const live = new Map<string, FieldDef>();
  for (const f of ctx.fields) if (!f.deleted) live.set(f.key, f);
  const deletedKeys = new Set(ctx.fields.filter((f) => f.deleted && !live.has(f.key)).map((f) => f.key));

  for (const key of Object.keys(source)) {
    if (!live.has(key) && !deletedKeys.has(key)) errors[key] = 'Trường không có trong định nghĩa chức năng';
  }

  const data: RecordData = Object.create(null);
  for (const field of live.values()) {
    const raw = hasOwn(source, field.key) ? source[field.key] : undefined;
    if (isBlank(raw)) {
      if (field.required) errors[field.key] = `${field.label} là bắt buộc`;
      continue;
    }
    const outcome = checkValue(field, raw, ctx, existing);
    if ('error' in outcome) errors[field.key] = outcome.error;
    else data[field.key] = outcome.value;
  }
  for (const key of Object.keys(existing)) if (!live.has(key)) data[key] = existing[key];
  return { data, errors };
}

/** Như `validateRecordData` nhưng ném 400 (details theo `key`) khi có lỗi. */
export function assertValidRecordData(ctx: ValidatorContext, input: unknown, existing: RecordData = {}): RecordData {
  const { data, errors } = validateRecordData(ctx, input, existing);
  if (Object.keys(errors).length > 0) throw badRequest('Dữ liệu không hợp lệ', errors);
  return data;
}
