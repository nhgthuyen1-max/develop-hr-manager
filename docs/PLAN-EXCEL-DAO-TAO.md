# Kế hoạch — Đưa chức năng tệp Excel "Thống kê đào tạo 2026" vào phân hệ "Đào tạo, bồi dưỡng"

> Phiên bản 1.0 — 2026-12-18 — Người lập: planner. Trạng thái: **chờ Thuyen quyết mục 0 và duyệt kế hoạch**.
> Đầu vào: `docs/PHAN-TICH-EXCEL-DAO-TAO-2026.md` (gọi tắt **PT**), `docs/PLAN-DAO-TAO.md` (gọi tắt **PDT**, đã làm xong), mã nguồn tại 2026-12-18.
> Bổ sung cho PLAN.md / PDT, **không thay thế**. Quy ước chung giữ nguyên: Mã CBVC là định danh, 2 vai trò ADMIN/USER, SQLite, nhập `.xlsx` có sao lưu trước + hoàn tác, xóa 2 bước, cổng ghi, CSRF, audit. Task đánh số `EX-B..` (backend), `EX-U..` (thiết kế), `EX-F..` (frontend), `EX-T..` (kiểm thử).
> Không đóng gói zip Windows (CLAUDE.md 2026-12-09): người dùng cập nhật bằng `git pull` + cài gói + build.

---

## 0. Điểm cần Thuyen quyết (★ = khuyến nghị; kế hoạch viết theo ★)

| # | Câu hỏi | Phương án | ★ Khuyến nghị và hệ quả |
|---|---|---|---|
| **Q1** | Thông tin của người (chức vụ, hạng CDNN, loại nhân viên, quy hoạch, tuổi…) lấy **tại thời điểm học** hay **hiện tại**? | P1 — Kết hợp (xem ★). P2 — Tất cả lấy theo hồ sơ hiện tại (như Excel). | **P1.** Tuổi tính tại **ngày bắt đầu** lớp (ngày sinh không đổi nên chính xác). "Thuộc quy hoạch" = có quy hoạch còn hiệu lực trong **năm bắt đầu** (bảng quy hoạch đã lưu nhiệm kỳ). **Chức vụ, Chức danh nghề nghiệp (CDNN), Loại nhân viên** được **chụp lại** vào lớp khi tạo lớp (sửa được trong form, có nút "Cập nhật theo hồ sơ hiện tại" cho cả năm). Giới tính, dân tộc lấy hiện tại (hầu như không đổi). Hệ quả: biểu năm cũ không bị đổi số khi người được bổ nhiệm/thăng hạng sau đó. P2 bớt ~2 task nhưng số liệu năm cũ thay đổi theo hồ sơ. |
| **Q2** | Biểu BNV khi còn lượt **thiếu dữ liệu**? | B1 — Chặn hẳn như Excel (để trống). B2 — Xem trước luôn có số + danh sách thiếu; **xuất chính thức bị chặn**, được xuất **"BẢN NHÁP"**. B3 — Không chặn. | **B2.** Giữ ý đồ của Excel (buộc sửa dữ liệu trước khi gửi Sở) nhưng vẫn xem được số tạm. Tệp nháp có dòng đỏ "BẢN NHÁP — còn N lượt thiếu thông tin" ở đầu biểu và tên tệp có `-NHAP`. Kinh phí trống chỉ **cảnh báo** (tính 0), không chặn. |
| **Q3** | Xếp **loại hình** vào dòng của biểu BNV thế nào? (phần mềm có 4 loại: Đào tạo chuyên môn, LLCT, Chứng chỉ quản lý, Chứng chỉ khác; Excel có 7) | — | **★ Thêm 4 loại hình** như Excel: "Bồi dưỡng", "ANQP đối tượng 3", "ANQP đối tượng 4", "Bồi dưỡng theo tiêu chuẩn CDNN". Bảng xếp mặc định (ADMIN đổi được ở trang Cấu hình báo cáo): Đào tạo chuyên môn → **A. Đào tạo**; LLCT → **B. LLCT** (cao/trung/sơ cấp lấy từ trình độ LLCT của lớp); ANQP 3/4 → **B. ANQP đối tượng 3/4**; Bồi dưỡng theo tiêu chuẩn CDNN → **B. Theo tiêu chuẩn CDNN**; **Bồi dưỡng, Chứng chỉ quản lý, Chứng chỉ khác → B. Theo vị trí việc làm** (chia chuyên ngành / dùng chung / hỗ trợ phục vụ theo CDNN của người). **Cần Thuyen xác nhận riêng "Chứng chỉ quản lý" thuộc dòng nào** (Excel chỉ ghi nó là "Bồi dưỡng"). |
| **Q4** | Nhập tệp **NHAP TT** (không có cột Mã CBVC) khớp người thế nào? | N1 — Theo họ tên (xem ★). N2 — Bắt buộc thêm cột Mã CBVC vào tệp trước khi nhập. | **N1.** Nếu tệp có cột "Mã CBVC" thì dùng cột đó (ưu tiên). Không có thì khớp **họ tên** (giữ dấu, bỏ phân biệt hoa/thường và khoảng trắng thừa); hậu tố "-1980" hiểu là **năm sinh** để phân biệt người trùng tên. Trùng tên mà không phân biệt được → **dòng lỗi** liệt kê các Mã CBVC trùng, không tự đoán. Lớp thuộc 3 loại có liên kết hồ sơ (Chuyên môn, LLCT, Chứng chỉ QL) nhập với "Đã hoàn thành = Không" vì NHAP TT thiếu Chuyên ngành/Loại bằng bắt buộc — người dùng xác nhận hoàn thành sau ở form (không tạo văn bằng thiếu thông tin vào hồ sơ). |
| **Q5** | "Nhóm thời gian" BD ở nước ngoài (> 1 năm / 1–12 tháng / < 1 tháng) nhập tay hay tự tính? | T1 — Tự tính từ ngày bắt đầu/kết thúc. T2 — Nhập tay như Excel. | **T1.** Không nhập trùng; thiếu ngày kết thúc → báo thiếu. Quy tắc: kết thúc < bắt đầu + 1 tháng → "< 1 tháng"; kết thúc > bắt đầu + 12 tháng → "> 1 năm"; còn lại "1–12 tháng". Cột nhóm thời gian trong tệp NHAP TT bị bỏ qua (chỉ cảnh báo nếu lệch với ngày). |
| **Q6** | Thêm **một lớp cho nhiều người** một lần (Excel phải gõ lại từng dòng)? | M1 — Có: form chọn nhiều nhân sự (≤ 200). M2 — Không, giữ 1 người/lần. | **M1.** 390 dòng bồi dưỡng của Excel phần lớn là nhiều người cùng lớp. Tạo N lớp trong 1 giao dịch (lỗi 1 người → không tạo ai). Thêm 1 task backend + 1 task frontend. |
| **Q7** | Định nghĩa nhóm người trong biểu? | — | **★ Cấu hình được, mặc định:** "Viên chức" = Loại nhân viên **"Viên chức"** (các loại khác = NLĐ, không vào biểu BNV); "Lãnh đạo, quản lý" = chức vụ **có cấp bậc** trong Quy hoạch (Giám đốc … Kỹ thuật viên trưởng; "Nhân viên", "Không" không có cấp); **Dân tộc thiểu số = khác "Kinh"** (sửa lỗi Excel chỉ nhận Hoa, Nùng); "Bác sĩ"/"Điều dưỡng" đã cử = CDNN được đánh dấu trong cấu hình (mặc định theo tên bắt đầu "Bác sĩ"/"Điều dưỡng"). |

