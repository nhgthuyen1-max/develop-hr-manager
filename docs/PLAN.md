# Kế hoạch dự án — Phần mềm quản lý nhân sự (HR Manager)

> Phiên bản: 1.0 (bản nháp chờ người dùng duyệt) — Ngày: 2026-12-01
> Người lập: planner. Người dùng chưa trả lời chi tiết yêu cầu, nên mọi chỗ chưa rõ đều được **giả định** (mục 4) và ghi vào **Câu hỏi mở** (mục 0). Nếu người dùng trả lời khác giả định, planner sẽ cập nhật PLAN trước khi coder làm task liên quan.

---

## 0. Câu hỏi mở (cần người dùng trả lời)

Mỗi câu kèm giả định đang dùng (tạm thời) để không phải dừng.

| # | Câu hỏi | Giả định đang dùng | Ảnh hưởng tới task |
|---|---------|--------------------|--------------------|
| Q1 | Quy mô công ty? Khoảng bao nhiêu nhân viên, có nhiều chi nhánh không? | ≤ 500 nhân viên, 1 công ty, 1 chi nhánh | B02, toàn bộ |
| Q2 | Chạy trên máy nội bộ (LAN) hay lên cloud? Có cần nhiều người dùng đồng thời cao không? | Một máy chủ nội bộ, SQLite, ≤ 50 người dùng đồng thời | B01, B02 |
| Q3 | Ai duyệt đơn nghỉ phép: HR hay trưởng phòng? Có cần duyệt nhiều cấp không? | HR hoặc Admin duyệt, 1 cấp | B09, F08 |
| Q4 | Chấm công thế nào: nhân viên tự bấm trên web, máy chấm công vân tay, hay HR nhập tay/nhập file? | Nhân viên tự bấm check-in/check-out trên web; HR có thể sửa | B07, F07 |
| Q5 | Giờ làm việc chuẩn, ngày làm việc trong tuần? Có tính ngày lễ không? | 08:30–17:30, thứ 2 đến thứ 6; đi muộn nếu check-in sau 08:30; chưa tính ngày lễ | B07, B10 |
| Q6 | "Lương cơ bản" chỉ là lưu mức lương, hay cần tính lương tháng (bảng lương)? Có tính thuế TNCN, BHXH, OT không? | Lưu lương cơ bản + phụ cấp (có lịch sử) VÀ tính bảng lương tháng đơn giản theo ngày công. KHÔNG tính thuế, bảo hiểm, OT | B10, B11 |
| Q7 | Các loại nghỉ phép và số ngày mỗi năm? Có nghỉ nửa ngày không? Phép năm cũ có được chuyển sang năm sau không? | 3 loại: Phép năm (12 ngày, có lương), Nghỉ ốm (30 ngày, có lương), Nghỉ không lương (không giới hạn). Chỉ nghỉ theo ngày nguyên. Không chuyển phép | B08, B09 |
| Q8 | Báo cáo nào là quan trọng nhất? Cần xuất Excel hay CSV là đủ? | 4 báo cáo: nhân sự theo phòng ban, chấm công tháng, nghỉ phép, tổng lương tháng. Xuất CSV (UTF-8 có BOM để Excel đọc được tiếng Việt) | B12, F10 |
| Q9 | Nhân viên có được tự sửa hồ sơ của mình không? | Chỉ được sửa số điện thoại, địa chỉ, và đổi mật khẩu. Các trường khác do HR sửa | B06, F11 |
| Q10 | Ngôn ngữ giao diện, có cần đa ngôn ngữ không? | Chỉ tiếng Việt | F01 |
| Q11 | Có yêu cầu đăng nhập SSO/Google, quên mật khẩu qua email không? | Không. Chỉ email + mật khẩu; quên mật khẩu thì Admin/HR đặt lại | B03 |
| Q12 | Có hạn chót / mốc phát hành không? | Chưa có; kế hoạch chia task để có bản chạy được sau nhóm BACKEND + FRONTEND cơ bản | — |

---

## 1. Mục tiêu

**Ai dùng:** Quản trị viên (Admin), nhân viên phòng nhân sự (HR) và toàn bộ nhân viên của một công ty vừa và nhỏ.
**Để làm gì:** Quản lý tập trung hồ sơ nhân viên, cơ cấu phòng ban/chức vụ, chấm công hằng ngày, đơn nghỉ phép, lương cơ bản và bảng lương tháng đơn giản, kèm báo cáo — thay cho bảng tính Excel rời rạc.
**Thành công trông như thế nào:**
- HR tạo được hồ sơ nhân viên kèm tài khoản đăng nhập trong ≤ 2 phút/người.
- Nhân viên tự check-in/check-out và gửi đơn nghỉ phép mà không cần HR nhập hộ.
- Cuối tháng HR tạo bảng lương tháng cho toàn công ty bằng 1 thao tác và xuất CSV.
- Mỗi vai trò chỉ thấy và làm được đúng những gì ma trận phân quyền (mục 5.3) cho phép; mọi truy cập trái phép bị chặn ở backend (trả 401/403), không chỉ ẩn nút ở giao diện.

---

## 2. Phạm vi

### 2.1 Trong phạm vi
1. Đăng nhập/đăng xuất bằng email + mật khẩu, đổi mật khẩu, Admin/HR đặt lại mật khẩu.
2. Phân quyền 3 vai trò: `ADMIN`, `HR`, `EMPLOYEE`. Admin quản lý tài khoản & vai trò.
3. Quản lý phòng ban (CRUD, trưởng phòng) và chức vụ (CRUD).
4. Hồ sơ nhân viên: thêm, sửa, xem, tìm kiếm, lọc, phân trang, cho nghỉ việc (soft delete — đổi trạng thái, không xóa cứng).
5. Chấm công: nhân viên check-in/check-out trên web (1 lần vào, 1 lần ra mỗi ngày); HR xem, thêm, sửa bản ghi chấm công.
6. Nghỉ phép: loại nghỉ phép, số dư phép theo năm, gửi đơn, hủy đơn, HR duyệt/từ chối.
7. Lương: lưu lương cơ bản + phụ cấp theo lịch sử hiệu lực; tính bảng lương tháng theo ngày công; chốt bảng lương; nhân viên xem phiếu lương của mình.
8. Báo cáo: nhân sự theo phòng ban, chấm công tháng, nghỉ phép theo năm, tổng lương tháng; xuất CSV.
9. Trang tổng quan (dashboard) theo vai trò.
10. Dữ liệu mẫu (seed) để chạy thử.

### 2.2 Ngoài phạm vi (phiên bản này)
- Thuế TNCN, BHXH/BHYT/BHTN, làm thêm giờ (OT), thưởng, khấu trừ, chuyển khoản ngân hàng.
- Tích hợp máy chấm công vân tay/khuôn mặt, chấm công theo GPS/IP.
- Ca làm việc linh hoạt, nhiều ca/ngày, lịch ngày lễ.
- Duyệt nghỉ phép nhiều cấp, nghỉ nửa ngày, chuyển phép sang năm sau.
- Tuyển dụng, đánh giá KPI, đào tạo, hợp đồng lao động (chỉ lưu ngày vào làm/ngày nghỉ việc).
- Upload ảnh đại diện/tài liệu đính kèm.
- Gửi email/thông báo đẩy; quên mật khẩu qua email; SSO.
- Đa công ty, đa chi nhánh, đa ngôn ngữ.
- Ứng dụng di động native (chỉ web; màn hình của nhân viên dùng được trên điện thoại).
- Nhập dữ liệu hàng loạt từ Excel.
- Triển khai production (Docker, CI/CD) — chỉ cần chạy được ở môi trường dev/máy nội bộ.

---

## 3. User stories & tiêu chí nghiệm thu

Ký hiệu ID story: `US-xx`. Cột "Task" ở mục 9 ánh xạ story → task.

### 3.1 Xác thực & phân quyền
**US-01 — Đăng nhập.** Là người dùng, tôi muốn đăng nhập bằng email và mật khẩu để dùng hệ thống theo vai trò của mình.
- Given tài khoản đang hoạt động, When nhập đúng email + mật khẩu, Then nhận token, chuyển tới trang tổng quan đúng vai trò.
- Given sai mật khẩu hoặc email không tồn tại, When đăng nhập, Then API trả 401 với cùng một thông báo "Email hoặc mật khẩu không đúng" (không tiết lộ email có tồn tại hay không).
- Given tài khoản bị vô hiệu hóa (`isActive=false`) hoặc nhân viên đã nghỉ việc, When đăng nhập đúng mật khẩu, Then trả 403 "Tài khoản đã bị khóa".
- Given cùng một email đăng nhập sai 5 lần trong 15 phút, When thử lần thứ 6, Then trả 429.
- Given để trống email/mật khẩu hoặc email sai định dạng, When bấm Đăng nhập, Then form báo lỗi tại trường, không gọi API.

