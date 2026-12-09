# Kế hoạch tính năng — Cấp bậc chức vụ, Quy hoạch, Rà soát tiêu chuẩn quy hoạch

> Phiên bản 1.2 — 2026-12-04 — Người lập: planner. Trạng thái: **đã duyệt** (Thuyen); Đ1, Đ4 đã chốt; v1.2 theo yêu cầu đổi của Thuyen.
> Thay đổi 1.2 so với 1.1: (1) Trường "Chức vụ" (`chuc_vu`) của "Quá trình công tác" thành **bắt buộc chọn từ danh mục Chức vụ** → thêm **kiểu trường mới `lookup`** (tham chiếu danh mục chung `lookup_items`) cho chức năng động; đề xuất tương lai 4.3 cũ thành task chính thức. (2) Danh mục Chức vụ có mục hệ thống **"Không"** (`KHONG`). (3) Thêm trường **"Chức danh"** (`chuc_danh`) chọn từ danh mục **Chức danh nghề nghiệp** (`PROFESSIONAL_TITLE` — đã có trong `lookups/types.ts`, cột `employees.professional_title_id`). (4) Chuyển đổi dữ liệu cũ một lần (mục 4.1). (5) **Bỏ** bảng `position_aliases` và màn hình "Chức vụ chưa nhận diện"; thay bằng màn hình tạm **"Chuẩn hóa chức vụ cũ"** chỉ dùng cho các dòng chưa chuyển được. Đánh lại số story/task (chưa task nào bắt đầu).
> Bổ sung cho `docs/PLAN.md` (v3.2), **không thay thế**. Quy ước chung (API, lỗi, audit, xóa 2 bước, cổng ghi, Mã CBVC, ADMIN/USER) theo PLAN.md mục 4–5. Task đánh số riêng `QH-B..`, `QH-U..`, `QH-F..`.

---

## 0. Quyết định & điểm cần làm rõ

### 0.1 Đã chốt / đang dùng khuyến nghị

