import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors';
import { GATE_RETRY_AFTER_S, getGate } from '../lib/write-gate';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Chặn theo trạng thái cổng ghi (PLAN 5.3), đặt TRƯỚC middleware session:
 * - IMPORTING: mọi ghi → 503 IMPORT_IN_PROGRESS (trừ `POST /auth/logout`); đọc vẫn qua.
 * - RESTORING: mọi `/api/*` trừ `/health` → 503 MAINTENANCE.
 * - RESTORE_FAILED: mọi `/api/*` trừ `/health`, `/system/status` → 503 MAINTENANCE_RESTORE_FAILED.
 */
export const writeGate: RequestHandler = (req, res, next) => {
  const { state } = getGate();
  if (state === 'OPEN' || req.path === '/health') return next();

  if (state === 'RESTORING') {
    res.set('Retry-After', String(GATE_RETRY_AFTER_S));
    return next(new AppError(503, 'MAINTENANCE', 'Hệ thống đang khôi phục dữ liệu, vui lòng thử lại sau ít phút'));
  }
  if (state === 'RESTORE_FAILED') {
    if (req.path === '/system/status') return next();
    return next(
      new AppError(
        503,
        'MAINTENANCE_RESTORE_FAILED',
        'Hệ thống đang bảo trì do lỗi khôi phục dữ liệu, vui lòng liên hệ quản trị viên',
      ),
    );
  }
  // IMPORTING
  const isLogout = req.method === 'POST' && req.path === '/auth/logout';
  if (!WRITE_METHODS.has(req.method) || isLogout) return next();
  res.set('Retry-After', String(GATE_RETRY_AFTER_S));
  next(
    new AppError(
      503,
      'IMPORT_IN_PROGRESS',
      'Hệ thống đang nhập dữ liệu, các thao tác lưu tạm dừng — vui lòng thử lại sau ít phút',
    ),
  );
};
