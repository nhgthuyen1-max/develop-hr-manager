# Phân tích tệp Excel "ĐỀ ÁN CTCL – THỐNG KÊ ĐÀO TẠO 2026" (đầu vào cho planner)

Nguồn: tệp Thuyen tải lên 2026-12-18 (`/mnt/user-data/uploads/…THONG_KE_DAO_TAO_2026.xlsx`, bản sao trong /mnt/project-files/uploads/hearth/07dafaee-…). Tệp dùng nhập liệu và thống kê tự động cho Phòng Tổ chức cán bộ, Bệnh viện Mắt. Dữ liệu mẫu: 417 dòng (390 Bồi dưỡng, 9 Chứng chỉ quản lý, 9 Lý luận chính trị, 9 Đào tạo chuyên môn), tất cả "Trong nước".

## 1. Các sheet và chức năng

| Sheet | Vai trò |
|---|---|
| CSDL | Danh mục: Loại hình (7 giá trị: Đào tạo chuyên môn, Bồi dưỡng, Lý luận chính trị, Chứng chỉ quản lý, ANQP ĐT 3, ANQP ĐT 4, CDNN); bảng CDNN: Mã số → tên CDNN, nhóm lương (A2.1, A1, A0, B, C…), HẠNG (1–5), nhóm CM/HC/HTPV (chuyên ngành / chuyên môn dùng chung / hỗ trợ phục vụ) |
| NHAP TT | Nhập liệu: mỗi dòng = 1 người × 1 lớp (cột C–N). Nhập tay: Họ tên, Tên lớp, Ngày bắt đầu/kết thúc, Tên trường, Kinh phí, Ngày làm hồ sơ cử đi, Ghi chú, Loại hình; thêm AO phạm vi học (Trong nước/Nước ngoài), AP trình độ đào tạo, AQ nội dung BD nước ngoài, AR nhóm thời gian BD nước ngoài, AT kinh phí nguồn khác. Còn lại là công thức: tra từ "FILE TONG CONG" (danh sách nhân sự ngoài, tên `dtb`) theo HỌ TÊN: khoa phòng, chức danh/chức vụ, giới tính, dân tộc, tuổi, loại nhân viên, CDNN, chức vụ, chức vụ quy hoạch |
| TRA CỨU | Bộ lọc nhiều điều kiện (họ tên, khoa phòng, chức danh, tên lớp, khoảng ngày, trường, kinh phí tối thiểu, loại hình, VCQH, loại nhân viên) → danh sách kết quả + "Tổng số". Cờ khớp AB–AK ở NHAP TT |
| THONG KE | Gom theo LỚP (khóa duy nhất = Tên lớp + Ngày bắt đầu, cột Y/B): đếm người theo VCQL (đang giữ chức vụ quản lý) / VCQH (thuộc quy hoạch) / VC / NLĐ, tổng, tổng kinh phí viên chức |
| BC BD | Mẫu "Danh sách viên chức, NLĐ được cử tham gia BỒI DƯỠNG năm 2026" (tự lọc các dòng loại ≠ Đào tạo chuyên môn, đánh STT BD) + số bác sĩ / số điều dưỡng đã cử (đếm người duy nhất, BE/BF) |
| BC CM | Mẫu "Danh sách… ĐÀO TẠO nâng cao trình độ chuyên môn năm 2026" (chia cột Đại học / Sau đại học / Khác; Trong nước / Ngoài nước) |
| MAU BC BNV | Biểu số 0208b.N.CBCCVC (Thông tư 18/2025/TT-BNV): "Số lượt viên chức được đào tạo, bồi dưỡng năm …" gửi Sở Y tế. Cột: Tổng số; VC lãnh đạo quản lý; VC không quản lý chia Hạng I–V; chia 5 nhóm tuổi (≤30, 31–40, 41–50, 51–60, >60). Dòng: A. Đào tạo (trong nước/ngoài nước: tổng, dân tộc thiểu số, nữ, sau ĐH TS+CKII / ThS+CKI, kinh phí NSNN / khác); B. Bồi dưỡng (LLCT cao/trung/sơ cấp; ANQP đối tượng 1–4; theo tiêu chuẩn CDNN; theo vị trí việc làm CM/dùng chung/HTPV; kinh phí; BD nước ngoài: nội dung 7 loại, thời gian >1 năm / 1–12 tháng / <1 tháng; kinh phí). Có khối kiểm tra dữ liệu (P18–S63): đếm số lượt "chưa xác định" và đối chiếu từng dòng chênh lệch |
| Sheet1/2/3 | Nháp, bỏ qua |