**US-02 — Bảo vệ truy cập.** Là Admin, tôi muốn mọi API và trang đều kiểm tra quyền để dữ liệu không bị lộ.
- Given không có token hoặc token hết hạn (sau 8 giờ), When gọi API cần đăng nhập, Then trả 401; frontend xóa token và chuyển về trang đăng nhập.
- Given EMPLOYEE, When gọi API chỉ dành cho HR/ADMIN (ví dụ `GET /api/employees`), Then trả 403.
- Given EMPLOYEE, When gõ trực tiếp URL trang của HR (ví dụ `/employees`), Then hiển thị trang "Không có quyền truy cập" (403).

**US-03 — Đổi/đặt lại mật khẩu.** Là người dùng, tôi muốn đổi mật khẩu; là Admin/HR, tôi muốn đặt lại mật khẩu cho nhân viên quên mật khẩu.
- Given nhập đúng mật khẩu cũ và mật khẩu mới ≥ 8 ký tự có chữ và số, When lưu, Then trả 200 và đăng nhập bằng mật khẩu mới được.
- Given mật khẩu cũ sai, Then trả 400; mật khẩu mới không đạt quy tắc, Then trả 400 kèm lỗi trường.
- Given HR đặt lại mật khẩu cho EMPLOYEE, Then thành công; Given HR đặt lại mật khẩu cho ADMIN, Then trả 403.

**US-04 — Quản lý tài khoản & vai trò.** Là Admin, tôi muốn xem danh sách tài khoản, đổi vai trò, khóa/mở khóa tài khoản.
- Given Admin đổi vai trò một tài khoản từ EMPLOYEE thành HR, Then lần đăng nhập/gọi API tiếp theo của người đó có quyền HR.
- Given Admin tự khóa hoặc tự hạ vai trò chính mình, Then trả 400 "Không thể thay đổi tài khoản của chính mình".
- Given HR gọi API đổi vai trò, Then trả 403.

### 3.2 Phòng ban & chức vụ
**US-05 — Quản lý phòng ban.** Là HR, tôi muốn thêm/sửa/xóa phòng ban và chỉ định trưởng phòng.
- Given mã phòng ban mới chưa tồn tại, When tạo, Then trả 201; Given mã đã tồn tại, Then trả 409.
- Given thiếu tên hoặc mã, Then trả 400.
- Given phòng ban còn nhân viên đang làm việc, When xóa, Then trả 409 "Phòng ban còn N nhân viên".
- Given danh sách rỗng, Then giao diện hiển thị trạng thái rỗng kèm nút "Thêm phòng ban".
- Trưởng phòng phải là nhân viên đang làm việc; nếu không, trả 400.

**US-06 — Quản lý chức vụ.** Là HR, tôi muốn thêm/sửa/xóa chức vụ.
- Tương tự US-05: mã trùng → 409; thiếu trường → 400; chức vụ đang được nhân viên dùng → không xóa được (409).

### 3.3 Hồ sơ nhân viên
**US-07 — Thêm nhân viên.** Là HR, tôi muốn tạo hồ sơ nhân viên và đồng thời tạo tài khoản đăng nhập.
- Given dữ liệu hợp lệ, When lưu, Then tạo nhân viên với mã tự sinh dạng `NV0001` (tăng dần), tạo tài khoản role EMPLOYEE với mật khẩu tạm được trả về đúng 1 lần trong response, tạo số dư phép năm hiện tại cho mọi loại phép; trả 201.
- Given email trùng (trong Employee hoặc User), hoặc số CCCD trùng, Then trả 409 chỉ rõ trường trùng.
- Given thiếu trường bắt buộc (họ tên, email, ngày vào làm, phòng ban, chức vụ), ngày sinh trong tương lai, tuổi < 15, hoặc số điện thoại không phải 10 chữ số bắt đầu bằng 0, Then trả 400 với lỗi theo từng trường.

**US-08 — Danh sách & tìm kiếm nhân viên.** Là HR, tôi muốn xem danh sách nhân viên, tìm theo tên/mã/email, lọc theo phòng ban/chức vụ/trạng thái.
- Given 500 nhân viên, When mở danh sách, Then hiển thị trang 1 (20 dòng/trang mặc định, tối đa 100), có tổng số; API phản hồi ≤ 300 ms trên máy dev.
- Given từ khóa "nguyễn", Then tìm không phân biệt hoa/thường trên họ tên, mã, email.
- Given không có kết quả, Then hiển thị "Không tìm thấy nhân viên phù hợp" và nút xóa bộ lọc.
- Mặc định chỉ hiện nhân viên trạng thái `ACTIVE`; lọc "Tất cả" để thấy nhân viên đã nghỉ.

**US-09 — Sửa hồ sơ & cho nghỉ việc.** Là HR, tôi muốn sửa thông tin nhân viên và đánh dấu nhân viên nghỉ việc.
- Given sửa hợp lệ, Then trả 200 và dữ liệu mới hiển thị ở trang chi tiết.
- Given cho nghỉ việc với ngày nghỉ việc ≥ ngày vào làm, Then trạng thái thành `TERMINATED`, tài khoản bị khóa, các đơn phép `PENDING` của người đó bị chuyển `CANCELLED`.
- Given ngày nghỉ việc < ngày vào làm, Then trả 400.
- Không có API xóa cứng nhân viên.

**US-10 — Xem/sửa hồ sơ của tôi.** Là nhân viên, tôi muốn xem hồ sơ của mình và cập nhật số điện thoại, địa chỉ.
- Given EMPLOYEE gọi `PATCH /api/me/profile` với `phone`, `address`, Then trả 200.
- Given gửi kèm trường khác (ví dụ `departmentId`), Then trường đó bị bỏ qua hoặc trả 400 (chọn: trả 400 "Trường không được phép").
- Given EMPLOYEE gọi `GET /api/employees/{id}` của người khác, Then trả 403.

### 3.4 Chấm công
**US-11 — Check-in/check-out.** Là nhân viên, tôi muốn bấm check-in khi đến và check-out khi về.
- Given hôm nay chưa check-in, When bấm Check-in, Then tạo bản ghi ngày hôm nay (múi giờ Asia/Ho_Chi_Minh) với giờ vào = giờ máy chủ; nếu sau 08:30 thì trạng thái `LATE`, ngược lại `PRESENT`.
- Given đã check-in hôm nay, When check-in lần nữa, Then trả 409.
- Given chưa check-in, When check-out, Then trả 400; Given đã check-out, When check-out lần nữa, Then trả 409.
- Given check-out thành công, Then số giờ làm = (giờ ra − giờ vào) − 1 giờ nghỉ trưa nếu khoảng làm việc bao trùm 12:00–13:00, làm tròn 2 chữ số thập phân.
- Given lỗi mạng khi bấm, Then giao diện báo lỗi và cho bấm lại; nút bị vô hiệu trong khi đang gửi để tránh gửi đôi.

**US-12 — Lịch sử chấm công của tôi.** Là nhân viên, tôi muốn xem lịch sử chấm công theo tháng.
- Given chọn tháng, Then thấy danh sách ngày với giờ vào, giờ ra, số giờ, trạng thái, và tổng: số ngày công, số lần đi muộn.
- Given tháng không có dữ liệu, Then hiển thị trạng thái rỗng.

**US-13 — HR quản lý chấm công.** Là HR, tôi muốn xem chấm công của mọi người theo ngày/tháng, thêm hoặc sửa bản ghi (ví dụ nhân viên quên check-out).
- Given HR sửa giờ vào/ra, Then số giờ và trạng thái được tính lại; bản ghi lưu `adjustedById` và ghi chú bắt buộc.
- Given giờ ra ≤ giờ vào, Then trả 400. Given thêm bản ghi trùng (nhân viên, ngày), Then trả 409.
- Given ngày trong tháng đã chốt bảng lương, Then không sửa được (409 "Tháng đã chốt lương").

### 3.5 Nghỉ phép
**US-14 — Gửi đơn nghỉ phép.** Là nhân viên, tôi muốn gửi đơn nghỉ phép và xem số ngày phép còn lại.
- Given loại phép, từ ngày, đến ngày (ngày nguyên, ≥ hôm nay), lý do, When gửi, Then tạo đơn `PENDING`; số ngày = số ngày thứ 2–6 trong khoảng (tính cả 2 đầu).
- Given đến ngày < từ ngày, hoặc khoảng nghỉ chỉ toàn thứ 7/CN (0 ngày), Then trả 400.
- Given trùng khoảng với đơn khác đang `PENDING`/`APPROVED` của chính mình, Then trả 409.
- Given loại phép có giới hạn và số ngày > số dư còn lại (trừ cả các đơn đang PENDING), Then trả 400 "Không đủ ngày phép (còn X ngày)".
- Given đơn trải qua 2 năm, Then trả 400 (yêu cầu tách đơn).

