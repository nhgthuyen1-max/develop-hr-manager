# Kế hoạch dự án — Phân hệ "Lưu trữ, quản lý và khai thác thông tin nhân sự"

> Phiên bản: 3.1 — Ngày: 2026-12-02 — Người lập: planner
> Thay đổi 3.1 so với 3.0: (1) bổ sung **nhập dữ liệu từ Excel (.xlsx/.xls) hoặc CSV** cho thông tin chung và từng chức năng động (Q5 = Có; mục 5.9; US-17–US-21; task B14–B17, U07, F13); (2) **chốt Q6 — Mã CBVC** là định danh nghiệp vụ chính (giả định A7, mục 5.4.2, US-04, US-22). Đánh lại số task: B14→B18, B15→B19, B16→B20, B17→B21, F13→F14, F14→F15.
> Thay đổi lớn của 3.0 so với 2.0: (1) **chức năng động** do ADMIN khai báo trên giao diện (bỏ registry/route sinh từ file code, bỏ Prisma); (2) chỉ 2 vai trò ADMIN/USER; (3) triển khai **1 máy chủ Windows trong LAN**, chạy như Windows service, 1 tiến trình Node phục vụ cả API và frontend.
> Repo hiện chưa có code (chỉ `README.md`, `CLAUDE.md`, `docs/`, `.claude/`).

---

## 0. Câu hỏi mở (ngắn — đang dùng giả định, không chặn công việc)

| # | Câu hỏi | Giả định đang dùng |
|---|---------|--------------------|
| Q1 | Danh mục của bảng thông tin chung (dân tộc, chức vụ, loại nhân viên…) dùng 1 bảng danh mục dùng chung phân loại theo `type`? | Có. Đơn vị và Khoa/phòng là bảng riêng (khoa thuộc đơn vị). Danh mục của chức năng động là bảng riêng theo chức năng |
| Q2 | ADMIN có được xóa hồ sơ nhân sự không? | Có, xóa mềm + xác nhận 2 lần. Nghiệp vụ thường dùng `status=LEFT` (nghỉ việc) thay cho xóa |
| Q3 | Có cần HTTPS trong LAN? | Không bắt buộc giai đoạn 1 (HTTP trong LAN); tài liệu cài đặt nêu cách bật HTTPS tự ký nếu cần |
| Q4 | Bản sao lưu cần chép sang ổ/NAS khác? | Sao lưu tự động vào `DATA_DIR\backups`; cấu hình được `BACKUP_DIR` trỏ ổ khác/đường dẫn mạng |
| Q5 | Có nhập dữ liệu từ Excel/hệ thống cũ? | **Có, theo mô tả này** (mục 5.9, US-17–US-21): nhập `.xlsx`/`.xls`/`.csv` cho thông tin chung và từng chức năng động bằng biểu mẫu do hệ thống tạo, quy trình 2 bước kiểm tra → xác nhận. Không kết nối trực tiếp CSDL hệ thống cũ (xuất ra biểu mẫu rồi nhập) |
| Q5a | Tệp có dòng lỗi thì có cho nhập phần dòng hợp lệ không? | **Không — toàn bộ hoặc không**: còn ≥ 1 dòng lỗi thì không xác nhận được (409); commit chạy trong 1 transaction. Chế độ "bỏ qua dòng lỗi" có thể bổ sung sau nếu người dùng yêu cầu |
| Q5b | Ai được nhập? | Nhập bản ghi chức năng và nhập hồ sơ chế độ "Chỉ thêm mới": **USER và ADMIN** (vốn được thêm qua form). Chế độ "Chỉ cập nhật" và "Thêm mới hoặc cập nhật" hồ sơ: **chỉ ADMIN** (sửa hàng loạt rủi ro cao) |
| Q5c | Có hỗ trợ `.xls` (Excel 97–2003)? | Có, đọc bằng SheetJS CE 0.20.3 đóng gói sẵn trong repo; cờ `IMPORT_ALLOW_XLS=false` để tắt nếu đơn vị không chấp nhận thư viện ngoài npm registry — khi đó yêu cầu người dùng "Lưu thành .xlsx" |
| Q5d | Dòng bản ghi chức năng trùng bản ghi đã có (cùng nhân sự, mọi giá trị nhập giống hệt) hoặc trùng dòng khác trong tệp? | Đánh dấu "Trùng", mặc định **bỏ qua** (không phải lỗi, không ghi); người nhập chọn được "Vẫn nhập dòng trùng". Nhập bản ghi chức năng chỉ **thêm mới**, không sửa/xóa bản ghi đã có |
| Q5e | Khi cập nhật hồ sơ qua tệp, ô trống nghĩa là gì? | Giữ nguyên giá trị cũ (không xóa giá trị qua nhập; muốn xóa thì sửa trên form) |

Q6 (Mã CBVC) đã chốt — chuyển thành quy tắc A7 (mục 4) và mục 5.4.2.

---

## 1. Mục tiêu

**Ai dùng:** cán bộ phòng Tổ chức cán bộ (USER) và quản trị viên (ADMIN) của một đơn vị y tế ~3.000 nhân sự, truy cập bằng trình duyệt trong mạng LAN, không cần Internet.
**Để làm gì:** lưu trữ tập trung hồ sơ nhân sự (thông tin chung cố định + các **chức năng động** như trình độ chuyên môn, khen thưởng, gia đình… do ADMIN tự thiết kế trường), nhận diện mỗi người bằng một **Mã CBVC** duy nhất, nhập hàng loạt từ Excel/CSV theo biểu mẫu hệ thống tạo, khai thác (tìm kiếm không dấu, lọc, xuất Excel, thống kê) và truy vết thay đổi.
**Thành công khi:**
- ADMIN tạo được một chức năng mới có 5 trường (gồm 1 trường danh mục) và USER nhập được bản ghi trong ≤ 10 phút, **không cần lập trình viên**, không khởi động lại dịch vụ.
- USER tải biểu mẫu của một chức năng, điền 1.000 dòng, tải lên thấy đủ lỗi theo dòng/cột, sửa và nhập thành công mà không cần hỗ trợ IT; tệp 10.000 dòng: kiểm tra ≤ 15 s, ghi ≤ 10 s; tệp có lỗi không ghi bất kỳ dòng nào.
- Không thể tồn tại 2 hồ sơ (kể cả đã xóa mềm) có cùng Mã CBVC (khác hoa/thường hay khoảng trắng đầu/cuối vẫn tính là trùng); gõ một Mã CBVC ở bất kỳ màn hình nào cũng mở đúng 1 người.
- Danh sách/tìm kiếm trên 3.000 nhân sự: API p95 ≤ 300 ms, trang hiển thị xong ≤ 1 s trong LAN, với 30 người dùng đồng thời.
- Cán bộ IT cài đặt trên Windows Server sạch (đã có Node 20) theo `docs/INSTALL-WINDOWS.md` trong ≤ 30 phút; dịch vụ tự chạy lại sau khi khởi động lại máy; có sao lưu tự động hằng ngày.
- Mọi thao tác ghi bị backend chặn (403) nếu sai vai trò; mọi thao tác xóa cần 2 bước xác nhận và được ghi nhật ký.

---

## 2. Phạm vi

### 2.1 Trong phạm vi
1. Đăng nhập bằng tên đăng nhập/mật khẩu (bcrypt + phiên cookie); vai trò `ADMIN`, `USER`; ADMIN quản lý tài khoản.
2. Danh mục của thông tin chung: Đơn vị, Khoa/phòng, danh mục dùng chung (`lookup_items`) — ADMIN thêm/sửa/ẩn/xóa mềm.
3. Bảng thông tin chung (`employees`, cột cố định mục 5.4.2): xem/thêm/sửa (USER, ADMIN), ảnh đại diện, đánh dấu nghỉ việc; xóa mềm (ADMIN). **Mã CBVC** bắt buộc, duy nhất toàn hệ thống, không cấp lại; chỉ ADMIN đổi mã (có nhật ký); tra cứu theo mã từ mọi màn hình.
4. **Chức năng động:** ADMIN tạo/sửa/xóa chức năng, khai báo trường (tên, kiểu, bắt buộc, thứ tự, cho phép lọc, hiện ở bảng), danh mục riêng của chức năng; mỗi nhân sự có nhiều bản ghi/chức năng, nội dung lưu JSON, validate ở backend; giao diện tab/bảng/form tự dựng. Seed sẵn 9 chức năng mặc định.
5. Tệp đính kèm (trường kiểu `file`) và ảnh, lưu trên ổ đĩa máy chủ.
6. Xóa (chức năng, trường, danh mục, mục danh mục, bản ghi, hồ sơ): chỉ ADMIN, xác nhận 2 lần, xóa mềm, có "Thùng rác" khôi phục.
7. Khai thác: tìm không dấu, lọc (cột cố định + trường "cho phép lọc" của chức năng), phân trang, xem hồ sơ, xuất Excel theo bộ lọc, thống kê theo khoa/phòng, loại nhân viên, giới tính, nhóm tuổi.
8. Nhật ký thay đổi (audit) mọi thao tác ghi; ADMIN xem.
9. Đóng gói & cài đặt Windows service, cấu hình cổng/IP LAN, sao lưu/khôi phục; hướng dẫn cài đặt và hướng dẫn ADMIN.
10. **Nhập dữ liệu từ `.xlsx`/`.xls`/`.csv`** (mục 5.9): biểu mẫu do hệ thống tự tạo cho thông tin chung và cho từng chức năng động (cột 1 Mã CBVC + các trường chưa xóa, sheet "Hướng dẫn", sheet "Danh mục"); danh mục nhập bằng mã; kiểm tra (xem trước lỗi, không ghi DB) → xác nhận nhập (toàn bộ hoặc không); 3 chế độ nhập hồ sơ (chỉ thêm mới / chỉ cập nhật / thêm mới hoặc cập nhật); phát hiện trùng; tệp lỗi `.xlsx`; lịch sử nhập; bản ghi nhập đi qua cùng cơ chế version/`search_text`/chỉ mục lọc/audit.

### 2.2 Ngoài phạm vi
- Chấm công, nghỉ phép, lương, hợp đồng, tuyển dụng, đào tạo, đánh giá; báo cáo theo mẫu Bộ (2C…); in lý lịch.
- Nhân viên tự phục vụ; SSO/AD; quên mật khẩu qua email; thông báo.
- Nhập dữ liệu — các phần **không** làm: nhập ảnh/tệp đính kèm qua Excel; sửa/xóa bản ghi chức năng đã có qua Excel (chỉ thêm mới); xóa giá trị hồ sơ qua nhập (ô trống = giữ nguyên); đổi Mã CBVC qua nhập; nhập trạng thái nghỉ việc; nhiều chức năng trong 1 tệp; nhập danh mục, định nghĩa chức năng, tài khoản qua Excel; ánh xạ cột tùy ý (cột phải theo mã kỹ thuật/nhãn của biểu mẫu); `.ods`/Google Sheets; kết nối trực tiếp CSDL hệ thống cũ; xử lý nền/hàng đợi; nhập một phần khi có dòng lỗi.
- Nhiều mã CBVC cho một người, lịch sử mã cũ dùng để tra cứu (mã cũ chỉ còn trong nhật ký); gộp 2 hồ sơ trùng người.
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
- **Mã CBVC** (quy tắc A7): thiếu, rỗng hoặc chỉ khoảng trắng → 400 `staffCode` "Mã CBVC là bắt buộc"; > 20 ký tự → 400; mã được lưu đã chuẩn hóa (trim, IN HOA) — tạo với `" cb001 "` → lưu `CB001`; trùng mã của hồ sơ khác, kể cả khác hoa/thường (`cb001` khi đã có `CB001`) và kể cả hồ sơ đã xóa mềm → 409 `staffCode` "Mã CBVC đã tồn tại" (với hồ sơ đã xóa: "… thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác"). Số CCCD trùng → 409 `idNumber`.
- Ngày sinh tương lai hoặc tuổi < 18; ngày làm chính thức < ngày vào làm; email sai; điện thoại không phải 10 số bắt đầu 0; CCCD không phải 9/12 số; khoa không thuộc đơn vị; id danh mục không tồn tại/sai `type`/đã ẩn (khi đổi giá trị) → 400 lỗi theo trường.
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
- Thành công → xóa mềm (`deleted_at`, `deleted_by`), ghi audit; xóa chức năng ẩn tab và mọi bản ghi của nó; xóa trường ẩn trường khỏi form/bảng/lọc/xuất, **giá trị trong JSON được giữ nguyên** (không validate, không hiển thị) để khôi phục được; xóa hồ sơ ẩn hồ sơ và bản ghi khỏi mọi danh sách/thống kê (Mã CBVC vẫn bị giữ, không cấp lại).
- Thùng rác (ADMIN): liệt kê mục đã xóa mềm, khôi phục → 200 (khôi phục trường chỉ được khi chưa có trường cùng `key` đang hoạt động, nếu không → 409). Không có xóa cứng qua giao diện ở giai đoạn 1.

