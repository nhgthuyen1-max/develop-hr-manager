# Kế hoạch dự án — Phân hệ "Lưu trữ, quản lý và khai thác thông tin nhân sự"

> Phiên bản: 3.2 — Ngày: 2026-12-02 — Người lập: planner
> Thay đổi 3.2 so với 3.1 (người dùng chốt các câu hỏi nhập Excel): (1) **Q5a — sao lưu trước khi nhập + khôi phục khi lỗi**: trước khi ghi dòng đầu tiên, hệ thống tạo bản sao lưu toàn bộ DB bằng cơ chế B19; trong lúc nhập, mọi request ghi khác bị chặn (503 `IMPORT_IN_PROGRESS`); lỗi ở bất kỳ dòng nào thì dừng ngay và đưa dữ liệu về đúng trạng thái trước khi nhập (mục 5.9.4, US-19, **US-23 mới**, **task B22 mới**; B16/B17 phụ thuộc B19, B22). (2) **Q5c — chỉ nhận `.xlsx`**: bỏ `.xls` và CSV, bỏ SheetJS, `csv-parse`, cờ `IMPORT_ALLOW_XLS`, thư mục `backend/vendor/`; tệp khác `.xlsx` → 415. (3) Q5, Q5b, Q5d, Q5e được duyệt → thành quy tắc A8 (mục 4) và mục 5.9.1. Mã `IMPORT_BUSY` (409) được thay bằng 503 `IMPORT_IN_PROGRESS`. Không đánh lại số task cũ.
> Thay đổi 3.1 so với 3.0: (1) bổ sung **nhập dữ liệu từ Excel** cho thông tin chung và từng chức năng động (Q5 = Có; mục 5.9; US-17–US-21; task B14–B17, U07, F13); (2) **chốt Q6 — Mã CBVC** là định danh nghiệp vụ chính (giả định A7, mục 5.4.2, US-04, US-22). Đánh lại số task: B14→B18, B15→B19, B16→B20, B17→B21, F13→F14, F14→F15.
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

Đã chốt: Q5 và Q5a–Q5e (nhập dữ liệu) → quy tắc A8 (mục 4) và mục 5.9; Q6 (Mã CBVC) → quy tắc A7 (mục 4) và mục 5.4.2.

---

## 1. Mục tiêu

**Ai dùng:** cán bộ phòng Tổ chức cán bộ (USER) và quản trị viên (ADMIN) của một đơn vị y tế ~3.000 nhân sự, truy cập bằng trình duyệt trong mạng LAN, không cần Internet.
**Để làm gì:** lưu trữ tập trung hồ sơ nhân sự (thông tin chung cố định + các **chức năng động** như trình độ chuyên môn, khen thưởng, gia đình… do ADMIN tự thiết kế trường), nhận diện mỗi người bằng một **Mã CBVC** duy nhất, nhập hàng loạt từ tệp Excel `.xlsx` theo biểu mẫu hệ thống tạo, khai thác (tìm kiếm không dấu, lọc, xuất Excel, thống kê) và truy vết thay đổi.
**Thành công khi:**
- ADMIN tạo được một chức năng mới có 5 trường (gồm 1 trường danh mục) và USER nhập được bản ghi trong ≤ 10 phút, **không cần lập trình viên**, không khởi động lại dịch vụ.
- USER tải biểu mẫu của một chức năng, điền 1.000 dòng, tải lên thấy đủ lỗi theo dòng/cột, sửa và nhập thành công mà không cần hỗ trợ IT; tệp 10.000 dòng: kiểm tra ≤ 15 s, sao lưu trước nhập ≤ 5 s, ghi ≤ 10 s; tệp có lỗi không ghi bất kỳ dòng nào; lỗi phát sinh lúc ghi → dữ liệu trở về **y nguyên** trạng thái trước khi nhập, không mất dữ liệu của người dùng khác.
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
10. **Nhập dữ liệu chỉ từ tệp `.xlsx`** (mục 5.9): biểu mẫu do hệ thống tự tạo cho thông tin chung và cho từng chức năng động (cột 1 Mã CBVC + các trường chưa xóa, sheet "Hướng dẫn", sheet "Danh mục"); danh mục nhập bằng mã; kiểm tra (xem trước lỗi, không ghi DB) → xác nhận nhập (toàn bộ hoặc không); **sao lưu toàn bộ DB trước khi ghi, khóa ghi toàn hệ thống trong lúc nhập, lỗi lúc ghi → khôi phục về trạng thái trước nhập**; 3 chế độ nhập hồ sơ (chỉ thêm mới / chỉ cập nhật / thêm mới hoặc cập nhật); phát hiện trùng; tệp lỗi `.xlsx`; lịch sử nhập; bản ghi nhập đi qua cùng cơ chế version/`search_text`/chỉ mục lọc/audit.

### 2.2 Ngoài phạm vi
- Chấm công, nghỉ phép, lương, hợp đồng, tuyển dụng, đào tạo, đánh giá; báo cáo theo mẫu Bộ (2C…); in lý lịch.
- Nhân viên tự phục vụ; SSO/AD; quên mật khẩu qua email; thông báo.
- Nhập dữ liệu — các phần **không** làm: tệp `.xls` (Excel 97–2003), `.csv`, `.xlsm`, `.ods`/Google Sheets (người dùng phải "Lưu thành → Excel Workbook (.xlsx)"); nhập ảnh/tệp đính kèm qua Excel; sửa/xóa bản ghi chức năng đã có qua Excel (chỉ thêm mới); xóa giá trị hồ sơ qua nhập (ô trống = giữ nguyên); đổi Mã CBVC qua nhập; nhập trạng thái nghỉ việc; nhiều chức năng trong 1 tệp; nhập danh mục, định nghĩa chức năng, tài khoản qua Excel; ánh xạ cột tùy ý (cột phải theo mã kỹ thuật/nhãn của biểu mẫu); kết nối trực tiếp CSDL hệ thống cũ; xử lý nền/hàng đợi; nhập một phần khi có dòng lỗi; nhiều lượt nhập ghi song song; cho phép người khác ghi trong lúc đang nhập.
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
- PDF/DOC/DOCX/XLS/XLSX/JPG/PNG ≤ 10 MB → 201 trả `fileId`; sai loại (kiểm tra cả phần mở rộng và chữ ký tệp) hoặc quá cỡ → 400. Tải xuống đúng nội dung, đúng tên gốc tiếng Việt; chưa đăng nhập → 401. Tệp tải lên mà không gắn vào bản ghi sau 24 giờ → bị dọn. (Quy định `.xlsx`-only chỉ áp dụng cho **nhập dữ liệu**, không áp dụng cho tệp đính kèm.)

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
- Mọi tạo/sửa/xóa/khôi phục (hồ sơ, bản ghi, chức năng, trường, danh mục, tài khoản, đăng nhập thất bại, sao lưu, **nhập dữ liệu**, **đổi Mã CBVC**) → ghi `audit_logs` (người, thời điểm, đối tượng, id, hành động, trước/sau JSON — khi sửa chỉ các trường thay đổi). Bản ghi tạo/sửa do nhập có `import_job_id`; mỗi lần nhập thành công có thêm 1 dòng `IMPORT` tóm tắt; mỗi lần nhập bị khôi phục/thất bại có 1 dòng `IMPORT_ROLLBACK` (ghi **sau** khi khôi phục nên không bị mất); bản sao lưu trước nhập có dòng `BACKUP` (`after.kind = "PRE_IMPORT"`).
- ADMIN lọc theo đối tượng/người/khoảng ngày/nhân sự (chọn theo Mã CBVC), phân trang; mỗi dòng liên quan nhân sự hiện Mã CBVC hiện tại + họ tên; trang hồ sơ có mục "Lịch sử thay đổi" (chỉ ADMIN). Nhật ký không sửa/xóa được qua API.

**US-16 Cài đặt, vận hành, sao lưu.** Là cán bộ IT/ADMIN, tôi muốn cài như Windows service và sao lưu đơn giản.
- Chạy `install.cmd` (quyền Administrator) → tạo service "HR Manager", khởi động tự động, mở cổng tường lửa; truy cập `http://<IP-LAN>:<PORT>` từ máy khác thấy trang đăng nhập; khởi động lại máy → dịch vụ tự chạy.
- Sao lưu tự động hằng ngày lúc `BACKUP_TIME` (mặc định 23:00): bản chụp DB nhất quán (online backup, không dừng dịch vụ) + đồng bộ thư mục tệp; giữ `BACKUP_KEEP` (mặc định 30) bản. ADMIN bấm "Sao lưu ngay" → 200 + bản mới trong danh sách. `restore.cmd <tệp>` dừng service, khôi phục, khởi động lại; DB khôi phục mở được và đủ dữ liệu. `restore.cmd` nhận cả bản sao lưu trước nhập (`backups\pre-import\…`) và xóa tệp đánh dấu `RESTORE_REQUIRED.json` sau khi khôi phục thành công (US-23).

**US-17 Tải biểu mẫu nhập.** Là USER/ADMIN, tôi muốn tải biểu mẫu Excel do hệ thống tạo cho thông tin chung hoặc cho một chức năng để điền dữ liệu đúng cấu trúc.
- Given chức năng có 6 trường chưa xóa, không có trường `file` When `GET /api/imports/templates/functions/:functionId` → 200, tệp `mau-nhap-<mã chức năng>-YYYYMMDD.xlsx`; sheet "Dữ liệu" có đúng 7 cột: A = "Mã CBVC *" (mã kỹ thuật `staffCode`), B–G = 6 trường theo `sort_order` (hàng 1 nhãn, hậu tố " *" nếu bắt buộc; hàng 2 `key`); có sheet "Hướng dẫn" (mỗi cột: kiểu, bắt buộc, ràng buộc, định dạng ngày `dd/MM/yyyy`, ví dụ) và sheet "Danh mục" liệt kê Mã + Tên các mục **đang hoạt động** của từng trường danh mục (mục ẩn/xóa không có).
- Trường đã xóa không có trong biểu mẫu; ADMIN thêm trường → lần tải sau có cột mới, không khởi động lại dịch vụ. Trường `file` không bắt buộc bị bỏ khỏi biểu mẫu.
- Chức năng có trường `file` bắt buộc (vd "Tập tin đính kèm") hoặc không còn trường nhập được → 409 "Chức năng này không hỗ trợ nhập từ Excel". Chức năng không tồn tại/đã xóa → 404. Chưa đăng nhập → 401.
- `GET /api/imports/templates/employees` → 200 `mau-nhap-ho-so-YYYYMMDD.xlsx` với cột theo mục 5.9; sheet "Danh mục" gồm đơn vị, khoa/phòng (kèm mã đơn vị), từng loại danh mục chung, giới tính (`NAM`/`NU`).

**US-18 Kiểm tra (xem trước) tệp nhập.** Là USER, tôi muốn tải tệp lên và xem danh sách lỗi theo dòng/cột trước khi ghi.
- Given tệp `.xlsx` đúng biểu mẫu When `POST /api/imports/validate` → 200 `{ importId, totalRows, validRows, errorRows, duplicateRows, toCreate, toUpdate, unchanged, warnings, errors, preview }`; **không bảng nghiệp vụ nào thay đổi** (test đếm `employees`, `function_records`, `record_filter_values`, `audit_logs` trước/sau bằng nhau); không tạo bản sao lưu.
- Lỗi theo dòng (vẫn 200, nằm trong `errors` dạng `{ row, column, key, label, value, message }`, `row` = số hàng thật trong Excel): Mã CBVC trống (lỗi "Mã CBVC là bắt buộc"), không tồn tại hoặc thuộc hồ sơ đã xóa (nhập chức năng); Mã CBVC so khớp sau chuẩn hóa (`" cb001"` khớp `CB001`); trường bắt buộc trống; mã danh mục không thuộc danh mục của trường hoặc mục đã ẩn/xóa (danh mục có "DAIHOC": ô "DH" hoặc "Đại học" → lỗi, "daihoc" → nhận); ngày không đúng `dd/MM/yyyy` hoặc không có thật (31/02/2024); số sai định dạng, ngoài min/max, số nguyên có phần thập phân; quá độ dài; checkbox giá trị lạ; mọi quy tắc US-04 với hồ sơ.
- **Chỉ nhận `.xlsx`:** phần mở rộng khác `.xlsx` (gồm `.xls`, `.csv`, `.xlsm`, `.ods`, `.txt`…) → **415** `UNSUPPORTED_FILE_TYPE` "Chỉ nhận tệp Excel .xlsx. Hãy mở tệp bằng Excel và chọn Lưu thành → Excel Workbook (.xlsx)"; không tạo phiên.
- Lỗi tệp → 400 kèm `details`, không tạo phiên: tệp `.xlsx` nhưng nội dung không phải ZIP (chữ ký khác `50 4B 03 04`, vd tệp CSV đổi đuôi) hoặc ZIP không phải workbook (thiếu `[Content_Types].xml`/`xl/workbook.xml`) → `INVALID_FILE`; > 10 MB; > 10.000 dòng dữ liệu; > 60 cột; 0 dòng dữ liệu; thiếu cột Mã CBVC; cột lạ/trùng/cột của trường đã xóa hoặc kiểu `file`; thiếu cột trường bắt buộc (khi tạo mới); biểu mẫu của đối tượng khác (sheet `_meta`); `.xlsx` giải nén > 100 MB hoặc > 1.000 mục.
- Ô ngày Excel 01/01/1990 → `1990-01-01` (không lệch ngày do múi giờ); ô Text chứa "01/01/1990" cũng nhận. Mã CBVC "00123" trong ô định dạng Text giữ nguyên số 0 đầu. Tiếng Việt có dấu ("Nguyễn Thị Ánh") đọc đúng.
- Chưa đăng nhập → 401; thiếu header CSRF → 403; USER gửi `mode=UPDATE|UPSERT` → 403; `functionId` không tồn tại/đã xóa → 404; chức năng có trường `file` bắt buộc → 409; đang có 2 lượt kiểm tra chạy → 429 "Hệ thống đang xử lý tệp khác, vui lòng thử lại"; đang có một lượt nhập ghi dữ liệu → 503 `IMPORT_IN_PROGRESS` (US-23).

**US-19 Xác nhận nhập (toàn bộ hoặc không, có sao lưu trước).** Là USER, tôi muốn xác nhận nhập sau khi tệp hết lỗi để toàn bộ dữ liệu được ghi một lần, và nếu có sự cố thì không dòng nào được giữ lại.
- Given phiên `VALIDATED` của chính tôi có `errorRows = 0` When `POST /api/imports/:id/commit` → hệ thống khóa ghi, kiểm tra lại, **tạo bản sao lưu toàn bộ DB trước khi ghi dòng đầu tiên**, ghi, rồi trả 200 `{ created, updated, unchanged, skipped, backupId }`; phiên `COMMITTED`; bản ghi mới có `version = 1`, `created_by` = người nhập, `search_text` và `record_filter_values` đúng (tìm `inRecords`/lọc `ff.` thấy ngay); mỗi bản ghi tạo/sửa có 1 audit `CREATE`/`UPDATE` kèm `employee_id` và `import_job_id`, cộng 1 audit `IMPORT` tóm tắt (có `backupId`).
- Phiên còn dòng lỗi → 409 "Tệp còn N dòng lỗi", không sao lưu, không ghi gì. Dữ liệu thay đổi giữa 2 bước (mục danh mục vừa bị ẩn, hồ sơ vừa bị xóa, Mã CBVC vừa được người khác tạo hoặc đổi, định nghĩa chức năng đổi) → phát hiện ở bước kiểm tra lại (trước khi sao lưu) → 409 kèm danh sách lỗi mới, phiên giữ `VALIDATED`, không bản ghi nào được ghi.
- **Lỗi ở bất kỳ dòng nào trong lúc ghi** (test giả lập ném lỗi ở dòng thứ 500/1.000; vi phạm ràng buộc DB; lỗi I/O) → dừng ngay (không xử lý dòng tiếp theo), khôi phục về trạng thái trước nhập theo 5.9.4: nội dung mọi bảng nghiệp vụ (so bằng hash toàn bộ dòng) **bằng đúng** trước khi bấm xác nhận; phiên `ROLLED_BACK` với `failed_row`; trả **409** `IMPORT_ROLLED_BACK` (lỗi do dữ liệu của dòng) hoặc **500** `IMPORT_ROLLED_BACK` (lỗi hệ thống), `details = { row, column, key, message, backupId, errorFile: "/api/imports/:id/error-file" }`; tệp lỗi đánh dấu dòng gây lỗi; không dòng nào được giữ lại.
- Sao lưu thất bại → **500** `IMPORT_BACKUP_FAILED`, không ghi gì, phiên `FAILED`. Khôi phục thất bại → **500** `IMPORT_RESTORE_FAILED` (chi tiết ở US-23).
- Phiên của người khác → 404; phiên không ở trạng thái `VALIDATED` (đã commit, `ROLLED_BACK`, `FAILED`…) → 409 "Phiên đã kết thúc (trạng thái X), vui lòng tải tệp lên kiểm tra lại"; quá 30 phút kể từ kiểm tra → 410 "Phiên kiểm tra đã hết hạn, vui lòng tải tệp lên lại"; đang có lượt nhập khác ghi dữ liệu → 503 `IMPORT_IN_PROGRESS`; thiếu header CSRF → 403.
- Trùng (nhập chức năng): dòng trùng bản ghi chưa xóa của cùng nhân sự hoặc trùng dòng trước trong tệp → tính vào `duplicateRows`, được đánh dấu trong `preview`/tệp lỗi; `duplicatePolicy=SKIP` (mặc định) → không ghi, đếm vào `skipped`; `ALLOW` → ghi tất cả.
- Hiệu năng (dữ liệu `seed:large`): tệp 10.000 dòng kiểm tra ≤ 15 s; sao lưu trước nhập ≤ 5 s; ghi ≤ 10 s; tổng thời gian khóa ghi ≤ 20 s; hoàn tác bằng ROLLBACK ≤ 2 s; khôi phục vật lý từ bản sao lưu ≤ 30 s.

