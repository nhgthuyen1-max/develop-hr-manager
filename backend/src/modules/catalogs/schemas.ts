import { z } from 'zod';
import { FIELD_KEY_PATTERN } from '../functions/slug';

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

// ---- trường thông tin của danh mục ----

export const MAX_CATALOG_FIELDS = 20;
export const CATALOG_FIELD_TYPES = ['text', 'number', 'date', 'checkbox', 'lookup', 'lookup_attr'] as const;
const fieldTypeSchema = z.enum(CATALOG_FIELD_TYPES, { error: 'Kiểu trường không hợp lệ (chỉ nhận văn bản, số, ngày, có/không, liên kết danh mục, thông tin theo liên kết)' });
const fieldLabelSchema = z.string({ error: 'Nhãn là bắt buộc' }).trim().min(1, 'Nhãn là bắt buộc').max(100, 'Nhãn tối đa 100 ký tự');
const showInListSchema = z.boolean({ error: 'showInList phải là true/false' });

export const createCatalogFieldSchema = z.object({
  label: fieldLabelSchema,
  key: z.string().trim().regex(FIELD_KEY_PATTERN, 'Khóa gồm chữ thường không dấu, số, gạch dưới (tối đa 50 ký tự)').optional(),
  type: fieldTypeSchema,
  sortOrder: sortOrderSchema.optional(),
  showInList: showInListSchema.optional(),
  options: z.record(z.string(), z.unknown(), { error: 'options phải là đối tượng' }).optional(),
});

/** `key` không có ở đây nên bị từ chối (strict): khóa bất biến sau khi tạo. */
export const updateCatalogFieldSchema = z
  .strictObject(
    {
      label: fieldLabelSchema.optional(),
      type: fieldTypeSchema.optional(),
      sortOrder: sortOrderSchema.optional(),
      showInList: showInListSchema.optional(),
      options: z.record(z.string(), z.unknown(), { error: 'options phải là đối tượng' }).optional(),
    },
    { error: 'Không được đổi khóa (key) của trường' },
  )
  .refine((v) => Object.keys(v).length > 0, 'Cần ít nhất một trường để cập nhật');

export const catalogFieldOrderSchema = z.object({
  fieldIds: z
    .array(z.number({ error: 'Mã trường không hợp lệ' }).int('Mã trường không hợp lệ').positive('Mã trường không hợp lệ'), { error: 'fieldIds phải là danh sách id' })
    .min(1, 'fieldIds không được rỗng'),
});

const fieldKeyRef = z.string({ error: 'Phải là khóa trường' }).trim().min(1, 'Phải là khóa trường');
/** Cấu trúc `options` của kiểu liên kết (kiểm tra ngữ nghĩa theo DB nằm ở fields-service). */
export const lookupFieldOptionsSchema = z.strictObject(
  {
    lookupType: z.string({ error: 'Hãy chọn danh mục đích' }).trim().min(1, 'Hãy chọn danh mục đích'),
    displayFieldKey: fieldKeyRef.optional(),
    filter: z.strictObject({ sourceFieldKey: fieldKeyRef, targetFieldKey: fieldKeyRef }, { error: 'filter gồm sourceFieldKey và targetFieldKey' }).optional(),
  },
  { error: 'options của trường liên kết chỉ nhận lookupType, displayFieldKey, filter' },
);
export const lookupAttrOptionsSchema = z.strictObject(
  { sourceFieldKey: fieldKeyRef, targetFieldKey: fieldKeyRef },
  { error: 'options của trường thông tin theo liên kết gồm sourceFieldKey và targetFieldKey' },
);

export const lookupFieldIdParamSchema = catalogIdParamSchema;
