import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from 'pino';
import { AppError, notFound } from '../lib/errors';

interface ErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> };
}

const body = (code: string, message: string, details?: Record<string, unknown>): ErrorBody => ({
  error: details ? { code, message, details } : { code, message },
});

/** 404 cho mọi đường dẫn /api/* không khớp route nào. */
export const apiNotFound: RequestHandler = (req, _res, next) => {
  next(notFound('Không tìm thấy đường dẫn API', { path: req.path }));
};

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) return next(err);

    if (err instanceof AppError) {
      return void res.status(err.status).json(body(err.code, err.message, err.details));
    }
    // body-parser: JSON sai cú pháp / quá lớn
    const status = (err as { status?: number }).status;
    if ((err as { type?: string }).type === 'entity.parse.failed') {
      return void res.status(400).json(body('INVALID_JSON', 'Nội dung JSON không hợp lệ'));
    }
    if (status === 413) {
      return void res.status(413).json(body('PAYLOAD_TOO_LARGE', 'Nội dung gửi lên quá lớn'));
    }

    logger.error({ err, method: req.method, url: req.originalUrl }, 'Lỗi không xử lý được');
    return void res.status(500).json(body('INTERNAL_ERROR', 'Đã xảy ra lỗi hệ thống'));
  };
}
