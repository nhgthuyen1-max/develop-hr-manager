export const STAFF_CODE_MAX_LENGTH = 20;

/**
 * Chuẩn hóa Mã CBVC (A7): trim + IN HOA. Hàm DUY NHẤT dùng cho lưu, tìm, nhập, tra cứu.
 * Chuỗi rỗng sau chuẩn hóa là mã không hợp lệ — nơi gọi tự kiểm tra.
 */
export function normalizeStaffCode(input: string): string {
  return input.trim().toUpperCase();
}