**US-15 — Hủy đơn.** Là nhân viên, tôi muốn hủy đơn của mình.
- Given đơn `PENDING`, Then hủy được → `CANCELLED`.
- Given đơn `APPROVED` và ngày bắt đầu > hôm nay, Then hủy được và hoàn lại số ngày đã dùng.
- Given đơn `APPROVED` đã bắt đầu, hoặc đơn `REJECTED`/`CANCELLED`, Then trả 409. Given đơn của người khác, Then trả 403.

**US-16 — Duyệt đơn.** Là HR, tôi muốn xem danh sách đơn chờ duyệt và duyệt/từ chối.
- Given đơn `PENDING`, When duyệt, Then trạng thái `APPROVED`, `usedDays` của số dư tăng đúng số ngày, lưu người duyệt và thời điểm.
- Given từ chối, Then bắt buộc nhập lý do (≥ 5 ký tự), trạng thái `REJECTED`.
- Given đơn không còn `PENDING` (ví dụ đã bị hủy trong lúc HR đang xem), Then trả 409 và giao diện tải lại danh sách.
- Given HR tự duyệt đơn của chính mình, Then trả 403 (đơn của HR do Admin hoặc HR khác duyệt).

**US-17 — Số dư phép.** Là HR, tôi muốn xem và điều chỉnh số ngày phép được hưởng của nhân viên theo năm.
- Given HR sửa `entitledDays` thành số < `usedDays`, Then trả 400.
- Given sang năm mới, When HR bấm "Khởi tạo số dư năm YYYY" (hoặc lần đầu nhân viên truy cập năm đó), Then tạo số dư theo `defaultDaysPerYear` cho mọi nhân viên ACTIVE, không tạo trùng.

### 3.6 Lương
**US-18 — Lương cơ bản.** Là HR, tôi muốn đặt lương cơ bản và phụ cấp cho nhân viên, có lịch sử thay đổi.
- Given lương cơ bản là số nguyên VND > 0, phụ cấp ≥ 0, ngày hiệu lực, When lưu, Then tạo bản ghi mới (không ghi đè bản cũ); lương hiện hành = bản ghi có `effectiveFrom` lớn nhất ≤ hôm nay.
- Given trùng ngày hiệu lực với bản ghi đã có của cùng nhân viên, Then trả 409.
- Given số âm, số thập phân, hoặc chữ, Then trả 400.
- Given EMPLOYEE gọi API lương của người khác, Then trả 403.

**US-19 — Bảng lương tháng.** Là HR, tôi muốn tạo bảng lương tháng cho toàn bộ nhân viên và chốt bảng lương.
- Given tháng `YYYY-MM` chưa chốt, When bấm "Tính lương", Then với mỗi nhân viên làm việc ít nhất 1 ngày trong tháng tạo/cập nhật dòng lương `DRAFT`:
  - `standardDays` = số ngày thứ 2–6 trong tháng;
  - `workedDays` = số ngày có chấm công `PRESENT`/`LATE` và đã check-out (ngày chỉ có check-in không tính);
  - `paidLeaveDays` = số ngày nghỉ phép `APPROVED` thuộc loại có lương rơi vào ngày thứ 2–6 trong tháng (ngày đã có chấm công thì không cộng trùng);
  - `grossPay` = làm tròn tới đồng của `(baseSalary + allowance) × min(workedDays + paidLeaveDays, standardDays) / standardDays`, dùng lương hiện hành tại ngày cuối tháng.
- Given nhân viên chưa có lương cơ bản, Then dòng đó có cảnh báo "Chưa có lương cơ bản" và `grossPay = 0`, không làm hỏng cả bảng.
- Given bảng đã `FINALIZED`, When tính lại, Then trả 409.
- Given chốt bảng lương, Then mọi dòng chuyển `FINALIZED`, không sửa được; chấm công trong tháng đó bị khóa (US-13).
- Given tháng ở tương lai, Then trả 400.

**US-20 — Phiếu lương của tôi.** Là nhân viên, tôi muốn xem phiếu lương các tháng đã chốt.
- Given tháng đã chốt, Then thấy: lương cơ bản, phụ cấp, ngày công chuẩn, ngày công thực tế, ngày nghỉ có lương, tổng lương.
- Given tháng chưa chốt (DRAFT), Then nhân viên KHÔNG thấy dòng đó.

### 3.7 Báo cáo & tổng quan
**US-21 — Báo cáo.** Là HR/Admin, tôi muốn xem báo cáo và xuất CSV.
- Báo cáo nhân sự: số nhân viên ACTIVE theo phòng ban, theo chức vụ, số người vào làm/nghỉ việc trong khoảng thời gian chọn.
- Báo cáo chấm công tháng: mỗi nhân viên — số ngày công, số lần đi muộn, số ngày vắng (ngày thứ 2–6 không chấm công, không nghỉ phép, tính tới hôm nay), tổng giờ.
- Báo cáo nghỉ phép năm: mỗi nhân viên × loại phép — được hưởng, đã dùng, còn lại.
- Báo cáo lương tháng: tổng lương theo phòng ban và toàn công ty.
- Given bấm "Xuất CSV", Then tải file `.csv` UTF-8 có BOM, tên file dạng `bao-cao-cham-cong-2026-11.csv`, mở bằng Excel hiển thị đúng tiếng Việt.
- Given không có dữ liệu, Then bảng hiển thị trạng thái rỗng; CSV chỉ có dòng tiêu đề.
- Given EMPLOYEE gọi API báo cáo, Then trả 403.

**US-22 — Trang tổng quan.** Là người dùng, tôi muốn thấy thông tin quan trọng ngay khi đăng nhập.
- EMPLOYEE: trạng thái chấm công hôm nay + nút Check-in/Check-out, số ngày phép còn lại, đơn phép gần nhất.
- HR/ADMIN: tổng nhân viên ACTIVE, số người đã check-in hôm nay, số người đi muộn hôm nay, số đơn phép chờ duyệt (bấm vào chuyển tới danh sách chờ duyệt).

---

## 4. Giả định & ràng buộc

### 4.1 Giả định
- A1. Công ty ≤ 500 nhân viên, ≤ 50 người dùng đồng thời; 1 công ty, 1 chi nhánh (Q1, Q2).
- A2. Múi giờ cố định `Asia/Ho_Chi_Minh`. Mọi "hôm nay" tính theo múi giờ này ở **backend**, không tin giờ của trình duyệt.
- A3. Giờ làm 08:30–17:30, nghỉ trưa 12:00–13:00, làm thứ 2–6. Các giá trị này đặt trong file cấu hình/biến môi trường (`WORK_START=08:30`, ...) để đổi được mà không sửa code (Q5).
- A4. Tiền tệ VND, lưu số nguyên (không số thập phân). Hiển thị dạng `15.000.000 ₫`.
- A5. Mỗi nhân viên có tối đa 1 tài khoản; tài khoản Admin có thể không gắn với nhân viên.
- A6. Seed tạo sẵn tài khoản `admin@hr.local` / `Admin@123` (chỉ dùng cho dev, ghi rõ trong README), 1 tài khoản HR, ~10 nhân viên mẫu, 4 phòng ban, 5 chức vụ, 3 loại phép, chấm công 1 tháng gần nhất.
- A7. Định dạng ngày hiển thị `dd/MM/yyyy`; API dùng ISO 8601 (`YYYY-MM-DD` cho ngày, ISO datetime có offset cho thời điểm).
- A8. Không có yêu cầu truy cập ngoài mạng nội bộ; HTTPS do hạ tầng triển khai lo (ngoài phạm vi).

### 4.2 Ràng buộc kỹ thuật / phi chức năng
- **Nền tảng:** Web. Trình duyệt Chrome, Edge, Firefox bản mới nhất. Màn hình HR/Admin tối ưu cho chiều rộng ≥ 1280px; màn hình nhân viên (tổng quan, chấm công, nghỉ phép, phiếu lương, hồ sơ) dùng được ở chiều rộng 375px không cuộn ngang.
- **Hiệu năng:** với dữ liệu seed mở rộng 500 nhân viên × 12 tháng chấm công, API danh sách/báo cáo phản hồi ≤ 500 ms (p95) trên máy dev; tính bảng lương 500 người ≤ 5 giây.
- **Bảo mật:**
  - Mật khẩu băm bằng bcrypt (cost 10). Không bao giờ trả `passwordHash` trong API.
  - JWT ký HS256, hết hạn 8 giờ, gửi qua header `Authorization: Bearer`. Secret lấy từ biến môi trường `JWT_SECRET`; server không khởi động nếu thiếu.
  - Kiểm tra quyền ở backend cho mọi endpoint; EMPLOYEE chỉ truy cập dữ liệu của chính mình (so `employeeId` trong token).
  - Validate mọi input bằng Zod; trả 400 với chi tiết lỗi theo trường.
  - Giới hạn đăng nhập sai (US-01). CORS chỉ cho phép origin frontend cấu hình trong `.env`.
