import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';

export interface SubmitError {
  /** Thông điệp chung (hiện ở đầu hộp thoại). */
  message: string;
  /** Lỗi theo khóa trường của backend (`details`). */
  fields: Record<string, string>;
  status: number;
  code: string;
}

/** Chuẩn hóa lỗi khi gửi form: `details` của 400/409 gắn vào ô, phần còn lại là khối lỗi chung. */
export function toSubmitError(cause: unknown): SubmitError {
  if (isApiError(cause)) return { message: errorMessage(cause), fields: cause.details, status: cause.status, code: cause.code };
  return { message: errorMessage(cause), fields: {}, status: 0, code: '' };
}

/** Lỗi không gắn được vào ô nào trong `known` → hiện ở khối chung. */
export const hasUnmappedError = (error: SubmitError, known: string[]): boolean =>
  Object.keys(error.fields).length === 0 || Object.keys(error.fields).some((key) => !known.includes(key));
