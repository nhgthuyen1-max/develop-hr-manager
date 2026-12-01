# Kế hoạch dự án — Phân hệ "Lưu trữ, quản lý và khai thác thông tin nhân sự"

> Phiên bản: 3.0 (viết lại, thay bản 2.0) — Ngày: 2026-12-01 — Người lập: planner
> Thay đổi lớn so với 2.0: (1) **chức năng động** do ADMIN khai báo trên giao diện (bỏ registry/route sinh từ file code, bỏ Prisma); (2) chỉ 2 vai trò ADMIN/USER; (3) triển khai **1 máy chủ Windows trong LAN**, chạy như Windows service, 1 tiến trình Node phục vụ cả API và frontend.
> Repo hiện chưa có code (chỉ `README.md`, `CLAUDE.md`, `docs/`, `.claude/`).

---

## 0. Câu hỏi mở (ngắn — đang dùng giả định, không chặn công việc)

| # | Câu hỏi | Giả định đang dùng |
|---|---------|--------------------|
| Q1 | Danh mục của bảng thông tin chung (dân tộc, chức vụ, loại nhân viên…) dùng 1 bảng danh mục dùng chung phân loại theo `type`? | Có. Đơn vị và Khoa/phòng là bảng riêng (khoa thuộc đơn vị). Danh mục của chức năng động là bảng riêng theo chức năng |
| Q2 | ADMIN có được xóa hồ sơ nhân sự không? | Có, xóa mềm + xác nhận 2 lần. Nghiệp vụ thường dùng `status=LEFT` (nghỉ việc) thay cho xóa |
| Q3 | Có cần HTTPS trong LAN? | Không bắt buộc giai đoạn 1 (HTTP trong LAN); tài liệu cài đặt nêu cách bật HTTPS tự ký nếu cần |
| Q4 | Bản sao lưu cần chép sang ổ/NAS khác? | Sao lưu tự động vào `DATA_DIR\backups`; cấu hình được `BACKUP_DIR` trỏ ổ khác/đường dẫn mạng |
| Q5 | Có nhập dữ liệu từ Excel/hệ thống cũ? | Không ở giai đoạn 1 |
| Q6 | Mã CBVC bắt buộc, duy nhất? | Bắt buộc, duy nhất, ≤ 20 ký tự. Mã 2 tùy chọn, không duy nhất |

---

## 1. Mục tiêu

**Ai dùng:** cán bộ phòng Tổ chức cán bộ (USER) và quản trị viên (ADMIN) của một đơn vị y tế ~3.000 nhân sự, truy cập bằng trình duyệt trong mạng LAN, không cần Internet.
**Để làm gì:** lưu trữ tập trung hồ sơ nhân sự (thông tin chung cố định + các **chức năng động** như trình độ chuyên môn, khen thưởng, gia đình… do ADMIN tự thiết kế trường), khai thác (tìm kiếm không dấu, lọc, xuất Excel, thống kê) và truy vết thay đổi.
**Thành công khi:**
- ADMIN tạo được một chức năng mới có 5 trường (gồm 1 trường danh mục) và USER nhập được bản ghi trong ≤ 10 phút, **không cần lập trình viên**, không khởi động lại dịch vụ.
- Danh sách/tìm kiếm trên 3.000 nhân sự: API p95 ≤ 300 ms, trang hiển thị xong ≤ 1 s trong LAN, với 30 người dùng đồng thời.
- Cán bộ IT cài đặt trên Windows Server sạch (đã có Node 20) theo `docs/INSTALL-WINDOWS.md` trong ≤ 30 phút; dịch vụ tự chạy lại sau khi khởi động lại máy; có sao lưu tự động hằng ngày.
- Mọi thao tác ghi bị backend chặn (403) nếu sai vai trò; mọi thao tác xóa cần 2 bước xác nhận và được ghi nhật ký.

---

## 2. Phạm vi

### 2.1 Trong phạm vi
1. Đăng nhập bằng tên đăng nhập/mật khẩu (bcrypt + phiên cookie); vai trò `ADMIN`, `USER`; ADMIN quản lý tài khoản.
2. Danh mục của thông tin chung: Đơn vị, Khoa/phòng, danh mục dùng chung (`lookup_items`) — ADMIN thêm/sửa/ẩn/xóa mềm.
3. Bảng thông tin chung (`employees`, cột cố định mục 5.4.2): xem/thêm/sửa (USER, ADMIN), ảnh đại diện, đánh dấu nghỉ việc; xóa mềm (ADMIN).
4. **Chức năng động:** ADMIN tạo/sửa/xóa chức năng, khai báo trường (tên, kiểu, bắt buộc, thứ tự, cho phép lọc, hiện ở bảng), danh mục riêng của chức năng; mỗi nhân sự có nhiều bản ghi/chức năng, nội dung lưu JSON, validate ở backend; giao diện tab/bảng/form tự dựng. Seed sẵn 9 chức năng mặc định.
5. Tệp đính kèm (trường kiểu `file`) và ảnh, lưu trên ổ đĩa máy chủ.
6. Xóa (chức năng, trường, danh mục, mục danh mục, bản ghi, hồ sơ): chỉ ADMIN, xác nhận 2 lần, xóa mềm, có "Thùng rác" khôi phục.
7. Khai thác: tìm không dấu, lọc (cột cố định + trường "cho phép lọc" của chức năng), phân trang, xem hồ sơ, xuất Excel theo bộ lọc, thống kê theo khoa/phòng, loại nhân viên, giới tính, nhóm tuổi.
8. Nhật ký thay đổi (audit) mọi thao tác ghi; ADMIN xem.
9. Đóng gói & cài đặt Windows service, cấu hình cổng/IP LAN, sao lưu/khôi phục; hướng dẫn cài đặt và hướng dẫn ADMIN.

### 2.2 Ngoài phạm vi
- Chấm công, nghỉ phép, lương, hợp đồng, tuyển dụng, đào tạo, đánh giá; báo cáo theo mẫu Bộ (2C…); in lý lịch.
- Nhập Excel hàng loạt; nhân viên tự phục vụ; SSO/AD; quên mật khẩu qua email; thông báo.
- Phân quyền theo đơn vị/khoa hoặc theo từng chức năng; vai trò khác ngoài ADMIN/USER.
- Thống kê/biểu đồ tùy biến trên trường bất kỳ của chức năng động (chỉ có thống kê theo trường danh mục "cho phép lọc", xem 5.6).
- Đổi **kiểu** của trường đã có dữ liệu; công thức/trường tính toán; quan hệ giữa các chức năng.
- Nhiều máy chủ, cân bằng tải, Docker, cloud, ứng dụng di động, đa ngôn ngữ.

---

## 3. User stories & tiêu chí nghiệm thu

**US-01 Đăng nhập.** Là người dùng, tôi muốn đăng nhập để dùng đúng chức năng theo vai trò.
- Given đúng thông tin, tài khoản hoạt động → 200, đặt cookie phiên `hrsid` (HttpOnly, SameSite=Strict), hết hạn sau 8 giờ không hoạt động.
- Given sai → 401 "Tên đăng nhập hoặc mật khẩu không đúng" (không nói sai trường nào); sai 5 lần/15 phút cùng tên → 429 khóa tạm 15 phút. Tài khoản bị khóa → 403.
- Given chưa đăng nhập/phiên hết hạn → API 401, frontend về `/login`. Given USER gọi API quản trị (chức năng, trường, danh mục, tài khoản, nhật ký, xóa, sao lưu) → 403.

**US-02 Quản lý tài khoản.** Là ADMIN, tôi muốn tạo tài khoản, đổi vai trò, khóa/mở, đặt lại mật khẩu.
- Mật khẩu ≥ 8 ký tự có chữ và số, nếu không → 400; tên đăng nhập trùng → 409. ADMIN tự khóa/tự hạ quyền mình, hoặc khóa ADMIN hoạt động cuối cùng → 400. Đặt lại mật khẩu → mọi phiên cũ của tài khoản đó bị hủy.