- **Chất lượng:** TypeScript `strict` ở cả 2 phía; ESLint không lỗi; test backend bao phủ mọi tiêu chí nghiệm thu có mã HTTP ở mục 3.
- **Môi trường:** Node.js 20 LTS, npm.

---

## 5. Kiến trúc

### 5.1 Công nghệ đề xuất (repo đang trống nên tự chọn — ưu tiên đơn giản, một ngôn ngữ cho cả hai phía)

| Lớp | Công nghệ | Lý do |
|-----|-----------|-------|
| Ngôn ngữ | TypeScript (cả backend & frontend) | Một ngôn ngữ, kiểu chặt, dễ cho agent |
| Backend | Node.js 20 + Express 4 | Phổ biến, ít "phép màu" |
| ORM / DB | Prisma + SQLite (file `backend/prisma/dev.db`) | Không cần cài DB server; đổi sang PostgreSQL chỉ cần đổi `provider` + `DATABASE_URL` |
| Validate | Zod | Dùng chung cách validate, sinh lỗi theo trường |
| Auth | jsonwebtoken + bcryptjs | Đơn giản, không phụ thuộc dịch vụ ngoài |
| Ngày giờ | date-fns + date-fns-tz | Xử lý múi giờ VN, đếm ngày làm việc |
| Test backend | Vitest + Supertest, DB SQLite riêng cho test | Nhanh, cùng hệ với frontend |
| Frontend | React 18 + Vite | Khởi tạo nhanh, build nhanh |
| Routing | React Router 6 | Chuẩn |
| Gọi API / cache | TanStack Query 5 + `fetch` bọc trong `api/client.ts` | Quản lý loading/error/refetch sẵn |
| Form | React Hook Form + Zod | Validate phía client cùng quy tắc |
| Giao diện | Tailwind CSS 3 (không dùng thêm bộ component lớn) | Nhẹ; ui-ux-designer định nghĩa token trong `tailwind.config` |
| Test frontend | Vitest + React Testing Library; Playwright cho E2E smoke | |
| Monorepo | npm workspaces ở thư mục gốc (`backend`, `frontend`), `concurrently` để chạy cả hai | `npm run dev` một lệnh |

Frontend gọi backend qua Vite proxy (`/api` → `http://localhost:4000`) khi dev, nên không vướng CORS lúc phát triển.

### 5.2 Cấu trúc thư mục

```
hr-manager/
├── package.json                # npm workspaces + scripts: dev, test, lint
├── README.md                   # cách cài, chạy, tài khoản seed
├── docs/
│   ├── PLAN.md                 # file này
│   ├── UI-SPEC.md              # do ui-ux-designer viết
│   ├── API.md                  # tài liệu API chi tiết (task B13)
│   └── REVIEW.md               # do tester viết
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   ├── .env.example            # DATABASE_URL, JWT_SECRET, PORT, CORS_ORIGIN, WORK_START...
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts
│   ├── src/
│   │   ├── server.ts           # khởi động HTTP
│   │   ├── app.ts              # tạo Express app (dùng cho test)
│   │   ├── config.ts           # đọc & kiểm tra env
│   │   ├── lib/
│   │   │   ├── prisma.ts
│   │   │   ├── errors.ts       # AppError, mã lỗi
│   │   │   ├── workdays.ts     # đếm ngày thứ 2–6, giờ VN
│   │   │   ├── pagination.ts
│   │   │   └── csv.ts
│   │   ├── middleware/
│   │   │   ├── auth.ts         # xác thực JWT -> req.user
│   │   │   ├── rbac.ts         # requireRole(...)
│   │   │   ├── validate.ts     # Zod cho body/query/params
│   │   │   └── errorHandler.ts
│   │   └── modules/
│   │       ├── auth/           # routes.ts, service.ts, schemas.ts
│   │       ├── users/
│   │       ├── departments/
│   │       ├── positions/
│   │       ├── employees/
│   │       ├── me/
│   │       ├── attendance/
│   │       ├── leave/
│   │       ├── salary/
│   │       ├── payroll/
│   │       ├── reports/
│   │       └── dashboard/
│   └── tests/
│       ├── helpers.ts          # reset DB, tạo user + token theo vai trò
│       └── *.test.ts           # mỗi module một file
└── frontend/
    ├── package.json
    ├── vite.config.ts          # proxy /api
    ├── tailwind.config.ts
    ├── index.html
    ├── playwright.config.ts
    ├── e2e/                    # Playwright smoke test
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── router.tsx          # định nghĩa route + guard theo vai trò
        ├── api/                # client.ts + 1 file / module (employees.ts, leave.ts...)
        ├── auth/               # AuthContext, useAuth, RequireAuth, RequireRole
        ├── types/              # kiểu dữ liệu khớp API
        ├── components/
        │   ├── layout/         # AppLayout, Sidebar, Header
        │   └── ui/             # Button, Input, Select, Table, Modal, Badge, EmptyState, Pagination, Toast...
        ├── pages/
        │   ├── auth/ dashboard/ employees/ departments/ positions/
        │   ├── attendance/ leave/ salary/ payroll/ reports/ users/ profile/
        │   └── errors/         # 403, 404
        ├── utils/              # format tiền, ngày
        └── test/               # setup RTL
```

### 5.3 Ma trận phân quyền

| Chức năng | ADMIN | HR | EMPLOYEE |
|-----------|:-----:|:--:|:--------:|
| Quản lý tài khoản, đổi vai trò, khóa tài khoản | ✔ | ✘ | ✘ |
| Đặt lại mật khẩu | ✔ (mọi người) | ✔ (chỉ EMPLOYEE) | ✘ |
| Phòng ban, chức vụ (CRUD) | ✔ | ✔ | Xem tên qua hồ sơ của mình |
| Hồ sơ nhân viên (CRUD, nghỉ việc) | ✔ | ✔ | Chỉ xem của mình; sửa phone/address |
| Chấm công: check-in/out bản thân | ✔ nếu gắn nhân viên | ✔ | ✔ |
| Chấm công: xem/sửa của người khác | ✔ | ✔ | ✘ |
| Nghỉ phép: gửi/hủy đơn bản thân | ✔ nếu gắn nhân viên | ✔ | ✔ |
| Nghỉ phép: duyệt/từ chối, sửa số dư | ✔ | ✔ (trừ đơn của chính mình) | ✘ |
| Lương cơ bản, bảng lương | ✔ | ✔ | Chỉ xem phiếu lương đã chốt của mình |
| Báo cáo, xuất CSV | ✔ | ✔ | ✘ |

### 5.4 Mô hình dữ liệu (Prisma, SQLite)

Quy ước: `id` là `Int` tự tăng; mọi bảng có `createdAt`, `updatedAt` (trừ khi ghi khác). Enum lưu dạng `String` + kiểm tra bằng Zod (SQLite trong Prisma không hỗ trợ enum native) — giá trị hợp lệ ghi trong ngoặc.

**User** — tài khoản đăng nhập
- `email` (unique, lowercase), `passwordHash`, `role` (`ADMIN` | `HR` | `EMPLOYEE`), `isActive` (bool, mặc định true)
- `employeeId` (Int?, unique, FK → Employee)
- `failedLoginCount`, `lockedUntil` (DateTime?) — phục vụ giới hạn đăng nhập sai (hoặc giữ trong bộ nhớ; coder chọn, ghi trong README)

**Department** — phòng ban
- `code` (unique, ≤ 20 ký tự), `name` (≤ 100), `description?`
- `managerId` (Int?, FK → Employee)

**Position** — chức vụ
- `code` (unique), `name`, `description?`

**Employee** — hồ sơ nhân viên
- `code` (unique, `NV` + 4 chữ số, tự sinh), `fullName`, `gender` (`MALE` | `FEMALE` | `OTHER`), `dateOfBirth` (date)
- `nationalId?` (unique, CCCD 12 chữ số), `email` (unique), `phone?`, `address?`
- `departmentId` (FK), `positionId` (FK)
- `hireDate` (date), `status` (`ACTIVE` | `TERMINATED`), `terminationDate?` (date)

**Attendance** — chấm công theo ngày
- `employeeId` (FK), `date` (date, theo giờ VN) — unique(`employeeId`, `date`)
- `checkIn` (DateTime?), `checkOut` (DateTime?), `workHours` (Float?)
- `status` (`PRESENT` | `LATE`)
- `note?`, `adjustedById?` (FK → User)

**LeaveType** — loại nghỉ phép
- `code` (unique: `ANNUAL`, `SICK`, `UNPAID`), `name`, `isPaid` (bool), `defaultDaysPerYear` (Int?, null = không giới hạn)