**Giả định (không chặn, Thuyen sửa nếu khác):**
- **GA1** Năm báo cáo = năm của **ngày bắt đầu** (PT 2.1); mặc định năm hiện tại (giờ VN); chọn được 2000–2100. Lớp **chưa có ngày bắt đầu** không thuộc năm nào: chỉ hiện **cảnh báo** "N lớp tạo trong năm chưa có ngày bắt đầu" (không chặn — vì các lớp chuyển đổi từ hồ sơ cũ không có ngày bắt đầu).
- **GA2** Đếm theo **lượt**; số bác sĩ/điều dưỡng đã cử đếm **người duy nhất** (PT 2.2). Gồm cả nhân sự đã nghỉ việc (số liệu lịch sử); bỏ lớp/nhân sự đã xóa mềm.
- **GA3** Kinh phí nhập VND (cột "Kinh phí" hiện có = **NSNN**; thêm "Kinh phí nguồn khác"). Biểu BNV ra **triệu đồng**, làm tròn 3 chữ số thập phân, ô là số.
- **GA4** Trình độ đào tạo (A. Đào tạo, BC CM) lấy từ **Loại bằng** của lớp chuyên môn (đã có trong phần văn bằng) theo **bậc** đã cấu hình ở Nguồn tiêu chí PRO: bậc 5 = "TS, CKII", bậc 4 = "ThS, CKI", bậc 3 = "Đại học", thấp hơn = "Khác". Không suy từ tên lớp nữa (chỉ dùng để **gợi ý** khi nhập NHAP TT). Cấp LLCT tương tự theo bậc POLITICAL: 3 = cao cấp, 2 = trung cấp, 1 = sơ cấp.
- **GA5** Phạm vi học: lớp mới mặc định "Trong nước" trong form; lớp cũ để trống (không bịa dữ liệu) → chỉ bị báo thiếu nếu thuộc năm báo cáo.
- **GA6** Hạng CDNN, nhóm vị trí việc làm điền sẵn theo tên CDNN khi nâng cấp (vd "…cao cấp" → I, "…chính" → II, "…hạng III" → III, "Bác sĩ"/"Dược sĩ" → III); CDNN không suy ra được để trống, ADMIN bổ sung ở trang cấu hình.
- **GA7** Bố cục chính xác (mã dòng, nhãn, thứ tự cột) của biểu BNV, BC BD, BC CM, THONG KE lấy **nguyên văn từ tệp gốc** ở task EX-B00 — planner không chạy được openpyxl trong phiên này nên chưa tự kiểm chứng từng ô (dựa vào PT).

### Câu hỏi mở
Không còn câu hỏi chặn việc lập task (mọi điểm có ★). Riêng Q3 "Chứng chỉ quản lý" và GA7 cần xác nhận khi Thuyen duyệt.

---

## 1. Bảng đối chiếu Excel → phần mềm (kiểm chứng trong mã ngày 2026-12-18)

Ký hiệu: **CÓ** = đã có; **1P** = có một phần; **CHƯA** = chưa có.

| # | Chức năng / cột / quy tắc Excel | Trạng thái | Bằng chứng trong mã / còn thiếu gì | Task |
|---|---|---|---|---|
| 1 | NHAP TT: 1 dòng = 1 người × 1 lớp; Tên lớp, Ngày BĐ/KT, Tên trường, Kinh phí, Ngày làm HS cử đi | **CÓ** | `POST/PATCH /api/training-courses` (`training/routes.ts`, `validation.ts`: `className, startDate, endDate, schoolName, cost, dossierDate`); form `frontend/src/pages/training/TrainingFormDrawer.tsx` | — |
| 2 | Chọn người | **CÓ** (tốt hơn) | Theo Mã CBVC (`employeeId`, `EmployeePicker.tsx`), không theo họ tên | — |
| 3 | Danh mục Loại hình (7 giá trị) | **1P** | Danh mục `LOAI_HINH_DAO_TAO` có 4 mục (`migrations/010_training.ts`); thiếu Bồi dưỡng, ANQP ĐT 3, ANQP ĐT 4, CDNN; chưa có "xếp vào dòng biểu" | EX-B01, EX-B03 |
| 4 | Ghi chú | **CHƯA** | `training_courses` không có cột ghi chú | EX-B01, EX-B02 |
| 5 | Phạm vi học (AO: Trong nước/Nước ngoài) | **CHƯA** | Không có cột | EX-B01, EX-B02 |
| 6 | Trình độ đào tạo (AP) | **1P** | Có `linkData.loai_bang` của lớp Chuyên môn (bắt buộc khi đã hoàn thành — PDT G4); chưa quy về nhóm TS+CKII / ThS+CKI / ĐH / Khác | EX-B04 |
| 7 | Nội dung BD nước ngoài (AQ, 8 mục) | **CHƯA** | — | EX-B01, EX-B02 |
| 8 | Nhóm thời gian BD nước ngoài (AR) | **CHƯA** | Tự tính (Q5) | EX-B04 |
| 9 | Kinh phí NSNN | **CÓ** | `cost` (VND); tổng kinh phí theo bộ lọc `sumCourseCost` (`list-query.ts`) | — |
| 10 | Kinh phí nguồn khác (AT) | **CHƯA** | — | EX-B01, EX-B02 |
| 11 | Tra từ "FILE TONG CONG": khoa phòng, giới tính, dân tộc, tuổi, loại NV, CDNN, chức vụ | **1P** | Có trong hồ sơ `employees` (`gender`, `date_of_birth` bắt buộc; `ethnicity_id`, `professional_title_id`, `position_id`, `employee_type_id`, `department_id` — `migrations/001_core.ts`), nhưng là **giá trị hiện tại**, chưa gắn vào lớp | EX-B01 (chụp), EX-B04 |
| 12 | Chức vụ quy hoạch (VCQH) | **1P** | Bảng `planning_entries` có `term_start_year/term_end_year` (`migrations/005_planning.ts`); phân hệ đào tạo chưa dùng | EX-B04, EX-B09 |
| 13 | CSDL CDNN: mã số → hạng (1–5), nhóm CM/HC/HTPV | **1P** | Danh mục `PROFESSIONAL_TITLE` chỉ có tên (`seed/lookups-data.ts`), không có hạng/nhóm | EX-B01, EX-B03 |
| 14 | TRA CỨU: họ tên, khoa phòng, tên lớp, khoảng ngày, loại hình, "Tổng số" | **CÓ** | `GET /api/training-courses?q=&departmentId=&typeItemId=&startFrom=&startTo=` → `total`, `totalCost` (`list-query.ts`); bộ lọc `TrainingFilters.tsx` | — |
| 15 | TRA CỨU: chức danh, kinh phí tối thiểu, VCQH, loại nhân viên, trường (riêng) | **CHƯA** | Không có tham số tương ứng trong `courseListQuerySchema` (trường chỉ tìm qua `q`) | EX-B09, EX-F04 |
| 16 | THONG KE theo lớp (Tên lớp + Ngày BĐ; VCQL/VCQH/VC/NLĐ; tổng KP viên chức) | **CHƯA** | Module `stats` không có gì về đào tạo (grep `training` = 0) | EX-B07, EX-F05 |
| 17 | Năm báo cáo theo ngày bắt đầu | **1P** | Lọc được bằng `startFrom/startTo`; chưa có khái niệm "năm báo cáo" | EX-B04 |
| 18 | BC BD — danh sách cử đi bồi dưỡng (loại ≠ Đào tạo CM), STT | **1P** | Xuất chung `GET /api/training-courses/export` (`training/export.ts`, cột cố định), không đúng mẫu, không lọc "mọi loại trừ chuyên môn" | EX-B08 |
| 19 | Số bác sĩ / điều dưỡng đã cử (người duy nhất) | **CHƯA** | — | EX-B08 |
| 20 | BC CM — danh sách đào tạo chuyên môn (ĐH/SĐH/Khác × trong/ngoài nước) | **CHƯA** | — | EX-B08 |
| 21 | Biểu BNV 0208b.N.CBCCVC (TT 18/2025): cột Tổng/QL/Hạng I–V/5 nhóm tuổi; dòng A (Đào tạo) và B (Bồi dưỡng) đủ ý | **CHƯA** | — | EX-B00, EX-B06 |
| 22 | Khối kiểm tra P18–S63: đếm lượt "chưa xác định", đối chiếu chênh lệch | **CHƯA** | — (phần mềm tính từ cùng 1 tập lượt nên cân đối theo cấu trúc; vẫn hiện kết quả đối chiếu) | EX-B05, EX-B06 |
| 23 | "Thông tin cần bổ sung" theo từng lượt | **1P** | Có rà soát thiếu **theo nhân sự** (`GET /api/missing-info`, `missing-info/fields.ts`: `emp.*`, `tr.<loại hình>`); chưa có kiểm tra **theo lớp/năm** (phạm vi, hạng, trình độ, nội dung BD nước ngoài…) | EX-B05 |
| 24 | Biểu không ra số khi thiếu dữ liệu | **CHƯA** | Theo Q2 | EX-B06 |
| 25 | Nhập Excel | **1P** | Có nhập theo **biểu mẫu riêng** từng loại hình, khớp Mã CBVC (`GET /api/imports/templates/training/:typeCode`, `import/training-importer.ts`, `columns-training.ts`, kiểm `_meta`); **không** đọc được tệp NHAP TT | EX-B10, EX-F08 |
| 26 | Gom trùng Tên lớp + Ngày BĐ | **CÓ** (khi nhập) | Trùng = cùng người + Tên lớp (chuẩn hóa) + Ngày BĐ (`training-importer.ts` dòng 51) | EX-B07 (gom lớp để thống kê) |
| 27 | Xuất danh sách ra Excel | **CÓ** | `/training-courses/export` (≤ 20.000 dòng, dòng tổng kinh phí) | EX-B09 thêm cột |