**US-03 Danh mục thông tin chung.** Là ADMIN, tôi muốn quản lý đơn vị, khoa/phòng, danh mục dùng chung để USER chọn từ danh sách.
- Mã mới → 201; mã trùng trong cùng danh mục → 409; thiếu mã/tên → 400. Ẩn (`isActive=false`) → không hiện trong dropdown nhập mới, hồ sơ cũ vẫn hiện tên.
- Xóa mục đang được N hồ sơ dùng → bước 1 hiển thị "Đang được N hồ sơ sử dụng"; sau xác nhận 2 lần → xóa mềm, hồ sơ cũ hiện tên kèm "(đã xóa)". Xóa đơn vị còn khoa/phòng chưa xóa → 409.

**US-04 Thêm/sửa thông tin chung.** Là USER, tôi muốn nhập/sửa thông tin chung của nhân sự.
- Hợp lệ → 201/200. Bắt buộc: họ tên, mã CBVC, giới tính, ngày sinh, đơn vị, khoa/phòng, loại nhân viên.
- Mã CBVC trùng / số CCCD trùng → 409 chỉ rõ trường. Ngày sinh tương lai hoặc tuổi < 18; ngày làm chính thức < ngày vào làm; email sai; điện thoại không phải 10 số bắt đầu 0; CCCD không phải 9/12 số; khoa không thuộc đơn vị; id danh mục không tồn tại/sai `type`/đã ẩn (khi đổi giá trị) → 400 lỗi theo trường.
- Hai người sửa cùng hồ sơ: lưu với `version` cũ → 409 "Hồ sơ đã được người khác cập nhật, vui lòng tải lại".
- Nghỉ việc: `status=LEFT` + `leftDate` ≥ ngày vào làm → 200; danh sách mặc định chỉ hiện `WORKING`.

**US-05 Ảnh đại diện.** JPG/PNG ≤ 2 MB → 200, hiện ở form/trang xem; sai loại/quá cỡ → 400; ảnh mới thay ảnh cũ (tệp cũ bị xóa); không đăng nhập → 401.

**US-06 Thiết kế chức năng động.** Là ADMIN, tôi muốn tạo chức năng và khai báo trường trên giao diện.
- Tạo chức năng (tên, mã tự sinh không dấu sửa được trước khi lưu, thứ tự tab, mô tả) → 201; tên/mã trùng → 409. Chức năng xuất hiện thành tab trên hồ sơ của mọi người dùng sau khi tải lại trang, không khởi động lại dịch vụ.
- Thêm trường: nhãn, kiểu (`text` [1 dòng/nhiều dòng], `number` [nguyên/thập phân, min/max], `date`, `catalog` [chọn danh mục của chính chức năng], `checkbox`, `file`), bắt buộc, thứ tự, cho phép lọc, hiện ở bảng → 201. `key` sinh từ nhãn (không dấu, duy nhất trong chức năng) và **không đổi** sau khi tạo.
- Trường `catalog` trỏ danh mục của chức năng khác hoặc chưa chọn danh mục → 400. Tối đa 40 trường/chức năng, tối đa 8 trường "cho phép lọc"/chức năng → vượt 400.
- Sửa nhãn/thứ tự/bắt buộc/lọc/hiện ở bảng → 200, áp dụng ngay. Đổi kiểu trường đã có dữ liệu → 409 "Hãy tạo trường mới". Bật "bắt buộc" khi đã có bản ghi thiếu giá trị → 200 kèm cảnh báo "N bản ghi đang thiếu giá trị"; các bản ghi đó chỉ bị bắt nhập khi được sửa.
- Bật "cho phép lọc" cho trường đã có dữ liệu → backend tự lập chỉ mục lọc cho bản ghi cũ trong cùng request (≤ 5 s với 30.000 bản ghi).

**US-07 Danh mục riêng của chức năng.** Là ADMIN, tôi muốn mỗi chức năng có các danh mục riêng (vd "Loại bằng", "Hình thức đào tạo").
- Tạo danh mục thuộc chức năng, thêm/sửa/ẩn mục (mã, tên, thứ tự) → 201/200; mã trùng trong danh mục → 409. Xóa danh mục đang được trường dùng → 409 "Đang gắn với trường X"; xóa mục đang được bản ghi dùng → xác nhận 2 lần, xóa mềm, bản ghi cũ hiện tên kèm "(đã xóa)".

**US-08 Bản ghi chức năng.** Là USER, tôi muốn thêm/sửa nhiều bản ghi của một chức năng cho một nhân sự trong tab tương ứng.
- Mở tab → bảng các bản ghi (cột = trường "hiện ở bảng", sắp xếp theo trường ngày đầu tiên giảm dần, không có thì theo ngày tạo); rỗng → "Chưa có dữ liệu" + nút "Thêm".
- Lưu hợp lệ → 201/200. Backend validate theo định nghĩa trường hiện hành: thiếu trường bắt buộc, sai kiểu, ngoài min/max, quá độ dài (1 dòng 500, nhiều dòng 4.000 ký tự), ngày không phải `YYYY-MM-DD` hợp lệ, mục danh mục không thuộc danh mục của trường hoặc đã ẩn/xóa (khi đổi giá trị), khóa JSON lạ không có trong định nghĩa → 400 lỗi theo `key`.
- Nhân sự/chức năng không tồn tại hoặc đã xóa → 404; bản ghi không thuộc nhân sự trên URL → 404; `version` cũ → 409.
- USER không thấy nút xóa; ADMIN xóa theo US-10.

**US-09 Tệp đính kèm.** Là USER, tôi muốn đính kèm tài liệu vào bản ghi qua trường `file`.
- PDF/DOC/DOCX/XLS/XLSX/JPG/PNG ≤ 10 MB → 201 trả `fileId`; sai loại (kiểm tra cả phần mở rộng và chữ ký tệp) hoặc quá cỡ → 400. Tải xuống đúng nội dung, đúng tên gốc tiếng Việt; chưa đăng nhập → 401. Tệp tải lên mà không gắn vào bản ghi sau 24 giờ → bị dọn.

**US-10 Xóa an toàn (xác nhận 2 lần).** Là ADMIN, tôi muốn mọi thao tác xóa phải xác nhận 2 lần để tránh xóa nhầm.
- Bước 1: bấm "Xóa" → frontend gọi `POST /api/delete-requests {entity, id}` → backend trả `{ token, confirmText, impact }` (vd "Chức năng có 1.250 bản ghi của 820 nhân sự"); hộp thoại 1 hiện tác động, nút "Tiếp tục".
- Bước 2: hộp thoại 2 yêu cầu gõ lại đúng `confirmText` (mã chức năng/key trường/mã danh mục/mã CBVC; bản ghi: `XOA`) → nút "Xóa vĩnh viễn khỏi danh sách" chỉ bật khi gõ khớp → `DELETE …` kèm body `{ confirmToken, confirmText }`.
- Backend: thiếu/sai/hết hạn (5 phút)/đã dùng token, token cấp cho entity/id/người khác, hoặc `confirmText` không khớp → 400 và không xóa. USER gọi → 403.
- Thành công → xóa mềm (`deleted_at`, `deleted_by`), ghi audit; xóa chức năng ẩn tab và mọi bản ghi của nó; xóa trường ẩn trường khỏi form/bảng/lọc/xuất, **giá trị trong JSON được giữ nguyên** (không validate, không hiển thị) để khôi phục được; xóa hồ sơ ẩn hồ sơ và bản ghi khỏi mọi danh sách/thống kê.
- Thùng rác (ADMIN): liệt kê mục đã xóa mềm, khôi phục → 200 (khôi phục trường chỉ được khi chưa có trường cùng `key` đang hoạt động, nếu không → 409). Không có xóa cứng qua giao diện ở giai đoạn 1.

**US-11 Tìm kiếm & danh sách.** Là người dùng, tôi muốn tìm và lọc nhân sự.
- Từ khóa tìm không phân biệt hoa/thường và **không dấu** ("nguyen van an" khớp "Nguyễn Văn Ấn") trên họ tên, bí danh, mã CBVC, mã 2, điện thoại, CCCD; tùy chọn "tìm cả trong dữ liệu chức năng" → khớp thêm nội dung văn bản/tên danh mục trong bản ghi chức năng.
- Lọc: đơn vị, khoa/phòng, loại nhân viên, chức vụ, chức danh nghề nghiệp, giới tính, trạng thái (mặc định WORKING), khoảng tuổi; và theo trường "cho phép lọc" của chức năng (danh mục: bằng; checkbox: có/không; số, ngày: khoảng; văn bản: chứa, không dấu) — nghĩa "nhân sự có ít nhất 1 bản ghi thỏa".
- Phân trang `pageSize` mặc định 50, tối đa 100 (lớn hơn → 100); có tổng; sắp xếp theo họ tên/mã/ngày sinh. Bộ lọc lưu trên URL.
- Không có kết quả → "Không tìm thấy nhân sự phù hợp" + nút xóa bộ lọc; lỗi mạng → thông báo + nút thử lại.

