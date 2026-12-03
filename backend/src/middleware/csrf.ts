import type { RequestHandler } from 'express';
import { forbidden } from '../lib/errors';

export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'hr-manager';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Chống CSRF: mọi request ghi (POST/PUT/PATCH/DELETE) phải kèm `X-Requested-With: hr-manager`.
 * Trình duyệt không tự thêm header tùy biến này trong form/tải chéo trang (kết hợp SameSite=Strict).
 */
export const requireCsrfHeader: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method) || req.get(CSRF_HEADER) === CSRF_VALUE) return next();
  next(forbidden('Thiếu header chống CSRF (X-Requested-With)'));
};
