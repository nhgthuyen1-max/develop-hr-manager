# Kế hoạch — Đưa chức năng tệp Excel "Thống kê đào tạo 2026" vào phân hệ "Đào tạo, bồi dưỡng"

> Phiên bản 1.2 — 2026-12-18 (bổ sung: theo `docs/MAU-BNV-0208b.md` mục 10 — Thuyen duyệt bố cục và 6 quyết định; mục 10 **ưu tiên hơn** nội dung cũ trong tệp này nếu mâu thuẫn)
> Phiên bản 1.1 — 2026-12-18 — Người lập: planner. Trạng thái: **Thuyen đã chốt Q1–Q7 (2026-12-18); chờ duyệt kế hoạch**.
> Đầu vào: `docs/PHAN-TICH-EXCEL-DAO-TAO-2026.md` (gọi tắt **PT**), `docs/PLAN-DAO-TAO.md` (gọi tắt **PDT**, đã làm xong), mã nguồn tại 2026-12-18.
> Bổ sung cho PLAN.md / PDT, **không thay thế**. Quy ước chung giữ nguyên: Mã CBVC là định danh, 2 vai trò ADMIN/USER, SQLite, nhập `.xlsx` có sao lưu trước + hoàn tác, xóa 2 bước, cổng ghi, CSRF, audit. Task đánh số `EX-B..` (backend), `EX-U..` (thiết kế), `EX-F..` (frontend), `EX-T..` (kiểm thử).
> Không đóng gói zip Windows (CLAUDE.md 2026-12-09): người dùng cập nhật bằng `git pull` + cài gói + build.

---

## 0. Quyết định đã chốt (Thuyen, 2026-12-18)

| # | Câu hỏi | Quyết định |
|---|---|---|
| **Q1** | Thông tin của người lấy tại thời điểm học hay hiện tại? | **P2 — Theo hồ sơ hiện tại.** Tuổi, giới tính, dân tộc, chức vụ, CDNN/hạng, loại nhân viên, quy hoạch đều đọc từ hồ sơ nhân sự **lúc tạo báo cáo**; **không** chụp lại vào lớp. **Tuổi** = tuổi tại **31/12 của năm báo cáo** (= năm báo cáo − năm sinh) — để biểu cùng năm cho cùng kết quả dù xuất ngày nào. **Thuộc quy hoạch** = có mục quy hoạch chưa xóa với `term_end_year ≥ năm hiện tại` (giờ VN) — như định nghĩa "còn hiệu lực" ở `appointment/loader.ts`. Hệ quả chấp nhận: biểu năm cũ có thể đổi số khi hồ sơ đổi (xem §6). |
| **Q2** | Biểu BNV khi còn lượt thiếu dữ liệu? | **B2.** Xem trước luôn có số + danh sách thiếu; **xuất chính thức bị chặn**, được xuất **"BẢN NHÁP"** (dòng đỏ "BẢN NHÁP — còn N lượt thiếu thông tin", tên tệp có `-NHAP`). Kinh phí trống chỉ **cảnh báo** (tính 0). |
| **Q3** | Xếp loại hình vào dòng biểu BNV? | **Thêm 4 loại hình**: "Bồi dưỡng", "ANQP đối tượng 3", "ANQP đối tượng 4", "Bồi dưỡng theo tiêu chuẩn CDNN". Xếp mặc định (ADMIN đổi được): Đào tạo chuyên môn → **A. Đào tạo**; LLCT → **B. LLCT** (cấp theo trình độ LLCT của lớp); ANQP 3/4 → **B. ANQP đối tượng 3/4**; BD theo tiêu chuẩn CDNN → **B. Theo tiêu chuẩn CDNN**; **Bồi dưỡng, Chứng chỉ quản lý, Chứng chỉ khác → B. Theo vị trí việc làm** (Chứng chỉ quản lý gộp chung dòng với "Bồi dưỡng"; chia chuyên ngành / dùng chung / hỗ trợ phục vụ theo CDNN của người). |
| **Q4** | Nhập NHAP TT (không có Mã CBVC) khớp người thế nào? | Có cột "Mã CBVC" → dùng cột đó (ưu tiên; mã không tồn tại → dòng lỗi). Không có → **bỏ hậu tố năm** ở cuối họ tên (mẫu `-19xx`/`-20xx`, cho phép khoảng trắng quanh dấu "-") rồi khớp **họ tên** (giữ dấu, bỏ phân biệt hoa/thường và khoảng trắng thừa). Hậu tố **không** dùng làm năm sinh. Trùng tên sau khi bỏ hậu tố → **dòng lỗi** liệt kê các Mã CBVC, không tự đoán. Lớp thuộc 3 loại có liên kết hồ sơ (Chuyên môn, LLCT, Chứng chỉ QL) nhập với "Đã hoàn thành = Không" (NHAP TT thiếu Chuyên ngành/Loại bằng bắt buộc); người dùng xác nhận sau ở form. |
| **Q5** | Nhóm thời gian BD nước ngoài? | **T1 — Tự tính** từ ngày BĐ/KT: KT < BĐ + 1 tháng → "< 1 tháng"; KT > BĐ + 12 tháng → "> 1 năm"; còn lại "1–12 tháng". Thiếu ngày KT → báo thiếu. Cột nhóm thời gian trong NHAP TT bị bỏ qua (cảnh báo nếu lệch). |
| **Q6** | Thêm một lớp cho nhiều người? | **M1.** Form chọn nhiều nhân sự (≤ 200), tạo N lớp trong 1 giao dịch (lỗi 1 người → không tạo ai). |
| **Q7** | Định nghĩa nhóm người trong biểu? | **Cấu hình được, mặc định:** "Viên chức" = Loại nhân viên "Viên chức" (khác = NLĐ, không vào biểu BNV); "Lãnh đạo, quản lý" = chức vụ **có cấp bậc** trong Quy hoạch; **Dân tộc thiểu số = khác "Kinh"** (sửa lỗi Excel chỉ nhận Hoa, Nùng); "Bác sĩ"/"Điều dưỡng" = CDNN được đánh dấu (mặc định theo tên bắt đầu "Bác sĩ"/"Điều dưỡng"). |

**Giả định (không chặn, Thuyen sửa nếu khác):**
- **GA1** Năm báo cáo = năm của **ngày bắt đầu** (PT 2.1); mặc định năm hiện tại (giờ VN); chọn được 2000–2100. Lớp **chưa có ngày bắt đầu** không thuộc năm nào: chỉ **cảnh báo** "N lớp tạo trong năm chưa có ngày bắt đầu".
- **GA2** Đếm theo **lượt**; số bác sĩ/điều dưỡng đã cử đếm **người duy nhất** (PT 2.2). Gồm cả nhân sự đã nghỉ việc; bỏ lớp/nhân sự đã xóa mềm.
- **GA3** Kinh phí nhập VND (cột "Kinh phí" hiện có = **NSNN**; thêm "Kinh phí nguồn khác"). Biểu BNV ra **triệu đồng**, làm tròn 3 chữ số thập phân, ô là số.
- **GA4** Trình độ đào tạo lấy từ **Loại bằng** của lớp chuyên môn theo **bậc** ở Nguồn tiêu chí PRO: 5 = "TS, CKII", 4 = "ThS, CKI", 3 = "Đại học", thấp hơn = "Khác". Tên lớp chỉ dùng để **gợi ý** khi nhập NHAP TT. Cấp LLCT theo bậc POLITICAL: 3 = cao cấp, 2 = trung cấp, 1 = sơ cấp.
- **GA5** Phạm vi học: lớp mới mặc định "Trong nước"; lớp cũ để trống → chỉ bị báo thiếu nếu thuộc năm báo cáo.
- **GA6** Hạng CDNN, nhóm vị trí việc làm điền sẵn theo tên CDNN khi nâng cấp ("…cao cấp" → I, "…chính" → II, "…hạng III" → III, "Bác sĩ"/"Dược sĩ" → III); không suy ra được để trống, ADMIN bổ sung.
- **GA7** Bố cục chính xác (mã dòng, nhãn, thứ tự cột) của biểu BNV, BC BD, BC CM, THONG KE lấy **nguyên văn từ tệp gốc** ở EX-B00 (planner chưa tự kiểm từng ô).
- **GA8** Biểu và danh sách xuất ghi dòng chú thích: "Thông tin nhân sự theo hồ sơ tại ngày xuất dd/mm/yyyy; tuổi tính đến 31/12/Y" (hệ quả Q1).