**US-12 Xem hồ sơ.** Là người dùng, tôi muốn xem toàn bộ hồ sơ (thông tin chung + các tab chức năng) chỉ đọc. Id không tồn tại/đã xóa → trang 404.

**US-13 Xuất Excel.** Là người dùng, tôi muốn xuất danh sách đang lọc.
- Tải `danh-sach-nhan-su-YYYYMMDD.xlsx`: sheet "Nhân sự" với tiêu đề tiếng Việt, ngày `dd/MM/yyyy`, danh mục hiện tên; tùy chọn chọn thêm tối đa 5 chức năng → mỗi chức năng 1 sheet (cột Mã CBVC, Họ tên + các trường chưa xóa). Tối đa 5.000 nhân sự (vượt → 400 "Vui lòng thu hẹp bộ lọc"); rỗng → chỉ dòng tiêu đề. 3.000 nhân sự ≤ 5 s.

**US-14 Thống kê.** Là người dùng, tôi muốn xem số lượng nhân sự đang làm việc theo khoa/phòng, loại nhân viên, giới tính, nhóm tuổi (`<30`, `30–39`, `40–49`, `50–59`, `≥60`, giờ VN), lọc theo đơn vị; và theo một trường danh mục "cho phép lọc" của chức năng (số nhân sự có ≥1 bản ghi theo từng mục).
- Tổng mỗi bảng = tổng WORKING cùng bộ lọc; dữ liệu rỗng → 0, không lỗi; ≤ 1 s.

**US-15 Nhật ký thay đổi.** Là ADMIN, tôi muốn biết ai sửa gì, lúc nào.
- Mọi tạo/sửa/xóa/khôi phục (hồ sơ, bản ghi, chức năng, trường, danh mục, tài khoản, đăng nhập thất bại, sao lưu) → ghi `audit_logs` (người, thời điểm, đối tượng, id, hành động, trước/sau JSON — khi sửa chỉ các trường thay đổi).
- ADMIN lọc theo đối tượng/người/khoảng ngày/nhân sự, phân trang; trang hồ sơ có mục "Lịch sử thay đổi" (chỉ ADMIN). Nhật ký không sửa/xóa được qua API.

**US-16 Cài đặt, vận hành, sao lưu.** Là cán bộ IT/ADMIN, tôi muốn cài như Windows service và sao lưu đơn giản.
- Chạy `install.cmd` (quyền Administrator) → tạo service "HR Manager", khởi động tự động, mở cổng tường lửa; truy cập `http://<IP-LAN>:<PORT>` từ máy khác thấy trang đăng nhập; khởi động lại máy → dịch vụ tự chạy.
- Sao lưu tự động hằng ngày lúc `BACKUP_TIME` (mặc định 23:00): bản chụp DB nhất quán (online backup, không dừng dịch vụ) + đồng bộ thư mục tệp; giữ `BACKUP_KEEP` (mặc định 30) bản. ADMIN bấm "Sao lưu ngay" → 200 + bản mới trong danh sách. `restore.cmd <tệp>` dừng service, khôi phục, khởi động lại; DB khôi phục mở được và đủ dữ liệu.

---

## 4. Giả định, phân quyền & ràng buộc

**Giả định:** A1 — Q1–Q6. A2 — Múi giờ `Asia/Ho_Chi_Minh`; tuổi tính ở backend. A3 — Hiển thị ngày `dd/MM/yyyy`, API `YYYY-MM-DD`. A4 — Seed: tài khoản `admin` với mật khẩu ngẫu nhiên in ra console lần chạy đầu và bắt đổi ở lần đăng nhập đầu; danh mục chung đầy đủ (54 dân tộc, tôn giáo, quốc tịch…); 9 chức năng mặc định (5.5); `seed:demo` thêm 50 nhân sự mẫu, `seed:large` 3.000 nhân sự × ~10 bản ghi (chỉ dùng đo hiệu năng). A5 — Máy chủ Windows 10/11 hoặc Server 2016+, x64, ≥ 4 GB RAM, đã cài Node 20 LTS (bộ cài MSI offline).

| Thao tác | ADMIN | USER |
|----------|:-----:|:----:|
| Xem danh sách, hồ sơ, thống kê, xuất Excel, tải tệp | ✔ | ✔ |
| Thêm/sửa hồ sơ, ảnh, bản ghi chức năng, tải tệp lên | ✔ | ✔ |
| Mọi thao tác xóa (2 bước), thùng rác, khôi phục | ✔ | ✘ |
| Chức năng, trường, danh mục (chung & riêng), tài khoản, nhật ký, sao lưu | ✔ | ✘ |

**Ràng buộc phi chức năng:**
- Trình duyệt Chrome/Edge mới nhất, rộng ≥ 1280px; không gọi tài nguyên Internet (font, CDN) — mọi thứ đóng gói sẵn.
- Hiệu năng (dữ liệu `seed:large`, 30 phiên đồng thời bằng autocannon): danh sách/tìm kiếm p95 ≤ 300 ms; tải hồ sơ + bản ghi ≤ 300 ms; thống kê ≤ 1 s; xuất 3.000 dòng ≤ 5 s; không lỗi `SQLITE_BUSY`.
- Bảo mật: bcrypt cost 10; cookie HttpOnly + SameSite=Strict; API ghi yêu cầu header `X-Requested-With: hr-manager` (chống CSRF); kiểm tra quyền ở backend mọi endpoint; tệp lưu tên UUID ngoài thư mục web, chỉ phục vụ qua API có xác thực; `helmet`; giới hạn body JSON 1 MB.
- Chất lượng: TypeScript `strict`, ESLint sạch; mọi tiêu chí có mã HTTP có test Vitest + Supertest.
- CSDL: chỉ dùng SQL chuẩn qua Kysely; phần đặc thù SQLite (PRAGMA, `json_*`) gói trong `backend/src/db/dialect.ts` để chuyển PostgreSQL.

---

## 5. Kiến trúc

### 5.1 Công nghệ
| Lớp | Lựa chọn |
|-----|----------|
| Chung | Node.js 20 LTS, TypeScript, npm workspaces (`backend`, `frontend`) |
| Backend | Express 4, **better-sqlite3** (SQLite WAL, 1 tệp) + **Kysely** (query builder có kiểu, migration), Zod, `bcryptjs` (thuật toán bcrypt, không cần biên dịch native), `express-session` + store SQLite tự viết (bảng `sessions`), multer, exceljs, helmet, pino (log ra tệp), node-cron (sao lưu) |
| Frontend | React 18 + Vite, React Router 6, TanStack Query 5, Tailwind CSS 3, React Hook Form + Zod |
| Test | Vitest + Supertest (backend, DB `:memory:`/tệp tạm), Vitest + RTL (frontend), Playwright (E2E smoke), autocannon (tải) |
| Windows | `node-windows` (tạo service, mặc định) hoặc NSSM (phương án dự phòng) |

**Lý do bỏ Prisma:** cần PRAGMA WAL, hàm `json_*`, bảng chỉ mục lọc động và đóng gói offline gọn (không có query-engine binary); Kysely vẫn có kiểu và hỗ trợ PostgreSQL.
**Một tiến trình:** Express phục vụ `/api/*` và tệp tĩnh `frontend/dist` (fallback `index.html` cho route SPA). SQLite mở 1 kết nối ghi duy nhất trong tiến trình; PRAGMA: `journal_mode=WAL`, `synchronous=NORMAL`, `foreign_keys=ON`, `busy_timeout=5000`. Mọi thao tác ghi nhiều bảng chạy trong transaction đồng bộ (better-sqlite3) — đủ cho 30 người dùng.
**Chuyển PostgreSQL (khi cần):** đổi dialect Kysely sang `PostgresDialect` (`pg`), viết lại `dialect.ts` (`json_extract` → `->>`, cột `data` thành `jsonb`), chạy lại migration; sao lưu chuyển sang `pg_dump`. Không làm ở giai đoạn 1.

