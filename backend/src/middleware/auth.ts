import type { RequestHandler } from 'express';
import { getDb } from '../db/connection';
import type { Role } from '../db/schema';
import { AppError, forbidden, unauthorized } from '../lib/errors';
import { asyncHandler } from '../lib/async-handler';

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: Role;
  mustChangePassword: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Nạp người dùng từ phiên (đọc lại DB mỗi request nên khóa tài khoản/đổi vai trò có hiệu lực ngay). */
export const loadUser: RequestHandler = asyncHandler(async (req, _res, next) => {
  const userId = req.session?.userId;
  if (userId !== undefined) {
    const row = await getDb()
      .selectFrom('users')
      .select(['id', 'username', 'full_name', 'role', 'must_change_password', 'is_active'])
      .where('id', '=', userId)
      .executeTakeFirst();
    if (row && row.is_active === 1) {
      req.user = {
        id: row.id,
        username: row.username,
        fullName: row.full_name,
        role: row.role,
        mustChangePassword: row.must_change_password === 1,
      };
    }
  }
  next();
});

/** Yêu cầu đã đăng nhập; chưa đổi mật khẩu bắt buộc thì chỉ được dùng các route đánh dấu allowPasswordChange. */
export function requireAuth(options: { allowPasswordChange?: boolean } = {}): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (req.user.mustChangePassword && !options.allowPasswordChange) {
      return next(
        new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Bạn cần đổi mật khẩu trước khi tiếp tục'),
      );
    }
    next();
  };
}

/** Người dùng đã xác thực (dùng sau requireAuth). */
export function currentUser(req: Express.Request): AuthUser {
  if (!req.user) throw forbidden();
  return req.user;
}