### Câu hỏi mở
Không còn câu hỏi chặn — Q1–Q7 đã được Thuyen chốt ngày 2026-12-18. GA7 xác nhận khi Thuyen duyệt `docs/MAU-BNV-0208b.md` (đầu ra EX-B00).

---

## 1. Bảng đối chiếu Excel → phần mềm (kiểm chứng trong mã ngày 2026-12-18)

Ký hiệu: **CÓ** = đã có; **1P** = có một phần; **CHƯA** = chưa có.

| # | Chức năng / cột / quy tắc Excel | Trạng thái | Bằng chứng trong mã / còn thiếu gì | Task |
|---|---|---|---|---|
| 1 | NHAP TT: 1 dòng = 1 người × 1 lớp; Tên lớp, Ngày BĐ/KT, Tên trường, Kinh phí, Ngày làm HS cử đi | **CÓ** | `POST/PATCH /api/training-courses` (`training/routes.ts`, `validation.ts`); form `frontend/src/pages/training/TrainingFormDrawer.tsx` | — |
| 2 | Chọn người | **CÓ** (tốt hơn) | Theo Mã CBVC (`employeeId`, `EmployeePicker.tsx`), không theo họ tên | — |
| 3 | Danh mục Loại hình (7 giá trị) | **1P** | `LOAI_HINH_DAO_TAO` có 4 mục (`migrations/010_training.ts`); thiếu Bồi dưỡng, ANQP ĐT 3, ANQP ĐT 4, CDNN; chưa có "xếp vào dòng biểu" | EX-B01, EX-B03 |
| 4 | Ghi chú | **CHƯA** | `training_courses` không có cột ghi chú | EX-B01, EX-B02 |
| 5 | Phạm vi học (AO) | **CHƯA** | Không có cột | EX-B01, EX-B02 |
| 6 | Trình độ đào tạo (AP) | **1P** | Có `linkData.loai_bang` của lớp Chuyên môn; chưa quy về nhóm TS+CKII / ThS+CKI / ĐH / Khác | EX-B04 |
| 7 | Nội dung BD nước ngoài (AQ, 8 mục) | **CHƯA** | — | EX-B01, EX-B02 |
| 8 | Nhóm thời gian BD nước ngoài (AR) | **CHƯA** | Tự tính (Q5) | EX-B04 |
| 9 | Kinh phí NSNN | **CÓ** | `cost` (VND); `sumCourseCost` (`list-query.ts`) | — |
| 10 | Kinh phí nguồn khác (AT) | **CHƯA** | — | EX-B01, EX-B02 |
| 11 | Tra từ "FILE TONG CONG": khoa phòng, giới tính, dân tộc, tuổi, loại NV, CDNN, chức vụ | **1P** | Có trong hồ sơ `employees` (`gender`, `date_of_birth`, `ethnicity_id`, `professional_title_id`, `position_id`, `employee_type_id`, `department_id` — `migrations/001_core.ts`); báo cáo đọc trực tiếp hồ sơ hiện tại (Q1) | EX-B04 |
| 12 | Chức vụ quy hoạch (VCQH) | **1P** | `planning_entries` có nhiệm kỳ (`migrations/005_planning.ts`); phân hệ đào tạo chưa dùng | EX-B04, EX-B09 |
| 13 | CSDL CDNN: mã số → hạng (1–5), nhóm CM/HC/HTPV | **1P** | `PROFESSIONAL_TITLE` chỉ có tên (`seed/lookups-data.ts`) | EX-B01, EX-B03 |
| 14 | TRA CỨU: họ tên, khoa phòng, tên lớp, khoảng ngày, loại hình, "Tổng số" | **CÓ** | `GET /api/training-courses?q=&departmentId=&typeItemId=&startFrom=&startTo=` → `total`, `totalCost`; `TrainingFilters.tsx` | — |
| 15 | TRA CỨU: chức danh, kinh phí tối thiểu, VCQH, loại nhân viên, trường | **CHƯA** | Không có tham số trong `courseListQuerySchema` | EX-B09, EX-F04 |
| 16 | THONG KE theo lớp | **CHƯA** | Module `stats` không có gì về đào tạo | EX-B07, EX-F05 |
| 17 | Năm báo cáo theo ngày bắt đầu | **1P** | Lọc được bằng `startFrom/startTo`; chưa có "năm báo cáo" | EX-B04 |
| 18 | BC BD — danh sách cử đi bồi dưỡng, STT | **1P** | Xuất chung `training/export.ts`, không đúng mẫu | EX-B08 |
| 19 | Số bác sĩ / điều dưỡng đã cử (người duy nhất) | **CHƯA** | — | EX-B08 |
| 20 | BC CM — danh sách đào tạo chuyên môn | **CHƯA** | — | EX-B08 |
| 21 | Biểu BNV 0208b.N.CBCCVC (TT 18/2025) | **CHƯA** | — | EX-B00, EX-B06 |
| 22 | Khối kiểm tra P18–S63 (đối chiếu chênh lệch) | **CHƯA** | Tính từ cùng 1 tập lượt nên cân đối theo cấu trúc; vẫn hiện kết quả đối chiếu | EX-B05, EX-B06 |
| 23 | "Thông tin cần bổ sung" theo từng lượt | **1P** | Có rà soát thiếu **theo nhân sự** (`GET /api/missing-info`); chưa kiểm **theo lớp/năm** | EX-B05 |
| 24 | Biểu không ra số khi thiếu dữ liệu | **CHƯA** | Theo Q2 | EX-B06 |
| 25 | Nhập Excel | **1P** | Nhập theo biểu mẫu riêng, khớp Mã CBVC (`import/training-importer.ts`, `columns-training.ts`); **không** đọc được tệp NHAP TT | EX-B10, EX-F08 |
| 26 | Gom trùng Tên lớp + Ngày BĐ | **CÓ** (khi nhập) | `training-importer.ts` dòng 51 | EX-B07 (gom lớp để thống kê) |
| 27 | Xuất danh sách ra Excel | **CÓ** | `/training-courses/export` (≤ 20.000 dòng) | EX-B09 thêm cột |

