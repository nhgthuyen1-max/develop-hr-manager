import { isApiError, isGateError } from '../../api/client';
import { errorMessage } from '../../api/errors';

export const XLSX_ONLY_MESSAGE = 'Chỉ nhận tệp Excel .xlsx. Hãy mở tệp bằng Excel và chọn Lưu thành → Excel Workbook (.xlsx)';
export const FILE_TOO_LARGE_MESSAGE = 'Tệp vượt quá 10 MB';
export const STRUCTURE_HINT = 'Hãy tải lại biểu mẫu mới nhất và dán dữ liệu vào đúng cột.';

export interface ImportErrorView {
  message: string;
  /** Mỗi phần tử là một gạch đầu dòng (lỗi cấu trúc). */
  details: string[];
  hint?: string;
  retryable: boolean;
  /** 409 `IMPORT_NOT_SUPPORTED`: chức năng không nhập được. */
  notSupported: boolean;
}

/** Chuẩn hóa lỗi của bước kiểm tra tệp/tải biểu mẫu thành thông điệp tiếng Việt (UI-SPEC 8.10). */
export function describeImportError(cause: unknown): ImportErrorView {
  const base: ImportErrorView = { message: errorMessage(cause), details: [], retryable: false, notSupported: false };
  if (!isApiError(cause)) return base;
  if (cause.isNetworkError) return { ...base, retryable: true };
  if (isGateError(cause)) return { ...base, message: 'Hệ thống đang nhập dữ liệu, vui lòng thử lại sau ít phút', retryable: true };
  switch (cause.status) {
    case 415:
      return { ...base, message: XLSX_ONLY_MESSAGE };
    case 403:
      return { ...base, message: 'Bạn chỉ được dùng chế độ Chỉ thêm mới.' };
    case 404:
      return { ...base, message: 'Chức năng không còn tồn tại. Hãy tải lại trang.' };
    case 409:
      return { ...base, notSupported: cause.code === 'IMPORT_NOT_SUPPORTED' };
    case 429:
      return { ...base, message: 'Hệ thống đang xử lý tệp khác, vui lòng thử lại', retryable: true };
    case 400: {
      if (cause.code === 'FILE_TOO_LARGE' || cause.details.file?.includes('vượt quá')) return { ...base, message: FILE_TOO_LARGE_MESSAGE };
      if (cause.code === 'INVALID_FILE') return base;
      const details = Object.values(cause.details).filter((value) => value !== '');
      return { ...base, details, hint: STRUCTURE_HINT };
    }
    default:
      return base;
  }
}

/** Kiểm tra tệp chọn ở máy: trả thông điệp lỗi hoặc `null` nếu hợp lệ. */
export function checkChosenFile(file: { name: string; size: number }, maxBytes: number): string | null {
  if (!file.name.toLowerCase().endsWith('.xlsx')) return XLSX_ONLY_MESSAGE;
  if (file.size > maxBytes) return FILE_TOO_LARGE_MESSAGE;
  return null;
}
