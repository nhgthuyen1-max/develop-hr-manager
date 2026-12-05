import { z } from 'zod';

export const MAX_CATALOGS = 200;
export const CATALOG_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,49}$/;

const catalogNameSchema = z
  .string({ error: 'Tên là bắt buộc' })
  .trim()
  .min(1, 'Tên là bắt buộc')
  .max(100, 'Tên tối đa 100 ký tự');
const descriptionSchema = z.string({ error: 'Mô tả phải là văn bản' }).trim().max(500, 'Mô tả tối đa 500 ký tự').nullable();
const sortOrderSchema = z
  .number({ error: 'Thứ tự phải là số nguyên' })
  .int('Thứ tự phải là số nguyên')
  .min(0, 'Thứ tự phải ≥ 0')
  .max(1_000_000, 'Thứ tự quá lớn');
const isActiveSchema = z.boolean({ error: 'isActive phải là true/false' });

/** Mã do người dùng nhập: tự in hoa rồi kiểm tra mẫu; để trống thì mã sinh từ tên. */
const codeInputSchema = z
  .string({ error: 'Mã phải là văn bản' })
  .trim()
  .transform((value) => value.toUpperCase())
  .refine((value) => CATALOG_CODE_PATTERN.test(value), 'Mã gồm chữ in hoa, số, gạch dưới; bắt đầu bằng chữ, dài 2–50 ký tự');

export const createCatalogSchema = z.object({
  name: catalogNameSchema,
  code: codeInputSchema.optional(),
  description: descriptionSchema.optional(),
  sortOrder: sortOrderSchema.optional(),
});

/** `code` được nhận để trả lỗi rõ ràng "không đổi được" thay vì báo khóa lạ. */
export const updateCatalogSchema = z
  .strictObject({
    name: catalogNameSchema.optional(),
    description: descriptionSchema.optional(),
    sortOrder: sortOrderSchema.optional(),
    isActive: isActiveSchema.optional(),
    version: z.number({ error: 'version phải là số nguyên' }).int('version phải là số nguyên').positive('version phải là số nguyên').optional(),
    code: z.unknown().optional(),
  }, { error: 'Chỉ được sửa tên, mô tả, thứ tự, trạng thái' })
  .superRefine((value, ctx) => {
    if (value.code !== undefined) ctx.addIssue({ code: 'custom', path: ['code'], message: 'Không đổi được mã danh mục' });
  })
  .refine((v) => Object.keys(v).some((k) => k !== 'version'), 'Cần ít nhất một trường để cập nhật');

export const catalogListQuerySchema = z.object({
  includeInactive: z.enum(['true', 'false']).optional(),
  includeDeleted: z.enum(['true', 'false']).optional(),
});

export const catalogIdParamSchema = z.object({
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});
