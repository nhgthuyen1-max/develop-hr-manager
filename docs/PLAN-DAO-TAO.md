# Kế hoạch tính năng — Rà soát thông tin còn thiếu & Phân hệ "Đào tạo, bồi dưỡng"

> Phiên bản 1.0 — 2026-12-09 — Người lập: planner. Trạng thái: **chờ Thuyen quyết các điểm ở mục 0.1 và duyệt kế hoạch**.
> Bổ sung cho `docs/PLAN.md` (v3.2), `docs/PLAN-QUY-HOACH.md` (v1.2), `docs/PLAN-DANH-MUC.md` (v1.0), **không thay thế**. Quy ước chung (API, lỗi, audit, xóa 2 bước, cổng ghi, CSRF, ADMIN/USER, Mã CBVC định danh, nhập `.xlsx` có sao lưu trước/hoàn tác) theo PLAN.md mục 4–5. Task đánh số riêng `DT-B..` (backend), `DT-U..` (thiết kế), `DT-F..` (frontend), `DT-T..` (kiểm thử).
> Kế hoạch này **thay đổi 1 điểm** của PLAN.md: mục 2.2 "đào tạo" ngoài phạm vi → nay trong phạm vi ở mức "lưu các lớp đào tạo, bồi dưỡng đã học" (mục 1.3 dưới đây).
> **Phụ thuộc:** backend danh mục tùy biến (PR #14, DM-B00..B09) **đã merge**; frontend danh mục (DM-U01..U03, DM-F01..F08) **chưa làm** — xem 0.1 (g) và mục 9.

---

## 0. Điểm cần Thuyen quyết & giả định

### 0.1 Điểm cần Thuyen quyết (★ = phương án khuyến nghị; kế hoạch và task dưới đây viết theo ★)

| # | Câu hỏi | Các phương án | ★ Khuyến nghị & lý do |
|---|---------|---------------|------------------------|
| **(a)** | Một người có **nhiều lớp cùng loại** (vd 2 lớp chuyên môn: Đại học rồi Thạc sĩ) thì liên kết sang hồ sơ thế nào? | A1 — Mỗi lớp (đã hoàn thành) sinh **1 bản ghi** trong phần tương ứng (danh sách). A2 — Chỉ giữ 1 bản ghi = lớp **cao nhất** (theo bậc của nguồn tiêu chí). A3 — Chỉ giữ 1 bản ghi = lớp **mới nhất** (theo ngày kết thúc). | **A1.** Đúng bản chất "Trình độ chuyên môn" hiện nay (chức năng nhiều bản ghi); không mất lịch sử; rà soát tiêu chuẩn quy hoạch đã tự lấy **mức cao nhất** trong các bản ghi (PLAN-QUY-HOACH 4.3 bước 5) nên không cần chọn. A3 sai khi lớp mới thấp hơn (vd học thêm chứng chỉ sau khi có ThS); A2 mất lịch sử và phải tính lại mỗi khi sửa bậc. |
| **(b)** | Có bỏ **3 phần nhập bằng cấp** ("Trình độ chuyên môn", "Lý luận chính trị", "Chứng chỉ quản lý" — 3 tab chức năng trong hồ sơ) không? | B1 — Giữ nguyên, nhập được ở cả 2 nơi. B2 — **Giữ 3 tab để xem (chỉ đọc)**, không thêm/sửa/xóa trực tiếp; nút "Thêm tại Đào tạo, bồi dưỡng". B3 — Ẩn hẳn 3 tab. | **B2 — Thuyen ĐÃ CHỐT (2026-12-09).** Một nơi nhập duy nhất (tránh 2 nguồn lệch nhau), nhưng vẫn xem nhanh văn bằng trong hồ sơ. Không xóa 3 chức năng vì **Quy hoạch đang đọc dữ liệu từ đó** (nguồn PRO/POLITICAL, chứng chỉ theo tên chức năng "Chứng chỉ quản lý", danh mục Chuyên ngành) — giữ nguyên giúp rà soát tiêu chuẩn không phải sửa. Ngoại lệ: trường **Tệp** của bản ghi liên kết vẫn đính kèm được ở tab (xem (e)). B3 làm mất chỗ xem; B1 tạo dữ liệu trùng. |
| **(c)** | Dữ liệu cũ đang có trong 3 phần đó chuyển sang bảng đào tạo thế nào? | C1 — Không chuyển; bản ghi cũ ở lại, sửa được ở tab như cũ. C2 — **Tự chuyển 1 lần khi nâng cấp**: mỗi bản ghi cũ sinh 1 lớp đào tạo (tên lớp tự đặt, ví dụ "Đại học — Y đa khoa"), bản ghi cũ được **gắn liên kết, không đổi dữ liệu**. C3 — ADMIN bấm "Chuyển dữ liệu cũ" sau. | **C2** (đi cùng B2). Sau nâng cấp mọi văn bằng sửa ở 1 nơi; dữ liệu bản ghi, `version`, kết quả rà soát **giống hệt** trước nâng cấp; có sao lưu tự động trước migrate + `convert-training --dry-run` để xem trước + ROLLBACK khi lỗi (tiền lệ CATALOG_UNIFY_V1). Lớp chuyển đổi có ngày bắt đầu/kinh phí/ngày làm HS **để trống** (không bịa dữ liệu). Nếu chọn B1 thì chọn C1. |
| **(d)** | Liên kết với **Chứng chỉ quản lý** của Quy hoạch (tiêu chuẩn chức vụ: 2 nhóm "một trong"/"tất cả", ≤ 3 chứng chỉ/nhóm, chọn từ danh mục "Loại chứng chỉ" của chức năng "Chứng chỉ quản lý")? | D1 — Lớp loại "Chứng chỉ quản lý" sinh bản ghi trong **chính chức năng "Chứng chỉ quản lý"**, ô "Loại chứng chỉ" chọn từ **cùng danh mục** tiêu chuẩn đang dùng → tiêu chuẩn, rà soát không đổi. D2 — Sửa rà soát đọc thẳng bảng đào tạo. | **D1.** Không đụng `position-standards/*`, `appointment/*`; danh mục chứng chỉ vẫn 1 nơi. Đi kèm: **chặn đổi tên** chức năng "Chứng chỉ quản lý" khi đang có bản ghi liên kết (nguồn chứng chỉ tìm theo tên — `planning/cert-source.ts`). "Chứng chỉ khác" **không** liên kết, không tính vào tiêu chuẩn. |
| **(e)** | Bản ghi/trường được liên kết là **tự điền chỉ đọc** hay **ghi đè được**? | E1 — Chỉ đọc ở tab hồ sơ; sửa tại lớp đào tạo, hệ thống đồng bộ lại. E2 — Sửa được, bản ghi bị đánh dấu "sửa tay" và thôi đồng bộ. E3 — Sửa 2 chiều. | **E1** (ngoại lệ: trường kiểu Tệp sửa được ở tab). Một nguồn sự thật; E2 làm 2 nơi lệch nhau mà không ai biết; E3 phức tạp, dễ ghi đè lẫn nhau. API: sửa/xóa bản ghi liên kết → 409 kèm đường dẫn tới lớp. |
| **(f)** | "Rà soát thông tin còn thiếu" gồm những trường nào? Có xuất Excel không? | F1 — Thông tin chung (các cột không bắt buộc + ảnh) **và** chức năng động (chưa có bản ghi nào; trường của chức năng chưa có giá trị) **và** loại hình đào tạo (chưa có lớp loại X). F2 — Chỉ thông tin chung. | **F1 + có xuất Excel.** Thuyen nêu cả trường cá nhân dạng động. Không đưa vào: trường luôn bắt buộc (Họ tên, Giới tính, Ngày sinh, Đơn vị, Khoa/phòng, Loại nhân viên, Trạng thái), Ngày nghỉ việc, trường "Có/không" (không phân biệt được "chưa nhập" với "không"), trường "Thông tin theo liên kết" (không lưu). Mặc định chỉ nhân sự **đang làm việc**; tối đa 30 trường/lần. |
| **(g)** | Thứ tự thực hiện, phụ thuộc DM-F (frontend danh mục chưa làm)? | G1 — (1) Rà soát (PR nhỏ, độc lập) → (2) DM-U/DM-F → (3) DT-B (làm **song song** với 2 vì chỉ backend) → (4) DT-U → (5) DT-F sau DM-F. G2 — Làm đào tạo ngay, DM-F sau. | **G1.** DT-F sửa cùng tệp với DM-F (`Sidebar.tsx`, `router.tsx`, `features/dynamic/*`, `pages/import/*`, `pages/admin/*`) và form lớp dùng bộ nhập trường dùng chung (DM-F03: ô danh mục có lọc phụ thuộc, "(đã ẩn)", danh mục ngoài 15 loại) → làm DT-F trước sẽ phải sửa 2 lần. Rà soát không phụ thuộc DM-F nên giao sớm được. |
| **(h)** | Lớp **chưa học xong** (mới làm hồ sơ cử đi học) có liên kết sang hồ sơ không? | H1 — Thêm 1 trường "**Đã hoàn thành**" (có/không, mặc định có); chỉ lớp đã hoàn thành mới sinh bản ghi liên kết. H2 — Luôn liên kết. H3 — Tự liên kết khi ngày kết thúc ≤ hôm nay (cần tác vụ chạy hằng ngày). | **H1.** Tránh ghi nhận văn bằng chưa có (rà soát quy hoạch sẽ báo sai "đạt"); vẫn lưu được lớp đang học kèm ngày làm HS cử đi học. H3 phải có job nền, khó hiểu khi ngày kết thúc dự kiến đổi. |
| **(i)** | Nhập Excel đào tạo: 1 tệp cho mọi loại hình hay 1 tệp mỗi loại hình? | I1 — **Mỗi loại hình 1 biểu mẫu** (cột cố định + cột văn bằng riêng của loại hình đó). I2 — 1 biểu mẫu chung, cột văn bằng của cả 3 loại có tiền tố. | **I1.** Mỗi loại hình có cột văn bằng khác nhau (Loại bằng + Chuyên ngành / Trình độ LLCT / Loại chứng chỉ); tách tệp thì biểu mẫu gọn, ít lỗi "điền nhầm cột loại khác"; khớp cách nhập danh mục (Q6 của PLAN-DANH-MUC: mỗi danh mục 1 tệp). |
| **(j)** | Danh mục "Loại hình đào tạo" có cho ADMIN **thêm** loại hình mới không? | J1 — 4 mục cố định **không xóa, không ẩn, không đổi mã** (đổi tên được); ADMIN **thêm được** loại mới, loại mới **không liên kết**. J2 — Khóa hoàn toàn, chỉ 4 mục. | **J1.** Thuyen nói "bản ghi cố định" — 4 mục được bảo vệ như mục "Không" của Chức vụ; thêm loại (vd "Ngoại ngữ", "Tin học") không ảnh hưởng liên kết và tránh phải sửa mã khi đơn vị cần. |

### 0.2 Giả định (đang dùng, không chặn công việc — Thuyen sửa nếu khác)
- **G1** Kinh phí: số nguyên **VND**, 0 – 1.000.000.000.000; để trống được.
- **G2** Trường bắt buộc của lớp: **Nhân sự (Mã CBVC)**, **Tên lớp**, **Loại hình đào tạo**. Các trường cố định khác để trống được. Ràng buộc: Ngày kết thúc ≥ Ngày bắt đầu (khi có cả hai); các ngày là ngày thật 1950-01-01 – 2100-12-31. Không ràng buộc Ngày làm HS cử đi học với các ngày khác.
- **G3** "Liên kết vào trường thông tin của cá nhân" = sinh/cập nhật **bản ghi** trong chức năng động tương ứng của người đó: "Đào tạo chuyên môn" → chức năng đang là **nguồn tiêu chí Trình độ chuyên môn (PRO)** (mặc định "Trình độ chuyên môn"); "Lý luận chính trị" → **nguồn POLITICAL** (mặc định "Lý luận chính trị"); "Chứng chỉ quản lý" → chức năng tên **"Chứng chỉ quản lý"** (nguồn chứng chỉ của tiêu chuẩn). Đích **đi theo cấu hình Quy hoạch**, không cấu hình riêng → 2 phân hệ luôn khớp nhau.
- **G4** Phần "Thông tin văn bằng/chứng chỉ" của lớp = **các trường của chức năng đích** (vd Loại bằng*, Chuyên ngành*, Hình thức, Xếp loại, Số văn bằng…) — hiển thị động theo loại hình, kiểm tra bằng đúng bộ kiểm tra của chức năng đó. ADMIN thêm trường vào chức năng đích thì form lớp tự có. Trường kiểu **Tệp** không nhập ở lớp (đính kèm ở tab chức năng — (e)).
- **G5** Trường cố định của lớp được **ánh xạ** sang trường đích (ADMIN chỉnh được): mặc định Tên trường → "Nơi đào tạo" (`noi_dao_tao`) / "Nơi cấp" (`noi_cap`); Năm của Ngày kết thúc → "Năm tốt nghiệp" (`nam_tot_nghiep`); Ngày kết thúc → "Ngày cấp" (`ngay_cap`) chỉ với Chứng chỉ quản lý. Quy tắc: giá trị của lớp **có** → ghi vào trường đích; **trống** → giữ giá trị nhập ở phần văn bằng (để dữ liệu chuyển đổi không mất "Năm tốt nghiệp").
- **G6** Lớp của nhân sự đã nghỉ việc vẫn thêm/sửa được (lịch sử). Nhân sự bị xóa mềm → lớp ẩn theo; khôi phục nhân sự → lớp hiện lại.
- **G7** Rà soát: "thiếu" ở cột văn bản = rỗng sau khi bỏ khoảng trắng; ở cột danh mục = chưa chọn (mục đã ẩn/xóa vẫn tính là **có**, kèm nhãn "(đã ẩn)/(đã xóa)" ở hồ sơ như hiện nay); trường chức năng = **không có bản ghi chưa xóa nào** của người đó có giá trị khác rỗng ở trường đó.
- **G8** Quy mô: ~3.000 nhân sự, ≤ 30.000 lớp đào tạo, ~30.000 bản ghi chức năng.

### 0.3 Câu hỏi mở
Không còn câu hỏi chặn việc lập task: các điểm 0.1 đều có ★. Điều phối viên trình mục 0.1 cho Thuyen; nếu Thuyen chọn khác ★, planner cập nhật các task bị ảnh hưởng (ghi ở cột "Ảnh hưởng" mục 7.6).

---

## 1. Yêu cầu

### 1.1 Mục tiêu
- **Rà soát:** cán bộ TCCB (USER/ADMIN) chọn 1 hoặc nhiều trường thông tin và trong ≤ 1 s thấy danh sách những người **thiếu ít nhất 1 trường** đã chọn (mỗi người 1 dòng, kèm các trường còn thiếu), mở hồ sơ để bổ sung hoặc xuất Excel giao cho khoa/phòng. Thành công khi: rà soát 10 trường trên 3.000 nhân sự API p95 ≤ 500 ms, xuất ≤ 3 s.
- **Đào tạo, bồi dưỡng:** cán bộ TCCB nhập (tay hoặc Excel) các lớp đào tạo, bồi dưỡng của từng người ở **một nơi**; lớp chuyên môn / lý luận chính trị / chứng chỉ quản lý đã hoàn thành **tự hiện** trong Trình độ chuyên môn / Lý luận chính trị / Chứng chỉ quản lý của người đó và được rà soát tiêu chuẩn quy hoạch dùng ngay, không nhập lại. Thành công khi: thêm 1 lớp "Đào tạo chuyên môn — Thạc sĩ" cho 1 người → tab Trình độ chuyên môn có bản ghi ThS và rà soát tiêu chuẩn đổi kết quả tương ứng mà không thao tác thêm; nâng cấp DB cũ xong thì kết quả rà soát tiêu chuẩn **giống hệt** trước nâng cấp.

### 1.2 Trong phạm vi
1. Chức năng **"Rà soát thông tin còn thiếu"** trong phân hệ "QUẢN LÝ THÔNG TIN NHÂN SỰ": chọn trường (thông tin chung, ảnh, chức năng động, trường chức năng, loại hình đào tạo), lọc đơn vị/khoa phòng/loại nhân viên/trạng thái, danh sách hợp, phân trang, mở hồ sơ, xuất Excel.
2. Danh mục hệ thống mới **"Loại hình đào tạo"** (`LOAI_HINH_DAO_TAO`) với 4 mục cố định.
3. Phân hệ mới **"ĐÀO TẠO, BỒI DƯỠNG"** trên menu, chức năng **"Thông tin đào tạo, bồi dưỡng"**: danh sách toàn đơn vị (tìm, lọc, xuất Excel), thêm/sửa/xóa 2 bước/khôi phục lớp; tab "Đào tạo, bồi dưỡng" trong hồ sơ.
4. **Liên kết tự động** 3 loại hình → 3 chức năng; bản ghi liên kết chỉ đọc; cấu hình ánh xạ trường (ADMIN).
5. **Nhập Excel** lớp đào tạo theo từng loại hình (kiểm tra → xác nhận, sao lưu trước, hoàn tác khi lỗi, chỉ `.xlsx`).
6. **Chuyển dữ liệu cũ** của 3 chức năng sang lớp đào tạo (C2), lệnh dry-run, trạng thái ở `/admin/system`.
7. 3 tab bằng cấp trong hồ sơ thành chỉ đọc (B2); chặn nhập trực tiếp/nhập Excel vào 3 chức năng đó.
8. ADMIN-GUIDE, UI-SPEC, E2E.

### 1.3 Ngoài phạm vi
- Kế hoạch đào tạo, đăng ký học, phê duyệt cử đi học, cam kết/bồi hoàn kinh phí, nhắc hạn, thống kê/báo cáo kinh phí theo mẫu, in quyết định.
- Thêm trường tùy biến vào lớp đào tạo (chỉ trường cố định + phần văn bằng lấy từ chức năng đích).
- Tệp đính kèm cho lớp đào tạo (đính kèm ở bản ghi liên kết — (e)).
- Liên kết cho "Chứng chỉ khác" và cho loại hình ADMIN tự thêm; liên kết sang cột cố định của `employees` (vd "Trình độ văn hóa" `education_level_id` — không liên quan).
- Chuyển bản ghi liên kết sang chức năng khác khi ADMIN đổi nguồn tiêu chí PRO/POLITICAL (sẽ bị chặn 409 khi còn bản ghi liên kết — mục 4.4).
- Sửa/xóa lớp qua Excel (nhập chỉ thêm mới); 1 tệp nhiều loại hình (I2).
- Rà soát theo điều kiện giá trị (vd "Email sai định dạng", "CCCD trùng"), rà soát định kỳ/gửi thông báo; lưu bộ trường rà soát thường dùng.
- Bỏ hẳn 3 chức năng bằng cấp hoặc đổi rà soát quy hoạch đọc bảng đào tạo (D2).

### 1.4 User stories & tiêu chí nghiệm thu

Dữ liệu mẫu: nhân sự `NV001` (đang làm việc), `NV002`, `NV003`, `NV004`, `NV009` (đã nghỉ việc). Loại bằng: `DAIHOC` "Đại học", `THS` "Thạc sĩ". Trình độ LLCT: `TRUNG_CAP`. Loại chứng chỉ: `QLNN_CV` "QLNN ngạch chuyên viên". Loại hình: `CHUYEN_MON`, `LY_LUAN_CHINH_TRI`, `CHUNG_CHI_QUAN_LY`, `CHUNG_CHI_KHAC`.

**DT-US1 Rà soát thông tin còn thiếu.** Là USER, tôi muốn chọn các trường thông tin và xem ai còn thiếu để đôn đốc bổ sung.
- `GET /api/missing-info/fields` → 200 nhóm `general` (cột thông tin chung không bắt buộc, theo thứ tự form), `photo`, `functions` (mỗi chức năng đang hoạt động: mục "Chưa có bản ghi" + các trường trừ `checkbox`/`lookup_attr`), `training` (mỗi mục Loại hình đào tạo đang hoạt động); mỗi mục có `key`, `label`, `group`.
- Given NV001 thiếu Email, NV002 thiếu Điện thoại, NV003 thiếu cả hai, NV004 đủ, NV009 (nghỉ việc) thiếu Email When `GET /api/missing-info?fields=emp.email,emp.phone` → `total = 3`, mỗi người **1 dòng** (NV001, NV002, NV003), NV003 có `missing = ["emp.email","emp.phone"]`; NV004, NV009 không có. Thêm `includeLeft=true` → có NV009 (total 4).
- `fields=fn.<id Trình độ chuyên môn>` → người không có bản ghi chưa xóa nào của chức năng đó; bản ghi đã xóa mềm không tính. `fields=ff.<id trường Số văn bằng>` → người không có bản ghi nào có `so_van_bang` khác rỗng (kể cả người không có bản ghi). `fields=tr.<id CHUYEN_MON>` → người chưa có lớp chuyên môn chưa xóa. `fields=photo` → người chưa có ảnh.
- Lọc `unitId`, `departmentId`, `employeeTypeId`, `q` (Mã CBVC/họ tên không dấu) kết hợp được; sắp theo thứ tự khoa/phòng, họ tên không dấu, Mã CBVC; phân trang `pageSize` ≤ 100.
- Lỗi: thiếu `fields`/rỗng → 400 "Hãy chọn ít nhất 1 trường"; > 30 trường → 400; khóa lạ, trường/chức năng đã xóa, trường `checkbox`/`lookup_attr`, cột bắt buộc → 400 `fields` nêu khóa sai; 401 chưa đăng nhập. USER và ADMIN đều dùng được (chỉ đọc).
- Không ai thiếu → 200 `total = 0` (giao diện hiện "Không ai thiếu các trường đã chọn").
- `GET /api/missing-info/export?…` (cùng tham số) → `ra-soat-thong-tin-thieu-YYYYMMDD.xlsx`: sheet "Danh sách" (STT, Mã CBVC, Họ tên, Đơn vị, Khoa/phòng, Trạng thái, Số trường thiếu, Các trường thiếu, rồi 1 cột/trường đã chọn ghi "Thiếu" hoặc để trống), sheet "Điều kiện" (trường đã chọn, bộ lọc, người xuất, thời điểm); ô bắt đầu `= + - @` ghi dạng văn bản; > 5.000 dòng → 400 như xuất danh sách.
- Hiệu năng: 10 trường (5 thông tin chung + 3 trường chức năng + 2 loại hình) trên `seed:large` p95 ≤ 500 ms; xuất 3.000 dòng ≤ 3 s.
- Giao diện: chọn trường bằng hộp chọn nhiều có nhóm + ô tìm; kết quả hiện cột "Các trường thiếu" dạng nhãn; bấm dòng mở `/employees/:id/edit` đúng tab chứa trường đầu tiên còn thiếu (thông tin chung → tab Thông tin 1/2; chức năng → tab chức năng; đào tạo → tab "Đào tạo, bồi dưỡng").

**DT-US2 Danh mục "Loại hình đào tạo".** Là ADMIN, tôi muốn có sẵn danh mục loại hình với 4 mục cố định.
- Sau nâng cấp/cài mới: `lookup_catalogs` có `LOAI_HINH_DAO_TAO` "Loại hình đào tạo" (`is_system=1`, `origin='SYSTEM'`, `employee_column=NULL`); `GET /api/lookups/LOAI_HINH_DAO_TAO` có đúng 4 mục mã `CHUYEN_MON` "Đào tạo chuyên môn", `LY_LUAN_CHINH_TRI` "Lý luận chính trị", `CHUNG_CHI_QUAN_LY` "Chứng chỉ quản lý", `CHUNG_CHI_KHAC` "Chứng chỉ khác", mỗi mục `isSystem=true`. Chạy migrate lần 2 → không thêm.
- 4 mục: xóa bước 1 → 409 "Mục hệ thống, không xóa được"; `isActive:false` → 409 "Mục hệ thống, không ẩn được"; đổi tên → 200; gửi `code` → 400 (như mọi mục). Danh mục: xóa/ẩn → 409 (danh mục hệ thống, như DM-US1).
- (J1) `POST /api/lookups/LOAI_HINH_DAO_TAO {code:"NGOAI_NGU", name:"Ngoại ngữ"}` → 201, `isSystem=false`, lớp loại này không liên kết; xóa khi chưa có lớp nào dùng → 2 bước như thường; đang có lớp dùng → 409 `CATALOG_ITEM_IN_USE` "Đang được dùng: N lớp đào tạo".
- DB cũ đã có danh mục khác trùng **tên** "Loại hình đào tạo" → danh mục mới tên "Loại hình đào tạo (hệ thống)", ghi cảnh báo log; trùng **mã** `LOAI_HINH_DAO_TAO` (danh mục do ADMIN tạo) → migration dừng, ROLLBACK, log hướng dẫn đổi mã (khả năng rất thấp; có trong dry-run).
- USER đọc được danh mục (để chọn trong form); ghi → 403.

**DT-US3 Nhập lớp đào tạo.** Là USER, tôi muốn thêm/sửa các lớp đào tạo, bồi dưỡng của một người.
- `POST /api/training-courses {employeeId, typeItemId:<CHUYEN_MON>, className:"Cao học Quản lý bệnh viện", startDate:"2022-09-01", endDate:"2024-06-30", schoolName:"ĐH Y tế công cộng", cost:45000000, dossierDate:"2022-07-15", completed:true, linkData:{loai_bang:<id THS>, chuyen_nganh:"Quản lý bệnh viện"}}` → 201 `{id, employeeId, staffCode, fullName, type:{id,code,name}, …, linkStatus:"LINKED", linkedRecord:{id, functionId, functionName}, version:1}`.
- Lỗi 400 theo khóa: thiếu `employeeId`/`className`/`typeItemId`; `className` > 300, `schoolName` > 300; `cost` âm/không nguyên/> 10^12; ngày sai định dạng/không có thật/ngoài 1950–2100; `endDate < startDate` → `endDate` "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu"; `typeItemId` không thuộc LOAI_HINH_DAO_TAO hoặc đang ẩn/đã xóa (khi tạo hoặc đổi); nhân sự không tồn tại/đã xóa → 404.
- Phần văn bằng (`linkData`) kiểm tra bằng bộ kiểm tra của chức năng đích, lỗi trả theo khóa `linkData.<key>` (vd `linkData.loai_bang` "Loại bằng là bắt buộc", mục sai danh mục, số ngoài khoảng); khóa lạ / khóa trường Tệp / khóa trường `lookup_attr` → 400. Lớp chưa hoàn thành (`completed:false`) → chỉ kiểm tra kiểu, **không** bắt buộc. Loại hình không liên kết (`CHUNG_CHI_KHAC`, loại ADMIN thêm) mà gửi `linkData` khác `{}` → 400 `linkData` "Loại hình này không liên kết sang hồ sơ".
- `PATCH /api/training-courses/:id {…, version}` → 200; `version` cũ → 409 `VERSION_CONFLICT`; không có thay đổi → 200 không tăng `version`, không audit.
- `GET /api/employees/:id/training-courses` → danh sách lớp chưa xóa của người đó, sắp theo ngày bắt đầu giảm dần (trống xuống cuối), rồi `id`.
- Quyền: USER và ADMIN thêm/sửa; xóa chỉ ADMIN (DT-US9). Cổng ghi đóng → 503; thiếu CSRF → 403; 401.
- Audit: `CREATE/UPDATE` entity `trainingCourse` (kèm `employee_id`); thay đổi bản ghi liên kết audit entity `record` với `after.trainingCourseId`.

**DT-US4 Liên kết tự động.** Là USER, tôi muốn lớp đã hoàn thành tự hiện trong phần bằng cấp tương ứng của người đó.
- Tạo lớp `CHUYEN_MON` đã hoàn thành (ví dụ DT-US3) → trong cùng transaction tạo 1 bản ghi chức năng nguồn PRO của NV001 với `data = {loai_bang:<THS>, chuyen_nganh:"Quản lý bệnh viện", noi_dao_tao:"ĐH Y tế công cộng", nam_tot_nghiep:2024}`; `GET /api/employees/:id/records?functionId=<TĐCM>` có bản ghi đó kèm `trainingCourseId`; `search_text`, chỉ mục lọc `ff.` cập nhật; rà soát tiêu chuẩn quy hoạch dùng bậc ThS.
- `LY_LUAN_CHINH_TRI` → bản ghi chức năng nguồn POLITICAL (`trinh_do`, `noi_dao_tao`, `nam_tot_nghiep`); `CHUNG_CHI_QUAN_LY` → bản ghi chức năng "Chứng chỉ quản lý" (`loai_chung_chi` thuộc danh mục "Loại chứng chỉ" mà tiêu chuẩn chức vụ chọn, `noi_cap`, `ngay_cap = endDate`); `CHUNG_CHI_KHAC` → không sinh bản ghi, `linkStatus:"NO_LINK"`.
- (a) 2 lớp chuyên môn (ĐH, ThS) → 2 bản ghi; rà soát tiêu chuẩn lấy mức cao nhất (ThS).
- Sửa lớp (đổi trường học, đổi loại bằng) → bản ghi liên kết cập nhật, `version` bản ghi + 1; giá trị trường **Tệp** đã đính kèm ở bản ghi giữ nguyên.
- Đổi loại hình `CHUYEN_MON` → `LY_LUAN_CHINH_TRI` → bản ghi cũ bị xóa mềm (audit `DELETE` lý do "đổi loại hình lớp đào tạo"), bản ghi mới ở chức năng LLCT; đổi sang `CHUNG_CHI_KHAC` → chỉ xóa mềm bản ghi cũ.
- (h) `completed:false` → không có bản ghi (`linkStatus:"NOT_COMPLETED"`); sửa thành `true` → tạo bản ghi; sửa lại `false` → bản ghi xóa mềm.
- (G5) Ngày kết thúc trống mà `linkData.nam_tot_nghiep = 2010` → bản ghi có `nam_tot_nghiep:2010`; có ngày kết thúc 2024-06-30 → luôn ghi 2024 (giá trị của lớp thắng).
- Đích không xác định được (nguồn PRO chưa cấu hình / chức năng "Chứng chỉ quản lý" không còn / không còn trường danh mục) mà lớp đã hoàn thành → 409 `TRAINING_LINK_UNAVAILABLE` "Chưa cấu hình nơi nhận cho loại hình 'Đào tạo chuyên môn' — báo quản trị viên (Quản trị › Nguồn dữ liệu tiêu chí)"; không ghi gì. Lỗi khi ghi bản ghi liên kết → ROLLBACK cả lớp.
- Không bao giờ có 2 lớp cùng trỏ 1 bản ghi (UNIQUE `linked_record_id`).

**DT-US5 Bản ghi liên kết chỉ đọc trong hồ sơ (B2, E1).** Là USER, tôi muốn biết văn bằng lấy từ đâu và sửa ở đúng chỗ.
- `GET /api/functions` trả với 3 chức năng đích `managedBy = {kind:"TRAINING", typeCode, typeName}` (null với chức năng khác).
- `POST /api/employees/:id/records {functionId:<TĐCM>}` → 409 `FUNCTION_MANAGED_BY_TRAINING` "Trình độ chuyên môn được nhập tại Đào tạo, bồi dưỡng". `PATCH` bản ghi liên kết đổi trường không phải Tệp → 409 `RECORD_LINKED_TRAINING` kèm `details.trainingCourseId`; chỉ đổi trường Tệp → 200. Xóa bản ghi liên kết (bước 1) → 409 cùng mã. Bản ghi **không** liên kết còn sót trong chức năng bị quản lý (C1 hoặc dữ liệu lạ) → sửa/xóa như cũ, không thêm mới được.
- Nhập Excel chức năng bị quản lý: tải biểu mẫu / kiểm tra → 409 `FUNCTION_MANAGED_BY_TRAINING` (gợi ý dùng biểu mẫu Đào tạo).
- Giao diện: 3 tab hiển thị bảng như cũ, có Callout "Dữ liệu lấy từ Đào tạo, bồi dưỡng" + nút "Thêm tại Đào tạo, bồi dưỡng" (mở form lớp với loại hình chọn sẵn); dòng liên kết có nút "Mở lớp đào tạo"; không có nút Thêm/Sửa/Xóa (trừ đính kèm tệp). Tab mới "Đào tạo, bồi dưỡng (N)" trong hồ sơ sửa và trang xem.

**DT-US6 Cấu hình liên kết (ADMIN).** Là ADMIN, tôi muốn xem và chỉnh nơi nhận + ánh xạ trường của từng loại hình.
- `GET /api/training/link-config` → 3 dòng (`CHUYEN_MON`, `LY_LUAN_CHINH_TRI`, `CHUNG_CHI_QUAN_LY`), mỗi dòng: `status` (`OK` | `NO_TARGET` + lý do), `target {functionId, functionName, levelFieldKey, levelFieldLabel}` (lấy từ Quy hoạch, chỉ đọc), `fieldMap {SCHOOL?, END_DATE?, END_YEAR?, START_DATE?, CLASS_NAME?}` (khóa trường đích; chưa lưu thì là giá trị mặc định G5 kèm `isDefault:true`), `formFields[]` (các trường đích sẽ hiện ở phần văn bằng: trừ Tệp, `lookup_attr`, trường đang được ánh xạ), `linkedCount`.
- `PUT /api/training/link-config/:typeCode {fieldMap}` → 200, sau đó **đồng bộ lại** mọi lớp đã hoàn thành của loại hình đó trong cùng transaction, trả `{resynced, unchanged}`. Kiểm tra: trường đích phải thuộc chức năng đích, chưa xóa, đúng kiểu (SCHOOL/CLASS_NAME → `text`; START_DATE/END_DATE → `date`; END_YEAR → `number` nguyên), 1 trường đích chỉ nhận 1 nguồn, không ánh xạ trường mức (trường nguồn tiêu chí) → 400 theo khóa; đồng bộ lại làm ≥ 1 bản ghi vi phạm (vd trường bắt buộc) → 409 `TRAINING_RESYNC_FAILED` kèm tối đa 20 lớp lỗi, **không đổi gì**. USER → 403; cổng ghi → 503.
- Xóa (2 bước) trường đích đang được ánh xạ → 409 `FIELD_IN_USE` "Đang được ánh xạ trong Liên kết đào tạo". Đổi tên chức năng "Chứng chỉ quản lý" khi `linkedCount > 0` → 409 "Chức năng đang nhận dữ liệu từ Đào tạo, bồi dưỡng — không đổi tên được". `PUT /api/planning/criteria-sources/PRO|POLITICAL` sang **chức năng khác** khi loại hình tương ứng còn bản ghi liên kết → 409 `TRAINING_LINKS_EXIST` "Còn N bản ghi lấy từ Đào tạo, bồi dưỡng"; đổi trường trong cùng chức năng → 200 như cũ.

**DT-US7 Nhập Excel lớp đào tạo (I1).** Là USER, tôi muốn nhập hàng loạt lớp đào tạo của một loại hình.
- `GET /api/imports/templates/training/:typeCode` (mọi vai trò) → `mau-nhap-dao-tao-<mã thường>-YYYYMMDD.xlsx`: sheet "Dữ liệu" cột "Mã CBVC *", "Tên lớp *", "Ngày bắt đầu", "Ngày kết thúc", "Tên trường", "Kinh phí (VND)", "Ngày làm HS cử đi học", "Đã hoàn thành (C/K)", rồi các cột `formFields` của loại hình (theo `key`, nhãn + "*" nếu bắt buộc); sheet "Hướng dẫn"; sheet "Danh mục" (mã + tên mục đang hoạt động cho mỗi cột danh mục); `_meta` có `target=training`, `trainingType`, băm định nghĩa. Loại hình đã xóa/ẩn → 404/400; loại không liên kết → biểu mẫu chỉ có cột cố định.
- `POST /api/imports/validate {target:"training", trainingType}` + tệp → 200 xem trước `{totalRows, validRows, errorRows, duplicateRows, preview, errors}`, không ghi gì. Lỗi dòng: Mã CBVC không có/đã xóa; thiếu Tên lớp; ngày sai/kết thúc < bắt đầu; kinh phí sai; "Đã hoàn thành" khác C/K/trống (trống = C); cột văn bằng sai theo bộ kiểm tra chức năng đích (danh mục nhập bằng **mã**, không phân biệt hoa/thường). **Trùng** (bỏ qua mặc định, chọn được "Vẫn nhập"): cùng nhân sự + cùng loại hình + Tên lớp (so không dấu, gộp khoảng trắng) + Ngày bắt đầu với lớp đã có hoặc với dòng trước trong tệp.
- Tệp không phải `.xlsx` → 415; sai biểu mẫu (của chức năng/hồ sơ/danh mục/loại hình khác — so `_meta`) hoặc định nghĩa đổi → 400 `TEMPLATE_MISMATCH` "Hãy tải biểu mẫu mới"; > 10.000 dòng, 0 dòng → 400.
- `POST /api/imports/:id/commit` → khóa ghi, sao lưu trước, ghi lớp + bản ghi liên kết (cùng hàm của DT-US4), audit `CREATE` có `import_job_id` + 1 audit `IMPORT`; trả `{created, skipped, backupId}`. Tiêm lỗi dòng 500/1.000 → hoàn tác y nguyên, `IMPORT_ROLLED_BACK` như US-19. Lịch sử nhập lọc được `target=training`, hiện tên loại hình.
- Quyền: USER và ADMIN (như nhập bản ghi chức năng — Q5b); USER chỉ xem lịch sử của mình. `mode` khác `CREATE` → 400.
- Hiệu năng: 10.000 dòng kiểm tra ≤ 15 s, ghi ≤ 10 s.

**DT-US8 Chuyển dữ liệu cũ (C2).** Là ADMIN, tôi muốn nâng cấp mà mọi văn bằng cũ được quản lý ở phân hệ mới, không thay đổi dữ liệu.
- Given DB `seed:demo` cũ When khởi động bản mới → có bản sao lưu trước nâng cấp; mỗi bản ghi (kể cả đã xóa mềm, kể cả của nhân sự đã xóa mềm) của 3 chức năng đích → đúng 1 lớp: `employee_id` như bản ghi, loại hình tương ứng, `class_name` tự đặt (mục 2.4), `school_name` = giá trị trường ánh xạ SCHOOL, `end_date` = giá trị trường ánh xạ END_DATE (nếu có), ngày bắt đầu/kinh phí/ngày làm HS trống, `completed=1`, `link_data` = dữ liệu bản ghi trừ trường Tệp, `linked_record_id` = id bản ghi, `deleted_at`/`created_*`/`updated_*` theo bản ghi.
- `function_records.data`, `version`, `updated_*`, `search_text`, `record_filter_values` **không đổi**; **kết quả rà soát tiêu chuẩn quy hoạch, lọc `ff.`, thống kê trước/sau giống hệt** (test so sánh JSON trên `seed:demo`).
- Đồng bộ lại ngay sau chuyển đổi (chạy hàm của DT-US4 trên mọi lớp chuyển) → **0 bản ghi đổi** (test).
- `data_conversions` có `TRAINING_FROM_RECORDS_V1 = DONE` + thống kê (theo loại hình: số lớp, số bản ghi đã xóa mềm, số bản ghi trống mức); audit tóm tắt entity `dataConversion`. Khởi động lần 2 → không chạy lại. Lỗi giữa chừng (test tiêm lỗi) → ROLLBACK cả migration, DB y nguyên, log `error` kèm hướng dẫn `restore.cmd`. Cài mới hoặc không có chức năng đích nào → `NOT_NEEDED`; 1 loại hình không xác định được đích → bỏ qua loại đó, ghi lý do trong `details.skipped`.
- `node backend/dist/cli.js convert-training --dry-run` → in theo loại hình: chức năng đích, số lớp sẽ tạo, 10 tên lớp mẫu, số bản ghi trống mức, ánh xạ trường dùng; không ghi DB.

**DT-US9 Danh sách, tìm, lọc, xuất, xóa.** Là USER, tôi muốn xem toàn bộ lớp đào tạo của đơn vị và xuất báo cáo.
- `GET /api/training-courses?q=&typeItemId=&unitId=&departmentId=&employeeId=&completed=&linkStatus=&startFrom=&startTo=&includeLeft=&sort=&page=&pageSize=` → `{data, total, page, pageSize}`; mỗi dòng có Mã CBVC, họ tên, khoa/phòng, loại hình, các trường cố định, `levelName` (tên mục mức ở phần văn bằng, nếu có), `linkStatus`. `q` khớp không dấu trên tên lớp, tên trường, Mã CBVC, họ tên. Mặc định ẩn lớp của nhân sự nghỉ việc (bật `includeLeft`). `sort` ∈ {`startDate`, `-startDate`, `staffCode`, `className`}; sai → 400.
- `GET /api/training-courses/export?…` → `dao-tao-boi-duong-YYYYMMDD.xlsx` (các cột trên + tổng kinh phí cuối bảng); > 20.000 dòng → 400.
- ADMIN xóa 2 bước (`POST /api/delete-requests {entity:"trainingCourse"}` → token; `DELETE /api/training-courses/:id`) → lớp xóa mềm **cùng** bản ghi liên kết (audit cả hai); Thùng rác hiện "Đào tạo: <Mã CBVC> — <Tên lớp>"; khôi phục → khôi phục cả bản ghi liên kết (chức năng đích đã xóa → 409 "Hãy khôi phục chức năng … trước"); xóa vĩnh viễn (khung PR #12) → xóa cứng lớp + bản ghi liên kết. Xóa vĩnh viễn nhân sự → xóa cứng lớp của người đó. USER → 403.
- Hiệu năng: danh sách 30.000 lớp p95 ≤ 300 ms; xuất 20.000 dòng ≤ 5 s.

### 1.5 Ràng buộc
- Công nghệ giữ nguyên: Node 22, Express, Kysely + SQLite (`better-sqlite3`), zod, `exceljs`; React + TanStack Query + Tailwind. **Không thêm thư viện.**
- Chạy offline trong LAN Windows, 1 tiến trình; đóng gói zip Windows theo CLAUDE.md sau mỗi giai đoạn (Điều phối viên làm).
- Phần đặc thù SQLite (`json_extract`, PRAGMA) gói trong `backend/src/db/dialect.ts`.
- Không đổi hành vi rà soát tiêu chuẩn quy hoạch, tiêu chuẩn chức vụ (`position-standards/*`, `appointment/*` không sửa logic).

---

## 2. Khảo sát hiện trạng (mã nguồn tại 2026-12-09)

| Chủ đề | Hiện trạng | Tác động |
|--------|-----------|----------|
| Thông tin chung | Bảng `employees` (cột cố định); mô tả 1 chỗ ở `backend/src/modules/employees/schemas.ts` (`EMPLOYEE_FIELDS`, 15 cột danh mục từ `LOOKUP_TYPES` + `LOOKUP_EMPLOYEE_FIELDS`); frontend `frontend/src/pages/employees/employeeForm.ts` (`INFO_TABS`: "Thông tin 1", "Thông tin 2") | Rà soát lấy danh sách trường từ `EMPLOYEE_FIELDS` (`required=false`), nhãn theo form. |
| "Trường cá nhân dạng động" | Chức năng động `functions` / `function_fields` / `function_records.data` (JSON); kiểu `text|number|date|checkbox|file|lookup|lookup_attr` (`catalog` cũ chỉ đọc). Hồ sơ hiện mỗi chức năng 1 tab (`Edit.tsx`, `features/dynamic/RecordTab.tsx`) | Rà soát `fn.`/`ff.` đọc JSON qua `jsonExtract()` (`db/dialect.ts`). |
| **3 phần bằng cấp** | 3 chức năng: `trinh_do_chuyen_mon` "Trình độ chuyên môn" (Loại bằng* [lookup danh mục `TRINH_DO_CHUYEN_MON_LOAI_BANG` sau chuyển đổi], Chuyên ngành* text, Nơi đào tạo, Hình thức, Năm tốt nghiệp, Xếp loại, Số văn bằng, Ngày cấp); `ly_luan_chinh_tri` (Trình độ*, Nơi đào tạo, Năm tốt nghiệp, Số văn bằng, Tệp); `chung_chi_boi_duong` tên "Chứng chỉ quản lý" (Loại chứng chỉ*, Nơi cấp, Ngày cấp, Số chứng chỉ, Tệp) — `backend/src/db/seed/functions.ts` | Là **đích liên kết**; giữ nguyên cấu trúc. |
| Nguồn tiêu chí Quy hoạch | `criteria_sources` PRO (mặc định `trinh_do_chuyen_mon.loai_bang`), POLITICAL (`ly_luan_chinh_tri.trinh_do`) — `planning/criteria.ts`, `db/seed/planning-defaults.ts`; chứng chỉ: chức năng **tên** "Chứng chỉ quản lý", trường danh mục có nhãn chứa "chứng chỉ" — `planning/cert-source.ts` (`findCertSource`, migration `007_cert_from_function`); chuyên ngành: `planning/major-source.ts`; rà soát đọc `function_records` của các chức năng nguồn — `appointment/loader.ts` | Đích liên kết = các nguồn này (G3). Rà soát không đổi vì dữ liệu vẫn nằm ở `function_records`. |
| Tiêu chuẩn chứng chỉ | `position_standard_certs` (`cert_group` ANY/ALL), tối đa 3/nhóm (`position-standards/validation.ts`, `MAX_CERTS_PER_GROUP`), id mục thuộc danh mục của nguồn chứng chỉ | Không đổi (D1). |
| Danh mục tùy biến (PR #14, backend xong) | `lookup_catalogs` (`is_system`, `origin`, `employee_column`), `lookup_catalog_fields`, `lookup_items` (`data`, `version`); `/api/lookup-catalogs`, `/api/lookups/:type` đọc DB (`modules/catalogs/*`); chặn xóa mục đang dùng (`catalogs/usages.ts`); mục hệ thống chỉ có POSITION/`KHONG` (`lib/code-list.ts` `isSystemLookupRow`) | Thêm danh mục hệ thống thứ 16 **không có** `employee_column`; mở rộng `isSystemLookupRow`; thêm đếm "N lớp đào tạo" vào nơi dùng. |
| Frontend danh mục | Trang cũ `/admin/lookups` (`pages/admin/lookups/*`) đọc `/api/lookups/types` (từ DB) nên vẫn quản lý được mục của danh mục mới; ô `lookup` (`features/dynamic/LookupField.tsx`) nạp `/api/lookups/:type` bất kỳ nhưng **chưa** có lọc phụ thuộc / `lookup_attr` (DM-F03) | Form lớp dùng `FieldInput` → nên chờ DM-F03 (0.1 g). |
| Bản ghi chức năng | `records/service.ts` (`createRecordInTx`, `updateRecordInTx`, `loadRecordContext`), `records/dynamic-validator.ts`, `records/indexer.ts`, entity `record` | Đồng bộ liên kết gọi lại các hàm này (qua cờ nội bộ bỏ qua chặn "bị quản lý"). |
| Nhập Excel | `modules/import/*` (`service.ts`, `template.ts`, `xlsx-reader.ts`, `function-importer.ts`, `catalog-importer.ts`, `duplicates.ts`), an toàn nhập `lib/import-safety.ts`; `import_jobs.target` CHECK `('EMPLOYEE','FUNCTION_RECORD','CATALOG')` (migration 009) | Thêm target `TRAINING` → **dựng lại `import_jobs`** (như 009), cột `training_type`. |
| Xóa/Thùng rác | `lib/soft-delete.ts` (`assertDeletable`), `modules/delete-requests/entities.ts`, `lib/purge-helpers.ts`, `modules/trash/routes.ts` | Đăng ký entity `trainingCourse`; bản ghi liên kết bị chặn ở entity `record`. |
| Chuyển đổi dữ liệu | `data_conversions`; tiền lệ `conversions/catalog-unify.ts` gọi trong migration 009, `cli.ts convert-catalogs --dry-run`; `/admin/system` hiện trạng thái (`/api/planning/conversions`) | Chuyển đổi `TRAINING_FROM_RECORDS_V1` trong migration `010_training`. |
| Menu | `frontend/src/components/layout/Sidebar.tsx`: 3 phân hệ "QUẢN LÝ THÔNG TIN NHÂN SỰ" (Tổng quan, Danh sách nhân sự, Nhập nhân sự từ Excel, Thống kê), "QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ", "QUẢN TRỊ PHẦN MỀM" (ADMIN) | Thêm mục "Rà soát thông tin còn thiếu" vào phân hệ 1; thêm phân hệ "ĐÀO TẠO, BỒI DƯỠNG" (đặt sau phân hệ 1, trước Quy hoạch); ADMIN có thêm "Liên kết đào tạo". |
| Migration | Cuối cùng: `009_dynamic_catalogs` | Migration mới **`010_training`** (DT-B00 xác nhận lại). |

---

## 3. Thiết kế dữ liệu — migration `010_training`

| Bảng/cột | Nội dung | Ràng buộc |
|----------|----------|-----------|
| `lookup_catalogs` (thêm dòng) | `code='LOAI_HINH_DAO_TAO'`, `name='Loại hình đào tạo'`, `is_system=1`, `origin='SYSTEM'`, `employee_column=NULL`, `sort_order` sau 15 danh mục hệ thống | idempotent theo `code`; trùng tên → hậu tố " (hệ thống)" (DT-US2) |
| `lookup_items` (thêm 4 dòng) | `type='LOAI_HINH_DAO_TAO'`: `CHUYEN_MON`, `LY_LUAN_CHINH_TRI`, `CHUNG_CHI_QUAN_LY`, `CHUNG_CHI_KHAC` (sort 10/20/30/40) | chèn nếu chưa có mã; đã có (xóa mềm) → khôi phục, `is_active=1` |
| `training_courses` (mới) | `id`, `employee_id` → `employees(id)`, `type_item_id` → `lookup_items(id)`, `class_name` TEXT NOT NULL, `start_date?`, `end_date?`, `school_name?`, `cost?` INTEGER, `dossier_date?` (ngày làm HS cử đi học), `completed` INTEGER NOT NULL DEFAULT 1, `link_data` TEXT NOT NULL DEFAULT '{}', `linked_record_id?` → `function_records(id)`, `link_status` TEXT NOT NULL DEFAULT 'NO_LINK', `search_text`, `version`, audit + xóa mềm | CHECK `completed IN (0,1)`, `cost IS NULL OR cost >= 0`, `link_status IN ('LINKED','NOT_COMPLETED','NO_LINK')`, `end_date IS NULL OR start_date IS NULL OR end_date >= start_date`; **UNIQUE `linked_record_id` WHERE `linked_record_id IS NOT NULL`**; index (`employee_id`), (`type_item_id`), (`start_date`), (`deleted_at`) |
| `training_link_config` (mới) | `type_code` PK (`CHUYEN_MON`,`LY_LUAN_CHINH_TRI`,`CHUNG_CHI_QUAN_LY`), `field_map` JSON `{SCHOOL?, END_DATE?, END_YEAR?, START_DATE?, CLASS_NAME?}` (giá trị = `key` trường đích), `updated_by`, `updated_at` | Không có dòng = dùng mặc định G5 tính lúc chạy (không phụ thuộc thứ tự seed) |
| `import_jobs` (dựng lại như 009) | CHECK `target` thêm `'TRAINING'`; cột mới `training_type?` (mã loại hình) | `defer_foreign_keys`; giữ id phiên; `audit_logs.import_job_id` còn đúng |
| `data_conversions` | dòng `TRAINING_FROM_RECORDS_V1` | `DONE`/`NOT_NEEDED` |

**Liên kết không thêm cột vào `function_records`** (giữ ở phía lớp: `linked_record_id`) → không dựng lại bảng bản ghi, ít xung đột với module `records`. Bản ghi "là liên kết" ⇔ có lớp chưa xóa hoặc đã xóa trỏ tới (tra theo index UNIQUE).

### 3.1 Mục hệ thống
`isSystemLookupRow(row)` mở rộng: POSITION/`KHONG` **hoặc** `LOAI_HINH_DAO_TAO` với mã ∈ 4 mã cố định. Hành vi (không xóa/không ẩn/đổi tên được) dùng lại `guardUpdate` và entity `lookup` hiện có; `rankLevel` vẫn chỉ cho POSITION.

### 3.2 Giải đích liên kết (`backend/src/modules/training/link-target.ts`)
- `CHUYEN_MON` → `criteria_sources` PRO: chức năng + trường mức (`field_id`); `LY_LUAN_CHINH_TRI` → POLITICAL; `CHUNG_CHI_QUAN_LY` → `findCertSource(tx)` (chức năng + trường mức). Mã khác → không liên kết.
- Chức năng/trường chưa xóa, chức năng `is_active` (chức năng ẩn vẫn nhận — ghi chú ADMIN-GUIDE); không xác định được → `NO_TARGET` + lý do ("Chưa cấu hình nguồn Trình độ chuyên môn", "Không có chức năng 'Chứng chỉ quản lý'", …).
- `fieldMap` = dòng `training_link_config` nếu có (bỏ khóa trỏ trường đã xóa → coi như không ánh xạ, `status` cảnh báo) hoặc mặc định G5: chọn trường **chưa xóa, đúng kiểu, đúng key** trong danh sách: SCHOOL ∈ [`noi_dao_tao`, `noi_cap`, `ten_truong`]; END_YEAR ∈ [`nam_tot_nghiep`]; END_DATE chỉ cho `CHUNG_CHI_QUAN_LY` ∈ [`ngay_cap`]; START_DATE, CLASS_NAME: không.
- `formFields` = trường chưa xóa của chức năng đích theo `sort_order`, trừ `file`, `lookup_attr` và trường đang được ánh xạ **mà lớp có giá trị** (giao diện hiện trường ánh xạ dạng "Tự điền từ <trường lớp>" khi lớp có giá trị, ô nhập khi trống — G5). Trường mức luôn đứng đầu.

### 3.3 Đồng bộ một lớp (`backend/src/modules/training/sync.ts`, chạy trong transaction của thao tác ghi)
1. T = đích của loại hình (3.2). `desired` = (T có và `completed=1`) ? `merge(link_data, mappedValues)` : `null`, trong đó `mappedValues` chỉ gồm trường ánh xạ mà lớp có giá trị (END_YEAR = năm của `end_date`).
2. Bản ghi liên kết hiện tại R (theo `linked_record_id`, chưa xóa).
3. `desired = null` → R có thì xóa mềm R (audit `DELETE` entity `record`, `after.reason`); `linked_record_id = NULL`; `link_status` = `NOT_COMPLETED` (T có, chưa hoàn thành) hoặc `NO_LINK`.
4. `desired` và R thuộc chức năng của T → `updateRecordInTx` nội bộ với `data = desired ∪ (giá trị trường Tệp của R)`; không đổi thì không tăng `version`.
5. `desired` và R thuộc chức năng khác (đổi loại hình) hoặc không có R → xóa mềm R (nếu có), `createRecordInTx(T.functionId, desired)`; gán `linked_record_id`, `link_status='LINKED'`.
6. Lỗi kiểm tra của bản ghi → ném 400 với khóa đổi thành `linkData.<key>` (trường ánh xạ → khóa trường lớp tương ứng, vd `schoolName`); T là loại liên kết nhưng `NO_TARGET` và `completed=1` → 409 `TRAINING_LINK_UNAVAILABLE`.
- Hàm records được gọi với tùy chọn nội bộ `{ bypassTrainingGuard: true }` (không lộ ra API).

### 3.4 Tên lớp tự đặt khi chuyển đổi (2.4 của DT-US8)
`<tên mục mức>` + (` — <giá trị chuyên ngành>` nếu chức năng có trường văn bản/danh mục nhãn chứa "chuyên ngành" và có giá trị); mức trống → `<tên loại hình> (dữ liệu cũ)`; cắt ≤ 300 ký tự. Ví dụ: "Đại học — Y đa khoa", "Trung cấp", "QLNN ngạch chuyên viên".

### 3.5 Rà soát thông tin thiếu (`backend/src/modules/missing-info/*`)
Khóa trường: `emp.<key>` (cột `EMPLOYEE_FIELDS` không bắt buộc, trừ `leftDate`, `status`), `photo`, `fn.<functionId>`, `ff.<fieldId>`, `tr.<lookupItemId loại hình>`. Mỗi khóa → 1 biểu thức SQL "thiếu" trên `employees e`:
- text: `e.col IS NULL OR trim(e.col) = ''`; date/lookup: `e.col IS NULL`; `photo`: `e.photo_file_id IS NULL`.
- `fn.`: `NOT EXISTS (bản ghi chưa xóa của chức năng, employee = e.id)`.
- `ff.`: `NOT EXISTS (bản ghi chưa xóa của chức năng chứa trường, employee = e.id, giá trị JSON khác NULL, khác '' và khác '[]')` — hàm mới `jsonHasValue(column, key)` trong `dialect.ts`.
- `tr.`: `NOT EXISTS (lớp chưa xóa, type_item_id = X, employee = e.id)`.
- Điều kiện chung: `e.deleted_at IS NULL`, `status='WORKING'` (trừ `includeLeft`), lọc đơn vị/khoa/loại NV/`q`; kết hợp các khóa bằng **OR** (hợp) → mỗi nhân sự 1 dòng tự nhiên (truy vấn trên `employees`, không JOIN nhân bản); cột `missing` tính bằng `CASE WHEN … THEN 1` cho từng khóa (≤ 30) rồi ghép ở ứng dụng.

---

## 4. API (tiền tố `/api`; lỗi/CSRF/cổng ghi theo PLAN 5.3)

### 4.1 Rà soát
| Method | Đường dẫn | Quyền | Mã lỗi chính |
|--------|-----------|-------|--------------|
| GET | `/missing-info/fields` | mọi | 401 |
| GET | `/missing-info?fields=k1,k2&unitId=&departmentId=&employeeTypeId=&includeLeft=&q=&page=&pageSize=` | mọi | 400 `fields` |
| GET | `/missing-info/export?…` | mọi | 400 |

(Đặt ở `/missing-info` thay vì `/employees/missing-info` để không va route `/employees/:id`.)

### 4.2 Đào tạo
| Method | Đường dẫn | Quyền | Mã lỗi chính |
|--------|-----------|-------|--------------|
| GET | `/training-courses?…` · `/training-courses/:id` · `/training-courses/export?…` | mọi | 400, 404 |
| POST · PATCH | `/training-courses` · `/training-courses/:id` (`version`) | mọi | 400 theo khóa/`linkData.<key>`, 404, 409 `VERSION_CONFLICT` / `TRAINING_LINK_UNAVAILABLE`, 503 |
| DELETE | `/training-courses/:id` (entity `trainingCourse`, 2 bước qua `/delete-requests`) | ADMIN | 400 token, 403 |
| GET | `/employees/:id/training-courses` | mọi | 404 |
| GET · PUT | `/training/link-config` · `/training/link-config/:typeCode` | đọc mọi; ghi ADMIN | 400, 409 `TRAINING_RESYNC_FAILED` |
| GET | `/imports/templates/training/:typeCode` | mọi | 404 |
| POST | `/imports/validate` (`target=training`, `trainingType`), `/imports/:id/commit` | mọi | 400, 415, 409, 503 |
| GET | `/planning/conversions` (thêm `TRAINING_FROM_RECORDS_V1`) | ADMIN | — |

### 4.3 Thay đổi API có sẵn
| API | Thay đổi |
|-----|----------|
| `GET /functions` | thêm `managedBy` mỗi chức năng |
| `GET /employees/:id/records…` | mỗi bản ghi thêm `trainingCourseId` (null nếu không liên kết) |
| `POST /employees/:id/records`, `PATCH …/:recordId`, xóa `record` | 409 `FUNCTION_MANAGED_BY_TRAINING` / `RECORD_LINKED_TRAINING` (mục DT-US5) |
| `GET /imports/templates/functions/:id`, `POST /imports/validate` (`target=function`) | 409 với chức năng bị quản lý |
| `PATCH /functions/:id` (đổi tên), xóa `field` | 409 khi đang là đích/ánh xạ (DT-US6) |
| `PUT /planning/criteria-sources/PRO|POLITICAL` | 409 `TRAINING_LINKS_EXIST` khi đổi chức năng mà còn bản ghi liên kết |
| Xóa mục danh mục (`lookup`) | nơi dùng thêm "N lớp đào tạo" (loại hình) — `catalogs/usages.ts` |
| `POST /delete-requests`, `/trash` | entity mới `trainingCourse` |

### 4.4 Hành vi khi cấu hình Quy hoạch thay đổi
- Đổi trường mức trong **cùng** chức năng nguồn: cho phép; lớp sửa sau đó dùng trường mới (dữ liệu cũ vẫn trong `link_data`).
- Đổi sang chức năng khác khi còn bản ghi liên kết: 409 (ngoài phạm vi chuyển bản ghi). Chưa có bản ghi liên kết: cho phép.
- Xóa chức năng/trường nguồn: đã bị chặn bởi quy tắc nguồn tiêu chí hiện có; thêm chặn cho chức năng "Chứng chỉ quản lý" và trường mức của nó khi `linkedCount > 0`.

---

## 5. Nhập Excel (chi tiết DT-US7)
- Dùng lại khung nhập (`import/service.ts`, `xlsx-reader.ts`, `lib/import-safety.ts` — sao lưu trước, khóa ghi, hoàn tác) như `catalog-importer.ts`. Mới: `import/training-importer.ts`, `import/columns-training.ts`.
- Cột định danh `staffCode` (chuẩn hóa A7). Cột văn bằng sinh từ `formFields` của loại hình **tại thời điểm tải mẫu** (gồm cả trường ánh xạ, vì khi Ngày kết thúc/Tên trường trống người nhập có thể điền trực tiếp — G5); băm định nghĩa = cột cố định + `formFields` + `fieldMap` → đổi cấu hình thì biểu mẫu cũ bị từ chối.
- Kiểm tra từng dòng = cùng hàm kiểm tra của API (DT-US3) + kiểm tra bản ghi đích (không ghi) để lỗi hiện ở bước xem trước, không đợi lúc ghi.
- Ghi theo lô 500 dòng; mỗi dòng = tạo lớp + đồng bộ (3.3). Trùng theo DT-US7.
- Chức năng bị quản lý không còn nhập trực tiếp được (DT-US5) → hướng dẫn trong sheet "Hướng dẫn" của biểu mẫu chức năng cũ (nếu ai đó dùng tệp cũ: 409 kèm thông báo).

## 6. Phân quyền
| Thao tác | ADMIN | USER |
|----------|:-----:|:----:|
| Rà soát thông tin thiếu, xuất Excel rà soát | ✔ | ✔ |
| Xem/tìm/lọc/xuất danh sách lớp đào tạo; xem tab hồ sơ | ✔ | ✔ |
| Thêm/sửa lớp; nhập Excel lớp (chế độ thêm mới); tải biểu mẫu; xem lịch sử nhập của mình | ✔ | ✔ |
| Xóa lớp (2 bước), Thùng rác, khôi phục, xóa vĩnh viễn | ✔ | ✘ |
| Cấu hình liên kết đào tạo; sửa danh mục Loại hình (đổi tên, thêm loại); xem trạng thái chuyển đổi | ✔ | ✘ |
Mọi route ghi kiểm tra quyền ở backend (`requireAdmin` khi cần); frontend ẩn nút + guard route `/admin/training-links`.

---

## 7. Danh sách task

Quy ước như PLAN-DANH-MUC mục 7: 1 phiên/task; backend kèm test, `npm test -w backend` xanh mới `[x]`; UI chỉ ghi `docs/UI-SPEC.md`; frontend chờ task UI tương ứng. Ước lượng: S ≤ 2 giờ, M ≈ nửa ngày, L ≈ 1 ngày. Coder ghi "Ghi chú thực hiện" ngay dưới task khi xong (lệch kế hoạch ghi rõ).

### 7.1 Giai đoạn A — Rà soát thông tin còn thiếu (1 PR, làm ngay — không phụ thuộc DM-F)
- [x] DT-B00 — Chuẩn bị & kiểm kê
  Phụ thuộc: PR #14 đã merge | Agent: coder | File: `docs/PLAN-DAO-TAO.md` (chỉ ghi chú) | Ước lượng: S
  Xong khi: ghi lại (1) migration cuối (kỳ vọng `009`) → số migration đào tạo; (2) mọi chỗ giả định `is_system=1 ⇒ employee_column NOT NULL` hoặc "đúng 15 danh mục hệ thống" (tìm `is_system`, `employee_column`, `LOOKUP_TYPES` trong `backend/src/modules/catalogs`, `lookups`, `import`, test) để DT-B03 xử lý; (3) chỗ chặn xóa/đổi tên chức năng và trường (`functions/service.ts`, `functions/entity.ts`, `planning/criteria.ts`) để DT-B04 nối thêm; (4) `npm test` 2 workspace xanh trước khi sửa.
  **Ghi chú thực hiện (2026-12-09):**
  1. Migration cuối đúng là `009_dynamic_catalogs` → migration đào tạo là **`010_training`** (`backend/src/db/migrations/index.ts`, đăng ký thêm 1 dòng).
  2. Chỗ giả định "15 danh mục hệ thống"/`is_system=1 ⇒ employee_column NOT NULL` cho DT-B03 xử lý: test `tests/lookup-catalogs.test.ts` (dòng ~162 "15 danh mục hệ thống", ~209 "15 loại hệ thống đứng đầu"), `tests/catalogs-migration.test.ts` (~85, ~172, `count(is_system=1) = LOOKUP_TYPES.length`), `tests/seed.test.ts` (~63 `count('lookup_catalogs','is_system = 1') = 15`), `tests/lib.test.ts` (~65 `LOOKUP_TYPES` = 15 — không đổi vì danh mục mới KHÔNG thêm vào `LOOKUP_TYPES`). Mã nguồn: `modules/catalogs/service.ts` (sắp `is_system DESC, sort_order` ở ~98/~136; chặn ẩn ~221), `modules/catalogs/entity.ts:43` (chặn xóa danh mục hệ thống); `isSystemLookupRow` ở `lib/code-list.ts:40` (dùng ở `lookups/routes.ts:33`, `lookups/entity.ts:40`, `code-list.ts:119`). Không có mã nguồn nào suy ra từ `employee_column` (chỉ migration 009 ghi cột này) → thêm danh mục hệ thống thứ 16 với `employee_column=NULL` an toàn về mặt mã; nhập Excel (`import/columns-employee.ts`, `columns-function.ts`) duyệt `LOOKUP_TYPES` nên không thấy danh mục mới (đúng ý).
  3. Chặn xóa/đổi tên: `functions/service.ts` `updateFunction` (đổi `name` ở ~91, chưa có chặn nào ngoài trùng tên → DT-B04 nối kiểm tra "Chứng chỉ quản lý có liên kết"); xóa chức năng/trường: `functions/entity.ts` (`onDelete` ~68/~92 gọi `assertNotCriteriaSource`; xóa trường còn gọi `assertFieldNotReferenced` ~77 mã `FIELD_IN_USE`) → DT-B04 thêm kiểm tra ánh xạ liên kết tại cùng chỗ; đổi nguồn PRO/POLITICAL: `planning/criteria.ts` (hàm lưu nguồn ~140-160, `assertNotCriteriaSource` ở 161).
  4. Trước khi sửa: `npm test -w backend` = 60 tệp / 907 test xanh; `npm test -w frontend` = 39 tệp / 468 test xanh (Node 22, `npm ci`).
- [x] DT-B01 — API danh sách trường rà soát
  Phụ thuộc: DT-B00 | Agent: coder | File: mới `backend/src/modules/missing-info/{fields,routes}.ts`, `backend/src/app.ts`, `backend/tests/missing-info.test.ts` | Ước lượng: S
  Xong khi: `GET /api/missing-info/fields` đúng DT-US1 ý 1 (nhóm, thứ tự, loại bỏ trường bắt buộc/`leftDate`/`status`/`checkbox`/`lookup_attr`/chức năng ẩn hoặc xóa); nhóm `training` trả `[]` khi chưa có migration 010 (DT-B07 bật); 401.
  **Ghi chú thực hiện (2026-12-09):** làm đúng kế hoạch. Tệp: `backend/src/modules/missing-info/{fields,routes}.ts`, `backend/src/app.ts` (mount `/api/missing-info`), `backend/tests/missing-info.test.ts` (nhóm "fields"). Dạng trả về: `{general:[{key,label,group}], photo:[…], functions:[{functionId,name,items:[{key,label,group}]}], training:[]}`; `general` lấy từ `EMPLOYEE_FIELDS` (`required=false`, bỏ `leftDate`/`status`); chức năng chỉ lấy `is_active=1` và chưa xóa, trường loại `checkbox`/`lookup_attr` bị bỏ (trường `file` vẫn có). `fields.ts` còn xuất `loadMissingFields()` (bảng tra khóa → định nghĩa) cho DT-B02 và để DT-B07 bật nhóm `training` (hiện cố định `[]`; khóa `tr.*` trả 400 như khóa lạ).
- [x] DT-B02 — API rà soát + xuất Excel
  Phụ thuộc: DT-B01 | Agent: coder | File: mới `backend/src/modules/missing-info/{service,export}.ts`, `backend/src/db/dialect.ts` (`jsonHasValue`), `backend/tests/missing-info.test.ts`, `backend/tests/perf/missing-info.ts` | Ước lượng: M
  Xong khi: test DT-US1 (hợp: ví dụ NV001–NV004/NV009, mỗi người 1 dòng, `missing` đúng; `fn.`/`ff.`/`photo`; bản ghi xóa mềm không tính; lọc + `q` + `includeLeft`; sắp xếp; phân trang; 400 các trường hợp; 0 kết quả); tệp xuất đúng 2 sheet, cột theo trường chọn, chống chèn công thức; đo p95 ≤ 500 ms / xuất ≤ 3 s trên `seed:large`, ghi số liệu.
  **Ghi chú thực hiện (2026-12-09):** Tệp mới: `modules/missing-info/{service,export}.ts` (+ `routes.ts` ở DT-B01), `db/dialect.ts` thêm `jsonHasValue(column, key)`, `tests/missing-info.test.ts` (18 test: 4 nhóm fields + 11 danh sách + 3 xuất), `tests/perf/missing-info.ts` (+ script `npm run perf:missing-info -w backend`, thêm vào `backend/package.json`). Cách làm: 1 truy vấn trên `employees e` (JOIN `units`, `departments`) với HỢP (OR) các biểu thức "thiếu", `COUNT(*) OVER()` lấy tổng; truy vấn thứ hai chỉ cho các nhân sự của trang hiện tại tính `missing` bằng `CASE WHEN … THEN 1` (tránh tính CASE cho mọi dòng). Xuất: sheet "Danh sách" + "Điều kiện" (chống công thức qua `addTableSheet`/`safeCell`); > 5.000 dòng → 400. Nhãn trường chức năng trong xuất/cột là "<Tên chức năng> › <Nhãn>".
  **Lệch/điểm cần lưu ý so với kế hoạch:** (1) `jsonHasValue` coi chuỗi chỉ gồm khoảng trắng là rỗng (kế hoạch chỉ nêu NULL, '' và '[]') cho khớp G7. (2) "Họ tên không dấu" sắp theo `employees.search_text` (bắt đầu bằng họ tên đã bỏ dấu; chỉ lệch khi hai người trùng họ tên và khác bí danh) vì không có cột họ tên không dấu riêng; `COLLATE NOCASE` không đúng cho tiếng Việt. (3) Sắp khoa/phòng theo `departments.sort_order`, rồi tên. (4) Khóa lặp trong `fields` được bỏ trùng; `tr.*` chưa dùng được (400). (5) Không thêm chỉ mục JSON: `NOT EXISTS` dùng sẵn `ix_function_records_employee(employee_id, function_id)`.
  **Số liệu perf** (`npm run perf:missing-info`, `seed:large`: 3.000 nhân sự, 29.949 bản ghi chức năng, đã gồm cả nghỉ việc; 10 trường = 5 thông tin chung + 3 trường chức năng + Ảnh + 1 "Chưa có bản ghi"; chưa có loại hình đào tạo ở giai đoạn A; 60 lượt tuần tự, trang 1-20 × 50 dòng, cả 3.000 người đều "thiếu"): **p50 9 ms, p95 14 ms, max 19 ms** (giới hạn ≤ 500 ms); **xuất 3.000 dòng 471 ms, 166 KB** (giới hạn ≤ 3 s). Chạy lại sau khi có migration 010 để đo cả 2 loại hình đào tạo (DT-B07).
- [x] DT-U01 — Thiết kế màn hình rà soát
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: S
  Xong khi: trang `/employees/missing-info` "Rà soát thông tin còn thiếu": hộp chọn nhiều trường có nhóm (Thông tin chung / Ảnh / Chức năng › trường / Đào tạo) + tìm + "Bỏ chọn tất cả", nhãn đã chọn dạng chip; bộ lọc đơn vị/khoa/loại NV/"Gồm cả người đã nghỉ việc"; nút "Rà soát", "Xuất Excel"; bảng (Mã CBVC, Họ tên, Khoa/phòng, Các trường thiếu dạng nhãn, Số trường thiếu), bấm dòng mở hồ sơ đúng tab; trạng thái chưa chọn/rỗng/lỗi/tải; giữ lựa chọn trên URL; microcopy 400.
- [x] DT-F01 — Màn hình rà soát + menu
  Phụ thuộc: DT-U01, DT-B02 | Agent: coder | File: mới `frontend/src/api/missingInfo.ts`, `frontend/src/pages/missing-info/{MissingInfoPage,FieldPicker}.tsx` + test, `frontend/src/router.tsx`, `frontend/src/components/layout/Sidebar.tsx` (+ `Sidebar.test.tsx`), `frontend/src/pages/employees/deepLink.ts` (mở tab theo trường) | Ước lượng: M
  Xong khi: mục menu "Rà soát thông tin còn thiếu" trong "QUẢN LÝ THÔNG TIN NHÂN SỰ" cho mọi vai trò; chọn trường → danh sách hợp; xuất Excel tải tệp; mở hồ sơ đúng tab; tham số trên URL; test RTL các trạng thái; route `/employees/missing-info` không bị `/employees/:id` bắt nhầm (test).

### 7.2 Giai đoạn B — [BACKEND] Đào tạo, bồi dưỡng (1 PR; làm song song DM-F được)
  **Ghi chú thực hiện (2026-12-09):** Tệp mới: `frontend/src/api/missingInfo.ts` (`getFields`, `getMissing`, `exportMissing`, hook `useMissingFields` staleTime 5 phút), `pages/missing-info/{MissingInfoPage,FieldPicker,fieldCatalog}.ts(x)` + `MissingInfoPage.test.tsx` (15 test: route không bị `/employees/:id` bắt nhầm, chưa chọn, chọn có nhóm, vào từ URL, tab đúng, chip "+N", rỗng, tải, lỗi 500/400, lỗi tải trường, khóa lạ, bản nháp đổi, xuất Excel, > 5.000, USER, axe). Sửa: `router.tsx` (route khai báo trước `/employees/:id`), `Sidebar.tsx` (mục "Rà soát thông tin còn thiếu" icon `ClipboardList` sau "Nhập nhân sự từ Excel"; "Danh sách nhân sự" dùng `end` nên chỉ sáng ở đúng `/employees`, hệ quả: ở `/employees/:id` và `/employees/new` mục này không còn sáng), `Sidebar.test.tsx` (danh sách mục + test aria-current), `auth.test.tsx` (số liên kết 15 → 16), `deepLink.ts` (nhận thêm `?tab=fn-<id>`) và test ở `Edit.test.tsx`. Đối chiếu API: dòng kết quả `{id,staffCode,fullName,status,unit:{id,name},department:{id,name},missing[],missingCount}`; nhãn chức năng ghép "<Tên> › <Nhãn>" ở client. **Chưa làm / đơn giản hóa so với UI-SPEC 21:** (1) `MultiCombobox` dùng chung nên tiêu đề nhóm trong popup là chữ in hoa nhỏ, chưa dính đầu nhóm, chưa có chân popup "Xong/Đã chọn N/30", chưa tìm theo tên nhóm, hint từng mục ("Chưa có bản ghi"...) chưa có; (2) chip đã chọn chưa gập "Xem thêm N trường" (quá 8); (3) bố cục < 640px (khối gập "Bộ lọc", bottom sheet) và cột Mã CBVC dính theo 21.9 mới ở mức `stickyFirstColumn`; (4) nút "Bỏ trường lỗi" cho 400 khóa không hợp lệ (chỉ hiện thông báo của máy chủ); (5) chưa thêm test e2e (thuộc DT-T01).
- [ ] DT-B03 — Migration 010: danh mục Loại hình, bảng, dựng lại `import_jobs`, mục hệ thống
  Phụ thuộc: DT-B00 | Agent: coder | File: mới `backend/src/db/migrations/010_training.ts`, `backend/src/db/migrations/index.ts`, `backend/src/db/schema.ts`, `backend/src/lib/code-list.ts` (`isSystemLookupRow`), các chỗ DT-B00 kiểm kê ở mục (2), `backend/tests/training-migration.test.ts`, `backend/tests/backup-migrate.test.ts` | Ước lượng: M
  Xong khi: test DT-US2 (danh mục + 4 mục trên DB cũ, DB trống, chạy 2 lần; trùng tên → hậu tố; trùng mã → ROLLBACK có thông báo; 4 mục không xóa/ẩn, đổi tên được; thêm mục mới được); bảng/CHECK/UNIQUE/index mục 3; `import_jobs` giữ id + FK (`foreign_key_check` rỗng); `/api/lookups/types` và trang danh mục cũ hiện danh mục mới; test danh mục cũ xanh.
- [ ] DT-B04 — Giải đích & cấu hình liên kết; chặn thay đổi làm vỡ liên kết
  Phụ thuộc: DT-B03 | Agent: coder | File: mới `backend/src/modules/training/{link-target,link-config,routes,schemas}.ts`, `backend/src/modules/functions/{service,entity}.ts`, `backend/src/modules/planning/criteria.ts`, `backend/tests/training-link-config.test.ts` | Ước lượng: M
  Xong khi: `GET /api/training/link-config` đúng DT-US6 (đích từ PRO/POLITICAL/`findCertSource`, `NO_TARGET` + lý do, `fieldMap` mặc định G5 + `isDefault`, `formFields`, `linkedCount`); `PUT` kiểm tra kiểu/thuộc chức năng/trùng đích/không ánh xạ trường mức → 400; USER 403; chặn xóa trường được ánh xạ, đổi tên "Chứng chỉ quản lý", đổi nguồn PRO/POLITICAL sang chức năng khác khi có liên kết (409; khi chưa có liên kết → 200). Phần "đồng bộ lại sau PUT" để DT-B05 (PUT tạm trả `resynced: 0` khi chưa có lớp).
- [ ] DT-B05 — CRUD lớp + đồng bộ bản ghi liên kết
  Phụ thuộc: DT-B04 | Agent: coder | File: mới `backend/src/modules/training/{service,sync,validation}.ts`, `backend/src/modules/training/routes.ts`, `backend/src/modules/records/service.ts` (tùy chọn nội bộ `bypassTrainingGuard`), `backend/src/modules/training/link-config.ts` (đồng bộ lại khi PUT), `backend/tests/training-courses.test.ts`, `backend/tests/training-sync.test.ts` | Ước lượng: L
  Xong khi: test DT-US3 (201/200, mọi lỗi 400 theo khóa, `linkData.<key>`, lớp chưa hoàn thành không bắt buộc, loại không liên kết + `linkData` → 400, `version` 409, không đổi → không tăng version, 404, 503, audit) và DT-US4 (3 loại sinh đúng bản ghi + `data`; 2 lớp → 2 bản ghi; sửa → cập nhật, giữ Tệp; đổi loại hình → xóa mềm + tạo mới; `completed` bật/tắt; G5 ghi đè/giữ; `NO_TARGET` → 409 không ghi; lỗi bản ghi → ROLLBACK; UNIQUE liên kết); `PUT link-config` đồng bộ lại trong transaction, lỗi → 409 `TRAINING_RESYNC_FAILED` không đổi gì; **rà soát tiêu chuẩn quy hoạch đổi đúng sau khi thêm lớp ThS** (test qua `/api/appointment/review`).
- [ ] DT-B06 — Bảo vệ bản ghi liên kết, `managedBy`, chặn nhập Excel chức năng bị quản lý, xóa/khôi phục/xóa vĩnh viễn
  Phụ thuộc: DT-B05 | Agent: coder | File: `backend/src/modules/records/{service,routes,entity}.ts`, `backend/src/modules/functions/service.ts` (`listDefinitions` + `managedBy`), `backend/src/modules/import/{service,template}.ts`, mới `backend/src/modules/training/entity.ts`, `backend/src/modules/delete-requests/entities.ts`, `backend/src/lib/purge-helpers.ts`, `backend/src/modules/employees/entity.ts`, `backend/src/modules/catalogs/usages.ts`, `backend/tests/training-guard.test.ts`, `backend/tests/training-delete.test.ts` | Ước lượng: M
  Xong khi: test DT-US5 (409 thêm/sửa/xóa bản ghi liên kết, chỉ sửa Tệp → 200, bản ghi không liên kết trong chức năng bị quản lý sửa/xóa được, `trainingCourseId` trong DTO, `managedBy`, biểu mẫu/kiểm tra nhập chức năng bị quản lý → 409) và phần xóa của DT-US9 (2 bước, xóa mềm kèm bản ghi, nhãn Thùng rác, khôi phục kèm bản ghi, khôi phục khi chức năng đích đã xóa → 409, xóa vĩnh viễn lớp/nhân sự kèm dọn, USER 403); mục loại hình đang dùng → 409 "N lớp đào tạo"; test records/import/trash cũ xanh.
- [ ] DT-B07 — Danh sách, tìm, lọc, xuất Excel lớp; tab hồ sơ; rà soát theo loại hình
  Phụ thuộc: DT-B05 | Agent: coder | File: `backend/src/modules/training/{list-query,export,routes}.ts`, `backend/src/modules/missing-info/{fields,service}.ts` (bật nhóm `training`, khóa `tr.`), `backend/tests/training-list.test.ts`, `backend/tests/missing-info.test.ts` | Ước lượng: M
  Xong khi: test DT-US9 phần danh sách/xuất (lọc từng tham số, `q` không dấu, mặc định ẩn người nghỉ việc, `sort` sai 400, `levelName`, tổng kinh phí, > 20.000 → 400) và `GET /api/employees/:id/training-courses` (sắp xếp, 404); rà soát `tr.<id>` đúng DT-US1; hiệu năng danh sách 30.000 lớp p95 ≤ 300 ms.
- [ ] DT-B08 — Nhập Excel lớp đào tạo theo loại hình
  Phụ thuộc: DT-B05, DT-B03 | Agent: coder | File: `backend/src/modules/import/{routes,service,template,types,xlsx-reader}.ts`, mới `backend/src/modules/import/{training-importer,columns-training}.ts`, `backend/tests/import-training.test.ts` | Ước lượng: L
  Xong khi: test DT-US7 (biểu mẫu đủ cột + Danh mục + `_meta`; loại không liên kết chỉ cột cố định; mọi lỗi dòng; trùng DB/tệp bỏ qua, "Vẫn nhập"; 415/400 sai mẫu/định nghĩa đổi; commit sao lưu + audit `import_job_id` + bản ghi liên kết; tiêm lỗi → hoàn tác y nguyên; lịch sử lọc `target=training`; USER được, `mode` khác → 400); 10.000 dòng: kiểm tra ≤ 15 s, ghi ≤ 10 s; test nhập cũ xanh.
- [ ] DT-B09 — Chuyển dữ liệu cũ `TRAINING_FROM_RECORDS_V1` + dry-run
  Phụ thuộc: DT-B05, DT-B06 | Agent: coder | File: mới `backend/src/conversions/training-from-records.ts`, `backend/src/conversions/training-from-records-dry-run.ts`, `backend/src/db/migrations/010_training.ts` (gọi chuyển đổi), `backend/src/cli.ts`, `backend/tests/training-conversion.test.ts` | Ước lượng: L
  Xong khi: test DT-US8 đầy đủ (mọi bản ghi kể cả xóa mềm/nhân sự xóa mềm → 1 lớp; tên lớp 3.4; trường ánh xạ; `link_data` trừ Tệp; bản ghi không đổi `data/version/updated_*/search_text`/chỉ mục; đồng bộ lại sau chuyển đổi = 0 thay đổi; **so sánh JSON rà soát tiêu chuẩn + `ff.` + thống kê trước/sau trên `seed:demo` giống hệt**; `DONE`/`NOT_NEEDED`/`details.skipped`; tiêm lỗi → ROLLBACK, DB y nguyên; chạy lại không đổi); dry-run không ghi; `seed:large` ≤ 15 s. **Phụ thuộc quyết định (b)(c)** — nếu Thuyen chọn C1 thì task này bỏ.
- [ ] DT-B10 — Dữ liệu mẫu, hiệu năng, hồi quy
  Phụ thuộc: DT-B07, DT-B08, DT-B09 | Agent: coder | File: `backend/src/db/seed/{demo,large,sample-data}.ts`, mới `backend/src/db/seed/training-sample.ts`, `backend/tests/perf/training.ts`, `backend/package.json` (script `perf:training`) | Ước lượng: S
  Xong khi: `seed:demo` có lớp mẫu của cả 4 loại (có lớp chưa hoàn thành), `seed:large` có ~30.000 lớp; `sample-data.ts` không sinh bản ghi ngẫu nhiên vào chức năng bị quản lý (sinh qua lớp); số liệu hiệu năng DT-US1/US7/US9 đạt, ghi vào ghi chú; `npm test -w backend` + `tsc --noEmit` sạch.

### 7.3 Giai đoạn C — [UI-DESIGN] (ui-ux-designer → `docs/UI-SPEC.md`; làm song song giai đoạn B)
- [ ] DT-U02 — Phân hệ Đào tạo: danh sách, form lớp, tab hồ sơ, tab chức năng chỉ đọc
  Phụ thuộc: — (nên đọc mục DM-U02 của UI-SPEC nếu đã có) | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: M
  Xong khi: nhóm menu "ĐÀO TẠO, BỒI DƯỠNG" (vị trí sau "QUẢN LÝ THÔNG TIN NHÂN SỰ"), mục "Thông tin đào tạo, bồi dưỡng" (`/training`); trang danh sách (bộ lọc, tìm, bảng, tổng kinh phí, Xuất Excel, Nhập từ Excel, Thêm lớp); form lớp (modal rộng hoặc trang): chọn nhân sự theo Mã CBVC/họ tên, Loại hình, 6 trường cố định, "Đã hoàn thành", khối "Thông tin văn bằng/chứng chỉ" hiện theo loại hình (trường mức đầu tiên, trường ánh xạ hiện "Tự điền từ …" hoặc ô nhập), thông báo khi loại hình không liên kết / chưa hoàn thành / `TRAINING_LINK_UNAVAILABLE`; trạng thái liên kết dạng nhãn có chữ; tab "Đào tạo, bồi dưỡng (N)" trong hồ sơ sửa/xem; 3 tab bằng cấp chỉ đọc (Callout nhắc "Mục này chỉ để xem. Muốn thêm hoặc sửa, vào Đào tạo, bồi dưỡng." + nút "Thêm tại Đào tạo, bồi dưỡng" + "Mở lớp đào tạo" từng dòng, chỉ đính kèm tệp); hộp xóa 2 bước nêu "bản ghi … trong Trình độ chuyên môn cũng bị xóa"; trạng thái rỗng/lỗi/tải; microcopy 400/409.
- [ ] DT-U03 — Nhập Excel đào tạo, cấu hình liên kết, trạng thái chuyển đổi
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: S
  Xong khi: trang nhập `/import` có đối tượng "Đào tạo, bồi dưỡng — <loại hình>" (các bước như nhập chức năng: tải mẫu → tải lên → xem trước mới/trùng/lỗi → xác nhận → kết quả); trang ADMIN `/admin/training-links` "Liên kết đào tạo": 3 thẻ loại hình (chức năng đích + trường mức chỉ đọc, liên kết tới Nguồn dữ liệu tiêu chí, trạng thái, bảng ánh xạ 5 trường lớp → trường đích, số bản ghi liên kết, cảnh báo "Lưu sẽ đồng bộ lại N bản ghi", hộp lỗi `TRAINING_RESYNC_FAILED`); `/admin/system` hiện `TRAINING_FROM_RECORDS_V1`.

### 7.4 Giai đoạn D — [FRONTEND] + kiểm thử (1 PR; **sau DM-F** — 0.1 (g))
- [ ] DT-F02 — API client, kiểu, route, menu phân hệ mới
  Phụ thuộc: DT-U02, DT-B05, DM-F01 | Agent: coder | File: mới `frontend/src/api/training.ts`, `frontend/src/api/functions.ts` (`managedBy`), `frontend/src/api/records.ts` (`trainingCourseId`), `frontend/src/router.tsx`, `frontend/src/components/layout/Sidebar.tsx` (+ test) | Ước lượng: S
  Xong khi: kiểu `TrainingCourse`, `LinkConfig`; route `/training`, `/admin/training-links` (guard ADMIN); menu theo vai trò (test).
- [ ] DT-F03 — Trang danh sách lớp
  Phụ thuộc: DT-F02, DT-B07 | Agent: coder | File: mới `frontend/src/pages/training/{TrainingListPage,TrainingFilters}.tsx` + test | Ước lượng: M
  Xong khi: lọc/tìm/sắp xếp/phân trang trên URL, tổng kinh phí, xuất Excel, xóa 2 bước (ADMIN), `VersionConflictDialog`, trạng thái rỗng/lỗi.
- [ ] DT-F04 — Form lớp với khối văn bằng động
  Phụ thuộc: DT-F02, DM-F03, DT-B05 | Agent: coder | File: mới `frontend/src/pages/training/{TrainingFormModal,LinkDataSection}.tsx` + test, dùng `frontend/src/features/dynamic/{FieldInput,buildZod}.tsx` | Ước lượng: M
  Xong khi: đổi loại hình → khối văn bằng đổi theo `formFields`; trường ánh xạ tự điền/ô nhập theo G5; lỗi 400 `linkData.<key>` hiện đúng ô; 409 `TRAINING_LINK_UNAVAILABLE` hiện Callout; "Đã hoàn thành" tắt → khối văn bằng không bắt buộc; chọn nhân sự theo Mã CBVC.
- [ ] DT-F05 — Hồ sơ: tab "Đào tạo, bồi dưỡng" và 3 tab chỉ đọc
  Phụ thuộc: DT-F04, DT-B06 | Agent: coder | File: `frontend/src/pages/employees/{Edit,View}.tsx`, mới `frontend/src/pages/employees/training/TrainingTab.tsx`, `frontend/src/features/dynamic/RecordTab.tsx`, test kèm | Ước lượng: M
  Xong khi: **Dòng nhắc người dùng (Thuyen yêu cầu):** trên đầu mỗi tab trong 3 tab bằng cấp luôn hiện 1 dòng nhắc cố định: "Mục này chỉ để xem. Muốn thêm hoặc sửa, vào Đào tạo, bồi dưỡng." (kèm liên kết tới trang Đào tạo, bồi dưỡng của người này); nút Thêm bị ẩn. Tab mới (đếm số lớp, thêm/sửa từ hồ sơ, loại hình chọn sẵn khi bấm từ tab bằng cấp); chức năng `managedBy` ẩn Thêm/Sửa/Xóa, hiện Callout + "Mở lớp đào tạo", vẫn đính kèm tệp; test `RecordTab`/`Edit` cũ xanh.
- [ ] DT-F06 — Nhập Excel đào tạo
  Phụ thuộc: DT-U03, DT-B08, DM-F06 | Agent: coder | File: `frontend/src/pages/import/*`, `frontend/src/api/imports.ts`, test kèm | Ước lượng: S
  Xong khi: chọn "Đào tạo, bồi dưỡng — <loại hình>" → tải mẫu, tải lên, xem trước, xác nhận, kết quả; 415/400/409/503 đúng; lịch sử lọc "Đào tạo"; chức năng bị quản lý không còn trong danh sách đối tượng nhập chức năng (hoặc khóa kèm giải thích).
- [ ] DT-F07 — Trang Liên kết đào tạo (ADMIN) + trạng thái chuyển đổi
  Phụ thuộc: DT-U03, DT-B04, DT-B09 | Agent: coder | File: mới `frontend/src/pages/admin/training-links/TrainingLinksPage.tsx` + test, `frontend/src/pages/admin/system/SystemPage.tsx` | Ước lượng: S
  Xong khi: xem 3 loại hình, sửa ánh xạ, xác nhận "đồng bộ lại N bản ghi", hiện lỗi `TRAINING_RESYNC_FAILED`; `/admin/system` hiện `TRAINING_FROM_RECORDS_V1`.
- [ ] DT-F08 — Hướng dẫn ADMIN, E2E, kiểm thử cuối
  Phụ thuộc: DT-F01, DT-F03..DT-F07, DT-B10 | Agent: coder | File: `docs/ADMIN-GUIDE.md`, `docs/PLAN.md` (1 dòng ở mục 2.2 trỏ sang tệp này), mới `frontend/e2e/training.spec.ts`, `frontend/e2e/missing-info.spec.ts` | Ước lượng: S
  Xong khi: ADMIN-GUIDE có: rà soát thông tin thiếu, danh mục Loại hình (4 mục cố định, thêm loại), liên kết (đích theo Nguồn dữ liệu tiêu chí, ánh xạ, chỉ đọc, không đổi tên "Chứng chỉ quản lý"), nhập Excel theo loại hình, chuyển dữ liệu cũ (dry-run trước nâng cấp, đọc trạng thái, khôi phục bản sao lưu); E2E: USER thêm lớp "Đào tạo chuyên môn — Thạc sĩ" cho 1 người → tab Trình độ chuyên môn có bản ghi chỉ đọc → rà soát tiêu chuẩn đổi kết quả → rà soát thông tin thiếu "Chưa có Lý luận chính trị" liệt kê người đó → ADMIN xóa lớp (2 bước) → bản ghi biến mất → khôi phục; `npm test` 2 workspace + ESLint sạch.
- [ ] DT-T01 — Kiểm thử & review toàn bộ
  Phụ thuộc: DT-F08 | Agent: tester | File: `docs/REVIEW.md` | Ước lượng: M
  Xong khi: chạy mục 8; ghi lỗi theo mức Critical/High/Medium/Low; quy trình sửa tối đa 3 vòng/bug theo CLAUDE.md.

### 7.5 Thứ tự & phụ thuộc
- Giai đoạn A: DT-B00 → DT-B01 → DT-B02 ; DT-U01 (song song) ; (DT-U01, DT-B02) → DT-F01. **PR A riêng**, đóng gói zip sau PR.
- Giai đoạn B: DT-B00 → DT-B03 → DT-B04 → DT-B05 → (DT-B06, DT-B07, DT-B08) ; (DT-B05, DT-B06) → DT-B09 ; (DT-B07, DT-B08, DT-B09) → DT-B10. Làm song song DM-F (DM-F chỉ sửa frontend).
- Giai đoạn C: DT-U02, DT-U03 song song giai đoạn B.
- Giai đoạn D: cần DM-F01, DM-F03, DM-F06 xong (khuyến nghị toàn bộ DM-F) → DT-F02 → (DT-F03, DT-F04) ; DT-F04 → DT-F05 ; DT-F06 ; DT-F07 ; tất cả + DT-F01 → DT-F08 → DT-T01. Không có phụ thuộc vòng.
- **Phát hành:** bản zip sau giai đoạn A cài thật được. Bản sau giai đoạn B (chỉ backend) đã chạy chuyển đổi và **chặn thêm bản ghi** vào 3 chức năng bằng cấp trong khi giao diện chưa có form đào tạo → **không cài lên máy thật** trước khi xong giai đoạn D (như P4 của PLAN-DANH-MUC).

### 7.6 Ánh xạ story → task và ảnh hưởng nếu Thuyen chọn khác ★
| Story | Task |
|-------|------|
| DT-US1 | B01, B02, B07, U01, F01 |
| DT-US2 | B03, U02 |
| DT-US3 | B05, U02, F04 |
| DT-US4 | B04, B05, U02, F04 |
| DT-US5 | B06, U02, F05 |
| DT-US6 | B04, B05, U03, F07 |
| DT-US7 | B08, U03, F06 |
| DT-US8 | B09, U03, F07 |
| DT-US9 | B06, B07, U02, F03 |
| Hiệu năng/hồi quy | B02, B07, B08, B10, F08, T01 |

| Nếu chọn | Ảnh hưởng |
|----------|-----------|
| (a) A2/A3 | DT-B05 thêm bước "chọn lớp đại diện" và chỉ giữ 1 bản ghi/loại; DT-B09 gộp bản ghi cũ (mất dữ liệu — cần thêm quyết định). |
| (b) B1 + (c) C1 | Bỏ DT-B09; DT-B06 không chặn thêm/nhập trực tiếp (chỉ chặn sửa bản ghi liên kết); DT-F05 nhỏ hơn. (b) B3: DT-F05 ẩn tab thay vì chỉ đọc. |
| (c) C3 | DT-B09 thành API ADMIN `POST /training/convert-legacy` (dry-run + sao lưu + khóa ghi như nhập Excel) thay vì trong migration; thêm nút ở DT-F07. |
| (d) D2 | Thêm task sửa `appointment/loader.ts`, `planning/cert-source.ts`, tiêu chuẩn chọn chứng chỉ từ danh mục khác — rủi ro cao, cần kế hoạch riêng. |
| (e) E2 | Thêm cờ "đã sửa tay" trên lớp, bỏ chặn PATCH ở DT-B06, đồng bộ bỏ qua bản ghi đã sửa tay. |
| (f) F2 | DT-B01/B02 chỉ còn nhóm `general`/`photo`; bỏ phần `training` ở DT-B07. Không xuất Excel → bỏ phần export DT-B02. |
| (h) H2 | Bỏ cột `completed` và trạng thái `NOT_COMPLETED`. |
| (i) I2 | DT-B08 biểu mẫu chung, cột văn bằng có tiền tố loại hình, thêm lỗi "cột không thuộc loại hình của dòng". |
| (j) J2 | DT-B03 chặn `POST /lookups/LOAI_HINH_DAO_TAO` (409). |

---

## 8. Test chính (tester ghi `docs/REVIEW.md`)
1. Rà soát: hợp nhiều trường, mỗi người 1 dòng, `missing` đúng; trường động (`fn.`/`ff.`), bản ghi xóa mềm, người nghỉ việc, đào tạo; xuất Excel; 400; hiệu năng.
2. Liên kết: 3 loại sinh bản ghi đúng chức năng/dữ liệu; nhiều lớp cùng loại; sửa/đổi loại/hoàn thành bật-tắt; giữ Tệp; G5; `NO_TARGET`; ROLLBACK khi lỗi; không 2 lớp trỏ 1 bản ghi.
3. Rà soát tiêu chuẩn quy hoạch: thêm lớp ThS/LLCT/Chứng chỉ quản lý làm kết quả đổi đúng; chuyển đổi không đổi kết quả (so sánh JSON trước/sau); chứng chỉ trong tiêu chuẩn (2 nhóm, ≤ 3) vẫn chọn từ đúng danh mục.
4. Chỉ đọc: API chặn thêm/sửa/xóa/nhập Excel vào chức năng bị quản lý; giao diện không hiện nút; đổi tên "Chứng chỉ quản lý", xóa trường ánh xạ, đổi nguồn PRO/POLITICAL bị chặn đúng.
5. Nhập Excel đào tạo: lỗi dòng, trùng, xem trước không ghi, sao lưu, hoàn tác, 415, biểu mẫu cũ bị từ chối.
6. Chuyển đổi: bản ghi xóa mềm, idempotent, tiêm lỗi, dry-run, cài mới `NOT_NEEDED`.
7. Xóa/khôi phục/xóa vĩnh viễn lớp và nhân sự; Thùng rác; mục Loại hình hệ thống.
8. Phân quyền 401/403, CSRF, cổng ghi 503; hồi quy toàn bộ test cũ (chức năng động, nhập Excel, danh mục, quy hoạch, sao lưu/khôi phục).

## 9. Phụ thuộc & xung đột
- **PR #14 (danh mục tùy biến, backend):** đã merge — DT-B dùng `lookup_catalogs`, `requireCatalog`, `catalogs/usages.ts`, kiểu `lookup` mọi danh mục, khung `import` có target `CATALOG`. DT-B00 xác nhận trên nhánh làm việc.
- **DM-F (frontend danh mục, chưa làm):** DT-F04 cần bộ nhập trường dùng chung (DM-F03); DT-F06 cần bước nhập tách dùng lại (DM-F06); DT-F02 sửa cùng `Sidebar.tsx`/`router.tsx` với DM-F01. Giai đoạn A (rà soát) chỉ đụng `Sidebar.tsx`/`router.tsx` 1 dòng — xung đột nhỏ, giải khi rebase.
- **Tệp có khả năng xung đột với DM-F:** `frontend/src/components/layout/Sidebar.tsx`, `frontend/src/router.tsx`, `frontend/src/features/dynamic/*`, `frontend/src/pages/import/*`, `frontend/src/pages/admin/system/SystemPage.tsx`, `docs/UI-SPEC.md`, `docs/ADMIN-GUIDE.md`.
- **Tệp backend dùng chung với Quy hoạch:** `planning/criteria.ts`, `planning/cert-source.ts` (chỉ đọc), `functions/service.ts` — DT-B04 chỉ **thêm** kiểm tra, không đổi logic rà soát.
- Đóng gói zip Windows sau mỗi PR theo CLAUDE.md (Điều phối viên).

## 10. Rủi ro
| Rủi ro | Ảnh hưởng | Giảm thiểu |
|--------|-----------|-----------|
| Nguồn chứng chỉ tìm theo **tên** chức năng "Chứng chỉ quản lý" | ADMIN đổi tên → mất đích liên kết và nguồn tiêu chuẩn | Chặn đổi tên khi có liên kết (DT-B04); ADMIN-GUIDE; trang Liên kết hiện trạng thái `NO_TARGET` rõ lý do. |
| Chuyển đổi trong migration làm hỏng nâng cấp | Dịch vụ không khởi động | Sao lưu tự động trước migrate; 1 transaction, ROLLBACK; dry-run trước nâng cấp; test trên bản sao `seed:large`; hướng dẫn `restore.cmd`. |
| Hai nguồn dữ liệu lệch nhau (lớp ↔ bản ghi) | Hồ sơ và đào tạo khác nhau | Đồng bộ trong cùng transaction; bản ghi liên kết chỉ đọc (E1); test "đồng bộ lại = 0 thay đổi"; UNIQUE liên kết. |
| ADMIN thêm trường bắt buộc vào chức năng đích | Lớp cũ sửa lại bị bắt nhập thêm; đồng bộ lại khi đổi ánh xạ có thể 409 | Theo quy tắc "bắt buộc khi sửa" hiện có; `TRAINING_RESYNC_FAILED` liệt kê lớp lỗi, không đổi gì; ADMIN-GUIDE. |
| Tên lớp tự đặt khi chuyển đổi không giống tên thật | Người dùng thấy lạ | Dry-run in mẫu; tên có thể sửa sau; ghi chú "(dữ liệu cũ)" khi thiếu mức. |
| Rà soát trường động đọc JSON từng bản ghi | Chậm khi dữ liệu lớn | `NOT EXISTS` theo `employee_id` dùng index (`employee_id`,`function_id`); giới hạn 30 trường; đo ở DT-B02/B07; chỉ thêm index biểu thức JSON nếu vượt ngưỡng. |
| Làm DT-F trước DM-F | Sửa 2 lần cùng tệp, lỗi giao diện ô danh mục | Thứ tự G1; DT-F02/F04/F06 phụ thuộc DM-F01/F03/F06. |
| Bản giai đoạn B cài lên máy thật | Không thêm được văn bằng (3 tab bị chặn, chưa có form đào tạo) | Không cài thật trước giai đoạn D (7.5); Điều phối viên nhắc khi đóng gói. |
| Đổi nguồn tiêu chí PRO/POLITICAL bị chặn khi có liên kết | ADMIN không đổi được nguồn | Thông báo rõ số bản ghi; ghi ngoài phạm vi; nếu cần sẽ lập kế hoạch "chuyển liên kết" riêng. |
