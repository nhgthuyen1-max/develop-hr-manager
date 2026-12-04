# Kế hoạch tính năng — Cấp bậc chức vụ, Quy hoạch, Rà soát tiêu chuẩn quy hoạch

> Phiên bản 1.1 — 2026-12-04 — Người lập: planner. Trạng thái: **đã duyệt** (Thuyen), Đ1 và Đ4 đã chốt.
> Thay đổi 1.1 so với 1.0: (1) **Đ4 chốt** — cấp 1 thấp nhất. (2) **Đ1 đổi** — bỏ bảng `position_history` (bỏ QH-US3, API `/position-history`, bảng lịch sử trên hồ sơ); kinh nghiệm tính từ chức năng động có sẵn **"Quá trình công tác"** qua cấu hình "nguồn kinh nghiệm" + khớp chức vụ văn bản tự do với danh mục (tên/mã/**tên gọi khác**) + danh sách dòng chưa nhận diện. Đánh lại số story và task (chưa task nào bắt đầu). Thêm mục 0.2 "Giả định cần Thuyen xem lại".
> Bổ sung cho `docs/PLAN.md` (v3.2), **không thay thế**. Quy ước chung (API, lỗi, audit, xóa 2 bước, cổng ghi, Mã CBVC, ADMIN/USER) theo PLAN.md mục 4–5. Task đánh số riêng `QH-B..`, `QH-U..`, `QH-F..`.

---

## 0. Quyết định & điểm cần làm rõ

### 0.1 Đã chốt / đang dùng khuyến nghị

| # | Chủ đề | Quyết định |
|---|--------|-----------|
| **Đ4** | Cấp bậc, "ĐDT" — **ĐÃ CHỐT** | ĐDT = Điều dưỡng trưởng. **Cấp 1 thấp nhất**, số lớn hơn = cao hơn: ĐDT/KTV trưởng = 1, Phó trưởng khoa/phòng = 2, Trưởng khoa/phòng = 3, Phó giám đốc = 4, Giám đốc = 5. Nhiều chức vụ chung 1 cấp. Chức vụ không có cấp (vd "Nhân viên") không phải chức vụ lãnh đạo: không chọn làm chức vụ quy hoạch, không tính kinh nghiệm. Cấp 1–20, áp dụng chung mọi loại khoa/phòng. So sánh cấp gói trong 1 hàm `isLowerRank()`. |
| **Đ1** | Kinh nghiệm cấp liền kề — **ĐÃ CHỐT** | **Không** tạo bảng lịch sử chức vụ. Nguồn = chức năng động **"Quá trình công tác"** (`qua_trinh_cong_tac`: `tu_ngay`, `den_ngay`, `chuc_vu` văn bản tự do, `loai`, …) qua cấu hình "nguồn kinh nghiệm" (ADMIN sửa ánh xạ trường). `chuc_vu` được chuẩn hóa rồi khớp **chính xác** với tên/mã/tên gọi khác của chức vụ (mục 4.1). "Liền kề" = cấp thấp hơn gần nhất đang có trong danh mục (r'); giữ chức vụ cấp ≥ r' đều tính. Số năm tối thiểu mặc định 0 (chỉ cần đã/đang giữ), ADMIN đặt theo từng chức vụ. Chức vụ thấp nhất → "không yêu cầu". Chi tiết mục 4.2. |
| Đ2 | Nguồn trình độ chuyên môn / LLCT / chứng chỉ | `EDUCATION_LEVEL` là trình độ **văn hóa** → không dùng. Chuyên môn = `trinh_do_chuyen_mon.loai_bang`. **Tạo sẵn 2 chức năng động mới** "Lý luận chính trị" (`ly_luan_chinh_tri`) và "Chứng chỉ bồi dưỡng" (`chung_chi_boi_duong`). Thứ bậc mặc định (ADMIN sửa): TRUNGCAP 1 < CAODANG 2 < DAIHOC 3 < CKI = THS 4 < CKII = TS 5 (CHUNGCHI không xếp bậc); LLCT SO_CAP 1 < TRUNG_CAP 2 < CAO_CAP = CU_NHAN 3. Đạt khi bậc cao nhất trong các bản ghi chưa xóa ≥ bậc tối thiểu. Chứng chỉ so khớp theo mục. |
| Đ3 | "Cấp bậc tương đương" | Cùng số cấp, tại mọi khoa/phòng **khác** (kể cả chính chức vụ đó). Không phân biệt khoa/phòng. Chức vụ khác cùng cấp tại chính khoa/phòng đang xét không thuộc nhóm nào. |
| Đ5 | Thư mục library | `DATA_DIR\uploads\library\` (sao lưu tự động đã chép theo). Tên tệp UUID, tên gốc trong DB — **không thả tệp trực tiếp bằng Explorer**. Hộp chọn mở tab "Thư viện" trước (tìm không dấu); tải mới → SHA-256 trùng thì dùng tệp cũ. Client chỉ gửi `libraryFileId`; ghi cờ `wx`; kiểm tra đuôi + chữ ký; PDF/DOC/DOCX/XLS/XLSX/JPG/PNG ≤ 10 MB (dùng lại `lib/files.ts`). USER: xem/tìm/tải lên/tải xuống; ADMIN: đổi tên hiển thị, xóa 2 bước (xóa mềm). Tệp đang dùng → 409. Xóa mục quy hoạch không xóa tệp. Không xóa vật lý. |
| Đ6 | Quyền | Quy hoạch: USER + ADMIN thêm/sửa, ADMIN xóa. Rà soát, xuất Excel, xem danh sách dòng chưa nhận diện: mọi vai trò. Cấp bậc, tên gọi khác, tiêu chuẩn, nguồn tiêu chí: ADMIN. |
| Đ7 | Phạm vi rà soát | Loại nhân sự `LEFT`/đã xóa và mục có năm kết thúc < năm hiện tại (2 ô bật lại). Nhiệm kỳ tương lai có tính. Trùng chức vụ + khoa/phòng trong cùng người → 409; cùng chức vụ khác khoa/phòng → cho phép. Không thêm quy hoạch cho người `LEFT`. |
| Đ8 | Tiêu chuẩn | 1 bộ / chức vụ chung. Danh mục chứng chỉ = danh mục "Loại chứng chỉ" của chức năng "Chứng chỉ bồi dưỡng". Ba chế độ: Không yêu cầu / Chỉ cần 1 trong các chứng chỉ / Phải có 1 chứng chỉ nhất định. Không xét hạn chứng chỉ. |
| Đ9 | Hiệu năng | ~3.000 nhân sự, ≤ 9.000 mục quy hoạch, ~30.000 dòng Quá trình công tác: rà soát p95 ≤ 500 ms; danh sách dòng chưa nhận diện ≤ 1 s; xuất Excel ≤ 3 s. |
| Đ10 | Audit / xóa / Excel | Audit mọi thao tác ghi; xóa 2 bước + thùng rác; xuất Excel kết quả rà soát. Chưa nhập Excel mục quy hoạch. |
| Đ11 | Trường mục quy hoạch | Bắt buộc: chức vụ, khoa/phòng, năm bắt đầu, năm kết thúc. Tùy chọn: Số QĐ (≤ 50 ký tự), tệp. Năm 2000–2100, kết thúc ≥ bắt đầu, nhiệm kỳ ≤ 10 năm. |
| Đ12 | Menu | Không có menu "Quản lý" → nhóm sidebar mới **"QUY HOẠCH – BỔ NHIỆM"**; trang cấu hình trong "QUẢN TRỊ". |

### 0.2 Giả định cần Thuyen xem lại (đang áp dụng, đổi được bằng cấu hình hoặc sửa nhỏ)
- **G1** Dòng Quá trình công tác có `loai` = "Nghỉ việc" (mã `NGHIVIEC`) bị loại; mọi loại khác (Tuyển dụng, Điều động, Bổ nhiệm, Biệt phái, Luân chuyển, Chuyển công tác) đều tính nếu chức vụ khớp. Danh sách loại bị loại do ADMIN cấu hình.
- **G2** Không xét `noi_cong_tac`: giữ chức vụ ở bất kỳ khoa/phòng/đơn vị nào (kể cả ngoài đơn vị) đều tính kinh nghiệm.
- **G3** Chỉ khớp **chính xác** sau chuẩn hóa, không khớp gần đúng ("Trưởng khoa Nội" ≠ "Trưởng khoa" → phải khai báo tên gọi khác hoặc sửa dữ liệu).
- **G4** `chuc_vu` trống → dòng không phải giữ chức vụ: bỏ qua, **không** tính là "chưa nhận diện".
- **G5** Đang giữ chức vụ cấp ≥ r' (`employees.position_id`) và số năm tối thiểu = 0 → đạt, kể cả khi chưa có dòng Quá trình công tác.
- **G6** `den_ngay < tu_ngay`, thiếu `tu_ngay`, hoặc `tu_ngay` ở tương lai → dòng bị bỏ qua và tính vào cảnh báo dữ liệu lỗi.
- **G7** Một năm = 365,25 ngày; hiển thị 1 chữ số thập phân.

---

## 1. Tóm tắt yêu cầu

**Mục tiêu.** Cán bộ TCCB (USER/ADMIN) lưu tối đa 3 chức vụ quy hoạch / nhân sự, kèm quyết định lấy từ thư viện tệp; khi chuẩn bị bổ nhiệm 1 chức vụ tại 1 khoa/phòng, xem trong ≤ 1 s ai đạt/chưa đạt, chưa đạt vì tiêu chí nào, và xuất Excel.

### 1.1 Trong phạm vi
1. Trường **cấp bậc** cho danh mục Chức vụ + **tên gọi khác** (alias) của chức vụ.
2. **Tiêu chuẩn chức vụ** (ADMIN): chuyên môn tối thiểu, LLCT tối thiểu, chứng chỉ quản lý (3 chế độ), kinh nghiệm cấp liền kề (bật/tắt + số năm).
3. **Cấu hình nguồn tiêu chí** (ADMIN): chuyên môn, LLCT, chứng chỉ (chức năng + trường danh mục + xếp bậc) và **nguồn kinh nghiệm** (chức năng + ánh xạ trường từ ngày/đến ngày/chức vụ/loại + loại bị loại). Seed 2 chức năng mới và cấu hình mặc định.
4. **Nhận diện chức vụ** trong Quá trình công tác + màn hình **"Chức vụ chưa nhận diện"**.
5. **Thư viện tệp** + hộp chọn tệp ưu tiên tệp có sẵn.
6. **Quy hoạch**: tối đa 3 mục/người; thêm/sửa trên hồ sơ và trang danh sách; xóa 2 bước.
7. **Bổ nhiệm › Rà soát tiêu chuẩn quy hoạch**: 2 tab, lý do từng tiêu chí, cảnh báo dòng chưa nhận diện, xuất Excel.

### 1.2 Ngoài phạm vi
- **Nhánh 2 của Bổ nhiệm** (chỉ chừa route `/appointment/*`, API `/api/appointment/*`; không hiện trên menu).
- Bảng lịch sử chức vụ riêng; khớp gần đúng/tự đoán chức vụ; đổi kiểu trường `chuc_vu` (xem 4.3 — đề xuất tương lai).
- Tiêu chuẩn khác (tuổi, sức khỏe, xếp loại, chuyên ngành, ngoại ngữ, tin học, hạn chứng chỉ); tiêu chuẩn theo khoa/phòng.
- Nhập Excel mục quy hoạch; quét tệp thả vào thư mục library; thư mục con, phân quyền theo tệp, xóa vật lý, xem trước tệp.
- Phê duyệt quy hoạch, in theo mẫu, nhắc hết nhiệm kỳ; phân biệt khoa/phòng.

### 1.3 Điều chỉnh so với ý gốc (và lý do)
| Ý gốc | Điều chỉnh | Lý do |
|-------|-----------|-------|
| "ĐDT cấp 1 … tăng dần" | Cấp 1 = thấp nhất (đã chốt Đ4). | Khớp thứ tự ĐDT < Phó < Trưởng. |
| Kinh nghiệm giữ chức vụ thấp hơn | Lấy từ "Quá trình công tác" có sẵn; `chuc_vu` văn bản tự do được khớp với danh mục qua tên/mã/tên gọi khác; dòng không khớp → không tính, có cảnh báo + danh sách để sửa. | Tận dụng dữ liệu đã nhập, không thêm màn hình nhập mới (Thuyen chốt). Văn bản tự do không bảo đảm khớp nên cần alias và danh sách đối soát. |
| Tiêu chuẩn trình độ, LLCT, chứng chỉ | So với dữ liệu chức năng động qua cấu hình nguồn + xếp bậc. | Dữ liệu nằm ở chức năng động; ADMIN có thể đổi danh mục/trường. |
| Thư mục library để mở tệp | Tệp tên UUID trong `uploads\library\`, mở qua API có đăng nhập, chọn bằng id. Thư mục **chưa tồn tại** — tạo mới. | Giữ mô hình bảo mật và sao lưu hiện có. |
| Kết quả 2 nhóm | Thêm trạng thái **"Chưa đủ dữ liệu"** khác "Không đạt", hiện ở tab "Chưa đạt" với nhãn riêng. | Tránh kết luận sai khi thiếu dữ liệu hoặc chức vụ chưa nhận diện. |
| Menu "Quản lý" | Nhóm menu mới "QUY HOẠCH – BỔ NHIỆM". | Không có menu "Quản lý". |

### 1.4 User stories & tiêu chí nghiệm thu

**QH-US1 Cấp bậc chức vụ.** Là ADMIN, tôi muốn gán cấp bậc cho chức vụ.
- `PATCH /api/lookups/POSITION/:id {rankLevel: 3}` → 200; GET trả `rankLevel`; audit `UPDATE` có `rankLevel`.
- Ngoài 1–20/không nguyên → 400; `rankLevel` cho type khác POSITION → 400; `null` → bỏ cấp (200). USER → 403.
- Migration trên DB cũ: chức vụ seed nhận cấp mặc định Đ4 nếu mã khớp và chưa có cấp.

**QH-US2 Thư viện tệp.** Là USER, tôi muốn tải lên/tìm/tải xuống tệp dùng chung.
- PDF hợp lệ ≤ 10 MB → 201 `{id, originalName, size, duplicate:false}`, tệp ở `uploads\library\<uuid>`; cùng nội dung tên khác → 200 `{id cũ, duplicate:true}`, không thêm dòng/tệp.
- Sai loại/chữ ký, > 10 MB, rỗng → 400. Tên `..\..\x.pdf` → tên hiển thị `x.pdf`, tệp vẫn trong thư mục library.
- `GET /api/library?q=quyet dinh` khớp "Quyết định 12.pdf"; phân trang ≤ 100. Tải xuống đúng nội dung, tên tiếng Việt; không có/đã xóa → 404; chưa đăng nhập → 401.
- ADMIN xóa 2 bước: đang được N mục dùng → 409 "Tệp đang được N mục quy hoạch sử dụng"; không dùng → xóa mềm, khôi phục được. USER → 403.
- "Sao lưu ngay" → có `backups\uploads\library\…`; job dọn tệp 24 giờ không xóa tệp library.

**QH-US3 Tiêu chuẩn chức vụ & nguồn tiêu chí.** Là ADMIN, tôi muốn khai báo tiêu chuẩn và nơi lấy dữ liệu.
- `PUT /api/position-standards/:positionId {minProItemId, minPoliticalItemId, certMode:"ANY_OF", certItemIds:[a,b], requireLowerExperience:true, minLowerYears:2}` → 200; chức vụ không có cấp → 409.
- `ANY_OF` 0 mục, `SPECIFIC` khác 1 mục, `NONE` kèm mục → 400; mục không thuộc danh mục nguồn / chưa xếp bậc → 400; `minLowerYears` ngoài 0–40 → 400. USER → 403.
- `PUT /api/planning/criteria-sources/PRO|POLITICAL|MGMT_CERT {functionId, fieldId, ranks}` → 200; trường không phải `catalog`/không thuộc chức năng → 400.
- `PUT /api/planning/criteria-sources/EXPERIENCE {functionId, fieldMap:{fromFieldId, toFieldId, positionFieldId, typeFieldId?, excludedTypeItemIds[]}}` → 200; `from`/`to` không phải `date`, `position` không phải `text`, `type` không phải `catalog`, mục loại không thuộc danh mục của `type`, trường không thuộc chức năng → 400.
- Xóa chức năng/trường đang là nguồn tiêu chí (kể cả nguồn kinh nghiệm) → 409 "Đang dùng làm nguồn tiêu chuẩn quy hoạch".

**QH-US4 Quy hoạch.** Là USER, tôi muốn ghi tối đa 3 chức vụ quy hoạch cho một nhân sự.
- Mục hợp lệ (Đ11) → 201 có `slot` 1–3; GET trả kèm tên/cấp chức vụ, khoa/phòng, tệp library (id + tên).
- Đủ 3 → 409 `PLANNING_LIMIT`; 2 request đồng thời thêm mục thứ 3 → đúng 1 thành công. Trùng chức vụ + khoa/phòng → 409 `PLANNING_DUPLICATE`.
- Chức vụ không có cấp/đã ẩn, khoa/phòng ẩn/xóa, năm sai, `libraryFileId` không hợp lệ → 400 theo trường; nhân sự `LEFT` → 400; không tồn tại → 404; `version` cũ → 409.
- ADMIN xóa 2 bước (`XOA`), tệp không bị xóa; khôi phục khi đã đủ 3 hoặc trùng → 409.

**QH-US5 Nhận diện chức vụ trong Quá trình công tác.** Là ADMIN/USER, tôi muốn biết dòng nào chưa nhận diện được chức vụ và sửa được.
- Chức vụ "Trưởng khoa" (mã `TRUONGKHOA`): dòng `chuc_vu` = "  TRƯỞNG   khoa " hoặc "truongkhoa" → khớp; "Trưởng khoa Nội" → chưa nhận diện.
- ADMIN `POST /api/lookups/POSITION/:id/aliases {alias:"Trưởng khoa Nội"}` → 201, dòng trên khớp ngay ở lần rà soát sau. Alias trùng (sau chuẩn hóa) với alias/tên/mã của chức vụ **khác** → 409; rỗng/> 200 ký tự → 400; USER → 403. Xóa alias: ADMIN 2 bước (confirmText = alias).
- Chuỗi khớp nhiều chức vụ (vd 2 chức vụ trùng tên) → coi là chưa nhận diện, lý do "Trùng nhiều chức vụ".
- `GET /api/planning/work-history/unmatched?view=text` → nhóm theo chuỗi đã chuẩn hóa: `{text, sample, rowCount, employeeCount}`; `view=row&text=…|employeeId=…` → từng dòng `{staffCode, fullName, employeeId, recordId, chucVu, tuNgay, denNgay, reason}`; phân trang ≤ 100; chỉ nhân sự chưa xóa; dòng `chuc_vu` trống không có. Nguồn chưa cấu hình → 409 "Chưa cấu hình nguồn kinh nghiệm". Chưa đăng nhập → 401.

**QH-US6 Rà soát tiêu chuẩn quy hoạch.** Là USER, tôi muốn chọn chức vụ + khoa/phòng để xem ai đạt/chưa đạt.
- `GET /api/appointment/review?positionId=P&departmentId=D` → 200 `{position, department, standard, standardConfigured, qualified:{sameDepartment, equivalentElsewhere}, notQualified, warnings:{unmatchedRows, invalidRows}}`; mỗi người: `staffCode`, họ tên, khoa/phòng hiện tại, mục quy hoạch liên quan, `overall` (`QUALIFIED|NOT_QUALIFIED|INSUFFICIENT_DATA`), `criteria[]` (`PASS|FAIL|NO_DATA|NOT_REQUIRED` + lý do + `warnings[]`).
- Bộ test: A (P tại D, đủ chuẩn) → `sameDepartment`; B (chức vụ khác cấp 3 tại E, đủ chuẩn) → `equivalentElsewhere`; C (P tại D, CĐ khi yêu cầu ĐH) → `notQualified` "Trình độ chuyên môn: Cao đẳng, yêu cầu tối thiểu Đại học"; E (P tại D, chưa có LLCT) → `INSUFFICIENT_DATA` "Chưa có dữ liệu Lý luận chính trị"; F (cấp 3 tại E, không đạt) → không xuất hiện; G (`LEFT`/hết nhiệm kỳ) → chỉ xuất hiện khi bật `includeLeft`/`includeExpired`.
- Kinh nghiệm (xét Trưởng khoa, cấp 3, r' = 2, yêu cầu 2 năm): H có dòng "Phó trưởng khoa" 2020-01-01 → 2021-06-30 và "Phó Trưởng Khoa" 2021-01-01 → trống → `PASS` (gộp chồng lấn, đến hôm nay); I chỉ có dòng "Phó khoa Ngoại" (chưa nhận diện) → `NO_DATA` "1 dòng Quá trình công tác chưa nhận diện được chức vụ — khai báo tên gọi khác hoặc sửa dữ liệu"; K có dòng "Phó trưởng khoa" 1 năm, không dòng lỗi → `FAIL` "Đã giữ cấp ≥ 2 tổng 1,0 năm, yêu cầu 2 năm"; L đang giữ Phó trưởng khoa (`position_id`) không có dòng nào → `NO_DATA` "Đang giữ Phó trưởng khoa nhưng chưa có ngày bổ nhiệm"; M có dòng khớp nhưng `loai` = Nghỉ việc → dòng bị loại.
- Người thuộc cả 2 nhóm → chỉ nhóm 1. Không ai → mảng rỗng. Chức vụ không có cấp → 409; id không có/đã xóa → 404; thiếu tham số → 400; chưa có tiêu chuẩn → 200 `standardConfigured=false`, mọi tiêu chí `NOT_REQUIRED`. Chưa đăng nhập → 401.
- `GET /api/appointment/review/export?…` → `ra-soat-<mã chức vụ>-<mã khoa>-YYYYMMDD.xlsx`, sheet "Đạt tiêu chuẩn" (cột Nhóm) và "Chưa đạt" (1 cột/tiêu chí + Lý do); ô bắt đầu `= + - @` là văn bản.
- Hiệu năng theo Đ9.

---

## 2. Thiết kế dữ liệu — migration `005_planning` (thêm cuối `backend/src/db/migrations/index.ts`)

Bảng mới có cột audit/xóa mềm chuẩn trừ khi ghi khác.

| Bảng/cột | Nội dung | Ràng buộc |
|----------|----------|-----------|
| `lookup_items.rank_level` | INTEGER NULL | CHECK NULL hoặc 1–20; service: chỉ cho `type='POSITION'` |
| `position_aliases` | `position_id` (lookup POSITION), `alias` (≤ 200), `alias_norm` | UNIQUE `alias_norm` WHERE `deleted_at IS NULL`; service chặn trùng tên/mã chuẩn hóa của chức vụ khác |
| `library_files` | `uuid` UNIQUE, `original_name`, `display_name?`, `mime`, `size`, `sha256`, `search_text`, `version` | UNIQUE `sha256` WHERE `deleted_at IS NULL`; index `search_text` |
| `criteria_sources` | `criterion` PK (`PRO`,`POLITICAL`,`MGMT_CERT`,`EXPERIENCE`), `function_id`, `field_id?` (3 tiêu chí đầu), `field_map?` (JSON, chỉ `EXPERIENCE`: `fromFieldId`, `toFieldId`, `positionFieldId`, `typeFieldId?`, `excludedTypeItemIds[]`), `updated_*` | không xóa mềm; JSON đọc/ghi qua service (không truy vấn theo khóa JSON) |
| `criteria_item_ranks` | `criterion`, `catalog_item_id`, `rank_value` 1–20 | PK (`criterion`,`catalog_item_id`) |
| `position_standards` | `position_id` PK, `min_pro_item_id?`, `min_political_item_id?`, `cert_mode` (`NONE`,`ANY_OF`,`SPECIFIC`), `require_lower_experience`, `min_lower_years` 0–40 (mặc định 0), `note?`, `version` | không xóa mềm |
| `position_standard_certs` | `position_id`, `catalog_item_id` | PK 2 cột |
| `planning_entries` | `employee_id`, `slot` 1–3, `position_id`, `department_id`, `term_start_year`, `term_end_year`, `decision_no?`, `library_file_id?`, `version` | CHECK slot, CHECK năm; **UNIQUE (`employee_id`,`slot`) WHERE `deleted_at IS NULL`**; UNIQUE (`employee_id`,`position_id`,`department_id`) WHERE `deleted_at IS NULL`; index (`position_id`,`department_id`), (`department_id`), (`library_file_id`) |

**Tối đa 3 — 2 lớp:** service đếm trong transaction + cấp slot trống nhỏ nhất (hết → 409 `PLANNING_LIMIT`); DB chốt bằng UNIQUE (employee, slot) + CHECK slot ≤ 3, vi phạm UNIQUE ánh xạ 409 (`isUniqueViolation`). Khôi phục từ thùng rác: cấp lại slot, hết → 409.

**Seed trong migration (idempotent theo `code`):** chức năng `ly_luan_chinh_tri` (danh mục "Trình độ LLCT": `SO_CAP`, `TRUNG_CAP`, `CAO_CAP`, `CU_NHAN`; trường: Trình độ* (DM)[L], Nơi đào tạo, Năm tốt nghiệp, Số văn bằng, Tệp); `chung_chi_boi_duong` (danh mục "Loại chứng chỉ": QLNN ngạch chuyên viên, QLNN ngạch chuyên viên chính, Quản lý bệnh viện, Bồi dưỡng lãnh đạo cấp phòng, Khác; trường: Loại chứng chỉ* (DM)[L], Nơi cấp, Ngày cấp, Số chứng chỉ, Tệp); `criteria_sources` + bậc mặc định (Đ2); **nguồn kinh nghiệm mặc định** = `qua_trinh_cong_tac` với `tu_ngay`/`den_ngay`/`chuc_vu`/`loai`, loại bị loại = mục mã `NGHIVIEC` (bỏ qua nếu chức năng/trường không còn → nguồn để trống); `rank_level` mặc định Đ4 cho mã seed (`DIEUDUONGTRUONG`, `KYTHUATVIENTRUONG` = 1; `PHOTRUONGKHOA`, `PHOTRUONGPHONG` = 2; `TRUONGKHOA`, `TRUONGPHONG` = 3; `PHOGIAMDOC` = 4; `GIAMDOC` = 5). Alias mặc định: "Phó khoa" → Phó trưởng khoa, "Phó phòng" → Phó trưởng phòng. Đồng bộ `db/seed/functions.ts` để cài mới không trùng.

---

## 3. API (tiền tố `/api`; lỗi/CSRF/cổng ghi theo PLAN 5.3)

| Method | Đường dẫn | Quyền | Mã lỗi chính |
|--------|-----------|-------|--------------|
| GET/POST/PATCH | `/lookups/POSITION[/:id]` (thêm `rankLevel`, GET kèm `aliases`) | đọc mọi; ghi ADMIN | 400 |
| GET/POST | `/lookups/POSITION/:id/aliases` | đọc mọi; ghi ADMIN | 400, 404, 409 trùng |
| DELETE | `/position-aliases/:id` (2 bước, entity `positionAlias`) | ADMIN | 400 token |
| GET | `/library?q=&page=&pageSize=` | mọi | — |
| POST | `/library` (multipart `file`) | mọi | 201 / 200 `duplicate`; 400 |
| GET | `/library/:id/download` | mọi | 404 |
| PATCH | `/library/:id` `{displayName, version}` | ADMIN | 400, 404, 409 |
| DELETE | `/library/:id` (entity `libraryFile`) | ADMIN | 409 đang dùng |
| GET / PUT | `/planning/criteria-sources[/:criterion]` (gồm `EXPERIENCE`) | đọc mọi; ghi ADMIN | 400 |
| GET | `/planning/work-history/unmatched?view=text\|row&text=&employeeId=&departmentId=&q=&page=` | mọi | 409 chưa cấu hình nguồn |
| GET / GET, PUT | `/position-standards`, `/position-standards/:positionId` | đọc mọi; ghi ADMIN | 400, 404, 409 |
| GET/POST, PATCH | `/employees/:id/planning-entries[/:entryId]` | mọi | 400, 404, 409 `PLANNING_LIMIT`/`PLANNING_DUPLICATE`/version |
| GET | `/planning-entries?positionId=&departmentId=&unitId=&q=&activeOnly=&page=` | mọi | — |
| DELETE | `/planning-entries/:id` (entity `planningEntry`) | ADMIN | 400 token |
| GET | `/appointment/review?positionId=&departmentId=&includeExpired=&includeLeft=` | mọi | 400, 404, 409 |
| GET | `/appointment/review/export?…` | mọi | như trên |

Entity mới cho xóa/thùng rác: `libraryFile`, `planningEntry`, `positionAlias`. Impact khi xóa chức vụ / khoa phòng: thêm "N mục quy hoạch", "M tên gọi khác".

---

## 4. Thuật toán

### 4.1 Nhận diện chức vụ (`backend/src/modules/planning/position-matcher.ts`, hàm thuần)
1. `normPos(s)` = `normalize(s)` có sẵn (`lib/normalize.ts`: bỏ dấu, đ→d, chữ thường) + gộp mọi khoảng trắng thành 1 + trim. Rỗng → "không phải chức vụ" (G4).
2. Dựng bảng `khóa → position_id` từ chức vụ POSITION **chưa xóa** (kể cả đang ẩn — dữ liệu cũ): khóa = `normPos(name)`, `normPos(code)`, và `alias_norm` của alias chưa xóa. Khóa trỏ ≥ 2 chức vụ → đánh dấu "trùng".
3. Khớp dòng: tra `normPos(chuc_vu)` **chính xác** → `MATCHED(position_id)` | `AMBIGUOUS` | `UNMATCHED`. Không khớp gần đúng (G3).
4. Bảng tra dựng 1 lần/request (≤ vài trăm khóa); không lưu kết quả khớp vào DB → thêm alias có hiệu lực ngay.

### 4.2 Rà soát (`backend/src/modules/appointment/review.ts` hàm thuần + `loader.ts`)
1. **Đầu vào:** P là POSITION chưa xóa có `rank_level = r` (không → 409); D khoa/phòng chưa xóa (không → 404). `today`, `year` theo giờ VN.
2. **Nạp** tiêu chuẩn S của P (không có → `standardConfigured=false`, mọi tiêu chí `NOT_REQUIRED`), `criteria_sources`, `criteria_item_ranks`.
3. **Ứng viên** (1 truy vấn JOIN `planning_entries` × `lookup_items` × `employees`): mục chưa xóa; nhân sự chưa xóa, `WORKING` (trừ `includeLeft`); `term_end_year >= year` (trừ `includeExpired`). Nhóm 1: `position_id = P AND department_id = D`. Nhóm 2: `rank_level = r AND department_id <> D`, loại người đã ở Nhóm 1; nhiều mục → 1 dòng.
4. **Nạp theo lô** (≤ 500 id/lô): bản ghi chưa xóa của các chức năng nguồn (giá trị trường đọc từ `data` trong bộ nhớ; hàm đặc thù nếu cần đặt ở `dialect.ts`), `employees.position_id`.
5. **Đánh giá tiêu chí** → `PASS | FAIL | NO_DATA | NOT_REQUIRED`:
   - **Chuyên môn / LLCT:** S không đặt mức → `NOT_REQUIRED`; nguồn chưa cấu hình/đã hỏng → `NO_DATA` "Chưa cấu hình nguồn dữ liệu"; không có bản ghi nào mang mục đã xếp bậc → `NO_DATA` "Chưa có dữ liệu …"; bậc cao nhất ≥ tối thiểu → `PASS`, ngược lại `FAIL` "…: <mục cao nhất>, yêu cầu tối thiểu <mục>".
   - **Chứng chỉ:** `NONE` → `NOT_REQUIRED`; không có bản ghi nào → `NO_DATA`; `ANY_OF` có ≥ 1 mục trong danh sách / `SPECIFIC` có đúng mục → `PASS`; khác → `FAIL` "Thiếu chứng chỉ: …; đang có: …".
   - **Kinh nghiệm:**
     a. Tắt → `NOT_REQUIRED`. r' = cấp lớn nhất < r trong POSITION chưa xóa có cấp; không có → `NOT_REQUIRED`. Nguồn kinh nghiệm chưa cấu hình/hỏng → `NO_DATA` "Chưa cấu hình nguồn kinh nghiệm".
     b. Với mỗi bản ghi nguồn của người đó: bỏ qua nếu `chuc_vu` trống (G4) hoặc `loai` ∈ loại bị loại (G1). Khớp chức vụ (4.1): `UNMATCHED`/`AMBIGUOUS` → đếm `unmatched`; `MATCHED` nhưng cấp trống hoặc < r' → bỏ qua. Thiếu/sai `tu_ngay`, `den_ngay < tu_ngay`, `tu_ngay > today` → đếm `invalid` (G6).
     c. Khoảng hợp lệ = [`tu_ngay`, `den_ngay` ?? `today`]; gộp chồng lấn; `years` = tổng ngày / 365,25 (G7).
     d. `curHeld` = `employees.position_id` có cấp ≥ r'; `curDated` = có dòng khớp đúng `position_id` đó với `den_ngay` trống.
     e. Kết luận: `min_lower_years = 0`: có ≥ 1 khoảng hợp lệ hoặc `curHeld` → `PASS` (G5). `> 0`: `years ≥ N` → `PASS`. Nếu chưa `PASS`: `unmatched + invalid > 0` → `NO_DATA` "N dòng Quá trình công tác chưa nhận diện được chức vụ / sai ngày — khai báo tên gọi khác hoặc sửa dữ liệu" (kèm link danh sách); hoặc `curHeld && !curDated` → `NO_DATA` "Đang giữ <chức vụ> nhưng chưa có ngày bổ nhiệm"; còn lại → `FAIL` "Đã giữ cấp ≥ r' tổng x năm, yêu cầu N năm" / "Chưa giữ chức vụ cấp ≥ r'". Khi `PASS` mà vẫn có dòng chưa nhận diện → giữ `PASS`, thêm `warnings[]`.
6. **Kết luận chung:** có `FAIL` → `NOT_QUALIFIED`; không FAIL nhưng có `NO_DATA` → `INSUFFICIENT_DATA`; còn lại → `QUALIFIED`.
7. **Phân tab:** `qualified.sameDepartment` = Nhóm 1 & QUALIFIED; `qualified.equivalentElsewhere` = Nhóm 2 & QUALIFIED; `notQualified` = Nhóm 1 & (NOT_QUALIFIED | INSUFFICIENT_DATA). `warnings` tổng = số dòng chưa nhận diện/sai ngày của các ứng viên. Sắp xếp: họ tên không dấu, rồi Mã CBVC.

### 4.3 Đề xuất tương lai (không làm giai đoạn này): đổi `chuc_vu` sang kiểu danh mục
- Không đổi kiểu trường đang có dữ liệu (PLAN US-06 cấm, 409). Cách làm: thêm **kiểu trường mới `lookup`** trỏ danh mục chung POSITION (mở rộng `dynamic-validator`, form, biểu mẫu nhập Excel); tạo trường mới "Chức vụ (danh mục)"; công cụ chuyển dữ liệu điền trường mới từ các dòng đã khớp ở 4.1; dòng chưa khớp giữ ở trường văn bản cũ (ẩn khỏi form nhập mới, không xóa) để sửa dần; nguồn kinh nghiệm chuyển `positionFieldId` sang trường mới (matcher hỗ trợ cả 2 kiểu).
- Rủi ro: dòng chưa khớp không tự chuyển được; khớp sai do alias sai bị "đóng băng" thành dữ liệu; biểu mẫu Excel đổi cột (tệp người dùng đang giữ báo lỗi); nhập Excel phải dùng mã chức vụ (A6); dữ liệu lịch sử có chức vụ nay đã xóa khỏi danh mục.

---

## 5. Tác động lên code hiện có

| File | Thay đổi |
|------|----------|
| `backend/src/db/migrations/index.ts`, mới `005_planning.ts`; `backend/src/db/schema.ts` | migration + kiểu bảng mới |
| `backend/src/lib/code-list.ts`, `backend/src/modules/lookups/{routes,specs,entity}.ts` | `rankLevel`, alias của POSITION, impact xóa |
| `backend/src/modules/departments/entity.ts` | impact xóa gồm mục quy hoạch |
| `backend/src/lib/files.ts` | khu lưu `uploads/library/<uuid>`, SHA-256; không đổi CHECK `files.kind`; job dọn tệp không đụng library |
| `backend/src/lib/normalize.ts` | (nếu cần) thêm `normPos` hoặc đặt trong `position-matcher.ts` |
| `backend/src/modules/functions/entity.ts` (+ fields) | chặn xóa chức năng/trường là nguồn tiêu chí/kinh nghiệm (409) |
| `backend/src/db/seed/{functions,lookups-data,demo,large}.ts` | 2 chức năng mới, cấp bậc, alias mặc định, dữ liệu mẫu quy hoạch + Quá trình công tác có chức vụ |
| `backend/src/app.ts` | gắn router `library`, `planning`, `position-standards`, `appointment`, `position-aliases` |
| Mới: `backend/src/modules/{library,planning,position-standards,appointment}/*` | module mới |
| `frontend/src/components/layout/Sidebar.tsx`, `frontend/src/router.tsx` | nhóm menu + route |
| `frontend/src/pages/admin/lookups/{LookupsPage,ItemModal}.tsx`, `frontend/src/api/{lookupAdmin,lookups}.ts` | cột Cấp bậc, quản lý tên gọi khác |
| `frontend/src/pages/employees/{Edit,View}.tsx` | tab cố định "Quy hoạch" |
| Mới: `frontend/src/api/{library,planning,positionStandards,appointment}.ts`, `frontend/src/components/ui/LibraryPicker.tsx`, `frontend/src/pages/{library,planning,appointment}/*`, `frontend/src/pages/admin/position-standards/*` | màn hình mới |
| `docs/UI-SPEC.md`, `docs/ADMIN-GUIDE.md` | mục mới |

---

## 6. Danh sách task

Quy ước như PLAN.md mục 6: mỗi task 1 phiên; backend kèm test Vitest + Supertest, `npm test -w backend` xanh mới đánh `[x]`; UI do `ui-ux-designer` chỉ ghi `docs/UI-SPEC.md` (song song backend); frontend chờ task UI phụ thuộc. Ước lượng: S ≤ 2 giờ, M ≈ nửa ngày, L ≈ 1 ngày.

### 6.1 [BACKEND]
- [ ] QH-B01 — Migration `005_planning`, kiểu Kysely, seed mặc định
  Phụ thuộc: — | Agent: coder | File: `backend/src/db/migrations/{005_planning,index}.ts`, `backend/src/db/schema.ts`, `backend/src/db/seed/{functions,lookups-data}.ts`, `backend/tests/planning-migration.test.ts` | Ước lượng: M
  Xong khi: bảng/index/CHECK mục 2 tồn tại; slot 4 hoặc 2 dòng cùng (employee, slot) chưa xóa → lỗi DB, dòng đã xóa mềm thì được; chạy 2 lần không lỗi; DB cũ (dữ liệu B18) sau migrate có 2 chức năng mới, cấp bậc, alias, 4 nguồn tiêu chí mặc định (EXPERIENCE trỏ `qua_trinh_cong_tac`); DB đã xóa chức năng Quá trình công tác → nguồn EXPERIENCE trống, không lỗi; cài mới không trùng chức năng.
- [ ] QH-B02 — Cấp bậc chức vụ trên API danh mục
  Phụ thuộc: QH-B01 | Agent: coder | File: `backend/src/lib/code-list.ts`, `backend/src/modules/lookups/{routes,specs,entity}.ts`, `backend/src/modules/departments/entity.ts`, `backend/tests/lookups-rank.test.ts` | Ước lượng: S
  Xong khi: test QH-US1; test cũ của lookups xanh; impact xóa chức vụ/khoa phòng có số mục quy hoạch.
- [ ] QH-B03 — Thư viện tệp
  Phụ thuộc: QH-B01 | Agent: coder | File: `backend/src/lib/files.ts`, `backend/src/modules/library/{routes,service,entity}.ts`, `backend/src/app.ts`, `backend/tests/library.test.ts` | Ước lượng: M
  Xong khi: test QH-US2 đầy đủ (trùng SHA-256, path traversal trong tên, chữ ký, cỡ, 404/401, xóa 409/xóa mềm/khôi phục, không bị job dọn, có trong sao lưu).
- [ ] QH-B04 — Nguồn tiêu chí (gồm nguồn kinh nghiệm) & chặn xóa nguồn
  Phụ thuộc: QH-B01 | Agent: coder | File: `backend/src/modules/planning/{criteria,routes}.ts`, `backend/src/modules/functions/entity.ts`, `backend/tests/criteria-sources.test.ts` | Ước lượng: M
  Xong khi: GET trả 4 nguồn kèm tên chức năng/trường/mục + bậc + `fieldMap`; PUT hợp lệ 200 + audit; mọi lỗi 400 ở QH-US3 (sai kiểu trường, trường khác chức năng, mục loại sai danh mục); USER PUT 403; xóa chức năng/trường là nguồn (cả 4 loại, kể cả `tu_ngay`/`chuc_vu`) → 409.
- [ ] QH-B05 — Nhận diện chức vụ: matcher, tên gọi khác, danh sách chưa nhận diện
  Phụ thuộc: QH-B02, QH-B04 | Agent: coder | File: `backend/src/modules/planning/{position-matcher,aliases,unmatched}.ts`, `backend/src/modules/planning/routes.ts`, `backend/src/modules/lookups/routes.ts`, `backend/tests/{position-matcher,position-aliases,unmatched}.test.ts` | Ước lượng: M
  Xong khi: test đơn vị matcher (dấu, hoa/thường, khoảng trắng, mã, alias, trùng nhiều chức vụ, chức vụ ẩn vẫn khớp, chức vụ xóa không khớp); test QH-US5 (alias 201/409/400/403, xóa 2 bước, danh sách `view=text|row`, bỏ dòng trống, 409 chưa cấu hình); 30.000 dòng → danh sách ≤ 1 s.
- [ ] QH-B06 — Tiêu chuẩn chức vụ
  Phụ thuộc: QH-B02, QH-B04 | Agent: coder | File: `backend/src/modules/position-standards/{routes,service,schemas}.ts`, `backend/src/app.ts`, `backend/tests/position-standards.test.ts` | Ước lượng: S
  Xong khi: test QH-US3 phần tiêu chuẩn (200, 409 chưa có cấp, 400 từng quy tắc, 403, audit); GET danh sách mọi chức vụ có cấp kèm cờ đã khai báo.
- [ ] QH-B07 — Quy hoạch: CRUD, tối đa 3, danh sách toàn bộ
  Phụ thuộc: QH-B02, QH-B03 | Agent: coder | File: `backend/src/modules/planning/{entries-routes,entries-service,entity,schemas}.ts`, `backend/src/app.ts`, `backend/tests/planning-entries.test.ts` | Ước lượng: M
  Xong khi: test QH-US4 đầy đủ (gồm đồng thời, khôi phục 409, xóa không xóa tệp); `GET /planning-entries` lọc + phân trang + `staffCode`; cổng ghi đóng → 503.
- [ ] QH-B08 — Thuật toán & API rà soát
  Phụ thuộc: QH-B05, QH-B06, QH-B07 | Agent: coder | File: `backend/src/modules/appointment/{review,loader,routes}.ts`, `backend/src/db/dialect.ts` (nếu cần), `backend/src/app.ts`, `backend/tests/appointment-review.test.ts` | Ước lượng: L
  Xong khi: test hàm thuần mọi nhánh 4.2 (gộp chồng lấn, `den_ngay` trống, loại Nghỉ việc, dòng sai ngày, chưa nhận diện → NO_DATA không phải FAIL, PASS kèm cảnh báo, `curHeld` có/không ngày, r' có khoảng trống, chức vụ thấp nhất, nguồn hỏng); test API bộ A–M ở QH-US6; 400/404/409/401; `standardConfigured=false`.
- [ ] QH-B09 — Xuất Excel kết quả rà soát
  Phụ thuộc: QH-B08 | Agent: coder | File: `backend/src/modules/appointment/{export,routes}.ts`, `backend/tests/appointment-export.test.ts` | Ước lượng: S
  Xong khi: đúng tên tệp, 2 sheet, cột theo QH-US6 (lý do kinh nghiệm có số dòng chưa nhận diện), chống công thức, rỗng chỉ có tiêu đề.
- [ ] QH-B10 — Dữ liệu mẫu & đo hiệu năng
  Phụ thuộc: QH-B09 | Agent: coder | File: `backend/src/db/seed/{demo,large}.ts`, `backend/tests/perf/planning-review.ts` | Ước lượng: S
  Xong khi: `seed:demo` có ~20 mục quy hoạch, tiêu chuẩn mẫu, dòng Quá trình công tác có chức vụ (cả khớp và chưa khớp); `seed:large` ~6.000 mục, ~30.000 dòng Quá trình công tác; rà soát p95 ≤ 500 ms (30 phiên autocannon), xuất ≤ 3 s; `npm test -w backend` xanh.

### 6.2 [UI-DESIGN] (ui-ux-designer → mục mới "Quy hoạch – Bổ nhiệm" trong `docs/UI-SPEC.md`)
- [ ] QH-U01 — Cấp bậc + tên gọi khác trong Danh mục chức vụ; Tiêu chuẩn chức vụ; Nguồn tiêu chí (gồm nguồn kinh nghiệm) (ADMIN)
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: M
  Xong khi: wireframe + trạng thái cho cột "Cấp bậc" và danh sách "Tên gọi khác" trong modal chức vụ (chỉ nhóm Chức vụ); `/admin/position-standards` (bảng theo cấp, panel 4 tiêu chí, 3 radio chứng chỉ); tab "Nguồn tiêu chí": 3 nguồn danh mục + xếp bậc, nguồn kinh nghiệm (chọn chức năng, 4 combobox trường lọc theo kiểu, chọn nhiều loại bị loại); microcopy 400/409.
- [ ] QH-U02 — Thư viện tệp, LibraryPicker, tab "Quy hoạch" trên hồ sơ, trang `/planning`
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: M
  Xong khi: LibraryPicker 2 tab ("Chọn từ thư viện" mặc định, "Tải tệp mới"), thông báo trùng; trang `/library`; tab hồ sơ gồm chức vụ hiện tại (chỉ đọc) + bảng quy hoạch (đếm "2/3", nút Thêm tắt khi đủ kèm giải thích) + modal mục; trang `/planning` (lọc, thêm theo Mã CBVC); xóa 2 bước ADMIN.
- [ ] QH-U03 — Rà soát, "Chức vụ chưa nhận diện", nhóm menu
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: M
  Xong khi: sidebar "QUY HOẠCH – BỔ NHIỆM" (Quy hoạch, Rà soát tiêu chuẩn, Chức vụ chưa nhận diện, Thư viện tệp) + chỗ chừa nhánh 2; `/appointment/review`: chọn chức vụ (hiện cấp) + khoa/phòng, 2 ô tùy chọn, "Rà soát", "Xuất Excel", banner cảnh báo "N dòng Quá trình công tác chưa nhận diện" có link; tab 1 hai nhóm có số lượng; tab 2 cột từng tiêu chí (biểu tượng + chữ, không chỉ màu) + lý do; `/planning/unmatched`: chế độ "Theo tên gọi" (chuỗi, số dòng, số người; ADMIN có nút "Gán vào chức vụ…" tạo tên gọi khác) và "Theo dòng" (Mã CBVC, họ tên, chức vụ ghi, từ/đến ngày, lý do, link mở tab Quá trình công tác của hồ sơ).

### 6.3 [FRONTEND]
- [ ] QH-F01 — API client, kiểu, route, nhóm menu
  Phụ thuộc: QH-U03, QH-B01 | Agent: coder | File: `frontend/src/api/{library,planning,positionStandards,appointment}.ts`, `frontend/src/router.tsx`, `frontend/src/components/layout/Sidebar.tsx` | Ước lượng: S
  Xong khi: route `/planning`, `/planning/unmatched`, `/appointment/review`, `/library`, `/admin/position-standards` (guard ADMIN) mở được trang khung; test sidebar USER thấy nhóm mới, không thấy mục ADMIN.
- [ ] QH-F02 — Cấp bậc & tên gọi khác trong Danh mục chức vụ
  Phụ thuộc: QH-U01, QH-B05 | Agent: coder | File: `frontend/src/pages/admin/lookups/{LookupsPage,ItemModal}.tsx`, `frontend/src/api/lookupAdmin.ts`, `frontend/src/pages/admin/lookups/lookups.test.tsx` | Ước lượng: S
  Xong khi: cột/ô "Cấp bậc" và danh sách thêm/xóa (2 bước) tên gọi khác chỉ ở nhóm Chức vụ; lỗi 400/409 hiện dưới ô; nhóm khác không đổi.
- [ ] QH-F03 — Trang Thư viện & LibraryPicker
  Phụ thuộc: QH-U02, QH-B03, QH-F01 | Agent: coder | File: `frontend/src/components/ui/LibraryPicker.tsx`, `frontend/src/pages/library/LibraryPage.tsx`, test kèm | Ước lượng: M
  Xong khi: tìm không dấu, chọn tệp có sẵn trả `libraryFileId`; tải mới → chọn luôn; trùng → thông báo + chọn tệp cũ; kiểm tra loại/cỡ phía client; ADMIN đổi tên/xóa 2 bước.
- [ ] QH-F04 — Tab "Quy hoạch" trên hồ sơ
  Phụ thuộc: QH-U02, QH-B07, QH-F03 | Agent: coder | File: `frontend/src/pages/employees/{Edit,View}.tsx`, mới `frontend/src/pages/employees/planning/{PlanningTab,PlanningEntryModal}.tsx`, test kèm | Ước lượng: M
  Xong khi: thêm/sửa mục, nút Thêm tắt khi 3/3; lỗi 409/400 đúng chỗ; xung đột version dùng `VersionConflictDialog`; trang xem chỉ đọc; mở tệp library qua link tải.
- [ ] QH-F05 — Trang danh sách Quy hoạch `/planning`
  Phụ thuộc: QH-F04 | Agent: coder | File: `frontend/src/pages/planning/PlanningListPage.tsx`, test kèm | Ước lượng: S
  Xong khi: lọc đơn vị/khoa/chức vụ/còn hiệu lực, phân trang, thêm theo Mã CBVC (dùng lại modal), bộ lọc trên URL; rỗng/lỗi theo mẫu.
- [ ] QH-F06 — Tiêu chuẩn chức vụ & Nguồn tiêu chí (ADMIN)
  Phụ thuộc: QH-U01, QH-B04, QH-B06, QH-F01 | Agent: coder | File: `frontend/src/pages/admin/position-standards/{PositionStandardsPage,StandardForm,CriteriaSourcesTab,ExperienceSourceForm}.tsx`, test kèm | Ước lượng: M
  Xong khi: khai báo đủ 4 tiêu chí; radio chứng chỉ đúng kiểu chọn; mục chưa xếp bậc không chọn được; nguồn kinh nghiệm chỉ cho chọn trường đúng kiểu (date/text/catalog); lưu 200 có toast; USER → `/403`.
- [ ] QH-F07 — Trang Rà soát tiêu chuẩn quy hoạch
  Phụ thuộc: QH-U03, QH-B09, QH-F01 | Agent: coder | File: `frontend/src/pages/appointment/{ReviewPage,ReviewTable,CriteriaCell}.tsx`, test kèm | Ước lượng: M
  Xong khi: 2 tab đúng dữ liệu mock A–M; tham số trên URL; banner cảnh báo dòng chưa nhận diện có link `/planning/unmatched`; xuất Excel; cảnh báo `standardConfigured=false`; rỗng/lỗi mạng có thử lại; Mã CBVC mở hồ sơ.
- [ ] QH-F08 — Trang "Chức vụ chưa nhận diện"
  Phụ thuộc: QH-U03, QH-B05, QH-F02 | Agent: coder | File: `frontend/src/pages/planning/UnmatchedPage.tsx`, test kèm | Ước lượng: S
  Xong khi: 2 chế độ xem, tìm, phân trang, tham số URL; ADMIN "Gán vào chức vụ…" → tạo alias → chuỗi biến khỏi danh sách sau khi tải lại; USER không thấy nút gán; link mở hồ sơ; 409 chưa cấu hình nguồn → hướng dẫn liên hệ ADMIN.
- [ ] QH-F09 — Hướng dẫn ADMIN, E2E smoke, kiểm thử cuối
  Phụ thuộc: QH-F05, QH-F06, QH-F07, QH-F08, QH-B10 | Agent: coder | File: `docs/ADMIN-GUIDE.md`, `frontend/e2e/planning.spec.ts` | Ước lượng: S
  Xong khi: ADMIN-GUIDE có mục cấp bậc, tên gọi khác, tiêu chuẩn, nguồn tiêu chí/kinh nghiệm, cách ghi "Chức vụ" trong Quá trình công tác để được nhận diện, thư viện, quy hoạch, rà soát; E2E: ADMIN đặt cấp + tiêu chuẩn → USER thêm Quá trình công tác + quy hoạch kèm tệp library → rà soát thấy đúng tab; `npm test` 2 workspace + ESLint sạch.

### 6.4 Thứ tự & phụ thuộc
QH-B01 → (QH-B02, QH-B03, QH-B04 song song) → QH-B05, QH-B06, QH-B07 → QH-B08 → QH-B09 → QH-B10. QH-U01–U03 song song backend. Frontend: QH-F01 → QH-F02, QH-F03 → QH-F04 → QH-F05; QH-F06; QH-F07; QH-F08 → QH-F09. Không có phụ thuộc vòng.

### 6.5 Ánh xạ story → task
QH-US1: B01, B02, U01, F02 · QH-US2: B03, U02, F03 · QH-US3: B04, B06, U01, F06 · QH-US4: B01, B07, U02, F04, F05 · QH-US5: B05, U01, U03, F02, F08 · QH-US6: B08, B09, B10, U03, F07, F09.

---

## 7. Test chính (tester ghi `docs/REVIEW.md`)
1. Tối đa 3: tuần tự, đồng thời, khôi phục từ thùng rác khi đủ 3.
2. Rà soát: ma trận 4 tiêu chí × 4 trạng thái; bộ A–M; người ở cả 2 nhóm; LEFT/hết nhiệm kỳ với 2 cờ; "Chưa đủ dữ liệu" không gộp vào "Không đạt".
3. Nhận diện chức vụ: biến thể dấu/hoa/khoảng trắng/mã; alias; trùng nhiều chức vụ; chuỗi trống bị bỏ qua; thêm alias có hiệu lực ngay; alias trùng → 409.
4. Kinh nghiệm: chồng lấn, `den_ngay` trống, loại Nghỉ việc, sai ngày, r' có khoảng trống, chức vụ thấp nhất, chỉ có chức vụ hiện tại (0 năm → PASS, > 0 năm → NO_DATA); ADMIN đổi ánh xạ trường → kết quả đổi theo.
5. Library: trùng SHA-256, path traversal, sai chữ ký, > 10 MB, chặn xóa khi đang dùng, không bị job dọn, có trong sao lưu.
6. Phân quyền: USER 403 trên API cấu hình/alias/xóa; 401; thiếu CSRF 403; cổng ghi đóng → 503.
7. Toàn vẹn: xóa chức năng/trường nguồn → 409; ẩn chức vụ/khoa → mục cũ vẫn hiện tên; audit đủ CREATE/UPDATE/DELETE/RESTORE.
8. Hiệu năng theo Đ9; hồi quy test cũ (lookups, chức năng động, nhập Excel, sao lưu/khôi phục).

## 8. Rủi ro
| Rủi ro | Ảnh hưởng | Giảm thiểu |
|--------|-----------|-----------|
| `chuc_vu` văn bản tự do ghi rất đa dạng | Nhiều người "Chưa đủ dữ liệu" ở tiêu chí kinh nghiệm | Alias do ADMIN khai báo; trang "Chức vụ chưa nhận diện" nhóm theo chuỗi để xử lý hàng loạt; alias mặc định phổ biến; hướng dẫn ghi chuẩn trong ADMIN-GUIDE; đề xuất 4.3. |
| Alias khai báo sai | Tính kinh nghiệm sai mà không cảnh báo | Alias có audit; xem được chuỗi → chức vụ trong modal chức vụ; xóa alias 2 bước. |
| Dòng Quá trình công tác thiếu/sai ngày, ghi "Nghỉ việc" nhưng là loại khác | Thiếu/thừa kinh nghiệm | Đếm dòng sai ngày vào cảnh báo; loại bị loại cấu hình được (G1, G6). |
| ADMIN đổi/xóa chức năng, trường nguồn | Tiêu chí sai/mất | Chặn xóa (409); ánh xạ trường cấu hình được; nguồn hỏng → `NO_DATA`. |
| Dữ liệu LLCT/chứng chỉ chưa nhập | Đa số "Chưa đủ dữ liệu" | Trạng thái riêng + lý do; dùng nhập Excel chức năng động có sẵn. |
| Người dùng mong thả tệp thẳng vào thư mục library | Không thấy tệp | Nêu ở 1.3 và ADMIN-GUIDE; quét thư mục để giai đoạn sau. |
| Khôi phục DB không kéo theo tệp library mới hơn | Tệp mất/thừa | Sao lưu đã chép `uploads`; tệp mất → 404 "Tệp không còn trên máy chủ". |
| Đọc JSON `data` khi rà soát/đối soát | Chậm, khó chuyển PostgreSQL | Nạp theo lô, xử lý trong bộ nhớ, đo ở QH-B05/B10; hàm đặc thù trong `dialect.ts`. |
| Migration trên DB đang chạy | Lỗi nâng cấp | Sao lưu trước migrate (`migrate-safely.ts`); test migrate DB có dữ liệu. |
