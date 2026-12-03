import bcrypt from 'bcryptjs';
import { z } from 'zod';

export const BCRYPT_COST = 10;

// Hash giả để so sánh khi tên đăng nhập không tồn tại (đồng đều thời gian phản hồi).
export const DUMMY_HASH = bcrypt.hashSync('khong-ton-tai', BCRYPT_COST);

export const hashPassword = (plain: string, cost = BCRYPT_COST): Promise<string> =>
  bcrypt.hash(plain, cost);

export const verifyPassword = (plain: string, hash: string): Promise<boolean> =>
  bcrypt.compare(plain, hash);

/** ≥ 8 ký tự, có chữ và số (US-02). */
export const passwordSchema = z
  .string({ error: 'Mật khẩu là bắt buộc' })
  .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
  .max(128, 'Mật khẩu tối đa 128 ký tự')
  .refine((p) => /\p{L}/u.test(p) && /\d/.test(p), 'Mật khẩu phải gồm cả chữ và số');