**US-20 Nhập hồ sơ thông tin chung.** Là ADMIN (USER chỉ chế độ "Chỉ thêm mới"), tôi muốn thêm/cập nhật hàng loạt thông tin chung từ biểu mẫu.
- `mode=CREATE` (mặc định): Mã CBVC chưa có → tạo hồ sơ `WORKING` với mã đã chuẩn hóa; đã có (so sau chuẩn hóa) → lỗi dòng "Mã CBVC đã tồn tại"; trùng mã hồ sơ đã xóa mềm → lỗi dòng "Mã CBVC thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác".
- `mode=UPDATE`: mã chưa có → lỗi dòng; Mã CBVC chỉ dùng để xác định người, **không đổi được mã qua nhập**; ô trống hoặc cột vắng = giữ nguyên; chỉ trường đổi giá trị được ghi, `version` + 1, audit chỉ trường đổi; dòng không đổi gì → đếm `unchanged`, không ghi, không audit. Hồ sơ sau khi gộp vẫn phải hợp lệ theo US-04.
- `mode=UPSERT`: mã chưa có → tạo, có → cập nhật như trên; kết quả kiểm tra nêu `toCreate`, `toUpdate`, `unchanged`.
- Danh mục nhập bằng mã: đơn vị, khoa/phòng (phải thuộc đơn vị trong dòng, hoặc đơn vị hiện tại khi cập nhật không có cột/ô đơn vị), danh mục chung đúng `type`, giới tính `NAM`/`NU`; mã sai/đã ẩn/đã xóa → lỗi dòng.
- 2 dòng trong tệp cùng Mã CBVC (sau chuẩn hóa, vd `cb001` và `CB001 `) hoặc cùng CCCD → lỗi cả hai dòng; CCCD trùng hồ sơ khác trong DB → lỗi dòng.
- Lỗi lúc ghi ở chế độ `UPDATE`/`UPSERT` → các hồ sơ đã cập nhật ở dòng trước đó trở về giá trị và `version` cũ, hồ sơ đã tạo biến mất (không để lại dòng xóa mềm), `staff_code_history` không đổi.
- USER gửi `UPDATE`/`UPSERT` → 403 (cả bước kiểm tra và commit).

**US-21 Tệp lỗi & lịch sử nhập.** Là người nhập, tôi muốn tải tệp lỗi để sửa nhanh và xem lại các lần nhập.
- `GET /api/imports/:id/error-file` → 200 `.xlsx` giữ nguyên cột và 2 hàng tiêu đề của biểu mẫu, đủ mọi dòng, thêm cột cuối "Lỗi" (dòng hợp lệ để trống, dòng trùng ghi "Trùng — bỏ qua"; phiên `ROLLED_BACK`: dòng gây lỗi lúc ghi ghi rõ lỗi, các dòng khác ghi chú "Chưa nhập — đã khôi phục"); dòng lỗi tô nền đỏ nhạt. Sửa xong tải chính tệp đó lên lại → được nhận (cột "Lỗi" bị bỏ qua). Thư mục phiên đã dọn (> 24 giờ) → 410. Giá trị bắt đầu bằng `=`, `+`, `-`, `@` được ghi dạng văn bản (không thành công thức).
- `GET /api/imports/:id` → thông tin phiên (gồm `status`, `backupId`, `failedRow`, `rollbackMethod`, `message`) + lỗi phân trang (`page`, `pageSize` ≤ 100).
- `GET /api/imports` → USER chỉ thấy phiên của mình, ADMIN thấy tất cả (lọc người/đối tượng/khoảng ngày/trạng thái); mỗi dòng: thời điểm, người, đối tượng, tên tệp, số dòng, trạng thái (`VALIDATED`, `COMMITTING`, `COMMITTED`, `ROLLED_BACK`, `FAILED`, `RESTORE_FAILED`, `EXPIRED`), số thêm/cập nhật/bỏ qua. USER mở phiên của người khác → 404.

**US-22 Mã CBVC — định danh nghiệp vụ & đổi mã.** Là ADMIN, tôi muốn mỗi nhân sự có đúng 1 Mã CBVC duy nhất dùng để xác định người ở mọi nơi, và chỉ tôi được đổi mã khi cần.
- Given USER sửa hồ sơ When `PATCH /api/employees/:id` có `staffCode` khác giá trị hiện tại → 403 "Chỉ ADMIN được đổi Mã CBVC" và không lưu trường nào; gửi `staffCode` bằng giá trị hiện tại (sau chuẩn hóa) → bỏ qua, không lỗi.
- Given ADMIN đổi `CB001` → `CB100` (mã mới hợp lệ, chưa dùng) → 200, `version` + 1, audit `UPDATE` với `before.staffCode = "CB001"`, `after.staffCode = "CB100"`; mọi bản ghi chức năng, ảnh, tệp, nhật ký cũ vẫn gắn đúng người (liên kết bằng `employee_id`, không theo mã); `search_text` cập nhật — tìm `CB100` ra người đó, tìm `CB001` không ra.
- ADMIN đổi sang mã trùng hồ sơ khác (kể cả khác hoa/thường hoặc hồ sơ đã xóa mềm) hoặc sang mã đã từng được dùng → 409 `staffCode`; mã rỗng/khoảng trắng → 400; > 20 ký tự → 400. Mã cũ sau khi đổi **không được cấp lại** cho hồ sơ khác (409) — mã cũ được giữ trong bảng `staff_code_history`.
- Tra cứu theo mã: `GET /api/employees/by-code/:staffCode` → 200 hồ sơ (so sau chuẩn hóa, `cb001` tìm ra `CB001`); không có/đã xóa → 404. Frontend `/employees/code/:staffCode` chuyển tới `/employees/:id`; mọi màn hình liên quan nhân sự (danh sách, tiêu đề hồ sơ, form, nhật ký, thùng rác, kết quả/lịch sử nhập, xuất Excel) hiện Mã CBVC.
- Hai request đồng thời tạo cùng mã → đúng 1 request 201, request còn lại 409 (UNIQUE index ở DB bảo đảm, không chỉ kiểm tra ở ứng dụng).

**US-23 Bảo vệ dữ liệu khi nhập: sao lưu trước, khóa ghi, khôi phục.** Là ADMIN (và mọi người dùng đang làm việc đồng thời), tôi muốn mỗi lần xác nhận nhập đều được sao lưu trước và tự khôi phục khi lỗi, mà không làm mất dữ liệu người khác nhập trong lúc đó.
- **Sao lưu trước:** Given commit hợp lệ → trước khi ghi dòng đầu tiên có tệp `BACKUP_DIR\pre-import\hr-preimport-YYYYMMDD-HHmmss-<8 ký tự đầu uuid phiên>.db` mở được, `PRAGMA quick_check` = `ok`; `import_jobs.backup_id`/`backup_path` lưu tên/đường dẫn; audit `BACKUP` (`kind=PRE_IMPORT`, `importJobId`) và log pino ghi đường dẫn; response 200 có `backupId`.
- **Khóa ghi:** Given đang nhập (từ lúc giành khóa đến khi ghi xong hoặc khôi phục xong) When bất kỳ người dùng nào gửi `POST/PUT/PATCH/DELETE /api/*` (kể cả `/api/imports/validate`, commit của phiên khác, "Sao lưu ngay", đăng nhập, đổi mật khẩu; ngoại lệ duy nhất: `POST /api/auth/logout`) → **503** `IMPORT_IN_PROGRESS`, header `Retry-After: 30`, message "Hệ thống đang nhập dữ liệu, vui lòng thử lại sau ít phút"; DB không đổi; request `GET` vẫn 200 (có thể chờ ≤ 10 s trong pha ghi đồng bộ). Sau khi nhập xong, gửi lại cùng request → thành công. Frontend giữ nguyên dữ liệu đang nhập trên form, hiện banner "Đang nhập dữ liệu…" và tự ẩn khi `GET /api/system/status` trả `writeGate = OPEN`.
- **Một lượt nhập tại một thời điểm:** 2 commit của 2 phiên khác nhau gửi gần như đồng thời → đúng 1 chạy, cái còn lại 503 `IMPORT_IN_PROGRESS`; phiên bị từ chối vẫn `VALIDATED` và commit lại được sau đó.
- **Khôi phục khi lỗi:** Given lỗi ở dòng thứ N khi ghi → hash nội dung `employees`, `function_records`, `record_filter_values`, `staff_code_history` sau khôi phục bằng trước nhập (cả 2 đường: ROLLBACK và khôi phục vật lý từ bản sao lưu — test ép được từng đường); phiên `ROLLED_BACK`, `failed_row = N`, `rollback_method` = `TRANSACTION` hoặc `SNAPSHOT`; audit `IMPORT_ROLLBACK`; khóa được nhả (request ghi kế tiếp → 200); bản sao lưu được giữ.
- **Sao lưu thất bại** (đĩa trống < 2 × kích thước DB, lỗi I/O, quá 60 s, `quick_check` ≠ ok) → 500 `IMPORT_BACKUP_FAILED` "Không tạo được bản sao lưu trước khi nhập (<lý do>); chưa ghi dữ liệu nào", phiên `FAILED`, không bảng nghiệp vụ nào đổi, khóa được nhả.
- **Khôi phục thất bại** (ROLLBACK không bảo đảm và chép bản sao lưu cũng lỗi) → 500 `IMPORT_RESTORE_FAILED` nêu đường dẫn bản sao lưu và lệnh `restore.cmd "<đường dẫn>"`; tạo tệp đánh dấu `DATA_DIR\RESTORE_REQUIRED.json`; log mức `fatal`; phiên `RESTORE_FAILED` (nếu còn ghi được DB); hệ thống vào bảo trì: mọi `/api/*` trừ `/api/health` và `/api/system/status` → 503 `MAINTENANCE_RESTORE_FAILED` "Hệ thống đang bảo trì do lỗi khôi phục dữ liệu, vui lòng liên hệ quản trị", **kể cả sau khi khởi động lại service**, cho tới khi IT chạy `restore.cmd` (xóa tệp đánh dấu); bản sao lưu đó không bao giờ bị xoay vòng xóa.
- **Dừng đột ngột:** tiến trình chết giữa lúc ghi (test giả lập: phiên `COMMITTING` khi khởi động) → trước khi nhận request, hệ thống đối chiếu dấu vân tay dữ liệu với giá trị lưu trước khi ghi: khớp → phiên `ROLLED_BACK` (SQLite đã tự hoàn tác giao dịch dở); lệch → tự khôi phục vật lý từ `backup_path` rồi mới mở cổng HTTP.
- **Xoay vòng:** bản sao lưu trước nhập giữ `IMPORT_BACKUP_KEEP` (mặc định 10) bản mới nhất, **tách riêng** khỏi xoay vòng `BACKUP_KEEP` của sao lưu hằng ngày; hiện ở `/admin/system` với loại "Trước khi nhập" và tải xuống được (ADMIN).
- USER thấy banner/thông báo nhưng không thấy đường dẫn bản sao lưu; `GET /api/system/status` không lộ đường dẫn với USER.

---

## 4. Giả định, phân quyền & ràng buộc

**Giả định:** A1 — Q1–Q4 (bảng mục 0). A2 — Múi giờ `Asia/Ho_Chi_Minh`; tuổi tính ở backend. A3 — Hiển thị ngày `dd/MM/yyyy`, API `YYYY-MM-DD`. A4 — Seed: tài khoản `admin` với mật khẩu ngẫu nhiên in ra console lần chạy đầu và bắt đổi ở lần đăng nhập đầu; danh mục chung đầy đủ (54 dân tộc, tôn giáo, quốc tịch…); 9 chức năng mặc định (5.5); `seed:demo` thêm 50 nhân sự mẫu, `seed:large` 3.000 nhân sự × ~10 bản ghi (chỉ dùng đo hiệu năng). A5 — Máy chủ Windows 10/11 hoặc Server 2016+, x64, ≥ 4 GB RAM, đã cài Node 20 LTS (bộ cài MSI offline). A6 — Mã của danh mục (đơn vị, khoa/phòng, danh mục chung, mục danh mục chức năng) là khóa nhập liệu ổn định; ADMIN không đổi mã mục đang dùng trong biểu mẫu đã phát hành.
**A7 — Quy tắc Mã CBVC (đã chốt Q6):** mỗi nhân sự có đúng 1 Mã CBVC — định danh nghiệp vụ chính trên toàn hệ thống. Bắt buộc; ≤ 20 ký tự; chuẩn hóa khi lưu và khi so khớp: trim + IN HOA (so khớp không phân biệt hoa/thường); duy nhất **kể cả hồ sơ đã xóa mềm**, không cấp lại (kể cả mã cũ sau khi đổi); UNIQUE index ở DB. Chỉ ADMIN được đổi mã, mỗi lần đổi ghi nhật ký. Liên kết nội bộ (bản ghi chức năng, ảnh, tệp, nhật ký) dùng `employees.id`, không phụ thuộc mã. Nhập Excel, tìm kiếm, xuất Excel, tham chiếu giữa các màn hình dùng Mã CBVC để xác định người. Mã 2 tùy chọn, không duy nhất.
**A8 — Quy tắc nhập dữ liệu (đã chốt Q5, Q5a–Q5e):**
- (Q5) Có nhập dữ liệu cho thông tin chung và từng chức năng động bằng biểu mẫu do hệ thống tạo, quy trình 2 bước kiểm tra → xác nhận; không kết nối trực tiếp CSDL hệ thống cũ (xuất ra biểu mẫu rồi nhập).
- (Q5a) **Toàn bộ hoặc không, có sao lưu và khôi phục:** bước kiểm tra (không ghi DB) vẫn bắt buộc — còn ≥ 1 dòng lỗi thì không xác nhận được (409). Khi xác nhận: khóa ghi toàn hệ thống → kiểm tra lại → **sao lưu toàn bộ DB bằng cơ chế B19 trước khi ghi dòng đầu tiên** → ghi; lỗi ở bất kỳ dòng nào → dừng ngay và đưa dữ liệu về trạng thái trước nhập, không dòng nào được giữ lại; sao lưu thất bại → không nhập (500); khôi phục thất bại → lỗi nghiêm trọng, giữ bản sao lưu, chế độ bảo trì, hướng dẫn `restore.cmd`. Chỉ 1 lượt nhập ghi tại một thời điểm; trong lúc đó request ghi khác nhận 503. Cơ chế chi tiết và lý do chọn: mục 5.9.4.
- (Q5b) Nhập bản ghi chức năng và nhập hồ sơ chế độ "Chỉ thêm mới": **USER và ADMIN**. Chế độ "Chỉ cập nhật" và "Thêm mới hoặc cập nhật" hồ sơ: **chỉ ADMIN**.
- (Q5c) **Chỉ hỗ trợ `.xlsx`**; `.xls`, `.csv` và mọi định dạng khác → 415, hướng dẫn "Lưu thành → Excel Workbook (.xlsx)". Thư viện đọc/ghi duy nhất: `exceljs` (+ `yauzl` kiểm tra zip).
- (Q5d) Dòng bản ghi chức năng trùng bản ghi đã có (cùng nhân sự, mọi giá trị nhập giống hệt) hoặc trùng dòng khác trong tệp → đánh dấu "Trùng", mặc định **bỏ qua** (không phải lỗi, không ghi); người nhập chọn được "Vẫn nhập dòng trùng". Nhập bản ghi chức năng chỉ **thêm mới**, không sửa/xóa bản ghi đã có.
- (Q5e) Khi cập nhật hồ sơ qua tệp, ô trống/cột vắng = **giữ nguyên** giá trị cũ (không xóa giá trị qua nhập; muốn xóa thì sửa trên form).

| Thao tác | ADMIN | USER |
|----------|:-----:|:----:|
| Xem danh sách, hồ sơ, thống kê, xuất Excel, tải tệp | ✔ | ✔ |
| Thêm/sửa hồ sơ (đặt Mã CBVC khi tạo mới), ảnh, bản ghi chức năng, tải tệp lên | ✔ | ✔ |
| Đổi Mã CBVC của hồ sơ đã có | ✔ | ✘ |
| Tải biểu mẫu nhập; nhập bản ghi chức năng; nhập hồ sơ chế độ "Chỉ thêm mới"; xem/tải tệp lỗi và lịch sử nhập **của mình** | ✔ | ✔ |
| Nhập hồ sơ chế độ "Chỉ cập nhật"/"Thêm mới hoặc cập nhật"; xem lịch sử nhập của mọi người | ✔ | ✘ |
| Mọi thao tác xóa (2 bước), thùng rác, khôi phục | ✔ | ✘ |
| Chức năng, trường, danh mục (chung & riêng), tài khoản, nhật ký, sao lưu (gồm xem/tải bản sao lưu trước nhập) | ✔ | ✘ |

**Ràng buộc phi chức năng:**
- Trình duyệt Chrome/Edge mới nhất, rộng ≥ 1280px; không gọi tài nguyên Internet (font, CDN) — mọi thứ đóng gói sẵn.
- Hiệu năng (dữ liệu `seed:large`, 30 phiên đồng thời bằng autocannon): danh sách/tìm kiếm p95 ≤ 300 ms; tải hồ sơ + bản ghi ≤ 300 ms; thống kê ≤ 1 s; xuất 3.000 dòng ≤ 5 s; nhập 10.000 dòng: kiểm tra ≤ 15 s, sao lưu trước nhập ≤ 5 s, ghi ≤ 10 s, khóa ghi toàn hệ thống ≤ 20 s; không lỗi `SQLITE_BUSY`.
- Bảo mật: bcrypt cost 10; cookie HttpOnly + SameSite=Strict; API ghi yêu cầu header `X-Requested-With: hr-manager` (chống CSRF); kiểm tra quyền ở backend mọi endpoint; tệp lưu tên UUID ngoài thư mục web, chỉ phục vụ qua API có xác thực; `helmet`; giới hạn body JSON 1 MB; tệp nhập (multipart) chỉ `.xlsx`, ≤ 10 MB, chống zip bomb và chèn công thức (mục 5.9).
- An toàn dữ liệu khi nhập: không bao giờ chấp nhận ghi của người khác trong khoảng giữa lúc chụp bản sao lưu trước nhập và lúc nhập xong/khôi phục xong (mục 5.9.4).
- Chất lượng: TypeScript `strict`, ESLint sạch; mọi tiêu chí có mã HTTP có test Vitest + Supertest.
- CSDL: chỉ dùng SQL chuẩn qua Kysely; phần đặc thù SQLite (PRAGMA, `json_*`) gói trong `backend/src/db/dialect.ts` để chuyển PostgreSQL.

---

## 5. Kiến trúc

### 5.1 Công nghệ
| Lớp | Lựa chọn |
|-----|----------|
| Chung | Node.js 20 LTS, TypeScript, npm workspaces (`backend`, `frontend`) |
| Backend | Express 4, **better-sqlite3** (SQLite WAL, 1 tệp) + **Kysely** (query builder có kiểu, migration), Zod, `bcryptjs` (thuật toán bcrypt, không cần biên dịch native), `express-session` + store SQLite tự viết (bảng `sessions`), multer, exceljs, helmet, pino (log ra tệp), node-cron (sao lưu); nhập dữ liệu: **chỉ `exceljs`** (đọc/ghi `.xlsx`) + `yauzl` (kiểm tra zip chống zip bomb) — lý do ở 5.9 |
| Frontend | React 18 + Vite, React Router 6, TanStack Query 5, Tailwind CSS 3, React Hook Form + Zod |
| Test | Vitest + Supertest (backend, DB `:memory:`/tệp tạm), Vitest + RTL (frontend), Playwright (E2E smoke), autocannon (tải) |
| Windows | `node-windows` (tạo service, mặc định) hoặc NSSM (phương án dự phòng) |

