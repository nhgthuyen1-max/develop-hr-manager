import type { RequestHandler } from 'express';
import type { Role } from '../db/schema';
import { forbidden, unauthorized } from '../lib/errors';

/** Chỉ cho các vai trò liệt kê; đặt sau requireAuth. Sai vai trò → 403. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}

export const requireAdmin = requireRole('ADMIN');