**LeaveBalance** — số dư phép theo năm
- `employeeId`, `leaveTypeId`, `year` — unique(`employeeId`, `leaveTypeId`, `year`)
- `entitledDays` (Float), `usedDays` (Float, mặc định 0)
- Chỉ tạo cho loại có giới hạn (`defaultDaysPerYear` khác null)

**LeaveRequest** — đơn nghỉ phép
- `employeeId`, `leaveTypeId`, `startDate`, `endDate` (date), `days` (Float), `reason`
- `status` (`PENDING` | `APPROVED` | `REJECTED` | `CANCELLED`)
- `reviewerId?` (FK → User), `reviewedAt?`, `reviewNote?`

**Salary** — lương cơ bản (lịch sử, chỉ thêm, không sửa/xóa)
- `employeeId`, `baseSalary` (Int, VND), `allowance` (Int, mặc định 0), `effectiveFrom` (date) — unique(`employeeId`, `effectiveFrom`)
- `note?`, `createdById` (FK → User)

**PayrollPeriod** — kỳ lương tháng
- `month` (unique, chuỗi `YYYY-MM`), `status` (`DRAFT` | `FINALIZED`), `standardDays` (Int), `finalizedAt?`, `finalizedById?`

**PayrollItem** — dòng lương của từng nhân viên trong kỳ
- `periodId` (FK), `employeeId` (FK) — unique(`periodId`, `employeeId`)
- `baseSalary`, `allowance`, `workedDays`, `paidLeaveDays`, `grossPay` (Int), `warning?` (chuỗi)

Quan hệ chính: Department 1–n Employee; Position 1–n Employee; Employee 1–1 User; Employee 1–n Attendance / LeaveRequest / LeaveBalance / Salary / PayrollItem; PayrollPeriod 1–n PayrollItem.

### 5.5 Quy ước API
- Tiền tố `/api`. JSON. Mã HTTP: 200, 201, 204, 400, 401, 403, 404, 409, 429, 500.
- Lỗi: `{ "error": { "code": "VALIDATION_ERROR", "message": "…tiếng Việt…", "details": { "field": "lỗi" } } }`.
- Phân trang: query `page` (mặc định 1), `pageSize` (mặc định 20, tối đa 100) → `{ "data": [...], "total": 123, "page": 1, "pageSize": 20 }`.
- Lỗi 500 không lộ stack trace ra response; ghi log ở server.

### 5.6 API chính

| Method | Đường dẫn | Quyền | Mô tả |
|--------|-----------|-------|-------|
| GET | `/api/health` | công khai | Kiểm tra sống |
| POST | `/api/auth/login` | công khai | Đăng nhập → `{ token, user }` |
| GET | `/api/auth/me` | đã đăng nhập | Thông tin user + employee hiện tại |
| POST | `/api/auth/change-password` | đã đăng nhập | Đổi mật khẩu |
| GET | `/api/users` | ADMIN | Danh sách tài khoản (lọc role, isActive) |
| PATCH | `/api/users/:id` | ADMIN | Đổi `role`, `isActive` |
| POST | `/api/users/:id/reset-password` | ADMIN, HR* | Đặt lại mật khẩu → trả mật khẩu tạm (*HR chỉ với EMPLOYEE) |
| GET/POST | `/api/departments` | ADMIN, HR | Danh sách (kèm số nhân viên) / tạo |
| GET/PATCH/DELETE | `/api/departments/:id` | ADMIN, HR | Chi tiết / sửa / xóa |
| GET/POST | `/api/positions` | ADMIN, HR | Danh sách / tạo |
| PATCH/DELETE | `/api/positions/:id` | ADMIN, HR | Sửa / xóa |
| GET | `/api/employees` | ADMIN, HR | Danh sách: `q`, `departmentId`, `positionId`, `status`, `page`, `pageSize`, `sort` |
| POST | `/api/employees` | ADMIN, HR | Tạo nhân viên + tài khoản → `{ employee, tempPassword }` |
| GET | `/api/employees/:id` | ADMIN, HR | Chi tiết (kèm phòng ban, chức vụ, lương hiện hành, tài khoản) |
| PATCH | `/api/employees/:id` | ADMIN, HR | Sửa hồ sơ |
| POST | `/api/employees/:id/terminate` | ADMIN, HR | Cho nghỉ việc `{ terminationDate }` |
| GET | `/api/me/profile` | đã đăng nhập (có employee) | Hồ sơ của tôi |
| PATCH | `/api/me/profile` | đã đăng nhập (có employee) | Sửa `phone`, `address` |
| GET | `/api/attendance/today` | có employee | Trạng thái chấm công hôm nay của tôi |
| POST | `/api/attendance/check-in` | có employee | Check-in |
| POST | `/api/attendance/check-out` | có employee | Check-out |
| GET | `/api/attendance/me?month=YYYY-MM` | có employee | Lịch sử của tôi + tổng hợp |
| GET | `/api/attendance?date=` hoặc `?month=&employeeId=&departmentId=` | ADMIN, HR | Chấm công của mọi người |
| POST | `/api/attendance` | ADMIN, HR | Thêm bản ghi thủ công |
| PATCH | `/api/attendance/:id` | ADMIN, HR | Sửa giờ vào/ra (bắt buộc `note`) |
| GET | `/api/leave-types` | đã đăng nhập | Danh sách loại phép |
| GET | `/api/leave-balances/me?year=` | có employee | Số dư phép của tôi |
| GET | `/api/leave-balances?year=&employeeId=` | ADMIN, HR | Số dư của mọi người |
| PATCH | `/api/leave-balances/:id` | ADMIN, HR | Sửa `entitledDays` |
| POST | `/api/leave-balances/init` | ADMIN, HR | Khởi tạo số dư cho năm `{ year }` (idempotent) |
| GET | `/api/leave-requests/me` | có employee | Đơn của tôi |
| POST | `/api/leave-requests` | có employee | Gửi đơn |
| POST | `/api/leave-requests/:id/cancel` | chủ đơn | Hủy đơn |
| GET | `/api/leave-requests?status=&employeeId=&from=&to=` | ADMIN, HR | Danh sách đơn |
| POST | `/api/leave-requests/:id/approve` | ADMIN, HR | Duyệt |
| POST | `/api/leave-requests/:id/reject` | ADMIN, HR | Từ chối `{ reviewNote }` |
| GET | `/api/employees/:id/salaries` | ADMIN, HR | Lịch sử lương |
| POST | `/api/employees/:id/salaries` | ADMIN, HR | Thêm mức lương mới |
| GET | `/api/payroll/:month` | ADMIN, HR | Bảng lương tháng (404 nếu chưa tính) |
| POST | `/api/payroll/:month/calculate` | ADMIN, HR | Tính/tính lại (409 nếu đã chốt) |
| POST | `/api/payroll/:month/finalize` | ADMIN, HR | Chốt |
| GET | `/api/payroll/me` | có employee | Phiếu lương đã chốt của tôi |
| GET | `/api/reports/headcount?from=&to=` | ADMIN, HR | Báo cáo nhân sự |
| GET | `/api/reports/attendance?month=` | ADMIN, HR | Báo cáo chấm công |
| GET | `/api/reports/leave?year=` | ADMIN, HR | Báo cáo nghỉ phép |
| GET | `/api/reports/payroll?month=` | ADMIN, HR | Báo cáo lương |
| (mọi báo cáo) | thêm `&format=csv` | ADMIN, HR | Trả file CSV |
| GET | `/api/dashboard` | đã đăng nhập | Số liệu tổng quan theo vai trò |

"có employee" = tài khoản đã gắn với hồ sơ nhân viên; nếu không (ví dụ Admin thuần), trả 403 "Tài khoản chưa gắn hồ sơ nhân viên".

### 5.7 Màn hình frontend (danh sách route — chi tiết do UI-SPEC định nghĩa)

| Route | Vai trò | Nội dung |
|-------|---------|----------|
| `/login` | công khai | Đăng nhập |
| `/` | tất cả | Tổng quan theo vai trò |
| `/profile` | có employee | Hồ sơ của tôi + đổi mật khẩu |
| `/attendance/me` | có employee | Chấm công của tôi |
| `/leave/me` | có employee | Đơn phép & số dư của tôi |
| `/payslips` | có employee | Phiếu lương của tôi |
| `/employees`, `/employees/new`, `/employees/:id`, `/employees/:id/edit` | ADMIN, HR | Nhân viên |
| `/departments`, `/positions` | ADMIN, HR | Phòng ban, chức vụ |
| `/attendance` | ADMIN, HR | Chấm công toàn công ty |
| `/leave/requests`, `/leave/balances` | ADMIN, HR | Duyệt đơn, số dư phép |
| `/payroll` | ADMIN, HR | Bảng lương tháng |
| `/reports` | ADMIN, HR | Báo cáo |
| `/users` | ADMIN | Tài khoản & vai trò |
| `/403`, `*` (404) | — | Trang lỗi |