**Tổng hợp:** 27 mục — **CÓ 6** (#1, 2, 9, 14, 26, 27), **CÓ MỘT PHẦN 9** (#3, 6, 11, 12, 13, 17, 18, 23, 25), **CHƯA CÓ 12** (#4, 5, 7, 8, 10, 15, 16, 19, 20, 21, 22, 24).

---

## 2. Yêu cầu

### 2.1 Mục tiêu
Cán bộ Phòng TCCB (USER/ADMIN) nhập lớp đào tạo, bồi dưỡng một lần trong phần mềm (hoặc nhập lại tệp NHAP TT cũ) rồi **tự ra** đủ các báo cáo mà tệp Excel đang làm: tra cứu nhiều điều kiện, thống kê theo lớp, danh sách BD, danh sách đào tạo CM, biểu BNV 0208b, kèm danh sách lượt thiếu dữ liệu. Thành công khi: với cùng bộ dữ liệu và cùng hồ sơ nhân sự, số liệu biểu BNV **trùng khớp từng ô** với biểu Excel (trừ ô dân tộc do Q7 và ô nhóm tuổi nếu Excel tính tuổi theo ngày khác 31/12 — EX-B00 ghi rõ), tính trong ≤ 2 s cho 3.000 lượt/năm.

### 2.2 Trong phạm vi
1. Trường mới của lớp: Phạm vi học, Nội dung BD nước ngoài, Kinh phí nguồn khác, Ghi chú.
2. 4 loại hình mới; trang ADMIN **"Cấu hình báo cáo đào tạo"**: xếp loại hình → dòng biểu; hạng + nhóm vị trí việc làm + đánh dấu bác sĩ/điều dưỡng cho từng CDNN; loại nhân viên tính là viên chức; dân tộc đa số.
3. Thêm 1 lớp cho nhiều người (Q6).
4. Bộ lọc tra cứu bổ sung (chức danh, loại NV, kinh phí tối thiểu, thuộc quy hoạch, phạm vi, năm) + cột xuất.
5. Trang **"Thống kê theo lớp"** + xuất Excel.
6. Trang **"Báo cáo năm"**: Biểu BNV 0208b (xem trước, xuất chính thức/nháp), Danh sách BD (+ số bác sĩ/điều dưỡng), Danh sách đào tạo CM, Kiểm tra thiếu dữ liệu (+ xuất).
7. Nhập tệp NHAP TT (đọc theo tiêu đề cột, khớp người theo Q4, xem trước, sao lưu + hoàn tác).

### 2.3 Ngoài phạm vi
- Các biểu BNV khác ngoài 0208b; gửi biểu trực tuyến cho Sở Y tế; chữ ký số.
- Kế hoạch đào tạo, phê duyệt cử đi học, cam kết/bồi hoàn kinh phí, nhắc hạn (như PDT 1.3).
- Sheet nháp Sheet1/2/3; liên kết "FILE TONG CONG"; công thức Excel.
- Mã số CDNN, nhóm lương CDNN.
- Lưu/chụp thông tin nhân sự tại thời điểm học; lịch sử chức vụ/hạng (Q1 = P2).
- Dùng hậu tố họ tên làm năm sinh (Q4).
- Sửa/xóa lớp bằng nhập Excel (nhập chỉ thêm mới, như PDT).

### 2.4 User stories và tiêu chí nghiệm thu

Dữ liệu mẫu chung: năm 2026; NV001 nữ, dân tộc Tày, sinh 1990, Viên chức, Trưởng khoa (có cấp bậc), CDNN "Bác sĩ chính" (hạng II, chuyên ngành); NV002 nam, Kinh, sinh 1960, Viên chức, Nhân viên, "Điều dưỡng hạng IV" (hạng IV, chuyên ngành); NV003 Hợp đồng lao động (NLĐ); NV004 Viên chức, CDNN chưa có hạng.

**EX-US1 Trường mới của lớp.** Là USER, tôi muốn ghi phạm vi, nội dung BD nước ngoài, kinh phí nguồn khác, ghi chú để báo cáo đủ cột như Excel.
- `POST /api/training-courses {…, scope:"FOREIGN", foreignContent:"PHUONG_PHAP_GIANG_DAY", costOther:12000000, note:"…"}` → 201, các khóa trả lại đúng.
- 400 theo khóa: `scope` ngoài {`DOMESTIC`,`FOREIGN`}; `foreignContent` ngoài 8 mã; `foreignContent` gửi khi `scope ≠ FOREIGN` → "Chỉ nhập khi học ở nước ngoài"; `costOther` âm/không nguyên/> 10^12; `note` > 1.000 ký tự.
- Không đổi gì → 200 không tăng `version` (như PDT).

**EX-US2 Cấu hình báo cáo (ADMIN).** Là ADMIN, tôi muốn khai báo cách xếp dữ liệu vào biểu.
- `GET /api/training-reports/config` (mọi vai trò) → `{typeGroups[], titles[], civilServantTypeIds[], majorityEthnicityIds[], version}` kèm danh sách mục **chưa cấu hình**.
- `PUT …/config {…, version}` ADMIN → 200; id không thuộc đúng danh mục / nhóm ngoài danh sách cố định / hạng ngoài 1–5 → 400 theo khóa; `version` cũ → 409; USER → 403; cổng ghi đóng → 503. Audit `UPDATE` entity `trainingReportConfig`.
- Sau nâng cấp: có 4 loại hình mới và cấu hình mặc định theo Q3 (gồm Chứng chỉ quản lý → `VTVL`), Q7, GA6; chạy migrate lần 2 không thêm trùng; DB đã có mục cùng tên → dùng mục đó.

**EX-US3 Thêm lớp cho nhiều người (Q6).** Là USER, tôi muốn ghi 1 lớp cho cả nhóm người được cử.
- `POST /api/training-courses/bulk {employeeIds:[1,2,3], typeItemId, className, …}` → 201 `{created:[id…]}`; mỗi lớp audit riêng; liên kết hồ sơ như tạo từng lớp.
- 0 người hoặc > 200 → 400; trùng id → 400; 1 người lỗi → 400 `employeeIds.<i>` / `linkData.<key>`, **không tạo lớp nào**.

**EX-US4 Tra cứu nhiều điều kiện.** Là USER, tôi muốn lọc như sheet TRA CỨU.
- `GET /api/training-courses` thêm `professionalTitleId, employeeTypeId, costMin, planned=1|0, scope, year`; AND với lọc cũ; `total`, `totalCost` đúng theo bộ lọc. `year` = năm ngày bắt đầu; `costMin` so với `cost + costOther`; chức danh/loại NV so với **hồ sơ hiện tại** của nhân sự; `planned` theo định nghĩa Q1. Tham số sai → 400.
- Xuất thêm cột: Phạm vi, Kinh phí nguồn khác, Ghi chú, Chức vụ/CDNN/Loại NV (hồ sơ hiện tại).

**EX-US5 Thống kê theo lớp (THONG KE).** Là USER, tôi muốn xem số người theo từng lớp.
- `GET /api/training-reports/classes?year=2026&typeItemId=&q=` → mỗi dòng = 1 lớp (khóa: Tên lớp chuẩn hóa + Ngày BĐ + loại hình): tên lớp, loại hình, ngày BĐ/KT, trường, `vcql`, `vcqh`, `vc`, `nld`, `total`, `costVc`; dòng tổng cộng. Cùng tên lớp khác ngày BĐ → 2 dòng.
- Dữ liệu mẫu: NV001 + NV002 + NV003 cùng lớp → `vcql=1, vc=2, nld=1, total=3`. Người vừa QL vừa QH đếm ở cả 2 cột (ghi chú dưới bảng).
- `…/classes/export` → `thong-ke-theo-lop-2026.xlsx` có chú thích GA8. Năm không có lớp → 200 danh sách rỗng.

**EX-US6 Danh sách BD và đào tạo CM.** Là USER, tôi muốn xuất 2 danh sách theo mẫu báo cáo.
- `GET /api/training-reports/lists/boi-duong?year=2026` → lượt thuộc phần B, STT liên tục, đúng thứ tự cột mẫu BC BD (EX-B00) + `doctorCount`, `nurseCount` = số **người khác nhau** có CDNN (hồ sơ hiện tại) được đánh dấu. 1 bác sĩ học 3 lớp → tăng 1.
- `…/lists/chuyen-mon?year=2026` → lượt nhóm "A. Đào tạo", cột trình độ ĐH / SĐH / Khác và Trong nước / Ngoài nước theo GA4 + `scope`.
- `…/export` mỗi danh sách → tệp đúng tiêu đề mẫu ("…năm 2026").

**EX-US7 Kiểm tra thiếu dữ liệu.** Là USER, tôi muốn biết lượt nào thiếu gì để sửa trước khi xuất biểu.
- `GET /api/training-reports/check?year=2026` → `{blocking:[{courseId, staffCode, fullName, className, startDate, reasons[]}], warnings:[…], byReason:{reason:count}}`. Lý do **chặn**: thiếu phạm vi; loại hình chưa xếp nhóm; (viên chức) không QL mà CDNN chưa có hạng; thiếu dân tộc; (Đào tạo) thiếu loại bằng hoặc loại bằng chưa có bậc; (LLCT) thiếu trình độ/bậc; (BD theo VTVL) CDNN chưa có nhóm vị trí; (nước ngoài, bồi dưỡng) thiếu nội dung hoặc ngày kết thúc. **Cảnh báo**: kinh phí NSNN và nguồn khác đều trống; lớp tạo trong năm chưa có ngày bắt đầu (GA1).
- Lượt của NLĐ chỉ kiểm phạm vi + nhóm loại hình.
- Sửa hồ sơ nhân sự (vd thêm dân tộc) → gọi lại `check` thì lý do đó biến mất (đọc hồ sơ hiện tại).
- `…/check/export` → `kiem-tra-du-lieu-dao-tao-2026.xlsx`; mỗi dòng có Mã CBVC. Đủ dữ liệu → `blocking = []`.

**EX-US8 Biểu BNV 0208b.** Là USER, tôi muốn ra biểu 0208b đúng mẫu để gửi Sở.
- `GET /api/training-reports/bnv?year=2026` → `{status:"OK"|"INCOMPLETE", blockingCount, rows:[{code,label,cells[12]}], balance:[…]}`; 12 cột = Tổng; VC lãnh đạo QL; Hạng I–V; tuổi ≤30, 31–40, 41–50, 51–60, >60. Chỉ lượt viên chức; đếm lượt (dòng kinh phí: tổng triệu đồng). `balance` (Tổng = QL + Σ hạng = Σ nhóm tuổi; dòng tổng = Σ dòng con) luôn "khớp".
- Dữ liệu mẫu: NV001 học 1 lớp chuyên môn ThS trong nước 2026 (NSNN 45 tr) → dòng "A. Đào tạo trong nước — tổng" +1 ở Tổng, QL, tuổi 31–40 (2026 − 1990 = 36); "dân tộc thiểu số" +1; "nữ" +1; "ThS, CKI" +1; kinh phí NSNN 45,000. NV003 (NLĐ) cùng lớp → không đổi biểu.
- Tuổi = năm báo cáo − năm sinh (tại 31/12): sinh 1996-12-31, biểu 2026 → 30 (≤ 30); sinh 1995-01-01 → 31 (31–40); sinh 1966 → 60 (51–60); sinh 1965 → 61 (> 60). Biểu 2026 xuất ngày 2027-06-01 vẫn cho cùng nhóm tuổi.
- `GET …/bnv/export?year=2026` → `bieu-0208b-dao-tao-boi-duong-2026.xlsx` đúng bố cục mẫu + chú thích GA8, khi `status=OK`; `INCOMPLETE` → 409 `TRAINING_REPORT_INCOMPLETE` "Còn N lượt thiếu thông tin — xem Kiểm tra dữ liệu". `&draft=1` → luôn xuất, tên `…-2026-NHAP.xlsx`, dòng đỏ "BẢN NHÁP — còn N lượt thiếu thông tin" (Q2).
- Năm không có dữ liệu → biểu toàn 0, `status=OK`. `year` ngoài 2000–2100 → 400.
- Hiệu năng: 3.000 lượt/năm, 30.000 lớp tổng → API ≤ 2 s, xuất ≤ 3 s.

**EX-US9 Nhập tệp NHAP TT.** Là USER, tôi muốn nhập lại tệp Excel cũ để không gõ lại.
- Trang `/import`, đối tượng mới "Đào tạo — tệp NHAP TT (Excel thống kê cũ)". `POST /api/imports/validate {target:"training", trainingType:"NHAP_TT"}` + tệp → đọc sheet "NHAP TT" (không có → sheet đầu); tìm dòng tiêu đề trong 10 dòng đầu; nhận cột **theo tiêu đề** (bảng ánh xạ + đồng nghĩa); bỏ qua cột công thức (khoa phòng, tuổi…).
- Khớp người theo Q4: "Nguyễn Văn A-1980", "Nguyễn Văn A - 1980", "nguyễn  văn a" đều khớp NV có họ tên "Nguyễn Văn A"; "Trần B-1980x" hoặc "-1899" **không** bị coi là hậu tố. Dòng lỗi cụ thể: "Không tìm thấy 'Nguyễn Văn A'", "Trùng tên 'Nguyễn Văn A': 2 người (NV010, NV045) — thêm cột Mã CBVC để phân biệt", "Mã CBVC 'NV999' không tồn tại", "Loại hình 'XYZ' không có trong danh mục", ngày sai, kinh phí sai, phạm vi khác Trong nước/Nước ngoài, nội dung BD nước ngoài không khớp 8 mục.
- Loại hình khớp theo tên (chuẩn hóa), gồm 4 loại mới. Trình độ (AP) khớp tên mục Loại bằng; trống mà loại là Chuyên môn → **gợi ý** từ tên lớp, nhãn "suy từ tên lớp" ở xem trước.
- Trùng (như PDT DT-US7) → mặc định bỏ qua. Dòng trống hoàn toàn bị bỏ qua. > 10.000 dòng → 400; không phải `.xlsx` → 415; thiếu cột "Họ tên" hoặc "Tên lớp" → 400 `TEMPLATE_MISMATCH` nêu cột thiếu.
- Commit: sao lưu trước, khóa ghi, ghi theo lô, lỗi giữa chừng → hoàn tác y nguyên; lịch sử nhập hiện "NHAP TT". Lớp loại liên kết ghi `completed=false`; kết quả nêu "N lớp cần xác nhận hoàn thành".
- Hiệu năng: 2.000 dòng kiểm tra ≤ 5 s.

**EX-US10 Quyền.** USER và ADMIN: xem/xuất mọi báo cáo, kiểm tra dữ liệu, nhập NHAP TT, thêm nhiều người. Chỉ ADMIN: sửa cấu hình báo cáo (USER → 403). Chưa đăng nhập → 401.

### 2.5 Ràng buộc
- Giữ công nghệ: Node 22, Express, Kysely + SQLite, zod, `exceljs`; React + TanStack Query + Tailwind. **Không thêm thư viện.**
- Không đổi hành vi liên kết hồ sơ, rà soát tiêu chuẩn Quy hoạch (`appointment/*`, `position-standards/*`), rà soát thông tin thiếu hiện có.
- Định nghĩa biểu BNV khai báo **dạng dữ liệu** trong 1 tệp; năm không gắn cứng.

---

## 3. Kiến trúc

### 3.1 Dữ liệu — migration `011_training_reports`
| Bảng/cột | Nội dung |
|---|---|
| `training_courses` thêm cột | `scope` TEXT NULL CHECK IN ('DOMESTIC','FOREIGN'); `foreign_content` TEXT NULL CHECK IN 8 mã (§3.3); `cost_other` INTEGER NULL CHECK ≥ 0; `note` TEXT NULL. `ALTER TABLE ADD COLUMN` — không dựng lại bảng; dữ liệu cũ để trống. **Không** có cột chụp thông tin nhân sự (Q1). |
| `training_report_config` (mới, 1 dòng `id=1`) | `data` JSON `{typeGroups:{<itemId>: GROUP}, titles:{<itemId>:{rank?:1–5, jobGroup?:'CM'|'DC'|'HTPV', marker?:'DOCTOR'|'NURSE'}}, civilServantTypeIds:[…], majorityEthnicityIds:[…]}`, `version`, `updated_by`, `updated_at`. Đọc: bỏ qua id đã xóa. |
| `lookup_items` | 4 loại hình mới (mã `BOI_DUONG`, `ANQP_DT3`, `ANQP_DT4`, `BD_CDNN`; không phải mục hệ thống, không liên kết hồ sơ); idempotent theo mã, trùng tên thì dùng mục có sẵn. |
| `import_jobs` | **Không dựng lại**: dùng `target='TRAINING'` + `training_type='NHAP_TT'`. |

`GROUP` cố định: `DT` (A. Đào tạo), `LLCT`, `ANQP_1..ANQP_4`, `CDNN`, `VTVL`, `NONE` (chưa xếp → báo thiếu). Mặc định: Bồi dưỡng, Chứng chỉ quản lý, Chứng chỉ khác → `VTVL`.

### 3.2 Bộ tính "lượt" (`backend/src/modules/training-reports/facts.ts`)
Một truy vấn lấy mọi lớp có `start_date` thuộc năm Y (lớp, nhân sự chưa xóa; gồm người đã nghỉ) + JOIN **hồ sơ nhân sự hiện tại**, mục danh mục, quy hoạch; sinh mỗi lượt: `isCivilServant` (loại NV hiện tại), `isManager` (chức vụ hiện tại có `rank_level`), `rank` (hạng CDNN hiện tại), `ageGroup` (Y − năm sinh), `female`, `minority`, `scope`, `group`, `level` (GA4 qua `criteria_item_ranks`), `llctLevel`, `jobGroup`, `foreignContent`, `foreignDuration` (Q5), `costNsnn`, `costOther`, `planned` (Q1), `marker`, `reasons[]`, `warnings[]`. Mọi báo cáo dùng chung tập này → các số luôn cân đối.

### 3.3 Biểu BNV khai báo (`training-reports/bnv-0208b.ts`)
`COLUMNS[12]` và `ROWS[]`: mỗi dòng `{code, label, indent, measure:'count'|'costNsnn'|'costOther', where:(fact)=>boolean}` — chép đúng nhãn/thứ tự từ `docs/MAU-BNV-0208b.md` (EX-B00). 8 mã nội dung BD nước ngoài: `QL_KTXH`, `QL_HCC`, `QLNN_CHUYEN_NGANH`, `PT_NGUON_NHAN_LUC`, `QL_NSNN`, `PHUONG_PHAP_GIANG_DAY`, `NGOAI_NGU`, `KHAC` (nhãn theo PT 2.10).

### 3.4 API mới (tiền tố `/api`)
| Method | Đường dẫn | Quyền |
|---|---|---|
| POST | `/training-courses/bulk` | mọi |
| GET · PUT | `/training-reports/config` | đọc mọi · ghi ADMIN |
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

- [x] **EX-B00 — Đặc tả mẫu từ tệp gốc**
  Phụ thuộc: — | Agent: coder | Đầu vào: tệp gốc `/mnt/user-data/uploads/3961c1fb-DE_AN_CTCL_-_THONG_KE_DAO_TAO_2026.xlsx` (chỉ đọc, `python3 -I` + openpyxl, đọc từng vùng), PT | Đầu ra: `docs/MAU-BNV-0208b.md`; `backend/tests/fixtures/nhap-tt-mau.xlsx` (≤ 30 dòng, **tên giả**, giữ đúng tiêu đề/cột NHAP TT, có vài tên mang hậu tố "-19xx" và 1 cặp trùng tên sau khi bỏ hậu tố)
  Xong khi: tài liệu có (1) mọi dòng biểu BNV: số thứ tự, nhãn nguyên văn, điều kiện tính (ghi ô nguồn), (2) 12 cột và tiêu đề/mã biểu/đơn vị, (3) tiêu đề cột NHAP TT (nhập tay/công thức), (4) cột của BC BD, BC CM, THONG KE, (5) công thức đếm bác sĩ/điều dưỡng (BE/BF), (6) công thức tính tuổi của Excel (để biết chênh lệch so với quy tắc 31/12). Fixture không chứa tên người thật. Chỗ lệch với §3 ghi rõ để planner cập nhật.

- [x] **EX-B01 — Migration `011_training_reports`**
  Phụ thuộc: — | Agent: coder | File: `backend/src/db/migrations/011_training_reports.ts`, `migrations/index.ts`, `db/schema.ts`, `db/seed/*` (cài mới)
  Ghi chú thực hiện (theo MAU-BNV-0208b mục 10): thêm **5** loại hình (`BOI_DUONG`, `ANQP_DT2`, `ANQP_DT3`, `ANQP_DT4`, `BD_CDNN`), không có ANQP đối tượng 1; cấu hình thêm `totalDoctors`, `totalNurses` (nhập tay, mặc định null); mã nhóm vị trí dùng `HC` (không `DC`) theo CSDL Excel; cài mới: `seedReportConfig()` (gọi trong `runSeed`) điền cấu hình mặc định sau khi seed danh mục, chỉ khi ADMIN chưa lưu (version = 1). Code: `training-reports/constants.ts`, `defaults.ts`; test `tests/training-reports-migration.test.ts`.
  Xong khi: test — DB cũ (`seed:demo` + lớp đào tạo) nâng cấp: 4 cột mới có (trống), 4 loại hình mới, cấu hình mặc định (Q3, Q7, GA6) đúng; chạy lần 2 không đổi; cài mới cũng có; dữ liệu cũ không đổi; CHECK từ chối `scope='X'`, `cost_other=-1`.

- [x] **EX-B02 — Trường mới + thêm nhiều người**
  Phụ thuộc: EX-B01 | Agent: coder | File: `training/validation.ts`, `training/service.ts`, `training/routes.ts`, `training/entity.ts` (auditView), test `backend/tests/training*.test.ts`
  Xong khi: đủ tiêu chí EX-US1, EX-US3; liên kết hồ sơ (PDT DT-US4) không đổi (test cũ xanh); `search_text` có ghi chú.
  Ghi chú thực hiện: thêm `POST /training-courses/bulk` (`createCoursesBulk`, 1 transaction); test `tests/training-fields.test.ts`; hằng số 8 nội dung/phạm vi ở `training-reports/constants.ts`.

- [x] **EX-B03 — API cấu hình báo cáo**
  Phụ thuộc: EX-B01 | Agent: coder | File: `backend/src/modules/training-reports/config.ts`, `routes.ts`, đăng ký trong `app.ts`
  Xong khi: đủ tiêu chí EX-US2 (200/400/403/409/503, audit).
  Ghi chú thực hiện: GET trả phẳng `{typeGroups[{typeItemId,code,name,group}], titles[{titleId,name,rank,jobGroup,marker}], civilServantTypeIds, majorityEthnicityIds, totalDoctors, totalNurses, version, unconfigured{…}}`; PUT nhận đúng dạng đó (thay toàn bộ, `NONE`/null = bỏ xếp), `totalDoctors`/`totalNurses` là 2 tham số nhập tay (MAU-BNV-0208b 10.6). `config.ts` xuất `loadReportConfig()` cho EX-B04. Test `tests/training-reports-config.test.ts`.

- [x] **EX-B04 — Bộ tính lượt**
  Phụ thuộc: EX-B01, EX-B03 | Agent: coder | File: `training-reports/facts.ts`, test `backend/tests/training-reports-facts.test.ts`
  Ghi chú thực hiện: `loadFacts(year, db?, now?)` trả `{year, facts, config}`; `reportYearSchema` (năm 2000–2100, mặc định năm hiện tại giờ VN); lý do/cảnh báo là hằng `REASON`/`WARNING`; thuộc tính thêm so với §3.2: tên khoa/chức vụ/CDNN/loại hình, ngày BĐ/KT, trường (cho danh sách). Lượt sắp theo ngày bắt đầu, id.
  Xong khi: test từng thuộc tính §3.2 với dữ liệu mẫu §2.4, gồm ranh giới tuổi (EX-US8), đổi chức vụ/CDNN trong hồ sơ → lượt dùng giá trị mới, nhóm thời gian nước ngoài (đúng 1 tháng, đúng 12 tháng), quy hoạch `term_end_year` = năm hiện tại − 1 (không tính) và = năm hiện tại (tính), người đã nghỉ (có), lớp xóa mềm (không), loại bằng không có bậc (lý do thiếu); 3.000 lượt ≤ 1 s.

- [x] **EX-B05 — Kiểm tra thiếu dữ liệu**
  Phụ thuộc: EX-B04 | Agent: coder | File: `training-reports/check.ts`, `check-export.ts`, `routes.ts`
  Xong khi: đủ tiêu chí EX-US7; mỗi lý do có ≥ 1 test; xuất có sheet "Điều kiện" (năm, người xuất, thời điểm, chú thích GA8); ô bắt đầu `= + - @` ghi dạng văn bản.
  Ghi chú thực hiện: thêm `export-common.ts` (sheet "Điều kiện", chú thích GA8, gửi tệp) dùng chung cho các xuất sau; `byReason` đếm cả lý do chặn lẫn cảnh báo; ô bắt đầu `= + - @` ghi theo quy ước chung `safeCell` (thêm dấu `'`). Test `tests/training-reports-check.test.ts`, dùng chung `tests/training-reports-helpers.ts`.

- [x] **EX-B06 — Biểu BNV 0208b (xem + xuất)**
  Phụ thuộc: EX-B00, EX-B04, EX-B05 | Agent: coder | File: `training-reports/bnv-0208b.ts`, `bnv-service.ts`, `bnv-export.ts`, test `backend/tests/training-reports-bnv.test.ts`, `backend/tests/fixtures/bnv-expected.json`
  Xong khi: đủ tiêu chí EX-US8; tập tổng hợp ≥ 40 lượt phủ mọi dòng/cột → kết quả **bằng** `bnv-expected.json` (số kỳ vọng tính tay, ghi cách tính); `balance` khớp; 409 khi thiếu, `draft=1` có dòng đỏ; tệp xuất có chú thích GA8 và đúng nhãn dòng theo `MAU-BNV-0208b.md`.
  Ghi chú thực hiện: 68 dòng, mã số 01–68, nhãn theo MAU mục 10; `balance` là danh sách phép kiểm `{rule, code, label, expected, actual, ok}` (hai đẳng thức theo dòng của Excel + 3 phép "dòng cha = Σ con"); `blockingCount` = số lượt có lý do chặn theo `facts.ts` (như `check`, gồm cả NLĐ thiếu phạm vi/nhóm loại hình); `draft=1` khi đủ dữ liệu chỉ đổi tên tệp (không có dòng đỏ). Khác biệt so với Excel: `MAU-BNV-0208b.md` mục 11. Test `tests/training-reports-bnv.test.ts` (40 lượt viên chức + 3 lượt NLĐ + 1 lớp năm khác; ngẫu nhiên 3.000 lượt).

- [x] **EX-B07 — Thống kê theo lớp**
  Phụ thuộc: EX-B04 | Agent: coder | File: `training-reports/classes.ts`, `routes.ts`
  Xong khi: đủ tiêu chí EX-US5; gom lớp không phân biệt hoa/thường, khoảng trắng thừa.
  Ghi chú thực hiện (theo MAU-BNV mục 10.5 + 8.1(12), thay cho ví dụ cũ của EX-US5): khóa lớp = tên lớp (không phân biệt hoa/thường, khoảng trắng thừa; vẫn giữ dấu) + ngày bắt đầu, **không** gồm loại hình (loại hình của dòng đầu); `vcql` = lượt có chức vụ có cấp bậc (kể cả NLĐ); `vcqh` = không quản lý + quy hoạch còn hiệu lực; `vc` = viên chức không quản lý, không quy hoạch; `nld` = mọi lượt không phải viên chức (có thể trùng vcql/vcqh); `total` = tổng 4 cột như Excel (mẫu NV001+NV002+NV003 cho vcql 1, vc 1, nld 1, total 3); thêm `turns` (số lượt thực) và dòng `totals`. `costVc` = NSNN của lượt viên chức. Test `tests/training-reports-classes.test.ts`.

- [x] **EX-B08 — Danh sách BD, đào tạo CM, số bác sĩ/điều dưỡng**
  Phụ thuộc: EX-B00, EX-B04 | Agent: coder | File: `training-reports/lists.ts`, `lists-export.ts`
  Xong khi: đủ tiêu chí EX-US6; cột/tiêu đề đúng `MAU-BNV-0208b.md`; NLĐ có trong danh sách nhưng không vào biểu BNV.
  Ghi chú thực hiện: danh sách BD = mọi lượt của năm có nhóm khác "Đào tạo" (gồm NLĐ và loại hình chưa xếp nhóm, như BC BD); `doctorCount`/`nurseCount` đếm người duy nhất theo đánh dấu CDNN hiện tại; mẫu số = `totalDoctors`/`totalNurses` của cấu hình (quyết định 10.6), `null`/0 thì `doctorPercent`/`nursePercent` = null và tệp xuất không in tỷ lệ; cột "Chức danh/chức vụ" = chức vụ nếu có cấp bậc, ngược lại CDNN; tiêu đề xuất không ghi tên đơn vị (chưa có cấu hình tên đơn vị). Test `tests/training-reports-lists.test.ts`.

- [x] **EX-B09 — Mở rộng tra cứu + xuất danh sách lớp**
  Phụ thuộc: EX-B01 | Agent: coder | File: `training/list-query.ts`, `training/export.ts`, test
  Xong khi: đủ tiêu chí EX-US4; 30.000 lớp vẫn p95 ≤ 300 ms (PDT DT-US9) với bộ lọc mới.
  Ghi chú thực hiện: `year` nhận 2000–2100; `totalCost` vẫn là tổng kinh phí NSNN (nguồn khác xuất riêng ở dòng tổng của tệp Excel); 6 cột mới nối cuối tệp xuất (Phạm vi, Kinh phí nguồn khác, Ghi chú, Chức vụ, Chức danh nghề nghiệp, Loại nhân viên). Test `tests/training-list-filters.test.ts`; `perf:training-list` thêm 5 kiểu lọc mới + quy hoạch: p95 106 ms.

- [x] **EX-B10 — Nhập tệp NHAP TT**
  Phụ thuộc: EX-B00, EX-B02 | Agent: coder | File: `import/nhaptt-columns.ts` (tiêu đề + đồng nghĩa), `import/nhaptt-importer.ts` (hàm `stripYearSuffix` regex `\s*-\s*(19|20)\d{2}\s*$`), sửa `import/routes.ts`, `import/service.ts`, `import/jobs.ts`; test dùng `fixtures/nhap-tt-mau.xlsx`
  Xong khi: đủ tiêu chí EX-US9; có test: bỏ hậu tố (các dạng ở EX-US9, kể cả không bị bỏ nhầm), trùng tên sau khi bỏ hậu tố → lỗi liệt kê Mã CBVC, cột Mã CBVC ưu tiên + mã không tồn tại, dòng rỗng, loại hình lạ; tiêm lỗi giữa commit → DB y nguyên; lịch sử nhập hiện "NHAP TT".
  Ghi chú thực hiện: thêm `import/nhaptt-reader.ts` (tìm dòng tiêu đề trong 10 dòng đầu, tiêu đề lặp lấy lần đầu, ô công thức lấy `result`, bỏ dòng mã kỹ thuật của tệp lỗi để tệp lỗi tải lên lại được); `service.ts` chọn bộ đọc/bộ xử lý theo `trainingType=NHAP_TT`, lịch sử hiện "NHAP TT"; `routes.ts`, `jobs.ts` không cần sửa. Phạm vi trống/"Chưa xác định" ghi chưa có phạm vi (không tự đặt Trong nước; cảnh báo số dòng); trình độ không khớp mục Loại bằng chỉ cảnh báo; câu "N lớp cần xác nhận hoàn thành" nằm ở cảnh báo của bước kiểm tra/chi tiết phiên (kết quả commit giữ nguyên dạng đếm). Test `tests/import-nhaptt.test.ts`.

- [x] **EX-B11 — Tài liệu quản trị**
  Phụ thuộc: EX-B02..EX-B10 | Agent: coder | File: `docs/ADMIN-GUIDE.md` (mục "Báo cáo đào tạo": cấu hình, quy tắc tính, nhập NHAP TT)
  Xong khi: mỗi quy tắc §3.2 và Q1–Q7 có 1 câu giải thích cho người không chuyên, gồm "số liệu theo hồ sơ hiện tại — nên lưu tệp đã gửi Sở".
  Ghi chú thực hiện: `ADMIN-GUIDE.md` mục 15 (15.1 quy tắc lượt, 15.2 cấu hình, 15.3 kiểm tra, 15.4 biểu BNV, 15.7 NHAP TT, 15.8 khác biệt với Excel, 15.9 quyết định mục 10, 15.10 Q1–Q7); mục 14.2 thêm câu trỏ sang 15.2. Mục 15 ghi rõ màn hình do giai đoạn frontend bổ sung.

### 4.2 Giai đoạn 2 — [UI-DESIGN] (ui-ux-designer → `docs/UI-SPEC.md` mục 25–26; song song giai đoạn 1)

- [x] **EX-U01 — Form lớp và tra cứu**: UI-SPEC §25 — nhóm "Phạm vi & kinh phí" (Phạm vi, Nội dung BD nước ngoài chỉ hiện khi Nước ngoài, Kinh phí NSNN/nguồn khác, Ghi chú), chế độ chọn nhiều nhân sự, bộ lọc mới + chip.
  Đầu vào: §2.4 EX-US1/3/4, UI-SPEC §22 | Xong khi: có bố cục, trạng thái lỗi/rỗng/đang tải, microcopy, ánh xạ API.
  Ghi chú thực hiện: đã viết UI-SPEC §25 (form lớp, nhiều người, bộ lọc) và §26 (Báo cáo năm, Thống kê theo lớp, Cấu hình, NHAP TT). Điểm mở: §25.9 E1–E7, §26.12 R1–R12; lệch với code thật X12–X18.
- [x] **EX-U02 — Báo cáo, thống kê, cấu hình, nhập NHAP TT**: UI-SPEC §26 — trang "Báo cáo năm" (chọn năm; 4 tab: Biểu BNV (xem trước, nhãn trạng thái, xuất chính thức/nháp, chú thích GA8), Danh sách BD, Danh sách đào tạo CM, Kiểm tra dữ liệu (nhóm theo lý do, mở lớp/hồ sơ để sửa)); trang "Thống kê theo lớp"; trang ADMIN cấu hình (3 bảng: loại hình → nhóm; CDNN → hạng/nhóm/đánh dấu; loại NV/dân tộc); bước nhập NHAP TT trên `/import` (cột "Khớp với: Mã CBVC — họ tên — ngày sinh", nhãn "suy từ tên lớp").
  Đầu vào: §2.4 EX-US2/5/6/7/8/9, UI-SPEC §23 | Xong khi: như EX-U01; bảng BNV 12 cột đọc được ở 1280 px (cuộn ngang, cột tên dòng cố định).

### 4.3 Giai đoạn 3 — [FRONTEND] (1 PR, sau EX-U01/U02 và API tương ứng)

- [x] **EX-F01 — API client + kiểu**: `frontend/src/api/training.ts` (trường mới, bulk, tham số lọc), `frontend/src/api/trainingReports.ts`. Phụ thuộc: EX-B02, EX-B03. Xong khi: test kiểu/hook xanh.
  Ghi chú thực hiện: `api/training.ts` thêm `scope`, `foreignContent`, `costOther`, `note` (lớp), `scope`/`costOther`/`note`/`positionName`/`professionalTitleName`/`employeeTypeName` (dòng danh sách), 6 tham số lọc mới, `createCoursesBulk`, hằng `FOREIGN_CONTENT_LABELS`; `api/trainingReports.ts` mới (bnv, check, classes, lists, config, xuất, hook `refetchOnWindowFocus`, `invalidateReports`). Kiểu `CheckRow` theo API thật: lý do là chuỗi, chưa có `employeeId`/`reasonCodes` (X14). Test `training.test.ts`, `trainingReports.test.tsx`.
- [x] **EX-F02 — Form lớp: trường mới**: `TrainingFormDrawer.tsx` (+ test). Phụ thuộc: EX-F01, EX-U01. Xong khi: Nội dung BD nước ngoài ẩn/hiện theo phạm vi; lỗi 400 hiện đúng ô; mặc định "Trong nước" khi thêm mới.
  Ghi chú thực hiện: khối mới `ScopeCostSection.tsx` (Phạm vi & kinh phí, đặt sau "Thông tin lớp"); ô "Kinh phí" đổi nhãn "Kinh phí NSNN (VND)"; ô nội dung nước ngoài chỉ render khi Nước ngoài, giữ giá trị khi tạm đổi sang Trong nước và gửi `foreignContent: null`; lớp cũ `scope = null` hiện "Chưa xác định". Test thêm trong `TrainingFormDrawer.test.tsx`.
- [x] **EX-F03 — Thêm lớp cho nhiều người**: `EmployeePicker.tsx` (chế độ nhiều), `TrainingFormDrawer.tsx`. Phụ thuộc: EX-F02. Xong khi: chọn 3 người → 3 lớp; lỗi người thứ 2 → báo tên người, không tạo ai.
  Ghi chú thực hiện: `EmployeeMultiPicker` (trong `EmployeePicker.tsx`) + công tắc "Thêm cho nhiều người" ở `TrainingFormDrawer`; N >= 10 hỏi "Tạo N lớp?" (E1); lỗi `employeeIds.<i>` báo tên người và đánh dấu dòng; toast dùng loại info vì cần nút "Xem". Chưa làm điểm mở E5 (giữ danh sách trong sessionStorage khi hết phiên, ghi là khuyến nghị bỏ được) và E3 (dán danh sách Mã CBVC).
- [x] **EX-F04 — Bộ lọc tra cứu mới**: `TrainingFilters.tsx`, `trainingParams.ts`, `TrainingListPage.tsx`. Phụ thuộc: EX-F01, EX-B09. Xong khi: bộ lọc lên URL, chip xóa được, xuất theo bộ lọc.
  Ghi chú thực hiện: "Năm bắt đầu" ở hàng nhanh; Phạm vi, Kinh phí tối thiểu (commit khi rời ô/Enter), Chức danh, Loại nhân viên, Quy hoạch trong panel nâng cao; chip "Bỏ điều kiện …" (giữ cách đặt tên chip cũ thay vì "Bỏ lọc"); dòng tóm tắt "Tổng kinh phí NSNN"; bảng thêm huy hiệu "Nước ngoài", "+ nguồn khác", icon ghi chú, không thêm cột.
- [x] **EX-F05 — Trang Thống kê theo lớp**: `pages/training-reports/ClassStatsPage.tsx`. Phụ thuộc: EX-B07, EX-U02. Xong khi: chọn năm/loại hình, dòng tổng, xuất Excel, trạng thái rỗng.
  Ghi chú thực hiện: `ClassStatsPage.tsx` + `reportCommon.tsx` (năm báo cáo `?year=`, `YearSelect`, `ReportNote`, `useExporter`, dùng chung F06). Đã thêm route `/training/classes` vào `router.tsx` để test chạy qua `renderApp` (mục menu để EX-F09). Phân trang/sắp xếp phía client; dòng tổng lấy `totals` của máy chủ. Test `ClassStatsPage.test.tsx`.
- [x] **EX-F06 — Trang Báo cáo năm**: `pages/training-reports/YearReportPage.tsx`, `BnvTable.tsx`, `CheckTab.tsx`, `ListsTab.tsx`. Phụ thuộc: EX-B05, EX-B06, EX-B08, EX-U02. Xong khi: `INCOMPLETE` → "Xuất chính thức" bị khóa kèm lý do, "Xuất bản nháp" dùng được; bấm lượt thiếu mở đúng lớp (lý do thuộc lớp) hoặc hồ sơ nhân sự (lý do thuộc hồ sơ).
  Ghi chú thực hiện: `YearReportPage.tsx`, `BnvTab.tsx`, `BnvTable.tsx`, `CheckTab.tsx`, `ListsTab.tsx`, `reasonFixes.ts` (bảng lý do chuỗi → cách sửa, có test đối chiếu `REASON`/`WARNING` của `facts.ts`; vì API thật chưa trả `reasonCodes`/`employeeId` nên "Mở hồ sơ" dùng `/employees/code/<Mã CBVC>`). Route `/training/reports` thêm ở `router.tsx` (mục menu để EX-F09). Trạng thái API `OK`/`INCOMPLETE` hiển thị bằng nhãn tiếng Việt. Badge số lượt thiếu trên tab "Kiểm tra dữ liệu" hiện dạng "(n)" trong nhãn tab (Tabs chưa hỗ trợ Badge). Khác spec: dòng lệch cân đối dùng title/icon, chưa có test tràn 1280 px (jsdom không đo layout).
- [x] **EX-F07 — Trang Cấu hình báo cáo đào tạo (ADMIN)**: `pages/admin/training-report-config/*`, guard route. Phụ thuộc: EX-B03, EX-U02. Xong khi: lưu được, 409 phiên bản cũ báo tải lại, USER không thấy menu và bị chặn route.
  Ghi chú thực hiện: `pages/admin/training-report-config/` (`TrainingReportConfigPage`, 3 thẻ bảng/khối, `configDraft.ts` thuần có test). Route `/admin/training-report-config` đặt trong nhóm `RequireAdmin` (USER → `/403`); mục menu để EX-F09. Một PUT cho cả trang, thứ tự mảng theo dữ liệu đã tải. `VersionConflictDialog` thêm đối tượng "cấu hình" (nút "Giữ nội dung đang nhập" thay cho "Ở lại để xem lại" của spec). Nút Lưu `aria-disabled` + title khi cổng ghi đóng. Chưa tách Select khỏi bảng ở < 1024 px (vùng bảng cuộn ngang).
- [x] **EX-F08 — Nhập NHAP TT trên /import**: `pages/import/ImportPage.tsx` (+ test `importTraining.test.tsx`). Phụ thuộc: EX-B10, EX-U02. Xong khi: chọn đối tượng mới, xem trước hiện cột "Khớp với", lỗi trùng tên liệt kê Mã CBVC, commit + hoàn tác như cũ.
  Ghi chú thực hiện: `NhapTtPreview.tsx` (bảng xem trước cột "Khớp với", nhãn "suy từ tên lớp", `WarningsBlock` gập khi > 5 cảnh báo, phần kết quả "N lớp cần xác nhận hoàn thành"), sửa `ImportPage/ImportResult/ImportOutcome/importErrors`. Khác spec: xem trước backend không gửi `values.fullName` nên cột "Họ và tên trong tệp" chỉ hiện được khi dòng lỗi (lấy từ danh sách lỗi), còn lại "—" (đề xuất backend gửi thêm). Không có nút "hoàn tác": chỉ ghi chú khôi phục bản sao lưu bằng restore.cmd. Test trong `importTraining.test.tsx`.
- [x] **EX-F09 — Menu + router**: `navConfig.ts`, `router.tsx`. Phụ thuộc: EX-F05..F07. Xong khi: 2 mục mới trong phân hệ Đào tạo, 1 mục Quản trị (ADMIN).
  Ghi chú thực hiện: `components/layout/navConfig.ts` (phân hệ Đào tạo: 'Thống kê theo lớp' icon Layers, 'Báo cáo năm' icon FileChartColumn; '/training' thêm `end: true`; Quản trị: 'Cấu hình báo cáo đào tạo' ngay sau 'Liên kết đào tạo'). Route đã thêm ở F05-F07 nên `router.tsx` không đổi thêm. Cập nhật số liên kết trong `Sidebar.test.tsx` và thêm test đúng một `aria-current`, USER không thấy mục Quản trị.

### 4.4 Giai đoạn 4 — [KIỂM THỬ] (tester → `docs/REVIEW.md`)

- [ ] **EX-T01 — Đối chiếu số liệu với Excel**: tester nhập tập tổng hợp của EX-B06 vào bản sao tệp Excel gốc (nếu có LibreOffice để tính lại) và so từng ô biểu BNV; không có thì so với `bnv-expected.json` và ghi rõ giới hạn. Nghiệm thu cuối do **Thuyen**: nhập tệp NHAP TT thật, so biểu BNV với biểu Excel (chênh lệch chỉ được phép ở ô dân tộc do Q7 và ô nhóm tuổi nếu Excel tính tuổi khác — theo EX-B00 mục 6).
- [ ] **EX-T02 — E2E**: thêm lớp nhiều người → thống kê lớp → kiểm tra thiếu → sửa → xuất BNV chính thức; nhập NHAP TT fixture → hoàn tác.
- [ ] **EX-T03 — Hiệu năng + quyền**: `seed:large` + 30.000 lớp: BNV ≤ 2 s, xuất ≤ 3 s, danh sách p95 ≤ 300 ms; USER gọi PUT config → 403; chưa đăng nhập → 401; cổng ghi đóng → 503.
- [ ] **EX-T04 — Hồi quy + REVIEW**: toàn bộ test cũ xanh (liên kết hồ sơ, rà soát quy hoạch, nhập Excel theo biểu mẫu cũ); ghi `docs/REVIEW.md`; Critical/High → vòng sửa theo CLAUDE.md (tối đa 3 vòng/bug).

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
Tổng: 12 task backend, 2 thiết kế, 9 frontend, 4 kiểm thử (27 task).

### 4.6 Ánh xạ story → task
| Story | Task |
|---|---|
| EX-US1 | EX-B01, EX-B02, EX-F02 |
| EX-US2 | EX-B01, EX-B03, EX-F07 |
| EX-US3 | EX-B02, EX-F03 |
| EX-US4 | EX-B09, EX-F04 |
| EX-US5 | EX-B07, EX-F05 |
| EX-US6 | EX-B08, EX-F06 |
| EX-US7 | EX-B04, EX-B05, EX-F06 |
| EX-US8 | EX-B00, EX-B04, EX-B06, EX-F06, EX-T01 |
| EX-US9 | EX-B00, EX-B10, EX-F08 |
| EX-US10 | EX-B03, EX-F07, EX-T03 |

---

## 5. Test chính
1. **Đúng số liệu BNV** trên tập tổng hợp ≥ 40 lượt (mỗi dòng, mỗi cột ≥ 1 lượt; NLĐ bị loại; QL không vào hạng; ranh giới tuổi theo 31/12; dân tộc khác Kinh; Chứng chỉ quản lý vào dòng "Theo vị trí việc làm").
2. **Cân đối**: dữ liệu ngẫu nhiên 3.000 lượt, mọi phép `balance` khớp.
3. **Hồ sơ hiện tại**: đổi chức vụ/CDNN của NV001 sau khi tạo lớp → biểu 2026 đổi theo giá trị mới; xuất biểu 2026 vào năm 2027 → nhóm tuổi không đổi.
4. **Chặn/nháp**: 1 lượt thiếu phạm vi → `bnv/export` 409, `draft=1` 200 có dòng đỏ.
5. **NHAP TT**: bỏ hậu tố năm, trùng tên sau bỏ hậu tố → lỗi liệt kê Mã CBVC, cột Mã CBVC, loại hình lạ, dòng rỗng, hoàn tác.
6. **Hồi quy** liên kết hồ sơ và rà soát tiêu chuẩn Quy hoạch không đổi.

## 6. Rủi ro
| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Hiểu sai dòng/cột biểu BNV vì planner chưa đọc trực tiếp từng ô | Cao | EX-B00 chép nguyên văn từ tệp gốc trước khi code; Thuyen duyệt `MAU-BNV-0208b.md`; nghiệm thu EX-T01 bằng dữ liệu thật |
| Biểu năm cũ đổi số khi hồ sơ nhân sự đổi (Q1 = P2) | Trung bình | Chấp nhận theo quyết định; chú thích GA8 trên mọi tệp xuất; ADMIN-GUIDE khuyên lưu tệp đã gửi Sở |
| Cấu hình hạng/nhóm CDNN chưa đủ → biểu bị chặn hàng loạt | Trung bình | GA6 điền sẵn theo tên; trang kiểm tra nhóm lý do "CDNN chưa có hạng: N lượt" kèm tên CDNN |
| Bỏ hậu tố năm làm tăng số dòng trùng tên khi nhập NHAP TT | Trung bình | Không tự đoán; lỗi liệt kê Mã CBVC; hướng dẫn thêm cột Mã CBVC; xem trước hiện "Khớp với" |
| Lớp chuyển đổi cũ không có ngày bắt đầu bị bỏ khỏi báo cáo | Thấp | GA1: cảnh báo số lớp tạo trong năm chưa có ngày |
| Bộ Nội vụ đổi mẫu biểu | Thấp | Biểu khai báo dạng dữ liệu (§3.3), sửa 1 tệp |
| Xung đột tệp với việc đang làm ở `training/*`, `import/*` | Thấp | Một PR mỗi giai đoạn; chạy lại toàn bộ test PDT |