**US-11 Tìm kiếm & danh sách.** Là người dùng, tôi muốn tìm và lọc nhân sự.
- Từ khóa tìm không phân biệt hoa/thường và **không dấu** ("nguyen van an" khớp "Nguyễn Văn Ấn") trên họ tên, bí danh, mã CBVC, mã 2, điện thoại, CCCD; tùy chọn "tìm cả trong dữ liệu chức năng" → khớp thêm nội dung văn bản/tên danh mục trong bản ghi chức năng. Từ khóa trùng khớp chính xác một Mã CBVC (sau chuẩn hóa) → người đó đứng đầu kết quả.
- Lọc: đơn vị, khoa/phòng, loại nhân viên, chức vụ, chức danh nghề nghiệp, giới tính, trạng thái (mặc định WORKING), khoảng tuổi; và theo trường "cho phép lọc" của chức năng (danh mục: bằng; checkbox: có/không; số, ngày: khoảng; văn bản: chứa, không dấu) — nghĩa "nhân sự có ít nhất 1 bản ghi thỏa".
- Phân trang `pageSize` mặc định 50, tối đa 100 (lớn hơn → 100); có tổng; sắp xếp theo họ tên/mã/ngày sinh. Bộ lọc lưu trên URL.
- Không có kết quả → "Không tìm thấy nhân sự phù hợp" + nút xóa bộ lọc; lỗi mạng → thông báo + nút thử lại.

**US-12 Xem hồ sơ.** Là người dùng, tôi muốn xem toàn bộ hồ sơ (thông tin chung + các tab chức năng) chỉ đọc. Id không tồn tại/đã xóa → trang 404.

**US-13 Xuất Excel.** Là người dùng, tôi muốn xuất danh sách đang lọc.
- Tải `danh-sach-nhan-su-YYYYMMDD.xlsx`: sheet "Nhân sự" với cột đầu là Mã CBVC, tiêu đề tiếng Việt, ngày `dd/MM/yyyy`, danh mục hiện tên; tùy chọn chọn thêm tối đa 5 chức năng → mỗi chức năng 1 sheet (cột Mã CBVC, Họ tên + các trường chưa xóa). Tối đa 5.000 nhân sự (vượt → 400 "Vui lòng thu hẹp bộ lọc"); rỗng → chỉ dòng tiêu đề. 3.000 nhân sự ≤ 5 s.

**US-14 Thống kê.** Là người dùng, tôi muốn xem số lượng nhân sự đang làm việc theo khoa/phòng, loại nhân viên, giới tính, nhóm tuổi (`<30`, `30–39`, `40–49`, `50–59`, `≥60`, giờ VN), lọc theo đơn vị; và theo một trường danh mục "cho phép lọc" của chức năng (số nhân sự có ≥1 bản ghi theo từng mục).
- Tổng mỗi bảng = tổng WORKING cùng bộ lọc; dữ liệu rỗng → 0, không lỗi; ≤ 1 s.

**US-15 Nhật ký thay đổi.** Là ADMIN, tôi muốn biết ai sửa gì, lúc nào.
- Mọi tạo/sửa/xóa/khôi phục (hồ sơ, bản ghi, chức năng, trường, danh mục, tài khoản, đăng nhập thất bại, sao lưu, **nhập dữ liệu**, **đổi Mã CBVC**) → ghi `audit_logs` (người, thời điểm, đối tượng, id, hành động, trước/sau JSON — khi sửa chỉ các trường thay đổi). Bản ghi tạo/sửa do nhập có `import_job_id`; mỗi lần nhập thành công có thêm 1 dòng `IMPORT` tóm tắt.
- ADMIN lọc theo đối tượng/người/khoảng ngày/nhân sự (chọn theo Mã CBVC), phân trang; mỗi dòng liên quan nhân sự hiện Mã CBVC hiện tại + họ tên; trang hồ sơ có mục "Lịch sử thay đổi" (chỉ ADMIN). Nhật ký không sửa/xóa được qua API.

**US-16 Cài đặt, vận hành, sao lưu.** Là cán bộ IT/ADMIN, tôi muốn cài như Windows service và sao lưu đơn giản.
- Chạy `install.cmd` (quyền Administrator) → tạo service "HR Manager", khởi động tự động, mở cổng tường lửa; truy cập `http://<IP-LAN>:<PORT>` từ máy khác thấy trang đăng nhập; khởi động lại máy → dịch vụ tự chạy.
- Sao lưu tự động hằng ngày lúc `BACKUP_TIME` (mặc định 23:00): bản chụp DB nhất quán (online backup, không dừng dịch vụ) + đồng bộ thư mục tệp; giữ `BACKUP_KEEP` (mặc định 30) bản. ADMIN bấm "Sao lưu ngay" → 200 + bản mới trong danh sách. `restore.cmd <tệp>` dừng service, khôi phục, khởi động lại; DB khôi phục mở được và đủ dữ liệu.

**US-17 Tải biểu mẫu nhập.** Là USER/ADMIN, tôi muốn tải biểu mẫu Excel do hệ thống tạo cho thông tin chung hoặc cho một chức năng để điền dữ liệu đúng cấu trúc.
- Given chức năng có 6 trường chưa xóa, không có trường `file` When `GET /api/imports/templates/functions/:functionId` → 200, tệp `mau-nhap-<mã chức năng>-YYYYMMDD.xlsx`; sheet "Dữ liệu" có đúng 7 cột: A = "Mã CBVC *" (mã kỹ thuật `staffCode`), B–G = 6 trường theo `sort_order` (hàng 1 nhãn, hậu tố " *" nếu bắt buộc; hàng 2 `key`); có sheet "Hướng dẫn" (mỗi cột: kiểu, bắt buộc, ràng buộc, định dạng ngày `dd/MM/yyyy`, ví dụ) và sheet "Danh mục" liệt kê Mã + Tên các mục **đang hoạt động** của từng trường danh mục (mục ẩn/xóa không có).
- Trường đã xóa không có trong biểu mẫu; ADMIN thêm trường → lần tải sau có cột mới, không khởi động lại dịch vụ. Trường `file` không bắt buộc bị bỏ khỏi biểu mẫu.
- Chức năng có trường `file` bắt buộc (vd "Tập tin đính kèm") hoặc không còn trường nhập được → 409 "Chức năng này không hỗ trợ nhập từ Excel". Chức năng không tồn tại/đã xóa → 404. Chưa đăng nhập → 401.
- `GET /api/imports/templates/employees` → 200 `mau-nhap-ho-so-YYYYMMDD.xlsx` với cột theo mục 5.9; sheet "Danh mục" gồm đơn vị, khoa/phòng (kèm mã đơn vị), từng loại danh mục chung, giới tính (`NAM`/`NU`).

**US-18 Kiểm tra (xem trước) tệp nhập.** Là USER, tôi muốn tải tệp lên và xem danh sách lỗi theo dòng/cột trước khi ghi.
- Given tệp `.xlsx`/`.xls`/`.csv` đúng biểu mẫu When `POST /api/imports/validate` → 200 `{ importId, totalRows, validRows, errorRows, duplicateRows, toCreate, toUpdate, unchanged, warnings, errors, preview }`; **không bảng nghiệp vụ nào thay đổi** (test đếm `employees`, `function_records`, `record_filter_values`, `audit_logs` trước/sau bằng nhau).
- Lỗi theo dòng (vẫn 200, nằm trong `errors` dạng `{ row, column, key, label, value, message }`, `row` = số hàng thật trong Excel): Mã CBVC trống (lỗi "Mã CBVC là bắt buộc"), không tồn tại hoặc thuộc hồ sơ đã xóa (nhập chức năng); Mã CBVC so khớp sau chuẩn hóa (`" cb001"` khớp `CB001`); trường bắt buộc trống; mã danh mục không thuộc danh mục của trường hoặc mục đã ẩn/xóa (danh mục có "DAIHOC": ô "DH" hoặc "Đại học" → lỗi, "daihoc" → nhận); ngày không đúng `dd/MM/yyyy` hoặc không có thật (31/02/2024); số sai định dạng, ngoài min/max, số nguyên có phần thập phân; quá độ dài; checkbox giá trị lạ; mọi quy tắc US-04 với hồ sơ.
- Lỗi tệp → 400 kèm `details`, không tạo phiên: phần mở rộng/chữ ký tệp sai hoặc lệch nhau; > 10 MB; > 10.000 dòng dữ liệu; > 60 cột; 0 dòng dữ liệu; thiếu cột Mã CBVC; cột lạ/trùng/cột của trường đã xóa hoặc kiểu `file`; thiếu cột trường bắt buộc (khi tạo mới); biểu mẫu của đối tượng khác (sheet `_meta`); CSV không phải UTF-8; `.xls` khi `IMPORT_ALLOW_XLS=false`; `.xlsx` giải nén > 100 MB.
- CSV UTF-8 có BOM và không BOM, phân cách `,` hoặc `;` đều đọc đúng tiếng Việt ("Nguyễn Thị Ánh"). Ô ngày Excel 01/01/1990 → `1990-01-01` (không lệch ngày do múi giờ). Mã CBVC "00123" trong ô định dạng Text giữ nguyên số 0 đầu.
- Chưa đăng nhập → 401; thiếu header CSRF → 403; USER gửi `mode=UPDATE|UPSERT` → 403; `functionId` không tồn tại/đã xóa → 404; chức năng có trường `file` bắt buộc → 409; đang có 2 lượt kiểm tra chạy → 429 "Hệ thống đang xử lý tệp khác, vui lòng thử lại".

**US-19 Xác nhận nhập (toàn bộ hoặc không).** Là USER, tôi muốn xác nhận nhập sau khi tệp hết lỗi để toàn bộ dữ liệu được ghi một lần.
- Given phiên `VALIDATED` của chính tôi có `errorRows = 0` When `POST /api/imports/:id/commit` → 200 `{ created, updated, unchanged, skipped }`; bản ghi mới có `version = 1`, `created_by` = người nhập, `search_text` và `record_filter_values` đúng (tìm `inRecords`/lọc `ff.` thấy ngay); mỗi bản ghi tạo/sửa có 1 audit `CREATE`/`UPDATE` kèm `employee_id` và `import_job_id`, cộng 1 audit `IMPORT` tóm tắt.
- Phiên còn dòng lỗi → 409 "Tệp còn N dòng lỗi", không ghi gì. Dữ liệu thay đổi giữa 2 bước (mục danh mục vừa bị ẩn, hồ sơ vừa bị xóa, Mã CBVC vừa được người khác tạo hoặc đổi, định nghĩa chức năng đổi) → 409 kèm danh sách lỗi mới, không bản ghi nào được ghi.
- Lỗi phát sinh giữa chừng (test giả lập ném lỗi ở dòng thứ 500/1.000) → rollback toàn bộ, số dòng mọi bảng nghiệp vụ không đổi, phiên chuyển `FAILED`.
- Phiên của người khác → 404; phiên đã commit → 409; quá 30 phút kể từ kiểm tra → 410 "Phiên kiểm tra đã hết hạn, vui lòng tải tệp lên lại"; đang có commit khác chạy → 409 `IMPORT_BUSY`; thiếu header CSRF → 403.
- Trùng (nhập chức năng): dòng trùng bản ghi chưa xóa của cùng nhân sự hoặc trùng dòng trước trong tệp → tính vào `duplicateRows`, được đánh dấu trong `preview`/tệp lỗi; `duplicatePolicy=SKIP` (mặc định) → không ghi, đếm vào `skipped`; `ALLOW` → ghi tất cả.
- Hiệu năng: tệp 10.000 dòng kiểm tra ≤ 15 s, commit ≤ 10 s.