---

## 6. Danh sách task

Quy ước:
- Mỗi task một phiên làm việc của agent; chỉ sửa các file liệt kê (và file test tương ứng). Coder đánh dấu `[x]` khi xong và tiêu chí "Xong khi" đều đạt.
- Mọi task BACKEND phải kèm test Vitest + Supertest trong `backend/tests/` cho tiêu chí của task; `npm test -w backend` phải xanh trước khi đánh dấu xong.
- Task [FRONTEND] chỉ bắt đầu khi task [UI-DESIGN] tương ứng (ghi trong "Phụ thuộc") đã xong — `docs/UI-SPEC.md` có mục tương ứng.
- Task [UI-DESIGN] do `ui-ux-designer` thực hiện, chỉ ghi vào `docs/UI-SPEC.md` (và `docs/mockups/` nếu cần); có thể làm song song với nhóm BACKEND sau khi PLAN được duyệt.

### 6.1 [BACKEND]

- [ ] B01 — Khởi tạo monorepo và dự án backend
  Phụ thuộc: — | Agent: coder | File: `package.json` (gốc, workspaces), `backend/package.json`, `backend/tsconfig.json`, `backend/vitest.config.ts`, `backend/.env.example`, `backend/src/{app,server,config}.ts`, `backend/src/middleware/errorHandler.ts`, `backend/src/lib/errors.ts`, `.gitignore`
  Xong khi: `npm install` ở gốc chạy được; `npm run dev -w backend` khởi động cổng 4000; `GET /api/health` trả 200 `{status:"ok"}`; route không tồn tại trả 404 đúng định dạng lỗi (5.5); thiếu `JWT_SECRET` thì server thoát với thông báo rõ; 1 test Supertest cho health chạy xanh; `.gitignore` loại `node_modules`, `.env`, `*.db`.

- [ ] B02 — Prisma schema, migration và seed
  Phụ thuộc: B01 | Agent: coder | File: `backend/prisma/schema.prisma`, `backend/prisma/seed.ts`, `backend/src/lib/prisma.ts`, `backend/tests/helpers.ts`
  Xong khi: schema có đủ 11 model ở mục 5.4 với unique/FK đúng; `npx prisma migrate dev` tạo DB; `npm run seed -w backend` tạo dữ liệu theo A6 và chạy lại lần 2 không lỗi (idempotent); `tests/helpers.ts` có hàm reset DB test và tạo user + token theo vai trò; test kiểm tra seed tạo đủ 3 vai trò.

- [ ] B03 — Xác thực: đăng nhập, JWT, /me, đổi mật khẩu
  Phụ thuộc: B02 | Agent: coder | File: `backend/src/modules/auth/*`, `backend/src/middleware/auth.ts`, `backend/src/middleware/validate.ts`
  Xong khi: test bao phủ toàn bộ tiêu chí US-01 (200, 401 cùng thông báo, 403 tài khoản khóa, 429 sau 5 lần sai) và phần đổi mật khẩu của US-03; token hết hạn/sai chữ ký → 401; response không bao giờ chứa `passwordHash`.

- [ ] B04 — Phân quyền (RBAC) và quản lý tài khoản
  Phụ thuộc: B03 | Agent: coder | File: `backend/src/middleware/rbac.ts`, `backend/src/modules/users/*`
  Xong khi: có `requireRole(...)` và `requireEmployee` dùng lại được; test US-02 (401 không token, 403 sai vai trò), US-04 (Admin đổi vai trò, khóa; tự khóa/tự hạ → 400; HR → 403) và phần đặt lại mật khẩu của US-03 (HR đặt lại cho ADMIN → 403).

- [ ] B05 — API phòng ban và chức vụ
  Phụ thuộc: B04 | Agent: coder | File: `backend/src/modules/departments/*`, `backend/src/modules/positions/*`
  Xong khi: test US-05, US-06: tạo 201, mã trùng 409, thiếu trường 400, xóa khi còn nhân viên ACTIVE 409, trưởng phòng không hợp lệ 400, EMPLOYEE gọi → 403; danh sách phòng ban có `employeeCount`.

- [ ] B06 — API hồ sơ nhân viên và hồ sơ của tôi
  Phụ thuộc: B05 | Agent: coder | File: `backend/src/modules/employees/*`, `backend/src/modules/me/*`, `backend/src/lib/pagination.ts`
  Xong khi: test US-07 (mã `NV0001` tăng dần, tạo tài khoản + `tempPassword`, tạo số dư phép, 409 email/CCCD trùng, 400 theo trường), US-08 (tìm không phân biệt hoa thường, lọc, phân trang, mặc định ACTIVE, `pageSize` > 100 bị giới hạn 100), US-09 (sửa, nghỉ việc → khóa tài khoản + hủy đơn PENDING, ngày sai 400), US-10 (sửa phone/address 200, trường cấm 400, xem người khác 403). Lưu ý: hủy đơn PENDING khi nghỉ việc chỉ cần cập nhật bảng LeaveRequest (model đã có từ B02).

- [ ] B07 — API chấm công
  Phụ thuộc: B06 | Agent: coder | File: `backend/src/modules/attendance/*`, `backend/src/lib/workdays.ts`
  Xong khi: test US-11 (PRESENT/LATE theo `WORK_START`, check-in đôi 409, check-out khi chưa check-in 400, check-out đôi 409, công thức giờ làm trừ nghỉ trưa), US-12 (lịch sử tháng + tổng), US-13 (HR thêm/sửa, giờ ra ≤ giờ vào 400, trùng 409, bắt buộc note, tính lại giờ/trạng thái). Thời gian "hiện tại" phải giả lập được trong test (inject clock hoặc `vi.useFakeTimers`); có unit test cho `workdays.ts` (đếm ngày thứ 2–6, ranh giới múi giờ VN lúc 00:30 và 23:30). Phần khóa tháng đã chốt lương làm ở B11.

- [ ] B08 — API loại phép và số dư phép
  Phụ thuộc: B06 | Agent: coder | File: `backend/src/modules/leave/leaveTypes.*`, `backend/src/modules/leave/leaveBalances.*`
  Xong khi: test US-17 (sửa `entitledDays` < `usedDays` → 400; `init` cho năm tạo đủ số dư cho nhân viên ACTIVE và gọi 2 lần không tạo trùng); EMPLOYEE chỉ xem được số dư của mình; `remaining = entitledDays − usedDays − tổng ngày các đơn PENDING` được trả kèm.

- [ ] B09 — API đơn nghỉ phép (gửi, hủy, duyệt, từ chối)
  Phụ thuộc: B08 | Agent: coder | File: `backend/src/modules/leave/leaveRequests.*`
  Xong khi: test toàn bộ tiêu chí US-14 (tính số ngày bỏ T7/CN, 0 ngày 400, ngày quá khứ 400, trùng 409, không đủ phép 400, qua năm 400), US-15 (hủy PENDING, hủy APPROVED tương lai hoàn ngày, các trường hợp 409/403), US-16 (duyệt cộng `usedDays` trong transaction, từ chối bắt buộc lý do ≥ 5 ký tự, đơn không còn PENDING 409, HR tự duyệt 403).

- [ ] B10 — API lương cơ bản
  Phụ thuộc: B06 | Agent: coder | File: `backend/src/modules/salary/*`
  Xong khi: test US-18 (tạo bản ghi mới không ghi đè, lương hiện hành đúng theo `effectiveFrom`, trùng ngày 409, số âm/thập phân/chữ 400, EMPLOYEE → 403); `GET /api/employees/:id` (B06) trả thêm `currentSalary`.

- [ ] B11 — API bảng lương tháng
  Phụ thuộc: B07, B09, B10 | Agent: coder | File: `backend/src/modules/payroll/*`, sửa nhỏ `backend/src/modules/attendance/service.ts` (khóa tháng đã chốt)
  Xong khi: test US-19 với bộ dữ liệu cố định cho từng thành phần công thức (`standardDays`, `workedDays` bỏ ngày thiếu check-out, `paidLeaveDays` không cộng trùng ngày có chấm công và bỏ phép không lương, `min(...)`, làm tròn, dùng lương hiện hành ngày cuối tháng), nhân viên chưa có lương → cảnh báo + 0, tháng tương lai 400, tính lại sau chốt 409, sửa chấm công tháng đã chốt 409 (US-13); US-20 (EMPLOYEE chỉ thấy tháng FINALIZED của mình); tính 500 nhân viên ≤ 5 giây.