## 2. Quy tắc nghiệp vụ trong công thức (cần giữ lại)
1. Năm báo cáo = năm của NGÀY BẮT ĐẦU (không phải ngày kết thúc); mặc định năm hiện tại, đổi được.
2. Đếm theo LƯỢT (1 người học 3 lớp = 3 lượt); riêng số bác sĩ / điều dưỡng đã cử đếm người duy nhất.
3. Phân loại hoạt động: "Đào tạo chuyên môn" → Đào tạo; Bồi dưỡng / LLCT / Chứng chỉ QL / ANQP 1–4 / CDNN → Bồi dưỡng; khác → "Chưa phân loại".
4. Trình độ đào tạo suy ra từ TÊN LỚP (có "Tiến sĩ", "Chuyên khoa II", "Thạc sĩ", "Chuyên khoa I", "Cử nhân"); không khớp → "Chưa xác định".
5. Cột "lãnh đạo, quản lý" vs "hạng I–V": người có chức vụ quản lý (không phải "Phụ trách", "Xử lý") vào nhóm quản lý, còn lại vào hạng CDNN (1–5) tra từ mã CDNN. Bản thân biểu BNV chỉ tính VIÊN CHỨC (loại NLĐ không vào biểu).
6. Dân tộc thiểu số = khác "Kinh" (công thức hiện chỉ nhận Hoa, Nùng là "Có" – nên cấu hình được); Nữ theo giới tính.
7. Kinh phí: NSNN lấy từ cột Kinh phí, nguồn khác nhập riêng (AT); báo cáo ra triệu đồng.
8. Cảnh báo thiếu dữ liệu (BC "Thông tin cần bổ sung"): phạm vi học, loại nhân viên, chức vụ, hạng CDNN (khi không quản lý), tuổi, giới tính, dân tộc, trình độ (khi Đào tạo), nội dung/thời gian BD nước ngoài, nguồn kinh phí, loại hình, ngày bắt đầu. Biểu BNV KHÔNG ra số (để trống) khi còn dòng thiếu thông tin → buộc sửa dữ liệu trước.
9. Trùng lặp: khóa Tên lớp + Ngày bắt đầu gom nhiều người thành 1 lớp (sheet THONG KE).
10. Nội dung BD nước ngoài (8 mục): Quản lý điều hành KT-XH; Quản lý hành chính công; QLNN chuyên ngành, lĩnh vực; Xây dựng và phát triển nguồn nhân lực; Quản lý NSNN; Phương pháp giảng dạy; Ngoại ngữ; Nội dung khác.

## 3. Điểm yếu của Excel mà phần mềm nên khắc phục
- Tra bằng HỌ TÊN (dễ nhầm đồng tên; tên có hậu tố "-1980" là cách tránh trùng) → phần mềm dùng mã CBVC. Khi nhập lại tệp NHAP TT: bỏ hậu tố năm rồi khớp họ tên (không dùng hậu tố làm năm sinh) — quyết định Q4, xem `PLAN-EXCEL-DAO-TAO.md` §0.
- Dữ liệu nhân sự lấy từ tệp ngoài `FILE TONG CONG` (liên kết gãy #REF!) → phần mềm đã có hồ sơ nhân sự.
- Phải gõ lại từng người cho cùng một lớp (390 dòng bồi dưỡng, nhiều người cùng lớp) → nhập theo lớp + chọn nhiều người.
- Công thức nặng (COUNTIFS 2000 dòng), dễ vỡ, mẫu biểu BNV gắn cứng 2026.
- Thông tin người (chức vụ quy hoạch, tuổi, hạng…) lấy theo hồ sơ hiện tại, không theo thời điểm học. **Thuyen chốt giữ cách này (Q1 = P2, 2026-12-18)**: phần mềm đọc hồ sơ hiện tại, không chụp vào lớp; tuổi tính đến 31/12 năm báo cáo.