**Lý do bỏ Prisma:** cần PRAGMA WAL, hàm `json_*`, bảng chỉ mục lọc động và đóng gói offline gọn (không có query-engine binary); Kysely vẫn có kiểu và hỗ trợ PostgreSQL.
**Một tiến trình:** Express phục vụ `/api/*` và tệp tĩnh `frontend/dist` (fallback `index.html` cho route SPA). SQLite mở 1 kết nối ghi duy nhất trong tiến trình; PRAGMA: `journal_mode=WAL`, `synchronous=NORMAL`, `foreign_keys=ON`, `busy_timeout=5000`. Mọi thao tác ghi nhiều bảng chạy trong transaction đồng bộ (better-sqlite3) — đủ cho 30 người dùng. Mọi module lấy kết nối qua `getDb()` của `db/connection.ts` (không giữ tham chiếu riêng, kể cả session store) để kết nối có thể được đóng và mở lại khi khôi phục bản sao lưu trước nhập (5.9.4).
**Chuyển PostgreSQL (khi cần):** đổi dialect Kysely sang `PostgresDialect` (`pg`), viết lại `dialect.ts` (`json_extract` → `->>`, cột `data` thành `jsonb`), chạy lại migration; sao lưu chuyển sang `pg_dump`. Không làm ở giai đoạn 1.