**US-20 Nhập hồ sơ thông tin chung.** Là ADMIN (USER chỉ chế độ "Chỉ thêm mới"), tôi muốn thêm/cập nhật hàng loạt thông tin chung từ biểu mẫu.
- `mode=CREATE` (mặc định): Mã CBVC chưa có → tạo hồ sơ `WORKING` với mã đã chuẩn hóa; đã có (so sau chuẩn hóa) → lỗi dòng "Mã CBVC đã tồn tại"; trùng mã hồ sơ đã xóa mềm → lỗi dòng "Mã CBVC thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác".
- `mode=UPDATE`: mã chưa có → lỗi dòng; Mã CBVC chỉ dùng để xác định người, **không đổi được mã qua nhập**; ô trống hoặc cột vắng = giữ nguyên; chỉ trường đổi giá trị được ghi, `version` + 1, audit chỉ trường đổi; dòng không đổi gì → đếm `unchanged`, không ghi, không audit. Hồ sơ sau khi gộp vẫn phải hợp lệ theo US-04.
- `mode=UPSERT`: mã chưa có → tạo, có → cập nhật như trên; kết quả kiểm tra nêu `toCreate`, `toUpdate`, `unchanged`.
- Danh mục nhập bằng mã: đơn vị, khoa/phòng (phải thuộc đơn vị trong dòng, hoặc đơn vị hiện tại khi cập nhật không có cột/ô đơn vị), danh mục chung đúng `type`, giới tính `NAM`/`NU`; mã sai/đã ẩn/đã xóa → lỗi dòng.
- 2 dòng trong tệp cùng Mã CBVC (sau chuẩn hóa, vd `cb001` và `CB001 `) hoặc cùng CCCD → lỗi cả hai dòng; CCCD trùng hồ sơ khác trong DB → lỗi dòng.
- USER gửi `UPDATE`/`UPSERT` → 403 (cả bước kiểm tra và commit).

**US-21 Tệp lỗi & lịch sử nhập.** Là người nhập, tôi muốn tải tệp lỗi để sửa nhanh và xem lại các lần nhập.
- `GET /api/imports/:id/error-file` → 200 `.xlsx` giữ nguyên cột và 2 hàng tiêu đề của biểu mẫu, đủ mọi dòng, thêm cột cuối "Lỗi" (dòng hợp lệ để trống, dòng trùng ghi "Trùng — bỏ qua"); dòng lỗi tô nền đỏ nhạt. Sửa xong tải chính tệp đó lên lại → được nhận (cột "Lỗi" bị bỏ qua). Thư mục phiên đã dọn (> 24 giờ) → 410. Giá trị bắt đầu bằng `=`, `+`, `-`, `@` được ghi dạng văn bản (không thành công thức).
- `GET /api/imports/:id` → thông tin phiên + lỗi phân trang (`page`, `pageSize` ≤ 100).
- `GET /api/imports` → USER chỉ thấy phiên của mình, ADMIN thấy tất cả (lọc người/đối tượng/khoảng ngày); mỗi dòng: thời điểm, người, đối tượng, tên tệp, số dòng, trạng thái, số thêm/cập nhật/bỏ qua. USER mở phiên của người khác → 404.

**US-22 Mã CBVC — định danh nghiệp vụ & đổi mã.** Là ADMIN, tôi muốn mỗi nhân sự có đúng 1 Mã CBVC duy nhất dùng để xác định người ở mọi nơi, và chỉ tôi được đổi mã khi cần.
- Given USER sửa hồ sơ When `PATCH /api/employees/:id` có `staffCode` khác giá trị hiện tại → 403 "Chỉ ADMIN được đổi Mã CBVC" và không lưu trường nào; gửi `staffCode` bằng giá trị hiện tại (sau chuẩn hóa) → bỏ qua, không lỗi.
- Given ADMIN đổi `CB001` → `CB100` (mã mới hợp lệ, chưa dùng) → 200, `version` + 1, audit `UPDATE` với `before.staffCode = "CB001"`, `after.staffCode = "CB100"`; mọi bản ghi chức năng, ảnh, tệp, nhật ký cũ vẫn gắn đúng người (liên kết bằng `employee_id`, không theo mã); `search_text` cập nhật — tìm `CB100` ra người đó, tìm `CB001` không ra.
- ADMIN đổi sang mã trùng hồ sơ khác (kể cả khác hoa/thường hoặc hồ sơ đã xóa mềm) hoặc sang mã đã từng được dùng → 409 `staffCode`; mã rỗng/khoảng trắng → 400; > 20 ký tự → 400. Mã cũ sau khi đổi **không được cấp lại** cho hồ sơ khác (409) — mã cũ được giữ trong bảng `staff_code_history`.
- Tra cứu theo mã: `GET /api/employees/by-code/:staffCode` → 200 hồ sơ (so sau chuẩn hóa, `cb001` tìm ra `CB001`); không có/đã xóa → 404. Frontend `/employees/code/:staffCode` chuyển tới `/employees/:id`; mọi màn hình liên quan nhân sự (danh sách, tiêu đề hồ sơ, form, nhật ký, thùng rác, kết quả/lịch sử nhập, xuất Excel) hiện Mã CBVC.
- Hai request đồng thời tạo cùng mã → đúng 1 request 201, request còn lại 409 (UNIQUE index ở DB bảo đảm, không chỉ kiểm tra ở ứng dụng).

---

## 4. Giả định, phân quyền & ràng buộc

**Giả định:** A1 — Q1–Q5e. A2 — Múi giờ `Asia/Ho_Chi_Minh`; tuổi tính ở backend. A3 — Hiển thị ngày `dd/MM/yyyy`, API `YYYY-MM-DD`. A4 — Seed: tài khoản `admin` với mật khẩu ngẫu nhiên in ra console lần chạy đầu và bắt đổi ở lần đăng nhập đầu; danh mục chung đầy đủ (54 dân tộc, tôn giáo, quốc tịch…); 9 chức năng mặc định (5.5); `seed:demo` thêm 50 nhân sự mẫu, `seed:large` 3.000 nhân sự × ~10 bản ghi (chỉ dùng đo hiệu năng). A5 — Máy chủ Windows 10/11 hoặc Server 2016+, x64, ≥ 4 GB RAM, đã cài Node 20 LTS (bộ cài MSI offline). A6 — Mã của danh mục (đơn vị, khoa/phòng, danh mục chung, mục danh mục chức năng) là khóa nhập liệu ổn định; ADMIN không đổi mã mục đang dùng trong biểu mẫu đã phát hành.
**A7 — Quy tắc Mã CBVC (đã chốt Q6):** mỗi nhân sự có đúng 1 Mã CBVC — định danh nghiệp vụ chính trên toàn hệ thống. Bắt buộc; ≤ 20 ký tự; chuẩn hóa khi lưu và khi so khớp: trim + IN HOA (so khớp không phân biệt hoa/thường); duy nhất **kể cả hồ sơ đã xóa mềm**, không cấp lại (kể cả mã cũ sau khi đổi); UNIQUE index ở DB. Chỉ ADMIN được đổi mã, mỗi lần đổi ghi nhật ký. Liên kết nội bộ (bản ghi chức năng, ảnh, tệp, nhật ký) dùng `employees.id`, không phụ thuộc mã. Nhập Excel, tìm kiếm, xuất Excel, tham chiếu giữa các màn hình dùng Mã CBVC để xác định người. Mã 2 tùy chọn, không duy nhất.

| Thao tác | ADMIN | USER |
|----------|:-----:|:----:|
| Xem danh sách, hồ sơ, thống kê, xuất Excel, tải tệp | ✔ | ✔ |
| Thêm/sửa hồ sơ (đặt Mã CBVC khi tạo mới), ảnh, bản ghi chức năng, tải tệp lên | ✔ | ✔ |
| Đổi Mã CBVC của hồ sơ đã có | ✔ | ✘ |
| Tải biểu mẫu nhập; nhập bản ghi chức năng; nhập hồ sơ chế độ "Chỉ thêm mới"; xem/tải tệp lỗi và lịch sử nhập **của mình** | ✔ | ✔ |
| Nhập hồ sơ chế độ "Chỉ cập nhật"/"Thêm mới hoặc cập nhật"; xem lịch sử nhập của mọi người | ✔ | ✘ |
| Mọi thao tác xóa (2 bước), thùng rác, khôi phục | ✔ | ✘ |
| Chức năng, trường, danh mục (chung & riêng), tài khoản, nhật ký, sao lưu | ✔ | ✘ |

**Ràng buộc phi chức năng:**
- Trình duyệt Chrome/Edge mới nhất, rộng ≥ 1280px; không gọi tài nguyên Internet (font, CDN) — mọi thứ đóng gói sẵn.
- Hiệu năng (dữ liệu `seed:large`, 30 phiên đồng thời bằng autocannon): danh sách/tìm kiếm p95 ≤ 300 ms; tải hồ sơ + bản ghi ≤ 300 ms; thống kê ≤ 1 s; xuất 3.000 dòng ≤ 5 s; nhập 10.000 dòng: kiểm tra ≤ 15 s, commit ≤ 10 s; không lỗi `SQLITE_BUSY`.
- Bảo mật: bcrypt cost 10; cookie HttpOnly + SameSite=Strict; API ghi yêu cầu header `X-Requested-With: hr-manager` (chống CSRF); kiểm tra quyền ở backend mọi endpoint; tệp lưu tên UUID ngoài thư mục web, chỉ phục vụ qua API có xác thực; `helmet`; giới hạn body JSON 1 MB; tệp nhập (multipart) ≤ 10 MB, chống zip bomb và chèn công thức (mục 5.9).
- Chất lượng: TypeScript `strict`, ESLint sạch; mọi tiêu chí có mã HTTP có test Vitest + Supertest.
- CSDL: chỉ dùng SQL chuẩn qua Kysely; phần đặc thù SQLite (PRAGMA, `json_*`) gói trong `backend/src/db/dialect.ts` để chuyển PostgreSQL.

---

## 5. Kiến trúc

### 5.1 Công nghệ
| Lớp | Lựa chọn |
|-----|----------|
| Chung | Node.js 20 LTS, TypeScript, npm workspaces (`backend`, `frontend`) |
| Backend | Express 4, **better-sqlite3** (SQLite WAL, 1 tệp) + **Kysely** (query builder có kiểu, migration), Zod, `bcryptjs` (thuật toán bcrypt, không cần biên dịch native), `express-session` + store SQLite tự viết (bảng `sessions`), multer, exceljs, helmet, pino (log ra tệp), node-cron (sao lưu); nhập dữ liệu: `csv-parse`, SheetJS CE `xlsx` 0.20.3 (tarball vendor, chỉ đọc `.xls`), `yauzl` (kiểm tra zip) — lý do ở 5.9 |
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
├── docs/  PLAN.md  UI-SPEC.md  REVIEW.md  INSTALL-WINDOWS.md (B21)  ADMIN-GUIDE.md (F15)
├── backend/
│   ├── .env.example  package.json  tsconfig.json  vitest.config.ts
│   ├── vendor/ xlsx-0.20.3.tgz                     # SheetJS CE, cài qua "file:vendor/…" (offline)
│   ├── src/
│   │   ├── server.ts  app.ts  config.ts            # config đọc .env: HOST, PORT, DATA_DIR, BACKUP_*, SESSION_SECRET, IMPORT_*
│   │   ├── db/   connection.ts  dialect.ts  schema.ts (kiểu Kysely)  migrations/  seed/{base,functions,demo,large}.ts
│   │   ├── lib/  errors.ts  normalize.ts (bỏ dấu)  staff-code.ts (chuẩn hóa Mã CBVC)  age.ts  audit.ts  confirm-token.ts  soft-delete.ts  files.ts  excel.ts  backup.ts  pagination.ts
│   │   ├── middleware/ session.ts  auth.ts  rbac.ts  csrf.ts  validate.ts  errorHandler.ts
│   │   └── modules/ auth/ users/ units/ departments/ lookups/ employees/ files/
│   │                functions/ (định nghĩa: functions, fields, catalogs, items)
│   │                records/ (bản ghi + dynamic-validator.ts + indexer.ts)
│   │                import/ (routes, service, jobs, template, columns-employee, columns-function,
│   │                         parsers/{index,xlsx,xls,csv}, cells, function-importer, employee-importer,
│   │                         duplicates, error-file)
│   │                stats/ audit/ delete-requests/ trash/ system/ (backup, thông tin hệ thống)
│   └── tests/  helpers.ts  *.test.ts  fixtures/import/  perf/{load,import}.ts
├── frontend/src/
│   ├── api/  auth/  router.tsx  utils/
│   ├── components/ layout/  ui/ (Button, Input, Combobox, DateInput, Table, Modal, Tabs, Pagination, EmptyState, Toast, ConfirmDeleteDialog 2 bước, PhotoUpload, FileUpload)
│   ├── features/dynamic/ FieldInput.tsx  FieldDisplay.tsx  buildZod.ts  RecordTab.tsx  RecordFormModal.tsx  FunctionFilter.tsx
│   └── pages/ login/ employees/{List,Edit,View,ByCode}  import/{ImportPage,ImportResult,ImportHistory}  admin/{functions,lookups,users,audit,trash,system}  stats/  errors/
└── scripts/
    ├── build-release.mjs                 # build 2 phía → release/hr-manager-<ver>/
    └── windows/ install.cmd  uninstall.cmd  service-install.js  service-uninstall.js  backup-now.cmd  restore.cmd  nssm-install.cmd