- [ ] B12 — API báo cáo, xuất CSV và dashboard
  Phụ thuộc: B11 | Agent: coder | File: `backend/src/modules/reports/*`, `backend/src/modules/dashboard/*`, `backend/src/lib/csv.ts`
  Xong khi: test US-21 (4 báo cáo trả số liệu đúng với dữ liệu test cố định; `format=csv` trả `Content-Type: text/csv; charset=utf-8`, có BOM `﻿`, `Content-Disposition` đúng tên file; dữ liệu rỗng chỉ có header; giá trị chứa dấu phẩy/ngoặc kép được escape; EMPLOYEE → 403) và US-22 (số liệu dashboard cho EMPLOYEE và HR).

- [ ] B13 — Tài liệu API, seed mở rộng và kiểm tra hiệu năng backend
  Phụ thuộc: B12 | Agent: coder | File: `docs/API.md`, `backend/prisma/seed.ts` (thêm chế độ `SEED_LARGE=1`), `backend/tests/perf.test.ts`, `README.md`
  Xong khi: `docs/API.md` liệt kê mọi endpoint ở 5.6 kèm ví dụ request/response và mã lỗi; `SEED_LARGE=1 npm run seed -w backend` tạo 500 nhân viên × 12 tháng chấm công; test hiệu năng (có thể bỏ qua mặc định, chạy bằng `npm run test:perf -w backend`) xác nhận danh sách nhân viên và báo cáo chấm công ≤ 500 ms; README có mục "Chạy backend"; toàn bộ `npm test -w backend` và `npm run lint -w backend` xanh.

### 6.2 [UI-DESIGN]
Tất cả do `ui-ux-designer`, ghi vào `docs/UI-SPEC.md`. Mỗi màn hình phải mô tả: bố cục, thành phần, dữ liệu hiển thị (map tới trường API ở 5.6), hành động, validate, và đủ các trạng thái **đang tải / rỗng / lỗi / không có quyền / thành công**, cùng hành vi ở 375px với màn hình của nhân viên.

- [ ] U01 — Design system và khung ứng dụng
  Phụ thuộc: PLAN được duyệt | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` (mục "Design tokens", "Thành phần dùng chung", "Layout")
  Xong khi: có bảng token (màu chính/phụ/trạng thái, font, cỡ chữ, khoảng cách, bo góc) ánh xạ được sang `tailwind.config`; đặc tả các component dùng chung (Button, Input, Select, DatePicker dùng `input type=date`, Table, Pagination, Modal xác nhận, Badge trạng thái, Toast, EmptyState, Skeleton); layout có sidebar với danh sách menu theo từng vai trò (khớp 5.7), header hiển thị tên + vai trò + đăng xuất; layout di động (sidebar thu thành menu); độ tương phản chữ ≥ 4.5:1; định dạng tiền và ngày theo A4, A7.

- [ ] U02 — Màn hình đăng nhập, tổng quan, hồ sơ của tôi, trang lỗi, tài khoản
  Phụ thuộc: U01 | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` (mục tương ứng)
  Xong khi: đặc tả `/login` (lỗi trường, lỗi 401/403/429 hiển thị thông báo gì), `/` cho EMPLOYEE và HR/ADMIN (US-22), `/profile` (sửa phone/address, đổi mật khẩu với quy tắc mật khẩu), `/users` (bảng tài khoản, đổi vai trò, khóa/mở, đặt lại mật khẩu và hiển thị mật khẩu tạm 1 lần), `/403`, `/404`; hành vi khi token hết hạn.

- [ ] U03 — Màn hình nhân viên, phòng ban, chức vụ
  Phụ thuộc: U01 | Agent: ui-ux-designer | File: `docs/UI-SPEC.md`
  Xong khi: đặc tả danh sách nhân viên (ô tìm kiếm có debounce 300 ms, bộ lọc, phân trang, cột hiển thị, trạng thái rỗng/không có kết quả), form thêm/sửa (thứ tự trường, trường bắt buộc, thông báo lỗi tiếng Việt cho từng quy tắc của US-07), modal hiển thị mật khẩu tạm sau khi tạo, trang chi tiết (tab: Thông tin, Chấm công, Nghỉ phép, Lương), luồng cho nghỉ việc có modal xác nhận; trang phòng ban và chức vụ (bảng + modal thêm/sửa, thông báo lỗi khi xóa bị 409).

- [ ] U04 — Màn hình chấm công và nghỉ phép
  Phụ thuộc: U01 | Agent: ui-ux-designer | File: `docs/UI-SPEC.md`
  Xong khi: đặc tả `/attendance/me` (nút check-in/out lớn, trạng thái hôm nay, bảng tháng + tổng, 375px), `/attendance` (HR: chọn ngày/tháng, lọc phòng ban, modal sửa bản ghi bắt buộc ghi chú, ô bị khóa khi tháng đã chốt), `/leave/me` (thẻ số dư, form gửi đơn hiển thị số ngày tính được trước khi gửi, danh sách đơn + nút hủy theo điều kiện US-15), `/leave/requests` (hàng chờ duyệt, modal từ chối bắt buộc lý do, xử lý 409), `/leave/balances` (bảng sửa `entitledDays`, nút khởi tạo năm).

- [ ] U05 — Màn hình lương, bảng lương, phiếu lương, báo cáo
  Phụ thuộc: U01 | Agent: ui-ux-designer | File: `docs/UI-SPEC.md`
  Xong khi: đặc tả tab Lương trong chi tiết nhân viên (lịch sử + form thêm mức lương), `/payroll` (chọn tháng, nút Tính lương / Chốt có modal xác nhận, bảng có cảnh báo dòng thiếu lương, tổng cuối bảng, trạng thái DRAFT/FINALIZED), `/payslips` (danh sách tháng + chi tiết phiếu lương, 375px), `/reports` (4 tab báo cáo, bộ lọc thời gian, nút Xuất CSV, trạng thái rỗng).

### 6.3 [FRONTEND]
Mọi task FRONTEND: dùng component trong `src/components/ui` (tạo ở F01/F03), gọi API qua `src/api/*` + TanStack Query, có test RTL cho logic chính (validate form, hiển thị theo quyền, trạng thái rỗng/lỗi). `npm test -w frontend` và `npm run build -w frontend` phải xanh trước khi đánh dấu xong.

- [ ] F01 — Khởi tạo dự án frontend và component UI cơ bản
  Phụ thuộc: B01, U01 | Agent: coder | File: `frontend/package.json`, `frontend/vite.config.ts`, `frontend/tailwind.config.ts`, `frontend/index.html`, `frontend/src/{main,App}.tsx`, `frontend/src/api/client.ts`, `frontend/src/utils/format.ts`, `frontend/src/components/ui/*`, `frontend/src/test/setup.ts`, cập nhật `package.json` gốc (script `dev` chạy cả 2 bằng `concurrently`)
  Xong khi: `npm run dev` ở gốc mở được frontend (5173) và backend (4000); proxy `/api/health` hoạt động; token Tailwind khớp U01; `client.ts` tự gắn Bearer token, chuyển lỗi về dạng `{code,message,details}`, khi nhận 401 thì phát sự kiện đăng xuất; `format.ts` có `formatVND`, `formatDate` kèm unit test; các component dùng chung theo U01 có ít nhất 1 test render mỗi cái.

- [ ] F02 — Xác thực, guard theo vai trò, layout ứng dụng
  Phụ thuộc: F01, B04, U02 | Agent: coder | File: `frontend/src/auth/*`, `frontend/src/router.tsx`, `frontend/src/components/layout/*`, `frontend/src/pages/auth/LoginPage.tsx`, `frontend/src/pages/errors/*`
  Xong khi: đăng nhập đúng chuyển về `/`; sai hiển thị thông báo theo U02 cho 401/403/429; validate form trước khi gọi API; token lưu `localStorage` và khôi phục khi tải lại trang (gọi `/api/auth/me`); 401 từ bất kỳ API nào → đăng xuất và về `/login`; EMPLOYEE vào route HR → trang 403; sidebar chỉ hiện menu đúng vai trò; test RTL cho guard và menu theo 3 vai trò.

- [ ] F03 — Trang tổng quan, hồ sơ của tôi, quản lý tài khoản
  Phụ thuộc: F02, B06, B12, U02 | Agent: coder | File: `frontend/src/pages/dashboard/*`, `frontend/src/pages/profile/*`, `frontend/src/pages/users/*`, `frontend/src/api/{dashboard,me,users,auth}.ts`
  Xong khi: dashboard hiển thị đúng số liệu theo vai trò (US-22), thẻ "đơn chờ duyệt" dẫn tới `/leave/requests`; `/profile` sửa phone/address và đổi mật khẩu với validate theo US-03; `/users` (ADMIN) đổi vai trò, khóa/mở, đặt lại mật khẩu hiển thị mật khẩu tạm 1 lần; lỗi 400 "tự thay đổi chính mình" hiển thị thông báo.

