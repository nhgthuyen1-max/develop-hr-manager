import { z } from 'zod';
import { passwordSchema } from '../auth/password';

const roleSchema = z.enum(['ADMIN', 'USER'], { error: 'Vai trò phải là ADMIN hoặc USER' });

export const createUserSchema = z.object({
  username: z
    .string({ error: 'Tên đăng nhập là bắt buộc' })
    .trim()
    .regex(/^[A-Za-z0-9._-]{3,50}$/, 'Tên đăng nhập 3–50 ký tự: chữ, số, dấu chấm, gạch dưới, gạch ngang'),
  fullName: z.string({ error: 'Họ tên là bắt buộc' }).trim().min(1, 'Họ tên là bắt buộc').max(100),
  password: passwordSchema,
  role: roleSchema,
});

export const updateUserSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Họ tên là bắt buộc').max(100).optional(),
    role: roleSchema.optional(),
    isActive: z.boolean({ error: 'isActive phải là true/false' }).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Cần ít nhất một trường để cập nhật');

export const resetPasswordSchema = z.object({ newPassword: passwordSchema });

export const listUsersQuerySchema = z.object({
  q: z.string().trim().optional(),
  page: z.unknown().optional(),
  pageSize: z.unknown().optional(),
});

export const idParamSchema = z.object({
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});