### 5.2 Cấu trúc thư mục
```
hr-manager/
├── package.json  README.md  .gitignore
├── docs/  PLAN.md  UI-SPEC.md  REVIEW.md  INSTALL-WINDOWS.md (B21)  ADMIN-GUIDE.md (F15)
├── backend/
│   ├── .env.example  package.json  tsconfig.json  vitest.config.ts
│   ├── src/
│   │   ├── server.ts  app.ts  config.ts  cli.ts     # config đọc .env: HOST, PORT, DATA_DIR, BACKUP_*, SESSION_SECRET, IMPORT_*
│   │   ├── db/   connection.ts (getDb, reopen)  dialect.ts  schema.ts (kiểu Kysely)  migrations/  seed/{base,functions,demo,large}.ts
│   │   ├── lib/  errors.ts  normalize.ts (bỏ dấu)  staff-code.ts (chuẩn hóa Mã CBVC)  age.ts  audit.ts  confirm-token.ts  soft-delete.ts  files.ts  excel.ts  backup.ts  pagination.ts
│   │   │         write-gate.ts  import-safety.ts  snapshot-restore.ts  fingerprint.ts   # B22
│   │   ├── middleware/ write-gate.ts (B22)  session.ts  auth.ts  rbac.ts  csrf.ts  validate.ts  errorHandler.ts
│   │   └── modules/ auth/ users/ units/ departments/ lookups/ employees/ files/
│   │                functions/ (định nghĩa: functions, fields, catalogs, items)
│   │                records/ (bản ghi + dynamic-validator.ts + indexer.ts)
│   │                import/ (routes, service, jobs, template, columns-employee, columns-function,
│   │                         xlsx-reader, cells, function-importer, employee-importer,
│   │                         duplicates, error-file)
│   │                stats/ audit/ delete-requests/ trash/ system/ (backup, trạng thái cổng ghi, thông tin hệ thống)
│   └── tests/  helpers.ts  *.test.ts  fixtures/import/  perf/{load,import}.ts
├── frontend/src/
│   ├── api/  auth/  router.tsx  utils/
│   ├── components/ layout/ (gồm SystemStatusBanner)  ui/ (Button, Input, Combobox, DateInput, Table, Modal, Tabs, Pagination, EmptyState, Toast, ConfirmDeleteDialog 2 bước, PhotoUpload, FileUpload)
│   ├── features/dynamic/ FieldInput.tsx  FieldDisplay.tsx  buildZod.ts  RecordTab.tsx  RecordFormModal.tsx  FunctionFilter.tsx
│   └── pages/ login/ employees/{List,Edit,View,ByCode}  import/{ImportPage,ImportResult,ImportHistory}  admin/{functions,lookups,users,audit,trash,system}  stats/  errors/
└── scripts/
    ├── build-release.mjs                 # build 2 phía → release/hr-manager-<ver>/
    └── windows/ install.cmd  uninstall.cmd  service-install.js  service-uninstall.js  backup-now.cmd  restore.cmd  nssm-install.cmd
```
Dữ liệu chạy thật nằm ngoài thư mục cài đặt: `DATA_DIR` (mặc định `C:\HRManagerData\`) gồm `hr.db`, `uploads\{photos,files}\`, `imports\` (tạm, tự dọn sau 24 giờ, không sao lưu), `backups\` (gồm `backups\pre-import\`), `logs\`, và khi khôi phục thất bại: `RESTORE_REQUIRED.json`, `hr.db.failed-import-<uuid>` (giữ để điều tra).

### 5.3 Quy ước API
- Tiền tố `/api`, JSON. Lỗi: `{ "error": { "code", "message" (tiếng Việt), "details": { field: msg } } }`; 500 không lộ stack.
- Phân trang `page`, `pageSize` → `{ data, total, page, pageSize }`. Bản ghi có `version` (khóa lạc quan): PATCH gửi `version`, lệch → 409.
- Mọi bảng nghiệp vụ có `created_at/by`, `updated_at/by`, `deleted_at/by` (xóa mềm); truy vấn mặc định lọc `deleted_at IS NULL`.
- Mọi response có nhân sự (danh sách, chi tiết, bản ghi, audit, thùng rác, kết quả nhập) kèm `staffCode` hiện tại để hiển thị; tham số đường dẫn nội bộ vẫn là `id`.
- **Cổng ghi (B22):** khi đang nhập dữ liệu, mọi `POST/PUT/PATCH/DELETE /api/*` (trừ `POST /api/auth/logout`) → 503 `IMPORT_IN_PROGRESS` + `Retry-After: 30`; khi đang khôi phục vật lý → mọi `/api/*` trừ `/api/health` → 503 `MAINTENANCE`; khi khôi phục thất bại → mọi `/api/*` trừ `/api/health`, `/api/system/status` → 503 `MAINTENANCE_RESTORE_FAILED`. Chọn 503 + `Retry-After` (không dùng 423 — 423 là khóa tài nguyên WebDAV) vì đây là tình trạng tạm thời của cả hệ thống; frontend xử lý tập trung theo `code`.

### 5.4 Mô hình dữ liệu (SQLite, id INTEGER tự tăng)

**5.4.1 Hệ thống & danh mục chung**
- `users`: `username` unique, `full_name`, `password_hash`, `role` (`ADMIN`|`USER`), `is_active`, `must_change_password`, `failed_count`, `locked_until`.
- `sessions`: `sid` PK, `user_id`, `data`, `expires_at` (index).
- `audit_logs`: `user_id`, `action` (`CREATE|UPDATE|DELETE|RESTORE|LOGIN_FAILED|BACKUP|IMPORT|IMPORT_ROLLBACK`), `entity`, `entity_id`, `employee_id?`, `import_job_id?` (thêm ở migration `003_import`), `before?`, `after?` (JSON text), `created_at`. Index (`entity`,`entity_id`), (`employee_id`), (`created_at`), (`import_job_id`).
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
- `import_jobs`: `uuid` unique (dùng làm `:id` trên API), `user_id`, `target` (`EMPLOYEE|FUNCTION_RECORD`), `function_id?`, `mode` (`CREATE|UPDATE|UPSERT`; nhập chức năng luôn `CREATE`), `duplicate_policy` (`SKIP|ALLOW`), `original_name`, `size`, `status` (`VALIDATED|COMMITTING|COMMITTED|ROLLED_BACK|FAILED|RESTORE_FAILED|EXPIRED`), `total_rows`, `valid_rows`, `error_rows`, `duplicate_rows`, `created_count`, `updated_count`, `unchanged_count`, `skipped_count`, `definition_hash` (băm định nghĩa trường/cột lúc kiểm tra), `backup_id?` (tên tệp sao lưu trước nhập), `backup_path?`, `pre_fingerprint?` (JSON dấu vân tay dữ liệu ngay trước khi ghi — 5.9.4), `failed_row?`, `rollback_method?` (`TRANSACTION|SNAPSHOT`), `message?` (lý do FAILED/ROLLED_BACK/RESTORE_FAILED), `created_at`, `expires_at` (+30 phút), `commit_started_at?`, `committed_at?`, `finished_at?`. Index (`user_id`,`created_at`), (`created_at`), (`status`). Không xóa (là nhật ký nhập). Chỉ định dạng `.xlsx` nên không có cột `format`.
- Tệp phiên: `DATA_DIR\imports\<uuid>\` gồm `source.xlsx` (tệp gốc), `rows.json` (giá trị thô đã đọc theo cột), `result.json` (lỗi, trùng, kết quả từng dòng, lỗi lúc ghi nếu có). Xóa sau 24 giờ bởi job dọn tệp (B08). Thư mục phiên nằm ngoài DB nên không bị ảnh hưởng khi khôi phục bản sao lưu.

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
| GET | `/api/health` | công khai | phiên bản, trạng thái DB, `maintenance` (trạng thái cổng ghi) |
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
| POST | `/api/imports/validate` | mọi; `mode=UPDATE\|UPSERT` chỉ ADMIN | multipart: `file` (**chỉ `.xlsx`**), `target` (`employees`\|`function`), `functionId?`, `mode?` (mặc định `CREATE`), `duplicatePolicy?` (mặc định `SKIP`) → 200 kết quả kiểm tra (không ghi bảng nghiệp vụ); 400 lỗi tệp/cấu trúc; 415 không phải `.xlsx`; 429 quá tải; 503 `IMPORT_IN_PROGRESS` |
| GET | `/api/imports` | mọi (USER: chỉ của mình) | lịch sử: `userId` (ADMIN), `target`, `status`, `from`, `to`, phân trang |
| GET | `/api/imports/:id?page=&pageSize=` | người tạo / ADMIN | thông tin phiên (gồm `backupId`, `failedRow`, `rollbackMethod`) + lỗi phân trang |
| GET | `/api/imports/:id/error-file` | người tạo / ADMIN | `.xlsx` kèm cột "Lỗi"; 410 khi tệp phiên đã dọn |
| POST | `/api/imports/:id/commit` | chỉ người tạo phiên | khóa ghi → kiểm tra lại → sao lưu → ghi (5.9.4). 200 `{created, updated, unchanged, skipped, backupId}`; 404 phiên của người khác; 409 còn lỗi/phiên đã kết thúc/dữ liệu đổi/`IMPORT_ROLLED_BACK` (lỗi do dữ liệu dòng); 410 hết hạn; 500 `IMPORT_BACKUP_FAILED` \| `IMPORT_ROLLED_BACK` (lỗi hệ thống) \| `IMPORT_RESTORE_FAILED`; 503 `IMPORT_IN_PROGRESS` |
| GET | `/api/system/status` | đăng nhập (kể cả khi bảo trì) | `{ writeGate: OPEN\|IMPORTING\|RESTORING\|RESTORE_FAILED, since?, importedBy? (họ tên), retryAfterS? }`; ADMIN thêm `importJobId?`, `backupPath?` |
| POST | `/api/delete-requests` | ADMIN | `{entity, id}` → `{token, confirmText, impact}` |
| DELETE | `/api/{employees|records|functions|fields|catalogs|catalog-items|lookups/:type|units|departments}/:id` | ADMIN | body `{confirmToken, confirmText}` |
| GET / POST | `/api/trash?entity=` / `/api/trash/:entity/:id/restore` | ADMIN | |
| GET | `/api/stats/summary?unitId=`, `/api/stats/function-field/:fieldId?unitId=` | mọi | |
| GET | `/api/audit?entity=&userId=&employeeId=&staffCode=&from=&to=` | ADMIN | `staffCode` tra theo mã hiện tại |
| GET / POST / GET | `/api/system/backups?kind=`, `/api/system/backups` (sao lưu ngay), `/api/system/backups/:name/download` | ADMIN | danh sách kèm `kind` (`DAILY\|MANUAL\|PRE_IMPORT`), kích thước, thời điểm, `importJobId` (nếu PRE_IMPORT) |

`entity` hợp lệ: `employee, record, function, field, catalog, catalogItem, lookup, unit, department`. Endpoint lạ → 404.

### 5.7 Màn hình (chi tiết trong UI-SPEC)
`/login`, `/change-password`; `/employees` (danh sách + lọc cố định + panel "Lọc theo chức năng" + xuất Excel + nút "Nhập từ Excel"; ô "Mở theo Mã CBVC" trên thanh trên cùng); `/employees/new`, `/employees/:id/edit` (ảnh + thông tin chung; tab "Thông tin 1", "Thông tin 2", sau đó tab chức năng theo `sort_order`; ô Mã CBVC chỉ đọc với USER khi sửa, ADMIN đổi qua nút "Đổi mã" có hộp xác nhận); `/employees/:id` (chỉ đọc, tiêu đề "Mã CBVC — Họ tên", lịch sử cho ADMIN); `/employees/code/:staffCode` (chuyển tới hồ sơ hoặc 404); `/import` (mọi vai trò: chọn đối tượng → tải biểu mẫu → tải tệp `.xlsx` lên → xem lỗi → xác nhận → tiến trình "Đang sao lưu… / Đang ghi…" → kết quả thành công / đã khôi phục / lỗi), `/import/history` (lịch sử nhập; tham số `?target=function&functionId=` để mở sẵn đối tượng); `/stats`; ADMIN: `/admin/functions` (danh sách) → `/admin/functions/:id` (tab Trường: bảng kéo thả thứ tự + modal trường; tab Danh mục: danh mục trái, mục phải; xem trước form), `/admin/lookups`, `/admin/users`, `/admin/audit`, `/admin/trash`, `/admin/system` (sao lưu gồm loại "Trước khi nhập", trạng thái cổng ghi, thông tin máy chủ); `/403`, `/404`. Mọi trang: banner toàn cục khi cổng ghi ≠ OPEN (đang nhập dữ liệu / bảo trì).

### 5.8 Đóng gói & triển khai Windows
- `npm run release` → `release/hr-manager-<ver>/`: `backend/dist`, `frontend/dist`, `node_modules` production (better-sqlite3 prebuild win-x64 cho Node 20 — chạy `npm ci --omit=dev` trên máy Windows build hoặc tải prebuild `--platform=win32 --arch=x64`), `.env.example`, `scripts/windows/*`. Nén thành `.zip` để chép bằng USB.
- `install.cmd` (chạy Administrator): kiểm tra `node -v` = 20.x; tạo `DATA_DIR`; sinh `.env` (hỏi PORT mặc định 8080, HOST mặc định `0.0.0.0`, sinh `SESSION_SECRET` ngẫu nhiên); chạy migration + seed cơ bản (in mật khẩu admin); `node service-install.js` (node-windows, tên "HR Manager", tự khởi động, tự khởi động lại khi lỗi); `netsh advfirewall firewall add rule name="HR Manager" dir=in action=allow protocol=TCP localport=<PORT> profile=domain,private`; in địa chỉ `http://<IP-LAN>:<PORT>`.
- Phương án NSSM: `nssm-install.cmd` dùng `nssm install "HR Manager" "C:\Program Files\nodejs\node.exe" backend\dist\server.js`, `AppDirectory`, `AppStdout` → `DATA_DIR\logs`.
- Đổi cổng/IP: sửa `.env` (`PORT`, `HOST` = IP LAN cụ thể nếu muốn chỉ nghe 1 card mạng) → khởi động lại service (`sc stop/start "HR Manager"` hoặc services.msc) → cập nhật rule tường lửa.
- Sao lưu: `backup(opts)` trong `lib/backup.ts` dùng `better-sqlite3 db.backup()` (online backup API, không dừng dịch vụ) → `backups\hr-YYYYMMDD-HHmm.db` + sao chép tệp mới trong `uploads\` sang `backups\uploads\` (chỉ thêm, không xóa); xoay vòng giữ `BACKUP_KEEP` bản DB. Cùng hàm dùng cho sao lưu trước nhập với `kind=PRE_IMPORT`, `dir=backups\pre-import`, không chép `uploads` (nhập không đụng tới tệp), xoay vòng riêng `IMPORT_BACKUP_KEEP`. `backup-now.cmd` gọi cùng hàm qua `node backend/dist/cli.js backup`. Khôi phục: `restore.cmd <tệp.db>` (chấp nhận cả tệp trong `backups\pre-import\`) → dừng service → đổi tên `hr.db` hiện tại thành `hr.db.before-restore` → chép bản sao lưu (xóa `-wal`, `-shm`) → `PRAGMA integrity_check` → xóa `RESTORE_REQUIRED.json` nếu có → khởi động service.
- Nâng cấp phiên bản: dừng service, thay thư mục cài đặt (giữ `.env`), khởi động — migration tự chạy khi khởi động, tự sao lưu DB trước khi migrate.

### 5.9 Nhập dữ liệu từ Excel (`.xlsx`)

#### 5.9.1 Quy tắc đã chốt (A8)
Toàn bộ hoặc không, có sao lưu trước và khôi phục khi lỗi (Q5a); USER nhập chức năng và hồ sơ chế độ `CREATE`, chỉ ADMIN `UPDATE`/`UPSERT` (Q5b); **chỉ `.xlsx`** (Q5c); trùng mặc định bỏ qua, có tùy chọn "Vẫn nhập dòng trùng", nhập chức năng chỉ thêm mới (Q5d); ô trống khi cập nhật = giữ nguyên (Q5e).

#### 5.9.2 Biểu mẫu & đọc tệp

**Đối tượng nhập (`target`):** `employees` (thông tin chung) hoặc `function` (bản ghi của **một** chức năng động, kèm `functionId`). Mỗi tệp chỉ một đối tượng. Người được xác định bằng Mã CBVC (A7), so khớp sau `normalizeStaffCode`.

**Biểu mẫu** (hệ thống tự tạo bằng exceljs tại thời điểm tải, theo định nghĩa hiện hành):
- Sheet "Dữ liệu": hàng 1 = nhãn (in đậm, trường bắt buộc có hậu tố " *"), hàng 2 = mã kỹ thuật (chữ xám nghiêng), cố định 2 hàng đầu; dữ liệu từ hàng 3. Cột A luôn là "Mã CBVC *" / `staffCode`. Chức năng: từ cột B là các trường **chưa xóa** có kiểu khác `file`, theo `sort_order`, mã kỹ thuật = `key` (chức năng có N trường nhập được → 1 + N cột). Hồ sơ: cột theo bảng dưới. Cột Mã CBVC, điện thoại, CCCD, số BHXH/BHYT, cột mã danh mục định dạng Text (giữ số 0 đầu); cột ngày định dạng `dd/mm/yyyy`; cột danh mục có data validation dạng danh sách trỏ sheet "Danh mục" (chỉ hỗ trợ chọn — backend vẫn kiểm tra).
- Sheet "Hướng dẫn": quy tắc chung (chỉ nhận tệp `.xlsx` — tệp `.xls`/`.csv` phải "Lưu thành → Excel Workbook (.xlsx)"; không sửa hàng 1–2, không chèn/xóa cột, mỗi dòng 1 bản ghi, tối đa 10.000 dòng/10 MB, ngày `dd/MM/yyyy`, danh mục nhập **MÃ**, Mã CBVC bắt buộc và không phân biệt hoa/thường, tệp đính kèm/ảnh không nhập được, có lỗi thì không dòng nào được nhập, hệ thống sao lưu trước khi ghi và tạm khóa ghi với mọi người trong lúc nhập) + bảng mỗi cột: Cột, Tên trường, Mã kỹ thuật, Kiểu, Bắt buộc, Ràng buộc (độ dài, min/max, số nguyên, nhiều dòng), Ví dụ.
- Sheet "Danh mục": mỗi trường kiểu danh mục 2 cột (Mã, Tên) — tiêu đề là tên trường — liệt kê mục đang hoạt động, chưa xóa, theo `sort_order`.
- Sheet ẩn `_meta`: `target`, mã chức năng, `definitionHash`, thời điểm tạo. Tệp tải lên có `_meta` khác đối tượng đang chọn → 400 "Biểu mẫu không đúng đối tượng/chức năng"; `definitionHash` khác hiện tại → chỉ thêm `warnings` "Biểu mẫu cũ, định nghĩa đã thay đổi" (cột vẫn ánh xạ theo mã kỹ thuật).
- Trường `file` không bắt buộc bị bỏ qua. Chức năng có trường `file` bắt buộc hoặc không còn trường nhập được → không tạo biểu mẫu, không nhận nhập (409) vì bản ghi nhập sẽ luôn thiếu tệp.

**Cột biểu mẫu hồ sơ** (theo thứ tự; `*` = bắt buộc khi tạo mới): `staffCode`* Mã CBVC, `fullName`* Họ tên, `code2` Mã 2, `alias` Bí danh, `gender`* Giới tính (mã `NAM`/`NU`), `dateOfBirth`* Ngày sinh, `unitCode`* Mã đơn vị, `departmentCode`* Mã khoa/phòng, `positionCode`, `professionalTitleCode`, `employeeTypeCode`*, `laborTypeCode`, `mainJobCode`, `officialDate`, `startDate`, `email`, `phone`, `ethnicityCode`, `nationalityCode`, `religionCode`, `idNumber`, `idIssueDate`, `idIssuePlaceCode`, `socialInsuranceNo`, `socialInsuranceDate`, `healthInsuranceNo`, `maritalStatusCode`, `educationLevelCode`, `permanentAddress`, `temporaryAddress`, `hometown`, `birthPlace`, `medicalSpecialtyTypeCode`, `specialtyGroupCode`, `stateMgmtGroupCode`, `leadershipGroupCode`, `note`, `evaluation`. Cột `…Code` của danh mục chung tra theo `lookup_items(type, code)` đúng `type`. Không nhập: ảnh, `status`, `leftDate` (hồ sơ tạo mới luôn `WORKING`); không đổi Mã CBVC qua nhập.

**Đọc tệp (chỉ `.xlsx`):**
- Kiểm tra theo thứ tự: (1) phần mở rộng tên tệp (không phân biệt hoa thường) phải là `.xlsx`, nếu không → 415 `UNSUPPORTED_FILE_TYPE` (gồm `.xls`, `.csv`, `.xlsm`, `.xltx`, `.ods`…); (2) kích thước ≤ 10 MB (multer) → nếu không 400; (3) 4 byte đầu là chữ ký ZIP `50 4B 03 04`, nếu không → 400 `INVALID_FILE` "Tệp không phải Excel .xlsx hợp lệ (có thể là tệp CSV/XLS bị đổi tên)"; (4) `yauzl` đọc central directory: tổng dung lượng giải nén ≤ 100 MB và ≤ 1.000 mục, có `[Content_Types].xml` và `xl/workbook.xml`, không có `xl/vbaProject.bin` → nếu không 400; (5) exceljs đọc workbook (lỗi phân tích → 400 `INVALID_FILE`). `mimetype` do trình duyệt gửi không được tin.
- Sheet dữ liệu: sheet tên "Dữ liệu", không có thì sheet đầu tiên. Nhận diện cột: nếu ô A2 = `staffCode` thì hàng 2 là hàng mã kỹ thuật, dữ liệu từ hàng 3; nếu không, so hàng 1 với nhãn trường (không dấu, không phân biệt hoa thường, bỏ " *"), dữ liệu từ hàng 2. Thứ tự cột không bắt buộc (ánh xạ theo mã/nhãn).
- Bỏ qua dòng trống hoàn toàn và cột "Lỗi" (`_errors`) của tệp lỗi. Số dòng báo lỗi = số hàng thật trong Excel.
- Lỗi cấu trúc → 400, không tạo phiên: thiếu cột Mã CBVC; cột lạ hoặc trùng; cột của trường đã xóa/kiểu `file`; thiếu cột của trường bắt buộc (chức năng; hồ sơ chế độ `CREATE`/`UPSERT`); 0 dòng dữ liệu; > 10.000 dòng; > 60 cột; mã kỹ thuật `__proto__`/`constructor`/`prototype`.

**Chuyển đổi giá trị ô** (rồi mới chạy validator nghiệp vụ chung):

| Kiểu | Chấp nhận | Lỗi / ghi chú |
|------|-----------|---------------|
| Văn bản | chuỗi; số đổi sang chuỗi (không thêm `.0`); rich text nối thành chuỗi; trim | độ dài như form (500/4.000; hồ sơ theo schema B07) |
| Số | ô số; chuỗi chỉ gồm chữ số, dấu `-` đầu, tối đa 1 dấu thập phân `,` hoặc `.` | dấu phân cách hàng nghìn không chấp nhận; trường số nguyên có `,`/`.` → lỗi; min/max |
| Ngày | ô ngày Excel (lấy thành phần UTC — exceljs trả Date UTC — không lệch múi giờ); chuỗi `d/M/yyyy` hoặc `dd/MM/yyyy` (ô Text); số serial Excel (hệ 1900) | ngày không có thật → lỗi; lưu `YYYY-MM-DD` |
| Danh mục | **MÃ** mục (trim, không phân biệt hoa thường, giữ dấu) thuộc đúng danh mục của trường, đang hoạt động, chưa xóa | "Mã 'DH' không có trong danh mục 'Loại bằng' (xem sheet Danh mục)"; mục đã ẩn/xóa → lỗi |
| Checkbox | `Có`/`Không`, `x`/trống, `1`/`0`, `TRUE`/`FALSE` (cả ô logic); không phân biệt hoa thường, không dấu | trống = không; giá trị khác → lỗi |
| Công thức | lấy giá trị kết quả đã lưu trong tệp | không có kết quả → lỗi "Ô chứa công thức chưa tính" |
| Mã CBVC | `normalizeStaffCode` (trim + IN HOA), số đổi sang chuỗi không `.0` | trống → lỗi "Mã CBVC là bắt buộc"; > 20 ký tự → lỗi; nhập chức năng: không có/đã xóa → lỗi; hồ sơ: theo chế độ (US-20) |

**Thư viện & lý do:**
- `exceljs` (đã dùng cho xuất) — thư viện **duy nhất** đọc/ghi `.xlsx`: đọc giá trị ô, kiểu ngày, kết quả công thức, rich text; ghi định dạng ô, data validation, sheet ẩn. Có trên npm registry, thuần JS, cài offline cùng `node_modules` của bản release.
- `yauzl` — đọc central directory của `.xlsx` để chặn tổng dung lượng giải nén > 100 MB hoặc > 1.000 mục (chống zip bomb) và kiểm tra cấu trúc workbook **trước** khi exceljs nạp toàn bộ tệp vào bộ nhớ (exceljs không có giới hạn này).
- Không dùng SheetJS, `csv-parse` (đã bỏ cùng `.xls`/CSV theo Q5c).

#### 5.9.3 Luồng 2 bước & trùng

1. **Kiểm tra** `POST /api/imports/validate` (multipart, multer giới hạn 10 MB, lưu tạm): kiểm tra định dạng/cấu trúc (415/400 nếu sai) → chuyển đổi từng ô → validate từng dòng bằng **chính** logic nghiệp vụ (`employees` service/schema của B07; `dynamic-validator` của B10) + kiểm tra tham chiếu (Mã CBVC, mã danh mục, trùng trong tệp và với DB) → lưu phiên `import_jobs` (`VALIDATED`) và thư mục phiên; **không ghi bảng nghiệp vụ, không sao lưu**. Trả 200 `{ importId, totalRows, validRows, errorRows, duplicateRows, toCreate, toUpdate, unchanged, warnings, errors (≤ 1.000 lỗi đầu, kèm errorsTruncated), preview (20 dòng đầu đã chuyển đổi, danh mục hiện "mã — tên", trạng thái từng dòng) }`. Bước này phát hiện sớm gần như mọi lỗi dữ liệu; cơ chế sao lưu + khôi phục ở bước 2 là lớp bảo vệ cho lỗi phát sinh lúc ghi.
2. **Xác nhận** `POST /api/imports/:id/commit`: theo 5.9.4.
- Phiên hết hạn 30 phút sau kiểm tra (410); chỉ người tạo phiên được commit; mỗi phiên commit 1 lần (409); tại một thời điểm chỉ 1 lượt nhập ghi (cổng ghi → 503 `IMPORT_IN_PROGRESS`); tối đa 2 lượt kiểm tra đồng thời toàn hệ thống (→ 429).

**Trùng & chế độ:**
- Bản ghi chức năng: chỉ **thêm mới**. Dòng "trùng" = cùng nhân sự và mọi giá trị trên các cột có trong tệp bằng nhau (sau chuyển đổi, so trên giá trị chuẩn hóa) với một bản ghi chưa xóa trong DB hoặc với một dòng phía trên trong tệp. `duplicatePolicy=SKIP` (mặc định): không phải lỗi, đánh dấu "Trùng — bỏ qua", không ghi; `ALLOW`: ghi tất cả.
- Hồ sơ: `CREATE` | `UPDATE` | `UPSERT` theo US-20; ô trống/cột vắng khi cập nhật = giữ nguyên; trùng Mã CBVC (sau chuẩn hóa)/CCCD giữa các dòng → lỗi. USER chỉ `CREATE`.

#### 5.9.4 Xác nhận nhập: khóa ghi, sao lưu trước, khôi phục khi lỗi

**Phương án chọn: "khóa ghi toàn hệ thống + bản sao lưu đầy đủ (B19) trước khi ghi + 1 transaction; khi lỗi: ROLLBACK rồi đối chiếu với trạng thái đã sao lưu, khôi phục vật lý từ bản sao lưu nếu ROLLBACK không bảo đảm".**
Lý do:
- Trong suốt khoảng từ lúc chụp bản sao lưu đến lúc nhập xong, cổng ghi chặn mọi ghi khác, nên trạng thái DB sau ROLLBACK **trùng khớp** với nội dung bản sao lưu vừa tạo — tức là kết quả đúng như "khôi phục về bản sao lưu", đã được kiểm chứng bằng dấu vân tay dữ liệu.
- ROLLBACK của SQLite là nguyên tử, xong trong mili giây, không phải đóng kết nối; còn chép đè tệp DB (hàng trăm MB) mất vài giây, buộc đóng kết nối (mọi request, kể cả đọc, nhận 503 trong lúc đó) và chính thao tác chép cũng có rủi ro I/O. Vì vậy dùng ROLLBACK làm đường chính, khôi phục vật lý làm đường dự phòng.
- Bản sao lưu vẫn **luôn** được tạo trước dòng đầu tiên như yêu cầu: là lưới an toàn khi ROLLBACK thất bại, lệch dấu vân tay, tiến trình chết giữa chừng, hỏng tệp, và để IT khôi phục thủ công bằng `restore.cmd`.
- Không chọn "chỉ snapshot + luôn chép đè": chậm hơn, gián đoạn cả người chỉ xem, rủi ro cao hơn, mà kết quả không tốt hơn.
- Không chọn ghi theo lô nhiều transaction (để không chặn event loop): đọc trên cùng kết nối duy nhất sẽ thấy dữ liệu dở dang, và khôi phục lúc nào cũng phải chép đè tệp.

**Cổng ghi (`lib/write-gate.ts`, trạng thái trong bộ nhớ tiến trình):** `OPEN` → `IMPORTING` (giữ `jobId`, `userId`, `since`) → `OPEN`; khi khôi phục vật lý: `RESTORING`; khi khôi phục thất bại: `RESTORE_FAILED` (bền vững qua khởi động lại nhờ tệp `DATA_DIR\RESTORE_REQUIRED.json`). `tryAcquire()` kiểm tra và đặt trạng thái trong cùng một lượt đồng bộ (Node đơn luồng) nên chỉ 1 lượt nhập giành được khóa. Middleware `write-gate` gắn **trước** session middleware: chặn theo 5.3. Đi kèm:
- Session store không ghi (`touch`/`set`) khi cổng ≠ `OPEN`; `POST /api/auth/logout` được phép (chỉ xóa cookie và dòng phiên — nếu sau đó khôi phục vật lý làm dòng phiên "sống lại" thì cũng vô hại vì cookie đã mất).
- Cron sao lưu hằng ngày (B19) và job dọn tệp (B08) hoãn khi cổng ≠ `OPEN`, chạy lại khi cổng `OPEN`.
- Khóa luôn được nhả trong `finally` (trừ `RESTORE_FAILED`). Pha sao lưu có giới hạn 60 s (`IMPORT_BACKUP_TIMEOUT_S`).
- Pha ghi chạy đồng bộ (better-sqlite3) nên chặn event loop ≤ 10 s với 10.000 dòng: request đến trong lúc đó xếp hàng và được xử lý ngay sau khi ghi xong/hoàn tác xong (request ghi lúc đó vẫn gặp cổng nếu đang khôi phục). Giao diện khuyến nghị nhập tệp > 2.000 dòng ngoài giờ cao điểm.

**Trình tự `runImportWithSafety(job, writeRows)` (`lib/import-safety.ts`, B22; B16/B17 truyền vào hàm ghi của mình):**
1. Kiểm tra không cần khóa: phiên tồn tại và của người gọi (404), `VALIDATED` (409), chưa hết hạn (410), `errorRows = 0` (409), quyền theo `mode` (403).
2. `tryAcquire` cổng ghi; thất bại → 503 `IMPORT_IN_PROGRESS` (hoặc `MAINTENANCE…`), phiên giữ `VALIDATED`.
3. Kiểm tra lại toàn bộ `rows.json` với DB hiện tại (không ghi; định nghĩa đổi so với `definition_hash` → 409 "Định nghĩa chức năng đã thay đổi, vui lòng kiểm tra lại"); có lỗi mới → nhả khóa, 409 kèm lỗi, phiên giữ `VALIDATED`, không sao lưu.
4. Ghi `import_jobs`: `status=COMMITTING`, `commit_started_at`, `backup_id`/`backup_path` dự kiến. Kiểm tra dung lượng trống của ổ chứa `BACKUP_DIR` ≥ 2 × kích thước `hr.db` (`fs.statfs`), nếu không → bước 5 thất bại.
5. **Sao lưu:** gọi `backup({ kind: 'PRE_IMPORT', includeUploads: false, importJobId })` của B19 → mở bản sao chỉ đọc chạy `PRAGMA quick_check` = `ok`. Lỗi/quá 60 s → xóa tệp dở (nếu có), phiên `FAILED` + `message`, log `error`, audit `IMPORT_ROLLBACK` (`after.reason = BACKUP_FAILED`), nhả khóa, 500 `IMPORT_BACKUP_FAILED`. Thành công → audit `BACKUP` (`kind=PRE_IMPORT`) + log `info` ghi đường dẫn.
6. Tính `pre_fingerprint` (với mỗi bảng `employees`, `function_records`, `record_filter_values`, `staff_code_history`, `audit_logs`: `count(*)`, `max(id)`, `total(version)` nếu có cột) và lưu vào phiên. `BEGIN` → ghi lần lượt từng dòng theo thứ tự hàng Excel qua đúng hàm service của B07/B10 (nhận `tx`): `version`, `search_text`, `record_filter_values`, audit `CREATE`/`UPDATE` kèm `employee_id` + `import_job_id`; cuối cùng audit `IMPORT` (`after` = tên tệp, đối tượng, số liệu, `backupId`) → `COMMIT`. Thành công → phiên `COMMITTED`, số liệu, `committed_at`, nhả khóa, 200.
7. **Lỗi ở dòng N** (bất kỳ ngoại lệ nào: validator, vi phạm ràng buộc DB, `SQLITE_FULL`/I/O, lỗi giả lập) → dừng ngay (không xử lý dòng N+1) → `ROLLBACK` → tính lại dấu vân tay:
   - khớp `pre_fingerprint` → `rollback_method = TRANSACTION`;
   - ROLLBACK ném lỗi hoặc dấu vân tay lệch → **khôi phục vật lý** (`lib/snapshot-restore.ts`): cổng `RESTORING` → đóng kết nối → đổi tên `hr.db` thành `hr.db.failed-import-<uuid>`, xóa `-wal`/`-shm` → chép bản sao lưu thành `hr.db` → `reopen()` + PRAGMA → `PRAGMA integrity_check` = ok và dấu vân tay khớp → `rollback_method = SNAPSHOT`.
   Sau đó: phiên `ROLLED_BACK`, `failed_row = N`, `message`; `result.json` thêm lỗi của dòng N (để tệp lỗi hiển thị); audit `IMPORT_ROLLBACK` (ghi **sau** khôi phục); log `warn`; nhả khóa; trả 409 (lỗi gắn với dữ liệu dòng N, vd vi phạm ràng buộc) hoặc 500 (lỗi hệ thống) với `code = IMPORT_ROLLED_BACK`, message "Nhập thất bại tại dòng N; dữ liệu đã được khôi phục về trước khi nhập, không dòng nào được ghi", `details = { row, column, key, message, backupId, errorFile }`.
8. **Khôi phục vật lý thất bại** → cổng `RESTORE_FAILED` (không nhả), ghi `RESTORE_REQUIRED.json` `{ jobId, backupPath, failedDbPath, at }`, log `fatal` kèm hướng dẫn `restore.cmd "<backupPath>"`, cố gắng đặt phiên `RESTORE_FAILED` (bỏ qua nếu DB không ghi được), trả 500 `IMPORT_RESTORE_FAILED` với `backupPath` (chỉ ADMIN thấy đường dẫn) và hướng dẫn. Bản sao lưu được đánh dấu giữ, không bị xoay vòng xóa.

**Khởi động dịch vụ (trước khi lắng nghe HTTP):** có `RESTORE_REQUIRED.json` → cổng `RESTORE_FAILED`, chỉ phục vụ `/api/health`, `/api/system/status` và trang tĩnh. Có phiên `COMMITTING` (tiến trình chết giữa lúc ghi; SQLite tự hoàn tác giao dịch dở khi mở lại) → so dấu vân tay hiện tại với `pre_fingerprint`: khớp → phiên `ROLLED_BACK` (`message` "Dịch vụ dừng đột ngột khi nhập"); lệch hoặc chưa có `pre_fingerprint` nhưng đã có bản sao lưu → khôi phục vật lý từ `backup_path` (bước 7–8); phiên chưa sao lưu xong → `FAILED`.

**Xoay vòng bản sao lưu trước nhập:** giữ `IMPORT_BACKUP_KEEP` (mặc định 10) bản mới nhất trong `backups\pre-import\`, tách khỏi `BACKUP_KEEP`; không xóa bản đang được tham chiếu bởi phiên `RESTORE_FAILED` hoặc bởi `RESTORE_REQUIRED.json`.

**Cấu hình mới (`.env`):** `IMPORT_MAX_ROWS=10000`, `IMPORT_MAX_MB=10`, `IMPORT_BACKUP_KEEP=10`, `IMPORT_BACKUP_TIMEOUT_S=60`. Không có `IMPORT_ALLOW_XLS`.

#### 5.9.5 Bảo mật & tệp lỗi
**Bảo mật:** tên tệp lưu UUID trong `DATA_DIR\imports`; không thực thi macro/công thức, từ chối workbook có `vbaProject.bin`; khi ghi biểu mẫu và tệp lỗi, chuỗi bắt đầu bằng `=`, `+`, `-`, `@`, tab, CR được thêm tiền tố `'` (chống chèn công thức); `original_name` chỉ dùng để hiển thị; kiểm tra quyền sở hữu phiên ở mọi endpoint `/api/imports/:id*`; đường dẫn bản sao lưu chỉ trả cho ADMIN.

**Tệp lỗi:** `.xlsx` giữ cột và 2 hàng tiêu đề như biểu mẫu, đủ mọi dòng theo đúng số hàng gốc, cột cuối "Lỗi" (`_errors`; nhiều lỗi nối bằng "; ", dạng "Cột C (Loại bằng): …"; phiên `ROLLED_BACK`: dòng gây lỗi ghi lỗi lúc ghi, các dòng khác "Chưa nhập — đã khôi phục"), dòng lỗi nền đỏ nhạt, ô lỗi viền đỏ; kèm lại sheet "Hướng dẫn"/"Danh mục"/`_meta` của biểu mẫu hiện hành để sửa xong tải lên lại được ngay.

---

## 6. Danh sách task

Quy ước: mỗi task 1 phiên; task [BACKEND] kèm test, `npm test -w backend` xanh mới đánh `[x]`. [UI-DESIGN] do `ui-ux-designer` làm, chỉ ghi `docs/UI-SPEC.md`, song song với BACKEND. [FRONTEND] chỉ bắt đầu khi task UI ghi ở "Phụ thuộc" xong. Thứ tự làm backend theo mục 6.5 (B19 và B22 phải xong trước B16).

### 6.1 [BACKEND]
- [x] B01 — Khởi tạo monorepo & khung Express
  Phụ thuộc: — | Agent: coder | File: `package.json`, `.gitignore`, `backend/{package.json,tsconfig.json,vitest.config.ts,.env.example}`, `backend/src/{server,app,config}.ts`, `backend/src/lib/errors.ts`, `backend/src/middleware/errorHandler.ts`
  Ghi chú B01: thêm `backend/src/logger.ts` (pino ra tệp), `backend/tests/app.test.ts`; `SESSION_SECRET` yêu cầu ≥ 32 ký tự; `tsconfig` dùng `module/moduleResolution=node16` (TS mới bỏ `node10`); chạy được trên Node 22 (môi trường dev), vẫn tương thích Node 20.
  Xong khi: `GET /api/health` 200; `/api/xyz` 404 đúng định dạng lỗi; route không phải `/api` trả `frontend/dist/index.html` nếu tồn tại; thiếu `SESSION_SECRET` → thoát kèm thông báo; log pino ra `DATA_DIR/logs`; `.gitignore` loại `node_modules`, `.env`, `*.db*`, `release/`, dữ liệu.
- [x] B02 — Lớp CSDL, migration lõi, tiện ích
  Ghi chú B02: `getDb()` trả Kysely, `getSqlite()` trả better-sqlite3 (transaction đồng bộ/online backup), thêm `openDb/closeDb/reopenDb`; thêm `db/migrations/index.ts` (Migrator, chạy khi khởi động trong `server.ts`) và `config.dbPath`; Kysely ghim 0.27 (0.29 chỉ ESM, không hợp CommonJS); CCCD: unique index có điều kiện `id_number IS NOT NULL AND deleted_at IS NULL`; `tests/helpers.ts` hiện có DB tạm + `insertUser(role)`, phần đăng nhập theo vai trò (`loginAs`) bổ sung ở B03 vì cần API đăng nhập.
  Phụ thuộc: B01 | Agent: coder | File: `backend/src/db/{connection,dialect,schema}.ts`, `backend/src/db/migrations/001_core.ts`, `backend/src/lib/{normalize,staff-code,age,pagination}.ts`, `backend/src/modules/lookups/types.ts`, `backend/tests/helpers.ts`
  Xong khi: PRAGMA mục 5.1 được áp (test đọc lại `journal_mode=wal`); `connection.ts` xuất `getDb()` (mọi nơi dùng hàm này, không giữ tham chiếu kết nối riêng — để B22 đóng/mở lại được); migration tạo bảng 5.4.1–5.4.2 (kể cả `staff_code_history`) với unique/index — `ux_employees_staff_code` không điều kiện `deleted_at` (test: chèn trực tiếp 2 dòng cùng `staff_code`, 1 dòng đã xóa mềm → lỗi UNIQUE); migration chạy tự động khi khởi động, chạy 2 lần không lỗi; `normalize("Nguyễn Văn Ấn Đức")` = `"nguyen van an duc"`; `normalizeStaffCode(" cb001 ")` = `"CB001"`; `age()` đúng ranh giới sinh nhật (giờ VN); helpers tạo DB tạm + đăng nhập theo vai trò.
- [x] B03 — Phiên đăng nhập, RBAC, CSRF, tài khoản
  Ghi chú B03: header CSRF là `X-Requested-With: hr-manager` (áp cho mọi POST/PUT/PATCH/DELETE `/api/*`, gồm login/logout); chống đoán mật khẩu: 5 lần sai/15 phút → lần thứ 6 trở đi 429 (lần sai thứ 5 vẫn 401), lưu trong bộ nhớ tiến trình (mất khi khởi động lại; cột `failed_count/locked_until` chưa dùng); tài khoản tạo mới/reset mật khẩu có `must_change_password=1` và bị 403 `PASSWORD_CHANGE_REQUIRED` ở mọi API trừ `/auth/me`, `/auth/change-password`, `/auth/logout`; thêm `lib/async-handler.ts` (Express 4), `modules/auth/{password,throttle}.ts`; `tests/helpers.ts` bổ sung `loginAs/anonymous`; audit `LOGIN_FAILED`/tài khoản nối ở B04.
  Phụ thuộc: B02 | Agent: coder | File: `backend/src/middleware/{session,auth,rbac,csrf,validate}.ts`, `backend/src/modules/{auth,users}/*`
  Xong khi: test US-01 (200 + cookie, 401 cùng thông báo, 429 sau 5 lần, 403 bị khóa, 401 hết phiên, USER gọi `/api/users` 403, thiếu header CSRF 403) và US-02 (mật khẩu yếu 400, trùng 409, tự khóa/ADMIN cuối 400, reset hủy phiên, `must_change_password`); không response nào chứa `password_hash`; session store lấy kết nối qua `getDb()`.
- [x] B04 — Audit
  Ghi chú B04: `audit(db|tx, entry)` trả false (không ghi) khi UPDATE không đổi gì; `import_job_id` chưa có (thêm ở migration 003/B14); ghi audit cho tạo/sửa/reset/đổi mật khẩu tài khoản (entity `user`, không chứa mật khẩu/hash) và `LOGIN_FAILED` (không ghi lần bị khóa 429); bộ lọc `from/to` tính theo ngày giờ VN, thêm lọc `action` và `employeeId`; `GET /api/audit` trả thêm `staffCode`, `employeeName`, `username`.
  Phụ thuộc: B03 | Agent: coder | File: `backend/src/lib/audit.ts`, `backend/src/modules/audit/*`
  Xong khi: `audit(tx, …)` gọi trong transaction, UPDATE chỉ lưu trường đổi; tài khoản và đăng nhập thất bại đã ghi; `GET /api/audit` lọc + phân trang; USER 403; không có route sửa/xóa audit (US-15 phần API).
- [x] B05 — Xóa an toàn 2 bước, xóa mềm, thùng rác (khung chung)
  Ghi chú B05: registry ở `lib/soft-delete.ts` (`registerSoftDeleteEntity`, `routePath` cho `DELETE /api/<routePath>/:id` dùng chung; đối tượng có route lồng như `lookups/:type/:id` tự khai báo route riêng và gọi `softDeleteRow`); mẫu `unit` đăng ký ở `modules/delete-requests/entities.ts` (B06 bổ sung ràng buộc khoa/phòng, 409); token chỉ bị đốt khi xóa thành công (sai `confirmText` không đốt token); mọi lỗi token đều 400 cùng thông điệp; `entity` lạ/chưa đăng ký → 400; `GET /api/trash` không có `entity` thì gộp mọi loại đã đăng ký.
  Phụ thuộc: B04 | Agent: coder | File: `backend/src/lib/{confirm-token,soft-delete}.ts`, `backend/src/modules/{delete-requests,trash}/*`
  Xong khi: registry nội bộ `entity → {table, confirmText(row), impact(row), onDelete, canRestore}`; test US-10 với entity `unit` mẫu: token đúng → xóa mềm + audit; sai `confirmText`, token hết hạn (giả lập đồng hồ), dùng lại, khác entity/id/người → 400 và không xóa; USER 403; khôi phục 200 + audit.
- [x] B06 — API đơn vị, khoa/phòng, danh mục dùng chung
  Ghi chú B06: khuôn chung `lib/code-list.ts` (đơn vị/khoa/mục danh mục), `lib/db-errors.ts` (nhận lỗi UNIQUE → 409); mỗi module có `entity.ts` đăng ký xóa an toàn, `delete-requests/entities.ts` chỉ gọi lại; danh sách trả `{ data, total }` (không phân trang), `?active=true`, `?includeDeleted=true` (kèm cờ `deleted`), `GET /api/lookups/types`; mã so trùng không phân biệt hoa/thường (kể cả mục đã xóa mềm → gợi ý Thùng rác) và **không đổi được sau khi tạo** (PATCH chỉ nhận name/sortOrder/isActive; khoa/phòng không đổi `unitId`); `DELETE /api/lookups/:type/:id` dùng chung `executeConfirmedDelete`; `modules/lookups/columns.ts` ánh xạ `type` → cột `employees` (B07 dùng lại); khôi phục khoa/phòng cần đơn vị chưa xóa (409); tạo khoa/phòng với đơn vị không tồn tại/đã xóa → 400 `unitId`.
  Phụ thuộc: B05 | Agent: coder | File: `backend/src/modules/{units,departments,lookups}/*`
  Xong khi: test US-03 (201, 409 mã trùng, 400 thiếu trường, `active=true` loại mục ẩn, `type` lạ 404, xóa đơn vị còn khoa 409, impact đếm số hồ sơ dùng, xóa mềm vẫn trả tên với cờ `deleted`); USER ghi 403; có audit.
- [x] B07 — API hồ sơ: CRUD, Mã CBVC, danh sách, tìm kiếm, lọc cố định
  Ghi chú B07: bảng trường ở `employees/schemas.ts` (EMPLOYEE_FIELDS) sinh cả schema Zod, ánh xạ cột và kiểm tra danh mục; API camelCase (`gender` = `MALE|FEMALE`), hồ sơ trả id + đối tượng `{id, code, name, deleted}` cho đơn vị/khoa/danh mục (`unit`, `department`, `position`…); quy tắc nghiệp vụ chỉ chạy cho trường vừa đổi (sửa trường khác không bị chặn bởi dữ liệu cũ/mục danh mục đã ẩn); PATCH không đổi gì → 200, không tăng version, không audit; `createEmployeeInTx`/`updateEmployeeInTx`/`validateEmployeeRules` nhận `tx` để B17 dùng lại; thứ tự lỗi PATCH: 404 → 403 (USER đổi mã) → 409 version → 400/409; `status=LEFT` không bắt buộc `leftDate` (chỉ kiểm tra ≥ ngày vào làm khi có đủ); danh sách `status=WORKING|LEFT|ALL` (mặc định WORKING), `sort=name|code|dob` (tiền tố `-` = giảm), tìm theo từng từ (AND) trên `search_text` + khớp chính xác Mã CBVC đứng đầu, `inRecords`/`ff.` để B11; khôi phục hồ sơ trùng CCCD với hồ sơ đang hoạt động → 409 `idNumber` (hồ sơ còn trong Thùng rác); impact xóa hồ sơ chưa đếm bản ghi chức năng (bổ sung ở B09/B10 khi có bảng); đã đổi `tests/delete.test.ts` dòng "chưa đăng ký → 400" từ entity `employee` sang `record` vì `employee` nay đã đăng ký — **B10 khi đăng ký `record` phải đổi sang entity chưa đăng ký khác**.
  Phụ thuộc: B06 | Agent: coder | File: `backend/src/modules/employees/{routes,service,schemas,list-query,staff-code-change}.ts`
  Xong khi: test US-04 (bắt buộc, 409 CCCD, từng quy tắc 400, khoa không thuộc đơn vị, lookup sai `type`/đã ẩn khi đổi giá trị, `version` cũ 409, nghỉ việc); **Mã CBVC** (US-04, US-22): thiếu/rỗng/khoảng trắng → 400 `staffCode`, > 20 ký tự → 400, `" cb001 "` lưu `CB001`, trùng khác hoa/thường → 409, trùng hồ sơ đã xóa mềm → 409 kèm gợi ý Thùng rác, trùng mã cũ trong `staff_code_history` → 409, 2 request tạo đồng thời cùng mã → 1 × 201 + 1 × 409 (lỗi UNIQUE ánh xạ 409), USER đổi mã → 403 không lưu gì, ADMIN đổi mã → 200 + `version`+1 + audit before/after + dòng lịch sử + bản ghi chức năng/ảnh vẫn gắn đúng `employee_id` + `search_text` cập nhật, `GET /api/employees/by-code/:staffCode` 200 (không phân biệt hoa/thường)/404 (không có hoặc đã xóa); US-11 phần cố định (không dấu, khớp chính xác Mã CBVC đứng đầu, mọi bộ lọc, tuổi, mặc định WORKING, pageSize>100 → 100, sắp xếp), US-12 (GET kèm tên danh mục, 404 khi đã xóa); xóa hồ sơ qua B05 (confirmText = mã CBVC); audit kèm `employee_id`; `GET /api/audit?staffCode=` lọc đúng người.
- [x] B08 — Ảnh & tệp đính kèm
  Ghi chú B08: thêm phụ thuộc `multer` (+ `@types/multer`); `config` có `uploadsDir`/`importsDir`; tệp tải lên đọc vào bộ nhớ (≤ 10 MB) → kiểm tra đuôi + kích thước + chữ ký (PDF `%PDF-`, DOC/XLS OLE2, DOCX/XLSX ZIP, JPG, PNG; DOCX/XLSX chỉ kiểm tra chữ ký ZIP, chưa kiểm tra cấu trúc bên trong) rồi ghi `uploads/{photos,files}/<uuid>` (không đuôi); `mime` lưu theo đuôi tệp, không tin trình duyệt; tải xuống `Content-Disposition: attachment` có `filename*=UTF-8''`; `POST /api/files` trả `{ fileId, originalName, mime, size }`; `PUT /api/employees/:id/photo` trả `{ photoFileId, photoUrl }`, ghi audit `UPDATE` (before/after `photoFileId`) nhưng **không** tăng `version` hồ sơ; hồ sơ/danh sách trả `photoUrl` (danh sách không còn `photoFileId`); `cleanupTemporaryFiles` (`lib/files.ts`, chạy lúc khởi động + mỗi giờ trong `server.ts`) xóa tệp đính kèm `record_id IS NULL` quá 24 giờ và thư mục `imports/<uuid>` quá 24 giờ (B14 dùng lại cho phiên nhập).
  Phụ thuộc: B07 | Agent: coder | File: `backend/src/lib/files.ts`, `backend/src/modules/files/*`, `backend/src/modules/employees/photo.ts`
  Xong khi: test US-05 và US-09 (loại/kích thước, kiểm tra chữ ký tệp, tên gốc UTF-8 trong `Content-Disposition`, 401 khi chưa đăng nhập, ảnh cũ bị xóa, job dọn tệp mồ côi > 24 h).
- [x] B09 — API định nghĩa chức năng động (chức năng, trường, danh mục, mục)
  Ghi chú B09: migration `002_functions` tạo luôn `function_records` + `record_filter_values` (B10 chỉ thêm logic); `schema.ts` có kiểu cho 6 bảng mới; API trải trên `modules/functions/{routes,service,fields-service,catalogs-service,entity,shared,schemas,slug}.ts`, router mount ở gốc `/api`; `GET /api/functions` trả `{ data: [...] }` (chức năng `is_active` + trường/danh mục chưa xóa + **mọi** mục danh mục kèm cờ `deleted`/`isActive`; ADMIN thêm `?includeInactive=true`, USER → 403) — ETag/304 do Express tự gắn theo nội dung; mã chức năng và khóa trường sinh bằng `slugify` (dùng `_`), mã chức năng chấp nhận `[a-z0-9_-]`, khóa chặn `constructor`/`prototype`/`staffcode`; mã chức năng, khóa trường, mã mục không đổi sau khi tạo (PATCH strict → 400); tên chức năng/danh mục so trùng không dấu, kể cả mục đã xóa (UNIQUE ở DB) → 409; PATCH trường trả thêm `warnings[]` ("N bản ghi đang thiếu giá trị"); đổi kiểu hoặc `catalogId` khi trường đã có giá trị → 409 `FIELD_TYPE_LOCKED`; trường `file` không được `filterable`; `PUT /functions/:id/fields/order` nhận `{ fieldIds }` phải đủ tập trường, đặt `sort_order` = vị trí; confirmText: chức năng = mã, trường = key, danh mục = tên, mục = mã; khôi phục trường kiểm tra trùng key/giới hạn 40 & 8/chức năng cha và danh mục cha chưa xóa; mục danh mục dùng lại `lib/code-list.ts`; impact xóa hồ sơ nay đếm bản ghi chức năng. **Chưa làm (thuộc B10):** dựng lại `record_filter_values` khi bật `filterable` cho trường đã có dữ liệu (PATCH trường chỉ đổi cờ) và đăng ký entity `record`.
  Phụ thuộc: B05 | Agent: coder | File: `backend/src/db/migrations/002_functions.ts`, `backend/src/modules/functions/{routes,service,schemas,slug}.ts`
  Xong khi: test US-06/US-07: tạo/sửa chức năng (409 trùng), sinh `key` không dấu duy nhất, `key` không sửa được, `catalog` thiếu/trỏ danh mục chức năng khác 400, giới hạn 40 trường/8 trường lọc 400, đổi kiểu khi có dữ liệu 409, bật bắt buộc trả số bản ghi thiếu, sắp xếp thứ tự; xóa chức năng/trường/danh mục/mục qua B05 (danh mục đang gắn trường 409; khôi phục trường trùng `key` 409); `GET /api/functions` trả đầy đủ + ETag (304 khi không đổi); USER ghi 403; audit.
- [x] B10 — Bản ghi chức năng: validator động, search_text, chỉ mục lọc
  Phụ thuộc: B07, B08, B09 | Agent: coder | File: `backend/src/modules/records/{routes,service,dynamic-validator,indexer}.ts`
  Xong khi: unit test validator cho từng kiểu và từng lỗi ở US-08 (kể cả khóa lạ, mục danh mục của danh mục khác, giá trị cũ đã ẩn được giữ khi không đổi, trường đã xóa bị bỏ qua và giữ nguyên trong JSON, `file` phải là tệp tồn tại chưa gắn bản ghi khác); API test 201/200/400/404/409; `search_text` và `record_filter_values` cập nhật trong cùng transaction; bật `filterable` dựng lại chỉ mục ≤ 5 s cho 30.000 bản ghi; xóa bản ghi (confirmText `XOA`) và xóa chức năng ẩn bản ghi; audit kèm `employee_id`.
  Ghi chú B10: validator thuần (`dynamic-validator.ts`, nhận `ValidatorContext` đã nạp sẵn) + `indexer.ts` (search_text, `record_filter_values`, `rebuildFieldIndex` theo lô) + `service.ts` có `createRecordInTx`/`updateRecordInTx` nhận `tx` để B16 dùng lại; router mount `/api/employees/:id/records` (GET bắt buộc `functionId`, PATCH nhận `functionId` tùy chọn nhưng phải khớp); `data` PATCH là bộ giá trị đầy đủ của các trường chưa xóa (thiếu = xóa giá trị), giá trị trường đã xóa giữ nguyên trong JSON và không trả ra API; checkbox bắt buộc = phải gửi boolean (false hợp lệ); chuỗi rỗng/null coi như không có; chức năng `is_active=false` đọc được nhưng POST/PATCH → 409; thứ tự lỗi PATCH 404 → 409 version → 400; PATCH không đổi → 200 không tăng version/audit; thay/gỡ tệp nhả `files.record_id` (job dọn mồ côi xử lý); entity `record` (DELETE `/api/records/:id`, confirmText `XOA`) không xóa `record_filter_values` — truy vấn (B11/B13) phải join `function_records.deleted_at IS NULL` và `functions.deleted_at IS NULL`; bật/tắt `filterable` và khôi phục trường filterable dựng lại chỉ mục trong cùng transaction (30.000 bản ghi < 5 s). **Giới hạn:** đổi tên mục danh mục không cập nhật lại `search_text` của bản ghi cũ; xóa trường không dựng lại `search_text`. Đã đổi `tests/delete.test.ts` dùng entity `user` làm ví dụ chưa đăng ký.
- [x] B11 — Lọc & tìm theo dữ liệu chức năng trong danh sách
  Phụ thuộc: B10 | Agent: coder | File: `backend/src/modules/employees/list-query.ts`
  Xong khi: test US-11 phần động: `inRecords=1` khớp văn bản/tên danh mục trong bản ghi (không dấu); `ff.<fieldId>` cho catalog/checkbox/số khoảng/ngày khoảng/văn bản chứa; nhiều điều kiện = AND; trường không `filterable` hoặc đã xóa → 400; bản ghi/chức năng đã xóa không được tính.
  Ghi chú B11: `listEmployeesQuerySchema` dùng `looseObject` để giữ khóa `ff.*`; `buildEmployeeFilterQuery(query)` (async, trả `{ qb }`) là bộ lọc dùng chung cho danh sách và xuất Excel (B12). `inRecords` (1/0/true/false) chỉ có tác dụng khi có `q`: khớp thêm nếu có ≥1 bản ghi chưa xóa (chức năng chưa xóa, kể cả chức năng đang tắt) chứa MỌI từ khóa trong cùng `search_text` bản ghi. Giả định: mỗi trường `ff.` là một điều kiện "có ≥1 bản ghi thỏa" độc lập, nhiều trường = AND (không bắt buộc cùng một bản ghi); `ff.<id>` trơn: catalog = id mục, checkbox = true/false/1/0, văn bản = chứa không dấu, số/ngày = bằng; `.from/.to` chỉ cho số/ngày (biên gồm cả hai đầu; from > to → 400); khóa/giá trị sai, trường không `filterable`/đã xóa/chức năng đã xóa → 400 `details['ff.<id>']`.
- [x] B12 — Xuất Excel
  Phụ thuộc: B11 | Agent: coder | File: `backend/src/lib/excel.ts`, `backend/src/modules/employees/export.ts`
  Xong khi: test US-13 đọc lại tệp bằng exceljs (cột đầu Mã CBVC ở sheet "Nhân sự" và mọi sheet chức năng, tiêu đề, tên danh mục, `dd/MM/yyyy`, đúng bộ lọc, sheet chức năng chỉ có trường chưa xóa, tối đa 5 chức năng, rỗng chỉ tiêu đề, > 5.000 → 400); 3.000 dòng ≤ 5 s.
  Ghi chú B12: `GET /api/employees/export` (đăng ký trước `/:id`) dùng chung `buildEmployeeFilterQuery` với danh sách, bỏ qua phân trang, thứ tự theo `sort`; `functions=1,3` (≤ 5, không lặp, phải còn tồn tại — sai → 400 `details.functions`); đếm trước, > 5.000 → 400 "…Vui lòng thu hẹp bộ lọc"; cột "Nhân sự" = Mã CBVC + mọi trường trong `EMPLOYEE_FIELDS` (giới tính Nam/Nữ, trạng thái Đang làm việc/Đã nghỉ việc, danh mục hiện tên, ngày `dd/MM/yyyy`); sheet chức năng = Mã CBVC, Họ tên + trường chưa xóa (catalog hiện tên mục kể cả mục đã ẩn, checkbox Có/Không, file hiện tên tệp), tên sheet cắt ≤ 31 ký tự và không trùng; chống chèn công thức (ô văn bản bắt đầu `= + - @` thêm dấu `'`). Đã thêm phụ thuộc `exceljs` vào `backend/package.json`. `listEmployeesQuerySchema` tách thành `listEmployeesQueryObject` + `withAgeRangeCheck` để export `extend` thêm `functions`.
- [x] B13 — Thống kê
  Phụ thuộc: B10 | Agent: coder | File: `backend/src/modules/stats/*`
  Xong khi: test US-14 với dữ liệu cố định (ranh giới tuổi 29/30, 59/60; chỉ WORKING, không tính hồ sơ đã xóa; lọc `unitId`; tổng = total; DB rỗng → 0; `function-field` trên trường không phải catalog lọc → 400).
  Ghi chú B13: `GET /api/stats/summary?unitId=` → `{ total, byDepartment, byEmployeeType (chỉ nhóm có người, {id, code, name, count}), byGender (luôn đủ MALE/FEMALE), byAgeGroup (luôn đủ 5 nhóm {key, label, count}) }`, chỉ WORKING chưa xóa, nhóm tuổi tính cùng quy tắc ngày sinh với bộ lọc tuổi của danh sách (giờ VN); `GET /api/stats/function-field/:fieldId?unitId=` → `{ field, totalEmployees, items:[{id, code, name, count}] }` đếm số nhân sự (distinct) có ≥1 bản ghi chưa xóa của chức năng chưa xóa, theo `record_filter_values`; liệt kê mọi mục chưa xóa (kể cả 0) theo `sort_order, id`, mục đã xóa chỉ hiện khi còn người dùng; trường không tồn tại/đã xóa/chức năng đã xóa → 404, không phải catalog `filterable` → 400; `unitId` không tồn tại → số liệu 0 (không lỗi). Test ở `tests/stats.test.ts`.
- [x] B14 — Nền tảng nhập: migration, đọc tệp `.xlsx`, chuyển đổi ô, phiên nhập
  Phụ thuộc: B04, B08 | Agent: coder | File: `backend/src/db/migrations/003_import.ts`, `backend/src/db/schema.ts`, `backend/src/modules/import/{xlsx-reader,cells,jobs}.ts`, `backend/package.json` (`exceljs`, `yauzl`), `backend/src/config.ts` + `.env.example` (`IMPORT_MAX_ROWS=10000`, `IMPORT_MAX_MB=10`), `backend/tests/fixtures/import/*` (sinh trong test)
  Xong khi: migration tạo `import_jobs` đủ cột 5.4.4 (gồm `backup_id`, `backup_path`, `pre_fingerprint`, `failed_row`, `rollback_method`, các trạng thái `COMMITTING|ROLLED_BACK|RESTORE_FAILED`), thêm `audit_logs.import_job_id` + action `IMPORT`, `IMPORT_ROLLBACK`, chạy 2 lần không lỗi; unit test reader: bảng dữ liệu tiếng Việt `.xlsx` đọc đúng; tên tệp `.xls`, `.csv`, `.xlsm`, `.ods`, `.txt` → 415 `UNSUPPORTED_FILE_TYPE`; tệp CSV đổi tên thành `.xlsx` (chữ ký không phải ZIP) → 400 `INVALID_FILE`; ZIP không có `xl/workbook.xml` → 400; workbook có `vbaProject.bin` → 400; zip giải nén > 100 MB hoặc > 1.000 mục → 400 (không gọi exceljs); > 10 MB, > 10.000 dòng, > 60 cột, 0 dòng → lỗi cấu trúc đúng mã; dòng trống bị bỏ, số hàng báo đúng; nhận diện hàng mã kỹ thuật và dự phòng theo nhãn; cột `_errors` bị bỏ qua; unit test `cells.ts` theo bảng chuyển đổi 5.9.2 (ô ngày không lệch múi giờ, chuỗi ngày trong ô Text, 31/02 lỗi, serial, "1.000" cho số nguyên lỗi, checkbox, công thức có/không kết quả, rich text, "00123" giữ số 0, Mã CBVC trống lỗi bắt buộc, `" cb001"` → `CB001` qua `normalizeStaffCode`); `jobs.ts` tạo/đọc/hết hạn 30 phút, thư mục phiên được job dọn của B08 xóa sau 24 h; `package.json` không có `xlsx`/`csv-parse`.
  Ghi chú B14: `xlsx-reader.ts` (`readXlsxUpload` = đuôi → kích thước → chữ ký ZIP → yauzl → exceljs; trả `columns` + `rows` với `rowNumber` là số hàng Excel thật + `meta` của sheet `_meta`; lỗi tệp: 415 `UNSUPPORTED_FILE_TYPE`, 400 `INVALID_FILE`/`FILE_TOO_LARGE`; lỗi cấu trúc 400 mã riêng `MISSING_STAFF_CODE_COLUMN`, `DUPLICATE_COLUMN`, `INVALID_COLUMNS` (mã cấm/thiếu mã), `TOO_MANY_COLUMNS`, `TOO_MANY_ROWS`, `NO_DATA_ROWS`; kiểm tra cột lạ/thiếu cột bắt buộc/trường đã xóa cần định nghĩa nên để B16/B17). Ở chế độ dự phòng theo nhãn, `key` là nhãn đã chuẩn hóa (riêng "Mã CBVC" → `staffCode`). Ô trả về dạng `RawCell` JSON được (ngày = `{type:'date', iso}`, công thức = `{type:'formula', result}`). `cells.ts`: `convertText/Number/Date/Checkbox/StaffCode/Code`, `resolveCatalogCode`, `isEmptyCell` trả `{ok,value}|{ok:false,error}`; ô ngày trong ô Text chấp nhận `d/M/yyyy`, năm 1900–9999. `jobs.ts`: `createImportJob` (ghi `source.xlsx`/`rows.json`/`result.json` + dòng VALIDATED, dọn thư mục nếu chèn DB lỗi), `requireActiveJob` (404/410, phiên VALIDATED quá hạn → `EXPIRED`), `updateImportJob`, đọc/ghi tệp phiên (thiếu tệp → 410 `IMPORT_FILES_GONE`). Migration `003_import`: action `IMPORT`/`IMPORT_ROLLBACK` đã có sẵn trong CHECK của 001 nên chỉ thêm `import_job_id` (+ index); `audit()` nhận `importJobId`. Thêm `yauzl` (+ `@types/yauzl`) và devDependency `jszip` (dựng zip lỗi/zip bomb trong test). Zip bomb chỉ kiểm theo kích thước khai báo ở central directory (yauzl). Test: `tests/import-foundation.test.ts`, `tests/import-helpers.ts`.
- [x] B15 — Biểu mẫu nhập (hồ sơ & chức năng)
  Phụ thuộc: B06, B09, B14 | Agent: coder | File: `backend/src/modules/import/{template,columns-employee,columns-function,routes}.ts`, `backend/src/app.ts` (gắn route)
  Xong khi: test US-17 đọc lại bằng exceljs: chức năng 6 trường → 7 cột đúng thứ tự `sort_order`, hàng 1 nhãn có " *" cho bắt buộc, hàng 2 `key`; trường đã xóa và `file` không bắt buộc không có; ADMIN thêm trường → biểu mẫu mới có cột; sheet "Hướng dẫn" đủ mỗi cột và nêu "chỉ nhận .xlsx", "sao lưu + tạm khóa ghi khi nhập"; sheet "Danh mục" chỉ mục hoạt động; `_meta` có `definitionHash`; định dạng Text/ngày; data validation danh mục; biểu mẫu hồ sơ đúng danh sách cột 5.9.2; tên mục bắt đầu `=` được thoát; 404 chức năng không tồn tại/đã xóa, 409 có `file` bắt buộc (chức năng seed "Tập tin đính kèm"), 401 chưa đăng nhập.
  Ghi chú B15: thêm `modules/import/columns.ts` (kiểu `ImportColumn`, `definitionHash` = sha256 của nhãn/kiểu/bắt buộc/ràng buộc/`catalogId` các cột — không gồm mục danh mục) dùng chung cho biểu mẫu, hướng dẫn và (B16/B17) validate; `buildEmployeeColumns()` (38 cột theo 5.9.2, giới tính mã `NAM`/`NU`, khoa/phòng ghi tên kèm `(mãĐV)`) và `buildFunctionColumns(definition)` (văn bản không khai `maxLength` hiện giới hạn mặc định 500/4.000). Route `GET /api/imports/templates/employees|functions/:functionId` ở `modules/import/routes.ts` (`createImportsRouter(config)`, B16 bổ sung route tiếp); tải về tên `mau-nhap-nhan-su.xlsx` / `mau-nhap-<mã chức năng>.xlsx`. Sheet: Dữ liệu, Hướng dẫn, Danh mục (hàng 1 tên trường, hàng 2 "Mã"/"Tên", mục từ hàng 3), `_meta` (ẩn; `target`, `functionCode`, `definitionHash`, `createdAt`). Data validation phủ hàng 3 → `IMPORT_MAX_ROWS`+2, kiểu `warning` (chỉ gợi ý; backend vẫn kiểm tra); cột checkbox có danh sách `Có,Không`. Lệch/giả định: chức năng đang tắt (`is_active=false`) cũng trả 409 `IMPORT_NOT_SUPPORTED` (vì commit sẽ bị 409); mã lỗi 409 chung cho "không nhập được" là `IMPORT_NOT_SUPPORTED`; `listDefinitions` thêm tùy chọn `functionId`. Test: `tests/import-template.test.ts`.
- [x] B16 — Nhập bản ghi chức năng: kiểm tra, xác nhận an toàn, trùng, tệp lỗi, lịch sử
  Phụ thuộc: B10, B15, B19, B22 | Agent: coder | File: `backend/src/modules/import/{routes,service,function-importer,duplicates,error-file}.ts`, `backend/src/modules/records/service.ts` (tách hàm validate/ghi nhận `tx`, không đổi hành vi API cũ)
  Xong khi: test US-18 (phần chức năng: mọi lỗi dòng, mã danh mục "DH"/"Đại học" lỗi và "daihoc" nhận, Mã CBVC trống/không có/đã xóa lỗi, `"cb001"` khớp `CB001`, đếm bảng nghiệp vụ không đổi và không có tệp sao lưu mới sau validate, 401/403 CSRF/404/409/415/429/503); US-19 (commit đi qua `runImportWithSafety` của B22: 200 + số liệu + `backupId`, tệp `backups\pre-import\…` tồn tại trước khi ghi dòng đầu (hook test kiểm tra lúc ghi dòng 1), `version=1`, tìm `inRecords` và lọc `ff.` thấy ngay, audit từng bản ghi có `import_job_id` + 1 `IMPORT` + 1 `BACKUP`; phiên còn lỗi 409 không sao lưu; dữ liệu đổi giữa 2 bước — kể cả ADMIN đổi Mã CBVC của người trong tệp — 409 không sao lưu, không ghi gì; **giả lập lỗi ở dòng 500/1.000 → hash `function_records`, `record_filter_values`, `employees` bằng trước nhập, phiên `ROLLED_BACK`, `failed_row=500` (số hàng Excel tương ứng), response 500 `IMPORT_ROLLED_BACK` có `row`, tệp lỗi đánh dấu dòng đó**, chạy cả với cờ test ép khôi phục vật lý (`rollback_method=SNAPSHOT`); phiên người khác 404; commit lần 2 409; commit phiên `ROLLED_BACK` 409; hết hạn 410 (giả lập đồng hồ); đang có lượt nhập khác → 503 `IMPORT_IN_PROGRESS`; trùng với DB và trong tệp với `SKIP`/`ALLOW`), US-21 (tệp lỗi có cột "Lỗi", tải lên lại được, chống chèn công thức, 410 khi đã dọn; `GET /api/imports/:id` có `backupId`/`failedRow`/`rollbackMethod` và phân trang lỗi; lịch sử USER chỉ của mình, ADMIN tất cả, lọc `status`); test B10 cũ vẫn xanh.
  Ghi chú B16: `modules/import/{types,service,function-importer,duplicates,staff-lookup,error-file,row-utils}.ts`. Giao diện chung cho B17: `TargetHandler` (`columns`, `definitionHash`, `metaTarget`, `checkStructure(columns)`, `validate({columns, rows}) → Validation`) và `Validation` (`errors: RowIssue[]`, `counts`, `preview`, `duplicateRowNumbers`, `write(tx, context, actor, importJobId, beforeRow?)`); `service.loadHandler(params)` chọn handler theo `target` (nhánh `employees` hiện trả 501 `NOT_IMPLEMENTED` — B17 thay bằng handler hồ sơ); `service.validateUpload`/`commitImport`/`listImports`/`getImportDetail`/`buildJobErrorFile` đã dùng chung cho cả hai đối tượng. Lỗi dòng `{row, column (chữ cột), key, label, value, message}`; mã lỗi mới: 400 `UNKNOWN_COLUMN`, `MISSING_REQUIRED_COLUMN`, `TEMPLATE_MISMATCH`; 409 `IMPORT_DATA_CHANGED` (kèm `details.errors` ≤ 100), `IMPORT_DEFINITION_CHANGED`; 429 `IMPORT_BUSY`. Revalidate chạy lại đúng `validate` với DB hiện tại rồi `write` dùng chính kết quả đó. Tệp chỉ có hàng nhãn được ánh xạ về mã kỹ thuật trước khi lưu `rows.json`; `result.json` có `hasTechnicalRow`, `errors` (≤ 20.000), `duplicateRows`, `preview`, `warnings`, `commitError`. Tệp lỗi dựng từ biểu mẫu hiện hành (`buildTemplateWorkbook`), nếu định nghĩa không còn dùng được thì dùng cột của tệp gốc; tệp gốc không có hàng mã kỹ thuật bị lệch +1 hàng trong tệp lỗi. Trùng chỉ xét trên các cột có trong tệp (checkbox vắng = false). `records/service.ts` thêm `loadRecordContext` và tham số `{importJobId, context}` cho `createRecordInTx` (nạp ngữ cảnh 1 lần cho cả lượt ghi). `createApp` nhận `importTestHooks` (`safety`, `beforeRow`, `duringValidate`; chỉ có hiệu lực khi `NODE_ENV=test`), `createTestContext({importTestHooks})`. Lệch nhỏ: thông báo phiên còn lỗi dùng văn bản của B22 (không nêu số dòng); chức năng nhập chỉ nhận `mode=CREATE` (khác → 400, USER vẫn 403 trước). Test: `tests/import-function.test.ts` (21 test).
- [ ] B17 — Nhập hồ sơ thông tin chung & đo hiệu năng nhập
  Phụ thuộc: B07, B16 | Agent: coder | File: `backend/src/modules/import/employee-importer.ts`, `backend/src/modules/employees/service.ts` (tách hàm validate/ghi nhận `tx`, không đổi hành vi API cũ), `backend/tests/perf/import.ts`, `backend/package.json` (script `perf:import`), `README.md` (kết quả đo)
  Xong khi: test US-20: `CREATE` (tạo `WORKING` với mã đã chuẩn hóa, mã đã có — kể cả khác hoa/thường — lỗi, mã của hồ sơ đã xóa lỗi kèm gợi ý Thùng rác, mã cũ trong `staff_code_history` lỗi), `UPDATE` (mã chưa có lỗi, không đổi được mã, ô trống/cột vắng giữ nguyên, chỉ trường đổi được ghi, `version`+1, audit chỉ trường đổi, dòng không đổi → `unchanged`), `UPSERT` (`toCreate`/`toUpdate` đúng); mã đơn vị/khoa/danh mục chung/giới tính đúng và sai, khoa không thuộc đơn vị (cả trường hợp cập nhật chỉ đổi khoa), trùng Mã CBVC (`cb001` và `CB001 `)/CCCD trong tệp và CCCD với DB, mọi quy tắc US-04 qua cùng validator; USER `UPDATE`/`UPSERT` → 403 ở validate và commit; `search_text` hồ sơ cập nhật đúng; **giả lập lỗi giữa chừng ở chế độ `UPSERT` (dòng 300/600, sau khi đã cập nhật và tạo một số hồ sơ) → hash `employees`, `staff_code_history` bằng trước nhập (giá trị và `version` cũ, hồ sơ mới không còn), phiên `ROLLED_BACK`**; `npm run perf:import` trên DB `seed:large`: tệp 10.000 dòng (hồ sơ và chức năng) kiểm tra ≤ 15 s, sao lưu trước nhập ≤ 5 s, ghi ≤ 10 s, tổng khóa ghi ≤ 20 s, ROLLBACK ≤ 2 s, khôi phục vật lý ≤ 30 s; ghi kết quả vào README.
- [ ] B18 — Seed: danh mục chung, 9 chức năng mặc định, dữ liệu demo/lớn, đo tải
  Phụ thuộc: B10 | Agent: coder | File: `backend/src/db/seed/*`, `backend/tests/perf/load.ts`, `backend/package.json` (script `seed`, `seed:demo`, `seed:large`, `perf`)
  Xong khi: `seed` tạo admin (mật khẩu ngẫu nhiên, bắt đổi), danh mục chung, 9 chức năng theo 5.5 (mã mục danh mục in hoa không dấu) — chạy lại không trùng, không ghi đè chỉnh sửa của ADMIN; `seed:demo`/`seed:large` sinh Mã CBVC duy nhất đã chuẩn hóa; `seed:large` 3.000 nhân sự × ~10 bản ghi; `npm run perf` (autocannon 30 kết nối) đạt chỉ tiêu mục 4, không `SQLITE_BUSY`; ghi kết quả vào README.
- [x] B19 — Sao lưu, khôi phục, thông tin hệ thống
  Phụ thuộc: B04 | Agent: coder | File: `backend/src/lib/backup.ts`, `backend/src/modules/system/*`, `backend/src/cli.ts`
  Xong khi: `backup({ kind: 'DAILY'|'MANUAL'|'PRE_IMPORT', dir?, includeUploads?, importJobId? })` trả `{ id, path, sizeBytes, durationMs }` (để B22 dùng); test: `backup()` khi đang có ghi đồng thời tạo tệp mở được, `PRAGMA integrity_check` = ok, đủ số dòng; `includeUploads:false` không chép `uploads`; xoay vòng giữ N bản theo từng `kind` (DAILY/MANUAL theo `BACKUP_KEEP`); tệp uploads mới được chép; cron theo `BACKUP_TIME`; API danh sách (kèm `kind`)/sao lưu ngay/tải xuống (tên tệp lạ, `..` → 400), USER 403, audit `BACKUP`; `cli.ts backup|migrate|seed`; tự sao lưu trước migration.
  Ghi chú B19: `backup(config, opts)` — LỆCH chữ ký: nhận `config` làm tham số đầu (cần `backupsDir`/`uploadsDir`/`backupKeep`), `opts` thêm `keep`, `protectedNames` (tên không bị xoay vòng xóa, B22 dùng cho bản `RESTORE_FAILED`), `label`, `now`; trả `{ id, path, sizeBytes, durationMs }`; các lượt sao lưu xếp hàng tuần tự; ghi ra `*.partial` rồi đổi tên nên không bao giờ để lại tệp dở; `verifyBackup(path, 'quick_check'|'integrity_check')` cho B22. Tên tệp mang loại: DAILY `hr-YYYYMMDD-HHmm.db`, MANUAL `hr-YYYYMMDD-HHmmss-manual.db`, PRE_IMPORT (trong `backups/pre-import/`) `…-preimport-job<id>.db` (giờ VN, trùng tên thì thêm `-2`…); `kind` suy ra từ tên. Xoay vòng theo từng loại trong từng thư mục: DAILY/MANUAL giữ `BACKUP_KEEP` (mặc định 14, thêm vào `.env.example` cùng `BACKUP_TIME=02:00`), PRE_IMPORT tạm mặc định 10 — **B22 nối `IMPORT_BACKUP_KEEP` từ config**. `lib/backup-cron.ts` (node-cron, giờ `Asia/Ho_Chi_Minh`, audit `BACKUP` với `user_id` NULL; **B22 thêm hoãn khi cổng ghi ≠ OPEN**). API `GET|POST /api/system/backups`, `GET …/:name/download` (ADMIN; tên phải khớp `^hr-[A-Za-z0-9-]+\.db$` → 400, không có → 404; danh sách không trả đường dẫn tuyệt đối). `db/migrate-safely.ts` (`migrateWithBackup`): sao lưu `MANUAL` nhãn `premigrate` khi DB đã có migration chạy rồi mà còn migration chờ; dùng ở `server.ts` và `cli.ts`. `cli.ts migrate|backup` hoạt động; **`seed` chưa khả dụng** (in thông báo, mã thoát 1) cho tới B18. Test: `tests/backup.test.ts`, `tests/backup-migrate.test.ts`. Thêm phụ thuộc `node-cron`.
- [x] B22 — Cổng ghi khi nhập, sao lưu trước nhập, khôi phục (khung an toàn dùng chung)
  Phụ thuộc: B03, B14, B19 | Agent: coder | File: `backend/src/lib/{write-gate,import-safety,snapshot-restore,fingerprint}.ts`, `backend/src/middleware/write-gate.ts`, `backend/src/db/connection.ts` (thêm `reopen()`), `backend/src/middleware/session.ts` (store bỏ ghi khi cổng ≠ OPEN), `backend/src/app.ts` (gắn middleware trước session), `backend/src/server.ts` (kiểm tra khi khởi động), `backend/src/lib/backup.ts` (xoay vòng `PRE_IMPORT`, cron hoãn khi cổng ≠ OPEN), `backend/src/lib/files.ts` (job dọn hoãn), `backend/src/modules/system/*` (`GET /api/system/status`, lọc `kind`), `backend/src/config.ts` + `.env.example` (`IMPORT_BACKUP_KEEP=10`, `IMPORT_BACKUP_TIMEOUT_S=60`)
  Xong khi: test với hàm ghi giả (`writeRows` ghi N dòng vào `employees`/`function_records` rồi ném lỗi ở dòng k) theo đúng trình tự 5.9.4: (1) thành công → tệp sao lưu tồn tại **trước** lời gọi ghi đầu tiên, `quick_check` ok, `backup_id`/`backup_path`/`pre_fingerprint` lưu vào phiên, audit `BACKUP` + log; (2) lỗi dòng k → hash mọi bảng nghiệp vụ bằng trước nhập, `rollback_method=TRANSACTION`, phiên `ROLLED_BACK`, `failed_row=k`, audit `IMPORT_ROLLBACK` tồn tại sau khôi phục, khóa được nhả (PATCH hồ sơ ngay sau → 200); (3) ép đường khôi phục vật lý (cờ chỉ có khi `NODE_ENV=test`) → hash bằng trước nhập, `rollback_method=SNAPSHOT`, `integrity_check` ok, `hr.db.failed-import-<uuid>` được giữ, các module đọc/ghi bình thường sau `reopen()`; (4) sao lưu ném lỗi / dung lượng trống giả lập không đủ / quá thời gian → 500 `IMPORT_BACKUP_FAILED`, phiên `FAILED`, không bảng nghiệp vụ nào đổi, khóa nhả; (5) khôi phục vật lý ném lỗi → 500 `IMPORT_RESTORE_FAILED` có hướng dẫn `restore.cmd`, tạo `RESTORE_REQUIRED.json`, log `fatal`, mọi `/api/*` trừ health/status → 503 `MAINTENANCE_RESTORE_FAILED`, khởi tạo lại app (giả lập khởi động lại) vẫn 503 cho tới khi xóa tệp đánh dấu, bản sao lưu không bị xoay vòng xóa; (6) trong lúc `IMPORTING` (dừng ở pha sao lưu bằng hook test): USER khác `PATCH /api/employees/:id`, `POST /api/employees`, `POST /api/imports/validate`, `POST /api/system/backups`, `POST /api/auth/login` → 503 `IMPORT_IN_PROGRESS` + `Retry-After`; `GET /api/employees` → 200; `POST /api/auth/logout` → 200; sau khi job lỗi và khôi phục, dữ liệu của USER khác không bị mất (vì chưa từng được ghi) và gửi lại → 200; (7) 2 lời gọi `runImportWithSafety` gần đồng thời → 1 chạy, 1 nhận 503; (8) khởi động với phiên `COMMITTING`: dấu vân tay khớp → `ROLLED_BACK`; lệch → khôi phục vật lý trước khi nhận request; (9) cron sao lưu và job dọn tệp không chạy khi cổng ≠ OPEN; (10) xoay vòng `PRE_IMPORT` giữ 10 bản, không đụng bản DAILY; (11) `GET /api/system/status` trả trạng thái, không lộ `backupPath` với USER.
  Ghi chú B22: `lib/write-gate.ts` (trạng thái cổng, `tryAcquireImport`/`releaseImport`, `runWhenGateOpen` — việc hoãn chạy ngay khi cổng mở lại, không thăm dò), `middleware/write-gate.ts` (gắn đầu router `/api`, trước CSRF/session; `Retry-After: 30`), `lib/{fingerprint,restore-marker,snapshot-restore,import-safety}.ts`, `modules/system/{status.ts,routes.ts}` (`GET /api/system/status` cho mọi người đăng nhập; ADMIN thêm `importJobId`, `backupPath`), `/api/health` thêm `db` và `maintenance`. `reopenDb(whileClosed?)` (đã có từ B02) nhận hàm chạy khi kết nối đóng nên không thêm `reopen()` riêng. Config mới `IMPORT_BACKUP_KEEP=10`, `IMPORT_BACKUP_TIMEOUT_S=60`. **Giao diện cho B16/B17:** `runImportWithSafety(jobUuid, actor, adapter, { config, logger })` với `adapter = { revalidate?(job), writeRows(tx, { markRow(excelRow) }, job) → { created, updated, unchanged, skipped } }`; lỗi dòng nên ném `RowWriteError(message, excelRow, column?, key?, 'DATA'|'SYSTEM')` (lỗi khác được gán cho dòng vừa `markRow`; `AppError` < 500 và vi phạm ràng buộc SQLite → 409, còn lại 500); trả `{ …counts, backupId }`; lỗi ném `AppError` đúng mã 5.9.4 (`IMPORT_BACKUP_FAILED`, `IMPORT_ROLLED_BACK` kèm `details.{row,column,key,message,backupId,errorFile}`, `IMPORT_RESTORE_FAILED`, 503). Hàm tự kiểm tra bước 1 (404/403/409/410) nên route commit của B16 chỉ cần gọi; B16 đọc `commitError` trong `result.json` để đánh dấu dòng lỗi ở tệp lỗi. **Quyết định thiết kế:** (a) dấu vân tay loại audit `BACKUP` (ghi ngoài transaction, không có trong bản sao lưu) — audit `BACKUP` được ghi lại sau khôi phục vật lý; (b) sau khi sao lưu so dấu vân tay của chính tệp sao lưu với dữ liệu sống, lệch (có ghi lọt vào lúc sao lưu) → coi như sao lưu thất bại để khôi phục vật lý luôn kiểm chứng được; (c) trạng thái `COMMITTED` ghi trong cùng transaction với dữ liệu nên tiến trình chết sau COMMIT không bị coi là nhập dở; (d) cờ test (`SafetyTestHooks`: `forcePhysicalRestore`, `failPhysicalRestore`, `backup`, `freeBytes`, `duringBackup`) chỉ có hiệu lực khi `NODE_ENV=test`; (e) `server.ts` gọi `initWriteGate` + `recoverInterruptedImports` trước khi lắng nghe, cron sao lưu/job dọn tệp hoãn khi cổng ≠ OPEN; (f) request đã qua cổng ngay trước lúc giành khóa vẫn có thể ghi lọt trong cửa sổ rất ngắn — phát hiện bằng (b), người dùng thử lại. Test: `tests/import-safety.test.ts` (30 test, đủ mục (1)–(11)).
- [ ] B20 — Đóng gói release & script Windows service
  Phụ thuộc: B19, F01 | Agent: coder | File: `scripts/build-release.mjs`, `scripts/windows/*`, `package.json` gốc (script `release`)
  Xong khi: `npm run release` tạo thư mục + zip chạy được bằng `node backend/dist/server.js` (phục vụ cả frontend); `install.cmd`/`uninstall.cmd`/`backup-now.cmd`/`restore.cmd`/`nssm-install.cmd` theo 5.8, idempotent (chạy lại không lỗi); `restore.cmd` nhận tệp trong `backups\pre-import\`, chạy `integrity_check` và xóa `RESTORE_REQUIRED.json` sau khi khôi phục thành công; kiểm thử thủ công trên Windows (hoặc VM) ghi lại kết quả trong `docs/INSTALL-WINDOWS.md` mục "Đã kiểm thử".
- [ ] B21 — Hướng dẫn cài đặt Windows
  Phụ thuộc: B20, B22 | Agent: coder | File: `docs/INSTALL-WINDOWS.md`, `README.md`
  Xong khi: tài liệu có: yêu cầu máy, cài Node 20 offline, giải nén, `install.cmd`, xác định IP LAN (`ipconfig`), đổi cổng/IP, tường lửa, kiểm tra từ máy khác, quản lý service, sao lưu/khôi phục/chép bản sao lưu sang ổ khác, **bản sao lưu trước khi nhập Excel và xử lý sự cố "khôi phục thất bại"** (nhận biết qua banner/`/api/health`/log `fatal`, đọc `RESTORE_REQUIRED.json`, chạy `restore.cmd "<đường dẫn>"`, kiểm tra lại, dung lượng đĩa cần ≥ 2 × kích thước DB), nâng cấp, gỡ cài đặt, NSSM, bật HTTPS tự ký (tùy chọn), xử lý sự cố (cổng bận, service không chạy, xem log), chuyển PostgreSQL (tóm tắt); README có cách chạy dev và tài khoản seed.

### 6.2 [UI-DESIGN] (ui-ux-designer → `docs/UI-SPEC.md`)
- [ ] U01 — Hệ thống thiết kế, layout, đăng nhập, đổi mật khẩu, trang lỗi
  Phụ thuộc: PLAN được duyệt | Xong khi: token màu/chữ/khoảng cách Tailwind (font hệ thống, không CDN), sidebar theo vai trò, ô "Mở theo Mã CBVC" trên thanh trên cùng, trạng thái loading/rỗng/lỗi chuẩn, Combobox tìm không dấu, mẫu hộp thoại xóa 2 bước (hộp 1 tác động, hộp 2 ô gõ xác nhận, nút đỏ chỉ bật khi khớp); quy ước hiển thị nhân sự ở mọi nơi là "Mã CBVC — Họ tên"; **banner toàn cục** cho cổng ghi: "Hệ thống đang nhập dữ liệu (do <họ tên> thực hiện), các thao tác lưu tạm dừng — vui lòng thử lại sau ít phút" (vàng) và "Hệ thống đang bảo trì do lỗi khôi phục dữ liệu, liên hệ quản trị" (đỏ, ADMIN thấy thêm đường dẫn bản sao lưu và lệnh `restore.cmd`); quy tắc khi lưu gặp 503: giữ nguyên dữ liệu trên form, toast nêu lý do, nút "Thử lại".
- [ ] U02 — Danh sách nhân sự, bộ lọc cố định, panel lọc theo chức năng, xuất Excel
  Phụ thuộc: U01 | Xong khi: cột (Mã CBVC là cột đầu), bộ lọc, cách chọn chức năng → trường lọc → điều kiện theo kiểu, chip điều kiện đang áp, phân trang, rỗng/lỗi, hộp thoại xuất (chọn chức năng kèm theo).
- [ ] U03 — Form thông tin chung (ảnh, tab TT1/TT2) và trang xem hồ sơ
  Phụ thuộc: U01 | Xong khi: bố trí đủ trường 5.4.2 theo nhóm, lỗi theo trường (gồm 400/409 Mã CBVC), Mã CBVC: nhập khi tạo mới, chỉ đọc với USER khi sửa, ADMIN có nút "Đổi mã" + hộp xác nhận nêu mã cũ → mới và cảnh báo mã cũ không dùng lại được; xung đột `version`, cảnh báo rời trang chưa lưu, chế độ chỉ đọc, lịch sử thay đổi (ADMIN).
- [ ] U04 — Tab chức năng động: bảng, modal thêm/sửa, quy tắc hiển thị từng kiểu trường
  Phụ thuộc: U03 | Xong khi: mô tả input/hiển thị cho 6 kiểu (text 1 dòng/nhiều dòng, số, ngày, danh mục, checkbox, tệp), mục danh mục đã ẩn/xóa, cột từ `show_in_list`, trạng thái rỗng, nút xóa chỉ ADMIN.
- [ ] U05 — Màn hình thiết kế chức năng (ADMIN)
  Phụ thuộc: U01 | Xong khi: danh sách chức năng; trang chi tiết với tab Trường (bảng, kéo thả thứ tự, modal trường thay đổi theo kiểu, cảnh báo đổi kiểu/bật bắt buộc), tab Danh mục, khung xem trước form; luồng xóa 2 bước có số liệu tác động.
- [ ] U06 — Danh mục chung, thống kê, tài khoản, nhật ký, thùng rác, sao lưu
  Phụ thuộc: U01 | Xong khi: mỗi màn hình có bố cục, cột, hành động, trạng thái rỗng/lỗi; thống kê dạng bảng + biểu đồ cột đơn giản (SVG/CSS, không thư viện CDN); audit xem diff trước/sau, lọc theo Mã CBVC, hành động `IMPORT`/`IMPORT_ROLLBACK`; trang sao lưu có cột/bộ lọc "Loại" (Hằng ngày / Thủ công / Trước khi nhập — kèm liên kết tới phiên nhập) và ô trạng thái cổng ghi.
- [ ] U07 — Màn hình nhập dữ liệu & lịch sử nhập
  Phụ thuộc: U01, U02 | Xong khi: `/import` dạng 3 bước: (1) chọn đối tượng (Hồ sơ nhân sự / danh sách chức năng, chức năng không hỗ trợ nhập hiện mờ kèm lý do) + nút "Tải biểu mẫu" + tóm tắt quy tắc (Mã CBVC bắt buộc, mã danh mục, `dd/MM/yyyy`, **chỉ tệp `.xlsx`** — `.xls`/`.csv` phải "Lưu thành .xlsx", giới hạn 10.000 dòng/10 MB, toàn bộ hoặc không, có sao lưu trước khi ghi); (2) vùng kéo thả/chọn tệp chỉ `.xlsx` (`accept=".xlsx"`), thông báo khi chọn tệp khác, chọn chế độ hồ sơ (CREATE mặc định; UPDATE/UPSERT chỉ hiện với ADMIN, có mô tả "ô trống = giữ nguyên"), tùy chọn "Vẫn nhập dòng trùng" (chức năng), nút "Kiểm tra" + trạng thái đang xử lý; (3) kết quả: thẻ số liệu (tổng, hợp lệ, lỗi, trùng, thêm mới, cập nhật, không đổi), bảng lỗi (Dòng, Cột, Giá trị, Lỗi) phân trang + lọc theo cột, xem trước 20 dòng, "Tải tệp lỗi", nút "Xác nhận nhập N dòng" khóa khi có lỗi (kèm giải thích), hộp thoại xác nhận nêu số thêm/cập nhật/bỏ qua, **thông báo "Hệ thống sẽ sao lưu toàn bộ dữ liệu trước khi ghi và tạm dừng thao tác lưu của mọi người trong khoảng ≤ 20 giây"** và cảnh báo tệp lớn, đồng hồ hết hạn 30 phút; tiến trình sau khi xác nhận ("Đang sao lưu dữ liệu…" → "Đang ghi…"); màn hình kết quả: thành công (liên kết về danh sách, mã bản sao lưu), **đã khôi phục** (nêu dòng/cột gây lỗi, "không dòng nào được ghi, dữ liệu đã trở về trước khi nhập", nút "Tải tệp lỗi", "Kiểm tra lại"), sao lưu thất bại (500, chưa ghi gì), khôi phục thất bại (500, lỗi nghiêm trọng, hướng dẫn liên hệ IT); trạng thái lỗi 415 (sai định dạng), 400 (cấu trúc), 409 (dữ liệu đổi — hiện lỗi mới), 410 (tải lên lại), 503 `IMPORT_IN_PROGRESS` (người khác đang nhập), 429, lỗi mạng; `/import/history` (cột, lọc theo trạng thái gồm "Đã khôi phục"/"Thất bại"/"Khôi phục thất bại"); vị trí nút "Nhập từ Excel" trên danh sách nhân sự và mục menu sidebar.

### 6.3 [FRONTEND]
- [ ] F01 — Khởi tạo frontend
  Phụ thuộc: B01 | Agent: coder | File: `frontend/{package.json,vite.config.ts,tailwind.config.ts,index.html}`, `frontend/src/{main,App}.tsx`
  Xong khi: `npm run dev` gốc chạy cả 2 phía, proxy `/api`; `npm run build` ra `frontend/dist` được backend phục vụ; 1 test RTL xanh.
- [ ] F02 — API client, xác thực, guard, layout, trang lỗi
  Phụ thuộc: F01, B03, U01 | Agent: coder | File: `frontend/src/{api/client.ts,auth/*,router.tsx,components/layout/*,pages/{login,errors}/*}`
  Xong khi: client gửi cookie + header CSRF; đăng nhập/đăng xuất/đổi mật khẩu bắt buộc; 401 → `/login`; USER vào `/admin/*` → 403; hook `useIsAdmin()` ẩn nút quản trị/xóa; client ném lỗi có `status` + `code` để các trang xử lý (503 được xử lý tập trung ở F13).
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
  Phụ thuộc: F03, B03, B04, B05, B19, B22, U06 | Agent: coder | File: `frontend/src/pages/admin/{users,audit,trash,system}/*`
  Xong khi: CRUD tài khoản/khóa/đặt lại mật khẩu; audit lọc (theo Mã CBVC, hành động gồm `IMPORT`, `IMPORT_ROLLBACK`) + diff; thùng rác lọc theo loại + khôi phục (lỗi 409 hiển thị), hồ sơ hiện Mã CBVC; danh sách bản sao lưu có cột/lọc "Loại" (gồm "Trước khi nhập" + liên kết phiên nhập), "Sao lưu ngay" (503 khi đang nhập hiển thị đúng thông báo), tải xuống; ô trạng thái cổng ghi từ `/api/system/status`.
- [ ] F13 — Trang nhập dữ liệu, lịch sử nhập & xử lý cổng ghi toàn cục
  Phụ thuộc: F02, F03, F04, B15, B16, B17, B22, U07 | Agent: coder | File: `frontend/src/pages/import/{ImportPage,ImportResult,ImportHistory}.tsx`, `frontend/src/api/{imports,system}.ts`, `frontend/src/api/client.ts` (xử lý 503 tập trung), `frontend/src/router.tsx`, `frontend/src/components/layout/*` (mục menu, `SystemStatusBanner`), `frontend/src/pages/employees/List.tsx` (nút "Nhập từ Excel")
  Xong khi: test RTL (mock API): chọn đối tượng → tải biểu mẫu đúng URL, chức năng không hỗ trợ (409) hiện mờ kèm lý do; chặn phía client tệp không phải `.xlsx` (kể cả `.xls`, `.csv`) hoặc > 10 MB (không gửi request, hiện hướng dẫn "Lưu thành .xlsx"); 415 từ server hiển thị cùng hướng dẫn; UPDATE/UPSERT chỉ hiện với ADMIN; lỗi cấu trúc 400 hiển thị `details`; bảng lỗi phân trang + lọc cột; nút xác nhận khóa khi `errorRows > 0`; hộp thoại xác nhận nêu số thêm/cập nhật/bỏ qua và thông báo sao lưu + tạm khóa ghi; tiến trình "Đang sao lưu…/Đang ghi…"; kết quả 200 hiện `backupId`; `IMPORT_ROLLED_BACK` (409/500) hiện dòng/cột lỗi, "không dòng nào được ghi" và nút tải tệp lỗi; `IMPORT_BACKUP_FAILED`, `IMPORT_RESTORE_FAILED` hiện đúng thông điệp; 409 (hiện lỗi mới), 410 (yêu cầu tải lên lại), 503 `IMPORT_IN_PROGRESS`, 429, lỗi mạng (nút thử lại); "Tải tệp lỗi"; lịch sử (USER chỉ của mình, ADMIN lọc theo người, lọc trạng thái); sau commit thành công invalidate cache TanStack Query của danh sách/hồ sơ/bản ghi; **toàn cục**: client gặp 503 `IMPORT_IN_PROGRESS`/`MAINTENANCE*` → bật `SystemStatusBanner`, thăm dò `/api/system/status` mỗi 5 s và tự ẩn khi `OPEN`; test RTL: lưu form hồ sơ nhận 503 → giá trị đã nhập trên form vẫn còn, toast + nút "Thử lại", thử lại sau khi `OPEN` gửi đúng dữ liệu.
- [ ] F14 — Kiểm thử cuối & E2E smoke
  Phụ thuộc: F04–F13, B18, B20 | Agent: coder | File: `frontend/playwright.config.ts`, `frontend/e2e/*`
  Xong khi: Playwright trên bản build (1 tiến trình): ADMIN tạo chức năng "Chứng chỉ hành nghề" (3 trường gồm danh mục + file không bắt buộc, 1 trường lọc) → USER tạo nhân sự, thêm bản ghi + tệp → lọc theo trường mới tìm thấy → xuất Excel có sheet chức năng → thống kê; USER tạo nhân sự trùng Mã CBVC khác hoa/thường → thấy lỗi "Mã CBVC đã tồn tại"; USER mở hồ sơ bằng ô "Mở theo Mã CBVC"; ADMIN đổi Mã CBVC → bản ghi chức năng vẫn còn, tìm theo mã mới thấy; USER tải biểu mẫu "Chứng chỉ hành nghề" (không có cột tệp), chọn tệp `.csv` → bị chặn kèm hướng dẫn "Lưu thành .xlsx"; tải lên tệp `.xlsx` 3 dòng có 1 mã danh mục sai → thấy lỗi đúng dòng/cột, nút xác nhận khóa, tải tệp lỗi → sửa → kiểm tra 0 lỗi → xác nhận → bản ghi hiện trên tab và lọc tìm thấy, `/admin/system` (ADMIN) có bản sao lưu loại "Trước khi nhập"; ADMIN nhập hồ sơ chế độ "Chỉ cập nhật" 2 nhân sự bằng tệp `.xlsx` → giá trị đổi, ô trống giữ nguyên; USER không thấy menu quản trị/nút xóa/nút đổi mã/chế độ cập nhật; ADMIN xóa trường (2 bước) rồi khôi phục từ thùng rác; `npm test` và `npm run lint` gốc xanh (gồm test khôi phục giữa chừng của B16/B17/B22).
- [ ] F15 — Hướng dẫn sử dụng cho ADMIN
  Phụ thuộc: F14 | Agent: coder | File: `docs/ADMIN-GUIDE.md`
  Xong khi: có các mục: tài khoản; danh mục chung; **Mã CBVC** (bắt buộc, duy nhất kể cả hồ sơ đã xóa, không phân biệt hoa/thường, không cấp lại, cách đổi mã và hệ quả, dùng mã để tra cứu/nhập/xuất); tạo chức năng và trường (ý nghĩa từng kiểu, "bắt buộc", "cho phép lọc" và giới hạn 8 trường, "hiện ở bảng", vì sao không đổi được kiểu); danh mục riêng; xóa 2 bước, thùng rác, hậu quả khi xóa trường đã có dữ liệu; giới hạn tìm kiếm/thống kê trên dữ liệu chức năng; **nhập dữ liệu từ Excel `.xlsx`** (chỉ nhận `.xlsx` — cách "Lưu thành .xlsx" từ tệp `.xls`/`.csv`; tải biểu mẫu, ý nghĩa 2 hàng tiêu đề và sheet Hướng dẫn/Danh mục, nhập MÃ danh mục, ngày `dd/MM/yyyy`, 3 chế độ nhập hồ sơ và ai được dùng, ô trống khi cập nhật, toàn bộ hoặc không, xử lý trùng, đọc và dùng tệp lỗi, giới hạn 10.000 dòng/10 MB, trường tệp không nhập được, biểu mẫu cũ sau khi đổi trường, **sao lưu tự động trước khi ghi, tạm khóa ghi với mọi người trong lúc nhập (≤ 20 s với 10.000 dòng), tự khôi phục khi lỗi, ý nghĩa các trạng thái "Đã khôi phục"/"Thất bại"/"Khôi phục thất bại" và việc cần làm**, nhập tệp lớn ngoài giờ cao điểm, tra lịch sử nhập và nhật ký `IMPORT`/`IMPORT_ROLLBACK`); nhật ký; sao lưu/khôi phục (gồm bản sao lưu "Trước khi nhập"); ví dụ từng bước tạo chức năng "Chứng chỉ hành nghề" rồi nhập dữ liệu cho nó từ Excel.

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
| US-15 Nhật ký | B04, B07, B14, B16, B22, F08, F12 |
| US-16 Cài đặt, sao lưu | B19, B20, B21, F12 |
| US-17 Biểu mẫu nhập | B15, F13, F15 |
| US-18 Kiểm tra tệp nhập (chỉ `.xlsx`) | B14, B16, B17, F13, F14 |
| US-19 Xác nhận nhập (sao lưu trước, toàn bộ hoặc không) | B16, B17, B19, B22, F13, F14 |
| US-20 Nhập hồ sơ | B17, F13, F14 |
| US-21 Tệp lỗi & lịch sử nhập | B14, B16, F13 |
| US-22 Mã CBVC — định danh & đổi mã | B02, B07, B12, B17, U01, U03, F05, F08, F12, F14, F15 |
| US-23 Bảo vệ dữ liệu khi nhập (sao lưu, khóa ghi, khôi phục) | B02, B19, B22, B16, B17, B20, B21, U01, U06, U07, F12, F13, F15 |
| Hiệu năng & tổng kiểm | B17, B18, F14 |

### 6.5 Thứ tự thực hiện & phụ thuộc
1. Nền tảng: B01 → B02 → B03 → B04 → B05; F01 (sau B01). U01–U07 làm song song với backend ngay khi PLAN được duyệt (U07 sau U01, U02).
2. Backend nghiệp vụ: B06 → B07 → B08; B09 (sau B05); B10 (sau B07, B08, B09) → B11 → B12; B13 (sau B10).
3. Nhập dữ liệu: B14 (sau B04, B08) → B15 (sau B06, B09, B14); **B19 (sau B04) → B22 (sau B03, B14, B19)**; B16 (sau B10, B15, B19, B22) → B17 (sau B07, B16).
4. Seed & vận hành: B18 (sau B10); B20 (sau B19, F01) → B21 (sau B20, B22).
5. Frontend: F02, F03 → F04…F12 theo cột "Phụ thuộc" (F12 sau B19, B22); F13 (sau F04, B15–B17, B22, U07).
6. Hoàn thiện: F14 (sau F04–F13, B18, B20) → F15.

Thứ tự tô-pô hợp lệ cho backend: B01 → B02 → B03 → B04 → B05 → B06 → B07 → B08 → B09 → B10 → B11 → B12 → B13 → B14 → B15 → **B19 → B22** → B16 → B17 → B18 → B20 → B21 (B20 cần thêm F01).
Không có phụ thuộc vòng: mỗi task B phụ thuộc task B số nhỏ hơn, **ngoại trừ** B16 (phụ thuộc B19, B22) và B21 (phụ thuộc B22) — B19 chỉ phụ thuộc B04, B22 chỉ phụ thuộc B03, B14, B19, không task nào trong chuỗi đó phụ thuộc ngược lại B16/B17/B21; B20 phụ thuộc F01, mà F01 chỉ phụ thuộc B01. Mỗi task F phụ thuộc task F số nhỏ hơn, task B và task U; không task U nào phụ thuộc B/F.