**Tổng hợp:** 27 mục — **CÓ 6** (#1, 2, 9, 14, 26, 27), **CÓ MỘT PHẦN 9** (#3, 6, 11, 12, 13, 17, 18, 23, 25), **CHƯA CÓ 12** (#4, 5, 7, 8, 10, 15, 16, 19, 20, 21, 22, 24). Xét theo sheet: CSDL, NHAP TT, TRA CỨU, Nhập Excel = một phần; THONG KE, BC CM, MAU BC BNV, khối kiểm tra = chưa có; BC BD = một phần.

---

## 2. Yêu cầu

### 2.1 Mục tiêu
Cán bộ Phòng TCCB (USER/ADMIN) nhập lớp đào tạo, bồi dưỡng một lần trong phần mềm (hoặc nhập lại tệp NHAP TT cũ) rồi **tự ra** đủ các báo cáo mà tệp Excel đang làm: tra cứu nhiều điều kiện, thống kê theo lớp, danh sách BD, danh sách đào tạo CM, biểu BNV 0208b, kèm danh sách lượt thiếu dữ liệu. Thành công khi: với cùng một bộ dữ liệu, số liệu biểu BNV của phần mềm **trùng khớp từng ô** với biểu Excel (sau khi đã sửa lỗi dân tộc ở Q7), tính trong ≤ 2 s cho 3.000 lượt/năm.

### 2.2 Trong phạm vi
1. Trường mới của lớp: Phạm vi học, Nội dung BD nước ngoài, Kinh phí nguồn khác, Ghi chú, thông tin người chụp tại lúc học (Q1).
2. 4 loại hình mới; trang ADMIN **"Cấu hình báo cáo đào tạo"**: xếp loại hình → dòng biểu; hạng + nhóm vị trí việc làm + đánh dấu bác sĩ/điều dưỡng cho từng CDNN; loại nhân viên tính là viên chức; dân tộc đa số.
3. Thêm 1 lớp cho nhiều người (Q6).
4. Bộ lọc tra cứu bổ sung (chức danh, loại NV, kinh phí tối thiểu, thuộc quy hoạch, phạm vi, năm) + cột xuất.
5. Trang **"Thống kê theo lớp"** (sheet THONG KE) + xuất Excel.
6. Trang **"Báo cáo năm"**: Biểu BNV 0208b (xem trước, xuất chính thức/nháp), Danh sách BD (+ số bác sĩ/điều dưỡng), Danh sách đào tạo CM, Kiểm tra thiếu dữ liệu (+ xuất).
7. Nhập tệp NHAP TT (đọc theo tiêu đề cột, khớp người, xem trước, sao lưu + hoàn tác như các lần nhập khác).

### 2.3 Ngoài phạm vi
- Các biểu BNV khác ngoài 0208b; gửi biểu trực tuyến cho Sở Y tế; chữ ký số.
- Kế hoạch đào tạo, phê duyệt cử đi học, cam kết/bồi hoàn kinh phí, nhắc hạn (giữ như PDT 1.3).
- Sheet nháp Sheet1/2/3; liên kết "FILE TONG CONG"; công thức Excel.
- Mã số CDNN, nhóm lương CDNN (Excel có nhưng không dùng trong báo cáo nào).
- Lưu lịch sử chức vụ/hạng của nhân sự (chỉ chụp vào lớp — Q1).
- Sửa/xóa lớp bằng nhập Excel (nhập chỉ thêm mới, như PDT).

### 2.4 User stories và tiêu chí nghiệm thu

Dữ liệu mẫu chung: năm 2026; NV001 nữ, dân tộc Tày, sinh 1990, Viên chức, Trưởng khoa (có cấp bậc), CDNN "Bác sĩ chính" (hạng II, chuyên ngành); NV002 nam, Kinh, sinh 1960, Viên chức, Nhân viên, "Điều dưỡng hạng IV" (hạng IV, chuyên ngành); NV003 Hợp đồng lao động (NLĐ); NV004 Viên chức, CDNN chưa có hạng.

**EX-US1 Trường mới của lớp.** Là USER, tôi muốn ghi phạm vi, nội dung BD nước ngoài, kinh phí nguồn khác, ghi chú.
- `POST /api/training-courses {…, scope:"FOREIGN", foreignContent:"PHUONG_PHAP_GIANG_DAY", costOther:12000000, note:"…"}` → 201, các khóa trả lại đúng.
- 400 theo khóa: `scope` ngoài {`DOMESTIC`,`FOREIGN`}; `foreignContent` ngoài 8 mã; `foreignContent` gửi khi `scope ≠ FOREIGN` → "Chỉ nhập khi học ở nước ngoài"; `costOther` âm/không nguyên/> 10^12; `note` > 1.000 ký tự.
- Tạo lớp → `snapPositionId/snapTitleId/snapEmployeeTypeId` = giá trị hồ sơ lúc đó; đổi `employeeId` khi sửa → chụp lại theo người mới; gửi `snap…Id` không thuộc đúng danh mục → 400. Sửa hồ sơ nhân sự sau đó **không** đổi lớp.
- Không đổi gì → 200 không tăng `version` (như PDT).

**EX-US2 Cấu hình báo cáo (ADMIN).** Là ADMIN, tôi muốn khai báo cách xếp dữ liệu vào biểu.
- `GET /api/training-reports/config` (mọi vai trò) → `{typeGroups[], titles[], civilServantTypeIds[], majorityEthnicityIds[], version}` kèm danh sách mục **chưa cấu hình**.
- `PUT …/config {…, version}` ADMIN → 200; id không thuộc đúng danh mục / nhóm ngoài danh sách cố định / hạng ngoài 1–5 → 400 theo khóa; `version` cũ → 409; USER → 403; cổng ghi đóng → 503. Audit `UPDATE` entity `trainingReportConfig`.
- Sau nâng cấp: có 4 loại hình mới và cấu hình mặc định theo Q3, Q7, GA6; chạy migrate lần 2 không thêm trùng; DB đã có mục cùng tên → dùng mục đó, không tạo thêm.

**EX-US3 Thêm lớp cho nhiều người (Q6).** Là USER, tôi muốn ghi 1 lớp cho cả nhóm người được cử.
- `POST /api/training-courses/bulk {employeeIds:[1,2,3], typeItemId, className, …}` → 201 `{created:[id…]}`; mỗi lớp audit riêng; liên kết hồ sơ như tạo từng lớp.
- 0 người hoặc > 200 → 400; trùng id → 400; 1 người lỗi (không tồn tại, văn bằng sai) → 400 `employeeIds.<i>` / `linkData.<key>`, **không tạo lớp nào**.

**EX-US4 Tra cứu nhiều điều kiện.** Là USER, tôi muốn lọc như sheet TRA CỨU.
- `GET /api/training-courses` thêm `professionalTitleId, employeeTypeId, costMin, planned=1|0, scope, year`; kết hợp với lọc cũ bằng AND; `total`, `totalCost` đúng theo bộ lọc. `year` = năm ngày bắt đầu; `costMin` so với `cost + costOther`; chức danh/loại NV so với **giá trị chụp** của lớp; `planned=1` = có quy hoạch chưa xóa có nhiệm kỳ phủ năm bắt đầu. Tham số sai → 400.
- Xuất thêm cột: Phạm vi, Kinh phí nguồn khác, Ghi chú, Chức vụ/CDNN/Loại NV (lúc học).

**EX-US5 Thống kê theo lớp (THONG KE).**
- `GET /api/training-reports/classes?year=2026&typeItemId=&q=` → mỗi dòng = 1 lớp (khóa: Tên lớp chuẩn hóa + Ngày BĐ + loại hình): tên lớp, loại hình, ngày BĐ/KT, trường, `vcql`, `vcqh`, `vc`, `nld`, `total`, `costVc` (tổng NSNN + nguồn khác của lượt viên chức); dòng tổng cộng. Cùng tên lớp khác ngày BĐ → 2 dòng.
- Dữ liệu mẫu: NV001 + NV002 + NV003 cùng lớp → `vcql=1, vc=2, nld=1, total=3`. Một người vừa QL vừa QH được đếm ở cả 2 cột (như Excel; ghi chú dưới bảng).
- `…/classes/export` → `thong-ke-theo-lop-2026.xlsx`. Năm không có lớp → 200 danh sách rỗng.

**EX-US6 Danh sách BD và đào tạo CM.**
- `GET /api/training-reports/lists/boi-duong?year=2026` → lượt có nhóm báo cáo thuộc phần B (mọi loại hình trừ "A. Đào tạo"), STT liên tục, đúng thứ tự cột của mẫu BC BD (EX-B00) + `doctorCount`, `nurseCount` = số **người khác nhau** có CDNN (lúc học) được đánh dấu. 1 bác sĩ học 3 lớp → `doctorCount` tăng 1.
- `…/lists/chuyen-mon?year=2026` → lượt nhóm "A. Đào tạo", cột trình độ ĐH / SĐH / Khác và Trong nước / Ngoài nước đánh dấu theo GA4 + `scope`.
- `…/export` của mỗi danh sách → tệp đúng tiêu đề mẫu ("…năm 2026", năm theo tham số).

**EX-US7 Kiểm tra thiếu dữ liệu.**
- `GET /api/training-reports/check?year=2026` → `{blocking:[{courseId, staffCode, fullName, className, startDate, reasons[]}], warnings:[…], byReason:{reason:count}}`. Lý do **chặn**: thiếu phạm vi; loại hình chưa xếp nhóm; (viên chức) không QL mà CDNN chưa có hạng; thiếu dân tộc; (Đào tạo) thiếu loại bằng hoặc loại bằng chưa có bậc; (LLCT) thiếu trình độ/bậc; (BD theo VTVL) CDNN chưa có nhóm vị trí; (nước ngoài, bồi dưỡng) thiếu nội dung hoặc thiếu ngày kết thúc. **Cảnh báo**: kinh phí NSNN và nguồn khác đều trống; lớp tạo trong năm chưa có ngày bắt đầu (GA1).
- Lượt của NLĐ chỉ kiểm phạm vi + nhóm loại hình (không vào biểu BNV).
- `…/check/export` → `kiem-tra-du-lieu-dao-tao-2026.xlsx`; mỗi dòng có Mã CBVC để mở hồ sơ/lớp sửa.
- Đủ dữ liệu → `blocking = []`.

**EX-US8 Biểu BNV 0208b.**
- `GET /api/training-reports/bnv?year=2026` → `{status:"OK"|"INCOMPLETE", blockingCount, rows:[{code,label,cells[12]}], balance:[…]}`; 12 cột = Tổng; VC lãnh đạo QL; Hạng I–V; tuổi ≤30, 31–40, 41–50, 51–60, >60. Chỉ lượt viên chức. Mỗi dòng đếm lượt (dòng kinh phí: tổng triệu đồng). `balance` = các phép đối chiếu (Tổng = QL + Σ hạng = Σ nhóm tuổi; dòng tổng = Σ dòng con) — phải luôn "khớp".
- Dữ liệu mẫu: NV001 học 1 lớp chuyên môn ThS trong nước 2026 (NSNN 45 tr) → dòng "A. Đào tạo trong nước — tổng" +1 ở cột Tổng, QL, tuổi 31–40 (tuổi tại ngày BĐ); "dân tộc thiểu số" +1; "nữ" +1; "ThS, CKI" +1; kinh phí NSNN 45,000. NV003 (NLĐ) học cùng lớp → không đổi biểu.
- Ranh giới tuổi: sinh 1996-03-01, lớp bắt đầu 2026-02-28 → 29 tuổi (≤ 30); bắt đầu 2026-03-01 → 30 (≤ 30); 2027-03-01 → 31 (31–40).
- `GET …/bnv/export?year=2026` → `bieu-0208b-dao-tao-boi-duong-2026.xlsx` đúng bố cục mẫu (tiêu đề, mã biểu, năm, đơn vị báo cáo/nhận, ô số), khi `status=OK`; khi `INCOMPLETE` → 409 `TRAINING_REPORT_INCOMPLETE` "Còn N lượt thiếu thông tin — xem Kiểm tra dữ liệu". `&draft=1` → luôn xuất, tên `…-2026-NHAP.xlsx`, dòng đỏ "BẢN NHÁP — còn N lượt thiếu thông tin" (Q2).
- Năm không có dữ liệu → biểu toàn 0, `status=OK`. `year` ngoài 2000–2100 → 400.
- Hiệu năng: 3.000 lượt/năm, 30.000 lớp tổng → API ≤ 2 s, xuất ≤ 3 s.

**EX-US9 Nhập tệp NHAP TT.**
- Trang `/import`, đối tượng mới "Đào tạo — tệp NHAP TT (Excel thống kê cũ)". `POST /api/imports/validate {target:"training", trainingType:"NHAP_TT"}` + tệp → đọc sheet tên "NHAP TT" (không có → sheet đầu); tìm dòng tiêu đề trong 10 dòng đầu; nhận cột **theo tiêu đề** (bảng ánh xạ + tên đồng nghĩa, không theo vị trí); bỏ qua cột công thức (khoa phòng, tuổi…) — lấy từ hồ sơ.
- Khớp người theo Q4. Dòng lỗi có nội dung cụ thể: "Không tìm thấy 'Nguyễn Văn A'", "Trùng tên: 2 người (NV010, NV045) — thêm cột Mã CBVC hoặc hậu tố -năm sinh", "Loại hình 'XYZ' không có trong danh mục", ngày sai, kinh phí sai, phạm vi khác Trong nước/Nước ngoài, nội dung BD nước ngoài không khớp 8 mục.
- Loại hình khớp theo tên (chuẩn hóa) với danh mục, gồm 4 loại mới. Trình độ (AP) khớp tên mục Loại bằng; trống mà loại là Chuyên môn → **gợi ý** từ tên lớp (PT 2.4), hiện ở xem trước với nhãn "suy từ tên lớp".
- Trùng (như PDT DT-US7) → mặc định bỏ qua. Dòng trống hoàn toàn bị bỏ qua (tệp Excel có ~2.000 dòng công thức rỗng). > 10.000 dòng dữ liệu → 400; không phải `.xlsx` → 415; không tìm thấy cột "Họ tên" hoặc "Tên lớp" → 400 `TEMPLATE_MISMATCH` nêu cột thiếu.
- Commit: sao lưu trước, khóa ghi, ghi theo lô, lỗi giữa chừng → hoàn tác y nguyên (khung có sẵn); lịch sử nhập hiện "NHAP TT". Lớp loại liên kết ghi `completed=false` (Q4); kết quả nêu "N lớp cần xác nhận hoàn thành".
- Hiệu năng: 2.000 dòng kiểm tra ≤ 5 s.

**EX-US10 Quyền.** USER và ADMIN: xem/xuất mọi báo cáo, kiểm tra dữ liệu, nhập NHAP TT, thêm nhiều người. Chỉ ADMIN: sửa cấu hình báo cáo, "Cập nhật thông tin lúc học theo hồ sơ hiện tại" hàng loạt. Chưa đăng nhập → 401.

### 2.5 Ràng buộc
- Giữ công nghệ: Node 22, Express, Kysely + SQLite, zod, `exceljs`; React + TanStack Query + Tailwind. **Không thêm thư viện.**
- Không đổi hành vi liên kết hồ sơ, rà soát tiêu chuẩn Quy hoạch (`appointment/*`, `position-standards/*`), rà soát thông tin thiếu hiện có.
- Định nghĩa biểu BNV khai báo **dạng dữ liệu** (mảng dòng/cột có điều kiện) trong 1 tệp để sửa khi Bộ đổi mẫu; năm không gắn cứng.

---

## 3. Kiến trúc

### 3.1 Dữ liệu — migration `011_training_reports`
| Bảng/cột | Nội dung |
|---|---|
| `training_courses` thêm cột | `scope` TEXT NULL CHECK IN ('DOMESTIC','FOREIGN'); `foreign_content` TEXT NULL CHECK IN 8 mã (§3.3); `cost_other` INTEGER NULL CHECK ≥ 0; `note` TEXT NULL; `snap_position_id`, `snap_title_id`, `snap_employee_type_id` INTEGER NULL → `lookup_items(id)`. `ALTER TABLE ADD COLUMN` — không dựng lại bảng. |
| Dữ liệu cũ | `snap_*` = giá trị hồ sơ hiện tại; `scope`, `foreign_content`, `cost_other`, `note` để trống. |
| `training_report_config` (mới, 1 dòng `id=1`) | `data` JSON `{typeGroups:{<itemId>: GROUP}, titles:{<itemId>:{rank?:1–5, jobGroup?:'CM'|'DC'|'HTPV', marker?:'DOCTOR'|'NURSE'}}, civilServantTypeIds:[…], majorityEthnicityIds:[…]}`, `version`, `updated_by`, `updated_at`. Đọc: bỏ qua id đã xóa. |
| `lookup_items` | 4 loại hình mới (mã `BOI_DUONG`, `ANQP_DT3`, `ANQP_DT4`, `BD_CDNN`; **không** phải mục hệ thống, không liên kết hồ sơ); idempotent theo mã, trùng tên thì dùng mục có sẵn. |
| `import_jobs` | **Không dựng lại**: dùng `target='TRAINING'` + `training_type='NHAP_TT'` (EX-B10 xác nhận hiển thị lịch sử). |

`GROUP` cố định: `DT` (A. Đào tạo), `LLCT`, `ANQP_1..ANQP_4`, `CDNN`, `VTVL`, `NONE` (chưa xếp → báo thiếu).

### 3.2 Bộ tính "lượt" (`backend/src/modules/training-reports/facts.ts`)
Một truy vấn lấy mọi lớp có `start_date` thuộc năm Y (lớp, nhân sự chưa xóa; gồm người đã nghỉ) + JOIN hồ sơ, mục danh mục, quy hoạch; sinh mỗi lượt các thuộc tính: `isCivilServant`, `isManager` (chức vụ chụp có `rank_level`), `rank` (hạng CDNN chụp), `ageGroup` (tuổi tại `start_date`), `female`, `minority`, `scope`, `group`, `level` (GA4 qua `criteria_item_ranks`), `llctLevel`, `jobGroup`, `foreignContent`, `foreignDuration` (Q5), `costNsnn`, `costOther`, `planned`, `marker`, `reasons[]` (thiếu, chặn), `warnings[]`. Mọi báo cáo (kiểm tra, BNV, BC BD, BC CM, thống kê lớp) dùng chung tập này → các số luôn cân đối với nhau.

### 3.3 Biểu BNV khai báo (`training-reports/bnv-0208b.ts`)
`COLUMNS[12]` và `ROWS[]`: mỗi dòng `{code, label, indent, measure:'count'|'costNsnn'|'costOther', where:(fact)=>boolean}` — chép đúng nhãn/thứ tự từ `docs/MAU-BNV-0208b.md` (EX-B00). Bộ xuất ghi vào bố cục mẫu (tiêu đề, cột STT–tên dòng, 12 cột số). 8 mã nội dung BD nước ngoài: `QL_KTXH`, `QL_HCC`, `QLNN_CHUYEN_NGANH`, `PT_NGUON_NHAN_LUC`, `QL_NSNN`, `PHUONG_PHAP_GIANG_DAY`, `NGOAI_NGU`, `KHAC` (nhãn theo PT 2.10).

### 3.4 API mới (tiền tố `/api`)
| Method | Đường dẫn | Quyền |
|---|---|---|
| POST | `/training-courses/bulk` | mọi |
| GET · PUT | `/training-reports/config` | đọc mọi · ghi ADMIN |
| POST | `/training-reports/resnap?year=` (cập nhật thông tin lúc học theo hồ sơ hiện tại, có xem trước `dryRun=1`) | ADMIN |
| GET | `/training-reports/check` · `/check/export` | mọi |
| GET | `/training-reports/bnv` · `/bnv/export[?draft=1]` | mọi |
| GET | `/training-reports/classes` · `/classes/export` | mọi |
| GET | `/training-reports/lists/boi-duong` · `/lists/chuyen-mon` · `…/export` | mọi |
| (mở rộng) | `/training-courses` + `/export`: tham số mới EX-US4 | mọi |
| (mở rộng) | `/imports/validate`, `/imports/:id/commit` với `trainingType=NHAP_TT` | mọi |

### 3.5 Frontend
- Menu "ĐÀO TẠO, BỒI DƯỠNG" (`components/layout/navConfig.ts` `TRAINING_ITEMS`): thêm "Thống kê theo lớp" (`/training/classes`), "Báo cáo năm" (`/training/reports`); QUẢN TRỊ: "Cấu hình báo cáo đào tạo" (`/admin/training-report-config`).
- Thư mục mới `frontend/src/pages/training-reports/*`, `frontend/src/api/trainingReports.ts`; sửa `TrainingFormDrawer.tsx`, `TrainingFilters.tsx`, `trainingParams.ts`, `pages/import/ImportPage.tsx`.

---

## 4. Danh sách task

### 4.1 Giai đoạn 1 — [BACKEND] (1 PR)

- [ ] **EX-B00 — Đặc tả mẫu từ tệp gốc**
  Phụ thuộc: — | Agent: coder | Đầu vào: tệp gốc `/mnt/user-data/uploads/3961c1fb-DE_AN_CTCL_-_THONG_KE_DAO_TAO_2026.xlsx` (chỉ đọc, `python3 -I` + openpyxl, đọc từng vùng, không in cả sheet), PT | Đầu ra: `docs/MAU-BNV-0208b.md`; `backend/tests/fixtures/nhap-tt-mau.xlsx` (≤ 30 dòng, **tên giả**, giữ đúng tiêu đề/cột của NHAP TT)
  Xong khi: tài liệu có (1) mọi dòng biểu BNV: số thứ tự, nhãn nguyên văn, điều kiện tính tương ứng công thức Excel (ghi ô nguồn), (2) 12 cột và tiêu đề/mã biểu/đơn vị, (3) tiêu đề cột của NHAP TT (cột + nhãn + nhập tay/công thức), (4) cột của BC BD, BC CM, THONG KE, (5) công thức đếm bác sĩ/điều dưỡng (BE/BF), (6) loại hình "Chứng chỉ quản lý" và "Bồi dưỡng" đang rơi vào dòng nào của biểu. Fixture không chứa tên người thật. Chỗ lệch với §3 ghi rõ để planner cập nhật.

- [ ] **EX-B01 — Migration `011_training_reports`**
  Phụ thuộc: — | Agent: coder | File: `backend/src/db/migrations/011_training_reports.ts`, `migrations/index.ts`, `db/schema.ts`, `db/seed/*` (cài mới)
  Xong khi: test — DB cũ (`seed:demo` + lớp đào tạo) nâng cấp: cột mới có, `snap_*` = hồ sơ hiện tại, 4 loại hình mới, cấu hình mặc định (Q3, Q7, GA6) đúng; chạy lần 2 không đổi; cài mới cũng có; dữ liệu cũ không đổi giá trị khác; CHECK từ chối `scope='X'`, `cost_other=-1`.

- [ ] **EX-B02 — Trường mới + chụp thông tin + thêm nhiều người**
  Phụ thuộc: EX-B01 | Agent: coder | File: `training/validation.ts`, `training/service.ts`, `training/routes.ts`, `training/entity.ts` (auditView), test `backend/tests/training*.test.ts`
  Xong khi: đủ tiêu chí EX-US1, EX-US3; liên kết hồ sơ (PDT DT-US4) không đổi (test cũ vẫn xanh); `search_text` có ghi chú.

- [ ] **EX-B03 — API cấu hình báo cáo + cập nhật thông tin lúc học**
  Phụ thuộc: EX-B01 | Agent: coder | File: `backend/src/modules/training-reports/config.ts`, `routes.ts`, đăng ký trong `app.ts`
  Xong khi: đủ tiêu chí EX-US2 (200/400/403/409/503, audit); `POST /resnap?dryRun=1` trả số lớp sẽ đổi, không ghi; không `dryRun` → cập nhật `snap_*` các lớp của năm, audit 1 bản tóm tắt.

- [ ] **EX-B04 — Bộ tính lượt**
  Phụ thuộc: EX-B01, EX-B03 | Agent: coder | File: `training-reports/facts.ts`, test đơn vị `backend/tests/training-reports-facts.test.ts`
  Xong khi: test từng thuộc tính §3.2 với dữ liệu mẫu §2.4, gồm ranh giới tuổi (EX-US8), nhóm thời gian nước ngoài (đúng 1 tháng, đúng 12 tháng), quy hoạch có nhiệm kỳ kết thúc năm trước (không tính), người đã nghỉ (có), lớp xóa mềm (không), loại bằng không có bậc (lý do thiếu); 3.000 lượt ≤ 1 s.

- [ ] **EX-B05 — Kiểm tra thiếu dữ liệu**
  Phụ thuộc: EX-B04 | Agent: coder | File: `training-reports/check.ts`, `check-export.ts`, `routes.ts`
  Xong khi: đủ tiêu chí EX-US7; mỗi lý do có ≥ 1 test; xuất có sheet "Điều kiện" (năm, người xuất, thời điểm); ô bắt đầu `= + - @` ghi dạng văn bản.

- [ ] **EX-B06 — Biểu BNV 0208b (xem + xuất)**
  Phụ thuộc: EX-B00, EX-B04, EX-B05 | Agent: coder | File: `training-reports/bnv-0208b.ts`, `bnv-service.ts`, `bnv-export.ts`, test `backend/tests/training-reports-bnv.test.ts`, `backend/tests/fixtures/bnv-expected.json`
  Xong khi: đủ tiêu chí EX-US8; tập dữ liệu tổng hợp ≥ 40 lượt phủ mọi dòng/cột → kết quả **bằng** `bnv-expected.json` (số kỳ vọng tính tay, ghi cách tính); `balance` khớp; 409 khi thiếu, `draft=1` có dòng đỏ; đọc lại tệp xuất bằng exceljs thấy đúng nhãn dòng theo `MAU-BNV-0208b.md`.

- [ ] **EX-B07 — Thống kê theo lớp**
  Phụ thuộc: EX-B04 | Agent: coder | File: `training-reports/classes.ts`, `routes.ts`
  Xong khi: đủ tiêu chí EX-US5; gom lớp không phân biệt hoa/thường, khoảng trắng thừa.

- [ ] **EX-B08 — Danh sách BD, đào tạo CM, số bác sĩ/điều dưỡng**
  Phụ thuộc: EX-B00, EX-B04 | Agent: coder | File: `training-reports/lists.ts`, `lists-export.ts`
  Xong khi: đủ tiêu chí EX-US6; cột/tiêu đề đúng `MAU-BNV-0208b.md` mục BC BD/BC CM; NLĐ có trong danh sách (như Excel) nhưng không vào biểu BNV.

- [ ] **EX-B09 — Mở rộng tra cứu + xuất danh sách lớp**
  Phụ thuộc: EX-B01 | Agent: coder | File: `training/list-query.ts`, `training/export.ts`, test
  Xong khi: đủ tiêu chí EX-US4; danh sách 30.000 lớp vẫn p95 ≤ 300 ms (PDT DT-US9) với bộ lọc mới.

- [ ] **EX-B10 — Nhập tệp NHAP TT**
  Phụ thuộc: EX-B00, EX-B02 | Agent: coder | File: `import/nhaptt-columns.ts` (bảng tiêu đề + đồng nghĩa), `import/nhaptt-importer.ts`, sửa `import/routes.ts`, `import/service.ts`, `import/jobs.ts`; test dùng `fixtures/nhap-tt-mau.xlsx`
  Xong khi: đủ tiêu chí EX-US9; trùng tên, hậu tố năm sinh, cột Mã CBVC ưu tiên, dòng rỗng, loại hình lạ đều có test; tiêm lỗi giữa commit → DB y nguyên; lịch sử nhập hiện "NHAP TT".

- [ ] **EX-B11 — Tài liệu quản trị**
  Phụ thuộc: EX-B02..EX-B10 | Agent: coder | File: `docs/ADMIN-GUIDE.md` (mục "Báo cáo đào tạo": cấu hình, quy tắc tính, cập nhật thông tin lúc học, nhập NHAP TT)
  Xong khi: mỗi quy tắc §3.2 và Q1–Q7 có 1 câu giải thích cho người không chuyên.

### 4.2 Giai đoạn 2 — [UI-DESIGN] (ui-ux-designer → `docs/UI-SPEC.md` mục 25–26; làm song song giai đoạn 1)

- [ ] **EX-U01 — Form lớp và tra cứu**: UI-SPEC §25 — nhóm "Phạm vi & kinh phí" (Phạm vi, Nội dung BD nước ngoài chỉ hiện khi Nước ngoài, Kinh phí NSNN/nguồn khác, Ghi chú), nhóm thu gọn "Thông tin lúc học", chế độ chọn nhiều nhân sự, bộ lọc mới + chip.
  Đầu vào: §2.4 EX-US1/3/4, UI-SPEC §22 | Xong khi: có bố cục, trạng thái lỗi/rỗng/đang tải, microcopy, ánh xạ API.
- [ ] **EX-U02 — Báo cáo, thống kê, cấu hình, nhập NHAP TT**: UI-SPEC §26 — trang "Báo cáo năm" (chọn năm; 4 tab: Biểu BNV (bảng xem trước, nhãn trạng thái, nút xuất chính thức/nháp), Danh sách BD, Danh sách đào tạo CM, Kiểm tra dữ liệu (nhóm theo lý do, mở lớp để sửa)); trang "Thống kê theo lớp"; trang ADMIN cấu hình (3 bảng: loại hình → nhóm; CDNN → hạng/nhóm/đánh dấu; loại NV/dân tộc); bước nhập NHAP TT trên `/import` (xem trước có cột "Khớp với", nhãn "suy từ tên lớp").
  Đầu vào: §2.4 EX-US2/5/6/7/8/9, UI-SPEC §23 | Xong khi: như EX-U01; bảng BNV 12 cột đọc được ở 1280 px (cuộn ngang, cột tên dòng cố định).

### 4.3 Giai đoạn 3 — [FRONTEND] (1 PR, sau EX-U01/U02 và API tương ứng)

- [ ] **EX-F01 — API client + kiểu**: `frontend/src/api/training.ts` (trường mới, bulk, tham số lọc), `frontend/src/api/trainingReports.ts`. Phụ thuộc: EX-B02, EX-B03. Xong khi: test kiểu/hook xanh.
- [ ] **EX-F02 — Form lớp: trường mới + thông tin lúc học**: `TrainingFormDrawer.tsx` (+ test). Phụ thuộc: EX-F01, EX-U01. Xong khi: Nội dung BD nước ngoài ẩn/hiện theo phạm vi; lỗi 400 hiện đúng ô; mặc định "Trong nước" khi thêm mới.
- [ ] **EX-F03 — Thêm lớp cho nhiều người**: `EmployeePicker.tsx` (chế độ nhiều), `TrainingFormDrawer.tsx`. Phụ thuộc: EX-F02. Xong khi: chọn 3 người → 3 lớp; lỗi người thứ 2 → báo tên người, không tạo ai.
- [ ] **EX-F04 — Bộ lọc tra cứu mới**: `TrainingFilters.tsx`, `trainingParams.ts`, `TrainingListPage.tsx`. Phụ thuộc: EX-F01, EX-B09. Xong khi: bộ lọc lên URL, chip xóa được, xuất theo bộ lọc.
- [ ] **EX-F05 — Trang Thống kê theo lớp**: `pages/training-reports/ClassStatsPage.tsx`. Phụ thuộc: EX-B07, EX-U02. Xong khi: chọn năm/loại hình, dòng tổng, xuất Excel, trạng thái rỗng.
- [ ] **EX-F06 — Trang Báo cáo năm**: `pages/training-reports/YearReportPage.tsx`, `BnvTable.tsx`, `CheckTab.tsx`, `ListsTab.tsx`. Phụ thuộc: EX-B05, EX-B06, EX-B08, EX-U02. Xong khi: `INCOMPLETE` → nút "Xuất chính thức" bị khóa kèm lý do, "Xuất bản nháp" dùng được; bấm lượt thiếu mở form lớp đúng lớp.
- [ ] **EX-F07 — Trang Cấu hình báo cáo đào tạo (ADMIN)**: `pages/admin/training-report-config/*`, guard route. Phụ thuộc: EX-B03, EX-U02. Xong khi: lưu được, 409 phiên bản cũ báo tải lại, USER không thấy menu và bị chặn route; nút "Cập nhật thông tin lúc học" có bước xem trước.
- [ ] **EX-F08 — Nhập NHAP TT trên /import**: `pages/import/ImportPage.tsx` (+ test `importTraining.test.tsx`). Phụ thuộc: EX-B10, EX-U02. Xong khi: chọn đối tượng mới, xem trước hiện cột "Khớp với", lỗi trùng tên đọc được, commit + hoàn tác như cũ.
- [ ] **EX-F09 — Menu + router**: `navConfig.ts`, `router.tsx`. Phụ thuộc: EX-F05..F07. Xong khi: 2 mục mới trong phân hệ Đào tạo, 1 mục Quản trị (ADMIN).

### 4.4 Giai đoạn 4 — [KIỂM THỬ] (tester → `docs/REVIEW.md`)

- [ ] **EX-T01 — Đối chiếu số liệu với Excel**: tester nhập cùng tập dữ liệu tổng hợp của EX-B06 vào bản sao tệp Excel gốc (nếu môi trường có LibreOffice để tính lại công thức) và so từng ô biểu BNV; không có thì so với `bnv-expected.json` và ghi rõ giới hạn. Nghiệm thu cuối do **Thuyen**: nhập tệp NHAP TT thật trên máy mình, so biểu BNV phần mềm với biểu Excel (chênh lệch chỉ được phép ở ô dân tộc do Q7).
- [ ] **EX-T02 — E2E**: thêm lớp nhiều người → thống kê lớp → kiểm tra thiếu → sửa → xuất BNV chính thức; nhập NHAP TT fixture → hoàn tác.
- [ ] **EX-T03 — Hiệu năng + quyền**: `seed:large` + 30.000 lớp: BNV ≤ 2 s, xuất ≤ 3 s, danh sách p95 ≤ 300 ms; USER gọi PUT config/resnap → 403; chưa đăng nhập → 401; cổng ghi đóng → 503.
- [ ] **EX-T04 — Hồi quy + REVIEW**: toàn bộ test backend/frontend cũ xanh (liên kết hồ sơ, rà soát quy hoạch, nhập Excel theo biểu mẫu cũ); ghi `docs/REVIEW.md`; Critical/High → vòng sửa theo CLAUDE.md (tối đa 3 vòng/bug).

### 4.5 Thứ tự và phụ thuộc (không vòng)
```
EX-B00 ─┬──────────────────────────────► EX-B06, EX-B08, EX-B10
EX-B01 ─┼► EX-B02 ─► EX-B10
        ├► EX-B03 ─► EX-B04 ─► EX-B05 ─► EX-B06
        │                  ├► EX-B07, EX-B08
        └► EX-B09
EX-U01, EX-U02 (song song giai đoạn 1)
EX-F01 ─► F02 ─► F03 ; F04 ; F05..F08 ─► F09   (mỗi F chờ B tương ứng + U)
EX-T01..T04 sau khi xong giai đoạn 3
```
Ước lượng phạm vi: 12 task backend, 2 thiết kế, 9 frontend, 4 kiểm thử (27 task). Nếu Thuyen chọn P2 ở Q1: bỏ cột `snap_*`, `resnap` (bớt phần EX-B02, EX-B03, EX-F07). Chọn M2 ở Q6: bỏ EX-US3, EX-F03. Chọn B1 ở Q2: bỏ `draft`.

### 4.6 Ánh xạ story → task
| Story | Task |
|---|---|
| EX-US1 | EX-B01, EX-B02, EX-F02 |
| EX-US2 | EX-B01, EX-B03, EX-F07 |
| EX-US3 | EX-B02, EX-F03 |
| EX-US4 | EX-B09, EX-F04 |
| EX-US5 | EX-B07, EX-F05 |
| EX-US6 | EX-B08, EX-F06 |
| EX-US7 | EX-B05, EX-F06 |
| EX-US8 | EX-B00, EX-B06, EX-F06, EX-T01 |
| EX-US9 | EX-B10, EX-F08 |
| EX-US10 | EX-B03, EX-F07, EX-T03 |

---

## 5. Test chính
1. **Đúng số liệu BNV** trên tập tổng hợp ≥ 40 lượt (mỗi dòng, mỗi cột ≥ 1 lượt; NLĐ bị loại; QL không vào hạng; ranh giới tuổi; dân tộc khác Kinh).
2. **Cân đối**: với dữ liệu ngẫu nhiên 3.000 lượt, mọi phép `balance` khớp (Tổng = QL + Σ hạng = Σ tuổi).
3. **Thời điểm học**: đổi chức vụ/CDNN của NV001 sau khi tạo lớp → biểu 2026 không đổi; chạy `resnap` → đổi đúng.
4. **Chặn/nháp**: 1 lượt thiếu phạm vi → `bnv/export` 409, `draft=1` 200 có dòng đỏ.
5. **NHAP TT**: trùng tên, hậu tố năm sinh, cột Mã CBVC, loại hình lạ, dòng rỗng, hoàn tác.
6. **Hồi quy** liên kết hồ sơ và rà soát tiêu chuẩn Quy hoạch không đổi (test PDT hiện có).

## 6. Rủi ro
| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Hiểu sai dòng/cột biểu BNV vì planner chưa đọc trực tiếp từng ô | Cao | EX-B00 chép nguyên văn từ tệp gốc trước khi code; Thuyen duyệt `MAU-BNV-0208b.md`; nghiệm thu EX-T01 bằng dữ liệu thật |
| Cấu hình hạng/nhóm CDNN chưa đủ → biểu bị chặn hàng loạt | Trung bình | GA6 điền sẵn theo tên; trang kiểm tra nhóm lý do "CDNN chưa có hạng: N lượt" kèm tên CDNN để ADMIN sửa 1 lần |
| Khớp họ tên khi nhập NHAP TT nhận nhầm người | Trung bình | Không tự đoán khi trùng; xem trước hiện cột "Khớp với: Mã CBVC — họ tên — năm sinh"; ưu tiên cột Mã CBVC |
| Lớp chuyển đổi cũ không có ngày bắt đầu bị bỏ khỏi báo cáo | Thấp | Chỉ báo cáo năm có ngày bắt đầu (GA1); cảnh báo số lớp tạo trong năm chưa có ngày |
| Bộ Nội vụ đổi mẫu biểu | Thấp | Biểu khai báo dạng dữ liệu (§3.3), sửa 1 tệp |
| Xung đột tệp với việc đang làm ở `training/*`, `import/*` | Thấp | Một PR mỗi giai đoạn; chạy lại toàn bộ test PDT |
