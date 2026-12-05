import { z } from 'zod';

export const TEXT_MAX_SINGLE_LINE = 500;
export const TEXT_MAX_MULTILINE = 4000;

const textOptions = z.object({
  multiline: z.boolean({ error: 'multiline phải là true/false' }).optional(),
  maxLength: z.number({ error: 'maxLength phải là số' }).int('maxLength phải là số nguyên').min(1, 'maxLength phải ≥ 1').optional(),
});
const numberOptions = z.object({
  integer: z.boolean({ error: 'integer phải là true/false' }).optional(),
  min: z.number({ error: 'min phải là số' }).finite('min phải là số').optional(),
  max: z.number({ error: 'max phải là số' }).finite('max phải là số').optional(),
});

/** Tùy chọn của các kiểu cơ bản dùng chung cho trường chức năng và trường danh mục. */
export interface BasicOptions {
  multiline?: boolean;
  maxLength?: number;
  integer?: boolean;
  min?: number;
  max?: number;
}

export type OptionsResult<T> = { options: T } | { errors: Record<string, string> };

/** Gom lỗi zod thành { 'options.x': message }; `describe` cho phép đổi thông báo theo từng loại lỗi. */
export function collectOptionErrors(error: z.ZodError, describe: (issue: z.core.$ZodIssue) => string = (issue) => issue.message): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = `options${issue.path.length ? `.${issue.path.join('.')}` : ''}`;
    if (!(key in errors)) errors[key] = describe(issue);
  }
  return errors;
}

/** Kiểm tra `options` của text/number (mọi kiểu khác: đối tượng rỗng, khóa lạ bị bỏ qua như trước đây). */
export function parseBasicOptions(type: string, raw: Record<string, unknown>): OptionsResult<BasicOptions> {
  const schema = type === 'text' ? textOptions : type === 'number' ? numberOptions : z.object({});
  const result = schema.safeParse(raw);
  if (!result.success) return { errors: collectOptionErrors(result.error) };
  const options = result.data as BasicOptions;
  const errors: Record<string, string> = {};
  if (type === 'text') {
    const limit = options.multiline ? TEXT_MAX_MULTILINE : TEXT_MAX_SINGLE_LINE;
    if (options.maxLength !== undefined && options.maxLength > limit) errors['options.maxLength'] = `maxLength tối đa ${limit}`;
  }
  if (type === 'number' && options.min !== undefined && options.max !== undefined && options.min > options.max) {
    errors['options.min'] = 'min không được lớn hơn max';
  }
  return Object.keys(errors).length > 0 ? { errors } : { options };
}