### 5.2 Cấu trúc thư mục
```
hr-manager/
├── package.json  README.md  .gitignore
├── docs/  PLAN.md  UI-SPEC.md  REVIEW.md  INSTALL-WINDOWS.md (B17)  ADMIN-GUIDE.md (F14)
├── backend/
│   ├── .env.example  package.json  tsconfig.json  vitest.config.ts
│   ├── src/
│   │   ├── server.ts  app.ts  config.ts            # config đọc .env: HOST, PORT, DATA_DIR, BACKUP_*, SESSION_SECRET
│   │   ├── db/   connection.ts  dialect.ts  schema.ts (kiểu Kysely)  migrations/  seed/{base,functions,demo,large}.ts
│   │   ├── lib/  errors.ts  normalize.ts (bỏ dấu)  age.ts  audit.ts  confirm-token.ts  soft-delete.ts  files.ts  excel.ts  backup.ts  pagination.ts
│   │   ├── middleware/ session.ts  auth.ts  rbac.ts  csrf.ts  validate.ts  errorHandler.ts
│   │   └── modules/ auth/ users/ units/ departments/ lookups/ employees/ files/
│   │                functions/ (định nghĩa: functions, fields, catalogs, items)
│   │                records/ (bản ghi + dynamic-validator.ts + indexer.ts)
│   │                stats/ audit/ delete-requests/ trash/ system/ (backup, thông tin hệ thống)
│   └── tests/  helpers.ts  *.test.ts  perf/load.ts
├── frontend/src/
│   ├── api/  auth/  router.tsx  utils/
│   ├── components/ layout/  ui/ (Button, Input, Combobox, DateInput, Table, Modal, Tabs, Pagination, EmptyState, Toast, ConfirmDeleteDialog 2 bước, PhotoUpload, FileUpload)
│   ├── features/dynamic/ FieldInput.tsx  FieldDisplay.tsx  buildZod.ts  RecordTab.tsx  RecordFormModal.tsx  FunctionFilter.tsx
│   └── pages/ login/ employees/{List,Edit,View}  admin/{functions,lookups,users,audit,trash,system}  stats/  errors/
└── scripts/
    ├── build-release.mjs                 # build 2 phía → release/hr-manager-<ver>/
    └── windows/ install.cmd  uninstall.cmd  service-install.js  service-uninstall.js  backup-now.cmd  restore.cmd  nssm-install.cmd
```
Dữ liệu chạy thật nằm ngoài thư mục cài đặt: `DATA_DIR` (mặc định `C:\HRManagerData\`) gồm `hr.db`, `uploads\{photos,files}\`, `backups\`, `logs\`.

### 5.3 Quy ước API
- Tiền tố `/api`, JSON. Lỗi: `{ "error": { "code", "message" (tiếng Việt), "details": { field: msg } } }`; 500 không lộ stack.
- Phân trang `page`, `pageSize` → `{ data, total, page, pageSize }`. Bản ghi có `version` (khóa lạc quan): PATCH gửi `version`, lệch → 409.
- Mọi bảng nghiệp vụ có `created_at/by`, `updated_at/by`, `deleted_at/by` (xóa mềm); truy vấn mặc định lọc `deleted_at IS NULL`.

### 5.4 Mô hình dữ liệu (SQLite, id INTEGER tự tăng)

**5.4.1 Hệ thống & danh mục chung**
- `users`: `username` unique, `full_name`, `password_hash`, `role` (`ADMIN`|`USER`), `is_active`, `must_change_password`, `failed_count`, `locked_until`.
- `sessions`: `sid` PK, `user_id`, `data`, `expires_at` (index).
- `audit_logs`: `user_id`, `action` (`CREATE|UPDATE|DELETE|RESTORE|LOGIN_FAILED|BACKUP`), `entity`, `entity_id`, `employee_id?`, `before?`, `after?` (JSON text), `created_at`. Index (`entity`,`entity_id`), (`employee_id`), (`created_at`).
- `delete_tokens`: `token` (32 byte ngẫu nhiên, lưu hash), `user_id`, `entity`, `entity_id`, `confirm_text`, `expires_at`, `used_at`.
- `units`: `code` unique, `name`, `sort_order`, `is_active`. `departments`: `unit_id`, `code` unique, `name`, `sort_order`, `is_active`.
- `lookup_items`: `type`, `code`, `name`, `sort_order`, `is_active`; unique(`type`,`code`). `type`: `POSITION`, `PROFESSIONAL_TITLE`, `EMPLOYEE_TYPE`, `LABOR_TYPE`, `MAIN_JOB`, `ETHNICITY`, `NATIONALITY`, `RELIGION`, `ISSUE_PLACE`, `MARITAL_STATUS`, `EDUCATION_LEVEL`, `MEDICAL_SPECIALTY_TYPE`, `SPECIALTY_GROUP`, `STATE_MGMT_GROUP`, `LEADERSHIP_GROUP` (khai báo 1 chỗ: `backend/src/modules/lookups/types.ts`, kèm nhãn tiếng Việt).
- `files`: `uuid`, `original_name`, `mime`, `size`, `kind` (`PHOTO|ATTACHMENT`), `record_id?`, `created_by`, `created_at`.

**5.4.2 `employees` (bảng thông tin chung — cột cố định)** — (DM) = chọn từ danh mục, còn lại nhập tay.
- Định danh & công tác: `full_name`*, `staff_code`* (mã CBVC, unique), `code2`, `alias` (bí danh), `gender`* (`MALE|FEMALE`), `date_of_birth`* (date), `photo_file_id`, `unit_id`* (DM units), `department_id`* (DM departments), `position_id` (DM chức vụ), `professional_title_id` (DM chức danh nghề nghiệp), `employee_type_id`* (DM loại nhân viên), `labor_type_id` (DM loại lao động), `main_job_id` (DM công việc chính), `official_date` (ngày làm chính thức), `start_date` (ngày vào làm), `status` (`WORKING|LEFT`), `left_date`.
- Liên hệ & giấy tờ: `email`, `phone`, `ethnicity_id`, `nationality_id`, `religion_id` (DM), `id_number` (CMND/CCCD, unique khi có), `id_issue_date`, `id_issue_place_id` (DM), `social_insurance_no`, `social_insurance_date`, `health_insurance_no`, `marital_status_id`, `education_level_id` (DM trình độ văn hóa).
- Địa chỉ & phân nhóm: `permanent_address`, `temporary_address`, `hometown` (quê quán), `birth_place`, `medical_specialty_type_id`, `specialty_group_id`, `state_mgmt_group_id`, `leadership_group_id` (DM), `note` (ghi chú), `evaluation` (nhận xét).
- Hệ thống: `search_text` (họ tên + bí danh + mã + mã 2 + điện thoại + CCCD, chữ thường bỏ dấu), `version`, cột audit/xóa mềm. Index: `search_text`, `department_id`, `unit_id`, `employee_type_id`, `gender`, `status`, `date_of_birth`, `deleted_at`.

**5.4.3 Chức năng động**
- `functions`: `code` unique (slug), `name` unique, `description`, `sort_order`, `is_active`, xóa mềm.
- `function_catalogs`: `function_id`, `name` (vd "Loại bằng"); unique(`function_id`,`name`).
- `function_catalog_items`: `catalog_id`, `code`, `name`, `sort_order`, `is_active`; unique(`catalog_id`,`code`).
- `function_fields`: `function_id`, `key` (slug bất biến; unique(`function_id`,`key`) trong các trường chưa xóa), `label`, `type` (`text|number|date|catalog|checkbox|file`), `required`, `sort_order`, `filterable`, `show_in_list`, `options` JSON (`multiline`, `maxLength`, `integer`, `min`, `max`, `catalogId`), xóa mềm.
- `function_records`: `function_id`, `employee_id`, `data` (JSON text `{ key: value }`; catalog = id mục, file = id tệp, date = `YYYY-MM-DD`, checkbox = boolean), `search_text` (giá trị text + tên mục danh mục + tên tệp, bỏ dấu), `version`, audit, xóa mềm. Index (`employee_id`,`function_id`), (`function_id`).
- `record_filter_values` (chỉ mục lọc, chỉ cho trường `filterable`): `record_id`, `field_id`, `employee_id`, `v_text` (đã bỏ dấu), `v_num`, `v_date`. Index (`field_id`,`v_num`), (`field_id`,`v_date`), (`field_id`,`v_text`), (`employee_id`). Ghi lại trong cùng transaction khi lưu bản ghi; dựng lại khi bật/tắt `filterable`.

**Giới hạn dữ liệu JSON & cách xử lý:** không có index trên từng khóa JSON, không ràng buộc khóa ngoại cho id danh mục/tệp trong JSON, không sắp xếp/thống kê tùy ý theo trường JSON. Xử lý: (1) tìm toàn văn qua cột `search_text` của bản ghi (LIKE trên chuỗi bỏ dấu — với ~30.000 bản ghi < 100 ms; nếu chậm, nâng cấp FTS5 trong `dialect.ts`); (2) lọc/thống kê chỉ trên trường `filterable` qua `record_filter_values`, giới hạn 8 trường/chức năng; (3) toàn vẹn danh mục/tệp do `dynamic-validator.ts` kiểm tra ở backend, mục danh mục không bao giờ xóa cứng nên id luôn phân giải được tên.

### 5.5 Chức năng mặc định (seed, ADMIN sửa/thêm được) — `*` bắt buộc, (DM) danh mục riêng, [L] cho phép lọc
| Chức năng | Danh mục riêng | Trường |
|-----------|----------------|--------|
| Trình độ chuyên môn | Loại bằng (TS, CKII, ThS, CKI, ĐH, CĐ, TC, Chứng chỉ); Hình thức đào tạo | Loại bằng* (DM)[L], Chuyên ngành* [L], Nơi đào tạo, Hình thức (DM), Năm tốt nghiệp (số nguyên 1950–2100), Xếp loại, Số văn bằng, Ngày cấp |
| Quá trình công tác | Loại quá trình (tuyển dụng, điều động, bổ nhiệm, biệt phái…) | Loại* (DM)[L], Từ ngày* , Đến ngày, Nơi công tác*, Chức vụ, Số QĐ, Ngày QĐ |
| Khen thưởng | Hình thức khen thưởng; Cấp khen | Hình thức* (DM)[L], Cấp (DM), Ngày* [L], Số QĐ, Nội dung* |
| Kỷ luật | Hình thức kỷ luật | Hình thức* (DM)[L], Ngày* [L], Số QĐ, Lý do*, Ngày hết hiệu lực |
| Tài sản | Loại tài sản | Loại* (DM)[L], Mô tả*, Giá trị VND (số nguyên ≥ 0), Ngày kê khai |
| Thu nhập | Loại thu nhập | Loại* (DM), Năm* (số nguyên)[L], Số tiền VND* (≥ 0), Nguồn |
| Gia đình | Quan hệ (cha, mẹ, vợ, chồng, con…) | Quan hệ* (DM)[L], Họ tên*, Năm sinh, Nghề nghiệp, Địa chỉ, Người phụ thuộc (checkbox)[L] |
| Đảng/Đoàn | Loại (vào Đảng, Đảng chính thức, Đoàn, Công đoàn…) | Loại* (DM)[L], Ngày* , Nơi, Số thẻ, Chức vụ |
| Tập tin đính kèm | Loại tài liệu | Loại tài liệu* (DM)[L], Tệp* (file), Mô tả |

Quy tắc liên trường (vd "Đến ngày ≥ Từ ngày") không có trong giai đoạn 1 (ngoài phạm vi trường tính toán); ghi trong ADMIN-GUIDE.

### 5.6 API chính
| Method | Đường dẫn | Quyền | Ghi chú |
|--------|-----------|-------|---------|
| GET | `/api/health` | công khai | phiên bản, trạng thái DB |
| POST/POST/GET/POST | `/api/auth/login`, `/logout`, `/me`, `/change-password` | —/đăng nhập | |
| GET/POST, PATCH, POST | `/api/users`, `/api/users/:id`, `/api/users/:id/reset-password` | ADMIN | |
| GET; POST/PATCH | `/api/units`, `/api/departments?unitId=`, `/api/lookups/types`, `/api/lookups/:type?active=` (+ `/:id`) | đọc: mọi; ghi: ADMIN | |
| GET | `/api/employees` | mọi | `q, inRecords, unitId, departmentId, employeeTypeId, positionId, professionalTitleId, gender, status, ageFrom, ageTo, ff.<fieldId>=v`, `ff.<fieldId>.from/.to`, `sort, page, pageSize` |
| GET | `/api/employees/export?…&functions=1,3` | mọi | cùng bộ lọc → `.xlsx` |
| POST/GET/PATCH | `/api/employees`, `/api/employees/:id` | mọi | GET kèm tên danh mục |
| PUT/GET | `/api/employees/:id/photo` | mọi | multipart / ảnh |
| POST / GET | `/api/files` (multipart) / `/api/files/:id` | mọi | tải lên trả `fileId` / tải xuống |
| GET | `/api/functions` | mọi | định nghĩa đầy đủ (chức năng hoạt động + trường + danh mục + mục) để frontend dựng giao diện; ETag |
| POST/PATCH | `/api/functions`, `/api/functions/:id` | ADMIN | |
| POST/PATCH | `/api/functions/:id/fields`, `/api/fields/:id`; PUT `/api/functions/:id/fields/order` | ADMIN | |
| POST/PATCH | `/api/functions/:id/catalogs`, `/api/catalogs/:id`, `/api/catalogs/:id/items`, `/api/catalog-items/:id` | ADMIN | |
| GET/POST, PATCH | `/api/employees/:id/records?functionId=`, `/api/employees/:id/records/:recordId` | mọi | body `{ functionId, data, version }` |
| POST | `/api/delete-requests` | ADMIN | `{entity, id}` → `{token, confirmText, impact}` |
| DELETE | `/api/{employees|records|functions|fields|catalogs|catalog-items|lookups/:type|units|departments}/:id` | ADMIN | body `{confirmToken, confirmText}` |
| GET / POST | `/api/trash?entity=` / `/api/trash/:entity/:id/restore` | ADMIN | |
| GET | `/api/stats/summary?unitId=`, `/api/stats/function-field/:fieldId?unitId=` | mọi | |
| GET | `/api/audit?entity=&userId=&employeeId=&from=&to=` | ADMIN | |
| GET / POST / GET | `/api/system/backups`, `/api/system/backups` (sao lưu ngay), `/api/system/backups/:name/download` | ADMIN | |

`entity` hợp lệ: `employee, record, function, field, catalog, catalogItem, lookup, unit, department`. Endpoint lạ → 404.

### 5.7 Màn hình (chi tiết trong UI-SPEC)
`/login`, `/change-password`; `/employees` (danh sách + lọc cố định + panel "Lọc theo chức năng" + xuất Excel); `/employees/new`, `/employees/:id/edit` (ảnh + thông tin chung; tab "Thông tin 1", "Thông tin 2", sau đó tab chức năng theo `sort_order`); `/employees/:id` (chỉ đọc + lịch sử cho ADMIN); `/stats`; ADMIN: `/admin/functions` (danh sách) → `/admin/functions/:id` (tab Trường: bảng kéo thả thứ tự + modal trường; tab Danh mục: danh mục trái, mục phải; xem trước form), `/admin/lookups`, `/admin/users`, `/admin/audit`, `/admin/trash`, `/admin/system` (sao lưu, thông tin máy chủ); `/403`, `/404`.

### 5.8 Đóng gói & triển khai Windows
- `npm run release` → `release/hr-manager-<ver>/`: `backend/dist`, `frontend/dist`, `node_modules` production (better-sqlite3 prebuild win-x64 cho Node 20 — chạy `npm ci --omit=dev` trên máy Windows build hoặc tải prebuild `--platform=win32 --arch=x64`), `.env.example`, `scripts/windows/*`. Nén thành `.zip` để chép bằng USB.
- `install.cmd` (chạy Administrator): kiểm tra `node -v` = 20.x; tạo `DATA_DIR`; sinh `.env` (hỏi PORT mặc định 8080, HOST mặc định `0.0.0.0`, sinh `SESSION_SECRET` ngẫu nhiên); chạy migration + seed cơ bản (in mật khẩu admin); `node service-install.js` (node-windows, tên "HR Manager", tự khởi động, tự khởi động lại khi lỗi); `netsh advfirewall firewall add rule name="HR Manager" dir=in action=allow protocol=TCP localport=<PORT> profile=domain,private`; in địa chỉ `http://<IP-LAN>:<PORT>`.
- Phương án NSSM: `nssm-install.cmd` dùng `nssm install "HR Manager" "C:\Program Files\nodejs\node.exe" backend\dist\server.js`, `AppDirectory`, `AppStdout` → `DATA_DIR\logs`.
- Đổi cổng/IP: sửa `.env` (`PORT`, `HOST` = IP LAN cụ thể nếu muốn chỉ nghe 1 card mạng) → khởi động lại service (`sc stop/start "HR Manager"` hoặc services.msc) → cập nhật rule tường lửa.
- Sao lưu: `better-sqlite3 db.backup()` → `backups\hr-YYYYMMDD-HHmm.db` + sao chép tệp mới trong `uploads\` sang `backups\uploads\` (chỉ thêm, không xóa); xoay vòng giữ `BACKUP_KEEP` bản DB. `backup-now.cmd` gọi cùng hàm qua `node backend/dist/cli.js backup`. Khôi phục: `restore.cmd <tệp.db>` → dừng service → đổi tên `hr.db` hiện tại thành `hr.db.before-restore` → chép bản sao lưu (xóa `-wal`, `-shm`) → khởi động service.
- Nâng cấp phiên bản: dừng service, thay thư mục cài đặt (giữ `.env`), khởi động — migration tự chạy khi khởi động, tự sao lưu DB trước khi migrate.

---

## 6. Danh sách task

Quy ước: mỗi task 1 phiên; task [BACKEND] kèm test, `npm test -w backend` xanh mới đánh `[x]`. [UI-DESIGN] do `ui-ux-designer` làm, chỉ ghi `docs/UI-SPEC.md`, song song với BACKEND. [FRONTEND] chỉ bắt đầu khi task UI ghi ở "Phụ thuộc" xong.

### 6.1 [BACKEND]
- [ ] B01 — Khởi tạo monorepo & khung Express
  Phụ thuộc: — | Agent: coder | File: `package.json`, `.gitignore`, `backend/{package.json,tsconfig.json,vitest.config.ts,.env.example}`, `backend/src/{server,app,config}.ts`, `backend/src/lib/errors.ts`, `backend/src/middleware/errorHandler.ts`
  Xong khi: `GET /api/health` 200; `/api/xyz` 404 đúng định dạng lỗi; route không phải `/api` trả `frontend/dist/index.html` nếu tồn tại; thiếu `SESSION_SECRET` → thoát kèm thông báo; log pino ra `DATA_DIR/logs`; `.gitignore` loại `node_modules`, `.env`, `*.db*`, `release/`, dữ liệu.
- [ ] B02 — Lớp CSDL, migration lõi, tiện ích
  Phụ thuộc: B01 | Agent: coder | File: `backend/src/db/{connection,dialect,schema}.ts`, `backend/src/db/migrations/001_core.ts`, `backend/src/lib/{normalize,age,pagination}.ts`, `backend/src/modules/lookups/types.ts`, `backend/tests/helpers.ts`
  Xong khi: PRAGMA mục 5.1 được áp (test đọc lại `journal_mode=wal`); migration tạo bảng 5.4.1–5.4.2 với unique/index; migration chạy tự động khi khởi động, chạy 2 lần không lỗi; `normalize("Nguyễn Văn Ấn Đức")` = `"nguyen van an duc"`; `age()` đúng ranh giới sinh nhật (giờ VN); helpers tạo DB tạm + đăng nhập theo vai trò.
- [ ] B03 — Phiên đăng nhập, RBAC, CSRF, tài khoản
  Phụ thuộc: B02 | Agent: coder | File: `backend/src/middleware/{session,auth,rbac,csrf,validate}.ts`, `backend/src/modules/{auth,users}/*`
  Xong khi: test US-01 (200 + cookie, 401 cùng thông báo, 429 sau 5 lần, 403 bị khóa, 401 hết phiên, USER gọi `/api/users` 403, thiếu header CSRF 403) và US-02 (mật khẩu yếu 400, trùng 409, tự khóa/ADMIN cuối 400, reset hủy phiên, `must_change_password`); không response nào chứa `password_hash`.
- [ ] B04 — Audit
  Phụ thuộc: B03 | Agent: coder | File: `backend/src/lib/audit.ts`, `backend/src/modules/audit/*`
  Xong khi: `audit(tx, …)` gọi trong transaction, UPDATE chỉ lưu trường đổi; tài khoản và đăng nhập thất bại đã ghi; `GET /api/audit` lọc + phân trang; USER 403; không có route sửa/xóa audit (US-15 phần API).
- [ ] B05 — Xóa an toàn 2 bước, xóa mềm, thùng rác (khung chung)
  Phụ thuộc: B04 | Agent: coder | File: `backend/src/lib/{confirm-token,soft-delete}.ts`, `backend/src/modules/{delete-requests,trash}/*`
  Xong khi: registry nội bộ `entity → {table, confirmText(row), impact(row), onDelete, canRestore}`; test US-10 với entity `unit` mẫu: token đúng → xóa mềm + audit; sai `confirmText`, token hết hạn (giả lập đồng hồ), dùng lại, khác entity/id/người → 400 và không xóa; USER 403; khôi phục 200 + audit.
- [ ] B06 — API đơn vị, khoa/phòng, danh mục dùng chung
  Phụ thuộc: B05 | Agent: coder | File: `backend/src/modules/{units,departments,lookups}/*`
  Xong khi: test US-03 (201, 409 mã trùng, 400 thiếu trường, `active=true` loại mục ẩn, `type` lạ 404, xóa đơn vị còn khoa 409, impact đếm số hồ sơ dùng, xóa mềm vẫn trả tên với cờ `deleted`); USER ghi 403; có audit.
- [ ] B07 — API hồ sơ: CRUD, danh sách, tìm kiếm, lọc cố định
  Phụ thuộc: B06 | Agent: coder | File: `backend/src/modules/employees/{routes,service,schemas,list-query}.ts`
  Xong khi: test US-04 (bắt buộc, 409 mã CBVC/CCCD, từng quy tắc 400, khoa không thuộc đơn vị, lookup sai `type`/đã ẩn khi đổi giá trị, `version` cũ 409, nghỉ việc), US-11 phần cố định (không dấu, mọi bộ lọc, tuổi, mặc định WORKING, pageSize>100 → 100, sắp xếp), US-12 (GET kèm tên danh mục, 404 khi đã xóa); xóa hồ sơ qua B05 (confirmText = mã CBVC); audit kèm `employee_id`.
- [ ] B08 — Ảnh & tệp đính kèm
  Phụ thuộc: B07 | Agent: coder | File: `backend/src/lib/files.ts`, `backend/src/modules/files/*`, `backend/src/modules/employees/photo.ts`
  Xong khi: test US-05 và US-09 (loại/kích thước, kiểm tra chữ ký tệp, tên gốc UTF-8 trong `Content-Disposition`, 401 khi chưa đăng nhập, ảnh cũ bị xóa, job dọn tệp mồ côi > 24 h).
- [ ] B09 — API định nghĩa chức năng động (chức năng, trường, danh mục, mục)
  Phụ thuộc: B05 | Agent: coder | File: `backend/src/db/migrations/002_functions.ts`, `backend/src/modules/functions/{routes,service,schemas,slug}.ts`
  Xong khi: test US-06/US-07: tạo/sửa chức năng (409 trùng), sinh `key` không dấu duy nhất, `key` không sửa được, `catalog` thiếu/trỏ danh mục chức năng khác 400, giới hạn 40 trường/8 trường lọc 400, đổi kiểu khi có dữ liệu 409, bật bắt buộc trả số bản ghi thiếu, sắp xếp thứ tự; xóa chức năng/trường/danh mục/mục qua B05 (danh mục đang gắn trường 409; khôi phục trường trùng `key` 409); `GET /api/functions` trả đầy đủ + ETag (304 khi không đổi); USER ghi 403; audit.
- [ ] B10 — Bản ghi chức năng: validator động, search_text, chỉ mục lọc
  Phụ thuộc: B07, B08, B09 | Agent: coder | File: `backend/src/modules/records/{routes,service,dynamic-validator,indexer}.ts`
  Xong khi: unit test validator cho từng kiểu và từng lỗi ở US-08 (kể cả khóa lạ, mục danh mục của danh mục khác, giá trị cũ đã ẩn được giữ khi không đổi, trường đã xóa bị bỏ qua và giữ nguyên trong JSON, `file` phải là tệp tồn tại chưa gắn bản ghi khác); API test 201/200/400/404/409; `search_text` và `record_filter_values` cập nhật trong cùng transaction; bật `filterable` dựng lại chỉ mục ≤ 5 s cho 30.000 bản ghi; xóa bản ghi (confirmText `XOA`) và xóa chức năng ẩn bản ghi; audit kèm `employee_id`.
- [ ] B11 — Lọc & tìm theo dữ liệu chức năng trong danh sách
  Phụ thuộc: B10 | Agent: coder | File: `backend/src/modules/employees/list-query.ts`
  Xong khi: test US-11 phần động: `inRecords=1` khớp văn bản/tên danh mục trong bản ghi (không dấu); `ff.<fieldId>` cho catalog/checkbox/số khoảng/ngày khoảng/văn bản chứa; nhiều điều kiện = AND; trường không `filterable` hoặc đã xóa → 400; bản ghi/chức năng đã xóa không được tính.
- [ ] B12 — Xuất Excel
  Phụ thuộc: B11 | Agent: coder | File: `backend/src/lib/excel.ts`, `backend/src/modules/employees/export.ts`
  Xong khi: test US-13 đọc lại tệp bằng exceljs (tiêu đề, tên danh mục, `dd/MM/yyyy`, đúng bộ lọc, sheet chức năng chỉ có trường chưa xóa, tối đa 5 chức năng, rỗng chỉ tiêu đề, > 5.000 → 400); 3.000 dòng ≤ 5 s.
- [ ] B13 — Thống kê
  Phụ thuộc: B10 | Agent: coder | File: `backend/src/modules/stats/*`
  Xong khi: test US-14 với dữ liệu cố định (ranh giới tuổi 29/30, 59/60; chỉ WORKING, không tính hồ sơ đã xóa; lọc `unitId`; tổng = total; DB rỗng → 0; `function-field` trên trường không phải catalog lọc → 400).
- [ ] B14 — Seed: danh mục chung, 9 chức năng mặc định, dữ liệu demo/lớn, đo tải
  Phụ thuộc: B10 | Agent: coder | File: `backend/src/db/seed/*`, `backend/tests/perf/load.ts`, `backend/package.json` (script `seed`, `seed:demo`, `seed:large`, `perf`)
  Xong khi: `seed` tạo admin (mật khẩu ngẫu nhiên, bắt đổi), danh mục chung, 9 chức năng theo 5.5 — chạy lại không trùng, không ghi đè chỉnh sửa của ADMIN; `seed:large` 3.000 nhân sự × ~10 bản ghi; `npm run perf` (autocannon 30 kết nối) đạt chỉ tiêu mục 4, không `SQLITE_BUSY`; ghi kết quả vào README.
- [ ] B15 — Sao lưu, khôi phục, thông tin hệ thống
  Phụ thuộc: B04 | Agent: coder | File: `backend/src/lib/backup.ts`, `backend/src/modules/system/*`, `backend/src/cli.ts`
  Xong khi: test: `backup()` khi đang có ghi đồng thời tạo tệp mở được, `PRAGMA integrity_check` = ok, đủ số dòng; xoay vòng giữ N bản; tệp uploads mới được chép; cron theo `BACKUP_TIME`; API danh sách/sao lưu ngay/tải xuống (tên tệp lạ, `..` → 400), USER 403, audit `BACKUP`; `cli.ts backup|migrate|seed`; tự sao lưu trước migration.
- [ ] B16 — Đóng gói release & script Windows service
  Phụ thuộc: B15, F01 | Agent: coder | File: `scripts/build-release.mjs`, `scripts/windows/*`, `package.json` gốc (script `release`)
  Xong khi: `npm run release` tạo thư mục + zip chạy được bằng `node backend/dist/server.js` (phục vụ cả frontend); `install.cmd`/`uninstall.cmd`/`backup-now.cmd`/`restore.cmd`/`nssm-install.cmd` theo 5.8, idempotent (chạy lại không lỗi); kiểm thử thủ công trên Windows (hoặc VM) ghi lại kết quả trong `docs/INSTALL-WINDOWS.md` mục "Đã kiểm thử".
- [ ] B17 — Hướng dẫn cài đặt Windows
  Phụ thuộc: B16 | Agent: coder | File: `docs/INSTALL-WINDOWS.md`, `README.md`
  Xong khi: tài liệu có: yêu cầu máy, cài Node 20 offline, giải nén, `install.cmd`, xác định IP LAN (`ipconfig`), đổi cổng/IP, tường lửa, kiểm tra từ máy khác, quản lý service, sao lưu/khôi phục/chép bản sao lưu sang ổ khác, nâng cấp, gỡ cài đặt, NSSM, bật HTTPS tự ký (tùy chọn), xử lý sự cố (cổng bận, service không chạy, xem log), chuyển PostgreSQL (tóm tắt); README có cách chạy dev và tài khoản seed.

### 6.2 [UI-DESIGN] (ui-ux-designer → `docs/UI-SPEC.md`)
- [ ] U01 — Hệ thống thiết kế, layout, đăng nhập, đổi mật khẩu, trang lỗi
  Phụ thuộc: PLAN được duyệt | Xong khi: token màu/chữ/khoảng cách Tailwind (font hệ thống, không CDN), sidebar theo vai trò, trạng thái loading/rỗng/lỗi chuẩn, Combobox tìm không dấu, mẫu hộp thoại xóa 2 bước (hộp 1 tác động, hộp 2 ô gõ xác nhận, nút đỏ chỉ bật khi khớp).
- [ ] U02 — Danh sách nhân sự, bộ lọc cố định, panel lọc theo chức năng, xuất Excel
  Phụ thuộc: U01 | Xong khi: cột, bộ lọc, cách chọn chức năng → trường lọc → điều kiện theo kiểu, chip điều kiện đang áp, phân trang, rỗng/lỗi, hộp thoại xuất (chọn chức năng kèm theo).
- [ ] U03 — Form thông tin chung (ảnh, tab TT1/TT2) và trang xem hồ sơ
  Phụ thuộc: U01 | Xong khi: bố trí đủ trường 5.4.2 theo nhóm, lỗi theo trường, xung đột `version`, cảnh báo rời trang chưa lưu, chế độ chỉ đọc, lịch sử thay đổi (ADMIN).
- [ ] U04 — Tab chức năng động: bảng, modal thêm/sửa, quy tắc hiển thị từng kiểu trường
  Phụ thuộc: U03 | Xong khi: mô tả input/hiển thị cho 6 kiểu (text 1 dòng/nhiều dòng, số, ngày, danh mục, checkbox, tệp), mục danh mục đã ẩn/xóa, cột từ `show_in_list`, trạng thái rỗng, nút xóa chỉ ADMIN.
- [ ] U05 — Màn hình thiết kế chức năng (ADMIN)
  Phụ thuộc: U01 | Xong khi: danh sách chức năng; trang chi tiết với tab Trường (bảng, kéo thả thứ tự, modal trường thay đổi theo kiểu, cảnh báo đổi kiểu/bật bắt buộc), tab Danh mục, khung xem trước form; luồng xóa 2 bước có số liệu tác động.
- [ ] U06 — Danh mục chung, thống kê, tài khoản, nhật ký, thùng rác, sao lưu
  Phụ thuộc: U01 | Xong khi: mỗi màn hình có bố cục, cột, hành động, trạng thái rỗng/lỗi; thống kê dạng bảng + biểu đồ cột đơn giản (SVG/CSS, không thư viện CDN); audit xem diff trước/sau.

### 6.3 [FRONTEND]
- [ ] F01 — Khởi tạo frontend
  Phụ thuộc: B01 | Agent: coder | File: `frontend/{package.json,vite.config.ts,tailwind.config.ts,index.html}`, `frontend/src/{main,App}.tsx`
  Xong khi: `npm run dev` gốc chạy cả 2 phía, proxy `/api`; `npm run build` ra `frontend/dist` được backend phục vụ; 1 test RTL xanh.
- [ ] F02 — API client, xác thực, guard, layout, trang lỗi
  Phụ thuộc: F01, B03, U01 | Agent: coder | File: `frontend/src/{api/client.ts,auth/*,router.tsx,components/layout/*,pages/{login,errors}/*}`
  Xong khi: client gửi cookie + header CSRF; đăng nhập/đăng xuất/đổi mật khẩu bắt buộc; 401 → `/login`; USER vào `/admin/*` → 403; hook `useIsAdmin()` ẩn nút quản trị/xóa.
- [ ] F03 — Component UI dùng chung + hộp thoại xóa 2 bước
  Phụ thuộc: F01, U01 | Agent: coder | File: `frontend/src/components/ui/*`, `frontend/src/api/deleteRequests.ts`
  Xong khi: test RTL: Combobox (lọc không dấu, phím, xóa chọn), DateInput (`dd/MM/yyyy` ↔ `YYYY-MM-DD`, ngày sai báo lỗi), Pagination, ConfirmDeleteDialog (gọi delete-request, hiện impact, nút chỉ bật khi gõ khớp, gửi token, lỗi 400 hiển thị).
- [ ] F04 — Trang danh sách nhân sự + lọc theo chức năng + xuất Excel
  Phụ thuộc: F02, F03, B11, B12, U02 | Agent: coder | File: `frontend/src/pages/employees/List.tsx`, `frontend/src/features/dynamic/FunctionFilter.tsx`, `frontend/src/api/employees.ts`
  Xong khi: bộ lọc đồng bộ URL; panel lọc động lấy trường `filterable` từ `/api/functions`; phân trang; rỗng/lỗi + thử lại; xuất tải tệp theo bộ lọc + chức năng chọn.
- [ ] F05 — Form thông tin chung + ảnh
  Phụ thuộc: F03, B07, B08, U03 | Agent: coder | File: `frontend/src/pages/employees/Edit.tsx`, `frontend/src/components/ui/PhotoUpload.tsx`
  Xong khi: đủ trường; khoa/phòng lọc theo đơn vị; lỗi 400/409 hiện tại trường; 409 `version` hiện hộp thoại tải lại; ảnh xem trước + kiểm tra ≤ 2 MB phía client; cảnh báo rời trang.
- [ ] F06 — Bộ dựng trường động (input, hiển thị, Zod phía client)
  Phụ thuộc: F03, B09, U04 | Agent: coder | File: `frontend/src/features/dynamic/{FieldInput,FieldDisplay,buildZod}.tsx`, `frontend/src/components/ui/FileUpload.tsx`, `frontend/src/api/functions.ts`
  Xong khi: test RTL với định nghĩa giả đủ 6 kiểu: render đúng input, validate client khớp quy tắc backend (bắt buộc, min/max, độ dài), mục danh mục đã ẩn hiện "(đã ẩn)", tệp upload có tiến trình + kiểm tra loại/≤ 10 MB, tải xuống đúng tên.
- [ ] F07 — Tab bản ghi chức năng trên form & trang xem
  Phụ thuộc: F05, F06, B10 | Agent: coder | File: `frontend/src/features/dynamic/{RecordTab,RecordFormModal}.tsx`, `frontend/src/api/records.ts`
  Xong khi: tab sinh theo `/api/functions` (thứ tự `sort_order`); thêm/sửa bản ghi, lỗi 400 theo `key`, 409 `version`; xóa chỉ ADMIN qua ConfirmDeleteDialog; ADMIN thêm trường mới → tải lại trang thấy cột/ô mới, không sửa code.
- [ ] F08 — Trang xem hồ sơ + lịch sử thay đổi
  Phụ thuộc: F07, B04, U03 | Agent: coder | File: `frontend/src/pages/employees/View.tsx`
  Xong khi: chỉ đọc đủ thông tin + tab; ADMIN thấy lịch sử và nút xóa hồ sơ (2 bước); id lạ/đã xóa → 404.
- [ ] F09 — Thiết kế chức năng (ADMIN)
  Phụ thuộc: F06, B09, U05 | Agent: coder | File: `frontend/src/pages/admin/functions/*`
  Xong khi: tạo/sửa chức năng; thêm/sửa trường (form đổi theo kiểu, chọn danh mục của chức năng), kéo thả thứ tự lưu được; quản lý danh mục/mục; xem trước form dùng `FieldInput`; hiển thị cảnh báo 409 đổi kiểu và số bản ghi thiếu khi bật bắt buộc; xóa 2 bước cho chức năng/trường/danh mục/mục.
- [ ] F10 — Danh mục chung (đơn vị, khoa/phòng, lookup)
  Phụ thuộc: F03, B06, U06 | Agent: coder | File: `frontend/src/pages/admin/lookups/*`
  Xong khi: chọn nhóm bên trái, CRUD bên phải, bật/tắt hiển thị, xóa 2 bước với impact, lỗi 409 rõ ràng.
- [ ] F11 — Thống kê
  Phụ thuộc: F02, B13, U06 | Agent: coder | File: `frontend/src/pages/stats/*`
  Xong khi: 4 nhóm cố định + tổng, lọc đơn vị, chọn trường danh mục lọc của chức năng để thống kê, trạng thái rỗng.
- [ ] F12 — Tài khoản, nhật ký, thùng rác, sao lưu (ADMIN)
  Phụ thuộc: F03, B03, B04, B05, B15, U06 | Agent: coder | File: `frontend/src/pages/admin/{users,audit,trash,system}/*`
  Xong khi: CRUD tài khoản/khóa/đặt lại mật khẩu; audit lọc + diff; thùng rác lọc theo loại + khôi phục (lỗi 409 hiển thị); danh sách bản sao lưu, "Sao lưu ngay", tải xuống.
- [ ] F13 — Kiểm thử cuối & E2E smoke
  Phụ thuộc: F04–F12, B14, B16 | Agent: coder | File: `frontend/playwright.config.ts`, `frontend/e2e/*`
  Xong khi: Playwright trên bản build (1 tiến trình): ADMIN tạo chức năng "Chứng chỉ hành nghề" (3 trường gồm danh mục + file, 1 trường lọc) → USER tạo nhân sự, thêm bản ghi + tệp → lọc theo trường mới tìm thấy → xuất Excel có sheet chức năng → thống kê; USER không thấy menu quản trị/nút xóa; ADMIN xóa trường (2 bước) rồi khôi phục từ thùng rác; `npm test` và `npm run lint` gốc xanh.
- [ ] F14 — Hướng dẫn sử dụng cho ADMIN
  Phụ thuộc: F13 | Agent: coder | File: `docs/ADMIN-GUIDE.md`
  Xong khi: có các mục: tài khoản; danh mục chung; tạo chức năng và trường (ý nghĩa từng kiểu, "bắt buộc", "cho phép lọc" và giới hạn 8 trường, "hiện ở bảng", vì sao không đổi được kiểu); danh mục riêng; xóa 2 bước, thùng rác, hậu quả khi xóa trường đã có dữ liệu; giới hạn tìm kiếm/thống kê trên dữ liệu chức năng; nhật ký; sao lưu/khôi phục; ví dụ từng bước tạo chức năng "Chứng chỉ hành nghề".

### 6.4 Ánh xạ story → task
| Story | Task |
|-------|------|
| US-01 Đăng nhập | B03, F02 |
| US-02 Tài khoản | B03, F12 |
| US-03 Danh mục chung | B06, F10 |
| US-04 Thông tin chung | B07, F05 |
| US-05 Ảnh | B08, F05 |
| US-06 Thiết kế chức năng | B09, B14, F06, F09, F14 |
| US-07 Danh mục riêng | B09, F09 |
| US-08 Bản ghi chức năng | B10, F06, F07 |
| US-09 Tệp đính kèm | B08, B10, F06 |
| US-10 Xóa 2 bước, thùng rác | B05, B06, B07, B09, B10, F03, F12 |
| US-11 Tìm kiếm & lọc | B07, B11, F04 |
| US-12 Xem hồ sơ | B07, F08 |
| US-13 Xuất Excel | B12, F04 |
| US-14 Thống kê | B13, F11 |
| US-15 Nhật ký | B04, F08, F12 |
| US-16 Cài đặt, sao lưu | B15, B16, B17, F12 |
| Hiệu năng & tổng kiểm | B14, F13 |
