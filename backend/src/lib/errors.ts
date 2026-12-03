export type ErrorDetails = Record<string, unknown>;

/** Lỗi nghiệp vụ có mã HTTP + mã máy đọc được; errorHandler chuyển thành JSON chuẩn. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: ErrorDetails,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (message = 'Không tìm thấy tài nguyên', details?: ErrorDetails) =>
  new AppError(404, 'NOT_FOUND', message, details);

export const badRequest = (message: string, details?: ErrorDetails) =>
  new AppError(400, 'VALIDATION_ERROR', message, details);

export const conflict = (message: string, details?: ErrorDetails, code = 'CONFLICT') =>
  new AppError(409, code, message, details);

export const unauthorized = (message = 'Chưa đăng nhập hoặc phiên đã hết hạn') =>
  new AppError(401, 'UNAUTHENTICATED', message);

export const forbidden = (message = 'Bạn không có quyền thực hiện thao tác này') =>
  new AppError(403, 'FORBIDDEN', message);