| # | Chủ đề | Quyết định |
|---|--------|-----------|
| **Đ4** | Cấp bậc — **ĐÃ CHỐT** | **Cấp 1 thấp nhất**: ĐDT/KTV trưởng = 1, Phó trưởng khoa/phòng = 2, Trưởng khoa/phòng = 3, Phó giám đốc = 4, Giám đốc = 5. Nhiều chức vụ chung 1 cấp. Chức vụ không có cấp (gồm **"Không"**, "Nhân viên") không chọn làm chức vụ quy hoạch, không tính kinh nghiệm, không được tính khi xác định "cấp liền kề". Cấp 1–20. So sánh gói trong `isLowerRank()`. |
| **Đ1** | Kinh nghiệm — **ĐÃ CHỐT (v1.2)** | Nguồn = chức năng động **"Quá trình công tác"**, trường `chuc_vu` **kiểu `lookup` → POSITION, bắt buộc**; cùng `tu_ngay`, `den_ngay`, `loai`. Không còn khớp chữ khi rà soát. Cấu hình "nguồn kinh nghiệm" (ADMIN) ánh xạ 4 trường. "Liền kề" = r' = cấp lớn nhất < r trong các chức vụ chưa xóa có cấp; giữ chức vụ cấp ≥ r' đều tính. Số năm tối thiểu mặc định 0, ADMIN đặt theo chức vụ. Chi tiết mục 4.3. |
| **Đ13** | Kiểu trường mới `lookup` | Trường chức năng động trỏ 1 loại danh mục chung (`options.lookupType`, mọi loại trong `LOOKUP_TYPES`); lưu `lookup_items.id`; hành vi như `catalog` (mục ẩn/xóa giữ được khi không đổi, hiện "(đã ẩn)"/"(đã xóa)"; nhập Excel bằng **mã**; lọc/thống kê khi "cho phép lọc"). Không cho đổi kiểu trường có dữ liệu qua giao diện (giữ quy tắc US-06); việc đổi `chuc_vu` text → lookup chỉ do **chuyển đổi hệ thống một lần** (4.1). |
| **Đ14** | Dòng cũ không khớp chức vụ | **Khuyến nghị: để trống, chờ xử lý — KHÔNG gán "Không".** Lý do: gán "Không" biến "chưa biết" thành dữ kiện sai ("không giữ chức vụ") → rà soát ra FAIL thay vì "Chưa đủ dữ liệu", không ai phát hiện. Văn bản gốc giữ ở trường mới "Chức vụ (ghi cũ)" để đối chiếu; màn hình "Chuẩn hóa chức vụ cũ" gán hàng loạt. |
| **Đ15** | Bỏ `position_aliases` và màn hình "chưa nhận diện" | Bỏ. Sau chuyển đổi, dữ liệu là id nên rà soát không cần khớp chữ. Khớp chữ chỉ cần **một lần** khi chuyển đổi: chuẩn hóa + khớp chính xác tên/mã + bảng tên gọi phổ biến gắn sẵn trong code (G10); phần còn lại xử lý bằng gán hàng loạt (ghi thẳng dữ liệu thật, có audit) — ít bảng, ít màn hình hơn duy trì alias lâu dài. |
| Đ2 | Nguồn chuyên môn / LLCT / chứng chỉ | `EDUCATION_LEVEL` là trình độ văn hóa → không dùng. Chuyên môn = `trinh_do_chuyen_mon.loai_bang`. Tạo sẵn 2 chức năng mới "Lý luận chính trị" (`ly_luan_chinh_tri`), "Chứng chỉ bồi dưỡng" (`chung_chi_boi_duong`). Bậc mặc định: TRUNGCAP 1 < CAODANG 2 < DAIHOC 3 < CKI = THS 4 < CKII = TS 5 (CHUNGCHI không xếp bậc); LLCT SO_CAP 1 < TRUNG_CAP 2 < CAO_CAP = CU_NHAN 3. |
| Đ3 | Cấp tương đương | Cùng số cấp, tại khoa/phòng **khác**. Không phân biệt khoa/phòng. |
| Đ5 | Thư mục library | `DATA_DIR\uploads\library\`, tên UUID, chống trùng SHA-256, client chỉ gửi id, ghi `wx`, kiểm tra đuôi + chữ ký, ≤ 10 MB (dùng lại `lib/files.ts`). USER xem/tìm/tải lên/tải xuống; ADMIN đổi tên hiển thị, xóa 2 bước (mềm). Tệp đang dùng → 409. Xóa mục quy hoạch không xóa tệp. |
| Đ6 | Quyền | Quy hoạch: USER + ADMIN thêm/sửa, ADMIN xóa. Rà soát, xuất Excel, xem danh sách chức vụ cũ chờ chuẩn hóa: mọi vai trò. Cấp bậc, tiêu chuẩn, nguồn tiêu chí, **gán hàng loạt**: ADMIN. |
| Đ7 | Phạm vi rà soát | Loại `LEFT`/đã xóa và nhiệm kỳ đã hết (2 ô bật lại). Trùng chức vụ + khoa/phòng trong cùng người → 409. Không thêm quy hoạch cho người `LEFT`. |
| Đ8 | Tiêu chuẩn | 1 bộ / chức vụ. Chứng chỉ từ danh mục "Loại chứng chỉ" của "Chứng chỉ bồi dưỡng"; 3 chế độ Không yêu cầu / 1 trong các chứng chỉ / 1 chứng chỉ nhất định. |
| Đ9 | Hiệu năng | ~3.000 nhân sự, ≤ 9.000 mục quy hoạch, ~30.000 dòng Quá trình công tác: rà soát p95 ≤ 500 ms; chuyển đổi dữ liệu ≤ 15 s; xuất ≤ 3 s. |
| Đ10 | Audit / xóa / Excel | Audit mọi thao tác ghi (gồm chuyển đổi, gán hàng loạt); xóa 2 bước; xuất Excel rà soát; chưa nhập Excel mục quy hoạch. |
| Đ11 | Trường mục quy hoạch | Bắt buộc: chức vụ, khoa/phòng, năm bắt đầu, năm kết thúc; tùy chọn: Số QĐ (≤ 50), tệp. Năm 2000–2100, kết thúc ≥ bắt đầu, ≤ 10 năm. |
| Đ12 | Menu | Nhóm sidebar mới **"QUY HOẠCH – BỔ NHIỆM"**; cấu hình trong "QUẢN TRỊ". |

### 0.2 Giả định cần Thuyen xem lại
- **G1** Dòng `loai` = "Nghỉ việc" (`NGHIVIEC`) không tính kinh nghiệm; danh sách loại bị loại do ADMIN cấu hình.
- **G2** Không xét `noi_cong_tac`: giữ chức vụ ở đâu cũng tính.
- **G3** (Đ14) Dòng cũ không khớp → để trống chờ xử lý, không gán "Không".
- **G4** Dòng cũ có `chuc_vu` **trống** → gán "Không" (người nhập không ghi chức vụ = không giữ chức vụ).
- **G5** "Chức danh" (`chuc_danh`) **không bắt buộc**; dòng cũ để trống, không tự suy từ `employees.professional_title_id`.
- **G6** Đang giữ chức vụ cấp ≥ r' (`employees.position_id`) và yêu cầu 0 năm → đạt, kể cả khi chưa có dòng Quá trình công tác.
- **G7** Thiếu/sai `tu_ngay`, `den_ngay < tu_ngay`, `tu_ngay` ở tương lai → dòng bị bỏ qua, tính vào cảnh báo.
- **G8** 1 năm = 365,25 ngày.
- **G9** Mục "Không" là mục hệ thống: không xóa, không ẩn, không gán cấp bậc; ADMIN chỉ đổi được tên hiển thị.
- **G10** Khớp khi chuyển đổi: chính xác sau chuẩn hóa với tên/mã chức vụ + tên gọi phổ biến gắn sẵn: "Phó khoa" → `PHOTRUONGKHOA`, "Phó phòng" → `PHOTRUONGPHONG`, "ĐDT"/"Điều dưỡng trưởng khoa" → `DIEUDUONGTRUONG`, "KTV trưởng" → `KYTHUATVIENTRUONG` (chỉ áp dụng khi mã đích tồn tại). Không khớp gần đúng.
- **G11** Kiểu `lookup` mở cho mọi loại danh mục chung (không chỉ Chức vụ/CDNN) — chi phí như nhau, dùng lại được.

---

## 1. Tóm tắt yêu cầu

**Mục tiêu.** Cán bộ TCCB lưu tối đa 3 chức vụ quy hoạch / nhân sự (kèm quyết định từ thư viện tệp); khi chuẩn bị bổ nhiệm, trong ≤ 1 s thấy ai đạt/chưa đạt và vì sao; thời gian giữ chức vụ lấy từ "Quá trình công tác" có chức vụ chọn từ danh mục.

### 1.1 Trong phạm vi
1. **Cấp bậc** cho danh mục Chức vụ; mục hệ thống **"Không"**.
2. **Kiểu trường `lookup`** cho chức năng động (thiết kế trường, form, hiển thị, validate, tìm, lọc, thống kê, xuất, **nhập Excel bằng mã**).
3. **Chuyển đổi "Quá trình công tác"**: `chuc_vu` → lookup POSITION bắt buộc; thêm `chuc_danh` (lookup PROFESSIONAL_TITLE); giữ văn bản cũ ở `chuc_vu_ghi_cu`; seed cài mới; màn hình tạm **"Chuẩn hóa chức vụ cũ"** (xem + ADMIN gán hàng loạt).
4. **Tiêu chuẩn chức vụ** và **nguồn tiêu chí** (chuyên môn, LLCT, chứng chỉ, kinh nghiệm); seed 2 chức năng mới.
5. **Thư viện tệp** + hộp chọn ưu tiên tệp có sẵn.
6. **Quy hoạch** tối đa 3 mục/người.
7. **Bổ nhiệm › Rà soát tiêu chuẩn quy hoạch**: 2 tab, lý do từng tiêu chí, xuất Excel.

### 1.2 Ngoài phạm vi
- Nhánh 2 của Bổ nhiệm (chừa `/appointment/*`, không hiện menu).
- Đổi kiểu trường có dữ liệu qua giao diện (vẫn 409); chuyển đổi tự động cho trường văn bản khác ngoài `qua_trinh_cong_tac.chuc_vu`; khớp gần đúng; bảng alias.
- Tự điền `chuc_danh` cho dòng cũ; quy tắc liên trường (vd chức danh phải khớp chức vụ).
- Tiêu chuẩn khác (tuổi, sức khỏe, xếp loại, ngoại ngữ, tin học, hạn chứng chỉ); tiêu chuẩn theo khoa/phòng.
- Nhập Excel mục quy hoạch; quét tệp thả vào thư mục library; xóa vật lý tệp; xem trước tệp.
- Phê duyệt quy hoạch, in theo mẫu, nhắc hết nhiệm kỳ; phân biệt khoa/phòng.

### 1.3 Điều chỉnh so với ý gốc (và lý do)
| Ý gốc | Điều chỉnh | Lý do |
|-------|-----------|-------|
| "ĐDT cấp 1 … tăng dần" | Cấp 1 = thấp nhất (Đ4). | Khớp ĐDT < Phó < Trưởng. |
| `chuc_vu` bắt buộc chọn từ danh mục | Thêm **kiểu trường chung `lookup`** thay vì danh mục riêng của chức năng. | Danh mục riêng (`catalog`) sẽ nhân đôi danh mục Chức vụ → lệch dữ liệu, mất cấp bậc. |
| Đổi kiểu trường đã có dữ liệu | Chỉ qua **chuyển đổi hệ thống một lần**, có sao lưu trước, giữ văn bản gốc; giao diện vẫn cấm đổi kiểu. | Giữ quy tắc an toàn US-06; không mất dữ liệu. |
| Dòng cũ không khớp | Để trống + màn hình gán hàng loạt (không gán "Không"). | Tránh kết luận sai (Đ14). |
| Kinh nghiệm cấp liền kề | Tính từ Quá trình công tác (id chức vụ), không khớp chữ, không bảng riêng. | Theo Thuyen; dữ liệu có cấu trúc. |
| Tiêu chuẩn trình độ/LLCT/chứng chỉ | So với chức năng động qua cấu hình nguồn + xếp bậc. | Dữ liệu nằm ở chức năng động, ADMIN có thể đổi. |
| Thư mục library | Thư mục **mới** `uploads\library\`, tệp tên UUID, mở qua API. | Bảo mật + sao lưu sẵn có. |
| 2 nhóm kết quả | Thêm trạng thái "Chưa đủ dữ liệu". | Tránh kết luận sai khi thiếu dữ liệu. |
| Menu "Quản lý" | Nhóm "QUY HOẠCH – BỔ NHIỆM". | Không có menu "Quản lý". |

### 1.4 User stories & tiêu chí nghiệm thu

**QH-US1 Cấp bậc & mục "Không".** Là ADMIN, tôi muốn gán cấp bậc cho chức vụ và có lựa chọn "Không".
- `PATCH /api/lookups/POSITION/:id {rankLevel: 3}` → 200, GET trả `rankLevel`, audit có `rankLevel`. Ngoài 1–20 → 400; cho type khác POSITION → 400; `null` → bỏ cấp. USER → 403.
- Sau nâng cấp/cài mới có đúng 1 mục POSITION mã `KHONG` tên "Không", `rankLevel = null`. Gán cấp cho `KHONG` → 400; ẩn (`isActive=false`) → 409; xóa (bước 1) → 409 "Mục hệ thống, không xóa được"; đổi tên → 200.
- Chức vụ seed có cấp mặc định Đ4 nếu mã khớp và chưa có cấp.

**QH-US2 Kiểu trường "Danh mục hệ thống" (`lookup`).** Là ADMIN, tôi muốn trường chức năng động chọn từ danh mục chung.
- `POST /api/functions/:id/fields {type:"lookup", options:{lookupType:"POSITION"}}` → 201; thiếu/sai `lookupType` → 400; `catalogId` kèm `lookup` → 400. Đổi kiểu trường lookup có dữ liệu → 409 (như cũ).
- Lưu bản ghi: giá trị không phải số nguyên / id không tồn tại / sai `type` / đã ẩn hoặc xóa (khi đổi giá trị) → 400 theo `key`; giữ nguyên giá trị đã ẩn/xóa khi sửa trường khác → 200. Hiển thị tên, kèm "(đã ẩn)"/"(đã xóa)".
- Tìm "inRecords" khớp tên mục; trường `filterable` lọc `ff.<fieldId>=<id>` và thống kê `GET /api/stats/function-field/:fieldId` theo mục; xuất Excel hiện tên.
- Nhập Excel: biểu mẫu có cột theo `key`, sheet "Danh mục" liệt kê Mã + Tên các mục **đang hoạt động** của loại đó; ô nhận **mã** không phân biệt hoa/thường ("truongkhoa" nhận; "Trưởng khoa" → lỗi dòng); mã ẩn/xóa/sai loại → lỗi dòng; bắt buộc mà trống → lỗi dòng.
- Xóa/ẩn mục danh mục đang được bản ghi dùng qua trường lookup: impact bước 1 có "N bản ghi chức năng"; bản ghi cũ hiện "(đã ẩn)"/"(đã xóa)".

**QH-US3 Chuyển đổi Quá trình công tác & chuẩn hóa chức vụ cũ.** Là ADMIN, tôi muốn dữ liệu cũ được chuyển sang danh mục an toàn và xử lý được phần còn lại.
- Given DB cũ có 4 dòng `chuc_vu` = "  TRƯỞNG   khoa ", "Phó khoa", "Trưởng khoa Nội", "" When khởi động bản mới → có sao lưu trước nâng cấp; dòng 1 = id "Trưởng khoa", dòng 2 = id "Phó trưởng khoa" (G10), dòng 3 = trống (chờ), dòng 4 = id "Không"; mọi dòng có văn bản gốc ở `chuc_vu_ghi_cu`; trường `chuc_vu` thành `lookup` POSITION bắt buộc; có trường `chuc_danh` (lookup PROFESSIONAL_TITLE, không bắt buộc); `search_text`/chỉ mục lọc dựng lại; `data_conversions` có dòng `QTCT_CHUC_VU_V1` = `DONE` kèm thống kê; audit tóm tắt.
- Khởi động lần 2 → không chạy lại. Lỗi giữa chừng → không đổi gì (1 transaction), dịch vụ ghi log và vẫn chạy, trạng thái `FAILED` hiện ở `/admin/system`.
- Trường đã bị ADMIN xóa/đổi kiểu, hoặc chức năng đã xóa → bỏ qua, trạng thái `SKIPPED` + lý do; nguồn kinh nghiệm để trống (rà soát báo "Chưa cấu hình nguồn kinh nghiệm"). Cài mới → `NOT_NEEDED`, seed sẵn trường lookup.
- `node backend/dist/cli.js convert-qtct --dry-run` → in số dòng khớp / gán "Không" / chờ, kèm 20 chuỗi chờ nhiều nhất; không ghi DB.
- Sửa bản ghi cũ đang chờ → bắt buộc chọn chức vụ (400 nếu trống) — đúng quy tắc "bật bắt buộc" hiện có.
- `GET /api/planning/work-history/pending?view=text` → `{text, sample, rowCount, employeeCount}` của các dòng `chuc_vu` trống; `view=row&text=` → từng dòng (Mã CBVC, họ tên, ghi cũ, từ/đến ngày, link). ADMIN `POST /api/planning/work-history/bulk-assign {text, positionId, expectedCount}` → 200 `{updated}`; mỗi bản ghi `version` + 1, audit `UPDATE`, chỉ mục dựng lại; `expectedCount` lệch → 409 (dữ liệu đã đổi); chức vụ ẩn/xóa → 400; USER → 403; cổng ghi đóng → 503.

**QH-US4 Thư viện tệp.** Là USER, tôi muốn tải lên/tìm/tải xuống tệp dùng chung.
- PDF ≤ 10 MB → 201 `{id, duplicate:false}`; cùng nội dung → 200 `{id cũ, duplicate:true}`. Sai loại/chữ ký, > 10 MB, rỗng → 400; tên `..\..\x.pdf` → hiển thị `x.pdf`, tệp vẫn trong thư mục library.
- Tìm không dấu, phân trang ≤ 100; tải xuống đúng nội dung, tên tiếng Việt; 404/401.
- ADMIN xóa 2 bước: đang dùng → 409; không dùng → xóa mềm, khôi phục được; USER → 403. Có trong bản sao lưu; job dọn 24 giờ không xóa.

**QH-US5 Tiêu chuẩn chức vụ & nguồn tiêu chí.** Là ADMIN, tôi muốn khai báo tiêu chuẩn và nơi lấy dữ liệu.
- `PUT /api/position-standards/:positionId` (4 tiêu chí) → 200; chức vụ không có cấp → 409; quy tắc chứng chỉ sai / mục chưa xếp bậc / `minLowerYears` ngoài 0–40 → 400; USER → 403.
- `PUT /api/planning/criteria-sources/PRO|POLITICAL|MGMT_CERT {functionId, fieldId, ranks}` → 200; trường không phải `catalog` → 400.
- `PUT /api/planning/criteria-sources/EXPERIENCE {functionId, fieldMap:{fromFieldId, toFieldId, positionFieldId, typeFieldId?, excludedTypeItemIds[]}}` → 200; `from`/`to` không phải `date`, `position` không phải `lookup` POSITION, `type` không phải `catalog`, trường khác chức năng → 400.
- Xóa chức năng/trường đang là nguồn → 409.

**QH-US6 Quy hoạch.** Là USER, tôi muốn ghi tối đa 3 chức vụ quy hoạch.
- Hợp lệ → 201 có `slot`; đủ 3 → 409 `PLANNING_LIMIT` (cả khi 2 request đồng thời); trùng chức vụ + khoa/phòng → 409 `PLANNING_DUPLICATE`.
- Chức vụ không có cấp (gồm "Không") / ẩn, khoa/phòng ẩn/xóa, năm sai, `libraryFileId` sai → 400; `LEFT` → 400; 404; `version` cũ → 409.
- ADMIN xóa 2 bước (không xóa tệp); khôi phục khi đủ 3/trùng → 409.

**QH-US7 Rà soát tiêu chuẩn quy hoạch.** Là USER, tôi muốn chọn chức vụ + khoa/phòng để xem ai đạt/chưa đạt.
- `GET /api/appointment/review?positionId=P&departmentId=D` → 200 `{position, department, standard, standardConfigured, qualified:{sameDepartment, equivalentElsewhere}, notQualified, warnings:{pendingRows, invalidRows}}`; mỗi người: `staffCode`, họ tên, khoa/phòng, mục quy hoạch, `overall` (`QUALIFIED|NOT_QUALIFIED|INSUFFICIENT_DATA`), `criteria[]` (`PASS|FAIL|NO_DATA|NOT_REQUIRED` + lý do + `warnings[]`).
- Bộ A–G: A (quy hoạch P tại D, đủ chuẩn) → `sameDepartment`; B (chức vụ khác cùng cấp tại E, đủ chuẩn) → `equivalentElsewhere`; C (P tại D, CĐ khi yêu cầu ĐH) → `notQualified` "Trình độ chuyên môn: Cao đẳng, yêu cầu tối thiểu Đại học"; E (P tại D, chưa có LLCT) → `INSUFFICIENT_DATA` "Chưa có dữ liệu Lý luận chính trị"; F (cấp 3 tại E, không đạt) → không xuất hiện; G (`LEFT`/hết nhiệm kỳ) → chỉ khi bật `includeLeft`/`includeExpired`.
- Kinh nghiệm (xét Trưởng khoa, r' = 2, yêu cầu 2 năm): H có 2 dòng "Phó trưởng khoa" chồng lấn, dòng sau `den_ngay` trống → `PASS`; I chỉ có 1 dòng `chuc_vu` trống (chờ chuẩn hóa) → `NO_DATA` "1 dòng Quá trình công tác chưa chọn chức vụ"; K 1 năm Phó trưởng khoa → `FAIL` "Đã giữ cấp ≥ 2 tổng 1,0 năm, yêu cầu 2 năm"; L đang giữ Phó trưởng khoa (`position_id`), không có dòng → `NO_DATA` "Đang giữ … nhưng chưa có ngày bổ nhiệm"; M dòng khớp nhưng `loai` = Nghỉ việc → bị loại; N chỉ có dòng "Không"/"Nhân viên" → `FAIL` "Chưa giữ chức vụ cấp ≥ 2".
- Người ở cả 2 nhóm → nhóm 1. Không ai → rỗng. Chức vụ không có cấp → 409; 404; thiếu tham số 400; chưa có tiêu chuẩn → `standardConfigured=false`; 401.
- Xuất `ra-soat-<mã chức vụ>-<mã khoa>-YYYYMMDD.xlsx`: sheet "Đạt tiêu chuẩn" (cột Nhóm) và "Chưa đạt" (1 cột/tiêu chí + Lý do); ô bắt đầu `= + - @` là văn bản. Hiệu năng Đ9.

---

## 2. Thiết kế dữ liệu — migration `005_planning` (thêm cuối `backend/src/db/migrations/index.ts`)

| Bảng/cột | Nội dung | Ràng buộc |
|----------|----------|-----------|
| `function_fields.type` | thêm giá trị `'lookup'`; `options.lookupType` | SQLite không sửa được CHECK → **dựng lại bảng** `function_fields` (tạo bảng mới, chép, xóa, đổi tên, tạo lại index) trong migration với `PRAGMA defer_foreign_keys=ON` (có test FK `record_filter_values.field_id` còn đúng) |
| `lookup_items.rank_level` | INTEGER NULL | CHECK NULL hoặc 1–20; service chỉ cho POSITION, cấm cho `KHONG` |
| mục `lookup_items` POSITION `KHONG` | "Không", `sort_order` 0 | chèn nếu chưa có mã `KHONG`; có rồi → dùng lại, đặt `rank_level` NULL, `is_active` 1, khôi phục nếu đã xóa mềm |
| `data_conversions` | `name` PK, `status` (`DONE`,`SKIPPED`,`NOT_NEEDED`,`FAILED`), `details` JSON (số dòng, `legacyFieldKey`, lý do), `created_at`, `updated_at` | không xóa |
| `library_files` | `uuid` UNIQUE, `original_name`, `display_name?`, `mime`, `size`, `sha256`, `search_text`, `version`, audit/xóa mềm | UNIQUE `sha256` WHERE `deleted_at IS NULL` |
| `criteria_sources` | `criterion` PK (`PRO`,`POLITICAL`,`MGMT_CERT`,`EXPERIENCE`), `function_id`, `field_id?`, `field_map?` JSON (chỉ EXPERIENCE), `updated_*` | — |
| `criteria_item_ranks` | `criterion`, `catalog_item_id`, `rank_value` 1–20 | PK 2 cột |
| `position_standards` | `position_id` PK, `min_pro_item_id?`, `min_political_item_id?`, `cert_mode`, `require_lower_experience`, `min_lower_years` (0), `note?`, `version` | — |
| `position_standard_certs` | `position_id`, `catalog_item_id` | PK 2 cột |
| `planning_entries` | `employee_id`, `slot` 1–3, `position_id`, `department_id`, `term_start_year`, `term_end_year`, `decision_no?`, `library_file_id?`, `version`, audit/xóa mềm | CHECK slot, năm; **UNIQUE (`employee_id`,`slot`) WHERE `deleted_at IS NULL`**; UNIQUE (`employee_id`,`position_id`,`department_id`) WHERE `deleted_at IS NULL`; index (`position_id`,`department_id`), (`library_file_id`) |

**Tối đa 3 — 2 lớp:** service đếm + cấp slot trong transaction (409 `PLANNING_LIMIT`); DB chốt bằng UNIQUE (employee, slot) + CHECK, lỗi UNIQUE → 409.

**Seed trong migration (idempotent theo `code`):** chức năng `ly_luan_chinh_tri` (danh mục "Trình độ LLCT": `SO_CAP`, `TRUNG_CAP`, `CAO_CAP`, `CU_NHAN`; trường: Trình độ* (DM)[L], Nơi đào tạo, Năm tốt nghiệp, Số văn bằng, Tệp) và `chung_chi_boi_duong` (danh mục "Loại chứng chỉ": QLNN ngạch chuyên viên, QLNN ngạch chuyên viên chính, Quản lý bệnh viện, Bồi dưỡng lãnh đạo cấp phòng, Khác; trường: Loại chứng chỉ* (DM)[L], Nơi cấp, Ngày cấp, Số chứng chỉ, Tệp); bậc mặc định Đ2; `rank_level` mặc định Đ4 cho mã seed (`DIEUDUONGTRUONG`, `KYTHUATVIENTRUONG` = 1; `PHOTRUONGKHOA`, `PHOTRUONGPHONG` = 2; `TRUONGKHOA`, `TRUONGPHONG` = 3; `PHOGIAMDOC` = 4; `GIAMDOC` = 5); nguồn tiêu chí PRO/POLITICAL/MGMT_CERT. Nguồn EXPERIENCE do bước chuyển đổi (4.1) đặt.
**Cài mới:** `db/seed/functions.ts` sửa "Quá trình công tác": `chuc_vu` = `lookup` POSITION **bắt buộc**, thêm `chuc_danh` = `lookup` PROFESSIONAL_TITLE (sau `chuc_vu`); không có `chuc_vu_ghi_cu`; `lookups-data.ts` thêm `KHONG`. Chuyển đổi ghi `NOT_NEEDED`.

---

## 3. API (tiền tố `/api`; lỗi/CSRF/cổng ghi theo PLAN 5.3)

| Method | Đường dẫn | Quyền | Mã lỗi chính |
|--------|-----------|-------|--------------|
| GET/POST/PATCH | `/lookups/POSITION[/:id]` (+ `rankLevel`, `isSystem`) | đọc mọi; ghi ADMIN | 400; 409 ẩn/xóa `KHONG` |
| POST/PATCH | `/functions/:id/fields`, `/fields/:id` (+ `type:"lookup"`, `options.lookupType`) | ADMIN | 400, 409 đổi kiểu |
| GET | `/functions` (trường lookup kèm `lookupType`) | mọi | — |
| GET/POST, PATCH | `/employees/:id/records…` (giá trị lookup = id) | mọi | 400 theo `key` |
| GET/POST | `/imports/templates/functions/:id`, `/imports/validate` (cột lookup nhận mã) | như cũ | lỗi dòng |
| GET | `/planning/conversions` | ADMIN | trạng thái `data_conversions` |
| GET | `/planning/work-history/pending?view=text\|row&text=&departmentId=&q=&page=` | mọi | 409 chưa có trường ghi cũ/nguồn |
| POST | `/planning/work-history/bulk-assign` `{text, positionId, expectedCount}` | ADMIN | 400, 409 lệch số, 503 |
| GET | `/library?q=&page=&pageSize=` · POST `/library` · GET `/library/:id/download` | mọi | 400, 404 |
| PATCH / DELETE | `/library/:id` (entity `libraryFile`) | ADMIN | 409 đang dùng |
| GET / PUT | `/planning/criteria-sources[/:criterion]` | đọc mọi; ghi ADMIN | 400 |
| GET / GET, PUT | `/position-standards`, `/position-standards/:positionId` | đọc mọi; ghi ADMIN | 400, 404, 409 |
| GET/POST, PATCH | `/employees/:id/planning-entries[/:entryId]` | mọi | 400, 404, 409 |
| GET | `/planning-entries?positionId=&departmentId=&unitId=&q=&activeOnly=&page=` | mọi | — |
| DELETE | `/planning-entries/:id` (entity `planningEntry`) | ADMIN | 400 token |
| GET | `/appointment/review?positionId=&departmentId=&includeExpired=&includeLeft=` · `/appointment/review/export?…` | mọi | 400, 404, 409 |

Impact khi xóa mục danh mục chung: thêm "N bản ghi chức năng" (đếm qua mọi trường lookup cùng loại, hàm đọc JSON trong `dialect.ts`) và với chức vụ/khoa phòng: "N mục quy hoạch".

---

## 4. Chuyển đổi & thuật toán

### 4.1 Chuyển đổi "Quá trình công tác" (`backend/src/conversions/qtct-chuc-vu.ts`) — thứ tự bắt buộc
Chạy khi khởi động, **sau** `migrateSafely` (đã tự sao lưu DB vì có migration 005 chờ) và **trước** khi mở cổng HTTP; 1 transaction; idempotent theo `data_conversions.name = 'QTCT_CHUC_VU_V1'`.
1. Đã có dòng `QTCT_CHUC_VU_V1` → dừng.
2. Tìm chức năng `qua_trinh_cong_tac` chưa xóa và trường `chuc_vu` chưa xóa. Trường đã là `lookup` POSITION → `NOT_NEEDED`. Không có chức năng/trường, hoặc kiểu khác `text` → `SKIPPED` (lý do), dừng (ADMIN tự tạo trường lookup và cấu hình nguồn).
3. Tạo trường text `chuc_vu_ghi_cu` "Chức vụ (ghi cũ)" ngay sau `chuc_vu`, không bắt buộc, không lọc, hiện ở bảng (key đã tồn tại → thêm hậu tố `_2`, `_3`…; lưu key vào `details.legacyFieldKey`).
4. Dựng bảng khớp: `normPos(s)` = `normalize()` (bỏ dấu, đ→d, chữ thường) + gộp khoảng trắng + trim; khóa = tên và mã của mọi chức vụ chưa xóa (kể cả đang ẩn) + tên gọi phổ biến G10; khóa trỏ ≥ 2 chức vụ → "trùng".
5. Với **mọi** bản ghi của chức năng (kể cả đã xóa mềm, để khôi phục vẫn đúng): văn bản gốc khác rỗng → chép vào `chuc_vu_ghi_cu`; rỗng → `chuc_vu = id KHONG` (G4); khớp 1 chức vụ → `chuc_vu = id`; không khớp/trùng → xóa khóa `chuc_vu` (chờ xử lý, G3). Không đổi `version` (chuyển đổi hệ thống), không đổi `updated_by`.
6. Đổi trường `chuc_vu`: `type='lookup'`, `options={"lookupType":"POSITION"}`, `required=1`. Bản ghi đang trống chỉ bị bắt chọn khi được sửa (quy tắc US-06 hiện có).
7. Tạo trường `chuc_danh` "Chức danh" `lookup` PROFESSIONAL_TITLE, không bắt buộc, sau `chuc_vu` (key trùng → hậu tố).
8. Dựng lại `search_text` và `record_filter_values` của các bản ghi (dùng `records/indexer.ts`).
9. Đặt nguồn EXPERIENCE = (`qua_trinh_cong_tac`, `tu_ngay`, `den_ngay`, `chuc_vu`, `loai`, loại bị loại = mục mã `NGHIVIEC` nếu có) nếu nguồn đang trống.
10. Ghi `data_conversions` `DONE` + thống kê (khớp / gán Không / chờ / tổng), audit `UPDATE` entity `field` cho 3 trường và 1 audit tóm tắt entity `dataConversion`. Lỗi bất kỳ → ROLLBACK, ghi `FAILED` (transaction riêng), log `error`, dịch vụ vẫn chạy với dữ liệu cũ; khởi động sau thử lại.
- `cli.js convert-qtct --dry-run`: chạy bước 2–5 trên bộ nhớ, in báo cáo, không ghi — dùng trước khi nâng cấp để Thuyen ước lượng việc chuẩn hóa.
- **Sau khi chuẩn hóa xong** (0 dòng chờ): ADMIN có thể xóa trường `chuc_vu_ghi_cu` (2 bước; giá trị JSON vẫn giữ theo quy tắc xóa trường).

### 4.2 Gán hàng loạt (`backend/src/modules/planning/pending.ts`)
- "Dòng chờ" = bản ghi chưa xóa, nhân sự chưa xóa, `chuc_vu` trống. Nhóm theo `normPos(chuc_vu_ghi_cu)` (trống → nhóm "(không có ghi cũ)").
- `bulk-assign`: trong 1 transaction, chọn lại dòng chờ có cùng chuỗi chuẩn hóa; số dòng ≠ `expectedCount` → 409; đặt `chuc_vu`, `version` + 1, `updated_by`, audit `UPDATE` (kèm `employee_id`), dựng lại chỉ mục. Đi qua cổng ghi như mọi request ghi.

### 4.3 Rà soát (`backend/src/modules/appointment/review.ts` hàm thuần + `loader.ts`)
1. P là POSITION chưa xóa có `rank_level = r` (không → 409); D khoa/phòng chưa xóa (404). `today`, `year` giờ VN.
2. Nạp tiêu chuẩn S (không có → `standardConfigured=false`, mọi tiêu chí `NOT_REQUIRED`), nguồn tiêu chí, bậc.
3. Ứng viên (1 truy vấn JOIN): mục chưa xóa; nhân sự chưa xóa, `WORKING` (trừ `includeLeft`); `term_end_year >= year` (trừ `includeExpired`). Nhóm 1: `position_id = P AND department_id = D`; Nhóm 2: `rank_level = r AND department_id <> D`, trừ người đã ở Nhóm 1; nhiều mục → 1 dòng.
4. Nạp theo lô (≤ 500 id): bản ghi chưa xóa của các chức năng nguồn (đọc `data` trong bộ nhớ), `employees.position_id`, bảng `id → rank_level` của POSITION.
5. Tiêu chí:
   - **Chuyên môn / LLCT:** S không đặt mức → `NOT_REQUIRED`; nguồn chưa cấu hình/đã hỏng → `NO_DATA` "Chưa cấu hình nguồn dữ liệu"; không có bản ghi nào mang mục đã xếp bậc → `NO_DATA` "Chưa có dữ liệu …"; bậc cao nhất ≥ tối thiểu → `PASS`, ngược lại `FAIL` "…: <mục cao nhất>, yêu cầu tối thiểu <mục>".
   - **Chứng chỉ:** `NONE` → `NOT_REQUIRED`; không có bản ghi nào → `NO_DATA`; `ANY_OF` có ≥ 1 mục trong danh sách / `SPECIFIC` có đúng mục → `PASS`; khác → `FAIL` "Thiếu chứng chỉ: …; đang có: …".
   - **Kinh nghiệm:**
     a. Tắt → `NOT_REQUIRED`. r' = cấp lớn nhất < r trong POSITION chưa xóa **có cấp** ("Không" và chức vụ không cấp bị bỏ); không có → `NOT_REQUIRED`. Nguồn hỏng → `NO_DATA` "Chưa cấu hình nguồn kinh nghiệm".
     b. Mỗi bản ghi nguồn: `loai` ∈ loại bị loại → bỏ (G1). `chuc_vu` trống → `pending++`. Chức vụ có cấp trống (gồm "Không") hoặc < r' → bỏ. Ngày sai (G7) → `invalid++`.
     c. Khoảng [`tu_ngay`, `den_ngay` ?? `today`] gồm cả ngày đầu và ngày cuối (cộng 1 ngày mỗi khoảng; 2020-01-01..2021-12-31 = 2 năm), `den_ngay` > `today` thì cắt về `today`, `tu_ngay` > `today` thì `invalid++`; gộp chồng lấn/liền kề, `years` = ngày / 365,25.
     d. `curHeld` = `employees.position_id` có cấp ≥ r'; `curDated` = có dòng cùng chức vụ đó, `den_ngay` trống.
     e. `min_lower_years = 0`: có khoảng hợp lệ hoặc `curHeld` → `PASS` (G6). `> 0`: `years ≥ N` → `PASS`. Chưa PASS: `pending + invalid > 0` → `NO_DATA` "N dòng Quá trình công tác chưa chọn chức vụ / sai ngày" (kèm link màn hình chuẩn hóa/hồ sơ); hoặc `curHeld && !curDated` → `NO_DATA` "Đang giữ <chức vụ> nhưng chưa có ngày bổ nhiệm"; còn lại → `FAIL` "Đã giữ cấp ≥ r' tổng x năm, yêu cầu N năm" / "Chưa giữ chức vụ cấp ≥ r'". PASS mà vẫn có dòng chờ → giữ PASS + `warnings[]`.
6. Kết luận: có FAIL → `NOT_QUALIFIED`; có NO_DATA → `INSUFFICIENT_DATA`; còn lại `QUALIFIED`.
7. Phân tab: `sameDepartment` = Nhóm 1 & QUALIFIED; `equivalentElsewhere` = Nhóm 2 & QUALIFIED; `notQualified` = Nhóm 1 & (NOT_QUALIFIED | INSUFFICIENT_DATA). Sắp xếp họ tên không dấu, rồi Mã CBVC.

---

## 5. Tác động lên code hiện có

| File | Thay đổi |
|------|----------|
| `backend/src/db/migrations/{index,005_planning}.ts`, `backend/src/db/schema.ts` | migration (gồm dựng lại `function_fields`), kiểu `FieldType` thêm `lookup`, bảng mới |
| `backend/src/modules/functions/{schemas,fields-service,entity}.ts` | kiểu `lookup` + `options.lookupType`; chặn xóa trường/chức năng là nguồn tiêu chí |
| `backend/src/modules/records/{dynamic-validator,service,indexer}.ts` | validate lookup, `search_text` (tên mục), chỉ mục lọc |
| `backend/src/modules/employees/{list-query,export}.ts`, `backend/src/modules/stats/service.ts` | lọc `ff.`, xuất tên, thống kê theo trường lookup |
| `backend/src/modules/import/{template,columns,columns-function,function-importer}.ts` | cột lookup nhận mã, sheet "Danh mục", lỗi dòng |
| `backend/src/lib/code-list.ts`, `backend/src/modules/lookups/{routes,specs,entity}.ts`, `backend/src/modules/departments/entity.ts` | `rankLevel`, bảo vệ `KHONG`, impact (bản ghi lookup, mục quy hoạch) |
| `backend/src/db/dialect.ts` | hàm đếm bản ghi theo giá trị JSON (impact) |
| `backend/src/lib/files.ts` | khu lưu `uploads/library`, SHA-256 |
| `backend/src/server.ts`, `backend/src/cli.ts`, mới `backend/src/conversions/qtct-chuc-vu.ts` | chạy chuyển đổi sau migrate, lệnh `convert-qtct --dry-run` |
| `backend/src/db/seed/{functions,lookups-data,demo,large,sample-data}.ts` | QTCT kiểu lookup + `chuc_danh`, `KHONG`, 2 chức năng mới, dữ liệu mẫu |
| `backend/src/app.ts`; mới `backend/src/modules/{library,planning,position-standards,appointment}/*` | router + module mới |
| `frontend/src/features/dynamic/{FieldInput,FieldDisplay,buildZod,FunctionFilter,RecordFormModal}.tsx`, `frontend/src/api/functions.ts` | hiển thị/nhập/lọc trường lookup (Combobox từ `/api/lookups/:type`) |
| `frontend/src/pages/admin/functions/{FieldModal,PreviewTab}.tsx`, `frontend/src/pages/stats/StatsPage.tsx` | chọn kiểu "Danh mục hệ thống", thống kê |
| `frontend/src/pages/admin/lookups/{LookupsPage,ItemModal}.tsx`, `frontend/src/api/lookupAdmin.ts` | cột Cấp bậc, khóa thao tác với mục hệ thống |
| `frontend/src/pages/admin/system/SystemPage.tsx` | hiện trạng thái chuyển đổi |
| `frontend/src/components/layout/Sidebar.tsx`, `frontend/src/router.tsx`, `frontend/src/pages/employees/{Edit,View}.tsx` | menu, route, tab "Quy hoạch" |
| Mới: `frontend/src/api/{library,planning,positionStandards,appointment}.ts`, `frontend/src/components/ui/LibraryPicker.tsx`, `frontend/src/pages/{library,planning,appointment}/*`, `frontend/src/pages/admin/position-standards/*` | màn hình mới |
| `docs/UI-SPEC.md`, `docs/ADMIN-GUIDE.md` | mục mới |

---

## 6. Danh sách task

Quy ước như PLAN.md mục 6 (1 phiên/task; backend kèm test, `npm test -w backend` xanh mới `[x]`; UI chỉ ghi `docs/UI-SPEC.md`, song song backend; frontend chờ task UI). Ước lượng: S ≤ 2 giờ, M ≈ nửa ngày, L ≈ 1 ngày.

### 6.1 [BACKEND]
- [x] QH-B01 — Migration `005_planning`, kiểu Kysely, seed mặc định
  Phụ thuộc: — | Agent: coder | File: `backend/src/db/migrations/{005_planning,index}.ts`, `backend/src/db/schema.ts`, `backend/src/db/seed/{functions,lookups-data}.ts`, `backend/tests/planning-migration.test.ts` | Ước lượng: L
  Xong khi: bảng/index/CHECK mục 2; `function_fields` nhận `type='lookup'`, dữ liệu/index/FK sau dựng lại còn nguyên (đếm dòng, `PRAGMA foreign_key_check` rỗng); slot 4 / trùng slot → lỗi DB; mục `KHONG` có đúng 1 (cả khi DB đã có `KHONG` đã xóa mềm); chạy 2 lần không lỗi; DB cũ có 2 chức năng mới, cấp bậc, nguồn PRO/POLITICAL/MGMT_CERT; cài mới: QTCT có `chuc_vu` lookup bắt buộc + `chuc_danh`.
  Ghi chú thực hiện: migration chỉ seed mặc định khi DB đã có dữ liệu; cài mới do `seedBase` gọi cùng `applyPlanningDefaults` (`seed/planning-defaults.ts`). 2 chức năng LLCT/Chứng chỉ ở `PLANNING_FUNCTIONS` (không thêm vào `DEFAULT_FUNCTIONS`); `seed.test.ts` cập nhật 9→11 chức năng, `backup-migrate.test.ts` thêm `005_planning`. Thêm tối thiểu ngoài danh sách file: `records/dynamic-validator.ts` (case `lookup` tạm, QH-B02 thay), `functions/schemas.ts` (`lookupType?` trong `FieldOptions`), `seed/sample-data.ts` (sinh giá trị lookup cho demo), `seed/{base,function-insert}.ts`.
- [x] QH-B02 — Kiểu trường `lookup`: định nghĩa, validate, bản ghi, tìm, lọc, thống kê, xuất, impact
  Phụ thuộc: QH-B01 | Agent: coder | File: `backend/src/modules/functions/{schemas,fields-service}.ts`, `backend/src/modules/records/{dynamic-validator,service,indexer}.ts`, `backend/src/modules/employees/{list-query,export}.ts`, `backend/src/modules/stats/service.ts`, `backend/src/modules/lookups/entity.ts`, `backend/src/db/dialect.ts`, `backend/tests/field-lookup.test.ts` | Ước lượng: L
  Xong khi: test QH-US2 phần API (tạo trường 201/400, đổi kiểu 409, lưu bản ghi 400/200 với mục ẩn/xóa, `inRecords`, `ff.`, thống kê, xuất tên, impact "N bản ghi chức năng"); test cũ của chức năng động xanh.
  Ghi chú thực hiện: `ValidatorContext.lookups` (nạp mọi mục thuộc loại mà trường lookup trỏ tới, gồm ẩn/xóa); `buildRecordSearchText` thêm tham số `lookups` (mặc định rỗng); `countRecordsUsingLookupItem` ở `functions/shared.ts` (impact luôn thêm "N bản ghi chức năng"); `jsonExtract` nay nhận khóa có chữ hoa (`lookupType`). Không cần sửa `dialect.ts` ngoài đó.
- [x] QH-B03 — Nhập Excel cho trường `lookup`
  Phụ thuộc: QH-B02 | Agent: coder | File: `backend/src/modules/import/{template,columns,columns-function,function-importer}.ts`, `backend/tests/import-lookup.test.ts` | Ước lượng: M
  Xong khi: biểu mẫu QTCT có cột `chuc_vu` (" *") và `chuc_danh`, sheet "Danh mục" có Chức vụ (gồm `KHONG`) và CDNN đang hoạt động; mã không phân biệt hoa/thường nhận; tên/mã ẩn/xóa/sai loại/trống khi bắt buộc → lỗi dòng; phát hiện trùng hoạt động với giá trị lookup; test nhập cũ xanh.
  Ghi chú thực hiện: `buildFunctionColumns(definition, lookupChoices)` + `loadLookupChoices` (mục hoạt động, chưa xóa); cột kind `lookup` có `lookupType` (chỉ vào băm khi có, nên băm biểu mẫu cũ không đổi); trùng hoạt động dùng id nên không cần sửa `duplicates.ts`.
- [x] QH-B04 — Cấp bậc chức vụ & mục hệ thống "Không"
  Phụ thuộc: QH-B01 | Agent: coder | File: `backend/src/lib/code-list.ts`, `backend/src/modules/lookups/{routes,specs,entity}.ts`, `backend/src/modules/departments/entity.ts`, `backend/tests/lookups-rank.test.ts` | Ước lượng: S
  Xong khi: test QH-US1 (gồm `KHONG`: cấp → 400, ẩn → 409, xóa → 409, đổi tên 200; `isSystem` trong GET); impact chức vụ/khoa có số mục quy hoạch.
  Ghi chú thực hiện: thêm `guardDelete` vào `SoftDeleteEntity` (chạy ở bước 1 và khi xóa) nên cần sửa thêm `lib/soft-delete.ts`, `modules/delete-requests/routes.ts`; `updateLookupSchema` + `guard` trong `updateItem`; `rankLevel`/`isSystem` chỉ có ở mục danh mục chung; audit có `rankLevel` cho POSITION.
- [x] QH-B05 — Chuyển đổi Quá trình công tác + lệnh dry-run + trạng thái
  Phụ thuộc: QH-B02, QH-B04 | Agent: coder | File: `backend/src/conversions/qtct-chuc-vu.ts`, `backend/src/server.ts`, `backend/src/cli.ts`, `backend/src/modules/planning/routes.ts` (`GET /planning/conversions`), `backend/tests/qtct-conversion.test.ts` | Ước lượng: L
  Xong khi: test QH-US3 phần chuyển đổi (4 dòng mẫu, bản ghi đã xóa mềm cũng chuyển, key trùng → hậu tố, `NOT_NEEDED`/`SKIPPED`/`FAILED` + ROLLBACK, chạy lại không đổi gì, `search_text`/chỉ mục đúng, nguồn EXPERIENCE được đặt, audit); dry-run không ghi; 30.000 dòng ≤ 15 s.
  Ghi chú thực hiện: `loadRecordContext(tx, functionId, existing?)` nhận thêm dữ liệu bản ghi để nạp tên tệp khi dựng `search_text` (sửa `records/service.ts`); thêm `app.ts` mount `/planning`; `cli convert-qtct` chỉ chấp nhận `--dry-run`; trường mới audit `UPDATE` entity `field` (before rỗng) theo 4.1; lỗi → `FAILED` và lần khởi động sau thử lại (không chặn bởi bước 1); nếu thiếu mục `KHONG` (DB rỗng chưa seed) dòng trống thành "chờ"; thứ tự trường: chuc_vu, chuc_vu_ghi_cu, chuc_danh; `rebuildFieldIndex` chỉ dựng lại chỉ mục của `chuc_vu` (trường duy nhất đổi kiểu).
- [x] QH-B06 — Thư viện tệp
  Phụ thuộc: QH-B01 | Agent: coder | File: `backend/src/lib/files.ts`, `backend/src/modules/library/{routes,service,entity}.ts`, `backend/src/app.ts`, `backend/tests/library.test.ts` | Ước lượng: M
  Xong khi: test QH-US4 đầy đủ (trùng SHA-256, path traversal trong tên, chữ ký, cỡ, 404/401, xóa 409/xóa mềm/khôi phục, không bị job dọn, có trong sao lưu).
  Ghi chú thực hiện: `lib/files.ts` thêm `StorageKind` (`LIBRARY` → `uploads/library`, quy tắc như tệp đính kèm, `FileRecord.kind` mở rộng); thêm `modules/library/{routes,service,entity}.ts`, đăng ký entity `libraryFile` trong `delete-requests/entities.ts` (xóa 2 bước dùng khung chung `DELETE /api/library/:id`, thùng rác/khôi phục sẵn có; khôi phục khi đã có tệp cùng SHA-256 → 409); PATCH `{displayName|null, version}` (409 `VERSION_CONFLICT`); tải xuống dùng tên hiển thị + đuôi gốc; tải lên trùng thấy cả tệp đã xóa mềm thì tạo mới.
- [x] QH-B07 — Nguồn tiêu chí (gồm kinh nghiệm) & chặn xóa nguồn
  Phụ thuộc: QH-B02 | Agent: coder | File: `backend/src/modules/planning/{criteria,routes}.ts`, `backend/src/modules/functions/entity.ts`, `backend/tests/criteria-sources.test.ts` | Ước lượng: M
  Xong khi: test QH-US5 phần nguồn (`position` phải `lookup` POSITION; các lỗi 400; xóa nguồn 409; USER 403; audit).
  Ghi chú: `ranks` = `[{catalogItemId, rankValue}]` (thay toàn bộ); `GET /planning/criteria-sources[/:criterion]` trả `null` cho nguồn chưa đặt; chặn xóa ở `onDelete` của `function`/`field` (kể cả trường trong `fieldMap`).
- [x] QH-B08 — Danh sách dòng chờ & gán hàng loạt
  Phụ thuộc: QH-B05 | Agent: coder | File: `backend/src/modules/planning/{pending,routes}.ts`, `backend/tests/work-history-pending.test.ts` | Ước lượng: M
  Xong khi: test QH-US3 phần chuẩn hóa (`view=text|row`, 409 lệch `expectedCount`, 400 chức vụ ẩn, 403, 503 khi cổng đóng, `version` + 1, audit từng bản ghi, chuỗi biến khỏi danh sách).
  Ghi chú: `view=text` trả `{text, sample[≤3 biến thể], rowCount, employeeCount}` (lọc `q` theo chuỗi, không lọc khoa/phòng để `expectedCount` luôn khớp với `bulk-assign`); `view=row` bắt buộc `text` (rỗng = nhóm không có ghi cũ), lọc `departmentId`, `q` (mã/họ tên). Chưa chuyển đổi `DONE` → 409; lệch số dòng → 409 `PENDING_COUNT_MISMATCH`.
- [x] QH-B09 — Tiêu chuẩn chức vụ
  Phụ thuộc: QH-B04, QH-B07 | Agent: coder | File: `backend/src/modules/position-standards/{routes,service,schemas}.ts`, `backend/src/app.ts`, `backend/tests/position-standards.test.ts` | Ước lượng: S
  Xong khi: test QH-US5 phần tiêu chuẩn; GET danh sách mọi chức vụ có cấp kèm cờ đã khai báo.
  Ghi chú: DTO `{positionId, code, name, rankLevel, isActive, configured, minProItemId, minPoliticalItemId, certMode, certItemIds, requireLowerExperience, minLowerYears, note, version, updatedAt}`; chưa khai báo → mặc định, `version` 0. PUT: `SPECIFIC` đúng 1 chứng chỉ, `ANY` ≥ 1, `NONE` không có; mọi mục phải đã xếp bậc ở nguồn tương ứng; `version` tùy chọn (lệch → 409 `VERSION_CONFLICT`); chức vụ không cấp/`KHONG` → 409 `POSITION_NO_RANK` (cả GET một chức vụ).
- [x] QH-B10 — Quy hoạch: CRUD, tối đa 3, danh sách
  Phụ thuộc: QH-B04, QH-B06 | Agent: coder | File: `backend/src/modules/planning/{entries-routes,entries-service,entity,schemas}.ts`, `backend/src/app.ts`, `backend/tests/planning-entries.test.ts` | Ước lượng: M
  Xong khi: test QH-US6 đầy đủ (gồm "Không" → 400, đồng thời, khôi phục 409); `GET /planning-entries` lọc + phân trang + `staffCode`.
  Ghi chú: slot trống nhỏ nhất; PATCH một phần (bắt buộc `version`; chỉ kiểm tra lại chức vụ/khoa/tệp khi đổi; không đổi gì thì không tăng version); `unitId` lọc theo đơn vị của khoa/phòng quy hoạch; `activeOnly` = nhân sự `WORKING` và `term_end_year` >= năm hiện tại; khôi phục giữ slot cũ nếu trống, không thì lấy slot trống nhỏ nhất; thêm sửa `delete-requests/entities.ts` để đăng ký entity.
- [x] QH-B11 — Thuật toán & API rà soát
  Phụ thuộc: QH-B05, QH-B09, QH-B10 | Agent: coder | File: `backend/src/modules/appointment/{review,loader,routes}.ts`, `backend/src/app.ts`, `backend/tests/appointment-review.test.ts` | Ước lượng: L
  Xong khi: test hàm thuần mọi nhánh 4.3 (r' bỏ qua "Không"/chức vụ không cấp, dòng chờ → NO_DATA không phải FAIL, PASS kèm cảnh báo, gộp chồng lấn, loại Nghỉ việc, sai ngày, `curHeld`); test API bộ A–N; 400/404/409/401.
  Ghi chú: `getStandard` (QH-B09) dùng lại để trả 404/409 `POSITION_NO_RANK` và DTO tiêu chuẩn; nguồn hỏng chỉ biến tiêu chí tương ứng thành `NO_DATA` (không 500); `warnings.pendingRows/invalidRows` = tổng dòng QTCT chờ/sai ngày của mọi ứng viên đã xét; số năm hiển thị làm tròn 1 chữ số thập phân; mục `entries` của người nhóm 1 chỉ gồm mục (P, D).
- [x] QH-B12 — Xuất Excel rà soát
  Phụ thuộc: QH-B11 | Agent: coder | File: `backend/src/modules/appointment/{export,routes}.ts`, `backend/tests/appointment-export.test.ts` | Ước lượng: S
  Xong khi: tên tệp, 2 sheet, cột theo QH-US7, chống công thức, rỗng chỉ tiêu đề.
- [x] QH-B13 — Dữ liệu mẫu & đo hiệu năng
  Phụ thuộc: QH-B08, QH-B12 | Agent: coder | File: `backend/src/db/seed/{demo,large,sample-data}.ts`, `backend/tests/perf/planning-review.ts` | Ước lượng: S
  Xong khi: `seed:demo` có quy hoạch, tiêu chuẩn, QTCT có chức vụ/chức danh; `seed:large` ~6.000 mục, ~30.000 dòng QTCT; rà soát p95 ≤ 500 ms, xuất ≤ 3 s; `npm test -w backend` xanh.
  Ghi chú thực hiện: thêm `backend/src/db/seed/planning-sample.ts` (`seedPlanningSample`, idempotent theo nhân sự đã có mục quy hoạch) thay vì sửa `sample-data.ts` để không đổi số liệu seed cũ/test hiện có; `demo.ts`/`large.ts` thêm `seedDemoPlanning`/`seedLargePlanning`, `runSeed` gọi sau seed nhân sự. Bước này thêm tiêu chuẩn cho chức vụ có cấp (còn thiếu), bậc chứng chỉ quản lý, nguồn kinh nghiệm EXPERIENCE (chỉ khi chưa có), mỗi nhân sự mẫu: dòng QTCT (demo 4, large 10) có chức vụ/chức danh, trình độ/LLCT/chứng chỉ, 2 mục quy hoạch (10% đã hết nhiệm kỳ). Script đo: `npm run perf:planning -w backend` (`tests/perf/planning-review.ts`, thêm script vào `backend/package.json`); thêm 1 test trong `tests/seed.test.ts`.
  Số liệu đo (máy phát triển, SQLite, 3.000 nhân sự, 6.000 mục quy hoạch, 33.020 dòng QTCT): rà soát 80 cặp (chức vụ có cấp × khoa/phòng), tuần tự: p95 88 ms (p50 68, max 98; cặp đông nhất 1.088 ứng viên, 70 ms) so với ngưỡng 500 ms — ĐẠT; xuất Excel cặp đông nhất 175 ms (44 KB) so với 3 s — ĐẠT; chuyển đổi 30.000 dòng 851 ms so với 15 s — ĐẠT. Tham khảo (không có ngưỡng): 10 kết nối song song cùng cặp đông nhất p50 463 ms, p97,5 2.277 ms, 15,8 req/s (tiến trình Node đơn luồng, truy vấn nặng CPU xếp hàng).

### 6.2 [UI-DESIGN] (ui-ux-designer → mục mới trong `docs/UI-SPEC.md`)
- [x] QH-U01 — Kiểu trường "Danh mục hệ thống" & Danh mục chức vụ
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: S
  Xong khi: FieldModal có kiểu "Danh mục hệ thống" + chọn loại danh mục; quy tắc hiển thị/nhập/lọc trong mục 8.5 (Combobox, "(đã ẩn)"); cột "Cấp bậc" (chỉ nhóm Chức vụ), chip "Mục hệ thống" và nút bị khóa cho `KHONG`; trạng thái chuyển đổi ở `/admin/system`.
- [x] QH-U02 — Tiêu chuẩn chức vụ & Nguồn tiêu chí (ADMIN)
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: S
  Xong khi: `/admin/position-standards` (bảng theo cấp, panel 4 tiêu chí, 3 radio chứng chỉ + chọn nhiều/chọn 1); tab "Nguồn tiêu chí" (3 nguồn danh mục + xếp bậc; nguồn kinh nghiệm 4 combobox lọc theo kiểu + chọn nhiều loại bị loại); microcopy 400/409.
- [x] QH-U03 — Thư viện, LibraryPicker, tab "Quy hoạch", trang `/planning`
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: M
  Xong khi: LibraryPicker 2 tab ("Chọn từ thư viện" mặc định, "Tải tệp mới") + thông báo trùng; trang `/library`; tab hồ sơ "Quy hoạch" gồm chức vụ hiện tại (chỉ đọc) + bảng quy hoạch (đếm "2/3", nút Thêm tắt khi đủ kèm giải thích) + modal mục quy hoạch; trang `/planning` (lọc, thêm theo Mã CBVC); xóa 2 bước cho ADMIN; trạng thái rỗng/lỗi/tải.
- [x] QH-U04 — Rà soát, "Chuẩn hóa chức vụ cũ", nhóm menu
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: M
  Xong khi: sidebar "QUY HOẠCH – BỔ NHIỆM" (Quy hoạch, Rà soát tiêu chuẩn, Thư viện tệp, "Chuẩn hóa chức vụ cũ" có số dòng chờ, ẩn khi 0) + chỗ chừa nhánh 2; `/appointment/review`: chọn chức vụ (hiện cấp) + khoa/phòng, 2 ô tùy chọn, "Rà soát", "Xuất Excel", banner "N dòng Quá trình công tác chưa chọn chức vụ"; tab 1 hai nhóm có số lượng; tab 2 cột từng tiêu chí (biểu tượng + chữ, không chỉ màu) + lý do; cảnh báo chưa khai báo tiêu chuẩn; `/planning/pending`: chế độ "Theo ghi cũ" (chuỗi, số dòng, số người, ADMIN "Gán chức vụ…" có hộp xác nhận nêu số dòng) và "Theo dòng" (link mở tab Quá trình công tác trên hồ sơ).

### 6.3 [FRONTEND]
- [x] QH-F01 — API client, kiểu, route, nhóm menu
  Phụ thuộc: QH-U04, QH-B01 | Agent: coder | File: `frontend/src/api/{library,planning,positionStandards,appointment}.ts`, `frontend/src/router.tsx`, `frontend/src/components/layout/Sidebar.tsx` | Ước lượng: S
  Xong khi: route `/planning`, `/planning/pending`, `/appointment/review`, `/library`, `/admin/position-standards` (guard ADMIN) mở được trang khung; test sidebar theo vai trò.
- [x] QH-F02 — Trường `lookup` trong bộ dựng động & thiết kế chức năng
  Phụ thuộc: QH-U01, QH-B02 | Agent: coder | File: `frontend/src/features/dynamic/{FieldInput,FieldDisplay,buildZod,FunctionFilter,RecordFormModal}.tsx`, `frontend/src/api/functions.ts`, `frontend/src/pages/admin/functions/{FieldModal,PreviewTab}.tsx`, `frontend/src/pages/stats/StatsPage.tsx`, test kèm | Ước lượng: M
  Xong khi: tạo trường lookup trên giao diện; tab QTCT chọn chức vụ (bắt buộc) và chức danh bằng Combobox, mục ẩn hiện "(đã ẩn)"; lọc + thống kê theo trường lookup; test động cũ xanh.
- [x] QH-F03 — Cấp bậc & mục "Không" trong Danh mục; trạng thái chuyển đổi
  Phụ thuộc: QH-U01, QH-B04, QH-B05 | Agent: coder | File: `frontend/src/pages/admin/lookups/{LookupsPage,ItemModal}.tsx`, `frontend/src/api/lookupAdmin.ts`, `frontend/src/pages/admin/system/SystemPage.tsx`, test kèm | Ước lượng: S
  Xong khi: cột/ô Cấp bậc chỉ ở Chức vụ; `KHONG` khóa xóa/ẩn/cấp; `/admin/system` hiện `DONE/SKIPPED/FAILED` + số dòng chờ.
- [x] QH-F04 — Thư viện & LibraryPicker
  Phụ thuộc: QH-U03, QH-B06, QH-F01 | Agent: coder | File: `frontend/src/components/ui/LibraryPicker.tsx`, `frontend/src/pages/library/LibraryPage.tsx`, test kèm | Ước lượng: M
  Xong khi: tìm không dấu, chọn tệp có sẵn trả `libraryFileId`; tải tệp mới → chọn luôn; trùng → thông báo + chọn tệp cũ; kiểm tra loại/cỡ phía client; ADMIN đổi tên/xóa 2 bước.
- [x] QH-F05 — Tab "Quy hoạch" trên hồ sơ
  Phụ thuộc: QH-U03, QH-B10, QH-F04 | Agent: coder | File: `frontend/src/pages/employees/{Edit,View}.tsx`, mới `frontend/src/pages/employees/planning/{PlanningTab,PlanningEntryModal}.tsx`, test kèm | Ước lượng: M
  Xong khi: thêm/sửa mục, khóa khi 3/3, combobox chức vụ chỉ chức vụ có cấp, lỗi 400/409 đúng chỗ, `VersionConflictDialog`, trang xem chỉ đọc, mở tệp library qua link tải.
- [x] QH-F06 — Trang `/planning`
  Phụ thuộc: QH-F05 | Agent: coder | File: `frontend/src/pages/planning/PlanningListPage.tsx`, test kèm | Ước lượng: S
  Xong khi: lọc đơn vị/khoa/chức vụ/còn hiệu lực, phân trang, thêm theo Mã CBVC (dùng lại modal), bộ lọc trên URL; rỗng/lỗi theo mẫu.
- [x] QH-F07 — Tiêu chuẩn chức vụ & Nguồn tiêu chí
  Phụ thuộc: QH-U02, QH-B07, QH-B09, QH-F01 | Agent: coder | File: `frontend/src/pages/admin/position-standards/{PositionStandardsPage,StandardForm,CriteriaSourcesTab,ExperienceSourceForm}.tsx`, test kèm | Ước lượng: M
  Xong khi: khai báo 4 tiêu chí; radio chứng chỉ đúng kiểu chọn; mục chưa xếp bậc không chọn được; nguồn kinh nghiệm chỉ cho chọn trường đúng kiểu (date / lookup POSITION / catalog); USER → `/403`.
- [x] QH-F08 — Trang Rà soát
  Phụ thuộc: QH-U04, QH-B12, QH-F01 | Agent: coder | File: `frontend/src/pages/appointment/{ReviewPage,ReviewTable,CriteriaCell}.tsx`, test kèm | Ước lượng: M
  Xong khi: 2 tab đúng mock A–N; tham số URL; banner dòng chờ có link `/planning/pending`; xuất Excel; cảnh báo chưa có tiêu chuẩn; rỗng/lỗi có thử lại; Mã CBVC mở hồ sơ.
- [x] QH-F09 — Trang "Chuẩn hóa chức vụ cũ"
  Phụ thuộc: QH-U04, QH-B08, QH-F01 | Agent: coder | File: `frontend/src/pages/planning/PendingWorkHistoryPage.tsx`, test kèm | Ước lượng: S
  Xong khi: 2 chế độ xem, tìm, phân trang; ADMIN gán hàng loạt (xác nhận nêu số dòng; 409 → tải lại + thông báo); USER chỉ xem; khi 0 dòng hiện "Đã chuẩn hóa xong" + gợi ý ADMIN xóa trường "Chức vụ (ghi cũ)".
- [x] QH-F10 — Hướng dẫn ADMIN, E2E, kiểm thử cuối
  Phụ thuộc: QH-F02, QH-F03, QH-F06, QH-F07, QH-F08, QH-F09, QH-B03, QH-B13 | Agent: coder | File: `docs/ADMIN-GUIDE.md`, `frontend/e2e/planning.spec.ts` | Ước lượng: S
  Xong khi: ADMIN-GUIDE có: kiểu trường "Danh mục hệ thống", mục "Không", chuyển đổi QTCT (dry-run trước nâng cấp, đọc trạng thái, chuẩn hóa, xóa trường ghi cũ), nhập Excel QTCT bằng mã chức vụ/chức danh, cấp bậc, tiêu chuẩn, nguồn, thư viện, quy hoạch, rà soát; E2E: ADMIN đặt cấp + tiêu chuẩn → USER thêm QTCT (chọn chức vụ) + quy hoạch kèm tệp → rà soát đúng tab; `npm test` 2 workspace + ESLint sạch.

### 6.4 Thứ tự & phụ thuộc
QH-B01 → (QH-B02, QH-B04, QH-B06) → (QH-B03, QH-B07, QH-B05) → (QH-B08, QH-B09, QH-B10) → QH-B11 → QH-B12 → QH-B13. QH-U01–U04 song song backend. Frontend: QH-F01 → (QH-F02, QH-F03, QH-F04, QH-F07, QH-F09); QH-F04 → QH-F05 → QH-F06; QH-F08; tất cả → QH-F10. **Phát hành:** QH-B05 (chuyển đổi) chỉ đưa vào bản cài khi QH-B02, QH-B03, QH-F02 xong — nếu không, người dùng sẽ thấy trường kiểu mới mà form/nhập Excel chưa hỗ trợ. Không có phụ thuộc vòng.

### 6.5 Ánh xạ story → task
QH-US1: B01, B04, U01, F03 · QH-US2: B01, B02, B03, U01, F02 · QH-US3: B05, B08, U01, U04, F03, F09 · QH-US4: B06, U03, F04 · QH-US5: B07, B09, U02, F07 · QH-US6: B10, U03, F05, F06 · QH-US7: B11, B12, B13, U04, F08, F10.

---

## 7. Test chính (tester ghi `docs/REVIEW.md`)
1. Kiểu `lookup`: tạo trường, validate (sai loại, ẩn/xóa, giữ nguyên), tìm, lọc, thống kê, xuất, impact khi xóa mục; nhập Excel bằng mã (hoa/thường, tên → lỗi, bắt buộc trống).
2. Chuyển đổi: 4 dòng mẫu + G10; bản ghi đã xóa mềm; key trùng; `NOT_NEEDED`/`SKIPPED`/`FAILED` + ROLLBACK; idempotent; FK sau dựng lại `function_fields`; sao lưu trước nâng cấp tồn tại; dry-run không ghi.
3. Gán hàng loạt: lệch số 409, audit/version, quyền, cổng ghi.
4. Mục "Không": không xóa/ẩn/gán cấp; không chọn làm chức vụ quy hoạch; không tính r' và kinh nghiệm.
5. Tối đa 3: tuần tự, đồng thời, khôi phục.
6. Rà soát: ma trận 4 tiêu chí × 4 trạng thái; bộ A–N; dòng chờ → NO_DATA không phải FAIL; LEFT/hết nhiệm kỳ.
7. Library: trùng SHA-256, path traversal, chữ ký, cỡ, chặn xóa khi dùng, sao lưu, job dọn.
8. Phân quyền 401/403, CSRF, cổng ghi 503; hồi quy toàn bộ test cũ (chức năng động, nhập Excel, sao lưu/khôi phục); hiệu năng Đ9.

## 8. Rủi ro
| Rủi ro | Ảnh hưởng | Giảm thiểu |
|--------|-----------|-----------|
| Dựng lại bảng `function_fields` trong SQLite | Mất FK/index, hỏng DB khi nâng cấp | Sao lưu tự động trước migrate (`migrate-safely.ts`); `defer_foreign_keys` + `foreign_key_check` trong test; test trên bản sao DB `seed:large`. |
| Nhiều dòng cũ không khớp | Rà soát nhiều "Chưa đủ dữ liệu" | Dry-run trước nâng cấp; tên gọi phổ biến G10; gán hàng loạt theo chuỗi; không gán "Không" (tránh FAIL sai). |
| ADMIN đã sửa/xóa trường `chuc_vu` | Chuyển đổi bị bỏ qua | Trạng thái `SKIPPED` + lý do ở `/admin/system`; hướng dẫn tạo trường lookup và cấu hình nguồn thủ công. |
| Tệp Excel QTCT cũ (chức vụ ghi chữ) | Lỗi dòng khi nhập | Thông báo trong ADMIN-GUIDE; tải biểu mẫu mới; sheet "Danh mục" có mã. |
| Phát hành chuyển đổi trước khi frontend hỗ trợ `lookup` | Form QTCT lỗi | Ràng buộc phát hành ở 6.4. |
| Gán hàng loạt sai chức vụ | Dữ liệu sai hàng loạt | Hộp xác nhận nêu số dòng; audit từng bản ghi; `chuc_vu_ghi_cu` vẫn giữ để đối chiếu và sửa lại. |
| Dữ liệu LLCT/chứng chỉ chưa nhập | Nhiều "Chưa đủ dữ liệu" | Lý do rõ; nhập Excel chức năng động có sẵn. |
| Đọc JSON `data` khi rà soát/impact | Chậm, khó chuyển PostgreSQL | Nạp theo lô; hàm đặc thù trong `dialect.ts`; đo ở QH-B13. |
| Khôi phục DB không kéo theo tệp library mới hơn | Tệp mất/thừa | Sao lưu đã chép `uploads`; tệp mất → 404 như hiện có. |

---

## 9. Chỉnh sửa đợt 2 (2026-12-04)

> Theo yêu cầu của Thuyen ngày 2026-12-04. Đây là chỉnh sửa vừa: các mục 0–8 giữ nguyên, riêng **Đ8, Đ12, 4.3 "Chứng chỉ", DTO ở QH-B09** được mục này thay thế. Task đánh số `CS-B..` (backend), `CS-U..` (UI-SPEC), `CS-F..` (frontend). Quy ước như mục 6 (backend kèm test; `npm test` xanh mới đánh `[x]`). Trạng thái: **chờ Thuyen duyệt**.

### 9.1 Câu hỏi mở (đã có phương án mặc định để không chặn việc; Thuyen xác nhận hoặc sửa)
- **CS-Q1 Danh mục "Chứng chỉ" của "Trình độ chuyên môn".** Trong bản cài chuẩn, chức năng "Trình độ chuyên môn" **không có danh mục "Chứng chỉ"**: chỉ có mục `CHUNGCHI` nằm trong danh mục "Loại bằng" (`seed/functions.ts:42`). Nguồn "Chứng chỉ quản lý" (MGMT_CERT) mặc định đang trỏ tới "Chứng chỉ bồi dưỡng › Loại chứng chỉ" (`seed/planning-defaults.ts:13`). **Mặc định:** các ô chọn liệt kê **mọi mục chưa xóa thuộc danh mục của trường nguồn MGMT_CERT** (ADMIN chọn ở tab "Nguồn tiêu chí"). Migration chỉ tự trỏ nguồn sang "Trình độ chuyên môn" khi chức năng này có **đúng 1** trường danh mục dùng danh mục tên "Chứng chỉ" (so khớp không dấu, không phân biệt hoa thường) **và** chưa có tiêu chuẩn nào chọn chứng chỉ; các trường hợp khác giữ nguyên nguồn. Hệ thống không tự tạo trường hay danh mục mới. → Cần Thuyen cho biết: DB thật đã có danh mục và trường "Chứng chỉ" trong "Trình độ chuyên môn" chưa? Nếu chưa có, có muốn hệ thống tạo sẵn không? ⚠ **[LỖI THỜI — Đợt 2b, mục 10]**
- **CS-Q2** Một chứng chỉ có nằm được ở **cả 2 nhóm** không? Mặc định là **không** (trả 400), vì nhóm "Phải có" đã bao hàm điều kiện đó.
- **CS-Q3** Danh sách menu mới không nhắc "Thư viện tệp" và "Chuẩn hóa chức vụ cũ". Mặc định đặt 2 mục này ở **cuối phân hệ 2**; "Chuẩn hóa chức vụ cũ" vẫn chỉ hiện khi còn dòng chờ.
- **CS-Q4** "Tiêu chuẩn chức vụ" chuyển sang phân hệ 2 nhưng vẫn **chỉ ADMIN** thấy và mở được, như hiện nay (route `/admin/position-standards` giữ nguyên).
- **CS-Q5** Sau khi xóa vĩnh viễn, dữ liệu **vẫn còn trong các bản sao lưu cũ**. Mặc định chấp nhận điều này và ghi rõ trong hộp xác nhận.

### 9.2 Nguyên nhân gốc: chọn "Có 1 trong các chứng chỉ sau" không hiện ô chọn
1. `frontend/src/pages/admin/position-standards/StandardForm.tsx:88` lấy `certs = rankedItemsOf(sourceOf('MGMT_CERT'), functions)`. Hàm `sourceItems.ts:24` chỉ giữ những mục **đã có bậc** trong `criteria_item_ranks` (`rankOf.has(item.id)`).
2. Nguồn MGMT_CERT được seed với `ranks: {}` (`backend/src/db/seed/planning-defaults.ts:13`). Ở tab "Nguồn tiêu chí", ADMIN phải tick "Dùng cho tiêu chuẩn" thì mục mới có bậc (UI-SPEC 15.8b, điểm mở M6). Vì vậy trên bản cài thật `certs = []`. Dữ liệu demo không bị lỗi này vì `planning-sample.ts` có seed bậc.
3. Khi chọn `ANY`, `StandardForm.tsx:226–237` vẽ nhóm checkbox **rỗng**. Thông báo ở dòng 225 chỉ hiện khi **chưa đặt nguồn**, mà `hasSource` lại đúng (nguồn đã có `functionId`). Kết quả: người dùng không thấy ô chọn nào và cũng không có gợi ý. Chế độ `SPECIFIC` cũng bị như vậy (Combobox rỗng). Ở backend, `position-standards/service.ts:110` (`assertRankedItems`) cũng từ chối chứng chỉ chưa xếp bậc.
4. Cách sửa (thuộc CS-B01 và CS-F01): chứng chỉ **không cần xếp bậc**. Danh sách chọn gồm mọi mục chưa xóa của danh mục nguồn. Khi chưa đặt nguồn hoặc danh mục rỗng, hiện thông báo kèm link. Lưu ý: chế độ "Phải có chứng chỉ" trong code tên là `SPECIFIC`, không phải `ALL`.

### 9.3 Phạm vi
- **Trong phạm vi:** (a) sửa lỗi 9.2; (b) tiêu chuẩn chứng chỉ gồm 2 nhóm dùng đồng thời, kèm migration, API, rà soát, xuất Excel và test; (c) sắp lại sidebar thành 3 phân hệ; (d) "Xóa vĩnh viễn" trong Thùng rác.
- **Ngoài phạm vi:** đổi logic các tiêu chí khác (chuyên môn, LLCT, kinh nghiệm); hạn hiệu lực chứng chỉ; xóa vĩnh viễn hàng loạt hoặc nút "Dọn sạch thùng rác"; xóa vĩnh viễn ở ngoài Thùng rác; xóa dữ liệu trong bản sao lưu; đổi route các trang; đổi giới hạn 3 mục quy hoạch/người (đã có ở QH-US6).

### 9.4 User stories & tiêu chí nghiệm thu

**CS-US1 Tiêu chuẩn chứng chỉ 2 nhóm.** Là ADMIN, tôi muốn yêu cầu đồng thời "có 1 trong các chứng chỉ" và "phải có đủ các chứng chỉ" để mô tả đúng tiêu chuẩn bổ nhiệm.
- Given nguồn MGMT_CERT có danh mục 5 mục và **chưa tick bậc** When tick ô "Có 1 trong các chứng chỉ sau" Then hiện 3 Combobox (ô 1 bắt buộc, ô 2–3 tùy chọn) liệt kê các mục đang hoạt động. Bỏ tick thì ẩn các ô và xóa lựa chọn. Ô "Phải có chứng chỉ" hoạt động giống vậy. Hai checkbox độc lập, bật cùng lúc được; không tick ô nào nghĩa là "Không yêu cầu".
- Mục đã chọn ở một ô sẽ không còn trong danh sách của các ô khác (cả trong nhóm và giữa 2 nhóm, theo CS-Q2). Tick một nhóm mà không chọn mục nào → hiện lỗi "Chọn ít nhất 1 chứng chỉ" dưới nhóm đó và không gửi request.
- `PUT /api/position-standards/:positionId {…, certAnyItemIds:[a,b], certAllItemIds:[c]}` → 200, GET trả về đúng như đã lưu. Trả 400 theo trường (`certAnyItemIds`/`certAllItemIds`) khi: nhóm có hơn 3 mục; trùng mục trong nhóm; trùng mục giữa 2 nhóm; mục không thuộc danh mục nguồn hoặc đã xóa; mục đang ẩn mà trước đó chưa có trong tiêu chuẩn; gửi trường cũ `certMode`/`certItemIds`. USER → 403; cổng ghi đóng → 503.
- Khi chưa đặt nguồn hoặc danh mục rỗng: vẫn tick được, nhưng các ô bị khóa, kèm thông báo và link ("Cấu hình nguồn" hoặc "Mở chức năng"). Không còn trường hợp "không hiện gì".
- Rà soát: **đạt khi (nhóm 1 tắt HOẶC có ≥ 1 mục) VÀ (nhóm 2 tắt HOẶC có đủ mọi mục)**. Ví dụ tiêu chuẩn {any:[A,B], all:[C,D]}: người có {A,C,D} → `PASS`; {C,D} → `FAIL` "Thiếu 1 trong các chứng chỉ: A, B; đang có: C, D"; {A,C} → `FAIL` "Thiếu chứng chỉ bắt buộc: D; đang có: A, C"; {C} → `FAIL` nêu cả 2 lý do; không có bản ghi nào → `NO_DATA` "Chưa có dữ liệu Chứng chỉ quản lý"; cả 2 nhóm tắt → `NOT_REQUIRED`. Sheet "Chưa đạt" của bản xuất Excel có cùng lý do.
- Migration: tiêu chuẩn cũ `ANY` [x,y] → nhóm 1 [x,y]; `SPECIFIC` [z] → nhóm 2 [z]; `NONE` → cả 2 nhóm rỗng. Số tiêu chuẩn, `version` và các tiêu chí khác không đổi; chạy lại lần 2 không đổi gì. Kết quả rà soát mọi cặp chức vụ × khoa/phòng của `seed:demo` trước và sau migration phải giống nhau. Tiêu chuẩn cũ `ANY` có hơn 3 chứng chỉ được giữ đủ (rà soát vẫn dùng đủ); form hiện đủ các mục kèm lỗi "Tối đa 3 chứng chỉ" cho đến khi ADMIN bớt.

**CS-US2 Menu 3 phân hệ.** Là người dùng, tôi muốn menu nhóm theo phân hệ để tìm chức năng nhanh hơn.
- Sidebar có đúng 3 tiêu đề, theo thứ tự:
  1. "QUẢN LÝ THÔNG TIN NHÂN SỰ": Danh sách nhân sự (`/employees`), Nhập nhân sự từ Excel (`/import`), Thống kê (`/stats`).
  2. "QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ": Thêm chức vụ quy hoạch (`/planning`), Tiêu chuẩn chức vụ (`/admin/position-standards`, chỉ ADMIN), Rà soát tiêu chuẩn (`/appointment/review`), Thư viện tệp (`/library`), Chuẩn hóa chức vụ cũ (`/planning/pending`, chỉ khi có dòng chờ, kèm chip số). ⚠ **[LỖI THỜI — Đợt 2b, mục 10]**
  3. "QUẢN TRỊ PHẦN MỀM" (chỉ ADMIN): Chức năng, Danh mục, Tài khoản, Nhật ký, Thùng rác, Hệ thống (sao lưu). ⚠ **[LỖI THỜI — Đợt 2b, mục 10]**
- USER thấy phân hệ 1 và phân hệ 2 (không có "Tiêu chuẩn chức vụ"), không thấy phân hệ 3. USER mở thẳng `/admin/*` → `/403` như hiện nay. Route không đổi. Mục đang mở được tô sáng đúng (`/planning` không sáng khi ở `/planning/pending`).
- Trang `/planning` có dòng mô tả "Mỗi nhân sự tối đa 3 chức vụ quy hoạch". Giới hạn 3 đã có ở backend (QH-US6) và không đổi.

**CS-US3 Xóa vĩnh viễn trong Thùng rác.** Là ADMIN, tôi muốn xóa hẳn mục trong Thùng rác để loại bỏ dữ liệu nhập nhầm.
- Mỗi dòng có nút "Xóa vĩnh viễn" `variant="danger"` cạnh nút "Khôi phục". Nút màu đỏ, có chữ và biểu tượng (không chỉ dựa vào màu), `aria-label` "Xóa vĩnh viễn <tên>".
- Bước 1: `POST /api/trash/:entity/:id/purge-request` → 200 `{token, confirmText, impact}`; `impact` nêu số bản ghi/tệp sẽ bị xóa theo. Hộp 1 cảnh báo: "Không thể hoàn tác. Dữ liệu chỉ còn trong các bản sao lưu cũ."
- Bước 2: phải gõ đúng `confirmText` thì nút đỏ "Xóa vĩnh viễn" mới bật → `DELETE /api/trash/:entity/:id {confirmToken, confirmText}` → 200 `{id, purged:true}`; dòng biến mất và có toast.
- Token sai/hết hạn hoặc gõ sai → 400 (như xóa 2 bước hiện có). Token của xóa mềm không dùng được cho xóa vĩnh viễn và ngược lại. Mục không có trong thùng rác → 404; USER → 403; cổng ghi đóng → 503; thiếu CSRF → 403.
- Nếu còn dữ liệu khác tham chiếu tới mục (kể cả dữ liệu đang nằm trong thùng rác) → 409 kèm lý do, ví dụ "Mục danh mục đang được 12 bản ghi dùng". Khi đó không xóa gì (ROLLBACK).
- Nhật ký ghi 1 dòng `action='PURGE'` (before = dữ liệu của mục, after = số dòng con bị xóa theo); bộ lọc Nhật ký có lựa chọn "Xóa vĩnh viễn". Tệp trên đĩa chỉ bị xóa **sau khi** transaction thành công; nếu xóa tệp lỗi thì chỉ ghi log `warn`, không báo lỗi cho người dùng. Sau mỗi lần xóa, `PRAGMA foreign_key_check` phải rỗng.

### 9.5 Thiết kế ngắn

**Migration `006_cert_groups_purge`** (thêm cuối `backend/src/db/migrations/index.ts`; `migrateSafely` tự sao lưu trước; dựng lại bảng theo cách của 005: `PRAGMA defer_foreign_keys=ON`, sau đó `foreign_key_check` phải rỗng):

| Bảng | Thay đổi |
|------|----------|
| `position_standard_certs` | Dựng lại, thêm `cert_group TEXT NOT NULL CHECK (cert_group IN ('ANY','ALL'))`, PK (`position_id`,`cert_group`,`catalog_item_id`). Chép dữ liệu: `cert_mode='ANY'` → `ANY`, `'SPECIFIC'` → `ALL`; dòng thuộc `NONE` (nếu có) bỏ qua. |
| `position_standards` | Dựng lại, bỏ cột `cert_mode` (nhóm bật ⇔ có ≥ 1 dòng trong nhóm); giữ `version`, `updated_*`. |
| `audit_logs` | Dựng lại để CHECK `action` có thêm `'PURGE'` (giữ `id`, 3 index, cột `import_job_id`). |
| `criteria_sources` (MGMT_CERT) | Trỏ lại theo CS-Q1, chỉ khi đủ điều kiện. Các dòng `criteria_item_ranks` của MGMT_CERT giữ nguyên nhưng không còn được đọc. | ⚠ **[LỖI THỜI — Đợt 2b, mục 10]**

**API thay đổi**

| Endpoint | Thay đổi |
|----------|----------|
| `GET /api/position-standards`, `GET/PUT /api/position-standards/:positionId` | Bỏ `certMode`, `certItemIds`. Thêm `certAnyItemIds: number[]` và `certAllItemIds: number[]` (rỗng = nhóm tắt; mỗi nhóm ≤ 3, không trùng). |
| `GET /api/appointment/review`, `/review/export` | `standard` theo DTO mới; lý do chứng chỉ theo CS-US1. |
| `PUT /api/planning/criteria-sources/MGMT_CERT` | Không bắt buộc `ranks` (bỏ qua nếu gửi). Đổi `fieldId` khi tiêu chuẩn đang chọn chứng chỉ thuộc danh mục cũ → 409 `SOURCE_IN_USE` kèm số chức vụ bị ảnh hưởng. | ⚠ **[LỖI THỜI — Đợt 2b, mục 10]**
| `POST /api/trash/:entity/:id/purge-request`, `DELETE /api/trash/:entity/:id` | Mới; ADMIN; token có phạm vi `purge:<entity>`; `confirmText` giống `def.confirmText(row)` của xóa mềm. |
| `GET /api/audit?action=PURGE` | Nhận giá trị mới. |

**Quy tắc xóa vĩnh viễn theo loại** (thêm hook `purge?(tx, row) → {children, files[]}` vào `SoftDeleteEntity`, cài cho đủ 11 loại trong `TRASH_ENTITY_LABEL`):
- **Xóa theo dữ liệu con "sở hữu":** `employee` → bản ghi chức năng (+ `record_filter_values`, tệp đính kèm), mục quy hoạch, `staff_code_history`, ảnh; `record` → `record_filter_values`, tệp đính kèm; `function` → trường, danh mục, mục danh mục, bản ghi (+ chỉ mục, tệp), `import_jobs.function_id` đặt NULL; `catalog` → các mục của nó; `field` → `record_filter_values` của trường (giá trị trong JSON `data` giữ nguyên và không hiển thị nữa); `planningEntry` → chỉ dòng đó (tệp thư viện giữ lại).
- **Chặn bằng 409** khi còn tham chiếu (tính cả dòng đã xóa mềm): `lookup`/`unit`/`department` đang được nhân sự, mục quy hoạch, tiêu chuẩn hoặc bản ghi lookup dùng; `catalogItem`/`catalog` có mục đang nằm trong dữ liệu bản ghi, `criteria_item_ranks` hoặc tiêu chuẩn; `field`/`function` là nguồn tiêu chí; `catalog` còn được trường dùng; `libraryFile` đang được mục quy hoạch tham chiếu; mục hệ thống `KHONG`.

### 9.6 Danh sách task

- [x] CS-B01 — Migration 006 + tiêu chuẩn 2 nhóm (DTO, validate, bỏ yêu cầu xếp bậc chứng chỉ)
  Phụ thuộc: — | Agent: coder | File: `backend/src/db/migrations/{006_cert_groups_purge,index}.ts`, `backend/src/db/schema.ts`, `backend/src/modules/position-standards/{schemas,service}.ts`, `backend/src/db/seed/{planning-defaults,planning-sample}.ts`, `backend/tests/{position-standards,planning-migration,backup-migrate}.test.ts` | Ước lượng: M
  Xong khi: test migration đạt (ANY→ANY, SPECIFIC→ALL, NONE rỗng, hơn 3 mục giữ đủ, `version` giữ nguyên, CHECK `PURGE` nhận, `foreign_key_check` rỗng, chạy 2 lần không lỗi, trỏ nguồn theo CS-Q1 cho 3 trường hợp: có/không có danh mục "Chứng chỉ", đã có tiêu chuẩn dùng chứng chỉ); PUT trả 200/400/403 đúng mọi trường hợp ở CS-US1; chứng chỉ chưa xếp bậc vẫn lưu được; audit tiêu chuẩn ghi 2 mảng; `seed:demo` tạo tiêu chuẩn theo kiểu mới.
- [x] CS-B02 — Rà soát và xuất Excel theo 2 nhóm
  Phụ thuộc: CS-B01 | Agent: coder | File: `backend/src/modules/appointment/{review,loader,export}.ts`, `backend/tests/{appointment-review,appointment-export,qa-planning}.test.ts` | Ước lượng: S
  Xong khi: hàm thuần đúng toàn bộ bảng ví dụ CS-US1 (PASS, FAIL nhóm 1, FAIL nhóm 2, FAIL cả hai có ghép lý do, NO_DATA, NOT_REQUIRED, chỉ bật 1 nhóm); tên chứng chỉ lấy từ danh mục, không cần bậc; test cũ được cập nhật và xanh; `npm run perf:planning -w backend` có p95 ≤ 500 ms.
- [x] CS-B03 — Nguồn MGMT_CERT không cần xếp bậc + chặn đổi nguồn đang dùng ⚠ **[LỖI THỜI — Đợt 2b, mục 10]**
  Phụ thuộc: CS-B01 | Agent: coder | File: `backend/src/modules/planning/criteria.ts`, `backend/tests/criteria-sources.test.ts` | Ước lượng: S
  Xong khi: PUT MGMT_CERT không có `ranks` → 200; đổi `fieldId` khi tiêu chuẩn đang dùng chứng chỉ của danh mục cũ → 409 `SOURCE_IN_USE` (nêu số chức vụ), không đổi gì; PRO/POLITICAL hoạt động như cũ.
- [x] CS-B04 — Xóa vĩnh viễn từ Thùng rác
  Phụ thuộc: CS-B01 (CHECK `PURGE`) | Agent: coder | File: `backend/src/lib/soft-delete.ts`, `backend/src/modules/trash/routes.ts`, `backend/src/modules/{employees,records,functions,lookups,units,departments,library,planning}/entity.ts`, `backend/src/modules/audit/routes.ts`, `backend/src/db/schema.ts` (`AuditAction`), `backend/tests/trash-purge.test.ts` | Ước lượng: L
  Xong khi: CS-US3 đạt cả 2 bước, token có phạm vi riêng (dùng token xóa mềm → 400), 404/403/503/CSRF; mỗi loại có 1 test xóa thành công kiểm tra DB không còn dòng con và tệp trên đĩa đã bị xóa; mỗi quy tắc chặn có test 409 và dữ liệu không đổi; audit `PURGE` có đủ dữ liệu, lọc được `?action=PURGE`; sau mỗi test `foreign_key_check` rỗng; test thùng rác và xóa 2 bước cũ vẫn xanh.
- [ ] CS-U01 — Cập nhật UI-SPEC
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` (15.3 sidebar, 15.8a chứng chỉ, 15.8b thẻ MGMT_CERT, mục Thùng rác + microcopy 15.16) | Ước lượng: S
  Xong khi: có wireframe 2 checkbox × 3 Combobox với các trạng thái rỗng/khóa/lỗi/hơn 3 mục cũ; sidebar 3 phân hệ theo vai trò ADMIN/USER; thẻ MGMT_CERT bỏ cột "Dùng cho tiêu chuẩn" (điểm mở M6 đóng); hộp xóa vĩnh viễn 2 bước (danger + biểu tượng + chữ cảnh báo); microcopy cho 400/409 (`SOURCE_IN_USE`, chặn xóa vĩnh viễn); sửa ghi chú "Không có xóa cứng" ở mục Thùng rác.
- [x] CS-F01 — API client + form tiêu chuẩn 2 nhóm (gồm sửa lỗi 9.2)
  Phụ thuộc: CS-B01, CS-U01 | Agent: coder | File: `frontend/src/api/positionStandards.ts`, `frontend/src/pages/admin/position-standards/{StandardForm.tsx,sourceItems.ts,position-standards.test.tsx}` | Ước lượng: M
  Xong khi: có test hồi quy lỗi 9.2 (nguồn chưa xếp bậc mục nào, tick nhóm thì 3 ô vẫn hiện và chọn được); mục đã chọn biến khỏi các ô khác; bỏ tick thì xóa lựa chọn; tick mà không chọn → lỗi và không gọi API; lỗi 400 từ backend hiện dưới đúng nhóm; danh mục rỗng/chưa có nguồn → thông báo kèm link; dữ liệu cũ 4 chứng chỉ hiện đủ kèm lỗi "Tối đa 3"; payload gửi đúng 2 mảng; "Hủy thay đổi" khôi phục cả 2 nhóm.
- [x] CS-F02 — Thẻ nguồn MGMT_CERT + hiển thị tiêu chuẩn ở Rà soát ⚠ **[LỖI THỜI — Đợt 2b, mục 10]**
  Phụ thuộc: CS-B02, CS-B03, CS-F01 | Agent: coder | File: `frontend/src/pages/admin/position-standards/CriteriaSourcesTab.tsx`, `frontend/src/pages/appointment/ReviewPage.tsx`, `frontend/src/api/appointment.ts`, test kèm | Ước lượng: S
  Xong khi: thẻ "Chứng chỉ quản lý" không còn cột "Dùng cho tiêu chuẩn" và hiện danh sách mục ở chế độ chỉ xem; lỗi 409 `SOURCE_IN_USE` hiện trong thẻ; vùng "Tiêu chuẩn áp dụng" hiện "1 trong: A, B; phải có: C" / "Không yêu cầu"; test rà soát cũ được cập nhật và xanh.
- [x] CS-F03 — Sidebar 3 phân hệ
  Phụ thuộc: CS-U01 | Agent: coder | File: `frontend/src/components/layout/{Sidebar.tsx,Sidebar.test.tsx}`, `frontend/src/pages/planning/PlanningListPage.tsx` (dòng mô tả), các test/E2E đang tìm theo nhãn menu cũ | Ước lượng: S
  Xong khi: test ADMIN và USER đúng CS-US2 (tiêu đề, thứ tự, nhãn, ẩn theo vai trò, tô sáng đúng mục, chip dòng chờ); `npm test -w frontend` xanh.
- [x] CS-F04 — Nút "Xóa vĩnh viễn" trong Thùng rác
  Phụ thuộc: CS-B04, CS-U01 | Agent: coder | File: `frontend/src/api/trash.ts`, `frontend/src/pages/admin/trash/{TrashPage.tsx,trash.test.tsx}`, `frontend/src/components/ui/ConfirmDeleteDialog.tsx` (thêm chế độ `purge` hoặc tách `PurgeDialog.tsx`), trang Nhật ký (nhãn hành động "Xóa vĩnh viễn") | Ước lượng: M
  Xong khi: test: mỗi dòng có nút đỏ kèm nhãn; bước 1 hiện impact và cảnh báo; nút bước 2 chỉ bật khi gõ khớp; thành công thì dòng biến mất và có toast; 409 hiện lý do trong hộp; token hết hạn → thông báo làm lại; USER không vào được trang (như cũ).
- [x] CS-F05 — Hướng dẫn, E2E, kiểm thử cuối
  Phụ thuộc: CS-B02, CS-B03, CS-B04, CS-F02, CS-F03, CS-F04 | Agent: coder | File: `docs/ADMIN-GUIDE.md` (tiêu chuẩn chứng chỉ 2 nhóm, nguồn chứng chỉ, menu mới, xóa vĩnh viễn; sửa câu "Hệ thống không có xóa vĩnh viễn qua giao diện"), `frontend/e2e/planning.spec.ts` | Ước lượng: S
  **[Đã bỏ 2026-12-09: không còn đóng gói zip/`npm run release`; cập nhật bằng `git pull`.]** Xong khi: E2E: ADMIN tick 2 nhóm và lưu → rà soát ra đúng PASS/FAIL; ADMIN xóa mềm → xóa vĩnh viễn → mục không còn trong thùng rác và Nhật ký có "Xóa vĩnh viễn"; `npm test` cả 2 workspace, ESLint và `tsc` sạch. Sau đó Điều phối viên đóng gói lại bản Windows theo CLAUDE.md (`npm ci && npm run release:exe` → `release/hr-manager-<ver>-win-x64.zip`, commit và chép vào `/mnt/project-files/hr-manager/release/`).

**Thứ tự:** CS-B01 → (CS-B02, CS-B03, CS-B04). CS-U01 chạy song song backend. CS-F01 (cần CS-B01, CS-U01) → CS-F02 (cần CS-B02, CS-B03); CS-F03 (cần CS-U01); CS-F04 (cần CS-B04, CS-U01); tất cả → CS-F05. Không có phụ thuộc vòng.
**Ánh xạ:** Lỗi 9.2: CS-B01, CS-F01 · CS-US1: CS-B01, CS-B02, CS-B03, CS-U01, CS-F01, CS-F02, CS-F05 · CS-US2: CS-U01, CS-F03, CS-F05 · CS-US3: CS-B01, CS-B04, CS-U01, CS-F04, CS-F05.

### 9.7 Rủi ro
| Rủi ro | Ảnh hưởng | Giảm thiểu |
|--------|-----------|-----------|
| Dựng lại `audit_logs` khi bảng lớn | Nâng cấp chậm hoặc hỏng | Sao lưu tự động trước migrate; đo trên bản sao DB `seed:large` (mục tiêu ≤ 15 s); test giữ đủ số dòng và index. |
| Xóa vĩnh viễn nhầm | Mất dữ liệu | 2 bước + gõ lại mã + cảnh báo đỏ + audit `PURGE`; chỉ ADMIN; còn tham chiếu thì chặn; khôi phục được từ bản sao lưu. |
| Đổi nguồn chứng chỉ khi đã có tiêu chuẩn | Tiêu chuẩn trỏ sai danh mục | 409 `SOURCE_IN_USE`; migration chỉ tự trỏ khi chưa có tiêu chuẩn nào dùng chứng chỉ (CS-Q1). |
| Tiêu chuẩn cũ `ANY` có hơn 3 chứng chỉ | Không lưu lại được nếu không sửa | Giữ đủ dữ liệu, form báo rõ lỗi "Tối đa 3"; rà soát vẫn dùng đủ. |

---

## 10. Đợt 2b — Bỏ nguồn "Chứng chỉ quản lý", đưa Thư viện tệp xuống Quản trị (2026-12-04)

> Theo yêu cầu của Thuyen: "bỏ phần Nguồn tiêu chí đi vì chứng chỉ quản lý sẽ lấy trong chức năng 'Chứng chỉ quản lý'; thư viện tệp đưa xuống phần 'Quản trị'". Mục này **thay thế** các chỗ đánh dấu ⚠ ở mục 9 (CS-Q1, sidebar CS-US2, migration 006 trỏ nguồn, API `criteria-sources/MGMT_CERT`, CS-B03, CS-F02). Mọi chỗ khác của mục 9 giữ nguyên.

### 10.1 Thay đổi
- **Chứng chỉ quản lý không còn nguồn cấu hình.** Danh sách chứng chỉ (form Tiêu chuẩn chức vụ, kiểm tra khi lưu, rà soát, xuất Excel) lấy từ **chức năng có tên "Chứng chỉ quản lý"** (so khớp không dấu, không phân biệt hoa/thường, chức năng chưa xóa). Mã nguồn: `backend/src/modules/planning/cert-source.ts` (`findCertSource`).
  - **Trường nguồn:** trường kiểu Danh mục riêng (catalog) chưa xóa của chức năng đó, có tên chứa "chứng chỉ"; nếu không có thì trường catalog đầu tiên (theo `sort_order`, `id`). Mục chứng chỉ = mọi mục chưa xóa của danh mục của trường đó; không cần xếp bậc.
  - **Chưa có chức năng:** form báo `Chưa có chức năng "Chứng chỉ quản lý"` kèm link **Tạo ở Chức năng** (`/admin/functions`); PUT chọn chứng chỉ trả 400 theo trường `certAnyItemIds`/`certAllItemIds`; rà soát tiêu chí chứng chỉ trả `NO_DATA` khi tiêu chuẩn có yêu cầu chứng chỉ.
  - **Mới:** `GET /api/position-standards/cert-source` (mọi vai trò) → `{functionId, fieldId, items[]}`. **Bỏ:** `GET/PUT /api/planning/criteria-sources/MGMT_CERT` (nay 404) và lỗi 409 `SOURCE_IN_USE`. Bản seed đổi tên chức năng `chung_chi_boi_duong` thành "Chứng chỉ quản lý" (giữ mã).
- **Migration `007_cert_from_function`** (không dựng lại bảng): nếu nguồn MGMT_CERT cũ trỏ tới chức năng seed `chung_chi_boi_duong` và chưa có chức năng nào (kể cả đã xóa mềm) tên "Chứng chỉ quản lý" thì **đổi tên** chức năng đó; sau đó xóa dòng `criteria_sources` và `criteria_item_ranks` của MGMT_CERT. Tiêu chuẩn chức vụ, mục danh mục và bản ghi giữ nguyên. Nếu nguồn cũ trỏ chức năng khác (ví dụ migration 006 đã trỏ sang "Trình độ chuyên môn") thì không đổi tên; cần ADMIN tạo/đổi tên chức năng "Chứng chỉ quản lý" và tiêu chuẩn đã chọn chứng chỉ từ danh mục khác sẽ không khớp dữ liệu.
- **Nguồn PRO/POLITICAL/EXPERIENCE vẫn cần** (PRO/POLITICAL phải xếp bậc; EXPERIENCE cần ánh xạ 5 trường) nên **không bỏ được hẳn**. Giữ lại thành trang riêng `/admin/criteria-sources` "Nguồn dữ liệu tiêu chí" (3 thẻ: Trình độ chuyên môn, Lý luận chính trị, Kinh nghiệm giữ chức vụ) trong phân hệ **Quản trị phần mềm**; trang Tiêu chuẩn chức vụ không còn tab. **Cần hỏi Thuyen** xác nhận cách này (xem 10.2).
- **Sidebar:** "Thư viện tệp" chuyển sang phân hệ 3 (nay: Chức năng, Danh mục, Nguồn dữ liệu tiêu chí, Thư viện tệp, Tài khoản, Nhật ký, Thùng rác, Hệ thống). Route `/library` giữ nguyên và vẫn mở được cho USER.

### 10.2 Câu hỏi mở cho Thuyen
- **Đ2b-Q1** Giữ trang "Nguồn dữ liệu tiêu chí" cho PRO/POLITICAL/Kinh nghiệm (mặc định) hay muốn bỏ hẳn? Bỏ hẳn sẽ mất xếp bậc trình độ và nguồn kinh nghiệm, tức mất khả năng rà soát các tiêu chí đó.
- **Đ2b-Q2** Do Thư viện tệp nằm ở phân hệ chỉ ADMIN thấy, **USER không còn thấy mục này trong menu** (vẫn dùng được khi chọn tệp quyết định quy hoạch, và vẫn vào được bằng đường dẫn `/library`). Có muốn chặn hẳn USER vào `/library` không?
- **Đ2b-Q3** Bản cài cũ đã dùng chức năng khác (không phải bản seed) làm nguồn chứng chỉ: cần ADMIN đổi tên/tạo chức năng "Chứng chỉ quản lý" (không tự đổi tên chức năng do người dùng tạo).
- **Đ2b-Q4** Xóa/ẩn chức năng "Chứng chỉ quản lý" không còn bị chặn (trước đây chặn vì là nguồn); xóa mềm làm danh sách chứng chỉ trống, các tiêu chuẩn đã chọn giữ nguyên dữ liệu.

---

## 11. Đợt 3 (2026-12-04) — Tiêu chuẩn chức vụ: 2 trình độ, chuyên ngành, nhóm khoa/phòng

> Theo yêu cầu của Thuyen ngày 2026-12-04. Chỉnh sửa vừa: mục 0–10 giữ nguyên, riêng các chỗ sau được mục này **thay thế**: "tiêu chuẩn theo khoa/phòng" trong 1.2 Ngoài phạm vi; Đ8 "1 bộ / chức vụ"; 4.3 bước 2 và bước 5 "Chuyên môn"; DTO tiêu chuẩn ở QH-B09/CS-B01. Task: `CS3-B..` backend, `CS3-U..` UI-SPEC, `CS3-F..` frontend, `CS3-T..` kiểm thử. Quy ước như mục 6. Trạng thái: **chờ Thuyen duyệt**.
> Thuật ngữ: **PA** = phương án trình độ chuyên môn (1 trình độ tối thiểu + tập chuyên ngành). **Nhóm** = nhóm khoa/phòng trong 1 chức vụ; **nhóm mặc định** = "Các khoa/phòng còn lại".

### 11.1 Câu hỏi mở (đã chọn mặc định để không chặn việc; Thuyen xác nhận hoặc sửa)
- **CS3-Q1 "Có dữ liệu" và cách ghép 2 trình độ.** Mặc định theo 11.4: có PA đạt → Đạt; nếu không, có PA trượt khi đủ dữ liệu → **Không đạt**; còn lại → Chưa đủ dữ liệu. Ví dụ: người có Thạc sĩ nhưng **chưa nhập chuyên ngành**, đồng thời không đạt PA2 → "Không đạt", kèm cảnh báo "PA1: Thạc sĩ chưa nhập chuyên ngành". Ảnh hưởng thực tế nhỏ: cả "Không đạt" và "Chưa đủ dữ liệu" đều nằm trong danh sách "Chưa đạt", chỉ khác nhãn.
- **CS3-Q2 Danh mục "Chuyên ngành".** Danh mục này phải nằm trong **chức năng đang là nguồn Trình độ chuyên môn** (bản seed: "Trình độ chuyên môn"), và được dùng qua 1 trường kiểu **Danh mục riêng**. Lý do: trình độ và chuyên ngành phải lấy từ cùng 1 bản ghi văn bằng. Trường `chuyen_nganh` hiện là **văn bản** và đã có dữ liệu nên không đổi kiểu được (409 `FIELD_TYPE_LOCKED`, `functions/fields-service.ts:159`). Vì vậy Thuyen cần tạo danh mục "Chuyên ngành" và 1 trường Danh mục mới (vd "Chuyên ngành (DM)"), rồi nhập lại dữ liệu (tay hoặc Excel). **Mặc định: không tự chuyển văn bản sang danh mục.** Thuyen có muốn công cụ chuyển một lần (khớp tên không dấu) ở đợt sau không?
- **CS3-Q3** Chỉ yêu cầu chuyên ngành mà không yêu cầu trình độ: mặc định **không cho**. Muốn chọn chuyên ngành thì PA phải có trình độ; có thể chọn trình độ thấp nhất.
- **CS3-Q4** Ứng viên "cấp tương đương tại khoa/phòng khác" được xét theo **tiêu chuẩn của nhóm chứa khoa/phòng D đang rà soát** (tức vị trí cần bổ nhiệm), không theo khoa/phòng ghi trên dòng quy hoạch của họ. Với ứng viên quy hoạch P tại D, hai cách này cho cùng kết quả.
- **CS3-Q5** Muốn chuyển khoa/phòng sang nhóm khác: mặc định phải **bỏ khỏi nhóm cũ trước**. Trong ô chọn, khoa đó bị khóa kèm chú thích "thuộc nhóm X". Hệ thống không tự chuyển.
- **CS3-Q6** Nhóm đặt **riêng cho từng chức vụ**, không dùng chung giữa các chức vụ ("mẫu nhóm" để ở đợt sau). Khi tạo nhóm mới, tiêu chí được **sao chép từ nhóm mặc định** để sửa tiếp.
- **CS3-Q7** Mỗi nhóm có đủ **4 tiêu chí riêng** (chuyên môn, LLCT, chứng chỉ, kinh nghiệm), không chỉ riêng tiêu chí trình độ.
- **CS3-Q8** Một văn bằng chỉ có **1 chuyên ngành** (trường Danh mục chọn 1 giá trị). Người có 2 chuyên ngành thì nhập 2 bản ghi.

### 11.2 Phạm vi
- **Trong phạm vi:** (a) mỗi nhóm có 1–2 PA trình độ (ô tick hiện PA2); (b) chọn nhiều chuyên ngành cho mỗi PA, tự tìm nguồn danh mục "Chuyên ngành", xử lý êm khi chưa có; (c) nhóm khoa/phòng theo chức vụ và nhóm mặc định luôn có; migration, API, rà soát, xuất Excel, trang Rà soát, version, nhật ký, chặn xóa vĩnh viễn, seed demo, ADMIN-GUIDE.
- **Ngoài phạm vi:** chuyển dữ liệu chuyên ngành dạng văn bản sang danh mục (CS3-Q2); mẫu nhóm dùng chung giữa các chức vụ; hơn 2 PA; chuyên ngành cho LLCT hoặc chứng chỉ; chia nhóm theo đơn vị (unit); đổi thuật toán LLCT, chứng chỉ, kinh nghiệm; nhập/xuất Excel cho tiêu chuẩn; chuyển khoa giữa 2 nhóm trong 1 thao tác.

### 11.3 User stories & tiêu chí nghiệm thu

**CS3-US1 Hai trình độ tối thiểu.** Là ADMIN, tôi muốn đặt 2 trình độ thay thế nhau (vd Thạc sĩ hoặc CKII) để không loại nhầm người có văn bằng tương đương.
- Ngay dưới "Trình độ chuyên môn tối thiểu" có checkbox "Thêm trình độ thay thế (chỉ cần đạt 1 trong 2)". Khi PA1 trống, checkbox bị khóa và có gợi ý "Chọn trình độ thứ nhất trước". Tick → hiện PA2 (Combobox trình độ, bắt buộc, kèm ô chuyên ngành). Bỏ tick → ẩn PA2 và xóa lựa chọn của PA2. Tick mà PA2 trống → lỗi "Chọn trình độ thứ hai hoặc bỏ tick", không gửi request. Xóa PA1 trong khi đang tick → lỗi "Chọn trình độ thứ nhất hoặc bỏ tick trình độ thứ hai", không gửi request.
- API: `proOptions` có 0–2 phần tử. Trả 400 theo trường khi: hơn 2 phần tử (`proOptions`); PA2 giống hệt PA1, tức cùng trình độ và cùng tập chuyên ngành (`proOptions.1`); trình độ chưa xếp bậc (`proOptions.<i>.minItemId`); gửi trường cũ `minProItemId` (do `.strict()`).
- Rà soát đúng toàn bộ bảng ví dụ 11.4. Nếu tiêu chuẩn chỉ có 1 PA và không chọn chuyên ngành thì kết quả và câu lý do **giống hệt hiện nay** (test cũ vẫn xanh).
- Trang Rà soát hiện "tối thiểu Thạc sĩ (chuyên ngành: QLBV, YTCC) **hoặc** tối thiểu CKII (chuyên ngành: Nội khoa)". PA không chọn chuyên ngành thì không hiện phần ngoặc.

**CS3-US2 Chuyên ngành.** Là ADMIN, tôi muốn yêu cầu văn bằng thuộc một số chuyên ngành để tiêu chuẩn sát với vị trí.
- Mỗi PA có ô chọn nhiều "Chuyên ngành": tìm theo tên không dấu (như ô chứng chỉ), mục đã chọn hiện thành chip có nút bỏ, có nút "Bỏ hết". Để trống nghĩa là không yêu cầu chuyên ngành. Ô bị khóa khi PA chưa chọn trình độ.
- Ô chuyên ngành có 3 trạng thái rỗng, form vẫn lưu được các tiêu chí khác (với chuyên ngành rỗng):
  1. Chưa đặt nguồn Trình độ chuyên môn → "Chưa đặt nguồn Trình độ chuyên môn" + link **Cấu hình nguồn** (`/admin/criteria-sources`).
  2. Chức năng nguồn chưa có danh mục "Chuyên ngành" → `Chưa có danh mục "Chuyên ngành" trong chức năng "<tên chức năng nguồn>".` + link **Tạo ở Chức năng** (`/admin/functions/<id>`).
  3. Danh mục rỗng → "Danh mục Chuyên ngành chưa có mục nào." + link **Mở chức năng**.
- Tiêu chuẩn đã lưu chuyên ngành nhưng sau đó nguồn bị mất: form hiện các chip "Mục #<id>" ở chế độ chỉ đọc, nút "Bỏ hết" vẫn dùng được. Rà soát PA đó trả `NO_DATA` "Chưa có danh mục Chuyên ngành".
- API `majorItemIds`: tối đa 50 mục mỗi PA. Trả 400 theo trường `proOptions.<i>.majorItemIds` khi: trùng mục; mục không thuộc danh mục nguồn hoặc đã xóa; mục đang ẩn mà trước đó chưa có trong PA; chưa có nguồn mà vẫn gửi mục.
- `GET /api/position-standards/major-source` (mọi vai trò) → `{status: 'OK'|'NO_PRO_SOURCE'|'NO_MAJOR_FIELD', functionId, functionName, fieldId, catalogId, items[{id, code, name, isActive}]}`. `items` gồm mọi mục chưa xóa (kể cả đang ẩn), sắp theo tên tiếng Việt.

**CS3-US3 Tiêu chuẩn theo nhóm khoa/phòng.** Là ADMIN, tôi muốn đặt tiêu chuẩn riêng cho 1 nhóm khoa/phòng (vd "Phó trưởng khoa" của khối Cận lâm sàng) để phản ánh yêu cầu chuyên môn khác nhau.
- Khi chọn 1 chức vụ, panel bên phải liệt kê các nhóm: nhóm mặc định "Các khoa/phòng còn lại" đứng đầu, luôn có, không xóa và không đổi tên được; sau đó là các nhóm tự đặt (tên, số khoa/phòng). Có nút "+ Thêm nhóm khoa/phòng". Nhóm đang chọn lưu trên URL `?positionId=&groupId=` (`groupId=default` cho nhóm mặc định).
- Nhóm mới gồm: tên (bắt buộc, 1–100 ký tự, không trùng tên nhóm khác trong cùng chức vụ, so không dấu); ≥ 1 khoa/phòng (ô chọn nhiều, tìm không dấu, chia theo đơn vị; khoa đã thuộc nhóm khác bị khóa kèm "thuộc nhóm X"); tiêu chí sao chép từ nhóm mặc định. Mỗi chức vụ có tối đa 30 nhóm tự đặt.
- Mỗi khoa/phòng chỉ thuộc **tối đa 1 nhóm tự đặt trong cùng chức vụ** (DB chốt bằng UNIQUE). Khoa không thuộc nhóm nào dùng nhóm mặc định. Hai ADMIN cùng thêm 1 khoa vào 2 nhóm khác nhau → 1 người thành công, người kia nhận 409 `DEPARTMENT_IN_OTHER_GROUP`, lỗi hiện dưới ô khoa/phòng và nêu tên khoa cùng tên nhóm.
- Xóa nhóm tự đặt: hộp xác nhận nêu "N khoa/phòng sẽ dùng tiêu chuẩn nhóm 'Các khoa/phòng còn lại'" → các khoa đó về nhóm mặc định. Xóa hoặc đổi tên nhóm mặc định → 400.
- Rà soát P tại D dùng nhóm tự đặt chứa D; nếu không có thì dùng nhóm mặc định; nhóm mặc định chưa khai báo → `standardConfigured=false`, mọi tiêu chí `NOT_REQUIRED` như cũ (kể cả khi chức vụ có nhóm tự đặt khác). Trang Rà soát hiện "Nhóm tiêu chuẩn: <tên>", ADMIN có thêm link "Sửa tiêu chuẩn" tới đúng nhóm. File Excel thêm sheet "Tiêu chuẩn áp dụng".
- Version: mỗi nhóm có `version` riêng. Lệch version khi sửa hoặc xóa → 409 `VERSION_CONFLICT`, form mở `VersionConflictDialog` như hiện nay. Có thay đổi chưa lưu mà chuyển nhóm hoặc chuyển chức vụ → hộp "Bạn có thay đổi chưa lưu" như hiện nay.
- Nhật ký: entity `positionStandard`, `entityId` = positionId; `before`/`after` có thêm `groupId`, `groupName`, `isDefault`, `departmentIds`, `proOptions`. Hành động: `CREATE` (tạo nhóm, hoặc lưu nhóm mặc định lần đầu), `UPDATE`, `DELETE` (xóa nhóm tự đặt).
- Danh sách chức vụ bên trái: "Đã khai báo" ⇔ nhóm mặc định đã lưu; có thêm chip "+N nhóm" khi chức vụ có nhóm tự đặt.
- Khoa/phòng đang ẩn hoặc đã xóa mềm vẫn được giữ trong nhóm (chip "(đã ẩn)"/"(đã xóa)") nhưng không thêm mới được (400). Xóa vĩnh viễn khoa/phòng đang thuộc nhóm → 409 "đang thuộc nhóm tiêu chuẩn của N chức vụ". Xóa vĩnh viễn chức vụ đang có nhóm → 409 như hiện nay (đếm theo nhóm).
- Quyền: các GET dùng được với mọi vai trò; ghi chỉ ADMIN (USER → 403); cổng ghi đóng → 503; thiếu CSRF → 403; nhóm không thuộc chức vụ → 404.
- Migration: mỗi dòng `position_standards` cũ → 1 nhóm mặc định, giữ nguyên tiêu chí, `version`, `updated_*`; `min_pro_item_id` → PA1 không có chuyên ngành; chứng chỉ chuyển theo nhóm. Kết quả rà soát mọi cặp chức vụ × khoa/phòng của `seed:demo` trước và sau migration giống hệt nhau (so JSON, chỉ bỏ qua trường `standard`). Chạy lại lần 2 không đổi gì; `foreign_key_check` rỗng.

### 11.4 Quy tắc rà soát Trình độ chuyên môn (thay 4.3 bước 5 "Chuyên môn")
**Dữ liệu.** Mỗi bản ghi chưa xóa của chức năng nguồn PRO thuộc nhân sự là 1 **văn bằng** = {trình độ = giá trị trường nguồn PRO (seed: `loai_bang`); chuyên ngành = giá trị trường Chuyên ngành (Danh mục), có thể trống}. Bậc lấy từ `criteria_item_ranks` (seed: Trung cấp 1 < Cao đẳng 2 < Đại học 3 < CKI = Thạc sĩ 4 < CKII = Tiến sĩ 5; "Chứng chỉ" không có bậc).

**Định nghĩa.**
- Văn bằng **có trình độ** ⇔ trình độ của nó đã được xếp bậc.
- PA i = (trình độ tối thiểu Lᵢ, bậc rᵢ; tập chuyên ngành Mᵢ, rỗng = không yêu cầu). Văn bằng **đáp ứng PA i** ⇔ bậc ≥ rᵢ **và** (Mᵢ rỗng **hoặc** chuyên ngành ∈ Mᵢ). Cả 2 điều kiện phải đúng trên **cùng 1 văn bằng**. So khớp chuyên ngành theo id, nên mục đã bị ẩn hoặc xóa mềm vẫn khớp.
- Kết quả PA i, xét theo thứ tự: (1) nguồn PRO hỏng → `NO_DATA` "Chưa cấu hình nguồn dữ liệu"; Lᵢ mất bậc → `NO_DATA` như cũ. (2) Mᵢ ≠ ∅ và nguồn chuyên ngành không dùng được → `NO_DATA` "Chưa có danh mục Chuyên ngành". (3) Có văn bằng đáp ứng → `PASS`. (4) Không có văn bằng nào có trình độ → `NO_DATA` "Chưa có dữ liệu Trình độ chuyên môn". (5) Mᵢ ≠ ∅ và có văn bằng bậc ≥ rᵢ nhưng chuyên ngành trống → `NO_DATA` "<trình độ> chưa nhập chuyên ngành". (6) Còn lại → `FAIL`.
- **"Nhân sự có dữ liệu của trình độ i"** ⇔ kết quả PA i khác `NO_DATA`.

**Ghép kết quả.** Không có PA nào → `NOT_REQUIRED`. Có 1 PA → lấy kết quả PA đó. Có 2 PA: có PA `PASS` → `PASS`; nếu không, có PA `FAIL` → `FAIL` (lý do ghép "PA1: …; PA2: …"; lý do của PA `NO_DATA` chuyển vào `warnings[]`); nếu không → `NO_DATA` (ghép lý do, bỏ câu trùng). Cách ghép này đúng yêu cầu của Thuyen: có dữ liệu của cả 2 trình độ thì chỉ cần đạt 1; chỉ có dữ liệu của 1 trình độ thì phải đạt trình độ đó. Hiểu "có dữ liệu" theo tiêu chuẩn (đã nhập 2 trình độ) hay theo hồ sơ nhân sự đều cho cùng kết quả `PASS`; hai cách chỉ khác nhau ở chỗ ra `FAIL` hay `NO_DATA`, đã chốt ở CS3-Q1.

**Câu lý do `FAIL`.** Mᵢ rỗng: "Trình độ chuyên môn: <trình độ cao nhất>, yêu cầu tối thiểu <Lᵢ>" (như cũ). Mᵢ ≠ ∅: "Chưa có bằng từ <Lᵢ> trở lên thuộc chuyên ngành <M…>; đang có: <trình độ – chuyên ngành>, …". Văn bằng chưa có chuyên ngành hiện "<trình độ> – chưa nhập chuyên ngành". Liệt kê tối đa 5 văn bằng, nhiều hơn thì thêm "…".

**Ví dụ.** Tiêu chuẩn: PA1 = từ Thạc sĩ, chuyên ngành {Quản lý bệnh viện (QLBV), Y tế công cộng (YTCC)}; PA2 = từ CKII, chuyên ngành {Nội khoa}.

| # | Văn bằng của nhân sự | PA1 | PA2 | Kết quả |
|---|----------------------|-----|-----|---------|
| 1 | Thạc sĩ – QLBV | PASS | FAIL | **PASS** |
| 2 | CKII – Nội khoa | FAIL | PASS | **PASS** |
| 3 | Tiến sĩ – QLBV | PASS (bậc 5 ≥ 4) | FAIL | **PASS** |
| 4 | Thạc sĩ – Kinh tế y tế; Đại học – QLBV | FAIL (không có văn bằng nào đạt cả 2 điều kiện) | FAIL | **FAIL**, lý do của 2 PA |
| 5 | Thạc sĩ (chưa nhập chuyên ngành) | NO_DATA | FAIL (bậc 4 < 5) | **FAIL** + cảnh báo "PA1: Thạc sĩ chưa nhập chuyên ngành" |
| 6 | CKII (chưa nhập chuyên ngành) | NO_DATA | NO_DATA | **NO_DATA** |
| 7 | Không có bản ghi, hoặc chỉ có "Chứng chỉ" (không bậc) | NO_DATA | NO_DATA | **NO_DATA** "Chưa có dữ liệu Trình độ chuyên môn" |
| 8 | Đại học – QLBV | FAIL | FAIL | **FAIL** |
| 9 | Thạc sĩ – QLBV (bản ghi 1); CKII – trống (bản ghi 2) | PASS | NO_DATA | **PASS** |

Trường hợp biên: (a) chỉ có PA1 = từ Đại học, không chọn chuyên ngành → giống hệt hiện nay (hồi quy). (b) PA1 = từ Đại học, không chọn chuyên ngành, và PA2 = từ Thạc sĩ {QLBV}: PA2 không mở rộng thêm ai nhưng vẫn cho lưu. (c) Trường Chuyên ngành bị xóa sau khi đã lưu tiêu chuẩn → các PA có chọn chuyên ngành trả `NO_DATA` "Chưa có danh mục Chuyên ngành"; PA không chọn chuyên ngành không bị ảnh hưởng.

### 11.5 Thiết kế ngắn

**Migration `008_standard_groups`** (thêm cuối `backend/src/db/migrations/index.ts`; `migrateSafely` tự sao lưu trước; dựng bảng theo cách của 006: `PRAGMA defer_foreign_keys=ON`, sau đó `foreign_key_check` phải rỗng):

| Bảng | Nội dung |
|------|----------|
| `position_standard_groups` (mới, thay `position_standards`) | `id` PK, `position_id` → `lookup_items`, `is_default` 0/1, `name`, `sort_order`, `min_political_item_id?`, `require_lower_experience`, `min_lower_years`, `note?`, `version`, `updated_at`, `updated_by`. UNIQUE (`position_id`) WHERE `is_default=1`; UNIQUE (`position_id`,`name`). Tên nhóm mặc định là hằng số "Các khoa/phòng còn lại". |
| `position_standard_group_departments` (mới) | `group_id` → nhóm, `position_id` (lưu thêm để chốt UNIQUE; service bảo đảm bằng `position_id` của nhóm), `department_id` → `departments`. PK (`group_id`,`department_id`); **UNIQUE (`position_id`,`department_id`)**. Chỉ nhóm tự đặt mới có dòng ở bảng này. |
| `position_standard_pro_options` (mới) | `group_id`, `slot` CHECK IN (1,2), `min_item_id` → `function_catalog_items`. PK (`group_id`,`slot`). Có slot 2 thì phải có slot 1 (service kiểm tra, có test). |
| `position_standard_pro_majors` (mới) | `group_id`, `slot`, `catalog_item_id` → `function_catalog_items`. PK 3 cột; FK (`group_id`,`slot`) → `pro_options`. |
| `position_standard_certs` | Dựng lại: thay `position_id` bằng `group_id`; PK (`group_id`,`cert_group`,`catalog_item_id`). |
| `position_standards` | Chép sang nhóm mặc định (11.3) rồi xóa bảng. |

Code tham chiếu bảng cũ phải sửa: `lib/purge-helpers.ts` (`countStandardsUsing` đếm LLCT, PA, chuyên ngành, chứng chỉ), `modules/lookups/entity.ts:20` (đếm nhóm), `modules/departments/entity.ts` (chặn xóa vĩnh viễn và nêu impact khi khoa thuộc nhóm), `db/seed/planning-sample.ts`, `db/schema.ts`.

**Nguồn chuyên ngành** — `backend/src/modules/planning/major-source.ts`, hàm `findMajorSource(tx)` (cách làm như `cert-source.ts`):
- Lấy chức năng và trường của **nguồn PRO** (`criteria_sources` PRO; chức năng và trường chưa xóa). Không có → `NO_PRO_SOURCE`.
- Trong chức năng đó, xét các trường kiểu `catalog` chưa xóa, khác trường PRO, có `catalogId`. Ưu tiên (1) danh mục có tên chuẩn hóa (`normalize`) đúng bằng "chuyen nganh"; (2) trường có nhãn chuẩn hóa chứa "chuyen nganh". Có nhiều ứng viên thì chọn theo `sort_order`, `id`. Không có → `NO_MAJOR_FIELD`. **Không** lấy trường catalog đầu tiên làm dự phòng, để tránh chọn nhầm "Loại bằng".

**API**

| Endpoint | Nội dung |
|----------|----------|
| `GET /position-standards` | Mỗi chức vụ có cấp: `{positionId, code, name, rankLevel, isActive, configured, groups: GroupDto[]}` (nhóm mặc định đứng đầu, sau đó theo `sort_order`, tên). |
| `GET /position-standards/:positionId` | 1 chức vụ, cùng cấu trúc. |
| `PUT /position-standards/:positionId/groups/default` | Tạo hoặc sửa nhóm mặc định. Body = tiêu chí + `version` (0 hoặc bỏ trống khi chưa có). |
| `POST /position-standards/:positionId/groups` | Tạo nhóm tự đặt `{name, departmentIds, …tiêu chí}` → 201. |
| `PUT /position-standards/:positionId/groups/:groupId` | Sửa `{name, departmentIds, …tiêu chí, version}`. |
| `DELETE /position-standards/:positionId/groups/:groupId` | Body `{version}` → 200 `{id, deleted:true}`. Gọi với nhóm mặc định → 400. |
| `PUT /position-standards/:positionId` | Giữ lại làm bí danh của `/groups/default`, dùng body mới (để test/E2E cũ ít phải sửa). |
| `GET /position-standards/major-source` | Như CS3-US2. |
| `GET /appointment/review`, `/review/export` | `standard` = `GroupDto` của nhóm áp dụng. Frontend lấy cấp từ `position.rankLevel`. |

- `GroupDto` = `{id|null (null = nhóm mặc định chưa lưu), isDefault, name, departments:[{id, name, unitName, isActive, deleted}], proOptions:[{minItemId, majorItemIds[]}], minPoliticalItemId, certAnyItemIds, certAllItemIds, requireLowerExperience, minLowerYears, note, configured, version, updatedAt}`.
- Tiêu chí trong body: thay `minProItemId` bằng `proOptions`. Các quy tắc chứng chỉ, LLCT, kinh nghiệm giữ như mục 9/10.
- Lỗi: 400 theo trường (`name`, `departmentIds`, `proOptions`, `proOptions.<i>.minItemId`, `proOptions.<i>.majorItemIds`, các trường cũ); 404; 409 `VERSION_CONFLICT`, `DEPARTMENT_IN_OTHER_GROUP`, `POSITION_NO_RANK`.

**Rà soát (`loader.ts`)**: tìm nhóm bằng 1 truy vấn qua `group_departments` (`position_id=P AND department_id=D`), không có thì dùng nhóm mặc định. Trong `CandidateFacts`, thay `proItemIds` bằng `proRecords: {levelItemId, majorItemId}[]`, đọc từ cùng bản ghi theo khóa trường PRO và khóa trường Chuyên ngành. Nạp thêm tên chuyên ngành bằng `addMissingNames`. `StandardRule` thay `minProItemId` bằng `proOptions`.
**Excel**: thêm sheet "Tiêu chuẩn áp dụng" gồm các dòng Chức vụ, Khoa/phòng, Nhóm tiêu chuẩn và 4 tiêu chí (câu chữ như trang Rà soát). Sheet "Chưa đạt" giữ nguyên cột, dùng lý do mới. Tên tệp không đổi.

### 11.6 Danh sách task

- [x] CS3-B01 — Migration 008, kiểu Kysely, seed demo, sửa chỗ tham chiếu bảng cũ
  Phụ thuộc: — | Agent: coder | File: `backend/src/db/migrations/{008_standard_groups,index}.ts`, `backend/src/db/schema.ts`, `backend/src/db/seed/planning-sample.ts`, `backend/src/lib/purge-helpers.ts`, `backend/src/modules/{lookups,departments}/entity.ts`, `backend/tests/{planning-migration,backup-migrate,trash-purge}.test.ts` | Ước lượng: M
  Xong khi: test migration đạt: tiêu chuẩn cũ → nhóm mặc định (giữ `version`, `updated_*`, LLCT, kinh nghiệm, ghi chú; `min_pro_item_id` → PA1; chứng chỉ ANY/ALL theo nhóm); chức vụ chưa có tiêu chuẩn không sinh nhóm; UNIQUE khoa/chức vụ và UNIQUE nhóm mặc định chặn đúng; `foreign_key_check` rỗng; chạy 2 lần không lỗi. `seed:demo` tạo 1 nhóm tự đặt cho "Phó trưởng khoa" (2 khoa) có tiêu chuẩn 2 PA. Xóa vĩnh viễn khoa/phòng, mục danh mục, chức vụ đang được nhóm dùng → 409 kèm số đếm đúng.
- [x] CS3-B02 — Nguồn chuyên ngành + `GET /position-standards/major-source`
  Phụ thuộc: CS3-B01 | Agent: coder | File: `backend/src/modules/planning/major-source.ts`, `backend/src/modules/position-standards/{routes,service}.ts`, `backend/tests/major-source.test.ts` | Ước lượng: S
  Xong khi: test đủ 3 trạng thái (`NO_PRO_SOURCE`; `NO_MAJOR_FIELD` khi chỉ có trường văn bản `chuyen_nganh` như bản seed; `OK` khi có danh mục tên "Chuyên ngành", kể cả viết khác dấu hoặc hoa thường); có trường theo nhãn nhưng không có danh mục đúng tên → vẫn tìm ra; không chọn trường PRO hay trường catalog khác; `items` gồm cả mục đang ẩn, không gồm mục đã xóa, sắp theo tên; USER đọc được.
- [x] CS3-B03 — Service/schemas/routes cho nhóm, PA và chuyên ngành; version; nhật ký
  Phụ thuộc: CS3-B02 | Agent: coder | File: `backend/src/modules/position-standards/{schemas,service,routes}.ts`, `backend/tests/position-standards.test.ts` | Ước lượng: L
  Xong khi: test đủ các tiêu chí API trong CS3-US1, US2, US3: tạo/sửa/xóa nhóm 200/201; tên trùng (so không dấu) → 400; khoa trùng nhóm khác → 409 `DEPARTMENT_IN_OTHER_GROUP`, không ghi gì; khoa ẩn/xóa thêm mới → 400, đã có thì giữ được; quá 30 nhóm → 400; nhóm mặc định không xóa/đổi tên được; mọi trường hợp 400 của `proOptions`/`majorItemIds`; lệch version → 409; USER 403; cổng ghi 503; bí danh `PUT /:positionId` hoạt động; nhật ký CREATE/UPDATE/DELETE có đủ trường ở 11.3.
- [x] CS3-B04 — Hàm thuần rà soát Trình độ chuyên môn 2 PA + chuyên ngành
  Phụ thuộc: CS3-B01 (kiểu dữ liệu) | Agent: coder | File: `backend/src/modules/appointment/review.ts`, `backend/tests/appointment-review.test.ts` | Ước lượng: S
  Xong khi: test đúng toàn bộ 9 dòng bảng ví dụ 11.4 và các biên (a)–(c), cả trạng thái và câu lý do/cảnh báo; test cũ về chuyên môn vẫn xanh mà không phải sửa câu chữ.
- [x] CS3-B05 — Loader chọn nhóm theo khoa/phòng, dữ kiện văn bằng, xuất Excel, hiệu năng
  Phụ thuộc: CS3-B03, CS3-B04 | Agent: coder | File: `backend/src/modules/appointment/{loader,export}.ts`, `backend/tests/{appointment-review,appointment-export,qa-planning}.test.ts` | Ước lượng: M
  Xong khi: test API: D thuộc nhóm tự đặt → dùng tiêu chí của nhóm đó; D không thuộc nhóm nào → dùng nhóm mặc định; mặc định chưa khai báo → `standardConfigured=false`; ứng viên khoa khác được xét theo nhóm của D (CS3-Q4); `standard` trả `GroupDto`; trình độ và chuyên ngành ghép trên cùng bản ghi (dòng 4 ở 11.4); nguồn chuyên ngành mất → `NO_DATA`; Excel có sheet "Tiêu chuẩn áp dụng" và lý do mới; kết quả `seed:demo` trước/sau migration như nhau; `npm run perf:planning -w backend` p95 ≤ 500 ms, xuất ≤ 3 s.
- [x] CS3-U01 — UI-SPEC mục 18 (cần xong trước CS3-F02..F04)
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` (mục mới 18; ghi rõ chỗ thay 15.8a "Trình độ", 15.13 "Tiêu chuẩn áp dụng", 16.2/17.1) | Ước lượng: M
  Xong khi: có wireframe cho: danh sách nhóm trong panel chức vụ (mặc định + tự đặt, chip "+N nhóm" ở danh sách trái); form nhóm (tên, ô chọn nhiều khoa/phòng chia theo đơn vị, khoa bị khóa "thuộc nhóm X", chip đã ẩn/đã xóa); khối Trình độ (PA1, checkbox, PA2, ô chuyên ngành chọn nhiều có chip và "Bỏ hết") với các trạng thái khóa/rỗng 1–3/lỗi/mục mất nguồn; hộp xóa nhóm; dòng "Nhóm tiêu chuẩn" ở trang Rà soát; microcopy cho mọi lỗi 400/409 mới; hành vi bàn phím và nhãn a11y của ô chọn nhiều.
- [x] CS3-F01 — API client + thành phần chọn nhiều có tìm kiếm
  Phụ thuộc: CS3-B03, CS3-U01 | Agent: coder | File: `frontend/src/api/{positionStandards,appointment}.ts`, mới `frontend/src/components/ui/MultiCombobox.tsx` + `MultiCombobox.test.tsx` | Ước lượng: M
  Xong khi: kiểu dữ liệu khớp 11.5; hook `useMajorSource` và các hàm tạo/sửa/xóa nhóm; `MultiCombobox`: tìm không dấu (`utils/normalize`), chip, bỏ từng chip, "Bỏ hết", mục bị khóa có lý do, mục đã ẩn chỉ hiện khi đã chọn, dùng được bằng bàn phím, danh sách 500 mục vẫn hiển thị (giới hạn 50 kết quả mỗi lần lọc); test thành phần xanh.
- [x] CS3-F02 — Khối Trình độ chuyên môn: 2 PA + chuyên ngành
  Phụ thuộc: CS3-F01, CS3-B02 | Agent: coder | File: `frontend/src/pages/admin/position-standards/{StandardForm.tsx, mới ProOptions.tsx, position-standards.test.tsx}` | Ước lượng: M
  Xong khi: test theo CS3-US1/US2: checkbox khóa khi PA1 trống; tick thì hiện PA2, bỏ tick thì xóa PA2; 2 lỗi chặn gửi; chuyên ngành khóa khi PA chưa có trình độ; đủ 3 trạng thái rỗng kèm link đúng; mục mất nguồn hiện "Mục #id"; lỗi 400 `proOptions.*` hiện đúng ô; payload đúng `proOptions`; "Hủy thay đổi" khôi phục cả PA2 và chuyên ngành.
- [x] CS3-F03 — Nhóm khoa/phòng trên trang Tiêu chuẩn chức vụ
  Phụ thuộc: CS3-F02 | Agent: coder | File: `frontend/src/pages/admin/position-standards/{PositionStandardsPage.tsx, mới StandardGroups.tsx, mới GroupDepartmentsField.tsx, position-standards.test.tsx}` | Ước lượng: L
  Xong khi: test: nhóm mặc định đứng đầu, không có nút xóa/đổi tên; tạo nhóm (tiêu chí sao chép từ mặc định) → nhóm hiện trong danh sách và URL có `groupId`; khoa thuộc nhóm khác bị khóa; 409 `DEPARTMENT_IN_OTHER_GROUP` hiện dưới ô khoa; xóa nhóm có xác nhận nêu số khoa; chuyển nhóm khi còn thay đổi chưa lưu → hộp cảnh báo; 409 version → `VersionConflictDialog`; chip "+N nhóm" ở danh sách trái; USER vào trang → `/403` như cũ.
- [x] CS3-F04 — Trang Rà soát: nhóm áp dụng và tiêu chuẩn mới
  Phụ thuộc: CS3-B05, CS3-F01 | Agent: coder | File: `frontend/src/pages/appointment/{ReviewPage,CriteriaCell}.tsx`, `frontend/src/pages/appointment/review.test.tsx`, `frontend/src/qa-planning.test.tsx` | Ước lượng: S
  Xong khi: "Tiêu chuẩn áp dụng" hiện "Nhóm tiêu chuẩn: <tên>" và câu chữ PA theo CS3-US1; ADMIN thấy link sửa tới `?positionId=&groupId=`, USER không thấy; cảnh báo PA (`warnings`) hiện trong ô tiêu chí; cấp lấy từ `position.rankLevel`; test cũ được cập nhật và xanh.
- [x] CS3-F05 — Hướng dẫn ADMIN + E2E
  Phụ thuộc: CS3-F03, CS3-F04 | Agent: coder | File: `docs/ADMIN-GUIDE.md`, `frontend/e2e/planning.spec.ts` | Ước lượng: S
  Xong khi: ADMIN-GUIDE có: cách tạo danh mục và trường "Chuyên ngành" (kèm lưu ý trường văn bản cũ không đổi kiểu được, CS3-Q2), 2 trình độ và quy tắc ghép (bảng 11.4 rút gọn), nhóm khoa/phòng; E2E: ADMIN tạo nhóm cho "Phó trưởng khoa" với PA khác nhóm mặc định → rà soát 1 khoa trong nhóm và 1 khoa ngoài nhóm ra kết quả khác nhau đúng như mong đợi.
- [ ] CS3-T01 — Kiểm thử và review
  Phụ thuộc: CS3-B01..B05, CS3-F01..F05 | Agent: tester | File: `docs/REVIEW.md` | Ước lượng: S
  **[Đã bỏ 2026-12-09: không còn đóng gói zip/`npm run release`; cập nhật bằng `git pull`.]** Xong khi: `npm test` cả 2 workspace, ESLint và `tsc` sạch; đối chiếu từng tiêu chí 11.3 và bảng 11.4; thử nâng cấp trên bản sao DB thật hoặc `seed:large` (thời gian migrate ≤ 15 s, rà soát trước/sau như nhau); kiểm tra quyền 401/403, CSRF, cổng ghi; ghi `docs/REVIEW.md`. Sau khi đạt, Điều phối viên đóng gói bản Windows theo CLAUDE.md (`npm ci && npm run release:exe`, commit zip và chép vào `/mnt/project-files/hr-manager/release/`).

**Thứ tự:** CS3-B01 → CS3-B02 → CS3-B03; CS3-B04 làm sau CS3-B01; (CS3-B03, CS3-B04) → CS3-B05. CS3-U01 chạy song song backend. CS3-F01 (cần CS3-B03, CS3-U01) → CS3-F02 → CS3-F03; CS3-F04 (cần CS3-B05, CS3-F01); (CS3-F03, CS3-F04) → CS3-F05 → CS3-T01. Không có phụ thuộc vòng.
**Ánh xạ:** CS3-US1: B01, B03, B04, B05, U01, F01, F02, F04, F05, T01 · CS3-US2: B02, B03, B04, B05, U01, F01, F02, F05, T01 · CS3-US3: B01, B03, B05, U01, F01, F03, F04, F05, T01.

### 11.7 Rủi ro
| Rủi ro | Ảnh hưởng | Giảm thiểu |
|--------|-----------|-----------|
| Dữ liệu chuyên ngành hiện là văn bản tự do | Đặt yêu cầu chuyên ngành thì gần như mọi người ra "Chưa đủ dữ liệu" hoặc trượt | Ô chuyên ngành để trống thì không yêu cầu (mặc định); ADMIN-GUIDE hướng dẫn tạo trường Danh mục và nhập lại; công cụ chuyển đổi để đợt sau (CS3-Q2). |
| Bỏ bảng `position_standards` | Code hoặc test cũ còn trỏ bảng cũ | CS3-B01 liệt kê và sửa mọi chỗ (grep `position_standards`); test migration + bộ test cũ phải xanh; sao lưu tự động trước migrate. |
| Hai ADMIN sửa nhóm cùng lúc | Ghi đè, hoặc 1 khoa nằm ở 2 nhóm | `version` theo nhóm; UNIQUE (`position_id`,`department_id`) trong DB → 409. |
| Tìm sai trường "Chuyên ngành" | Tiêu chuẩn so với nhầm dữ liệu | Không dùng trường catalog đầu tiên làm dự phòng; chỉ khớp tên danh mục hoặc nhãn "chuyên ngành"; form hiện tên chức năng/trường đang dùng. |
| Khoa bị xóa mềm hoặc ẩn vẫn nằm trong nhóm | Người dùng khó hiểu | Hiện chip "(đã ẩn)"/"(đã xóa)"; không thêm mới được; khôi phục khoa thì khoa về đúng nhóm. |
| Kết quả "Không đạt" cho người mới thiếu dữ liệu chuyên ngành (CS3-Q1) | Gắn nhãn chưa đúng | Có cảnh báo nêu rõ phần thiếu; cả 2 nhãn đều nằm trong danh sách "Chưa đạt"; đổi thứ tự ưu tiên chỉ cần sửa 1 hàm thuần nếu Thuyen muốn. |
| Thêm truy vấn chọn nhóm và nạp tên chuyên ngành | Rà soát chậm hơn | Chỉ thêm 1 truy vấn theo khóa có index; đo bằng `perf:planning` ở CS3-B05. |
