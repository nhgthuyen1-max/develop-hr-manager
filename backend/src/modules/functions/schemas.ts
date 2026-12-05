import { z } from 'zod';
import { LOOKUP_TYPES } from '../lookups/types';
import { collectOptionErrors, parseBasicOptions, TEXT_MAX_MULTILINE, TEXT_MAX_SINGLE_LINE } from '../catalogs/field-options';
import { FUNCTION_CODE_PATTERN, FIELD_KEY_PATTERN } from './slug';

export { TEXT_MAX_MULTILINE, TEXT_MAX_SINGLE_LINE };

export const FIELD_TYPES = ['text', 'number', 'date', 'catalog', 'checkbox', 'file', 'lookup'] as const;
/** Kiểu trường được phép "cho phép lọc" (US-11): không có `file`. */
export const FILTERABLE_TYPES: ReadonlySet<string> = new Set(['text', 'number', 'date', 'catalog', 'checkbox', 'lookup']);
export const MAX_FIELDS_PER_FUNCTION = 40;
export const MAX_FILTERABLE_FIELDS = 8;

const id = (label: string) =>
  z.number({ error: `${label} không hợp lệ` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);
export const idParamSchema = z.object({
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});

const name = (label: string, max: number) =>
  z.string({ error: `${label} là bắt buộc` }).trim().min(1, `${label} là bắt buộc`).max(max, `${label} tối đa ${max} ký tự`);
const sortOrder = z.number({ error: 'Thứ tự phải là số nguyên' }).int('Thứ tự phải là số nguyên').min(0, 'Thứ tự phải ≥ 0').max(1_000_000, 'Thứ tự quá lớn');
const flag = (label: string) => z.boolean({ error: `${label} phải là true/false` });
const description = z.string().trim().max(500, 'Mô tả tối đa 500 ký tự').transform((v) => (v === '' ? null : v)).nullable();

export const createFunctionSchema = z.object({
  name: name('Tên chức năng', 100),
  code: z.string().trim().regex(FUNCTION_CODE_PATTERN, 'Mã gồm chữ thường không dấu, số, gạch dưới/gạch ngang (tối đa 50 ký tự)').optional(),
  description: description.optional(),
  sortOrder: sortOrder.optional(),
  isActive: flag('isActive').optional(),
});

/** Mã chức năng không đổi sau khi tạo (dùng trong tên tệp biểu mẫu nhập). */
export const updateFunctionSchema = z
  .strictObject(
    { name: name('Tên chức năng', 100).optional(), description: description.optional(), sortOrder: sortOrder.optional(), isActive: flag('isActive').optional() },
    { error: 'Chỉ được sửa tên, mô tả, thứ tự, trạng thái (không đổi mã)' },
  )
  .refine((v) => Object.keys(v).length > 0, 'Cần ít nhất một trường để cập nhật');

// ---- trường ----

const optionsInput = z.record(z.string(), z.unknown(), { error: 'options phải là đối tượng' });

export const createFieldSchema = z.object({
  label: name('Nhãn', 100),
  key: z.string().trim().regex(FIELD_KEY_PATTERN, 'Khóa gồm chữ thường không dấu, số, gạch dưới (tối đa 50 ký tự)').optional(),
  type: z.enum(FIELD_TYPES, { error: 'Kiểu trường không hợp lệ' }),
  required: flag('required').optional(),
  sortOrder: sortOrder.optional(),
  filterable: flag('filterable').optional(),
  showInList: flag('showInList').optional(),
  options: optionsInput.optional(),
});

/** `key` không có ở đây nên bị từ chối (strict): khóa bất biến sau khi tạo. */
export const updateFieldSchema = z
  .strictObject(
    {
      label: name('Nhãn', 100).optional(),
      type: z.enum(FIELD_TYPES, { error: 'Kiểu trường không hợp lệ' }).optional(),
      required: flag('required').optional(),
      sortOrder: sortOrder.optional(),
      filterable: flag('filterable').optional(),
      showInList: flag('showInList').optional(),
      options: optionsInput.optional(),
    },
    { error: 'Không được đổi khóa (key) của trường' },
  )
  .refine((v) => Object.keys(v).length > 0, 'Cần ít nhất một trường để cập nhật');

export const fieldOrderSchema = z.object({
  fieldIds: z.array(id('Mã trường'), { error: 'fieldIds phải là danh sách id' }).min(1, 'fieldIds không được rỗng'),
});

// ---- tùy chọn theo kiểu ----

const catalogOptions = z.object({ catalogId: id('Danh mục') });
const LOOKUP_TYPE_MESSAGE = 'Trường danh mục hệ thống phải chọn một loại danh mục hợp lệ';
const lookupOptions = z.strictObject(
  { lookupType: z.enum(LOOKUP_TYPES.map((t) => t.type) as [string, ...string[]], { error: LOOKUP_TYPE_MESSAGE }) },
  { error: 'Trường danh mục hệ thống chỉ nhận lookupType' },
);

export type FieldOptions = { multiline?: boolean; maxLength?: number; integer?: boolean; min?: number; max?: number; catalogId?: number; lookupType?: string };

function optionIssueMessage(type: string, issue: z.core.$ZodIssue): string {
  if (type === 'catalog' && issue.path[0] === 'catalogId') return 'Trường danh mục phải chọn danh mục của chức năng';
  if (type === 'lookup' && issue.path.length === 0) return `options không được có ${(issue as { keys?: string[] }).keys?.join(', ') ?? 'khóa lạ'}; chỉ nhận lookupType`;
  return issue.message;
}

/** Kiểm tra + chuẩn hóa `options` theo kiểu; trả lỗi dạng { 'options.x': message } nếu sai. */
export function parseFieldOptions(type: string, raw: Record<string, unknown>): { options: FieldOptions } | { errors: Record<string, string> } {
  if (type !== 'catalog' && type !== 'lookup') return parseBasicOptions(type, raw);
  const result = (type === 'catalog' ? catalogOptions : lookupOptions).safeParse(raw);
  if (!result.success) return { errors: collectOptionErrors(result.error, (issue) => optionIssueMessage(type, issue)) };
  return { options: result.data as FieldOptions };
}

// ---- danh mục riêng ----

export const catalogNameSchema = z.object({ name: name('Tên danh mục', 100) });
