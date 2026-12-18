/**
 * Bảng "lý do → cách sửa" của tab Kiểm tra dữ liệu (UI-SPEC 26.3.4). Backend chưa trả mã lý do (X14/R6) nên khóa là
 * chuỗi nguyên văn của `REASON`/`WARNING` ở `backend/src/modules/training-reports/facts.ts`; `reasonFixes.test.ts` đối chiếu
 * hai bên để khi backend đổi chữ thì test báo ngay.
 */
export interface ReasonFix {
  /** Sửa được ở form lớp (nút "Mở lớp"). */
  course?: boolean;
  /** Sửa được ở hồ sơ nhân sự (nút "Mở hồ sơ"). */
  employee?: boolean;
  /** Neo trang Cấu hình báo cáo đào tạo (chỉ ADMIN). */
  config?: '#loai-hinh' | '#chuc-danh';
  /** Trang Nguồn dữ liệu tiêu chí (chỉ ADMIN). */
  criteria?: boolean;
}

export const REASON_FIXES: Readonly<Record<string, ReasonFix>> = {
  'Thiếu phạm vi học (trong nước/nước ngoài)': { course: true },
  'Thiếu loại bằng của lớp đào tạo chuyên môn': { course: true },
  'Thiếu trình độ lý luận chính trị của lớp': { course: true },
  'Thiếu nội dung bồi dưỡng ở nước ngoài': { course: true },
  'Thiếu ngày kết thúc (cần để tính nhóm thời gian bồi dưỡng nước ngoài)': { course: true },
  'Chưa nhập kinh phí (cả nguồn NSNN và nguồn khác) — tính bằng 0': { course: true },
  'Lớp tạo trong năm nhưng chưa có ngày bắt đầu — không thuộc năm nào': { course: true },
  'Thiếu dân tộc trong hồ sơ nhân sự': { employee: true },
  'Ngày sinh không hợp lệ trong hồ sơ nhân sự': { employee: true },
  'Chức danh nghề nghiệp chưa có hạng (hồ sơ nhân sự hoặc Cấu hình báo cáo)': { employee: true, config: '#chuc-danh' },
  'Chức danh nghề nghiệp chưa có nhóm vị trí việc làm (Cấu hình báo cáo)': { config: '#chuc-danh' },
  'Loại hình chưa xếp vào nhóm của biểu (Cấu hình báo cáo)': { course: true, config: '#loai-hinh' },
  'Loại bằng chưa có bậc ở Nguồn tiêu chí trình độ chuyên môn': { course: true, criteria: true },
  'Trình độ lý luận chính trị chưa có bậc 1–3 ở Nguồn tiêu chí': { course: true, criteria: true },
};

/** Lý do lạ (backend thêm mới): hiện cả hai nút để người dùng tự chọn nơi sửa. */
export const UNKNOWN_REASON_FIX: ReasonFix = { course: true, employee: true };

export const fixOf = (reason: string): ReasonFix => REASON_FIXES[reason] ?? UNKNOWN_REASON_FIX;
