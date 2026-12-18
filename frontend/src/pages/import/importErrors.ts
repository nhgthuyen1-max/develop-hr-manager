import { isApiError, isGateError } from '../../api/client';
import { errorMessage } from '../../api/errors';

export const XLSX_ONLY_MESSAGE = 'Chỉ nhận tệp Excel .xlsx. Hãy mở tệp bằng Excel và chọn Lưu thành → Excel Workbook (.xlsx)';
export const FILE_TOO_LARGE_MESSAGE = 'Tệp vượt quá 10 MB';
/** Mã và tên của kiểu nhập tệp Excel thống kê cũ (sheet "NHAP TT"); không phải mục của danh mục loại hình. */
export const NHAP_TT_CODE = 'NHAP_TT';
export const NHAP_TT_NAME = 'NHAP TT';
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

const CATALOG_TEMPLATE_CODES = ['TEMPLATE_MISMATCH', 'UNKNOWN_COLUMN', 'MISSING_REQUIRED_COLUMN', 'MISSING_STAFF_CODE_COLUMN'];

/** Lỗi 400/404 riêng của nhập danh mục (UI-SPEC 20.8): `null` nếu không thuộc nhóm này. */
function describeCatalogError(cause: { status: number; code: string }, catalogName: string): ImportErrorView | null {
  const base = { details: [], retryable: false, notSupported: false };
  if (cause.status === 404) return { ...base, message: `Danh mục "${catalogName}" không còn tồn tại. Hãy tải lại trang.` };
  if (cause.status !== 400) return null;
  if (cause.code === 'TOO_MANY_ROWS') return { ...base, message: 'Tệp có quá 10.000 dòng. Hãy chia nhỏ.' };
  if (cause.code === 'NO_DATA_ROWS') return { ...base, message: 'Tệp không có dòng dữ liệu nào.' };
  if (CATALOG_TEMPLATE_CODES.includes(cause.code)) return { ...base, message: `Tệp này không phải biểu mẫu của danh mục "${catalogName}". Hãy tải biểu mẫu ở bước 1 và nhập lại.` };
  return null;
}

/** Lỗi riêng của nhập lớp đào tạo, bồi dưỡng (UI-SPEC 23.1): `null` nếu không thuộc nhóm này. */
function describeTrainingError(cause: { status: number; code: string }, typeName: string): ImportErrorView | null {
  const base = { details: [], retryable: false, notSupported: false };
  if (cause.status === 404) return { ...base, message: 'Loại hình này không còn tồn tại.' };
  if (cause.code === 'TRAINING_TYPE_INACTIVE') return { ...base, message: `Loại hình "${typeName}" đang bị ẩn nên không nhập được. Hãy chọn loại hình khác hoặc báo quản trị viên.` };
  if (cause.code === 'TRAINING_LINK_UNAVAILABLE') return { ...base, message: `Chưa cấu hình nơi nhận cho loại hình "${typeName}" — báo quản trị viên (Quản trị › Nguồn dữ liệu tiêu chí).` };
  if (cause.code === 'FUNCTION_MANAGED_BY_TRAINING') return { ...base, message: `Chức năng này nay được nhập tại Đào tạo, bồi dưỡng. Hãy chọn "Đào tạo, bồi dưỡng — ${typeName}".` };
  if (cause.status !== 400) return null;
  if (cause.code === 'TOO_MANY_ROWS') return { ...base, message: 'Tệp có quá 10.000 dòng. Hãy chia nhỏ.' };
  if (cause.code === 'NO_DATA_ROWS') return { ...base, message: 'Tệp không có dòng dữ liệu nào.' };
  if (CATALOG_TEMPLATE_CODES.includes(cause.code)) {
    return { ...base, message: `Tệp này không phải biểu mẫu mới nhất của "Đào tạo, bồi dưỡng — ${typeName}". Hãy tải biểu mẫu ở bước 1 và nhập lại.` };
  }
  return null;
}

/** 400 `TEMPLATE_MISMATCH` của NHAP TT: backend ghi `thiếu cột "Họ tên", "Tên lớp"`; dựng câu hướng dẫn của UI-SPEC 26.6. */
export function nhapTtMismatchMessage(serverMessage: string): string {
  const missing = /thiếu cột (.+)$/.exec(serverMessage)?.[1];
  return `Tệp chưa đúng dạng NHAP TT${missing ? `: thiếu cột ${missing}` : ''}. Cần có cột "Họ và tên" và "Tên lớp" ở một trong 10 dòng đầu.`;
}

/** Chuẩn hóa lỗi của bước kiểm tra tệp/tải biểu mẫu thành thông điệp tiếng Việt (UI-SPEC 8.10). `catalogName`: đang nhập vào danh mục; `trainingTypeName`: đang nhập lớp đào tạo. */
export function describeImportError(cause: unknown, catalogName?: string, trainingTypeName?: string): ImportErrorView {
  const base: ImportErrorView = { message: errorMessage(cause), details: [], retryable: false, notSupported: false };
  if (!isApiError(cause)) return base;
  if (cause.isNetworkError) return { ...base, retryable: true };
  if (isGateError(cause)) {
    const message = catalogName === undefined ? 'Hệ thống đang nhập dữ liệu, vui lòng thử lại sau ít phút' : 'Đang có một phiên nhập khác. Thử lại sau ít phút.';
    return { ...base, message, retryable: true };
  }
  const forCatalog = catalogName === undefined ? null : describeCatalogError(cause, catalogName);
  if (forCatalog) return forCatalog;
  if (trainingTypeName === NHAP_TT_NAME && cause.status === 400 && cause.code === 'TEMPLATE_MISMATCH') {
    return { ...base, message: nhapTtMismatchMessage(cause.message) };
  }
  const forTraining = trainingTypeName === undefined ? null : describeTrainingError(cause, trainingTypeName);
  if (forTraining) return forTraining;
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