```
Dữ liệu chạy thật nằm ngoài thư mục cài đặt: `DATA_DIR` (mặc định `C:\HRManagerData\`) gồm `hr.db`, `uploads\{photos,files}\`, `imports\` (tạm, tự dọn sau 24 giờ, không sao lưu), `backups\`, `logs\`.

### 5.3 Quy ước API
- Tiền tố `/api`, JSON. Lỗi: `{ "error": { "code", "message" (tiếng Việt), "details": { field: msg } } }`; 500 không lộ stack.
- Phân trang `page`, `pageSize` → `{ data, total, page, pageSize }`. Bản ghi có `version` (khóa lạc quan): PATCH gửi `version`, lệch → 409.
- Mọi bảng nghiệp vụ có `created_at/by`, `updated_at/by`, `deleted_at/by` (xóa mềm); truy vấn mặc định lọc `deleted_at IS NULL`.
- Mọi response có nhân sự (danh sách, chi tiết, bản ghi, audit, thùng rác, kết quả nhập) kèm `staffCode` hiện tại để hiển thị; tham số đường dẫn nội bộ vẫn là `id`.

### 5.4 Mô hình dữ liệu (SQLite, id INTEGER tự tăng)

**5.4.1 Hệ thống & danh mục chung**
- `users`: `username` unique, `full_name`, `password_hash`, `role` (`ADMIN`|`USER`), `is_active`, `must_change_password`, `failed_count`, `locked_until`.
- `sessions`: `sid` PK, `user_id`, `data`, `expires_at` (index).
- `audit_logs`: `user_id`, `action` (`CREATE|UPDATE|DELETE|RESTORE|LOGIN_FAILED|BACKUP|IMPORT`), `entity`, `entity_id`, `employee_id?`, `import_job_id?` (thêm ở migration `003_import`), `before?`, `after?` (JSON text), `created_at`. Index (`entity`,`entity_id`), (`employee_id`), (`created_at`), (`import_job_id`).
- `delete_tokens`: `token` (32 byte ngẫu nhiên, lưu hash), `user_id`, `entity`, `entity_id`, `confirm_text`, `expires_at`, `used_at`.
- `units`: `code` unique, `name`, `sort_order`, `is_active`. `departments`: `unit_id`, `code` unique, `name`, `sort_order`, `is_active`.
- `lookup_items`: `type`, `code`, `name`, `sort_order`, `is_active`; unique(`type`,`code`). `type`: `POSITION`, `PROFESSIONAL_TITLE`, `EMPLOYEE_TYPE`, `LABOR_TYPE`, `MAIN_JOB`, `ETHNICITY`, `NATIONALITY`, `RELIGION`, `ISSUE_PLACE`, `MARITAL_STATUS`, `EDUCATION_LEVEL`, `MEDICAL_SPECIALTY_TYPE`, `SPECIALTY_GROUP`, `STATE_MGMT_GROUP`, `LEADERSHIP_GROUP` (khai báo 1 chỗ: `backend/src/modules/lookups/types.ts`, kèm nhãn tiếng Việt).
- `files`: `uuid`, `original_name`, `mime`, `size`, `kind` (`PHOTO|ATTACHMENT`), `record_id?`, `created_by`, `created_at`.

**5.4.2 `employees` (bảng thông tin chung — cột cố định)** — (DM) = chọn từ danh mục, còn lại nhập tay.
- Định danh & công tác: `full_name`*, `staff_code`* (mã CBVC — xem quy tắc dưới), `code2`, `alias` (bí danh), `gender`* (`MALE|FEMALE`), `date_of_birth`* (date), `photo_file_id`, `unit_id`* (DM units), `department_id`* (DM departments), `position_id` (DM chức vụ), `professional_title_id` (DM chức danh nghề nghiệp), `employee_type_id`* (DM loại nhân viên), `labor_type_id` (DM loại lao động), `main_job_id` (DM công việc chính), `official_date` (ngày làm chính thức), `start_date` (ngày vào làm), `status` (`WORKING|LEFT`), `left_date`.
- Liên hệ & giấy tờ: `email`, `phone`, `ethnicity_id`, `nationality_id`, `religion_id` (DM), `id_number` (CMND/CCCD, unique khi có), `id_issue_date`, `id_issue_place_id` (DM), `social_insurance_no`, `social_insurance_date`, `health_insurance_no`, `marital_status_id`, `education_level_id` (DM trình độ văn hóa).
- Địa chỉ & phân nhóm: `permanent_address`, `temporary_address`, `hometown` (quê quán), `birth_place`, `medical_specialty_type_id`, `specialty_group_id`, `state_mgmt_group_id`, `leadership_group_id` (DM), `note` (ghi chú), `evaluation` (nhận xét).
- Hệ thống: `search_text` (họ tên + bí danh + mã + mã 2 + điện thoại + CCCD, chữ thường bỏ dấu), `version`, cột audit/xóa mềm. Index: `search_text`, `department_id`, `unit_id`, `employee_type_id`, `gender`, `status`, `date_of_birth`, `deleted_at`.
- **Quy tắc `staff_code` (A7):** `NOT NULL`, ≤ 20 ký tự; luôn lưu dạng chuẩn hóa `normalizeStaffCode(s) = trim(s).toUpperCase()` (hàm duy nhất trong `backend/src/lib/staff-code.ts`, dùng cho lưu, tìm, nhập, tra cứu); `UNIQUE INDEX ux_employees_staff_code ON employees(staff_code)` **không** có điều kiện `deleted_at` (hồ sơ đã xóa mềm vẫn giữ mã). Vi phạm UNIQUE từ DB được ánh xạ thành 409 `staffCode`.
- `staff_code_history` (chặn cấp lại mã cũ): `employee_id`, `old_code` (đã chuẩn hóa, UNIQUE), `new_code`, `changed_by`, `changed_at`. Tạo/đổi mã kiểm tra mã mới không có trong `employees.staff_code` lẫn `staff_code_history.old_code` → nếu có: 409. Đổi mã ghi dòng lịch sử + audit `UPDATE` trong cùng transaction.

**5.4.3 Chức năng động**
- `functions`: `code` unique (slug), `name` unique, `description`, `sort_order`, `is_active`, xóa mềm.
- `function_catalogs`: `function_id`, `name` (vd "Loại bằng"); unique(`function_id`,`name`).
- `function_catalog_items`: `catalog_id`, `code`, `name`, `sort_order`, `is_active`; unique(`catalog_id`,`code`).
- `function_fields`: `function_id`, `key` (slug bất biến; unique(`function_id`,`key`) trong các trường chưa xóa), `label`, `type` (`text|number|date|catalog|checkbox|file`), `required`, `sort_order`, `filterable`, `show_in_list`, `options` JSON (`multiline`, `maxLength`, `integer`, `min`, `max`, `catalogId`), xóa mềm.
- `function_records`: `function_id`, `employee_id`, `data` (JSON text `{ key: value }`; catalog = id mục, file = id tệp, date = `YYYY-MM-DD`, checkbox = boolean), `search_text` (giá trị text + tên mục danh mục + tên tệp, bỏ dấu), `version`, audit, xóa mềm. Index (`employee_id`,`function_id`), (`function_id`).
- `record_filter_values` (chỉ mục lọc, chỉ cho trường `filterable`): `record_id`, `field_id`, `employee_id`, `v_text` (đã bỏ dấu), `v_num`, `v_date`. Index (`field_id`,`v_num`), (`field_id`,`v_date`), (`field_id`,`v_text`), (`employee_id`). Ghi lại trong cùng transaction khi lưu bản ghi; dựng lại khi bật/tắt `filterable`.

**Giới hạn dữ liệu JSON & cách xử lý:** không có index trên từng khóa JSON, không ràng buộc khóa ngoại cho id danh mục/tệp trong JSON, không sắp xếp/thống kê tùy ý theo trường JSON. Xử lý: (1) tìm toàn văn qua cột `search_text` của bản ghi (LIKE trên chuỗi bỏ dấu — với ~30.000 bản ghi < 100 ms; nếu chậm, nâng cấp FTS5 trong `dialect.ts`); (2) lọc/thống kê chỉ trên trường `filterable` qua `record_filter_values`, giới hạn 8 trường/chức năng; (3) toàn vẹn danh mục/tệp do `dynamic-validator.ts` kiểm tra ở backend, mục danh mục không bao giờ xóa cứng nên id luôn phân giải được tên.

**5.4.4 Nhập dữ liệu** (migration `003_import`)
- `import_jobs`: `uuid` unique (dùng làm `:id` trên API), `user_id`, `target` (`EMPLOYEE|FUNCTION_RECORD`), `function_id?`, `mode` (`CREATE|UPDATE|UPSERT`; nhập chức năng luôn `CREATE`), `duplicate_policy` (`SKIP|ALLOW`), `original_name`, `format` (`xlsx|xls|csv`), `size`, `status` (`VALIDATED|COMMITTED|FAILED|EXPIRED`), `total_rows`, `valid_rows`, `error_rows`, `duplicate_rows`, `created_count`, `updated_count`, `unchanged_count`, `skipped_count`, `definition_hash` (băm định nghĩa trường/cột lúc kiểm tra), `message?` (lý do FAILED), `created_at`, `expires_at` (+30 phút), `committed_at?`. Index (`user_id`,`created_at`), (`created_at`). Không xóa (là nhật ký nhập).
- Tệp phiên: `DATA_DIR\imports\<uuid>\` gồm `source.<ext>` (tệp gốc), `rows.json` (giá trị thô đã đọc theo cột), `result.json` (lỗi, trùng, kết quả từng dòng). Xóa sau 24 giờ bởi job dọn tệp (B08).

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

Quy tắc liên trường (vd "Đến ngày ≥ Từ ngày") không có trong giai đoạn 1 (ngoài phạm vi trường tính toán); ghi trong ADMIN-GUIDE. Mã mục danh mục seed là chữ in hoa không dấu (vd `DAIHOC`, `THACSI`) để dùng khi nhập Excel. Chức năng "Tập tin đính kèm" không nhập được qua Excel (có trường `file` bắt buộc).

### 5.6 API chính
| Method | Đường dẫn | Quyền | Ghi chú |
|--------|-----------|-------|---------|
| GET | `/api/health` | công khai | phiên bản, trạng thái DB |
| POST/POST/GET/POST | `/api/auth/login`, `/logout`, `/me`, `/change-password` | —/đăng nhập | |
| GET/POST, PATCH, POST | `/api/users`, `/api/users/:id`, `/api/users/:id/reset-password` | ADMIN | |
| GET; POST/PATCH | `/api/units`, `/api/departments?unitId=`, `/api/lookups/types`, `/api/lookups/:type?active=` (+ `/:id`) | đọc: mọi; ghi: ADMIN | |
| GET | `/api/employees` | mọi | `q, inRecords, unitId, departmentId, employeeTypeId, positionId, professionalTitleId, gender, status, ageFrom, ageTo, ff.<fieldId>=v`, `ff.<fieldId>.from/.to`, `sort, page, pageSize` |
| GET | `/api/employees/export?…&functions=1,3` | mọi | cùng bộ lọc → `.xlsx` |
| GET | `/api/employees/by-code/:staffCode` | mọi | tra cứu theo Mã CBVC (so sau chuẩn hóa) → hồ sơ; 404 không có/đã xóa |
| POST/GET/PATCH | `/api/employees`, `/api/employees/:id` | mọi; đổi `staffCode` khi PATCH chỉ ADMIN | GET kèm tên danh mục; `staffCode` thiếu 400, trùng 409 |
| PUT/GET | `/api/employees/:id/photo` | mọi | multipart / ảnh |
| POST / GET | `/api/files` (multipart) / `/api/files/:id` | mọi | tải lên trả `fileId` / tải xuống |
| GET | `/api/functions` | mọi | định nghĩa đầy đủ (chức năng hoạt động + trường + danh mục + mục) để frontend dựng giao diện; ETag |
| POST/PATCH | `/api/functions`, `/api/functions/:id` | ADMIN | |
| POST/PATCH | `/api/functions/:id/fields`, `/api/fields/:id`; PUT `/api/functions/:id/fields/order` | ADMIN | |
| POST/PATCH | `/api/functions/:id/catalogs`, `/api/catalogs/:id`, `/api/catalogs/:id/items`, `/api/catalog-items/:id` | ADMIN | |
| GET/POST, PATCH | `/api/employees/:id/records?functionId=`, `/api/employees/:id/records/:recordId` | mọi | body `{ functionId, data, version }` |
| GET | `/api/imports/templates/employees` | mọi | biểu mẫu hồ sơ `.xlsx` |
| GET | `/api/imports/templates/functions/:functionId` | mọi | biểu mẫu chức năng `.xlsx`; 404 không tồn tại/đã xóa; 409 có trường `file` bắt buộc/không còn trường nhập được |
| POST | `/api/imports/validate` | mọi; `mode=UPDATE\|UPSERT` chỉ ADMIN | multipart: `file`, `target` (`employees`\|`function`), `functionId?`, `mode?` (mặc định `CREATE`), `duplicatePolicy?` (mặc định `SKIP`) → 200 kết quả kiểm tra (không ghi bảng nghiệp vụ); 400 lỗi tệp/cấu trúc; 429 quá tải |
| GET | `/api/imports` | mọi (USER: chỉ của mình) | lịch sử: `userId` (ADMIN), `target`, `from`, `to`, phân trang |
| GET | `/api/imports/:id?page=&pageSize=` | người tạo / ADMIN | thông tin phiên + lỗi phân trang |
| GET | `/api/imports/:id/error-file` | người tạo / ADMIN | `.xlsx` kèm cột "Lỗi"; 410 khi tệp phiên đã dọn |
| POST | `/api/imports/:id/commit` | chỉ người tạo phiên | 200 `{created, updated, unchanged, skipped}`; 409 còn lỗi/đã commit/dữ liệu đổi/`IMPORT_BUSY`; 410 hết hạn; 404 phiên của người khác |
| POST | `/api/delete-requests` | ADMIN | `{entity, id}` → `{token, confirmText, impact}` |
| DELETE | `/api/{employees|records|functions|fields|catalogs|catalog-items|lookups/:type|units|departments}/:id` | ADMIN | body `{confirmToken, confirmText}` |
| GET / POST | `/api/trash?entity=` / `/api/trash/:entity/:id/restore` | ADMIN | |
| GET | `/api/stats/summary?unitId=`, `/api/stats/function-field/:fieldId?unitId=` | mọi | |
| GET | `/api/audit?entity=&userId=&employeeId=&staffCode=&from=&to=` | ADMIN | `staffCode` tra theo mã hiện tại |
| GET / POST / GET | `/api/system/backups`, `/api/system/backups` (sao lưu ngay), `/api/system/backups/:name/download` | ADMIN | |

`entity` hợp lệ: `employee, record, function, field, catalog, catalogItem, lookup, unit, department`. Endpoint lạ → 404.

### 5.7 Màn hình (chi tiết trong UI-SPEC)
`/login`, `/change-password`; `/employees` (danh sách + lọc cố định + panel "Lọc theo chức năng" + xuất Excel + nút "Nhập từ Excel"; ô "Mở theo Mã CBVC" trên thanh trên cùng); `/employees/new`, `/employees/:id/edit` (ảnh + thông tin chung; tab "Thông tin 1", "Thông tin 2", sau đó tab chức năng theo `sort_order`; ô Mã CBVC chỉ đọc với USER khi sửa, ADMIN đổi qua nút "Đổi mã" có hộp xác nhận); `/employees/:id` (chỉ đọc, tiêu đề "Mã CBVC — Họ tên", lịch sử cho ADMIN); `/employees/code/:staffCode` (chuyển tới hồ sơ hoặc 404); `/import` (mọi vai trò: chọn đối tượng → tải biểu mẫu → tải tệp lên → xem lỗi → xác nhận), `/import/history` (lịch sử nhập; tham số `?target=function&functionId=` để mở sẵn đối tượng); `/stats`; ADMIN: `/admin/functions` (danh sách) → `/admin/functions/:id` (tab Trường: bảng kéo thả thứ tự + modal trường; tab Danh mục: danh mục trái, mục phải; xem trước form), `/admin/lookups`, `/admin/users`, `/admin/audit`, `/admin/trash`, `/admin/system` (sao lưu, thông tin máy chủ); `/403`, `/404`.

### 5.8 Đóng gói & triển khai Windows
- `npm run release` → `release/hr-manager-<ver>/`: `backend/dist`, `frontend/dist`, `node_modules` production (better-sqlite3 prebuild win-x64 cho Node 20 — chạy `npm ci --omit=dev` trên máy Windows build hoặc tải prebuild `--platform=win32 --arch=x64`), `.env.example`, `scripts/windows/*`. Nén thành `.zip` để chép bằng USB.
- `install.cmd` (chạy Administrator): kiểm tra `node -v` = 20.x; tạo `DATA_DIR`; sinh `.env` (hỏi PORT mặc định 8080, HOST mặc định `0.0.0.0`, sinh `SESSION_SECRET` ngẫu nhiên); chạy migration + seed cơ bản (in mật khẩu admin); `node service-install.js` (node-windows, tên "HR Manager", tự khởi động, tự khởi động lại khi lỗi); `netsh advfirewall firewall add rule name="HR Manager" dir=in action=allow protocol=TCP localport=<PORT> profile=domain,private`; in địa chỉ `http://<IP-LAN>:<PORT>`.
- Phương án NSSM: `nssm-install.cmd` dùng `nssm install "HR Manager" "C:\Program Files\nodejs\node.exe" backend\dist\server.js`, `AppDirectory`, `AppStdout` → `DATA_DIR\logs`.
- Đổi cổng/IP: sửa `.env` (`PORT`, `HOST` = IP LAN cụ thể nếu muốn chỉ nghe 1 card mạng) → khởi động lại service (`sc stop/start "HR Manager"` hoặc services.msc) → cập nhật rule tường lửa.
- Sao lưu: `better-sqlite3 db.backup()` → `backups\hr-YYYYMMDD-HHmm.db` + sao chép tệp mới trong `uploads\` sang `backups\uploads\` (chỉ thêm, không xóa); xoay vòng giữ `BACKUP_KEEP` bản DB. `backup-now.cmd` gọi cùng hàm qua `node backend/dist/cli.js backup`. Khôi phục: `restore.cmd <tệp.db>` → dừng service → đổi tên `hr.db` hiện tại thành `hr.db.before-restore` → chép bản sao lưu (xóa `-wal`, `-shm`) → khởi động service.
- Nâng cấp phiên bản: dừng service, thay thư mục cài đặt (giữ `.env`), khởi động — migration tự chạy khi khởi động, tự sao lưu DB trước khi migrate.

### 5.9 Nhập dữ liệu từ Excel/CSV

**Đối tượng nhập (`target`):** `employees` (thông tin chung) hoặc `function` (bản ghi của **một** chức năng động, kèm `functionId`). Mỗi tệp chỉ một đối tượng. Người được xác định bằng Mã CBVC (A7), so khớp sau `normalizeStaffCode`.

**Biểu mẫu** (hệ thống tự tạo bằng exceljs tại thời điểm tải, theo định nghĩa hiện hành):
- Sheet "Dữ liệu": hàng 1 = nhãn (in đậm, trường bắt buộc có hậu tố " *"), hàng 2 = mã kỹ thuật (chữ xám nghiêng), cố định 2 hàng đầu; dữ liệu từ hàng 3. Cột A luôn là "Mã CBVC *" / `staffCode`. Chức năng: từ cột B là các trường **chưa xóa** có kiểu khác `file`, theo `sort_order`, mã kỹ thuật = `key` (chức năng có N trường nhập được → 1 + N cột). Hồ sơ: cột theo bảng dưới. Cột Mã CBVC, điện thoại, CCCD, số BHXH/BHYT, cột mã danh mục định dạng Text (giữ số 0 đầu); cột ngày định dạng `dd/mm/yyyy`; cột danh mục có data validation dạng danh sách trỏ sheet "Danh mục" (chỉ hỗ trợ chọn — backend vẫn kiểm tra).
- Sheet "Hướng dẫn": quy tắc chung (không sửa hàng 1–2, không chèn/xóa cột, mỗi dòng 1 bản ghi, tối đa 10.000 dòng/10 MB, ngày `dd/MM/yyyy`, danh mục nhập **MÃ**, Mã CBVC bắt buộc và không phân biệt hoa/thường, tệp đính kèm/ảnh không nhập được, có lỗi thì không dòng nào được nhập, CSV phải lưu "CSV UTF-8") + bảng mỗi cột: Cột, Tên trường, Mã kỹ thuật, Kiểu, Bắt buộc, Ràng buộc (độ dài, min/max, số nguyên, nhiều dòng), Ví dụ.
- Sheet "Danh mục": mỗi trường kiểu danh mục 2 cột (Mã, Tên) — tiêu đề là tên trường — liệt kê mục đang hoạt động, chưa xóa, theo `sort_order`.
- Sheet ẩn `_meta`: `target`, mã chức năng, `definitionHash`, thời điểm tạo. Tệp tải lên có `_meta` khác đối tượng đang chọn → 400 "Biểu mẫu không đúng đối tượng/chức năng"; `definitionHash` khác hiện tại → chỉ thêm `warnings` "Biểu mẫu cũ, định nghĩa đã thay đổi" (cột vẫn ánh xạ theo mã kỹ thuật).
- Trường `file` không bắt buộc bị bỏ qua. Chức năng có trường `file` bắt buộc hoặc không còn trường nhập được → không tạo biểu mẫu, không nhận nhập (409) vì bản ghi nhập sẽ luôn thiếu tệp.

**Cột biểu mẫu hồ sơ** (theo thứ tự; `*` = bắt buộc khi tạo mới): `staffCode`* Mã CBVC, `fullName`* Họ tên, `code2` Mã 2, `alias` Bí danh, `gender`* Giới tính (mã `NAM`/`NU`), `dateOfBirth`* Ngày sinh, `unitCode`* Mã đơn vị, `departmentCode`* Mã khoa/phòng, `positionCode`, `professionalTitleCode`, `employeeTypeCode`*, `laborTypeCode`, `mainJobCode`, `officialDate`, `startDate`, `email`, `phone`, `ethnicityCode`, `nationalityCode`, `religionCode`, `idNumber`, `idIssueDate`, `idIssuePlaceCode`, `socialInsuranceNo`, `socialInsuranceDate`, `healthInsuranceNo`, `maritalStatusCode`, `educationLevelCode`, `permanentAddress`, `temporaryAddress`, `hometown`, `birthPlace`, `medicalSpecialtyTypeCode`, `specialtyGroupCode`, `stateMgmtGroupCode`, `leadershipGroupCode`, `note`, `evaluation`. Cột `…Code` của danh mục chung tra theo `lookup_items(type, code)` đúng `type`. Không nhập: ảnh, `status`, `leftDate` (hồ sơ tạo mới luôn `WORKING`); không đổi Mã CBVC qua nhập.

**Đọc tệp:**
- Nhận diện định dạng theo phần mở rộng **và** chữ ký: `.xlsx` = ZIP (`50 4B 03 04`), `.xls` = OLE2 (`D0 CF 11 E0`), `.csv` = văn bản; lệch → 400.
- Sheet dữ liệu: sheet tên "Dữ liệu", không có thì sheet đầu tiên. Nhận diện cột: nếu ô A2 = `staffCode` thì hàng 2 là hàng mã kỹ thuật, dữ liệu từ hàng 3; nếu không, so hàng 1 với nhãn trường (không dấu, không phân biệt hoa thường, bỏ " *"), dữ liệu từ hàng 2. Thứ tự cột không bắt buộc (ánh xạ theo mã/nhãn).
- Bỏ qua dòng trống hoàn toàn và cột "Lỗi" (`_errors`) của tệp lỗi. Số dòng báo lỗi = số hàng thật trong Excel/CSV.
- Lỗi cấu trúc → 400, không tạo phiên: thiếu cột Mã CBVC; cột lạ hoặc trùng; cột của trường đã xóa/kiểu `file`; thiếu cột của trường bắt buộc (chức năng; hồ sơ chế độ `CREATE`/`UPSERT`); 0 dòng dữ liệu; > 10.000 dòng; > 60 cột; mã kỹ thuật `__proto__`/`constructor`/`prototype`.

**Chuyển đổi giá trị ô** (rồi mới chạy validator nghiệp vụ chung):

| Kiểu | Chấp nhận | Lỗi / ghi chú |
|------|-----------|---------------|
| Văn bản | chuỗi; số đổi sang chuỗi (không thêm `.0`); trim | độ dài như form (500/4.000; hồ sơ theo schema B07) |
| Số | ô số; chuỗi chỉ gồm chữ số, dấu `-` đầu, tối đa 1 dấu thập phân `,` hoặc `.` | dấu phân cách hàng nghìn không chấp nhận; trường số nguyên có `,`/`.` → lỗi; min/max |
| Ngày | ô ngày Excel (lấy thành phần UTC — exceljs/SheetJS trả Date UTC — không lệch múi giờ); chuỗi `d/M/yyyy` hoặc `dd/MM/yyyy`; số serial Excel (hệ 1900) | ngày không có thật → lỗi; lưu `YYYY-MM-DD` |
| Danh mục | **MÃ** mục (trim, không phân biệt hoa thường, giữ dấu) thuộc đúng danh mục của trường, đang hoạt động, chưa xóa | "Mã 'DH' không có trong danh mục 'Loại bằng' (xem sheet Danh mục)"; mục đã ẩn/xóa → lỗi |
| Checkbox | `Có`/`Không`, `x`/trống, `1`/`0`, `TRUE`/`FALSE` (cả ô logic); không phân biệt hoa thường, không dấu | trống = không; giá trị khác → lỗi |
| Công thức | lấy giá trị kết quả đã lưu trong tệp | không có kết quả → lỗi "Ô chứa công thức chưa tính" |
| Mã CBVC | `normalizeStaffCode` (trim + IN HOA), số đổi sang chuỗi không `.0` | trống → lỗi "Mã CBVC là bắt buộc"; > 20 ký tự → lỗi; nhập chức năng: không có/đã xóa → lỗi; hồ sơ: theo chế độ (US-20) |

**CSV:** `csv-parse` (`bom: true`, `relax_quotes: false`, cho phép ô nhiều dòng trong ngoặc kép). Bắt buộc UTF-8, có hoặc không BOM (`EF BB BF`) đều nhận; kiểm tra bằng `TextDecoder('utf-8', { fatal: true })`, sai (tệp ANSI/Windows-1258 do "CSV (Comma delimited)" thường) → 400 `CSV_ENCODING` "Tệp CSV phải lưu dạng 'CSV UTF-8 (Comma delimited)'". Dấu phân cách tự nhận từ hàng đầu (`,`, `;`, tab — Excel cài vùng Việt Nam thường dùng `;`). Mọi ô CSV là văn bản nên ngày phải `dd/MM/yyyy`. Biểu mẫu và tệp lỗi luôn là `.xlsx`.

**Thư viện & lý do:**
- `exceljs` (đã dùng cho xuất) — đọc/ghi `.xlsx`, định dạng ô, data validation, sheet ẩn; không đọc được `.xls` (BIFF).
- `csv-parse` — chuẩn RFC 4180, xử lý BOM, ngoặc kép, ô nhiều dòng; thuần JS.
- `.xls`: **SheetJS CE `xlsx` 0.20.3**, chỉ dùng để **đọc** `.xls` (`cellDates: true`) rồi đưa về cùng mảng dòng như parser xlsx. Đóng gói dạng tarball `backend/vendor/xlsx-0.20.3.tgz` khai báo `"xlsx": "file:vendor/xlsx-0.20.3.tgz"` vì bản cuối trên npm registry (0.18.5) có lỗ hổng đã biết (prototype pollution CVE-2023-30533, ReDoS CVE-2024-22363) và các bản vá chỉ phát hành qua CDN của SheetJS; tarball cũng bảo đảm cài offline và được đưa vào `node_modules` của bản release. Cờ `IMPORT_ALLOW_XLS` (mặc định `true`); `false` → `.xls` trả 400 "Hãy mở tệp bằng Excel và chọn Lưu thành → Excel Workbook (.xlsx)".
- `yauzl` — đọc central directory của `.xlsx` để chặn tổng dung lượng giải nén > 100 MB hoặc > 1.000 mục (chống zip bomb) trước khi exceljs phân tích.

**Luồng 2 bước:**
1. **Kiểm tra** `POST /api/imports/validate` (multipart, multer giới hạn 10 MB, lưu tạm): kiểm tra định dạng/cấu trúc (400 nếu sai) → chuyển đổi từng ô → validate từng dòng bằng **chính** logic nghiệp vụ (`employees` service/schema của B07; `dynamic-validator` của B10) + kiểm tra tham chiếu (Mã CBVC, mã danh mục, trùng trong tệp và với DB) → lưu phiên `import_jobs` (`VALIDATED`) và thư mục phiên; **không ghi bảng nghiệp vụ**. Trả 200 `{ importId, totalRows, validRows, errorRows, duplicateRows, toCreate, toUpdate, unchanged, warnings, errors (≤ 1.000 lỗi đầu, kèm errorsTruncated), preview (20 dòng đầu đã chuyển đổi, danh mục hiện "mã — tên", trạng thái từng dòng) }`.
2. **Xác nhận** `POST /api/imports/:id/commit`: chỉ khi `errorRows = 0`; đọc `rows.json`, chạy lại toàn bộ kiểm tra với DB hiện tại (định nghĩa chức năng đổi so với `definition_hash` → 409 "Định nghĩa chức năng đã thay đổi, vui lòng kiểm tra lại"), rồi ghi **trong 1 transaction** qua đúng hàm service của B07/B10 (nhận `tx`): `version`, `search_text`, `record_filter_values`, audit `CREATE`/`UPDATE` từng bản ghi kèm `employee_id` + `import_job_id`, cuối cùng audit `IMPORT` (`after` = tên tệp, đối tượng, số liệu). Vi phạm UNIQUE `staff_code` trong lúc ghi (do request khác) → rollback + 409. Bất kỳ lỗi nào → rollback toàn bộ, phiên `FAILED` (lỗi hệ thống) hoặc giữ `VALIDATED` kèm 409 (lỗi dữ liệu mới).
- Phiên hết hạn 30 phút sau kiểm tra (410); chỉ người tạo phiên được commit; mỗi phiên commit 1 lần (409); tại một thời điểm chỉ 1 commit chạy (khóa trong tiến trình → 409 `IMPORT_BUSY`); tối đa 2 lượt kiểm tra đồng thời toàn hệ thống (→ 429).
- Commit chạy đồng bộ trên kết nối ghi duy nhất nên các yêu cầu ghi khác phải chờ (≤ 10 s với 10.000 dòng); giao diện khuyến nghị nhập tệp > 2.000 dòng ngoài giờ cao điểm.

**Trùng & chế độ:**
- Bản ghi chức năng: chỉ **thêm mới**. Dòng "trùng" = cùng nhân sự và mọi giá trị trên các cột có trong tệp bằng nhau (sau chuyển đổi, so trên giá trị chuẩn hóa) với một bản ghi chưa xóa trong DB hoặc với một dòng phía trên trong tệp. `duplicatePolicy=SKIP` (mặc định): không phải lỗi, đánh dấu "Trùng — bỏ qua", không ghi; `ALLOW`: ghi tất cả.
- Hồ sơ: `CREATE` | `UPDATE` | `UPSERT` theo US-20; ô trống/cột vắng khi cập nhật = giữ nguyên; trùng Mã CBVC (sau chuẩn hóa)/CCCD giữa các dòng → lỗi. USER chỉ `CREATE`.

**Bảo mật:** tên tệp lưu UUID trong `DATA_DIR\imports`; không thực thi macro/công thức; khi ghi biểu mẫu và tệp lỗi, chuỗi bắt đầu bằng `=`, `+`, `-`, `@`, tab, CR được thêm tiền tố `'` (chống chèn công thức); `original_name` chỉ dùng để hiển thị; kiểm tra quyền sở hữu phiên ở mọi endpoint `/api/imports/:id*`.

**Tệp lỗi:** `.xlsx` giữ cột và 2 hàng tiêu đề như biểu mẫu, đủ mọi dòng theo đúng số hàng gốc, cột cuối "Lỗi" (`_errors`; nhiều lỗi nối bằng "; ", dạng "Cột C (Loại bằng): …"), dòng lỗi nền đỏ nhạt, ô lỗi viền đỏ; kèm lại sheet "Hướng dẫn"/"Danh mục"/`_meta` của biểu mẫu hiện hành để sửa xong tải lên lại được ngay.

---

## 6. Danh sách task

Quy ước: mỗi task 1 phiên; task [BACKEND] kèm test, `npm test -w backend` xanh mới đánh `[x]`. [UI-DESIGN] do `ui-ux-designer` làm, chỉ ghi `docs/UI-SPEC.md`, song song với BACKEND. [FRONTEND] chỉ bắt đầu khi task UI ghi ở "Phụ thuộc" xong.

### 6.1 [BACKEND]
- [ ] B01 — Khởi tạo monorepo & khung Express
  Phụ thuộc: — | Agent: coder | File: `package.json`, `.gitignore`, `backend/{package.json,tsconfig.json,vitest.config.ts,.env.example}`, `backend/src/{server,app,config}.ts`, `backend/src/lib/errors.ts`, `backend/src/middleware/errorHandler.ts`
  Xong khi: `GET /api/health` 200; `/api/xyz` 404 đúng định dạng lỗi; route không phải `/api` trả `frontend/dist/index.html` nếu tồn tại; thiếu `SESSION_SECRET` → thoát kèm thông báo; log pino ra `DATA_DIR/logs`; `.gitignore` loại `node_modules`, `.env`, `*.db*`, `release/`, dữ liệu.
- [ ] B02 — Lớp CSDL, migration lõi, tiện ích
  Phụ thuộc: B01 | Agent: coder | File: `backend/src/db/{connection,dialect,schema}.ts`, `backend/src/db/migrations/001_core.ts`, `backend/src/lib/{normalize,staff-code,age,pagination}.ts`, `backend/src/modules/lookups/types.ts`, `backend/tests/helpers.ts`
  Xong khi: PRAGMA mục 5.1 được áp (test đọc lại `journal_mode=wal`); migration tạo bảng 5.4.1–5.4.2 (kể cả `staff_code_history`) với unique/index — `ux_employees_staff_code` không điều kiện `deleted_at` (test: chèn trực tiếp 2 dòng cùng `staff_code`, 1 dòng đã xóa mềm → lỗi UNIQUE); migration chạy tự động khi khởi động, chạy 2 lần không lỗi; `normalize("Nguyễn Văn Ấn Đức")` = `"nguyen van an duc"`; `normalizeStaffCode(" cb001 ")` = `"CB001"`; `age()` đúng ranh giới sinh nhật (giờ VN); helpers tạo DB tạm + đăng nhập theo vai trò.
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
- [ ] B07 — API hồ sơ: CRUD, Mã CBVC, danh sách, tìm kiếm, lọc cố định
  Phụ thuộc: B06 | Agent: coder | File: `backend/src/modules/employees/{routes,service,schemas,list-query,staff-code-change}.ts`
  Xong khi: test US-04 (bắt buộc, 409 CCCD, từng quy tắc 400, khoa không thuộc đơn vị, lookup sai `type`/đã ẩn khi đổi giá trị, `version` cũ 409, nghỉ việc); **Mã CBVC** (US-04, US-22): thiếu/rỗng/khoảng trắng → 400 `staffCode`, > 20 ký tự → 400, `" cb001 "` lưu `CB001`, trùng khác hoa/thường → 409, trùng hồ sơ đã xóa mềm → 409 kèm gợi ý Thùng rác, trùng mã cũ trong `staff_code_history` → 409, 2 request tạo đồng thời cùng mã → 1 × 201 + 1 × 409 (lỗi UNIQUE ánh xạ 409), USER đổi mã → 403 không lưu gì, ADMIN đổi mã → 200 + `version`+1 + audit before/after + dòng lịch sử + bản ghi chức năng/ảnh vẫn gắn đúng `employee_id` + `search_text` cập nhật, `GET /api/employees/by-code/:staffCode` 200 (không phân biệt hoa/thường)/404 (không có hoặc đã xóa); US-11 phần cố định (không dấu, khớp chính xác Mã CBVC đứng đầu, mọi bộ lọc, tuổi, mặc định WORKING, pageSize>100 → 100, sắp xếp), US-12 (GET kèm tên danh mục, 404 khi đã xóa); xóa hồ sơ qua B05 (confirmText = mã CBVC); audit kèm `employee_id`; `GET /api/audit?staffCode=` lọc đúng người.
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
  Xong khi: test US-13 đọc lại tệp bằng exceljs (cột đầu Mã CBVC ở sheet "Nhân sự" và mọi sheet chức năng, tiêu đề, tên danh mục, `dd/MM/yyyy`, đúng bộ lọc, sheet chức năng chỉ có trường chưa xóa, tối đa 5 chức năng, rỗng chỉ tiêu đề, > 5.000 → 400); 3.000 dòng ≤ 5 s.
- [ ] B13 — Thống kê
  Phụ thuộc: B10 | Agent: coder | File: `backend/src/modules/stats/*`
  Xong khi: test US-14 với dữ liệu cố định (ranh giới tuổi 29/30, 59/60; chỉ WORKING, không tính hồ sơ đã xóa; lọc `unitId`; tổng = total; DB rỗng → 0; `function-field` trên trường không phải catalog lọc → 400).
- [ ] B14 — Nền tảng nhập: migration, đọc tệp (xlsx/xls/csv), chuyển đổi ô, phiên nhập
  Phụ thuộc: B04, B08 | Agent: coder | File: `backend/src/db/migrations/003_import.ts`, `backend/src/db/schema.ts`, `backend/src/modules/import/{parsers/index,parsers/xlsx,parsers/xls,parsers/csv,cells,jobs}.ts`, `backend/vendor/xlsx-0.20.3.tgz`, `backend/package.json` (`exceljs`, `csv-parse`, `xlsx` từ vendor, `yauzl`), `backend/src/config.ts` + `.env.example` (`IMPORT_ALLOW_XLS`, `IMPORT_MAX_ROWS=10000`, `IMPORT_MAX_MB=10`), `backend/tests/fixtures/import/*` (sinh trong test)
  Xong khi: migration tạo `import_jobs` (5.4.4), thêm `audit_logs.import_job_id` + action `IMPORT`, chạy 2 lần không lỗi; unit test parser: cùng một bảng dữ liệu tiếng Việt ở `.xlsx`, `.xls`, CSV UTF-8 có BOM (`,`), CSV UTF-8 không BOM (`;`) cho ra cùng mảng dòng; CSV Windows-1258 → `CSV_ENCODING`; chữ ký lệch phần mở rộng, > 10 MB, > 10.000 dòng, > 60 cột, 0 dòng, zip giải nén > 100 MB, `IMPORT_ALLOW_XLS=false` → lỗi cấu trúc đúng mã; dòng trống bị bỏ, số hàng báo đúng; nhận diện hàng mã kỹ thuật và dự phòng theo nhãn; cột `_errors` bị bỏ qua; unit test `cells.ts` theo bảng chuyển đổi 5.9 (ô ngày không lệch múi giờ, 31/02 lỗi, serial, "1.000" cho số nguyên lỗi, checkbox, công thức có/không kết quả, "00123" giữ số 0, Mã CBVC trống lỗi bắt buộc, `" cb001"` → `CB001` qua `normalizeStaffCode`); `jobs.ts` tạo/đọc/hết hạn 30 phút, thư mục phiên được job dọn của B08 xóa sau 24 h; `npm ci` chạy offline với tarball vendor.
- [ ] B15 — Biểu mẫu nhập (hồ sơ & chức năng)
  Phụ thuộc: B06, B09, B14 | Agent: coder | File: `backend/src/modules/import/{template,columns-employee,columns-function,routes}.ts`, `backend/src/app.ts` (gắn route)
  Xong khi: test US-17 đọc lại bằng exceljs: chức năng 6 trường → 7 cột đúng thứ tự `sort_order`, hàng 1 nhãn có " *" cho bắt buộc, hàng 2 `key`; trường đã xóa và `file` không bắt buộc không có; ADMIN thêm trường → biểu mẫu mới có cột; sheet "Hướng dẫn" đủ mỗi cột; sheet "Danh mục" chỉ mục hoạt động; `_meta` có `definitionHash`; định dạng Text/ngày; data validation danh mục; biểu mẫu hồ sơ đúng danh sách cột 5.9; tên mục bắt đầu `=` được thoát; 404 chức năng không tồn tại/đã xóa, 409 có `file` bắt buộc (chức năng seed "Tập tin đính kèm"), 401 chưa đăng nhập.
- [ ] B16 — Nhập bản ghi chức năng: kiểm tra, xác nhận, trùng, tệp lỗi, lịch sử
  Phụ thuộc: B10, B15 | Agent: coder | File: `backend/src/modules/import/{routes,service,function-importer,duplicates,error-file}.ts`, `backend/src/modules/records/service.ts` (tách hàm validate/ghi nhận `tx`, không đổi hành vi API cũ)
  Xong khi: test US-18 (phần chức năng: mọi lỗi dòng, mã danh mục "DH"/"Đại học" lỗi và "daihoc" nhận, Mã CBVC trống/không có/đã xóa lỗi, `"cb001"` khớp `CB001`, đếm bảng nghiệp vụ không đổi sau validate, 401/403 CSRF/404/409/429), US-19 (200 + số liệu, `version=1`, tìm `inRecords` và lọc `ff.` thấy ngay, audit từng bản ghi có `import_job_id` + 1 `IMPORT`; phiên còn lỗi 409; dữ liệu đổi giữa 2 bước — kể cả ADMIN đổi Mã CBVC của người trong tệp — 409 không ghi gì; giả lập lỗi dòng 500/1.000 → rollback, `FAILED`; phiên người khác 404; commit lần 2 409; hết hạn 410 (giả lập đồng hồ); `IMPORT_BUSY` 409; trùng với DB và trong tệp với `SKIP`/`ALLOW`), US-21 (tệp lỗi có cột "Lỗi", tải lên lại được, chống chèn công thức, 410 khi đã dọn; `GET /api/imports/:id` phân trang lỗi; lịch sử USER chỉ của mình, ADMIN tất cả); test B10 cũ vẫn xanh.
- [ ] B17 — Nhập hồ sơ thông tin chung & đo hiệu năng nhập
  Phụ thuộc: B07, B16 | Agent: coder | File: `backend/src/modules/import/employee-importer.ts`, `backend/src/modules/employees/service.ts` (tách hàm validate/ghi nhận `tx`, không đổi hành vi API cũ), `backend/tests/perf/import.ts`, `backend/package.json` (script `perf:import`), `README.md` (kết quả đo)
  Xong khi: test US-20: `CREATE` (tạo `WORKING` với mã đã chuẩn hóa, mã đã có — kể cả khác hoa/thường — lỗi, mã của hồ sơ đã xóa lỗi kèm gợi ý Thùng rác, mã cũ trong `staff_code_history` lỗi), `UPDATE` (mã chưa có lỗi, không đổi được mã, ô trống/cột vắng giữ nguyên, chỉ trường đổi được ghi, `version`+1, audit chỉ trường đổi, dòng không đổi → `unchanged`), `UPSERT` (`toCreate`/`toUpdate` đúng); mã đơn vị/khoa/danh mục chung/giới tính đúng và sai, khoa không thuộc đơn vị (cả trường hợp cập nhật chỉ đổi khoa), trùng Mã CBVC (`cb001` và `CB001 `)/CCCD trong tệp và CCCD với DB, mọi quy tắc US-04 qua cùng validator; USER `UPDATE`/`UPSERT` → 403 ở validate và commit; `search_text` hồ sơ cập nhật đúng; `npm run perf:import`: tệp 10.000 dòng (hồ sơ và chức năng) kiểm tra ≤ 15 s, commit ≤ 10 s, ghi kết quả vào README.
- [ ] B18 — Seed: danh mục chung, 9 chức năng mặc định, dữ liệu demo/lớn, đo tải
  Phụ thuộc: B10 | Agent: coder | File: `backend/src/db/seed/*`, `backend/tests/perf/load.ts`, `backend/package.json` (script `seed`, `seed:demo`, `seed:large`, `perf`)
  Xong khi: `seed` tạo admin (mật khẩu ngẫu nhiên, bắt đổi), danh mục chung, 9 chức năng theo 5.5 (mã mục danh mục in hoa không dấu) — chạy lại không trùng, không ghi đè chỉnh sửa của ADMIN; `seed:demo`/`seed:large` sinh Mã CBVC duy nhất đã chuẩn hóa; `seed:large` 3.000 nhân sự × ~10 bản ghi; `npm run perf` (autocannon 30 kết nối) đạt chỉ tiêu mục 4, không `SQLITE_BUSY`; ghi kết quả vào README.
- [ ] B19 — Sao lưu, khôi phục, thông tin hệ thống
  Phụ thuộc: B04 | Agent: coder | File: `backend/src/lib/backup.ts`, `backend/src/modules/system/*`, `backend/src/cli.ts`
  Xong khi: test: `backup()` khi đang có ghi đồng thời tạo tệp mở được, `PRAGMA integrity_check` = ok, đủ số dòng; xoay vòng giữ N bản; tệp uploads mới được chép; cron theo `BACKUP_TIME`; API danh sách/sao lưu ngay/tải xuống (tên tệp lạ, `..` → 400), USER 403, audit `BACKUP`; `cli.ts backup|migrate|seed`; tự sao lưu trước migration.
- [ ] B20 — Đóng gói release & script Windows service
  Phụ thuộc: B19, F01 | Agent: coder | File: `scripts/build-release.mjs`, `scripts/windows/*`, `package.json` gốc (script `release`)
  Xong khi: `npm run release` tạo thư mục + zip chạy được bằng `node backend/dist/server.js` (phục vụ cả frontend); `install.cmd`/`uninstall.cmd`/`backup-now.cmd`/`restore.cmd`/`nssm-install.cmd` theo 5.8, idempotent (chạy lại không lỗi); kiểm thử thủ công trên Windows (hoặc VM) ghi lại kết quả trong `docs/INSTALL-WINDOWS.md` mục "Đã kiểm thử".
- [ ] B21 — Hướng dẫn cài đặt Windows
  Phụ thuộc: B20 | Agent: coder | File: `docs/INSTALL-WINDOWS.md`, `README.md`
  Xong khi: tài liệu có: yêu cầu máy, cài Node 20 offline, giải nén, `install.cmd`, xác định IP LAN (`ipconfig`), đổi cổng/IP, tường lửa, kiểm tra từ máy khác, quản lý service, sao lưu/khôi phục/chép bản sao lưu sang ổ khác, nâng cấp, gỡ cài đặt, NSSM, bật HTTPS tự ký (tùy chọn), xử lý sự cố (cổng bận, service không chạy, xem log), chuyển PostgreSQL (tóm tắt); README có cách chạy dev và tài khoản seed.

### 6.2 [UI-DESIGN] (ui-ux-designer → `docs/UI-SPEC.md`)
- [ ] U01 — Hệ thống thiết kế, layout, đăng nhập, đổi mật khẩu, trang lỗi
  Phụ thuộc: PLAN được duyệt | Xong khi: token màu/chữ/khoảng cách Tailwind (font hệ thống, không CDN), sidebar theo vai trò, ô "Mở theo Mã CBVC" trên thanh trên cùng, trạng thái loading/rỗng/lỗi chuẩn, Combobox tìm không dấu, mẫu hộp thoại xóa 2 bước (hộp 1 tác động, hộp 2 ô gõ xác nhận, nút đỏ chỉ bật khi khớp); quy ước hiển thị nhân sự ở mọi nơi là "Mã CBVC — Họ tên".
- [ ] U02 — Danh sách nhân sự, bộ lọc cố định, panel lọc theo chức năng, xuất Excel
  Phụ thuộc: U01 | Xong khi: cột (Mã CBVC là cột đầu), bộ lọc, cách chọn chức năng → trường lọc → điều kiện theo kiểu, chip điều kiện đang áp, phân trang, rỗng/lỗi, hộp thoại xuất (chọn chức năng kèm theo).
- [ ] U03 — Form thông tin chung (ảnh, tab TT1/TT2) và trang xem hồ sơ
  Phụ thuộc: U01 | Xong khi: bố trí đủ trường 5.4.2 theo nhóm, lỗi theo trường (gồm 400/409 Mã CBVC), Mã CBVC: nhập khi tạo mới, chỉ đọc với USER khi sửa, ADMIN có nút "Đổi mã" + hộp xác nhận nêu mã cũ → mới và cảnh báo mã cũ không dùng lại được; xung đột `version`, cảnh báo rời trang chưa lưu, chế độ chỉ đọc, lịch sử thay đổi (ADMIN).
- [ ] U04 — Tab chức năng động: bảng, modal thêm/sửa, quy tắc hiển thị từng kiểu trường
  Phụ thuộc: U03 | Xong khi: mô tả input/hiển thị cho 6 kiểu (text 1 dòng/nhiều dòng, số, ngày, danh mục, checkbox, tệp), mục danh mục đã ẩn/xóa, cột từ `show_in_list`, trạng thái rỗng, nút xóa chỉ ADMIN.
- [ ] U05 — Màn hình thiết kế chức năng (ADMIN)
  Phụ thuộc: U01 | Xong khi: danh sách chức năng; trang chi tiết với tab Trường (bảng, kéo thả thứ tự, modal trường thay đổi theo kiểu, cảnh báo đổi kiểu/bật bắt buộc), tab Danh mục, khung xem trước form; luồng xóa 2 bước có số liệu tác động.
- [ ] U06 — Danh mục chung, thống kê, tài khoản, nhật ký, thùng rác, sao lưu
  Phụ thuộc: U01 | Xong khi: mỗi màn hình có bố cục, cột, hành động, trạng thái rỗng/lỗi; thống kê dạng bảng + biểu đồ cột đơn giản (SVG/CSS, không thư viện CDN); audit xem diff trước/sau, lọc theo Mã CBVC.
- [ ] U07 — Màn hình nhập dữ liệu & lịch sử nhập
  Phụ thuộc: U01, U02 | Xong khi: `/import` dạng 3 bước: (1) chọn đối tượng (Hồ sơ nhân sự / danh sách chức năng, chức năng không hỗ trợ nhập hiện mờ kèm lý do) + nút "Tải biểu mẫu" + tóm tắt quy tắc (Mã CBVC bắt buộc, mã danh mục, `dd/MM/yyyy`, CSV UTF-8, giới hạn 10.000 dòng/10 MB, toàn bộ hoặc không); (2) vùng kéo thả/chọn tệp `.xlsx/.xls/.csv`, chọn chế độ hồ sơ (CREATE mặc định; UPDATE/UPSERT chỉ hiện với ADMIN, có mô tả "ô trống = giữ nguyên"), tùy chọn "Vẫn nhập dòng trùng" (chức năng), nút "Kiểm tra" + trạng thái đang xử lý; (3) kết quả: thẻ số liệu (tổng, hợp lệ, lỗi, trùng, thêm mới, cập nhật, không đổi), bảng lỗi (Dòng, Cột, Giá trị, Lỗi) phân trang + lọc theo cột, xem trước 20 dòng, "Tải tệp lỗi", nút "Xác nhận nhập N dòng" khóa khi có lỗi (kèm giải thích), hộp thoại xác nhận nêu số thêm/cập nhật/bỏ qua và cảnh báo tệp lớn, đồng hồ hết hạn 30 phút; trạng thái lỗi cấu trúc (400), 409 (dữ liệu đổi — hiện lỗi mới), 410 (tải lên lại), `IMPORT_BUSY`, 429, lỗi mạng; màn hình thành công có liên kết về danh sách; `/import/history` (cột, lọc, trạng thái); vị trí nút "Nhập từ Excel" trên danh sách nhân sự và mục menu sidebar.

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
  Xong khi: bộ lọc đồng bộ URL; cột đầu Mã CBVC; panel lọc động lấy trường `filterable` từ `/api/functions`; phân trang; rỗng/lỗi + thử lại; xuất tải tệp theo bộ lọc + chức năng chọn.
- [ ] F05 — Form thông tin chung + ảnh + tra cứu theo Mã CBVC
  Phụ thuộc: F03, B07, B08, U03 | Agent: coder | File: `frontend/src/pages/employees/{Edit,ByCode}.tsx`, `frontend/src/components/ui/PhotoUpload.tsx`, `frontend/src/components/layout/*` (ô "Mở theo Mã CBVC")
  Xong khi: đủ trường; khoa/phòng lọc theo đơn vị; lỗi 400/409 hiện tại trường (gồm "Mã CBVC là bắt buộc", "Mã CBVC đã tồn tại"); Mã CBVC chỉ đọc với USER khi sửa, ADMIN đổi qua hộp xác nhận (test RTL: USER không thấy nút "Đổi mã"); 409 `version` hiện hộp thoại tải lại; ảnh xem trước + kiểm tra ≤ 2 MB phía client; cảnh báo rời trang; `/employees/code/:staffCode` và ô tra cứu chuyển tới hồ sơ, 404 hiện trang lỗi.
- [ ] F06 — Bộ dựng trường động (input, hiển thị, Zod phía client)
  Phụ thuộc: F03, B09, U04 | Agent: coder | File: `frontend/src/features/dynamic/{FieldInput,FieldDisplay,buildZod}.tsx`, `frontend/src/components/ui/FileUpload.tsx`, `frontend/src/api/functions.ts`
  Xong khi: test RTL với định nghĩa giả đủ 6 kiểu: render đúng input, validate client khớp quy tắc backend (bắt buộc, min/max, độ dài), mục danh mục đã ẩn hiện "(đã ẩn)", tệp upload có tiến trình + kiểm tra loại/≤ 10 MB, tải xuống đúng tên.
- [ ] F07 — Tab bản ghi chức năng trên form & trang xem
  Phụ thuộc: F05, F06, B10 | Agent: coder | File: `frontend/src/features/dynamic/{RecordTab,RecordFormModal}.tsx`, `frontend/src/api/records.ts`
  Xong khi: tab sinh theo `/api/functions` (thứ tự `sort_order`); thêm/sửa bản ghi, lỗi 400 theo `key`, 409 `version`; xóa chỉ ADMIN qua ConfirmDeleteDialog; ADMIN thêm trường mới → tải lại trang thấy cột/ô mới, không sửa code.
- [ ] F08 — Trang xem hồ sơ + lịch sử thay đổi
  Phụ thuộc: F07, B04, U03 | Agent: coder | File: `frontend/src/pages/employees/View.tsx`
  Xong khi: chỉ đọc đủ thông tin + tab, tiêu đề "Mã CBVC — Họ tên"; ADMIN thấy lịch sử (gồm các lần đổi mã) và nút xóa hồ sơ (2 bước); id lạ/đã xóa → 404.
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
  Phụ thuộc: F03, B03, B04, B05, B19, U06 | Agent: coder | File: `frontend/src/pages/admin/{users,audit,trash,system}/*`
  Xong khi: CRUD tài khoản/khóa/đặt lại mật khẩu; audit lọc (theo Mã CBVC, hành động gồm `IMPORT`) + diff; thùng rác lọc theo loại + khôi phục (lỗi 409 hiển thị), hồ sơ hiện Mã CBVC; danh sách bản sao lưu, "Sao lưu ngay", tải xuống.
- [ ] F13 — Trang nhập dữ liệu & lịch sử nhập
  Phụ thuộc: F02, F03, F04, B15, B16, B17, U07 | Agent: coder | File: `frontend/src/pages/import/{ImportPage,ImportResult,ImportHistory}.tsx`, `frontend/src/api/imports.ts`, `frontend/src/router.tsx`, `frontend/src/components/layout/*` (mục menu), `frontend/src/pages/employees/List.tsx` (nút "Nhập từ Excel")
  Xong khi: test RTL (mock API): chọn đối tượng → tải biểu mẫu đúng URL, chức năng không hỗ trợ (409) hiện mờ kèm lý do; chặn phía client tệp không phải `.xlsx/.xls/.csv` hoặc > 10 MB (không gửi request); UPDATE/UPSERT chỉ hiện với ADMIN; lỗi cấu trúc 400 hiển thị `details`; bảng lỗi phân trang + lọc cột; nút xác nhận khóa khi `errorRows > 0`; hộp thoại xác nhận nêu số thêm/cập nhật/bỏ qua; xử lý 409 (hiện lỗi mới), 410 (yêu cầu tải lên lại), `IMPORT_BUSY`, 429, lỗi mạng (nút thử lại); "Tải tệp lỗi"; lịch sử (USER chỉ của mình, ADMIN lọc theo người); sau commit thành công invalidate cache TanStack Query của danh sách/hồ sơ/bản ghi.
- [ ] F14 — Kiểm thử cuối & E2E smoke
  Phụ thuộc: F04–F13, B18, B20 | Agent: coder | File: `frontend/playwright.config.ts`, `frontend/e2e/*`
  Xong khi: Playwright trên bản build (1 tiến trình): ADMIN tạo chức năng "Chứng chỉ hành nghề" (3 trường gồm danh mục + file không bắt buộc, 1 trường lọc) → USER tạo nhân sự, thêm bản ghi + tệp → lọc theo trường mới tìm thấy → xuất Excel có sheet chức năng → thống kê; USER tạo nhân sự trùng Mã CBVC khác hoa/thường → thấy lỗi "Mã CBVC đã tồn tại"; USER mở hồ sơ bằng ô "Mở theo Mã CBVC"; ADMIN đổi Mã CBVC → bản ghi chức năng vẫn còn, tìm theo mã mới thấy; USER tải biểu mẫu "Chứng chỉ hành nghề" (không có cột tệp), tải lên tệp 3 dòng có 1 mã danh mục sai → thấy lỗi đúng dòng/cột, nút xác nhận khóa, tải tệp lỗi → sửa → kiểm tra 0 lỗi → xác nhận → bản ghi hiện trên tab và lọc tìm thấy; ADMIN nhập hồ sơ chế độ "Chỉ cập nhật" 2 nhân sự (CSV UTF-8 `;`) → giá trị đổi, ô trống giữ nguyên; USER không thấy menu quản trị/nút xóa/nút đổi mã/chế độ cập nhật; ADMIN xóa trường (2 bước) rồi khôi phục từ thùng rác; `npm test` và `npm run lint` gốc xanh.
- [ ] F15 — Hướng dẫn sử dụng cho ADMIN
  Phụ thuộc: F14 | Agent: coder | File: `docs/ADMIN-GUIDE.md`
  Xong khi: có các mục: tài khoản; danh mục chung; **Mã CBVC** (bắt buộc, duy nhất kể cả hồ sơ đã xóa, không phân biệt hoa/thường, không cấp lại, cách đổi mã và hệ quả, dùng mã để tra cứu/nhập/xuất); tạo chức năng và trường (ý nghĩa từng kiểu, "bắt buộc", "cho phép lọc" và giới hạn 8 trường, "hiện ở bảng", vì sao không đổi được kiểu); danh mục riêng; xóa 2 bước, thùng rác, hậu quả khi xóa trường đã có dữ liệu; giới hạn tìm kiếm/thống kê trên dữ liệu chức năng; **nhập dữ liệu từ Excel/CSV** (tải biểu mẫu, ý nghĩa 2 hàng tiêu đề và sheet Hướng dẫn/Danh mục, nhập MÃ danh mục, ngày `dd/MM/yyyy`, lưu "CSV UTF-8", 3 chế độ nhập hồ sơ và ai được dùng, ô trống khi cập nhật, toàn bộ hoặc không, xử lý trùng, đọc và dùng tệp lỗi, giới hạn 10.000 dòng/10 MB, trường tệp không nhập được, biểu mẫu cũ sau khi đổi trường, nhập tệp lớn ngoài giờ cao điểm, tra lịch sử nhập và nhật ký `IMPORT`); nhật ký; sao lưu/khôi phục; ví dụ từng bước tạo chức năng "Chứng chỉ hành nghề" rồi nhập dữ liệu cho nó từ Excel.

### 6.4 Ánh xạ story → task
| Story | Task |
|-------|------|
| US-01 Đăng nhập | B03, F02 |
| US-02 Tài khoản | B03, F12 |
| US-03 Danh mục chung | B06, F10 |
| US-04 Thông tin chung (gồm 400/409 Mã CBVC) | B02, B07, F05 |
| US-05 Ảnh | B08, F05 |
| US-06 Thiết kế chức năng | B09, B18, F06, F09, F15 |
| US-07 Danh mục riêng | B09, F09 |
| US-08 Bản ghi chức năng | B10, F06, F07 |
| US-09 Tệp đính kèm | B08, B10, F06 |
| US-10 Xóa 2 bước, thùng rác | B05, B06, B07, B09, B10, F03, F12 |
| US-11 Tìm kiếm & lọc | B07, B11, F04 |
| US-12 Xem hồ sơ | B07, F08 |
| US-13 Xuất Excel | B12, F04 |
| US-14 Thống kê | B13, F11 |
| US-15 Nhật ký | B04, B07, B14, B16, F08, F12 |
| US-16 Cài đặt, sao lưu | B19, B20, B21, F12 |
| US-17 Biểu mẫu nhập | B15, F13, F15 |
| US-18 Kiểm tra tệp nhập | B14, B16, B17, F13 |
| US-19 Xác nhận nhập | B16, B17, F13, F14 |
| US-20 Nhập hồ sơ | B17, F13, F14 |
| US-21 Tệp lỗi & lịch sử nhập | B14, B16, F13 |
| US-22 Mã CBVC — định danh & đổi mã | B02, B07, B12, B17, U01, U03, F05, F08, F12, F14, F15 |
| Hiệu năng & tổng kiểm | B17, B18, F14 |

### 6.5 Thứ tự thực hiện & phụ thuộc
1. Nền tảng: B01 → B02 → B03 → B04 → B05; F01 (sau B01). U01–U07 làm song song với backend ngay khi PLAN được duyệt (U07 sau U01, U02).
2. Backend nghiệp vụ: B06 → B07 → B08; B09 (sau B05); B10 (sau B07, B08, B09) → B11 → B12; B13 (sau B10).
3. Nhập dữ liệu: B14 (sau B04, B08) → B15 (sau B06, B09, B14) → B16 (sau B10, B15) → B17 (sau B07, B16).
4. Seed & vận hành: B18 (sau B10); B19 (sau B04) → B20 (sau B19, F01) → B21.
5. Frontend: F02, F03 → F04…F12 theo cột "Phụ thuộc"; F13 (sau F04, B15–B17, U07).
6. Hoàn thiện: F14 (sau F04–F13, B18, B20) → F15.

Không có phụ thuộc vòng: mỗi task B chỉ phụ thuộc task B số nhỏ hơn (riêng B20 phụ thuộc F01, mà F01 chỉ phụ thuộc B01); mỗi task F phụ thuộc task F số nhỏ hơn, task B và task U; không task U nào phụ thuộc B/F.
