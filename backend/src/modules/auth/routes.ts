import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { audit } from '../../lib/audit';
import { AppError, badRequest } from '../../lib/errors';
import { asyncHandler } from '../../lib/async-handler';
import { currentUser, requireAuth } from '../../middleware/auth';
import { destroyUserSessions, SESSION_COOKIE } from '../../middleware/session';
import { validateBody } from '../../middleware/validate';
import { toPublicUser } from '../users/service';
import { DUMMY_HASH, hashPassword, passwordSchema, verifyPassword } from './password';
import { IpLoginThrottle, LoginThrottle } from './throttle';

const MAX_USERNAME_LENGTH = 64;

const loginSchema = z.object({
  username: z.string({ error: 'Tên đăng nhập là bắt buộc' }).trim()
    .min(1, 'Tên đăng nhập là bắt buộc')
    .max(MAX_USERNAME_LENGTH, `Tên đăng nhập tối đa ${MAX_USERNAME_LENGTH} ký tự`),
  password: z.string({ error: 'Mật khẩu là bắt buộc' }).min(1, 'Mật khẩu là bắt buộc'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string({ error: 'Mật khẩu hiện tại là bắt buộc' }).min(1, 'Mật khẩu hiện tại là bắt buộc'),
  newPassword: passwordSchema,
});

const invalidCredentials = () =>
  new AppError(401, 'INVALID_CREDENTIALS', 'Tên đăng nhập hoặc mật khẩu không đúng');

const callback = (fn: (cb: (err?: unknown) => void) => void): Promise<void> =>
  new Promise((resolve, reject) => fn((err) => (err ? reject(err) : resolve())));

export function createAuthRouter(): Router {
  const router = Router();
  const throttle = new LoginThrottle();
  const ipThrottle = new IpLoginThrottle();

  router.post(
    '/login',
    validateBody(loginSchema),
    asyncHandler(async (req, res) => {
      const { username, password } = req.body as z.infer<typeof loginSchema>;

      const ip = req.ip ?? 'unknown';
      const lockedSeconds = throttle.lockedSeconds(username);
      if (lockedSeconds > 0) {
        res.setHeader('Retry-After', String(lockedSeconds));
        throw new AppError(
          429,
          'TOO_MANY_ATTEMPTS',
          'Đăng nhập sai quá nhiều lần, tài khoản bị khóa tạm thời 15 phút',
        );
      }
      const ipBlockedSeconds = ipThrottle.blockedSeconds(ip);
      if (ipBlockedSeconds > 0) {
        res.setHeader('Retry-After', String(ipBlockedSeconds));
        throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Đăng nhập sai quá nhiều lần từ thiết bị này, vui lòng thử lại sau ít phút');
      }

      const user = await getDb()
        .selectFrom('users')
        .selectAll()
        .where('username', '=', username)
        .executeTakeFirst();
      const passwordOk = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
      if (!user || !passwordOk) {
        throttle.recordFailure(username);
        ipThrottle.recordFailure(ip);
        await audit(getDb(), {
          userId: user?.id ?? null,
          action: 'LOGIN_FAILED',
          entity: 'user',
          entityId: user?.id ?? null,
          after: { username, ip: req.ip ?? null },
        });
        throw invalidCredentials();
      }
      if (user.is_active !== 1) {
        throw new AppError(403, 'ACCOUNT_DISABLED', 'Tài khoản đã bị khóa, vui lòng liên hệ quản trị');
      }

      throttle.reset(username);
      await callback((cb) => req.session.regenerate(cb)); // chống session fixation
      req.session.userId = user.id;
      await callback((cb) => req.session.save(cb));
      res.json({ user: toPublicUser(user) });
    }),
  );

  router.post('/logout', (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie(SESSION_COOKIE);
      res.status(204).end();
    });
  });

  router.get(
    '/me',
    requireAuth({ allowPasswordChange: true }),
    asyncHandler(async (req, res) => {
      const row = await getDb()
        .selectFrom('users')
        .selectAll()
        .where('id', '=', currentUser(req).id)
        .executeTakeFirstOrThrow();
      res.json({ user: toPublicUser(row) });
    }),
  );

  router.post(
    '/change-password',
    requireAuth({ allowPasswordChange: true }),
    validateBody(changePasswordSchema),
    asyncHandler(async (req, res) => {
      const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;
      const userId = currentUser(req).id;
      const row = await getDb().selectFrom('users').selectAll().where('id', '=', userId).executeTakeFirstOrThrow();
      if (!(await verifyPassword(currentPassword, row.password_hash))) {
        throw badRequest('Mật khẩu hiện tại không đúng', { currentPassword: 'Mật khẩu hiện tại không đúng' });
      }
      if (currentPassword === newPassword) {
        throw badRequest('Mật khẩu mới phải khác mật khẩu cũ', { newPassword: 'Mật khẩu mới phải khác mật khẩu cũ' });
      }
      const passwordHash = await hashPassword(newPassword);
      const updated = await getDb()
        .transaction()
        .execute(async (tx) => {
          const changed = await tx
            .updateTable('users')
            .set({
              password_hash: passwordHash,
              must_change_password: 0,
              updated_at: new Date().toISOString(),
            })
            .where('id', '=', userId)
            .returningAll()
            .executeTakeFirstOrThrow();
          await audit(tx, {
            userId,
            action: 'UPDATE',
            entity: 'user',
            entityId: userId,
            before: { passwordChanged: false, mustChangePassword: row.must_change_password === 1 },
            after: { passwordChanged: true, mustChangePassword: false },
          });
          return changed;
        });
      destroyUserSessions(userId, req.sessionID); // đăng xuất các thiết bị khác
      res.json({ user: toPublicUser(updated) });
    }),
  );

  return router;
}