- [ ] F04 — Trang phòng ban và chức vụ
  Phụ thuộc: F02, B05, U03 | Agent: coder | File: `frontend/src/pages/departments/*`, `frontend/src/pages/positions/*`, `frontend/src/api/{departments,positions}.ts`
  Xong khi: thêm/sửa/xóa hoạt động; lỗi 409 (mã trùng, còn nhân viên) hiển thị đúng thông báo; trạng thái rỗng có nút "Thêm"; modal xác nhận trước khi xóa.

- [ ] F05 — Danh sách nhân viên
  Phụ thuộc: F04, B06, U03 | Agent: coder | File: `frontend/src/pages/employees/EmployeeListPage.tsx`, `frontend/src/api/employees.ts`, `frontend/src/types/*`
  Xong khi: tìm kiếm debounce 300 ms, lọc phòng ban/chức vụ/trạng thái, phân trang; tham số lọc phản ánh trên URL (tải lại trang giữ bộ lọc); trạng thái đang tải/rỗng/không có kết quả/lỗi theo U03.

- [ ] F06 — Thêm/sửa/chi tiết nhân viên và cho nghỉ việc
  Phụ thuộc: F05, B10, U03, U05 | Agent: coder | File: `frontend/src/pages/employees/{EmployeeFormPage,EmployeeDetailPage}.tsx`, `frontend/src/pages/employees/components/*`, `frontend/src/api/salary.ts`
  Xong khi: form validate client đúng quy tắc US-07 và hiển thị lỗi 400/409 từ server tại trường tương ứng; tạo xong hiện modal mật khẩu tạm; trang chi tiết có các tab theo U03 (tab Chấm công/Nghỉ phép có thể chỉ hiển thị dữ liệu đọc từ API B07/B09 theo `employeeId`), tab Lương có lịch sử + form thêm mức lương (US-18); cho nghỉ việc có modal xác nhận và cập nhật trạng thái.

- [ ] F07 — Chấm công (nhân viên và HR)
  Phụ thuộc: F02, B07, U04 | Agent: coder | File: `frontend/src/pages/attendance/*`, `frontend/src/api/attendance.ts`
  Xong khi: `/attendance/me` check-in/out cập nhật ngay trạng thái, nút bị vô hiệu khi đang gửi, lỗi mạng/409 hiển thị và cho thử lại, bảng tháng + tổng, hiển thị đúng ở 375px; `/attendance` HR lọc theo ngày/tháng/phòng ban, sửa/thêm bản ghi bắt buộc ghi chú, lỗi 409 tháng đã chốt hiển thị thông báo; dashboard EMPLOYEE (F03) dùng chung component nút check-in/out.

- [ ] F08 — Nghỉ phép (nhân viên và HR)
  Phụ thuộc: F02, B09, U04 | Agent: coder | File: `frontend/src/pages/leave/*`, `frontend/src/api/leave.ts`
  Xong khi: `/leave/me` hiển thị số dư, form gửi đơn tính trước số ngày (bỏ T7/CN) và chặn khoảng sai, lỗi 400/409 từ server hiển thị rõ, nút hủy chỉ hiện khi đơn hủy được (US-15); `/leave/requests` duyệt/từ chối (lý do ≥ 5 ký tự), 409 → thông báo + tải lại danh sách; `/leave/balances` sửa `entitledDays` và khởi tạo năm.

- [ ] F09 — Bảng lương và phiếu lương
  Phụ thuộc: F02, B11, U05 | Agent: coder | File: `frontend/src/pages/payroll/*`, `frontend/src/pages/payslips/*`, `frontend/src/api/payroll.ts`
  Xong khi: `/payroll` chọn tháng, Tính lương, Chốt (modal xác nhận), hiển thị cảnh báo dòng thiếu lương và tổng; sau chốt các nút tính lại bị ẩn/khóa; `/payslips` chỉ liệt kê tháng đã chốt, chi tiết phiếu lương đúng các trường US-20, hiển thị đúng ở 375px.

- [ ] F10 — Báo cáo và xuất CSV
  Phụ thuộc: F02, B12, U05 | Agent: coder | File: `frontend/src/pages/reports/*`, `frontend/src/api/reports.ts`
  Xong khi: 4 tab báo cáo với bộ lọc theo US-21; nút Xuất CSV tải file đúng tên (dùng fetch có Bearer token rồi tạo Blob, không mở link trần làm mất token); trạng thái rỗng/lỗi.

- [ ] F11 — Kiểm thử E2E, rà soát cuối và hướng dẫn chạy
  Phụ thuộc: F03, F06, F07, F08, F09, F10, B13 | Agent: coder (sau đó tester review theo quy trình) | File: `frontend/playwright.config.ts`, `frontend/e2e/*.spec.ts`, `README.md`
  Xong khi: Playwright chạy trên DB seed các kịch bản: (1) HR đăng nhập → tạo nhân viên → đăng nhập bằng tài khoản mới với mật khẩu tạm; (2) nhân viên check-in → check-out; (3) nhân viên gửi đơn phép → HR duyệt → số dư giảm; (4) HR tính & chốt lương tháng → nhân viên xem phiếu lương; (5) EMPLOYEE vào `/employees` thấy trang 403; (6) HR xuất CSV báo cáo chấm công. README có: yêu cầu môi trường, các lệnh `npm install`, `npm run dev`, `npm test`, `npm run e2e`, tài khoản seed. Tất cả lệnh test/lint/build ở cả hai workspace đều xanh.

---

## 7. Thứ tự thực hiện đề xuất

```
B01 → B02 → B03 → B04 → B05 → B06 ─┬→ B07 ─────────┐
                                   ├→ B08 → B09 ───┼→ B11 → B12 → B13
                                   └→ B10 ─────────┘
U01 → (U02, U03, U04, U05 song song)          [bắt đầu ngay sau khi PLAN được duyệt]
F01 (cần B01, U01) → F02 (cần B04, U02) → F04 → F05 → F06
                                        → F07, F08, F09, F10, F03 (khi backend tương ứng xong)
Tất cả → F11 → tester (docs/REVIEW.md)
```
Thứ tự tuần tự an toàn cho một coder: B01, B02, B03, B04, B05, B06, B07, B08, B09, B10, B11, B12, B13, F01, F02, F04, F05, F06, F07, F08, F09, F10, F03, F11 (UI-DESIGN chạy song song bởi ui-ux-designer, phải xong U01 trước F01, U02 trước F02...). Không có phụ thuộc vòng.

---

## 8. Định nghĩa "Hoàn thành" (Definition of Done) cho toàn dự án
- Mọi task ở mục 6 được đánh dấu `[x]`.
- `npm test`, `npm run lint`, `npm run build` ở thư mục gốc đều thành công; `npm run e2e` qua 6 kịch bản ở F11.
- `docs/REVIEW.md` không còn lỗi mức Critical/High.
- Không có secret thật trong repo (chỉ `.env.example`).

---

## 9. Ánh xạ story → task (bao phủ tiêu chí nghiệm thu)

| Story | Backend | UI-Design | Frontend |
|-------|---------|-----------|----------|
| US-01 Đăng nhập | B03 | U02 | F02, F11 |
| US-02 Bảo vệ truy cập | B04 | U01, U02 | F02, F11 |
| US-03 Đổi/đặt lại mật khẩu | B03, B04 | U02 | F03 |
| US-04 Tài khoản & vai trò | B04 | U02 | F03 |
| US-05 Phòng ban | B05 | U03 | F04 |
| US-06 Chức vụ | B05 | U03 | F04 |
| US-07 Thêm nhân viên | B06 | U03 | F06, F11 |
| US-08 Danh sách nhân viên | B06, B13 | U03 | F05 |
| US-09 Sửa & nghỉ việc | B06 | U03 | F06 |
| US-10 Hồ sơ của tôi | B06 | U02 | F03 |
| US-11 Check-in/out | B07 | U04 | F07, F11 |
| US-12 Lịch sử chấm công | B07 | U04 | F07 |
| US-13 HR chấm công | B07, B11 | U04 | F07 |
| US-14 Gửi đơn phép | B09 | U04 | F08, F11 |
| US-15 Hủy đơn | B09 | U04 | F08 |
| US-16 Duyệt đơn | B09 | U04 | F08, F11 |
| US-17 Số dư phép | B08 | U04 | F08 |
| US-18 Lương cơ bản | B10 | U05 | F06 |
| US-19 Bảng lương tháng | B11 | U05 | F09, F11 |
| US-20 Phiếu lương | B11 | U05 | F09, F11 |
| US-21 Báo cáo | B12, B13 | U05 | F10, F11 |
| US-22 Tổng quan | B12 | U02 | F03, F07 |
| Phi chức năng (hiệu năng, bảo mật) | B01, B03, B13 | U01 | F11 |
