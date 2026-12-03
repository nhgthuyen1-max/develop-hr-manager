import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { badRequest } from '../lib/errors';

type Source = 'body' | 'query' | 'params';

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const details: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.') || '_';
    if (!(key in details)) details[key] = issue.message;
  }
  return details;
}

/** Validate req[source] bằng Zod; lỗi → 400 với details theo trường; thành công → thay bằng dữ liệu đã parse. */
export function validate(source: Source, schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(badRequest('Dữ liệu không hợp lệ', fieldErrors(result.error.issues)));
    }
    if (source === 'query') {
      // req.query có thể là getter ở Express 5; gán qua defineProperty cho an toàn.
      Object.defineProperty(req, 'query', { value: result.data, writable: true, configurable: true });
    } else {
      req[source] = result.data;
    }
    next();
  };
}

export const validateBody = (schema: ZodType): RequestHandler => validate('body', schema);
export const validateQuery = (schema: ZodType): RequestHandler => validate('query', schema);
export const validateParams = (schema: ZodType): RequestHandler => validate('params', schema);
