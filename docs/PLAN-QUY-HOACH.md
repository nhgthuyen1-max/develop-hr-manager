# Kế hoạch tính năng — Cấp bậc chức vụ, Quy hoạch, Rà soát tiêu chuẩn quy hoạch

> Phiên bản 1.0 — 2026-12-04 — Người lập: planner. Trạng thái: **chờ Thuyen duyệt + trả lời mục 0**.
> Tài liệu bổ sung cho `docs/PLAN.md` (v3.2), **không thay thế**. Mọi quy ước chung (API, lỗi, audit, xóa 2 bước, cổng ghi, Mã CBVC, phân quyền ADMIN/USER) giữ nguyên theo PLAN.md mục 4–5. Task đánh số riêng `QH-B..`, `QH-U..`, `QH-F..`, không đụng số cũ.

---

## 0. Điểm cần Thuyen làm rõ (đang dùng KHUYẾN NGHỊ làm mặc định, không chặn việc làm UI/khung)

> Câu **Đ4** và **Đ1** ảnh hưởng thuật toán rà soát — cần trả lời trước khi làm QH-B08.

| # | Câu hỏi | Các lựa chọn | KHUYẾN NGHỊ (mặc định) |
|---|---------|--------------|------------------------|
| **Đ4** | **"ĐDT" là gì, chiều của cấp bậc?** Yêu cầu: "ĐDT cấp 1, Phó phòng/khoa cấp 2, tăng dần". Danh mục chức vụ hiện có sẵn "Điều dưỡng trưởng" (không có "đại diện/trưởng đơn vị"). | (a) ĐDT = **Điều dưỡng trưởng**, cấp 1 là **thấp nhất**, số càng lớn càng cao: ĐDT/KTV trưởng = 1, Phó trưởng khoa/phòng = 2, Trưởng khoa/phòng = 3, Phó giám đốc = 4, Giám đốc = 5. (b) ĐDT = trưởng đơn vị, cấp 1 là **cao nhất** (khi đó "Phó phòng = 2" bỏ qua Trưởng phòng — không hợp lý). | **(a)**. Nhiều chức vụ được chung 1 cấp (Trưởng khoa = Trưởng phòng = 3). Chức vụ **không có cấp bậc** (vd "Nhân viên") = không phải chức vụ lãnh đạo: không chọn được làm chức vụ quy hoạch, không tính kinh nghiệm. Chiều so sánh gói trong 1 hàm `isLowerRank()` — nếu Thuyen chọn (b) chỉ đổi 1 chỗ. Cấp bậc 1–20. Áp dụng chung mọi loại khoa/phòng/đơn vị (không phân biệt). |
| **Đ1** | **"Kinh nghiệm giữ chức vụ cấp thấp hơn liền kề" tính thế nào?** Hiện trạng: hồ sơ chỉ có `employees.position_id` (chức vụ **hiện tại**, không có ngày bổ nhiệm). Chức năng động "Quá trình công tác" có trường `chuc_vu` là **văn bản tự do** — không so khớp tin cậy được với danh mục. | (A) Chỉ xét chức vụ hiện tại, không tính số năm. (B) Chức vụ hiện tại + **bảng mới "Lịch sử chức vụ"** có cấu trúc (chức vụ chọn từ danh mục, khoa/phòng, từ ngày, đến ngày, số QĐ); số năm tối thiểu khai báo theo từng chức vụ. (C) Dò văn bản trong "Quá trình công tác". | **(B)**. Số năm tối thiểu mặc định **0** = chỉ cần đã/đang giữ. "Liền kề" = **cấp thấp hơn gần nhất đang có** trong danh mục (thường = cấp − 1; nếu cấp − 1 không có chức vụ nào thì lùi tiếp). Đã giữ chức vụ cấp **≥** cấp liền kề đều được tính (vd người từng là Trưởng khoa vẫn đạt khi xét Trưởng khoa nơi khác). Chức vụ thấp nhất (không có cấp dưới) → tiêu chí "không yêu cầu". Tổng số năm = hợp các khoảng thời gian (gộp chồng lấn), "đến ngày" trống = hôm nay. |
| Đ2 | **Nguồn dữ liệu trình độ chuyên môn, LLCT, chứng chỉ quản lý của nhân sự** và cách so khớp. Hiện trạng: `EDUCATION_LEVEL` là **trình độ văn hóa** (12/12…) — **không dùng**. Trình độ chuyên môn nằm ở chức năng động `trinh_do_chuyen_mon`, trường danh mục `loai_bang` (TS, CKII, THS, CKI, DAIHOC, CAODANG, TRUNGCAP, CHUNGCHI). **LLCT và chứng chỉ quản lý chưa có ở đâu.** | (a) Cột cố định mới trên `employees` + danh mục chung mới. (b) **Chức năng động** + bảng cấu hình "nguồn tiêu chí" (chọn chức năng + trường danh mục) + xếp bậc từng mục. | **(b)**: dùng `trinh_do_chuyen_mon.loai_bang` cho chuyên môn; **tạo sẵn 2 chức năng động mới** "Lý luận chính trị" (`ly_luan_chinh_tri`) và "Chứng chỉ bồi dưỡng" (`chung_chi_boi_duong`) — có sẵn tab, tệp, nhập Excel. Thứ bậc mặc định (ADMIN sửa được): Chuyên môn TRUNGCAP 1 < CAODANG 2 < DAIHOC 3 < CKI = THS 4 < CKII = TS 5; CHUNGCHI không xếp bậc. LLCT SO_CAP 1 < TRUNG_CAP 2 < CAO_CAP = CU_NHAN 3. Nhân sự đạt khi **bậc cao nhất** trong các bản ghi chưa xóa ≥ bậc tối thiểu. Chứng chỉ không xếp bậc, so khớp theo mục. Cột cố định `state_mgmt_group_id` (Nhóm QLNN) **không** dùng ở giai đoạn này. |
| Đ3 | **"Cấp bậc tương đương"** | (a) Cùng số cấp bậc, mọi khoa/phòng khác. (b) Cùng cấp + cùng loại (khoa ↔ khoa, phòng ↔ phòng) — cần thêm cột loại cho khoa/phòng. | **(a)**. Nhóm 2 = mục quy hoạch có chức vụ cùng cấp (kể cả chính chức vụ đó) tại khoa/phòng **khác** khoa/phòng đang xét. Chức vụ khác cùng cấp **tại chính khoa/phòng đó** (vd KTV trưởng khi xét ĐDT) không thuộc nhóm nào. |
| Đ5 | **Thư mục library** | — | Thư mục `DATA_DIR\uploads\library\` (nằm trong `uploads` nên **sao lưu tự động** đã có chép theo). Tệp lưu tên UUID (giống tệp đính kèm hiện có), tên gốc giữ trong DB → **không thả tệp trực tiếp vào thư mục bằng Explorer**; mọi tệp vào qua giao diện. "Ưu tiên chọn tệp có sẵn": hộp chọn mở tab "Thư viện" trước, tìm theo tên không dấu; khi tải tệp mới, máy chủ tính **SHA-256** — trùng nội dung tệp đã có → trả tệp cũ (không tạo bản sao) và báo "Tệp đã có trong thư viện". Bảo mật: client chỉ gửi `libraryFileId` (số), không bao giờ gửi đường dẫn; đường dẫn ghép từ UUID do máy chủ sinh; ghi với cờ `wx` (chặn ghi đè); kiểm tra phần mở rộng + chữ ký tệp; PDF/DOC/DOCX/XLS/XLSX/JPG/PNG ≤ 10 MB (dùng lại `lib/files.ts`). USER: xem, tìm, tải xuống, tải lên; ADMIN: thêm đổi tên hiển thị, xóa (2 bước, xóa mềm, có thùng rác). Xóa tệp đang được mục quy hoạch dùng → 409. Xóa mục quy hoạch **không** xóa tệp library. Không xóa vật lý tệp ở giai đoạn này. |
| Đ6 | **Quyền** | — | Quy hoạch: USER + ADMIN thêm/sửa; chỉ ADMIN xóa (2 bước). Rà soát + xuất Excel: USER + ADMIN. Cấp bậc, tiêu chuẩn chức vụ, cấu hình nguồn tiêu chí: chỉ ADMIN. Lịch sử chức vụ: như bản ghi chức năng (USER sửa, ADMIN xóa). |
| Đ7 | **Phạm vi dữ liệu khi rà soát** | — | Nhân sự `LEFT` hoặc đã xóa: **không tính** (có ô "Gồm người đã nghỉ việc" tắt mặc định). Mục quy hoạch có năm kết thúc < năm hiện tại: **không tính** (ô "Gồm nhiệm kỳ đã hết"). Nhiệm kỳ tương lai: có tính. Cùng người trùng (chức vụ + khoa/phòng) đang hiệu lực → 409; cùng chức vụ khác khoa/phòng → cho phép (vẫn tính vào tối đa 3). Không thêm mục quy hoạch cho người `LEFT` (400). |
| Đ8 | **Tiêu chuẩn lưu theo đâu; danh mục chứng chỉ** | (a) theo chức vụ chung; (b) theo chức vụ + khoa/phòng | **(a)** — 1 bộ tiêu chuẩn / chức vụ. Danh mục chứng chỉ = danh mục "Loại chứng chỉ" của chức năng "Chứng chỉ bồi dưỡng" (không tạo loại danh mục chung mới). Ba chế độ: Không yêu cầu / **Chỉ cần 1 trong các chứng chỉ** (danh sách ≥ 1 mục) / **Phải có 1 chứng chỉ nhất định** (đúng 1 mục). Hạn hiệu lực chứng chỉ: không xét. |
| Đ9 | Hiệu năng | — | ~3.000 nhân sự, ≤ 9.000 mục quy hoạch: rà soát 1 chức vụ p95 ≤ 500 ms; xuất Excel ≤ 3 s (dữ liệu `seed:large`). |
| Đ10 | Audit / xóa 2 bước / nhập–xuất Excel | — | Audit: **có** mọi thao tác ghi. Xóa 2 bước + thùng rác: **có**. Xuất Excel kết quả rà soát: **có**. Nhập Excel mục quy hoạch / lịch sử chức vụ: **chưa** (giai đoạn sau). |
| Đ11 | Trường bắt buộc của mục quy hoạch | — | Bắt buộc: chức vụ, khoa/phòng, năm bắt đầu, năm kết thúc. Không bắt buộc: Số QĐ (≤ 50 ký tự), tệp đính kèm. Năm 2000–2100, kết thúc ≥ bắt đầu, độ dài nhiệm kỳ ≤ 10 năm. |
| Đ12 | Menu "Quản lý" | Phần mềm hiện **không có** menu "Quản lý" (chỉ nhóm chung + "QUẢN TRỊ"). | Thêm nhóm sidebar mới **"QUY HOẠCH – BỔ NHIỆM"** (mọi vai trò); trang cấu hình đặt trong nhóm "QUẢN TRỊ". |

---

## 1. Tóm tắt yêu cầu

**Mục tiêu.** Cán bộ phòng TCCB (USER/ADMIN) lưu tối đa 3 chức vụ quy hoạch cho mỗi nhân sự, kèm quyết định đính kèm lấy từ thư viện tệp dùng chung; và khi chuẩn bị bổ nhiệm 1 chức vụ tại 1 khoa/phòng, xem ngay ai đạt/chưa đạt tiêu chuẩn, chưa đạt vì tiêu chí nào. **Thành công khi:** chọn chức vụ + khoa/phòng → trong ≤ 1 s thấy 2 tab kết quả đúng với dữ liệu, mỗi người chưa đạt có lý do theo từng tiêu chí; xuất được Excel.

### 1.1 Trong phạm vi
1. Trường **cấp bậc** (`rankLevel`) cho danh mục Chức vụ.
2. **Tiêu chuẩn chức vụ** (ADMIN): trình độ chuyên môn tối thiểu, LLCT tối thiểu, chứng chỉ quản lý (3 chế độ), kinh nghiệm cấp liền kề (bật/tắt + số năm tối thiểu).
3. **Cấu hình nguồn tiêu chí** (ADMIN): mỗi tiêu chí trỏ 1 trường danh mục của 1 chức năng động + xếp bậc mục. Seed 2 chức năng mới (LLCT, Chứng chỉ bồi dưỡng) và cấu hình mặc định.
4. **Lịch sử chức vụ** của nhân sự (bảng có cấu trúc) — theo khuyến nghị Đ1(B).
5. **Thư viện tệp** (library) + hộp chọn tệp "ưu tiên tệp có sẵn".
6. **Quy hoạch**: tối đa 3 mục/người; thêm/sửa trên hồ sơ và trên trang danh sách quy hoạch; xóa 2 bước.
7. **Bổ nhiệm › Rà soát tiêu chuẩn quy hoạch**: 2 tab, lý do từng tiêu chí, xuất Excel.

### 1.2 Ngoài phạm vi
- **Nhánh thứ 2 của Bổ nhiệm** (chỉ chừa chỗ: route gốc `/appointment`, API `/api/appointment/*`, nhóm menu — không hiện mục chưa làm).
- Tiêu chuẩn khác ngoài 4 tiêu chí (tuổi, sức khỏe, đánh giá xếp loại, chuyên ngành cụ thể, hạn chứng chỉ, ngoại ngữ, tin học); tiêu chuẩn riêng theo khoa/phòng.
- Nhập Excel mục quy hoạch/lịch sử chức vụ; tự sinh lịch sử chức vụ từ "Quá trình công tác".
- Quét/đồng bộ tệp thả trực tiếp vào thư mục library; thư mục con, phân quyền theo tệp; xóa vật lý tệp; xem trước tệp trong trình duyệt (chỉ tải xuống).
- Quy trình phê duyệt quy hoạch, in danh sách theo mẫu, thông báo hết nhiệm kỳ.
- Phân biệt "khoa" và "phòng" (Đ3).

### 1.3 Điều chỉnh so với ý gốc (và lý do)
| Ý gốc | Điều chỉnh | Lý do |
|-------|-----------|-------|
| "ĐDT cấp 1 … tăng dần" | Hiểu cấp 1 = thấp nhất, số lớn = cao hơn (Đ4). | Khớp thứ tự ĐDT < Phó < Trưởng; "thấp hơn liền kề" mới có nghĩa. |
| Kinh nghiệm giữ chức vụ thấp hơn | Thêm bảng **Lịch sử chức vụ** mới. | Hiện chỉ có chức vụ hiện tại, không có ngày → không tính được kinh nghiệm/số năm. |
| Tiêu chuẩn trình độ, LLCT, chứng chỉ | So với dữ liệu **chức năng động**, qua bảng cấu hình nguồn + xếp bậc. | Dữ liệu chuyên môn đang nằm ở chức năng động; ADMIN có thể đổi danh mục nên không gắn cứng mã trong code. |
| Thư mục library để mở tệp | Tệp lưu tên UUID trong `uploads\library\`, mở/tải qua API có đăng nhập; chọn bằng id. | Giữ mô hình bảo mật hiện có (không lộ đường dẫn, chống path traversal, sao lưu sẵn). |
| "Có 1 thư mục library" | Thư mục này **chưa tồn tại** — tạo mới. | Khảo sát code: chỉ có `uploads\photos`, `uploads\files`. |
| Kết quả chia nhóm | Thêm trạng thái **"Chưa đủ dữ liệu"** khác "Không đạt"; người chưa đủ dữ liệu hiện ở tab "Chưa đạt" với nhãn riêng. | Tránh kết luận sai khi hồ sơ chưa nhập văn bằng/LLCT. |
| Menu "Quản lý" | Nhóm menu mới "QUY HOẠCH – BỔ NHIỆM". | Menu "Quản lý" không có trong phần mềm. |

### 1.4 User stories & tiêu chí nghiệm thu

**QH-US1 Cấp bậc chức vụ.** Là ADMIN, tôi muốn gán cấp bậc cho chức vụ để hệ thống biết thứ tự.
- Given chức vụ "Trưởng khoa" When `PATCH /api/lookups/POSITION/:id {rankLevel: 3}` → 200, `GET /api/lookups/POSITION` trả `rankLevel: 3`, audit `UPDATE` có `rankLevel`.
- `rankLevel` ngoài 1–20 hoặc không nguyên → 400; gửi `rankLevel` cho type khác POSITION → 400; `rankLevel: null` → bỏ cấp bậc (200). USER → 403.
- Given DB đã có trước khi nâng cấp When migration chạy → các chức vụ seed có cấp mặc định theo Đ4(a) nếu mã khớp và chưa có cấp; chức vụ khác giữ trống.

**QH-US2 Thư viện tệp.** Là USER, tôi muốn tải lên/tìm/tải xuống tệp trong thư viện dùng chung.
- Tải PDF hợp lệ ≤ 10 MB → 201 `{id, originalName, size, duplicate:false}`, tệp nằm ở `uploads\library\<uuid>`. Tải lại cùng nội dung (tên khác) → 200 `{id: <id cũ>, duplicate:true}`, không thêm tệp/dòng mới.
- Sai loại, sai chữ ký, > 10 MB, rỗng → 400. Tên gốc chứa `..\..\x.pdf` → lưu tên hiển thị `x.pdf`, tệp vẫn ở đúng thư mục library.
- `GET /api/library?q=quyet dinh` khớp không dấu "Quyết định 12.pdf"; phân trang ≤ 100. `GET /api/library/:id/download` → đúng nội dung, tên gốc tiếng Việt; id không tồn tại/đã xóa → 404; chưa đăng nhập → 401.
- Xóa (ADMIN, 2 bước): tệp đang được N mục quy hoạch dùng → bước 1 trả 409 "Tệp đang được N mục quy hoạch sử dụng"; không dùng → xóa mềm, vào thùng rác, khôi phục được. USER xóa → 403.
- Sau "Sao lưu ngay", tệp có trong `backups\uploads\library\`. Job dọn tệp mồ côi 24 giờ **không** xóa tệp library.

**QH-US3 Lịch sử chức vụ.** Là USER, tôi muốn ghi các chức vụ nhân sự đã giữ kèm thời gian.
- Thêm `{positionId, departmentId?, fromDate, toDate?, decisionNo?}` hợp lệ → 201; `toDate < fromDate`, ngày sai định dạng, chức vụ không phải POSITION/đã ẩn → 400; nhân sự không tồn tại → 404; `version` cũ → 409. Xóa: ADMIN 2 bước (confirmText `XOA`).

**QH-US4 Tiêu chuẩn chức vụ & nguồn tiêu chí.** Là ADMIN, tôi muốn khai báo tiêu chuẩn cho từng chức vụ.
- `PUT /api/position-standards/:positionId` với `{minProItemId, minPoliticalItemId, certMode:"ANY_OF", certItemIds:[a,b], requireLowerExperience:true, minLowerYears:2}` → 200; chức vụ không có cấp bậc → 409 "Chức vụ chưa có cấp bậc".
- `certMode=ANY_OF` với 0 mục, `SPECIFIC` khác đúng 1 mục, `NONE` kèm mục → 400. Mục không thuộc danh mục của nguồn tiêu chí tương ứng, hoặc mục chuyên môn/LLCT chưa được xếp bậc → 400. `minLowerYears` < 0 hoặc > 40 → 400. USER → 403.
- Cấu hình nguồn: `PUT /api/planning/criteria-sources/:criterion` (`PRO|POLITICAL|MGMT_CERT`) `{functionId, fieldId, ranks:[{itemId, rank}]}` → 200; trường không phải `catalog` hoặc không thuộc chức năng → 400. Xóa chức năng/trường đang là nguồn tiêu chí → 409 "Đang dùng làm nguồn tiêu chuẩn quy hoạch".

**QH-US5 Quy hoạch.** Là USER, tôi muốn ghi tối đa 3 chức vụ quy hoạch cho một nhân sự.
- Thêm mục hợp lệ (Đ11) → 201, có `slot` 1–3; `GET /api/employees/:id/planning-entries` trả danh sách kèm tên chức vụ, cấp bậc, khoa/phòng, tệp library (id + tên).
- Đã có 3 mục hiệu lực → 409 `PLANNING_LIMIT` "Mỗi nhân sự tối đa 3 chức vụ quy hoạch". Hai request đồng thời thêm mục thứ 3 → đúng 1 thành công (DB bảo đảm).
- Trùng chức vụ + khoa/phòng trong cùng người → 409 `PLANNING_DUPLICATE`. Chức vụ không có cấp bậc/đã ẩn, khoa/phòng đã ẩn/xóa, năm sai (Đ11), `libraryFileId` không tồn tại/đã xóa → 400 theo trường. Nhân sự `LEFT` → 400; không tồn tại → 404. `version` cũ → 409.
- Xóa: ADMIN 2 bước (confirmText `XOA`), tệp library không bị xóa. Khôi phục từ thùng rác khi người đó đã đủ 3 mục hoặc trùng → 409.

**QH-US6 Rà soát tiêu chuẩn quy hoạch.** Là USER, tôi muốn chọn chức vụ + khoa/phòng để xem ai đạt/chưa đạt.
- Given chức vụ P (cấp 3) tại khoa D When `GET /api/appointment/review?positionId=P&departmentId=D` → 200 `{ position, department, standard, standardConfigured, qualified: { sameDepartment: [...], equivalentElsewhere: [...] }, notQualified: [...] }`, mỗi người có `staffCode`, họ tên, khoa/phòng hiện tại, mục quy hoạch liên quan, `overall` (`QUALIFIED|NOT_QUALIFIED|INSUFFICIENT_DATA`) và `criteria[]` (`PASS|FAIL|NO_DATA|NOT_REQUIRED` + lý do).
- Bộ dữ liệu test: A quy hoạch P tại D, đủ chuẩn → `qualified.sameDepartment`; B quy hoạch chức vụ khác cấp 3 tại khoa E, đủ chuẩn → `equivalentElsewhere`; C quy hoạch P tại D, bằng CĐ khi yêu cầu ĐH → `notQualified` với lý do "Trình độ chuyên môn: Cao đẳng, yêu cầu tối thiểu Đại học"; E quy hoạch P tại D, chưa có bản ghi LLCT → `notQualified`, `overall = INSUFFICIENT_DATA`, lý do "Chưa có dữ liệu Lý luận chính trị"; F quy hoạch cấp 3 tại E nhưng không đạt → không xuất hiện; G `LEFT` / nhiệm kỳ đã hết → không xuất hiện (xuất hiện khi bật `includeLeft`/`includeExpired`).
- Một người vừa thuộc nhóm 1 vừa nhóm 2 → chỉ ở nhóm 1. Không có ai → mảng rỗng, frontend hiện "Không có nhân sự quy hoạch phù hợp".
- Chức vụ không có cấp bậc → 409; id không tồn tại/đã xóa → 404; chưa khai báo tiêu chuẩn → 200 `standardConfigured=false`, mọi tiêu chí `NOT_REQUIRED`, frontend hiện cảnh báo vàng. Chưa đăng nhập → 401.
- `GET /api/appointment/review/export?…` → `ra-soat-<mã chức vụ>-<mã khoa>-YYYYMMDD.xlsx` gồm 2 sheet "Đạt tiêu chuẩn" (cột Nhóm), "Chưa đạt" (1 cột/tiêu chí + cột Lý do); giá trị bắt đầu `= + - @` ghi dạng văn bản.
- Hiệu năng theo Đ9.

---

## 2. Thiết kế dữ liệu — migration `005_planning` (thêm cuối `backend/src/db/migrations/index.ts`)

Mọi bảng mới có cột audit/xóa mềm chuẩn (`created_*`, `updated_*`, `deleted_*`) trừ khi ghi khác.

| Bảng/cột | Nội dung | Ràng buộc |
|----------|----------|-----------|
| `lookup_items.rank_level` | INTEGER NULL | CHECK `rank_level IS NULL OR rank_level BETWEEN 1 AND 20`; service: chỉ khác NULL khi `type='POSITION'` |
| `library_files` | `uuid` UNIQUE, `original_name`, `display_name?`, `mime`, `size`, `sha256` (hex 64), `search_text` (tên bỏ dấu) | UNIQUE INDEX `sha256` WHERE `deleted_at IS NULL`; index `search_text` |
| `position_history` | `employee_id`, `position_id` (lookup), `department_id?`, `from_date`, `to_date?`, `decision_no?`, `note?`, `version` | CHECK `to_date IS NULL OR to_date >= from_date`; index (`employee_id`), (`position_id`) |
| `criteria_sources` | `criterion` PK (`PRO`,`POLITICAL`,`MGMT_CERT`), `function_id`, `field_id`, `updated_*` | không xóa mềm |
| `criteria_item_ranks` | `criterion`, `catalog_item_id`, `rank_value` (1–20) | PK (`criterion`,`catalog_item_id`) |
| `position_standards` | `position_id` PK (lookup), `min_pro_item_id?`, `min_political_item_id?`, `cert_mode` (`NONE`,`ANY_OF`,`SPECIFIC`), `require_lower_experience` (0/1), `min_lower_years` (0–40), `note?`, `version` | CHECK `cert_mode`; không xóa mềm (xóa chức vụ → tiêu chuẩn bị bỏ qua) |
| `position_standard_certs` | `position_id`, `catalog_item_id` | PK cả 2 cột |
| `planning_entries` | `employee_id`, `slot` (1–3), `position_id`, `department_id`, `term_start_year`, `term_end_year`, `decision_no?`, `library_file_id?`, `version` | CHECK `slot BETWEEN 1 AND 3`, CHECK `term_end_year >= term_start_year`; **UNIQUE (`employee_id`,`slot`) WHERE `deleted_at IS NULL`** (chốt tối đa 3 ở DB, chạy được cả PostgreSQL); UNIQUE (`employee_id`,`position_id`,`department_id`) WHERE `deleted_at IS NULL`; index (`position_id`,`department_id`), (`department_id`), (`library_file_id`) |

**Tối đa 3 — 2 lớp:** service (trong transaction) đếm mục hiệu lực, tìm slot trống nhỏ nhất → 409 `PLANNING_LIMIT` nếu hết; DB dùng UNIQUE (employee, slot) + CHECK slot ≤ 3 nên request đồng thời vi phạm → ánh xạ lỗi UNIQUE thành 409 (dùng `isUniqueViolation`). Khôi phục từ thùng rác: cấp lại slot trống, không có → 409.

**Seed trong migration (idempotent, chỉ thêm nếu chưa có theo `code`):** chức năng `ly_luan_chinh_tri` (danh mục "Trình độ LLCT": `SO_CAP`, `TRUNG_CAP`, `CAO_CAP`, `CU_NHAN`; trường: Trình độ* (DM)[L], Nơi đào tạo, Năm tốt nghiệp, Số văn bằng, Tệp (file)); chức năng `chung_chi_boi_duong` (danh mục "Loại chứng chỉ": QLNN ngạch chuyên viên, QLNN ngạch chuyên viên chính, Quản lý bệnh viện, Bồi dưỡng lãnh đạo cấp phòng, Khác; trường: Loại chứng chỉ* (DM)[L], Nơi cấp, Ngày cấp, Số chứng chỉ, Tệp (file)); `criteria_sources` + `criteria_item_ranks` mặc định theo Đ2; `rank_level` mặc định theo Đ4 cho mã seed (`DIEUDUONGTRUONG`, `KYTHUATVIENTRUONG` = 1; `PHOTRUONGKHOA`, `PHOTRUONGPHONG` = 2; `TRUONGKHOA`, `TRUONGPHONG` = 3; `PHOGIAMDOC` = 4; `GIAMDOC` = 5). Đồng bộ `db/seed/functions.ts` để cài mới không tạo trùng.

---

## 3. API (tiền tố `/api`, định dạng lỗi/CSRF/cổng ghi theo PLAN 5.3)

| Method | Đường dẫn | Quyền | Mã lỗi chính |
|--------|-----------|-------|--------------|
| GET/POST/PATCH | `/lookups/POSITION[/:id]` (thêm `rankLevel`) | đọc mọi; ghi ADMIN | 400 `rankLevel` |
| GET | `/library?q=&page=&pageSize=` | mọi | — |
| POST | `/library` (multipart `file`) | mọi | 201 mới / 200 `duplicate:true`; 400 loại/cỡ/chữ ký |
| GET | `/library/:id/download` | mọi | 404 |
| PATCH | `/library/:id` `{displayName, version}` | ADMIN | 400, 404, 409 version |
| DELETE | `/library/:id` (2 bước, entity `libraryFile`) | ADMIN | 409 đang được dùng |
| GET/POST, PATCH | `/employees/:id/position-history[/:hid]` | mọi | 400, 404, 409 |
| DELETE | `/position-history/:id` (entity `positionHistory`) | ADMIN | 400 token |
| GET / PUT | `/planning/criteria-sources[/:criterion]` | đọc mọi; ghi ADMIN | 400 |
| GET / GET, PUT | `/position-standards`, `/position-standards/:positionId` | đọc mọi; ghi ADMIN | 400, 404, 409 chưa có cấp |
| GET/POST, PATCH | `/employees/:id/planning-entries[/:entryId]` | mọi | 400, 404, 409 `PLANNING_LIMIT`/`PLANNING_DUPLICATE`/version |
| GET | `/planning-entries?positionId=&departmentId=&unitId=&q=&activeOnly=&page=` | mọi | danh sách toàn bộ mục (kèm `staffCode`) |
| DELETE | `/planning-entries/:id` (entity `planningEntry`) | ADMIN | 400 token |
| GET | `/appointment/review?positionId=&departmentId=&includeExpired=&includeLeft=` | mọi | 400 thiếu tham số, 404, 409 chưa có cấp |
| GET | `/appointment/review/export?…` | mọi | như trên |

Entity mới cho khung xóa/thùng rác: `libraryFile`, `positionHistory`, `planningEntry`. Impact khi xóa chức vụ (lookup POSITION) và khoa/phòng: bổ sung "N mục quy hoạch, M dòng lịch sử chức vụ".

---

## 4. Thuật toán rà soát (`backend/src/modules/appointment/review.ts`, hàm thuần + 1 lớp nạp dữ liệu)

1. **Kiểm tra đầu vào:** P là lookup POSITION chưa xóa, có `rank_level = r` (không → 409); D là khoa/phòng chưa xóa (không → 404). `year` = năm hiện tại (giờ VN).
2. **Nạp tiêu chuẩn** S của P (không có → `standardConfigured=false`, mọi tiêu chí `NOT_REQUIRED`). Nạp `criteria_sources` + `criteria_item_ranks`.
3. **Lấy ứng viên** (1 truy vấn JOIN `planning_entries` × `lookup_items` × `employees`): mục chưa xóa; nhân sự chưa xóa và `WORKING` (trừ khi `includeLeft`); `term_end_year >= year` (trừ khi `includeExpired`); và
   - Nhóm 1: `position_id = P AND department_id = D`.
   - Nhóm 2: `rank_level = r AND department_id <> D`.
   Người có ở Nhóm 1 bị loại khỏi Nhóm 2; một người nhiều mục Nhóm 2 → 1 dòng, liệt kê các mục.
4. **Nạp dữ liệu tiêu chí theo lô** cho tập `employee_id` (chia lô ≤ 500 id): bản ghi chưa xóa của 3 chức năng nguồn (đọc giá trị trường nguồn trong `data` qua `dialect.ts`), `position_history` chưa xóa, `employees.position_id`. Không truy vấn theo từng người.
5. **Đánh giá từng tiêu chí** → `PASS | FAIL | NO_DATA | NOT_REQUIRED` + lý do:
   - **Chuyên môn / LLCT:** S không đặt mức → `NOT_REQUIRED`. Nguồn chưa cấu hình hoặc chức năng/trường nguồn đã xóa → `NO_DATA` "Chưa cấu hình nguồn dữ liệu". Người không có bản ghi nào có giá trị đã xếp bậc → `NO_DATA` "Chưa có dữ liệu …". Bậc cao nhất ≥ bậc tối thiểu → `PASS`, ngược lại `FAIL` "…: <mục cao nhất>, yêu cầu tối thiểu <mục>".
   - **Chứng chỉ quản lý:** `NONE` → `NOT_REQUIRED`. Không có bản ghi nào của chức năng chứng chỉ → `NO_DATA`. `ANY_OF`: có ≥ 1 mục trong danh sách → `PASS`; `SPECIFIC`: có đúng mục yêu cầu → `PASS`; khác → `FAIL` "Thiếu chứng chỉ: <tên>; đang có: <danh sách>".
   - **Kinh nghiệm:** tắt → `NOT_REQUIRED`. `r'` = cấp lớn nhất < r trong các chức vụ chưa xóa có cấp; không có → `NOT_REQUIRED`. Khoảng giữ chức = các dòng `position_history` có cấp ≥ r'. Nếu `min_lower_years = 0`: có khoảng nào, **hoặc** chức vụ hiện tại có cấp ≥ r' → `PASS`. Nếu > 0: tổng năm (gộp chồng lấn, `to_date` trống = hôm nay) ≥ N → `PASS`; chưa đủ nhưng chức vụ hiện tại cấp ≥ r' mà không có dòng lịch sử mở tương ứng → `NO_DATA` "Đang giữ <chức vụ> nhưng chưa có ngày bổ nhiệm"; còn lại → `FAIL` "Đã giữ cấp ≥ r' tổng <x> năm, yêu cầu <N> năm" / "Chưa giữ chức vụ cấp r'".
6. **Kết luận:** có `FAIL` → `NOT_QUALIFIED`; không có FAIL nhưng có `NO_DATA` → `INSUFFICIENT_DATA`; còn lại → `QUALIFIED`.
7. **Phân tab:** `qualified.sameDepartment` = Nhóm 1 & QUALIFIED; `qualified.equivalentElsewhere` = Nhóm 2 & QUALIFIED; `notQualified` = Nhóm 1 & (NOT_QUALIFIED | INSUFFICIENT_DATA). Nhóm 2 không đạt: không trả. Sắp xếp: họ tên (không dấu), rồi Mã CBVC.

---

## 5. Tác động lên code hiện có

| File | Thay đổi |
|------|----------|
| `backend/src/db/migrations/index.ts`, mới `005_planning.ts`; `backend/src/db/schema.ts` | migration + kiểu bảng mới, `rank_level` |
| `backend/src/lib/code-list.ts`, `backend/src/modules/lookups/{routes,specs,entity}.ts` | `rankLevel` cho POSITION (schema create/update, `toItem`, audit); impact xóa |
| `backend/src/modules/departments/entity.ts` | impact xóa gồm mục quy hoạch/lịch sử chức vụ |
| `backend/src/lib/files.ts` | thêm khu lưu `library` (đường dẫn `uploads/library/<uuid>`), hàm tính SHA-256; **không** đổi CHECK `files.kind`, job dọn tệp không đụng library |
| `backend/src/modules/functions/entity.ts` (+ fields/catalog items) | chặn xóa chức năng/trường đang là nguồn tiêu chí (409); mục danh mục có trong tiêu chuẩn → impact cảnh báo |
| `backend/src/db/seed/{functions,lookups-data,demo,large}.ts` | 2 chức năng mới, cấp bậc mặc định, dữ liệu quy hoạch mẫu |
| `backend/src/app.ts` | gắn router `library`, `position-history`, `planning`, `position-standards`, `appointment` |
| Mới: `backend/src/modules/{library,planning,position-history,position-standards,appointment}/*` | module mới |
| `frontend/src/components/layout/Sidebar.tsx`, `frontend/src/router.tsx` | nhóm menu + route mới |
| `frontend/src/pages/admin/lookups/{LookupsPage,ItemModal}.tsx`, `frontend/src/api/lookupAdmin.ts`, `frontend/src/api/lookups.ts` | cột/ô Cấp bậc |
| `frontend/src/pages/employees/{Edit,View}.tsx` | tab cố định "Chức vụ & Quy hoạch" |
| Mới: `frontend/src/api/{library,planning,positionStandards,appointment}.ts`, `frontend/src/components/ui/LibraryPicker.tsx`, `frontend/src/pages/{library,planning,appointment}/*`, `frontend/src/pages/admin/position-standards/*` | màn hình mới |
| `docs/UI-SPEC.md`, `docs/ADMIN-GUIDE.md` | mục mới (U, F) |

---

## 6. Danh sách task

Quy ước như PLAN.md mục 6: mỗi task 1 phiên; task backend kèm test Vitest + Supertest, `npm test -w backend` xanh mới đánh `[x]`; UI do `ui-ux-designer` chỉ ghi `docs/UI-SPEC.md` (song song backend); frontend chỉ bắt đầu khi task UI phụ thuộc xong. Ước lượng: S ≤ 2 giờ, M ≈ nửa ngày, L ≈ 1 ngày.

### 6.1 [BACKEND]
- [ ] QH-B01 — Migration `005_planning`, kiểu Kysely, seed chức năng/cấu hình mặc định
  Phụ thuộc: — | Agent: coder | File: `backend/src/db/migrations/{005_planning,index}.ts`, `backend/src/db/schema.ts`, `backend/src/db/seed/{functions,lookups-data}.ts`, `backend/tests/planning-migration.test.ts` | Ước lượng: M
  Xong khi: bảng/index/CHECK mục 2 tồn tại; chèn trực tiếp slot 4 hoặc 2 dòng cùng (employee, slot) chưa xóa → lỗi DB, 1 dòng đã xóa mềm thì được; migration chạy 2 lần không lỗi; DB cũ (có dữ liệu B18) sau migrate có 2 chức năng mới, cấp bậc mặc định, nguồn tiêu chí + bậc mặc định; cài mới (seed base) không tạo trùng chức năng.
- [ ] QH-B02 — Cấp bậc chức vụ trên API danh mục
  Phụ thuộc: QH-B01 | Agent: coder | File: `backend/src/lib/code-list.ts`, `backend/src/modules/lookups/{routes,specs,entity}.ts`, `backend/src/modules/departments/entity.ts`, `backend/tests/lookups-rank.test.ts` | Ước lượng: S
  Xong khi: test QH-US1 (200, 400 ngoài khoảng/sai type, null, 403, audit có `rankLevel`); các loại danh mục khác không đổi hành vi (test cũ xanh); impact xóa chức vụ/khoa phòng có số mục quy hoạch.
- [ ] QH-B03 — Thư viện tệp
  Phụ thuộc: QH-B01 | Agent: coder | File: `backend/src/lib/files.ts`, `backend/src/modules/library/{routes,service,entity}.ts`, `backend/src/app.ts`, `backend/tests/library.test.ts` | Ước lượng: M
  Xong khi: test QH-US2: 201/200 `duplicate`, 400 loại/cỡ/chữ ký/rỗng, tên gốc có `..\` vẫn lưu trong `uploads/library`, không route nào nhận đường dẫn; tìm không dấu + phân trang; 404/401; xóa 2 bước 409 khi đang dùng, xóa mềm/khôi phục; `cleanupTemporaryFiles` không xóa tệp library; sao lưu chép `uploads/library`.
- [ ] QH-B04 — Nguồn tiêu chí & chặn xóa nguồn
  Phụ thuộc: QH-B01 | Agent: coder | File: `backend/src/modules/planning/criteria.ts`, `backend/src/modules/planning/routes.ts`, `backend/src/modules/functions/entity.ts`, `backend/tests/criteria-sources.test.ts` | Ước lượng: S
  Xong khi: GET trả 3 nguồn kèm tên chức năng/trường/mục + bậc; PUT hợp lệ 200 + audit; trường không phải catalog/không thuộc chức năng/mục không thuộc danh mục → 400; USER PUT 403; xóa chức năng/trường đang là nguồn → 409.
- [ ] QH-B05 — Lịch sử chức vụ (theo Đ1-B; bỏ nếu Thuyen chọn Đ1-A)
  Phụ thuộc: QH-B01 | Agent: coder | File: `backend/src/modules/position-history/{routes,service,entity}.ts`, `backend/src/app.ts`, `backend/tests/position-history.test.ts` | Ước lượng: S
  Xong khi: test QH-US3 (201, 400 ngày/chức vụ, 404, 409 version, xóa 2 bước ADMIN, USER xóa 403, audit có `employee_id`).
- [ ] QH-B06 — Tiêu chuẩn chức vụ
  Phụ thuộc: QH-B02, QH-B04 | Agent: coder | File: `backend/src/modules/position-standards/{routes,service,schemas}.ts`, `backend/src/app.ts`, `backend/tests/position-standards.test.ts` | Ước lượng: S
  Xong khi: test QH-US4 phần tiêu chuẩn (200, 409 chưa có cấp, 400 từng quy tắc cert/mục chưa xếp bậc/số năm, 403, audit); GET danh sách trả mọi chức vụ có cấp kèm cờ đã khai báo.
- [ ] QH-B07 — Quy hoạch: CRUD, tối đa 3, danh sách toàn bộ
  Phụ thuộc: QH-B02, QH-B03 | Agent: coder | File: `backend/src/modules/planning/{entries-routes,entries-service,entity,schemas}.ts`, `backend/src/app.ts`, `backend/tests/planning-entries.test.ts` | Ước lượng: M
  Xong khi: test QH-US5 đầy đủ (201 + slot, 409 `PLANNING_LIMIT`, 2 request đồng thời → 1 thành công, 409 trùng, 400 từng trường, LEFT 400, 404, 409 version, xóa 2 bước không xóa tệp, khôi phục 409 khi đủ 3); `GET /planning-entries` lọc + phân trang + `staffCode`; write gate đóng → 503.
- [ ] QH-B08 — Thuật toán & API rà soát
  Phụ thuộc: QH-B04, QH-B05, QH-B06, QH-B07; **trả lời Đ1, Đ4** | Agent: coder | File: `backend/src/modules/appointment/{review,loader,routes}.ts`, `backend/src/db/dialect.ts` (nếu cần hàm đọc JSON), `backend/src/app.ts`, `backend/tests/appointment-review.test.ts` | Ước lượng: L
  Xong khi: test đơn vị hàm thuần cho từng tiêu chí × 4 trạng thái (gồm gộp khoảng chồng lấn, cấp liền kề có khoảng trống, chức vụ thấp nhất, nguồn đã xóa); test API theo bộ dữ liệu A–G ở QH-US6; 409/404/400/401; `standardConfigured=false`.
- [ ] QH-B09 — Xuất Excel kết quả rà soát
  Phụ thuộc: QH-B08 | Agent: coder | File: `backend/src/modules/appointment/export.ts`, `backend/src/modules/appointment/routes.ts`, `backend/tests/appointment-export.test.ts` | Ước lượng: S
  Xong khi: tệp đúng tên, 2 sheet, cột theo QH-US6, ô `=`/`+`/`-`/`@` là văn bản, kết quả rỗng chỉ có tiêu đề.
- [ ] QH-B10 — Dữ liệu mẫu & đo hiệu năng
  Phụ thuộc: QH-B09 | Agent: coder | File: `backend/src/db/seed/{demo,large}.ts`, `backend/tests/perf/planning-review.ts` | Ước lượng: S
  Xong khi: `seed:demo` có ~20 mục quy hoạch + tiêu chuẩn mẫu; `seed:large` có ~6.000 mục; rà soát p95 ≤ 500 ms (30 phiên autocannon), xuất ≤ 3 s; toàn bộ `npm test -w backend` xanh.

### 6.2 [UI-DESIGN] (ui-ux-designer → bổ sung `docs/UI-SPEC.md` mục mới "Quy hoạch – Bổ nhiệm")
- [ ] QH-U01 — Cấp bậc trong Danh mục chức vụ, trang Tiêu chuẩn chức vụ, Cấu hình nguồn tiêu chí (ADMIN)
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: S
  Xong khi: wireframe + trạng thái (rỗng/lỗi/tải) cho cột "Cấp bậc" ở `/admin/lookups` (chỉ khi nhóm Chức vụ), `/admin/position-standards` (bảng chức vụ theo cấp, panel khai báo, 3 radio chứng chỉ + chọn nhiều/chọn 1), tab "Nguồn tiêu chí" (kéo/nhập bậc); microcopy lỗi 400/409.
- [ ] QH-U02 — Thư viện tệp, hộp chọn LibraryPicker, tab "Chức vụ & Quy hoạch" trên hồ sơ, trang `/planning`
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: M
  Xong khi: LibraryPicker 2 tab ("Chọn từ thư viện" mặc định, "Tải tệp mới"), thông báo trùng; trang `/library`; tab hồ sơ gồm chức vụ hiện tại, bảng lịch sử chức vụ, bảng quy hoạch (đếm "2/3", nút Thêm tắt khi đủ 3 kèm giải thích); modal mục quy hoạch; trang `/planning` (lọc + thêm theo Mã CBVC); xóa 2 bước cho ADMIN.
- [ ] QH-U03 — Màn hình Rà soát tiêu chuẩn quy hoạch + nhóm menu
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: S
  Xong khi: sidebar nhóm "QUY HOẠCH – BỔ NHIỆM" (Quy hoạch, Rà soát tiêu chuẩn, Thư viện tệp) và vị trí chừa cho nhánh 2; trang `/appointment/review`: chọn chức vụ (hiện cấp) + khoa/phòng, 2 ô tùy chọn, nút "Rà soát", "Xuất Excel"; tab 1 có 2 nhóm có tiêu đề + số lượng; tab 2 bảng có cột từng tiêu chí (biểu tượng + chữ Đạt/Không đạt/Chưa đủ dữ liệu/Không yêu cầu, không chỉ dựa màu) + lý do; cảnh báo chưa khai báo tiêu chuẩn.

### 6.3 [FRONTEND]
- [ ] QH-F01 — API client, kiểu, route, nhóm menu
  Phụ thuộc: QH-U03, QH-B01 | Agent: coder | File: `frontend/src/api/{library,planning,positionStandards,appointment}.ts`, `frontend/src/router.tsx`, `frontend/src/components/layout/Sidebar.tsx` | Ước lượng: S
  Xong khi: route `/planning`, `/appointment/review`, `/library`, `/admin/position-standards` (guard ADMIN) mở được trang khung; sidebar test: USER thấy nhóm mới, không thấy mục ADMIN.
- [ ] QH-F02 — Cấp bậc trong Danh mục chức vụ
  Phụ thuộc: QH-U01, QH-B02 | Agent: coder | File: `frontend/src/pages/admin/lookups/{LookupsPage,ItemModal}.tsx`, `frontend/src/api/lookupAdmin.ts`, `frontend/src/pages/admin/lookups/lookups.test.tsx` | Ước lượng: S
  Xong khi: cột + ô số "Cấp bậc" chỉ ở nhóm Chức vụ; lỗi 400 hiện dưới ô; nhóm khác không đổi.
- [ ] QH-F03 — Trang Thư viện & LibraryPicker
  Phụ thuộc: QH-U02, QH-B03, QH-F01 | Agent: coder | File: `frontend/src/components/ui/LibraryPicker.tsx`, `frontend/src/pages/library/LibraryPage.tsx`, test kèm | Ước lượng: M
  Xong khi: tìm không dấu, chọn tệp có sẵn trả `libraryFileId`; tải tệp mới → chọn luôn; trùng → thông báo + chọn tệp cũ; kiểm tra loại/cỡ phía client; ADMIN đổi tên/xóa 2 bước.
- [ ] QH-F04 — Tab "Chức vụ & Quy hoạch" trên hồ sơ
  Phụ thuộc: QH-U02, QH-B05, QH-B07, QH-F03 | Agent: coder | File: `frontend/src/pages/employees/{Edit,View}.tsx`, mới `frontend/src/pages/employees/planning/{PlanningTab,PlanningEntryModal,PositionHistoryTable}.tsx`, test kèm | Ước lượng: M
  Xong khi: thêm/sửa mục quy hoạch, nút Thêm tắt khi 3/3; lỗi 409/400 hiện đúng chỗ; xung đột version dùng `VersionConflictDialog`; lịch sử chức vụ thêm/sửa; trang xem chỉ đọc; mở tệp library qua link tải.
- [ ] QH-F05 — Trang danh sách Quy hoạch `/planning`
  Phụ thuộc: QH-F04 | Agent: coder | File: `frontend/src/pages/planning/PlanningListPage.tsx`, test kèm | Ước lượng: S
  Xong khi: lọc đơn vị/khoa/chức vụ/còn hiệu lực, phân trang, thêm mục bằng Mã CBVC (dùng lại modal), bộ lọc trên URL; rỗng/lỗi theo mẫu.
- [ ] QH-F06 — Tiêu chuẩn chức vụ & Nguồn tiêu chí (ADMIN)
  Phụ thuộc: QH-U01, QH-B04, QH-B06, QH-F01 | Agent: coder | File: `frontend/src/pages/admin/position-standards/{PositionStandardsPage,StandardForm,CriteriaSourcesTab}.tsx`, test kèm | Ước lượng: M
  Xong khi: khai báo đủ 4 tiêu chí, radio chứng chỉ bật đúng kiểu chọn (nhiều/1), mục chưa xếp bậc không chọn được; lưu 200 hiện toast; USER vào → `/403`.
- [ ] QH-F07 — Trang Rà soát tiêu chuẩn quy hoạch
  Phụ thuộc: QH-U03, QH-B09, QH-F01 | Agent: coder | File: `frontend/src/pages/appointment/{ReviewPage,ReviewTable,CriteriaCell}.tsx`, test kèm | Ước lượng: M
  Xong khi: chọn chức vụ (chỉ chức vụ có cấp) + khoa/phòng → 2 tab đúng dữ liệu mock A–G; tham số trên URL; xuất Excel tải tệp; cảnh báo `standardConfigured=false`; rỗng/lỗi mạng có nút thử lại; mã CBVC mở hồ sơ.
- [ ] QH-F08 — Hướng dẫn ADMIN, E2E smoke, kiểm thử cuối
  Phụ thuộc: QH-F02, QH-F05, QH-F06, QH-F07, QH-B10 | Agent: coder | File: `docs/ADMIN-GUIDE.md`, `frontend/e2e/planning.spec.ts` (theo cấu trúc Playwright hiện có) | Ước lượng: S
  Xong khi: ADMIN-GUIDE có mục cấp bậc, tiêu chuẩn, nguồn tiêu chí, thư viện, quy hoạch, rà soát; E2E: ADMIN đặt cấp + tiêu chuẩn → USER thêm quy hoạch kèm tệp library → rà soát thấy người đó ở tab đúng; `npm test` cả 2 workspace + ESLint sạch.

### 6.4 Thứ tự & phụ thuộc
QH-B01 → (QH-B02, QH-B03, QH-B04, QH-B05 song song) → QH-B06, QH-B07 → QH-B08 → QH-B09 → QH-B10. QH-U01–U03 song song backend. Frontend: QH-F01 → QH-F02, QH-F03 → QH-F04 → QH-F05; QH-F06; QH-F07 → QH-F08. Không có phụ thuộc vòng.

### 6.5 Ánh xạ story → task
QH-US1: B01, B02, U01, F02 · QH-US2: B03, U02, F03 · QH-US3: B05, U02, F04 · QH-US4: B04, B06, U01, F06 · QH-US5: B01, B07, U02, F04, F05 · QH-US6: B08, B09, B10, U03, F07, F08.

---

## 7. Test chính (tester ghi `docs/REVIEW.md`)
1. Tối đa 3: tuần tự và đồng thời; khôi phục từ thùng rác khi đủ 3.
2. Rà soát: ma trận 4 tiêu chí × 4 trạng thái; bộ A–G; người ở cả 2 nhóm; LEFT/hết nhiệm kỳ với 2 cờ; "Chưa đủ dữ liệu" không bị gộp vào "Không đạt".
3. Kinh nghiệm: khoảng chồng lấn, `to_date` trống, cấp liền kề có khoảng trống, chức vụ thấp nhất, chỉ có chức vụ hiện tại.
4. Library: trùng SHA-256, path traversal trong tên, sai chữ ký, > 10 MB, chặn xóa khi đang dùng, không bị job dọn 24 giờ, có trong bản sao lưu.
5. Phân quyền: USER 403 trên mọi API cấu hình/xóa; 401 khi chưa đăng nhập; thiếu header CSRF 403; cổng ghi đóng → 503.
6. Toàn vẹn: xóa chức năng/trường nguồn → 409; ẩn chức vụ/khoa → mục cũ vẫn hiện tên; audit đủ CREATE/UPDATE/DELETE/RESTORE.
7. Hiệu năng theo Đ9; hồi quy toàn bộ test cũ (đặc biệt lookups, nhập Excel, sao lưu/khôi phục).

## 8. Rủi ro
| Rủi ro | Ảnh hưởng | Giảm thiểu |
|--------|-----------|-----------|
| Hiểu sai chiều cấp bậc / "ĐDT" (Đ4) | Rà soát sai toàn bộ | Hỏi trước QH-B08; so sánh gói 1 hàm. |
| Dữ liệu LLCT/chứng chỉ/lịch sử chức vụ chưa được nhập | Đa số "Chưa đủ dữ liệu" | Trạng thái riêng + lý do; dùng nhập Excel chức năng động có sẵn cho LLCT/chứng chỉ; hướng dẫn trong ADMIN-GUIDE. |
| ADMIN sửa/xóa danh mục nguồn (Loại bằng…) | Tiêu chí sai/mất | Chặn xóa nguồn (409); mục danh mục không xóa cứng; `NO_DATA` khi nguồn hỏng. |
| Người dùng mong thả tệp thẳng vào thư mục library | Không thấy tệp trên giao diện | Nêu rõ ở 1.3 và ADMIN-GUIDE; công cụ quét thư mục để giai đoạn sau. |
| Khôi phục bản sao lưu DB không kéo theo tệp library mới hơn | Mục quy hoạch trỏ tệp không còn / tệp thừa | Sao lưu đã chép `uploads` (chỉ thêm); tải tệp mất → 404 "Tệp không còn trên máy chủ" như hiện có. |
| Đọc JSON `data` của chức năng động khi rà soát | Chậm/khó chuyển PostgreSQL | Nạp theo lô, phân tích trong bộ nhớ; hàm đặc thù đặt trong `dialect.ts`. |
| Thêm migration trên DB đang chạy | Lỗi nâng cấp | Đã có cơ chế sao lưu trước migrate (`migrate-safely.ts`); test migrate DB có dữ liệu. |
