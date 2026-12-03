import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Express 4 không tự bắt lỗi của handler async; bọc để lỗi đi tới errorHandler. */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}
