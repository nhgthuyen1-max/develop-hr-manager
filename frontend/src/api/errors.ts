import { isApiError, NETWORK_ERROR_MESSAGE } from './client';

/** Thông điệp tiếng Việt cho người dùng từ một lỗi bất kỳ. */
export function errorMessage(error: unknown): string {
  if (isApiError(error)) return error.isNetworkError ? NETWORK_ERROR_MESSAGE : error.message;
  return 'Hệ thống gặp lỗi. Thử lại sau; nếu vẫn lỗi hãy báo bộ phận IT.';
}

/** Mã lỗi để ghi nhỏ cho IT (không hiện với lỗi mạng). */
export function errorCode(error: unknown): string | null {
  return isApiError(error) && !error.isNetworkError ? error.code : null;
}
