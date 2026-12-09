import { z } from 'zod';
import type { FieldOptions, FieldType } from '../../api/functions';
import { parseNumber } from '../../components/ui/NumberInput';
import { isValidDateIso } from '../../utils/date';

/**
 * Trường tối thiểu mà bộ nhập dùng: khớp cả trường chức năng (`FunctionField`) lẫn trường danh mục (`CatalogField`,
 * không có `required`) nên một bộ nhập phục vụ cả hai nơi (UI-SPEC 20.6.3).
 */
export interface InputField {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options: FieldOptions;
}

/** Giá trị một trường trong form: chuỗi (text/number/date), số (id mục danh mục/tệp), boolean (checkbox). */
export type FieldValue = string | number | boolean | null;
export type RecordFormValues = Record<string, FieldValue>;

/** Giới hạn cứng của backend: một dòng 500, nhiều dòng 4.000 ký tự. */
export const TEXT_MAX_SINGLE_LINE = 500;
export const TEXT_MAX_MULTILINE = 4000;

export const textLimit = (field: InputField): number => {
  const hard = field.options.multiline ? TEXT_MAX_MULTILINE : TEXT_MAX_SINGLE_LINE;
  return Math.min(field.options.maxLength ?? hard, hard);
};

const isBlank = (value: unknown): boolean => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

/** Thông điệp bám đúng backend (`dynamic-validator.ts`) để client và server báo giống nhau. */
function fieldSchema(field: InputField): z.ZodType {
  const { label } = field;
  const required = `${label} là bắt buộc`;
  return z.any().superRefine((raw, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (field.type === 'checkbox') {
      if (typeof raw !== 'boolean') fail(required);
      return;
    }
    if (isBlank(raw)) {
      if (field.required) fail(required);
      return;
    }
    switch (field.type) {
      case 'text': {
        const limit = textLimit(field);
        if (typeof raw !== 'string') fail(`${label} phải là văn bản`);
        else if (raw.trim().length > limit) fail(`${label} tối đa ${limit} ký tự`);
        break;
      }
      case 'number': {
        const value = typeof raw === 'number' ? raw : parseNumber(String(raw));
        const { integer, min, max } = field.options;
        if (value === null) fail(`${label} phải là số`);
        else if (integer && !Number.isInteger(value)) fail(`${label} phải là số nguyên`);
        else if (min !== undefined && value < min) fail(`${label} phải ≥ ${min}`);
        else if (max !== undefined && value > max) fail(`${label} phải ≤ ${max}`);
        break;
      }
      case 'date':
        if (typeof raw !== 'string' || !isValidDateIso(raw)) fail(`${label} phải là ngày hợp lệ dạng dd/MM/yyyy`);
        break;
      case 'catalog':
      case 'lookup':
        if (typeof raw !== 'number' || !Number.isInteger(raw)) fail(`${label} phải là mã mục danh mục`);
        break;
      case 'file':
        if (typeof raw !== 'number' || !Number.isInteger(raw)) fail(`${label} phải là mã tệp đã tải lên`);
        break;
    }
  });
}

/** Zod phía client cho một chức năng, sinh từ định nghĩa trường (khớp quy tắc kiểm tra của backend). */
export function buildZod(fields: InputField[]) {
  // `lookup_attr` chỉ đọc, không có giá trị trong form nên không có trong schema.
  return z.object(Object.fromEntries(fields.filter((field) => field.type !== 'lookup_attr').map((field) => [field.key, fieldSchema(field)])));
}

/** Giá trị form ban đầu: bản ghi có sẵn (sửa) hoặc mặc định trống (thêm). */
export function toFormValues(fields: InputField[], data: Record<string, unknown> = {}): RecordFormValues {
  const values: RecordFormValues = {};
  for (const field of fields) {
    if (field.type === 'lookup_attr') continue;
    const stored = data[field.key];
    switch (field.type) {
      case 'checkbox':
        values[field.key] = stored === true;
        break;
      case 'catalog':
      case 'lookup':
      case 'file':
        values[field.key] = typeof stored === 'number' ? stored : null;
        break;
      case 'number':
        values[field.key] = typeof stored === 'number' ? String(stored) : '';
        break;
      default:
        values[field.key] = typeof stored === 'string' ? stored : '';
    }
  }
  return values;
}

/** Form → `data` gửi backend: bỏ trường trống, số parse từ chuỗi, checkbox luôn gửi boolean. */
export function toRecordData(fields: InputField[], values: RecordFormValues): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.type === 'lookup_attr') continue;
    const value = values[field.key];
    if (field.type === 'checkbox') data[field.key] = value === true;
    else if (isBlank(value)) continue;
    else if (field.type === 'number') data[field.key] = parseNumber(String(value));
    else if (field.type === 'text') data[field.key] = String(value).trim();
    else data[field.key] = value;
  }
  return data;
}
