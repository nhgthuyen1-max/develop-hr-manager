# Kế hoạch tính năng — Danh mục tùy biến (danh mục động, trường thông tin, liên kết, nhập Excel)

> Phiên bản 1.0 — 2026-12-05 — Người lập: planner. Trạng thái: **chờ Thuyen duyệt kế hoạch** (các quyết định Q1–Q8 đã được Thuyen duyệt theo phương án ★ trong `/mnt/project-files/hr-manager/analysis/danh-muc-tuy-bien.md`).
> Bổ sung cho `docs/PLAN.md` (v3.2) và `docs/PLAN-QUY-HOACH.md` (v1.2), **không thay thế**. Quy ước chung (API, lỗi, audit, xóa 2 bước, cổng ghi, CSRF, ADMIN/USER, nhập Excel an toàn) theo PLAN.md mục 4–5. Task đánh số riêng `DM-B..` (backend), `DM-U..` (thiết kế), `DM-F..` (frontend).
> Kế hoạch này **thay đổi 3 điểm** của PLAN.md: (1) mục 2.2 "nhập danh mục qua Excel" → nay trong phạm vi (DM-US7); (2) US-07 "Danh mục riêng của chức năng" → gộp vào hệ thống danh mục động (DM-US6); (3) US-03/US-07 "xóa mục đang dùng → xóa mềm, hiện (đã xóa)" → nay **chặn xóa**, gợi ý ẩn (Q1, xem điểm mở P1).
> **Phụ thuộc PR #12** (nhánh `origin/claude/project-thread-8oh9f2`, chưa merge): xem mục 9 — mọi task backend bắt đầu sau khi PR #12 đã merge vào `main`.

---

## 0. Quyết định & điểm mở

### 0.1 Quyết định đã chốt (Thuyen duyệt ★)

| # | Chủ đề | Quyết định |
|---|--------|-----------|
| **Q1** | Xóa danh mục / mục đang được dùng | **Chặn xóa** danh mục nếu còn trường (của danh mục khác hoặc của chức năng) liên kết tới, hoặc biểu ghi của nó đang được nhân sự/bản ghi dùng; thông báo rõ **nơi dùng**. Có thể **ẩn** thay vì xóa. Xóa vẫn 2 bước + Thùng rác như hiện nay. **Danh mục hệ thống** (15 loại có sẵn, gắn cột nhân sự) **không xóa được, không ẩn được**, chỉ sửa tên/mô tả/thứ tự và thêm trường. |
| **Q2** | Kiểu trường của danh mục | Văn bản, số, ngày, đánh dấu (có/không), **liên kết danh mục**. Không có tệp đính kèm, không có danh sách lựa chọn cố định. (Bổ sung kỹ thuật: kiểu **"Thông tin theo liên kết"** chỉ đọc — phục vụ Q4.) |
| **Q3** | Trường liên kết lưu gì | Lưu **id biểu ghi** của danh mục đích. Có thể chọn thêm **trường hiển thị** của danh mục đích (mặc định: Tên). Ví dụ lương **tách 2 danh mục**: "Xếp loại lương" (A1, A2.1…) và "Bậc lương" (liên kết Xếp loại + Bậc + Hệ số). |
| **Q4** | Lọc phụ thuộc | Có ngay giai đoạn này: ô chọn **phụ thuộc** (Bậc lương lọc theo Xếp loại đã chọn) và **hệ số hiển thị chỉ đọc** theo bậc đã chọn. |
| **Q5** | Danh mục mới dùng ở đâu | Làm nguồn cho trường: trong danh mục khác, trong "Chức năng" (tab hồ sơ động). **Không thêm cột cứng** vào bảng `employees`. |
| **Q6** | Nhập Excel | **Mỗi danh mục 1 tệp**: chọn danh mục → tải mẫu (cột **Mã**, **Tên**) → tải lên → **xem trước** → xác nhận (có **sao lưu trước**, **hoàn tác khi lỗi**, **chỉ `.xlsx`** — như nhập hiện có). **Trùng mã → bỏ qua** (báo trong kết quả). Mã/Tên rỗng → lỗi dòng. Trường khác để trống. Trường của danh mục **không có "bắt buộc"**. |
| **Q7** | Dữ liệu cũ | Tự chuyển **15 loại cố định** + **mọi danh mục riêng của chức năng** sang hệ thống mới khi nâng cấp (có sao lưu trước, hoàn tác khi lỗi), giữ nguyên dữ liệu, cột `employees`, tiêu chuẩn chức vụ, nguồn tiêu chí. |
| **Q8** | Giai đoạn | Tuần tự, **mỗi giai đoạn 1 PR**: (1) Backend: danh mục động + trường + liên kết + chuyển đổi + nhập Excel; (2) Thiết kế UI/UX; (3) Frontend + kiểm thử toàn bộ. |

### 0.2 Quyết định kỹ thuật của planner (theo code hiện có)

| # | Quyết định | Lý do |
|---|-----------|-------|
| K1 | **Giữ `lookup_items` làm bảng biểu ghi chung** cho mọi danh mục (`type` = mã danh mục); thêm bảng định nghĩa `lookup_catalogs` + `lookup_catalog_fields`; giá trị trường lưu JSON ở cột mới `lookup_items.data`. | 15 cột `employees.*_id` đang `REFERENCES lookup_items(id)`, `planning_entries.position_id`, `position_standards.position_id` cũng vậy → giữ nguyên id, không phải dựng lại `employees`. API `/api/lookups/:type`, kiểu trường `lookup` + `options.lookupType` (QH-B02/B03) dùng lại được cho mọi danh mục. |
| K2 | Danh mục riêng của chức năng (`function_catalogs`, `function_catalog_items`) được **chép sang** `lookup_catalogs`/`lookup_items` (id mới), trường `catalog` đổi thành `lookup`, mọi chỗ lưu id mục cũ được **ánh xạ lại** qua bảng `catalog_item_map`. Bảng cũ **giữ nguyên, chỉ đọc** (không API) để đối chiếu/hoàn tác thủ công. | Không trộn 2 hệ id; giữ dấu vết; xóa bảng cũ để giai đoạn sau. |
| K3 | Chuyển đổi chạy **trong migration `009_dynamic_catalogs`** (1 transaction, `PRAGMA defer_foreign_keys=ON`), **sau** bản sao lưu tự động của `migrateSafely`; ghi `data_conversions.name='CATALOG_UNIFY_V1'`. Có lệnh `cli.js convert-catalogs --dry-run`. | Các bảng quy hoạch có FK `REFERENCES function_catalog_items(id)` phải dựng lại cùng lúc với ánh xạ id → không tách được khỏi migration mà vẫn giữ FK đúng (tiền lệ: 005 dựng lại `function_fields` và seed trong migration). |
| K4 | Kiểu trường mới dùng chung cho **trường danh mục** và **trường chức năng**: `lookup` (liên kết, có `displayFieldKey?`, `filter?`) và `lookup_attr` (chỉ đọc, **không lưu**, tính khi đọc). Kiểu `catalog` của chức năng **ngừng tạo mới** sau chuyển đổi (400), vẫn giữ trong CHECK của DB. | Một bộ máy kiểm tra/hiển thị cho cả hai nơi. Hệ số luôn khớp danh mục hiện hành (xem điểm mở P2). |
| K5 | Mã danh mục (`code`) **bất biến**, dạng `^[A-Z][A-Z0-9_]{1,49}$`, duy nhất **kể cả danh mục đã xóa** (UNIQUE không điều kiện). 15 mã hệ thống giữ nguyên (`POSITION`, `PROFESSIONAL_TITLE`, …). | `options.lookupType` trỏ theo mã; mã không đổi nên liên kết không vỡ. |
| K6 | Đường dẫn API mới `/api/lookup-catalogs`, `/api/lookup-fields`; biểu ghi vẫn ở `/api/lookups/:type`. | `/api/catalogs/:id`, `/api/catalog-items/:id` đang thuộc danh mục riêng của chức năng (entity `catalog`, `catalogItem`) → tránh trùng nghĩa; sau chuyển đổi các route cũ trả 410. |

### 0.3 Điểm mở cần Thuyen xem (đang dùng giả định, không chặn công việc)

| # | Câu hỏi | Giả định đang dùng |
|---|---------|--------------------|
| **P1** | Q1 nói "chặn xóa danh mục đang dùng". Với **từng biểu ghi** (vd mục "A1" đang được 3 bậc lương dùng) cũng chặn? Hiện nay (US-03/US-07) xóa mục đang dùng vẫn được, hồ sơ hiện "(đã xóa)". | **Chặn** (409 kèm nơi dùng, gợi ý "Ẩn"). Áp cho mọi danh mục kể cả 15 loại hệ thống. Mục đã xóa từ trước vẫn hiển thị "(đã xóa)" như cũ. |
| **P2** | "Hệ số" hiển thị theo bậc là **giá trị hiện hành** của danh mục (đổi hệ số trong danh mục → mọi bản ghi cũ hiện hệ số mới) hay cần **chốt hệ số tại thời điểm nhập** (lịch sử lương)? | **Hiện hành, không lưu** (đúng "hiển thị chỉ đọc" của Q4). Nếu cần lịch sử: tạo thêm trường số "Hệ số (đã chốt)" nhập tay — làm sau. |
| **P3** | Có seed sẵn 2 danh mục "Xếp loại lương", "Bậc lương" cho bản cài thật không? | **Không** (dữ liệu hệ số thay đổi theo quy định — ADMIN tự nhập bằng Excel + nhập tay). Chỉ có trong dữ liệu mẫu `seed:demo` và E2E. |
| **P4** | Bản đóng gói Windows sau giai đoạn 1 (chỉ backend) sẽ chạy chuyển đổi ngay; giao diện cũ vẫn dùng được nhưng **chưa sửa được trường/giá trị mới**, tab "Danh mục" riêng của chức năng biến mất, màn hình Nguồn tiêu chí chưa chọn được trường mới (cấu hình cũ vẫn chạy). Thuyen có cài bản giai đoạn 1 lên máy thật không? | **Không khuyến nghị cài lên máy thật** trước khi xong giai đoạn 3; bản zip giai đoạn 1–2 chỉ để thử. |
| **P5** | Danh mục chức năng cũ trùng tên với danh mục khác (vd 2 chức năng đều có "Loại bằng", hoặc trùng tên danh mục hệ thống) đặt tên thế nào? | Tên mới = "`<tên cũ>` (`<tên chức năng>`)"; vẫn trùng → thêm " 2", " 3". ADMIN đổi tên được sau. Mã sinh theo 5.2. |
| **P6** | Danh mục đích của trường liên kết có được là **chính nó** (vd "Khoa cha" trong danh mục "Chuyên khoa")? | Có; một biểu ghi không được liên kết tới chính nó (400). |

Không còn câu hỏi chặn việc lập task.

---

## 1. Yêu cầu

### 1.1 Mục tiêu
ADMIN tự tạo danh mục mới (vd "Xếp loại lương", "Bậc lương"), tự thêm trường thông tin (văn bản/số/ngày/có-không/liên kết danh mục khác), nhập biểu ghi bằng Excel (Mã, Tên) và dùng danh mục đó làm nguồn chọn trong danh mục khác và trong các tab chức năng — **không cần lập trình viên, không khởi động lại dịch vụ**. Thành công khi: dựng xong ví dụ lương (2 danh mục + trường "Xếp loại lương" trong CDNN + chức năng có Xếp loại → Bậc lọc theo xếp loại → Hệ số tự hiện) trong ≤ 15 phút trên giao diện; dữ liệu cũ (15 loại + danh mục chức năng) chuyển sang mà mọi hồ sơ, bản ghi, tiêu chuẩn chức vụ, kết quả rà soát **giống hệt** trước nâng cấp.

### 1.2 Trong phạm vi
1. Bảng định nghĩa danh mục động; 15 loại cố định thành **danh mục hệ thống**; CRUD danh mục (ADMIN).
2. Trường thông tin của danh mục (5 kiểu Q2 + "Thông tin theo liên kết" chỉ đọc); trường hiển thị; lọc phụ thuộc.
3. Giá trị trường trên biểu ghi; hiển thị tên liên kết, "(đã ẩn)"/"(đã xóa)".
4. Trường chức năng kiểu `lookup` chọn **mọi** danh mục, có trường hiển thị, lọc phụ thuộc; kiểu mới `lookup_attr` (hệ số chỉ đọc) — form, bảng, xem, xuất Excel, nhập Excel (kiểm tra phụ thuộc).
5. Chuyển đổi dữ liệu cũ (Q7), lệnh dry-run, trạng thái ở `/admin/system`.
6. Quy tắc xóa/ẩn/chặn + Thùng rác + xóa vĩnh viễn (khung của PR #12).
7. Nhập Excel biểu ghi theo từng danh mục (Q6).
8. Trang quản trị "Danh mục" mới; sửa màn hình thiết kế chức năng, Nguồn tiêu chí; ADMIN-GUIDE.

### 1.3 Ngoài phạm vi
- Thêm cột/trường vào **thông tin chung** `employees` (Q5); Đơn vị, Khoa/phòng (vẫn bảng riêng, không thêm trường).
- Trường tệp, danh sách lựa chọn cố định, trường "bắt buộc" trong danh mục; công thức/tính toán; chuỗi "thông tin theo liên kết" nhiều cấp (A→B→C hiển thị trực tiếp).
- Chốt giá trị hệ số theo thời điểm (P2); lịch sử thay đổi danh mục theo hiệu lực ngày.
- Nhập Excel các trường khác ngoài Mã/Tên; cập nhật/ghi đè biểu ghi qua Excel; 1 tệp cho nhiều danh mục (Q6-B).
- Đổi mã danh mục, đổi mã biểu ghi; đổi kiểu trường đã có dữ liệu (vẫn 409); đổi danh mục đích của trường liên kết đã có dữ liệu (409).
- Xóa bảng `function_catalogs`/`function_catalog_items` cũ (giai đoạn sau); phân quyền theo danh mục.

### 1.4 User stories & tiêu chí nghiệm thu

Dữ liệu mẫu dùng xuyên suốt: danh mục **XEP_LOAI_LUONG** "Xếp loại lương" (biểu ghi `A1` "Viên chức loại A1", `A2.1` "Viên chức loại A2, nhóm 1"); **BAC_LUONG** "Bậc lương" có trường `xep_loai` (liên kết → XEP_LOAI_LUONG), `bac` (số nguyên 1–20), `he_so` (số thập phân 0–20); biểu ghi `A1-1` {A1, 1, 2,34}, `A1-2` {A1, 2, 2,67}, `A2.1-1` {A2.1, 1, 4,40}.

**DM-US1 Quản lý danh mục.** Là ADMIN, tôi muốn tạo/sửa/ẩn/xóa danh mục để tự mở rộng dữ liệu tham chiếu.
- `POST /api/lookup-catalogs {name:"Xếp loại lương"}` → 201 `{id, code:"XEP_LOAI_LUONG", name, isSystem:false, origin:"CUSTOM", isActive:true, version:1}`; gửi kèm `code:"xll"` → lưu `XLL` (in hoa); mã sai mẫu → 400 `code`; tên/mã trùng (tên so không dấu, không phân biệt hoa/thường; mã kể cả danh mục đã xóa) → 409 kèm gợi ý Thùng rác; thiếu tên/> 100 ký tự → 400; quá 200 danh mục → 409.
- `PATCH /api/lookup-catalogs/:id {name, description, sortOrder, isActive, version}` → 200; `version` cũ → 409 `VERSION_CONFLICT`; gửi `code` → 400 "Không đổi được mã danh mục".
- Danh mục hệ thống `PROFESSIONAL_TITLE`: đổi tên → 200 (nhãn trên form hồ sơ đổi theo); `isActive:false` → 409 "Danh mục hệ thống, không ẩn được"; xóa bước 1 → 409 "Danh mục hệ thống, không xóa được".
- Ẩn danh mục: không xuất hiện trong danh sách chọn nguồn khi tạo/sửa trường; trường đang trỏ tới vẫn hoạt động, biểu ghi vẫn chọn được.
- `GET /api/lookup-catalogs` → mọi danh mục chưa xóa kèm `itemCount`, `fieldCount`, `isSystem`, `origin` (`SYSTEM|FUNCTION|CUSTOM`), `originFunction?`; `GET /api/lookups/types` trả mọi danh mục hoạt động (`type`=mã, `label`=tên), 15 loại hệ thống đứng đầu theo thứ tự cũ.
- USER gọi ghi → 403; GET → 200; chưa đăng nhập → 401; thiếu CSRF → 403; đang nhập Excel → 503 `IMPORT_IN_PROGRESS`.

**DM-US2 Trường thông tin của danh mục.** Là ADMIN, tôi muốn thêm trường cho danh mục (kể cả danh mục hệ thống).
- `POST /api/lookup-catalogs/:id/fields {label:"Xếp loại", type:"lookup", options:{lookupType:"XEP_LOAI_LUONG"}}` → 201, `key:"xep_loai"` (sinh từ nhãn, không đổi). `type:"number", options:{integer:true,min:1,max:20}` → 201. Kiểu `file`/`catalog`/lạ → 400; `lookupType` không tồn tại/đã xóa/đang ẩn (khi tạo hoặc đổi) → 400; > 20 trường/danh mục → 409; key dành riêng (`id`, `code`, `name`, `sort_order`, `is_active`, `rank_level`, `data`) → 400.
- `PROFESSIONAL_TITLE` thêm trường "Xếp loại lương" (`lookup` → XEP_LOAI_LUONG) → 201.
- Trường hiển thị: `options.displayFieldKey` ∈ {`code`, `name`, key trường `text|number|date` của danh mục đích}; sai → 400. Mặc định `name`.
- Lọc phụ thuộc: `options.filter = {sourceFieldKey, targetFieldKey}` — `sourceFieldKey` là trường `lookup` khác **trong cùng danh mục/chức năng**, `targetFieldKey` là trường `lookup` của danh mục đích trỏ **cùng danh mục** với nguồn; sai → 400; tạo vòng phụ thuộc (A lọc theo B, B lọc theo A) → 400.
- `lookup_attr` (chỉ đọc): `options = {sourceFieldKey (trường lookup cùng nơi), targetFieldKey (code|name|text|number|date|checkbox|lookup của danh mục đích, không phải lookup_attr)}`; sai → 400.
- Đổi kiểu, đổi `lookupType` khi trường đã có giá trị → 409 "Hãy tạo trường mới". Sửa nhãn/thứ tự/hiện ở bảng/trường hiển thị/lọc → 200.
- Xóa trường (2 bước) đang được trường khác tham chiếu (`filter`, `lookup_attr`, `displayFieldKey` — ở bất kỳ danh mục/chức năng nào) → 409 kèm danh sách; không bị tham chiếu → xóa mềm, giá trị JSON giữ nguyên, khôi phục được (key đã bị trường khác dùng → 409).

**DM-US3 Giá trị biểu ghi.** Là ADMIN, tôi muốn nhập giá trị các trường cho từng biểu ghi.
- `POST /api/lookups/BAC_LUONG {code:"A1-2", name:"A1 bậc 2", data:{xep_loai:<id A1>, bac:2, he_so:2.67}}` → 201; `GET /api/lookups/BAC_LUONG` mỗi dòng có `data`, `refs` (`{xep_loai:{id, code, name, display, isActive, deleted}}`), `attrs` (giá trị `lookup_attr`), `version`.
- Lỗi theo khóa `data.<key>` → 400: số sai/ngoài min–max/không nguyên khi `integer`; ngày không phải `YYYY-MM-DD` thật; văn bản quá độ dài (1 dòng 500, nhiều dòng 4.000); checkbox không phải boolean; liên kết không phải id số nguyên / không thuộc danh mục đích / đang ẩn hoặc đã xóa (khi đổi giá trị); trỏ chính nó; khóa lạ; gửi giá trị cho `lookup_attr` ("Trường chỉ đọc"). Giữ nguyên giá trị liên kết đã ẩn/xóa khi sửa trường khác → 200.
- Thiếu giá trị mọi trường → 201 (không có bắt buộc). `PATCH` có `version` cũ → 409; không gửi `version` → vẫn chấp nhận (tương thích giao diện cũ).
- `PATCH /api/lookups/PROFESSIONAL_TITLE/:id {data:{xep_loai_luong:<id A1>}}` → 200; hồ sơ nhân sự có CDNN đó không đổi `version`.
- Tìm `GET /api/lookups/BAC_LUONG?q=a1 bac` khớp không dấu trên mã, tên, giá trị văn bản, tên liên kết.

**DM-US4 Lọc phụ thuộc & hệ số chỉ đọc.** Là USER, tôi muốn chọn Xếp loại rồi chỉ thấy Bậc thuộc xếp loại đó và Hệ số tự hiện.
- Chức năng mẫu "Diễn biến lương" có trường `xep_loai` (`lookup` XEP_LOAI_LUONG), `bac_luong` (`lookup` BAC_LUONG, `filter {sourceFieldKey:"xep_loai", targetFieldKey:"xep_loai"}`), `he_so` (`lookup_attr {sourceFieldKey:"bac_luong", targetFieldKey:"he_so"}`).
- `GET /api/lookups/BAC_LUONG?active=true&filterField=xep_loai&filterValue=<id A1>` → đúng `A1-1`, `A1-2`. `filterField` không phải trường lookup → 400.
- Lưu bản ghi `{xep_loai:A1, bac_luong:A1-2}` → 201; GET bản ghi trả `attrs.he_so = 2.67` (không có `he_so` trong `data`). `{xep_loai:A1, bac_luong:A2.1-1}` → 400 `bac_luong` "Bậc lương không thuộc Xếp loại lương đã chọn"; `{bac_luong:A1-2}` thiếu `xep_loai` → 400 `bac_luong` "Hãy chọn Xếp loại lương trước"; gửi `he_so` → 400 "Trường chỉ đọc".
- ADMIN sửa `he_so` của `A1-2` thành 2,70 → bảng bản ghi, trang xem, xuất Excel hiện 2,7 (P2). Biểu ghi `A1-2` đã ẩn → vẫn hiện hệ số kèm "(đã ẩn)" ở bậc.
- Form: đổi Xếp loại → ô Bậc bị xóa nếu không còn khớp; Xếp loại trống → ô Bậc khóa kèm gợi ý; Hệ số là ô chỉ đọc, cập nhật ngay khi đổi Bậc (≤ 300 ms, không gọi thêm API nếu đã có dữ liệu bậc).
- Cùng cơ chế áp cho trường trong danh mục (vd danh mục khác có Xếp loại + Bậc + Hệ số chỉ đọc).

**DM-US5 Dùng danh mục làm nguồn ở chức năng.** Là ADMIN, tôi muốn trường chức năng chọn từ bất kỳ danh mục nào.
- `POST /api/functions/:id/fields {type:"lookup", options:{lookupType:"BAC_LUONG", displayFieldKey:"name"}}` → 201; `lookupType` của danh mục do ADMIN tạo được chấp nhận; danh mục ẩn/xóa/không tồn tại → 400. Sau chuyển đổi: `type:"catalog"` → 400 "Kiểu Danh mục riêng đã gộp vào Danh mục — hãy chọn kiểu Danh mục".
- `lookup_attr` không được `required`, không được `filterable` (400), không có trong `search_text`, chỉ mục lọc, thống kê, biểu mẫu nhập; có trong bảng (nếu `showInList`), trang xem, xuất Excel (cột giá trị hiện hành).
- Tìm "inRecords", lọc `ff.`, thống kê, xuất Excel của trường `lookup` hoạt động với danh mục mới như với 15 loại (QH-US2). Không có API thêm cột vào `employees`.

**DM-US6 Chuyển đổi dữ liệu cũ.** Là ADMIN, tôi muốn nâng cấp mà không mất dữ liệu.
- Given DB `seed:demo` cũ When khởi động bản mới → có bản sao lưu trước nâng cấp; `lookup_catalogs` có 15 danh mục hệ thống (`is_system=1`, `employee_column` đúng `LOOKUP_EMPLOYEE_FIELDS`) với id biểu ghi **không đổi** (đếm `lookup_items` của 15 loại trước/sau bằng nhau, `employees.*_id` không đổi).
- Mỗi danh mục riêng của chức năng (kể cả đã xóa mềm) → 1 danh mục `origin='FUNCTION'` (mã theo 5.2, tên theo P5, `deleted_at` giữ nguyên); mỗi mục → 1 biểu ghi (mã, tên, thứ tự, ẩn/hiện, xóa mềm, người tạo/sửa giữ nguyên) + 1 dòng `catalog_item_map`; trường `catalog` (kể cả đã xóa) → `lookup` với `options={"lookupType":"<mã mới>"}`, giữ `required/filterable/show_in_list/sort_order`.
- Mọi bản ghi chức năng (kể cả đã xóa mềm) có giá trị ở trường đó được đổi sang id mới; `version`, `updated_by`, `updated_at` không đổi; `record_filter_values` của trường đó dựng lại; `search_text` không đổi (tên giữ nguyên).
- `criteria_item_ranks`, `position_standards.min_pro_item_id/min_political_item_id`, `position_standard_certs`, `criteria_sources.field_map.excludedTypeItemIds` và **mọi cột/bảng PR #12 tham chiếu mục danh mục chức năng** được ánh xạ sang id mới; FK trỏ `lookup_items(id)`; `PRAGMA foreign_key_check` rỗng.
- **Kết quả rà soát tiêu chuẩn quy hoạch, danh sách lọc `ff.`, thống kê theo trường danh mục trước/sau nâng cấp giống hệt** (test so sánh JSON trên `seed:demo`).
- `data_conversions` có `CATALOG_UNIFY_V1 = DONE` + thống kê (số danh mục, mục, trường, bản ghi đổi, giá trị mồ côi); 1 audit tóm tắt entity `dataConversion`. Bảng cũ còn nguyên.
- Khởi động lần 2 → không chạy lại. Lỗi giữa chừng (test tiêm lỗi) → ROLLBACK toàn bộ migration, DB y như trước, log `error`, có hướng dẫn khôi phục bằng bản sao lưu. Cài mới → `NOT_NEEDED`, seed tạo danh mục thẳng vào hệ thống mới.
- Giá trị bản ghi trỏ id mục không có trong danh mục của trường (dữ liệu hỏng) → giữ nguyên số cũ, đếm vào `orphanValues`, hiển thị "(không rõ)" — không làm hỏng chuyển đổi.
- `node backend/dist/cli.js convert-catalogs --dry-run` trên DB cũ → in danh sách danh mục sẽ tạo (mã, tên, số mục), tên bị đổi do trùng, số bản ghi sẽ đổi, mã mục trùng khác hoa/thường, giá trị mồ côi; không ghi DB.

**DM-US7 Nhập Excel biểu ghi.** Là ADMIN, tôi muốn nhập hàng loạt biểu ghi (Mã, Tên) cho một danh mục.
- `GET /api/imports/templates/catalogs/:catalogId` → `mau-nhap-danh-muc-<mã thường>-YYYYMMDD.xlsx`; sheet "Dữ liệu" đúng 2 cột "Mã *" (`code`, định dạng Text), "Tên *" (`name`); sheet "Hướng dẫn" (Mã ≤ 50, Tên ≤ 200, trùng mã bị bỏ qua, các trường khác nhập tay sau); `_meta` có mã danh mục. Danh mục đã xóa → 404.
- `POST /api/imports/validate {target:"catalog", catalogId}` + tệp → 200 xem trước `{totalRows, validRows, errorRows, duplicateRows, preview, errors}`, không ghi gì. Lỗi dòng: Mã/Tên trống, quá độ dài. **Trùng** (bỏ qua, đếm `duplicateRows`, ghi lý do trong preview/tệp lỗi): mã đã có trong danh mục (không phân biệt hoa/thường, trim; mã của biểu ghi đã xóa → "Mã đã có (đã xóa — khôi phục từ Thùng rác)"), mã lặp lại trong tệp (dòng sau bị bỏ qua).
- Tệp không phải `.xlsx` → 415; tệp sai biểu mẫu (của chức năng/hồ sơ/danh mục khác — so `_meta`), cột lạ, > 10.000 dòng, 0 dòng → 400 như US-18.
- `POST /api/imports/:id/commit` → sao lưu trước, khóa ghi, ghi biểu ghi mới (`is_active=1`, `data='{}'`, `sort_order` = lớn nhất hiện có + 10 × thứ tự dòng), audit `CREATE` entity `lookup` có `import_job_id` + 1 audit `IMPORT`; trả `{created, skipped, backupId}`. Lỗi lúc ghi (test tiêm lỗi dòng 500/1.000) → hoàn tác y nguyên, 409/500 `IMPORT_ROLLED_BACK` như US-19.
- `mode` khác `CREATE` hoặc `duplicatePolicy=ALLOW` với `target=catalog` → 400. USER → 403 (cả tải mẫu, kiểm tra, xác nhận). Lịch sử nhập lọc được `target=catalog`, hiện tên danh mục.
- Hiệu năng: 10.000 dòng kiểm tra ≤ 15 s, ghi ≤ 10 s.

**DM-US8 Xóa, ẩn, Thùng rác.** Là ADMIN, tôi muốn hệ thống chặn xóa thứ đang dùng và cho biết dùng ở đâu.
- Xóa danh mục XEP_LOAI_LUONG khi BAC_LUONG.`xep_loai` và PROFESSIONAL_TITLE.`xep_loai_luong` trỏ tới → `POST /api/delete-requests` → 409 `CATALOG_IN_USE` `details.usages = [{kind:"catalogField", catalog:"Bậc lương", field:"Xếp loại"}, {kind:"catalogField", catalog:"Chức danh nghề nghiệp", field:"Xếp loại lương"}]` (tối đa 20 dòng + `more`); trường của chức năng trỏ tới, nguồn tiêu chí quy hoạch cũng được liệt kê. Không còn nơi dùng → 2 bước, xóa mềm danh mục (biểu ghi đi theo, không hiện ở đâu), khôi phục được.
- Xóa biểu ghi `A1` (P1) khi đang dùng → 409 `CATALOG_ITEM_IN_USE` "Đang được dùng: 2 biểu ghi Bậc lương, 1 biểu ghi Chức danh nghề nghiệp, 3 bản ghi Diễn biến lương" (+ "N hồ sơ" với danh mục hệ thống, "N mục quy hoạch/tiêu chuẩn" với chức vụ, "N tiêu chuẩn/bậc nguồn tiêu chí" với danh mục là nguồn) — gợi ý "Ẩn". Không dùng → 2 bước, xóa mềm. Mục hệ thống `KHONG` → 409 như cũ.
- Ẩn biểu ghi đang dùng → 200; nơi dùng hiện "(đã ẩn)"; không chọn được cho giá trị mới.
- Xóa vĩnh viễn (khung PR #12): danh mục chỉ được khi đã ở Thùng rác, không danh mục hệ thống, không còn trường nào (kể cả đã xóa mềm) trỏ tới và không biểu ghi nào bị tham chiếu (FK `employees`, JSON bản ghi/biểu ghi, bảng quy hoạch) → xóa cứng danh mục + trường + biểu ghi; ngược lại 409 kèm nơi dùng. Biểu ghi: tương tự. Có audit.
- Khôi phục biểu ghi khi danh mục đã xóa → 409 "Hãy khôi phục danh mục trước"; khôi phục trường trỏ danh mục đã xóa → 409.

### 1.5 Ràng buộc
- Công nghệ giữ nguyên: Node 22 + Express + Kysely + SQLite (`better-sqlite3`), zod, React + TanStack Query, `exceljs` sẵn có. Không thêm thư viện.
- Quy mô thiết kế: ≤ 200 danh mục, ≤ 20 trường/danh mục, ≤ 5.000 biểu ghi/danh mục, ≤ 50.000 biểu ghi tổng.
- Chạy offline trong LAN, 1 tiến trình Node trên Windows; đóng gói theo quy tắc CLAUDE.md sau mỗi giai đoạn (Điều phối viên làm).

---

## 2. Thiết kế dữ liệu — migration `009_dynamic_catalogs`

> PR #12 đã merge và thêm `006_cert_groups_purge`, `007_cert_from_function`, `008_standard_groups` → migration danh mục là **009** (DM-B00 đã xác nhận). Thêm vào cuối `backend/src/db/migrations/index.ts`.

| Bảng/cột | Nội dung | Ràng buộc |
|----------|----------|-----------|
| `lookup_catalogs` (mới) | `id`, `code`, `name`, `description?`, `sort_order`, `is_active`, `is_system` (0/1), `employee_column?` (chỉ hệ thống), `origin` (`SYSTEM`,`FUNCTION`,`CUSTOM`), `origin_function_id?` → `functions(id)`, `version`, audit + xóa mềm | `code` UNIQUE **không điều kiện**, CHECK mẫu mã (kiểm tra ở ứng dụng), CHECK `origin`; index `(is_active, sort_order)` |
| `lookup_catalog_fields` (mới) | `id`, `catalog_id` → `lookup_catalogs(id)`, `key`, `label`, `type`, `sort_order`, `show_in_list`, `options` JSON, audit + xóa mềm | CHECK `type IN ('text','number','date','checkbox','lookup','lookup_attr')`; UNIQUE `(catalog_id, key) WHERE deleted_at IS NULL`; index `catalog_id` |
| `lookup_items` (thêm cột) | `data TEXT NOT NULL DEFAULT '{}'`, `search_text TEXT NOT NULL DEFAULT ''`, `version INTEGER NOT NULL DEFAULT 1` | `type` = `lookup_catalogs.code` (ràng buộc ở ứng dụng + test; **không dựng lại bảng** vì `employees` FK tới); `search_text` dựng cho biểu ghi cũ = normalize(mã + tên) |
| `function_fields` (dựng lại như 005) | CHECK thêm `'lookup_attr'` (giữ `'catalog'`) | chép–xóa–tạo–chép trong transaction, `defer_foreign_keys`; test `record_filter_values.field_id` |
| `import_jobs` (dựng lại) | CHECK `target` thêm `'CATALOG'`; cột mới `catalog_id?` → `lookup_catalogs(id)` | `audit_logs.import_job_id` FK → dùng `defer_foreign_keys`; giữ nguyên id phiên |
| `catalog_item_map` (mới) | `old_item_id` PK (id `function_catalog_items`), `new_item_id` → `lookup_items(id)`, `old_catalog_id`, `new_catalog_id` | chỉ ghi khi chuyển đổi; không API ghi |
| `criteria_item_ranks`, `position_standards`, `position_standard_certs` (+ bảng PR #12 tương ứng) | dựng lại để FK `catalog_item_id`, `min_pro_item_id`, `min_political_item_id` trỏ `lookup_items(id)`; giá trị chép qua `catalog_item_map` | giữ tên cột (API `catalogItemId` không đổi tên) |
| `data_conversions` | thêm dòng `CATALOG_UNIFY_V1` | `DONE` / `NOT_NEEDED` |

**`options` theo kiểu (dùng chung cho trường danh mục và trường chức năng):**
- `text {multiline?, maxLength?}`, `number {integer?, min?, max?}`, `date {}`, `checkbox {}` — như chức năng động hiện có.
- `lookup {lookupType: <mã danh mục>, displayFieldKey?: "code"|"name"|<key>, filter?: {sourceFieldKey, targetFieldKey}}`.
- `lookup_attr {sourceFieldKey, targetFieldKey}` — không lưu giá trị; đọc = `items[data[sourceFieldKey]].data[targetFieldKey]` (hoặc `code`/`name`; nếu đích là `lookup` → tên hiển thị của biểu ghi đó).

**Giá trị:** `lookup_items.data` và `function_records.data` là JSON theo `key`; liên kết = id số nguyên của `lookup_items`. `search_text` của biểu ghi = normalize(mã, tên, văn bản, tên hiển thị liên kết).

### 2.1 Kiểm tra giá trị (module dùng chung `backend/src/modules/catalogs/values.ts`)
1. Khóa lạ / khóa của `lookup_attr` → lỗi. 2. Theo kiểu như `records/dynamic-validator.ts`. 3. Liên kết: id thuộc `type` = `lookupType`, chưa xóa, đang hoạt động (chỉ khi giá trị đổi). 4. Có `filter`: nguồn trống mà đích có giá trị → "Hãy chọn <nhãn nguồn> trước"; `items[đích].data[targetFieldKey] !== data[sourceFieldKey]` → "<nhãn> không thuộc <nhãn nguồn> đã chọn" (chỉ kiểm tra khi đích hoặc nguồn đổi). 5. Biểu ghi trỏ chính nó → lỗi. Nạp biểu ghi liên kết **theo lô** (1 truy vấn/danh mục đích).

### 2.2 Chuyển đổi `CATALOG_UNIFY_V1` (`backend/src/conversions/catalog-unify.ts`, gọi từ migration 009)
1. Đã có dòng `CATALOG_UNIFY_V1` → dừng. DB rỗng (chưa có `lookup_items` lẫn `functions`) → chỉ tạo bảng, ghi `NOT_NEEDED` (seed lo phần còn lại).
2. Chèn 15 danh mục hệ thống từ `LOOKUP_TYPES` (mã, nhãn, thứ tự theo mảng, `employee_column` từ `LOOKUP_EMPLOYEE_FIELDS`). Loại có trong `lookup_items` nhưng ngoài 15 (nếu có) → tạo danh mục `CUSTOM` cùng mã, ghi cảnh báo.
3. Dựng `search_text` cho mọi `lookup_items`.
4. Với mỗi `function_catalogs` (kể cả đã xóa), thứ tự `id`: mã = `slug(functionCode + " " + catalogName)` → bỏ dấu (`normalize`), in hoa, ký tự ngoài `[A-Z0-9]` → `_`, gộp `_`, bỏ `_` đầu/cuối, cắt 50, bắt đầu bằng số → tiền tố `DM_`; trùng (kể cả 15 mã hệ thống) → hậu tố `_2`, `_3`… (cắt để ≤ 50). Vd chức năng `trinh_do_chuyen_mon` + "Loại bằng" → `TRINH_DO_CHUYEN_MON_LOAI_BANG`. Tên theo P5. Chèn `lookup_catalogs` (`origin='FUNCTION'`, giữ audit/xóa mềm).
5. Chép mục → `lookup_items` (giữ code/name/sort/is_active/audit/xóa mềm, `data='{}'`), ghi `catalog_item_map`.
6. Trường `catalog` → `lookup` (`options.lookupType` = mã mới; bỏ `catalogId`).
7. Bản ghi của các chức năng có trường đổi: thay giá trị theo map (id không có trong map của đúng danh mục → giữ, `orphanValues++`); không đổi `version/updated_*`. Dựng lại `record_filter_values` của trường đổi (dùng `records/indexer.ts`).
8. Dựng lại các bảng quy hoạch (mục 2) với id ánh xạ; ánh xạ `criteria_sources.field_map.excludedTypeItemIds`; bảng/cột PR #12 theo kiểm kê DM-B00.
9. `PRAGMA foreign_key_check` phải rỗng (không rỗng → ném lỗi → ROLLBACK).
10. Ghi `data_conversions` `DONE` + `details` (catalogs, items, fields, records, orphanValues, renamedCatalogs[]); audit tóm tắt.
- **Hoàn tác:** (a) lỗi bất kỳ → ROLLBACK cả migration, DB y nguyên; (b) đã chạy xong nhưng muốn quay lại → khôi phục bản sao lưu trước nâng cấp do `migrateSafely` tạo (`restore.cmd`, ghi trong ADMIN-GUIDE); (c) bảng cũ + `catalog_item_map` còn nguyên để đối chiếu.
- `cli.js convert-catalogs --dry-run`: chạy bước 4–7 trên bản sao DB trong bộ nhớ, in báo cáo, không ghi.

### 2.3 Tương thích
- `LOOKUP_TYPES`, `LOOKUP_EMPLOYEE_FIELDS` vẫn là danh sách 15 cột của hồ sơ (module employees, nhập hồ sơ, xuất, thống kê không đổi). `isLookupType()` dùng cho cột hồ sơ; kiểm tra "mã danh mục tồn tại" chuyển sang hàm mới `requireCatalog(code)` đọc DB (có cache trong request).
- `/api/lookups/:type` nhận mọi mã danh mục chưa xóa; giao diện cũ (Danh mục chung, Combobox trường `lookup`) vẫn chạy.
- Route danh mục riêng cũ (`/api/functions/:id/catalogs`, `/api/catalogs/:id…`, `/api/catalog-items/:id…`): sau chuyển đổi GET danh sách → `[]`, ghi → 410 `CATALOGS_MOVED` "Danh mục đã chuyển sang Quản trị › Danh mục". Gỡ đăng ký entity `catalog`, `catalogItem` khỏi khung xóa (dòng cũ không hiện ở Thùng rác).
- Nguồn tiêu chí (QH-B07): PRO/POLITICAL/MGMT_CERT nhận trường `lookup` (thay `catalog`); EXPERIENCE `typeFieldId` nhận `lookup`. Biểu mẫu nhập chức năng: cột từng là `catalog` thành `lookup` (nhập bằng mã như cũ) — biểu mẫu tải trước nâng cấp bị từ chối do băm định nghĩa đổi (thông báo "tải biểu mẫu mới").

---

## 3. API (tiền tố `/api`; lỗi/CSRF/cổng ghi theo PLAN 5.3)

| Method | Đường dẫn | Quyền | Mã lỗi chính |
|--------|-----------|-------|--------------|
| GET | `/lookup-catalogs?includeInactive=&includeDeleted=` · `/lookup-catalogs/:id` (kèm `fields[]`) | mọi | 404 |
| POST · PATCH | `/lookup-catalogs` · `/lookup-catalogs/:id` | ADMIN | 400, 409 trùng/hệ thống/version |
| DELETE | `/lookup-catalogs/:id` (entity `lookupCatalog`, 2 bước) | ADMIN | 409 `CATALOG_IN_USE`, hệ thống |
| GET | `/lookup-catalogs/:id/usages` | ADMIN | — |
| POST · PATCH · PUT | `/lookup-catalogs/:id/fields` · `/lookup-fields/:id` · `/lookup-catalogs/:id/fields/order` | ADMIN | 400, 409 đổi kiểu/giới hạn |
| DELETE | `/lookup-fields/:id` (entity `lookupField`) | ADMIN | 409 đang được tham chiếu |
| GET | `/lookups/types` (mọi danh mục hoạt động) · `/lookups/:type?active=&includeDeleted=&q=&filterField=&filterValue=` (kèm `data`, `refs`, `attrs`, `version`) | mọi | 400, 404 |
| POST · PATCH · DELETE | `/lookups/:type` · `/lookups/:type/:id` (+ `data`, `version?`) | ADMIN | 400 theo `data.<key>`, 409 `CATALOG_ITEM_IN_USE` |
| POST · PATCH | `/functions/:id/fields`, `/fields/:id` (`lookup` mọi danh mục, `displayFieldKey`, `filter`; `lookup_attr`) | ADMIN | 400, 409 |
| GET/POST/PATCH | `/employees/:id/records…` (trả thêm `attrs`, `refs`) | mọi | 400 theo `key` |
| GET | `/imports/templates/catalogs/:catalogId` | ADMIN | 404 |
| POST | `/imports/validate` (`target=catalog`, `catalogId`), `/imports/:id/commit` | ADMIN (với catalog) | 400, 403, 415, 409, 503 |
| GET | `/planning/conversions` (có `CATALOG_UNIFY_V1`) | ADMIN | — |
| GET | `/functions/:id/catalogs` → `[]`; ghi danh mục riêng cũ → 410 | — | 410 `CATALOGS_MOVED` |

Khung xóa: thêm hook **bất đồng bộ** `assertDeletable(tx, row)` vào `SoftDeleteEntity` (chạy ở bước 1 `POST /delete-requests` và trong transaction xóa), ném 409 kèm `details.usages`. Thùng rác hiển thị `lookupCatalog` ("Danh mục: <mã> — <tên>"), `lookupField`, `lookup`.

---

## 4. Phân quyền
- **ADMIN**: mọi thao tác ghi danh mục/trường/biểu ghi, nhập Excel danh mục, xóa, khôi phục, xóa vĩnh viễn, xem nơi dùng.
- **USER**: đọc danh mục, biểu ghi (để chọn trong form), dùng lọc phụ thuộc; nhập dữ liệu bản ghi chức năng như cũ. Mọi route ghi kiểm tra ở backend (`requireAdmin`), frontend ẩn nút + guard route `/admin/catalogs`.

## 5. Hiệu năng (đo ở DM-B09, máy phát triển, dữ liệu `seed:large` + 10 danh mục × 5.000 biểu ghi)
| Thao tác | Ngưỡng |
|---------|-------|
| `GET /lookups/:type` 5.000 biểu ghi kèm `refs/attrs` | p95 ≤ 300 ms |
| `GET /lookups/:type?filterField=…` | p95 ≤ 100 ms |
| Bước 1 xóa (đếm nơi dùng qua ~30.000 bản ghi chức năng) | ≤ 1 s |
| Danh sách bản ghi chức năng có `lookup_attr` (1 trang) | thêm ≤ 50 ms so với không có |
| Nhập 10.000 dòng: kiểm tra / ghi | ≤ 15 s / ≤ 10 s |
| Chuyển đổi trên `seed:large` | ≤ 15 s |
Cách đạt: nạp biểu ghi liên kết theo lô; `lookup_attr` tính trong bộ nhớ; không thêm index JSON (đo trước, chỉ thêm nếu vượt ngưỡng).

---

## 6. Tác động lên code hiện có

| File | Thay đổi |
|------|----------|
| `backend/src/db/migrations/{index,009_dynamic_catalogs}.ts`, `backend/src/db/schema.ts` | bảng mới, cột mới, dựng lại `function_fields`/`import_jobs`/bảng quy hoạch, gọi chuyển đổi |
| mới `backend/src/conversions/catalog-unify.ts`; `backend/src/cli.ts` | chuyển đổi + `convert-catalogs --dry-run` |
| mới `backend/src/modules/catalogs/{routes,service,fields-service,values,usages,entity,schemas}.ts`; `backend/src/app.ts` | CRUD danh mục/trường, kiểm tra giá trị, nơi dùng, entity xóa |
| `backend/src/modules/lookups/{routes,entity,types}.ts`, `backend/src/lib/code-list.ts` | `/lookups/:type` theo DB, `data/version/refs/attrs`, chặn xóa đang dùng |
| `backend/src/lib/soft-delete.ts`, `backend/src/modules/delete-requests/{routes,entities}.ts`, `backend/src/lib/purge-helpers.ts` (PR #12) | `assertDeletable` async, đăng ký entity mới, gỡ `catalog`/`catalogItem`, xóa vĩnh viễn |
| `backend/src/modules/functions/{schemas,fields-service,entity,catalogs-service,routes}.ts` | `lookup` mọi danh mục + options mới, `lookup_attr`, cấm `catalog`, route cũ 410 |
| `backend/src/modules/records/{dynamic-validator,service,indexer}.ts`, `backend/src/modules/employees/export.ts`, `backend/src/modules/stats/service.ts` | dùng `catalogs/values.ts`, trả `attrs/refs`, xuất `lookup_attr` |
| `backend/src/modules/import/{routes,service,template,columns-function,function-importer}.ts`, mới `import/catalog-importer.ts`, `import/columns-catalog.ts` | target `catalog`; kiểm tra `filter` khi nhập chức năng; bỏ `lookup_attr` khỏi mẫu |
| `backend/src/modules/planning/criteria.ts`, `backend/src/modules/position-standards/*`, `backend/src/modules/appointment/loader.ts` | nhận `lookup` thay `catalog` |
| `backend/src/db/seed/{base,function-insert,functions,demo,large,sample-data}.ts` | cài mới tạo danh mục thẳng; demo có ví dụ lương |
| `frontend/src/pages/admin/lookups/*` → `frontend/src/pages/admin/catalogs/*`, `frontend/src/api/{lookupAdmin,catalogs}.ts`, `frontend/src/router.tsx`, `Sidebar.tsx` | trang Danh mục mới |
| `frontend/src/features/dynamic/{FieldInput,FieldDisplay,buildZod,RecordFormModal}.tsx`, `frontend/src/pages/admin/functions/{FieldModal,PreviewTab,CatalogsTab?}.tsx` | lookup có lọc/hiển thị, `lookup_attr`, bỏ danh mục riêng |
| `frontend/src/pages/import/*`, `frontend/src/pages/admin/position-standards/*`, `frontend/src/pages/admin/system/SystemPage.tsx` | nhập danh mục, nguồn tiêu chí, trạng thái chuyển đổi |
| `docs/UI-SPEC.md`, `docs/ADMIN-GUIDE.md`, `docs/PLAN.md` (ghi chú trỏ sang tệp này) | mục mới |

---

## 7. Danh sách task

Quy ước như PLAN.md mục 6 / PLAN-QUY-HOACH 6: 1 phiên/task; backend kèm test, `npm test -w backend` xanh mới `[x]`; UI chỉ ghi `docs/UI-SPEC.md`; frontend chờ task UI tương ứng. Ước lượng: S ≤ 2 giờ, M ≈ nửa ngày, L ≈ 1 ngày. Mỗi task ghi "Ghi chú thực hiện" ngay dưới task trong tệp này khi xong.

### 7.1 Giai đoạn 1 — [BACKEND] (1 PR)
- [x] DM-B00 — Chuẩn bị: xác nhận PR #12 đã merge, kiểm kê tham chiếu
  Phụ thuộc: PR #12 merge vào `main` | Agent: coder | File: `docs/PLAN-DANH-MUC.md` (chỉ mục ghi chú) | Ước lượng: S
  Xong khi: ghi lại (1) số migration cuối trên `main` → số của migration danh mục; (2) danh sách **mọi** bảng/cột/JSON tham chiếu `function_catalog_items` hoặc `function_catalogs` (tìm `function_catalog_items`, `catalogId`, `catalog_item_id`, `catalogItemId` trong `backend/src`), gồm phần PR #12 (chứng chỉ 2 nhóm, "Chứng chỉ quản lý"); (3) API và kiểu của `lib/purge-helpers.ts`; (4) `npm test` 2 workspace xanh trên `main` sau merge.
  **Ghi chú thực hiện (DM-B00, 2026-12-05):**
  1. Migration cuối trên nhánh (sau merge PR #12): `008_standard_groups` (006 `cert_groups_purge`, 007 `cert_from_function`). Migration danh mục = **`009_dynamic_catalogs`** (đã đổi tên trong kế hoạch).
  2. Nơi tham chiếu `function_catalog_items`/`function_catalogs` (mã nguồn `backend/src`, trừ migration cũ):
     - FK ở bảng: `criteria_item_ranks.catalog_item_id` (005); `position_standard_groups.min_political_item_id`, `position_standard_pro_options.min_item_id`, `position_standard_pro_majors.catalog_item_id`, `position_standard_certs.catalog_item_id` (008). Bảng `position_standards` (005/006) đã bị 008 xóa; `position_standards.min_pro_item_id` chỉ còn ở migration cũ. => 5 bảng cần dựng lại ở DM-B02 (không phải 3-4 như dự kiến); riêng `position_standard_pro_majors` có FK ghép tới `position_standard_pro_options`.
     - JSON: `criteria_sources.field_map.excludedTypeItemIds` (EXPERIENCE); `function_fields.options.catalogId` (kiểu `catalog`); `function_records.data` (giá trị id mục ở trường `catalog`); `record_filter_values` của trường `catalog`.
     - Mã truy vấn bảng cũ: `modules/position-standards/{service.ts:261, validation.ts:18,43,57, groups-store.ts}`; `modules/planning/{criteria.ts:68, major-source.ts:42, cert-source.ts}`; `modules/records/service.ts:64`, `records/dynamic-validator.ts`; `modules/employees/export.ts:88`; `modules/stats/service.ts:101`; `modules/appointment/{loader.ts:168,176, export.ts:104, review.ts}`; `modules/functions/{routes.ts:23, service.ts:149-153, shared.ts, fields-service.ts:68, entity.ts, catalogs-service.ts, schemas.ts}`; `modules/import/{columns.ts, columns-function.ts, function-importer.ts}`; `lib/code-list.ts:14` (`CodeListTable`); `lib/purge-helpers.ts`; `conversions/qtct-chuc-vu.ts:235`; seed: `db/seed/{function-insert.ts, planning-defaults.ts, planning-sample.ts, sample-data.ts}`; `db/schema.ts`.
     - Phần PR #12: chứng chỉ 2 nhóm (`position_standard_certs.cert_group` ANY/ALL), nhóm khoa/phòng (`position_standard_groups`), chuyên ngành (`position_standard_pro_majors`), nguồn "Chứng chỉ quản lý" lấy từ chức năng cùng tên (007, không còn `criteria_item_ranks` MGMT_CERT).
  3. `lib/purge-helpers.ts` (xuất): `PURGE_CHILD_LABEL` (nhãn khóa `PurgeOutcome.children`), `newOutcome()`, `affected(tx, query)`, `countOf(tx, query)`, `addChild(outcome, key, count)`, `blockIfUsed(subject, [count, noun][])` (ném 409 `conflict`), `purgeRecordDependents(tx, outcome, where)`, `purgeRecordsWhere(tx, outcome, where)`, `countRecordsUsingCatalogItems(tx, catalogId, itemCondition)`, `countRecordsUsingLookupItem(tx, lookupType, itemId)`, `assertCatalogItemsUnused(tx, subject, scope, catalogId?)`, `deleteRanksOfItems(tx, outcome, scope)`. Kiểu: `Tx`, `PurgeOutcome {children: Record<string, number>; files: {kind:'ATTACHMENT'|'PHOTO'; uuid}[]}` từ `lib/soft-delete.ts`; `RawBuilder` của Kysely. Phần phụ thuộc `function_catalog_items` (`itemsIn`, `countExcludedExperienceTypes`, `countStandardsUsing`, `countRecordsUsingCatalogItems`, `assertCatalogItemsUnused`, `deleteRanksOfItems`) sẽ đổi ở DM-B06/B07.
  4. `npm ci` OK; `npm test -w backend` 50 file/763 test xanh, `npm test -w frontend` 37 file/455 test xanh (trước khi sửa mã DM-B01).
- [x] DM-B01 — Migration 009: bảng, cột, dựng lại bảng, 15 danh mục hệ thống
  Phụ thuộc: DM-B00 | Agent: coder | File: `backend/src/db/migrations/{009_dynamic_catalogs,index}.ts`, `backend/src/db/schema.ts`, `backend/tests/catalogs-migration.test.ts`, `backend/tests/backup-migrate.test.ts` | Ước lượng: M
  Xong khi: bảng/cột/CHECK/index mục 2; `function_fields` nhận `lookup_attr`, `import_jobs` nhận `CATALOG` + `catalog_id`, dữ liệu/id/FK còn nguyên (đếm dòng, `foreign_key_check` rỗng); 15 danh mục hệ thống đúng `employee_column`; `search_text` biểu ghi cũ; `employees.*_id` và số `lookup_items` không đổi; chạy migrate 2 lần không lỗi.
  **Ghi chú thực hiện (DM-B01, 2026-12-05):** Đã làm `009_dynamic_catalogs.ts` (1 transaction, `defer_foreign_keys`): `lookup_catalogs`, `lookup_catalog_fields`, `catalog_item_map`; `lookup_items` thêm `data`/`search_text`/`version` (ALTER, không dựng lại); dựng lại `function_fields` (CHECK + `lookup_attr`) và `import_jobs` (target `CATALOG`, `catalog_id`); chèn 15 danh mục hệ thống (id biểu ghi không đổi) + danh mục `CUSTOM` cho loại lạ; dựng `search_text`. `schema.ts`, `index.ts`, test `catalogs-migration.test.ts` (mới), `backup-migrate.test.ts`, `planning-migration.test.ts` đã cập nhật. `npm test -w backend`: 51 file/767 test xanh. **Lệch kế hoạch:** (a) 15 danh mục hệ thống luôn được chèn kể cả DB trống (không chờ seed) — seed DM-B02 không phải tạo lại; (b) dựng lại 5 bảng quy hoạch (mục 2), dòng `data_conversions` và `catalog_item_map` dữ liệu để DM-B02 (B01 chỉ tạo bảng `catalog_item_map`); (c) thêm `case 'lookup_attr'` (lỗi "trường chỉ đọc") vào `records/dynamic-validator.ts` và `lookup_attr` vào `FieldType` để biên dịch được — hoàn thiện ở DM-B06; (d) `planning-migration.test.ts` chỉ sửa danh sách migration kỳ vọng.
- [x] DM-B02 — Chuyển đổi danh mục chức năng + bảng quy hoạch + dry-run + seed cài mới
  Phụ thuộc: DM-B01 | Agent: coder | File: `backend/src/conversions/catalog-unify.ts`, `backend/src/db/migrations/009_dynamic_catalogs.ts`, `backend/src/cli.ts`, `backend/src/db/seed/{base,function-insert,functions}.ts`, `backend/tests/catalog-unify.test.ts` | Ước lượng: L
  Xong khi: test DM-US6 đầy đủ (danh mục/mục/trường đã xóa mềm cũng chuyển; mã slug + hậu tố; tên trùng P5; bản ghi đổi id, `version` giữ; chỉ mục lọc đúng; ánh xạ `criteria_item_ranks`, `position_standards`, `position_standard_certs`, `field_map.excludedTypeItemIds`, bảng PR #12; giá trị mồ côi; `DONE`/`NOT_NEEDED`; tiêm lỗi → ROLLBACK, DB y nguyên; chạy lại không đổi); **so sánh JSON kết quả rà soát + `ff.` + thống kê trước/sau trên `seed:demo` giống hệt**; dry-run không ghi; cài mới tạo danh mục thẳng (`origin='FUNCTION'`), không có dòng trong `function_catalogs`; `seed.test.ts` cập nhật; `seed:large` ≤ 15 s.
  **Ghi chú thực hiện (DM-B02, 2026-12-05):** Đã làm `conversions/catalog-unify.ts` (`runCatalogUnify`, gọi trong migration 009 sau khi chèn 15 danh mục hệ thống; ném lỗi → ROLLBACK, thông báo kèm hướng dẫn `restore.cmd`), `conversions/catalog-unify-dry-run.ts` + `cli.js convert-catalogs --dry-run` (sao lưu DB sang tệp tạm bằng API backup, chạy migration còn thiếu trên bản sao, in danh mục sẽ tạo / tên đổi / mã mục trùng hoa-thường / số bản ghi đổi / giá trị mồ côi, xóa bản sao; không ghi DB thật), seed cài mới (`insertFunctionSpec`/`applyPlanningDefaults` thêm tham số `LEGACY|UNIFIED`; `seedBase` dùng `UNIFIED`: danh mục `origin='FUNCTION'`, trường `lookup`, không có dòng ở `function_catalogs`; migration 005 vẫn dùng `LEGACY`), test mới `tests/catalog-unify.test.ts` (11 test: slug/hậu tố/tên P5; chuyển đổi đủ trường hợp kể cả đã xóa mềm/mã khác hoa-thường/mồ côi; chạy lại không đổi; tiêm lỗi → ROLLBACK, DB + sqlite_master y nguyên rồi chạy lại thành công; NOT_NEEDED; dry-run không ghi; so sánh JSON rà soát + `ff.` + thống kê + tiêu chuẩn chức vụ trước/sau trên dữ liệu `seed:demo` giống hệt; `seed:large` chuyển đổi trong vài giây, ngưỡng ≤ 15 s). `npm test -w backend`: 52 file/778 test xanh.
  **Lệch kế hoạch (cần B06/B07 xử lý tiếp):** (a) **5 bảng quy hoạch được dựng lại nhưng cột id mục KHÔNG có FK → `lookup_items`** (cũng không còn FK → `function_catalog_items`): API/test cũ kiểu `catalog` (đến DM-B06) vẫn ghi id mục danh mục riêng vào các cột này nên FK mới sẽ làm vỡ 7 file test cũ. Thay bằng kiểm tra trong chuyển đổi (`assertMappedItemColumns` + `foreign_key_check` giới hạn ở các bảng chuyển đổi chạm tới); B06/B07 đặt FK → `lookup_items` khi bỏ kiểu `catalog`. (b) **Đã làm sớm một phần B06** để rà soát/tiêu chuẩn chạy được sau chuyển đổi mà test cũ vẫn xanh: mới `modules/planning/item-source.ts` (nguồn mục = `catalog` cũ hoặc `lookup` trỏ danh mục ngoài 15 loại hệ thống) dùng ở `planning/{criteria,major-source,cert-source}.ts`, `position-standards/{service,validation}.ts`, `appointment/{loader,export}.ts`, `conversions/qtct-chuc-vu.ts` (nguồn kinh nghiệm); route danh mục riêng cũ, schema `lookupType` (15 loại), `/api/lookups/:type` chưa đổi (B03/B06). (c) `foreign_key_check` trong chuyển đổi chỉ xét các bảng liên quan (tránh DB cũ có sẵn dòng mồ côi không liên quan làm hỏng nâng cấp). (d) Test cũ phải sửa vì hành vi đổi theo kế hoạch: `planning-migration.test.ts` (id mục sau 009 là id `lookup_items`: join `lookup_items`/`catalog_item_map`; thêm dòng audit `dataConversion`), `catalogs-migration.test.ts` (snapshot audit bỏ dòng `dataConversion`), `qtct-conversion.test.ts` (`/api/planning/conversions` có thêm `CATALOG_UNIFY_V1`), `seed.test.ts` (danh mục chức năng nằm ở `lookup_catalogs`/`lookup_items`). (e) Dữ liệu seed `function_catalogs` rỗng nên chức năng/danh mục từ seed chưa chọn/xem được ở giao diện cũ (Combobox `lookup` chỉ nạp 15 loại) cho đến B03/B06 — đúng P4. (f) Ngoài phạm vi, chưa làm: `/admin/system` (F07), ADMIN-GUIDE (F08), đóng gói zip Windows (Điều phối viên, cuối giai đoạn).
- [x] DM-B03 — Module danh mục: CRUD, danh mục hệ thống, `/lookups/types`, `/lookups/:type` theo DB
  Phụ thuộc: DM-B01 | Agent: coder | File: `backend/src/modules/catalogs/{routes,service,schemas,entity}.ts`, `backend/src/modules/lookups/{routes,types}.ts`, `backend/src/app.ts`, `backend/tests/lookup-catalogs.test.ts` | Ước lượng: M
  Xong khi: test DM-US1 (mã tự sinh/in hoa/mẫu, trùng tên/mã kể cả đã xóa, `version` 409, hệ thống: đổi tên 200, ẩn 409; ẩn danh mục; 200 danh mục; 401/403/CSRF/503); `/lookups/types` thứ tự đúng; `/lookups/<mã mới>` CRUD mã/tên chạy; mã không tồn tại → 404; test `lookups` cũ xanh.
  **Ghi chú thực hiện (DM-B03, 2026-12-05):** Mới `modules/catalogs/{schemas,service,entity,routes}.ts`: `GET/POST/PATCH /api/lookup-catalogs`, `GET /:id` (kèm `fields[]` đọc từ `lookup_catalog_fields`), DELETE 2 bước qua khung xóa (entity `lookupCatalog`, routePath `lookup-catalogs`; hệ thống 409 "không xóa được"). Mã sinh từ tên (`slugifyCatalogCode`), mã nhập tay tự in hoa + kiểm mẫu; tên so không dấu/không phân biệt hoa-thường và mã đều tính cả danh mục đã xóa (gợi ý Thùng rác); tối đa 200; `version` tăng mỗi lần sửa, lệch -> 409 `VERSION_CONFLICT`; `code` trong PATCH -> 400; hệ thống `isActive:false` -> 409. `/lookups/types` đọc DB (danh mục hoạt động, hệ thống đứng đầu theo thứ tự cũ); `/lookups/:type` dùng `requireCatalog(code)` (DB, 404 nếu không có/đã xóa; danh mục ẩn vẫn đọc/ghi biểu ghi). Test mới `tests/lookup-catalogs.test.ts` (21 test). `npm test -w backend`: 53 file/799 test xanh (test `lookups` cũ không phải sửa). **Lệch/để lại:** (a) `GET /lookup-catalogs` mặc định trả cả danh mục ẩn (`includeInactive=false` mới lọc) để khớp "mọi danh mục chưa xóa"; (b) `version` trong PATCH danh mục là tùy chọn (như biểu ghi); (c) chưa có `usages`/chặn xóa khi đang dùng/purge của `lookupCatalog` (B07) và `GET /:id/usages`; (d) `isLookupType()`/`LOOKUP_TYPES` giữ nguyên cho cột hồ sơ, schema `lookupType` của trường chức năng vẫn 15 loại (B04/B06); (e) nhãn Thùng rác của mục `lookup` thuộc danh mục tùy biến hiện mã danh mục thay vì tên (B07); (f) route danh mục riêng cũ chưa đổi (B06); (g) repo không có cấu hình ESLint nên không chạy lint.
- [x] DM-B04 — Trường của danh mục: kiểu, liên kết, trường hiển thị, lọc phụ thuộc, `lookup_attr`
  Phụ thuộc: DM-B03 | Agent: coder | File: `backend/src/modules/catalogs/{fields-service,schemas,routes}.ts`, `backend/src/modules/functions/schemas.ts` (tách `parseFieldOptions` dùng chung), `backend/tests/lookup-catalog-fields.test.ts` | Ước lượng: M
  Xong khi: test DM-US2 (key sinh/dành riêng, 20 trường, kiểu cấm, `lookupType` ẩn/xóa, `displayFieldKey`, `filter` hợp lệ/sai/vòng, `lookup_attr` hợp lệ/sai, đổi kiểu/đổi đích có dữ liệu 409, sắp xếp, audit `lookupField`).
  **Ghi chú thực hiện (DM-B04, 2026-12-05):** Mới `catalogs/field-options.ts` (`parseBasicOptions` text/number/date/checkbox + `collectOptionErrors` + hằng độ dài văn bản, dùng chung); `functions/schemas.ts` giữ `parseFieldOptions` (chỉ còn xử lý `catalog`/`lookup` riêng, còn lại gọi `parseBasicOptions`) và re-export `TEXT_MAX_*` nên chức năng động không đổi hành vi. Mới `catalogs/fields-service.ts` (tạo/sửa/sắp xếp trường; key sinh từ nhãn + khóa dành riêng; tối đa 20; kiểm `lookupType` tồn tại/chưa xóa/đang hoạt động khi tạo hoặc đổi đích; `displayFieldKey`; `filter` + chống vòng; `lookup_attr`; đổi kiểu/đích khi đã có giá trị -> 409 `FIELD_TYPE_LOCKED`; đổi kiểu/đích khi đang bị trường khác tham chiếu -> 409 `FIELD_IN_USE` kèm `usages`; audit `lookupField`), `schemas.ts` thêm schema trường, `routes.ts`: `POST /lookup-catalogs/:id/fields`, `PUT /lookup-catalogs/:id/fields/order`, `PATCH /lookup-fields/:id` (router mới `createLookupFieldsRouter`, mount ở `app.ts`). Test mới `tests/lookup-catalog-fields.test.ts` (22 test). `npm test -w backend`: 54 file/821 test xanh. **Lệch/để lại:** (a) chưa đăng ký entity xóa `lookupField` (`DELETE /lookup-fields/:id`, chặn xóa trường bị tham chiếu, khôi phục) -> B07; hàm `findFieldReferences` đã có sẵn để B07 dùng lại; (b) `findFieldReferences` mới quét trường danh mục + trường chức năng `lookup` (displayFieldKey/filter), chưa quét `lookup_attr` của chức năng (chưa tạo được trước B06); (c) trường `lookup_attr` của chính danh mục không kiểm tra `lookup_attr` đang trỏ tới trường vừa bị xóa (xóa trường thuộc B07); (d) `options` kiểu text/number/date/checkbox bỏ qua khóa lạ như trường chức năng (chỉ lookup/lookup_attr dùng strict).
- [x] DM-B05 — Giá trị biểu ghi: kiểm tra, lưu, đọc `refs/attrs`, tìm, lọc phụ thuộc
  Phụ thuộc: DM-B04 | Agent: coder | File: `backend/src/modules/catalogs/values.ts`, `backend/src/modules/lookups/routes.ts`, `backend/src/lib/code-list.ts`, `backend/tests/lookup-item-values.test.ts` | Ước lượng: L
  Xong khi: test DM-US3 và phần API danh mục của DM-US4 (ví dụ lương: A1-2 lưu/đọc, `filterField/filterValue`, lỗi `data.<key>` từng kiểu, trỏ chính nó, giữ giá trị ẩn, `version` 409/không gửi vẫn nhận, `q` không dấu, audit có `data` trước/sau; CDNN thêm `xep_loai_luong` không đổi `version` hồ sơ).
  **Ghi chú thực hiện (DM-B05, 2026-12-05):** Mới `catalogs/values.ts` (kiểm tra giá trị dùng lại `validateRecordData` của chức năng động qua `ValueField`; khóa lạ, kiểu, liên kết đúng danh mục/còn dùng được (giá trị không đổi thì giữ), `lookup_attr` chỉ đọc, trỏ chính nó, lọc phụ thuộc chỉ kiểm khi nguồn/đích đổi; `enrichData` nạp biểu ghi liên kết theo lô để tính `refs`/`attrs`, viết tổng quát theo `ValueField` để DM-B06 dùng lại cho bản ghi chức năng; `buildSearchText`) và `catalogs/items-service.ts` (list/create/update biểu ghi danh mục động: `data`, `refs`, `attrs`, `version`, `q`, `filterField/filterValue`). `lib/code-list.ts`: thêm `createLookupSchema`, `data`/`version` vào `updateLookupSchema`, tách `createItemRow`/`updateItemRow` và hook `prepare` (đơn vị/khoa phòng không đổi). `lookups/routes.ts` dùng service mới. Test mới `tests/lookup-item-values.test.ts` (21 test). `npm test -w backend`: 55 file/842 test xanh. **Lệch/để lại:** (a) service nằm ở `catalogs/items-service.ts` (không có trong danh sách file của task); (b) `PATCH data` là **thay thế toàn bộ** giá trị các trường đang có (như bản ghi chức năng; trường bỏ trống bị xóa, giá trị trường đã xóa được giữ); (c) `q` lọc trong bộ nhớ trên văn bản tìm kiếm dựng lúc đọc (để khớp tên liên kết luôn mới) — cột `search_text` vẫn được ghi khi tạo/sửa nhưng chưa dùng để truy vấn, B09 đo hiệu năng và quyết định; (d) thông báo lỗi lọc dùng nhãn trường (vd "Bậc lương không thuộc Xếp loại đã chọn"), không kèm tên danh mục như ví dụ kế hoạch; (e) `refs` bỏ qua khóa nếu biểu ghi liên kết không còn trong DB ("(không rõ)" do giao diện xử lý); (f) chưa chặn xóa biểu ghi đang được liên kết (B07).
- [x] DM-B06 — Chức năng động: `lookup` mọi danh mục + `displayFieldKey`/`filter`, kiểu `lookup_attr`, cấm `catalog`, route cũ 410, nguồn tiêu chí
  Phụ thuộc: DM-B02, DM-B05 | Agent: coder | File: `backend/src/modules/functions/{schemas,fields-service,routes,catalogs-service,entity}.ts`, `backend/src/modules/records/{dynamic-validator,service,indexer}.ts`, `backend/src/modules/employees/export.ts`, `backend/src/modules/planning/criteria.ts`, `backend/src/modules/position-standards/service.ts`, `backend/tests/field-lookup-dynamic.test.ts` | Ước lượng: L
  Xong khi: test DM-US4 phần bản ghi (Diễn biến lương: 201, 400 không thuộc xếp loại, 400 thiếu nguồn, 400 gửi `he_so`, `attrs.he_so` theo giá trị hiện hành), DM-US5 (`lookup_attr` không `required/filterable`, không vào `search_text`/chỉ mục; xuất Excel có cột hệ số; `catalog` → 400); route danh mục riêng cũ GET `[]`/ghi 410; nguồn tiêu chí nhận `lookup`, `catalog` cũ → 400; test QH (criteria, standards, review) xanh.
  **Ghi chú thực hiện (DM-B06, 2026-12-05):** Trường `lookup` của chức năng nhận mọi danh mục (DB, chưa xóa, đang hoạt động khi tạo/đổi đích) kèm `displayFieldKey`, `filter`; kiểu mới `lookup_attr` (không `required`/`filterable`, không lưu, không vào `search_text`/chỉ mục). Kiểm tra ngữ nghĩa dùng chung với trường danh mục (`checkLookupOptions`/`checkLookupAttrOptions` export từ `catalogs/fields-service.ts`, `OptionsContext` có `ownerCatalogId` thay `catalog`); `parseFieldOptions` chỉ kiểm cấu trúc, `catalog` -> 400 "Kiểu Danh mục riêng đã gộp vào Danh mục — hãy chọn kiểu Danh mục" (tạo mới hoặc đổi kiểu). Đổi kiểu/danh mục đích của trường đang là nguồn `filter`/`lookup_attr` của trường khác trong chức năng -> 409 `FIELD_IN_USE`. Bản ghi chức năng: `filterRelationErrors` (mới ở `catalogs/values.ts`) kiểm lọc phụ thuộc (400 theo khóa trường: "Bậc lương không thuộc Xếp loại lương đã chọn", "Hãy chọn Xếp loại lương trước"), DTO trả thêm `refs` và `attrs` (nạp theo lô qua `enrichData`, giá trị hiện hành); xuất Excel dùng `refs.display` và cột `lookup_attr`; mẫu nhập bỏ cột `lookup_attr`. Route cũ: `GET /functions/:id/catalogs` -> `[]`; POST/PATCH/DELETE `/functions/:id/catalogs`, `/catalogs/:id`, `/catalogs/:id/items`, `/catalog-items/:id` -> 410 `CATALOGS_MOVED` (sau xác thực ADMIN: 401/403 giữ nguyên); gỡ `catalogs-service.ts`, gỡ entity `catalog`/`catalogItem` khỏi khung xóa (400 ở delete-requests/Thùng rác); `listDefinitions` trả `catalogs: []` (tùy chọn `legacyCatalogs` chỉ cho seed LEGACY/DB trước chuyển đổi). `purgeFunction` giữ xóa dòng danh mục riêng cũ (bảng chỉ đọc) và đặt `lookup_catalogs.origin_function_id = NULL` (nếu không FK chặn xóa vĩnh viễn chức năng đã chuyển đổi). Nguồn tiêu chí: `itemSourceOf` nhận `lookup` mọi danh mục (kể cả 15 loại hệ thống); `catalog` -> 400 ở `PUT /planning/criteria-sources/*`; nhánh đọc `catalog` cũ trong `item-source`/`records`/`indexer`/`export`/`stats` được GIỮ (đọc DB trước chuyển đổi — test so sánh trước/sau của B02 cần; bảng cũ chỉ đọc theo K2, dọn cùng bảng cũ ở giai đoạn sau). Test mới `tests/field-lookup-dynamic.test.ts` (14 test). **Test cũ phải sửa vì hành vi đổi theo kế hoạch:** (1) 17 file (`appointment-groups`, `appointment-review`, `cert-source{,-api}`, `criteria-sources`, `export`, `import-function`, `import-template`, `major-source`, `position-standard-groups`, `position-standards`, `qa-cert-source-2b`, `qa-cs-round2`, `qa-cs3`, `records`, `records-filter`, `stats`) dựng danh mục bằng `POST /api/lookup-catalogs` + `POST /api/lookups/:mã` và trường `lookup` thay cho danh mục riêng/`catalog` (tên/mã danh mục là duy nhất toàn hệ thống nên `major-source` đổi tên danh mục cũ trùng tên, `import-template` thêm hậu tố số); `UPDATE function_catalog_items` -> `lookup_items`; (2) `functions.test.ts`: bỏ các ca danh mục riêng (US-07, xóa `catalog`/`catalogItem`) thay bằng ca 410/[]/entity bị gỡ và ca `lookup`/`catalog` -> 400; (3) `trash-purge.test.ts`: bỏ ca xóa vĩnh viễn `catalog`/`catalogItem`/function-có-mục-dùng-bởi-tiêu-chuẩn (entity đã gỡ; thay bằng ca lookupCatalog/lookup ở `catalog-delete.test.ts` của DM-B07), ca `function` kiểm danh mục chuyển giữ nguyên + bỏ liên kết nguồn gốc; (4) `qa-cs3`: chặn xóa vĩnh viễn mục chuyên ngành đi qua entity `lookup`; (5) `tests/perf/load.ts` đọc mục từ `lookup_items`. **Lệch/để lại:** (a) **FK tới `lookup_items` cho 5 bảng quy hoạch chưa đặt** — cần migration dựng lại 5 bảng (có FK ghép), rủi ro cao so với lợi ích; đã có kiểm tra ở tầng ứng dụng (nguồn tiêu chí/tiêu chuẩn kiểm mục thuộc danh mục nguồn) và chặn xóa vĩnh viễn theo nơi dùng (B07), nên để lại, không dùng migration 010; (b) phần nơi dùng (`catalogs/usages.ts`) của B07 được làm sớm vì xóa vĩnh viễn mục `lookup` phải thay các hàm `function_catalog_items` trong `purge-helpers`; (c) nhập Excel chức năng chưa kiểm `filter` (DM-B08); (d) mã frontend (FieldModal, `deleteRequests.ts` còn ánh xạ entity `catalog`/`catalogItem`...) chưa đổi (giai đoạn 3).
- [x] DM-B07 — Chặn xóa khi đang dùng, nơi dùng, Thùng rác, xóa vĩnh viễn
  Phụ thuộc: DM-B06 | Agent: coder | File: `backend/src/modules/catalogs/{usages,entity}.ts`, `backend/src/modules/lookups/entity.ts`, `backend/src/lib/soft-delete.ts`, `backend/src/modules/delete-requests/{routes,entities}.ts`, `backend/src/lib/purge-helpers.ts`, `backend/tests/catalog-delete.test.ts` | Ước lượng: M
  Xong khi: test DM-US8 (409 `CATALOG_IN_USE` có `usages` gồm trường danh mục, trường chức năng, nguồn tiêu chí; 409 `CATALOG_ITEM_IN_USE` có đếm hồ sơ/biểu ghi/bản ghi/quy hoạch/tiêu chuẩn; chặn ở **bước 1**; không dùng → xóa mềm/khôi phục; khôi phục thiếu cha → 409; xóa trường bị tham chiếu → 409; xóa vĩnh viễn đúng điều kiện; `catalog`/`catalogItem` không còn ở Thùng rác); test US-03/US-07 cũ được **cập nhật** theo P1 (ghi rõ trong ghi chú).
  **Ghi chú thực hiện (DM-B07, 2026-12-05):** Khung xóa (`lib/soft-delete.ts`) thêm hook bất đồng bộ `assertDeletable(tx, row)` (chạy ở bước 1 `POST /delete-requests` và trong `softDeleteRow`) và `trashSelect` (cột phụ cố định cho nhãn Thùng rác). Mới `catalogs/usages.ts` (nơi dùng: `itemUsages` đếm hồ sơ/mục quy hoạch/nhóm tiêu chuẩn/bản ghi theo chức năng/biểu ghi danh mục khác/dòng xếp bậc/loại trừ kinh nghiệm; `catalogRefUsages` liệt kê trường danh mục, trường chức năng, nguồn tiêu chí; phạm vi `live` cho xóa mềm, `all` (kể cả dòng đã xóa mềm) cho xóa vĩnh viễn). `lookupCatalog`: chặn bước 1 -> 409 `CATALOG_IN_USE` (`details.usages` tối đa 20 dòng + `more`, gợi ý gỡ liên kết/ẩn); xóa vĩnh viễn chỉ từ Thùng rác, chặn khi còn trường (kể cả đã xóa) trỏ tới hoặc biểu ghi còn được dùng, xóa kèm biểu ghi, trường, `catalog_item_map`, dòng xếp bậc, bỏ `import_jobs.catalog_id`. `lookup` (biểu ghi, mọi danh mục kể cả 15 loại hệ thống - P1): bước 1 -> 409 `CATALOG_ITEM_IN_USE` ("Đang được dùng: 2 biểu ghi Bậc lương, 3 bản ghi Diễn biến lương. Hãy ẩn thay vì xóa"), khôi phục khi danh mục đã xóa -> 409, xóa vĩnh viễn dùng cùng bộ đếm + dọn `catalog_item_map`, nhãn Thùng rác theo tên danh mục. `lookupField` (entity còn thiếu từ B04, `DELETE /api/lookup-fields/:id`): chặn khi còn được trường khác tham chiếu (`FIELD_IN_USE`), khôi phục kiểm danh mục chứa/đích còn, khóa không trùng, tối đa 20 trường; xóa vĩnh viễn giữ nguyên JSON biểu ghi. Trường chức năng (`field`) cũng bị chặn xóa khi là nguồn `filter`/`lookup_attr` của trường khác. Mới `GET /api/lookup-catalogs/:id/usages` (ADMIN). Test mới `tests/catalog-delete.test.ts` (17 test). **Test US-03/US-07 cũ cập nhật theo P1:** `catalogs.test.ts` (mục đang được hồ sơ dùng -> 409 bước 1 thay vì xóa mềm; xóa 2 bước kiểm với mục không dùng), `field-lookup.test.ts` (mục đang được bản ghi dùng -> 409; mục "đã xóa từ trước" mô phỏng bằng DB), `lookups-rank.test.ts` (chức vụ có mục quy hoạch -> 409; khoa/phòng vẫn có impact). **Lệch/để lại:** (a) impact của biểu ghi `lookup` rút gọn ("chưa được ... dùng") vì mọi mục đang dùng đã bị chặn trước; (b) nguồn chứng chỉ/chuyên ngành tự dò theo tên chức năng không được tính vào nơi dùng của danh mục (chỉ nguồn tiêu chí cấu hình `criteria_sources`); (c) `DELETE /lookups/:type/:id` đi qua cùng khung nên bị chặn ở cả hai bước; (d) đếm nơi dùng đọc JSON theo từng trường (chưa có chỉ mục JSON) - đo hiệu năng ở DM-B09.
- [x] DM-B08 — Nhập Excel biểu ghi theo danh mục
  Phụ thuộc: DM-B03, DM-B01 | Agent: coder | File: `backend/src/modules/import/{routes,service,template,types}.ts`, mới `backend/src/modules/import/{catalog-importer,columns-catalog}.ts`, `backend/tests/import-catalog.test.ts` | Ước lượng: M
  Xong khi: test DM-US7 (mẫu 2 cột + `_meta`; trùng DB/trùng tệp/trùng mục đã xóa → bỏ qua có lý do; Mã/Tên trống/quá dài → lỗi dòng; 415/400 sai mẫu; `mode`/`duplicatePolicy` khác → 400; USER 403; commit có sao lưu, audit `import_job_id`, `sort_order`; tiêm lỗi → hoàn tác y nguyên; lịch sử lọc `target=catalog`); test nhập cũ xanh; nhập chức năng kiểm tra `filter` (bậc không thuộc xếp loại → lỗi dòng), không có cột `lookup_attr`.
  **Ghi chú thực hiện (DM-B08, 2026-12-05):** Nhập Excel biểu ghi theo danh mục: `GET /api/imports/templates/catalogs/:catalogId` (ADMIN; sheet Dữ liệu 2 cột `code`/`name`, Hướng dẫn, `_meta` có `target=catalog` + `catalogCode`; không có sheet "Danh mục"), `POST /imports/validate {target:"catalog", catalogId}`, commit qua `runImportWithSafety` (sao lưu, khóa ghi, hoàn tác). Mới `import/catalog-importer.ts` (kiểm tra Mã/Tên bắt buộc + độ dài 50/200; trùng DB không phân biệt hoa/thường + trim, trùng mục đã xóa -> lý do "khôi phục từ Thùng rác", lặp trong tệp; trùng -> bỏ qua kèm lý do ở preview và tệp lỗi; ghi theo lô 500 dòng, `data='{}'`, `sort_order` = lớn nhất + 10 x thứ tự dòng, audit `CREATE` entity `lookup` có `import_job_id`) và `import/columns-catalog.ts`. `xlsx-reader.ts` nhận `identity` (cột định danh `code` thay `staffCode`); `service.ts`: target `catalog`, `catalogId` ở `import_jobs`, ADMIN-only (validate, commit, template), `mode`/`duplicatePolicy` khác -> 400, `_meta.catalogCode` lệch -> 400 `TEMPLATE_MISMATCH`, lịch sử lọc `target=catalog` + `catalogName`. Nhập chức năng (`function-importer.ts`) gọi `filterRelationErrors` ở bước kiểm tra nên bậc không thuộc xếp loại/thiếu xếp loại thành lỗi dòng (trước đây chỉ vỡ lúc ghi); mẫu nhập đã không có cột `lookup_attr` từ B06 (thêm test). Test mới `tests/import-catalog.test.ts` (16 test). `npm test -w backend`: 58 file/883 test xanh. **Lệch/để lại:** (a) mã lỗi thiếu cột định danh vẫn là `MISSING_STAFF_CODE_COLUMN` (dùng chung với hồ sơ); (b) `GET /imports/:id` chưa trả `catalogName` (chỉ danh sách lịch sử); (c) danh mục ẩn vẫn nhập được (như thêm biểu ghi tay); (d) preview chỉ 20 dòng đầu như nhập chức năng; (e) `duplicateReasons` thêm vào `result.json` (trường tùy chọn).
- [x] DM-B09 — Dữ liệu mẫu ví dụ lương, đo hiệu năng, hồi quy
  Phụ thuộc: DM-B07, DM-B08 | Agent: coder | File: `backend/src/db/seed/{demo,large}.ts`, mới `backend/src/db/seed/catalog-sample.ts`, `backend/tests/perf/catalogs.ts`, `backend/package.json` (script `perf:catalogs`) | Ước lượng: S
  Xong khi: `seed:demo` có XEP_LOAI_LUONG, BAC_LUONG, trường `xep_loai_luong` ở CDNN, chức năng "Diễn biến lương" có bản ghi mẫu; số liệu mục 5 đạt và ghi vào ghi chú; `npm test -w backend` + ESLint sạch.
  **Ghi chú thực hiện (DM-B09, 2026-12-05):** Mới `db/seed/catalog-sample.ts` (`seedSalarySample`: danh mục `XEP_LOAI_LUONG` 4 biểu ghi, `BAC_LUONG` 12 biểu ghi với trường Xếp loại/Bậc/Hệ số, trường `xep_loai_luong` ở CDNN + điền cho 6 chức danh bác sĩ/dược sĩ mẫu, chức năng `dien_bien_luong` "Diễn biến lương" (Xếp loại -> Bậc lọc theo Xếp loại -> Hệ số `lookup_attr` -> Ngày hưởng) kèm 20-40 bản ghi mẫu cho nhân sự `DM`; chạy lại không thêm; KHÔNG có trong seed cơ bản - P3). Gọi từ `runSeed` ở chế độ `demo` qua `seedDemoSalary` (`seed/demo.ts`). `seed/sample-data.ts` bỏ qua chức năng có trường `lookup_attr` khi sinh bản ghi ngẫu nhiên (giá trị ngẫu nhiên vi phạm lọc phụ thuộc). Mới `tests/perf/catalogs.ts` + script `npm run perf:catalogs -w backend` (DB tạm `seed:large` + 10 danh mục x 5.000 biểu ghi + 2 chức năng x 15.000 bản ghi; gọi API bằng supertest, 1 kết nối tuần tự, p95 trên 100 lần; chuyển đổi đo riêng trên DB 008 cỡ `seed:large`). Test mới `tests/catalog-sample.test.ts` (4 test). `npm test -w backend`: 59 file/887 test xanh.
  **Số liệu mục 5 (máy phát triển, 2026-12-05):** `GET /lookups/:type` 5.000 biểu ghi kèm refs/attrs p95 45 ms (p50 29 ms; ngưỡng 300 ms) - `?filterField=` p95 4 ms (100 ms) - bước 1 xóa biểu ghi đang dùng, đếm qua 59.949 bản ghi chức năng: 0,02 s (1 s); bước 1 xóa danh mục đang dùng 0,03 s - danh sách bản ghi có `lookup_attr` so với không có: chênh p50 ~0 ms (có 1,5 / không 1,8 ms; ngưỡng +50 ms) - nhập 10.000 dòng: kiểm tra 0,18 s (15 s), ghi 0,34 s (10 s; sao lưu + khóa ghi trước đó 0,13 s) - chuyển đổi trên `seed:large` (68.060 bản ghi chức năng) 1,68 s (15 s), `foreign_key_check` rỗng. Tất cả đạt, không cần thêm index JSON. **Lệch/để lại:** (a) đo 1 kết nối tuần tự (không tải đồng thời) vì ngưỡng mục 5 nêu p95 theo yêu cầu đơn; (b) repo không có cấu hình ESLint cho backend (chỉ frontend, `npm run lint` sạch, không đổi) nên không chạy lint backend, đã kiểm `tsc --noEmit` sạch; (c) E2E (frontend) dùng `seed:demo` sẽ có ví dụ lương nhưng danh mục XEP_LOAI_LUONG đã tồn tại, nên kịch bản E2E DM-F08 (tự tạo XEP_LOAI_LUONG bằng Excel) cần DB trống/seed cơ bản hoặc mã khác; (d) `seed:large` giữ nguyên (không thêm danh mục lương), danh mục hiệu năng do script perf tự dựng.

### 7.2 Giai đoạn 2 — [UI-DESIGN] (ui-ux-designer → mục mới trong `docs/UI-SPEC.md`, 1 PR; làm được song song giai đoạn 1)
- [ ] DM-U01 — Trang "Danh mục" và biểu ghi
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: M
  Xong khi: `/admin/catalogs` (thay `/admin/lookups`, giữ chuyển hướng): cột trái nhóm "Đơn vị, Khoa/phòng" / "Danh mục hệ thống" (biểu tượng khóa) / "Danh mục tùy biến" (gồm danh mục chuyển từ chức năng, ghi "từ chức năng X"), ô tìm; nút "Tạo danh mục", modal tạo/sửa (tên, mã tự sinh sửa được trước khi lưu, mô tả); bên phải 3 tab "Biểu ghi" / "Trường thông tin" / "Nhập Excel"; bảng biểu ghi có cột động (`showInList`), tên liên kết + "(đã ẩn)"; modal biểu ghi động; hộp thoại **409 nơi dùng** (danh sách, gợi ý "Ẩn"); danh mục hệ thống: nút Xóa/Ẩn khóa kèm giải thích; trạng thái rỗng/lỗi/tải; microcopy 400/409.
- [ ] DM-U02 — Thiết kế trường (danh mục và chức năng) & hành vi ô phụ thuộc
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: M
  Xong khi: FieldModal dùng chung: kiểu (Văn bản, Số, Ngày, Có/không, Danh mục, Thông tin theo liên kết); với "Danh mục": chọn danh mục đích, trường hiển thị, "Lọc theo" (chọn trường nguồn + trường đối chiếu, chỉ hiện lựa chọn hợp lệ); với "Thông tin theo liên kết": chọn trường liên kết + trường muốn hiện; xem trước; form nhập: ô phụ thuộc khóa khi nguồn trống, tự xóa giá trị không còn khớp (có thông báo nhỏ), ô chỉ đọc kiểu hiển thị; mock đầy đủ ví dụ lương; thông báo ở FieldModal chức năng: kiểu "Danh mục riêng" đã gộp, tab Danh mục riêng thay bằng liên kết tới `/admin/catalogs`.
- [ ] DM-U03 — Nhập Excel danh mục, trạng thái chuyển đổi, nguồn tiêu chí
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md` | Ước lượng: S
  Xong khi: tab "Nhập Excel" dùng lại các bước của trang nhập (Tải mẫu → Tải lên → Xem trước: số dòng mới/bỏ qua trùng/lỗi, bảng lỗi → Xác nhận → Kết quả + link lịch sử); chỉ ADMIN; `/admin/system` hiện `CATALOG_UNIFY_V1` (trạng thái, số danh mục/mục chuyển, tên bị đổi, giá trị mồ côi); Nguồn tiêu chí lọc trường kiểu Danh mục.

### 7.3 Giai đoạn 3 — [FRONTEND] + kiểm thử toàn bộ (1 PR)
- [ ] DM-F01 — API client, kiểu, route, menu
  Phụ thuộc: DM-U01, DM-B03 | Agent: coder | File: mới `frontend/src/api/catalogs.ts`, `frontend/src/api/{lookupAdmin,lookups,functions}.ts`, `frontend/src/router.tsx`, `frontend/src/components/layout/Sidebar.tsx` | Ước lượng: S
  Xong khi: kiểu `LookupCatalog`, `CatalogField`, `LookupItem{data,refs,attrs,version}`; route `/admin/catalogs` (guard ADMIN), `/admin/lookups` chuyển hướng; test sidebar theo vai trò.
- [ ] DM-F02 — Trang Danh mục: danh sách nhóm, CRUD danh mục, nơi dùng
  Phụ thuộc: DM-F01, DM-B07 | Agent: coder | File: mới `frontend/src/pages/admin/catalogs/{CatalogsPage,CatalogModal,UsageDialog}.tsx`, test kèm | Ước lượng: M
  Xong khi: tạo/sửa/ẩn/xóa danh mục; hệ thống khóa đúng; 409 hiện `UsageDialog`; `VersionConflictDialog`; Đơn vị/Khoa phòng vẫn quản lý được như trang cũ.
- [ ] DM-F03 — Bộ nhập trường dùng chung: `lookup` có lọc phụ thuộc/trường hiển thị, `lookup_attr`
  Phụ thuộc: DM-U02, DM-B06 | Agent: coder | File: `frontend/src/features/dynamic/{FieldInput,FieldDisplay,buildZod,RecordFormModal}.tsx`, mới `frontend/src/features/dynamic/useDependentOptions.ts`, test kèm | Ước lượng: M
  Xong khi: test DM-US4 phía giao diện (Bậc lọc theo Xếp loại, khóa khi trống, tự xóa khi đổi, Hệ số chỉ đọc cập nhật ngay, lỗi 400 hiện đúng ô); hiển thị "(đã ẩn)"; test động cũ xanh.
- [ ] DM-F04 — Tab "Trường thông tin" và "Biểu ghi" của danh mục
  Phụ thuộc: DM-F02, DM-F03, DM-B05 | Agent: coder | File: mới `frontend/src/pages/admin/catalogs/{FieldsTab,CatalogFieldModal,ItemsTab,ItemModal}.tsx`, test kèm | Ước lượng: M
  Xong khi: dựng được BAC_LUONG + trường CDNN qua giao diện; sắp xếp trường; bảng biểu ghi cột động + tìm; modal biểu ghi dùng bộ nhập DM-F03; cột Cấp bậc chỉ ở Chức vụ, `KHONG` khóa như cũ; xóa biểu ghi đang dùng → `UsageDialog`.
- [ ] DM-F05 — Thiết kế chức năng: FieldModal mới, bỏ danh mục riêng
  Phụ thuộc: DM-F03, DM-U02 | Agent: coder | File: `frontend/src/pages/admin/functions/{FieldModal,PreviewTab}.tsx` (+ gỡ tab danh mục riêng), test kèm | Ước lượng: S
  Xong khi: tạo trường Danh mục chọn mọi danh mục (có lọc/hiển thị) và "Thông tin theo liên kết"; không còn kiểu "Danh mục riêng"; thông báo chuyển sang `/admin/catalogs`.
- [ ] DM-F06 — Nhập Excel danh mục
  Phụ thuộc: DM-U03, DM-B08, DM-F02 | Agent: coder | File: mới `frontend/src/pages/admin/catalogs/ImportTab.tsx`, `frontend/src/api/imports.ts`, `frontend/src/pages/import/*` (tách bước dùng lại), test kèm | Ước lượng: M
  Xong khi: tải mẫu, tải lên, xem trước (mới/bỏ qua trùng/lỗi), xác nhận, kết quả; 415/400/409/503 hiển thị đúng; lịch sử lọc "Danh mục"; USER không thấy tab.
- [ ] DM-F07 — Nguồn tiêu chí, tiêu chuẩn chức vụ, trạng thái chuyển đổi
  Phụ thuộc: DM-U03, DM-B06 | Agent: coder | File: `frontend/src/pages/admin/position-standards/{CriteriaSourcesTab,ExperienceSourceForm}.tsx`, `frontend/src/pages/admin/system/SystemPage.tsx`, test kèm | Ước lượng: S
  Xong khi: chọn được trường kiểu Danh mục làm nguồn PRO/POLITICAL/MGMT_CERT/loại kinh nghiệm; cấu hình cũ hiển thị đúng sau chuyển đổi; `/admin/system` hiện `CATALOG_UNIFY_V1`.
- [ ] DM-F08 — Hướng dẫn ADMIN, E2E, kiểm thử cuối
  Phụ thuộc: DM-F04, DM-F05, DM-F06, DM-F07, DM-B09 | Agent: coder | File: `docs/ADMIN-GUIDE.md`, `docs/PLAN.md` (1 dòng ghi chú ở mục 2.2 và US-07 trỏ sang tệp này), mới `frontend/e2e/catalogs.spec.ts` | Ước lượng: S
  Xong khi: ADMIN-GUIDE có: danh mục hệ thống/tùy biến, trường, liên kết, lọc phụ thuộc, hệ số chỉ đọc (P2), nhập Excel danh mục, quy tắc chặn xóa/ẩn, chuyển đổi (dry-run trước nâng cấp, đọc trạng thái, khôi phục bản sao lưu nếu cần); E2E: ADMIN tạo XEP_LOAI_LUONG (nhập Excel 2 dòng, 1 dòng trùng bị bỏ qua) → BAC_LUONG có 3 trường → thêm trường CDNN → chức năng Diễn biến lương → USER thêm bản ghi chọn Xếp loại → Bậc lọc đúng → Hệ số hiện → ADMIN xóa XEP_LOAI_LUONG bị chặn có nơi dùng; `npm test` 2 workspace + ESLint sạch.

### 7.4 Thứ tự & phụ thuộc
PR #12 merge → DM-B00 → DM-B01 → (DM-B02, DM-B03, DM-B08\*) ; DM-B03 → DM-B04 → DM-B05 ; (DM-B02, DM-B05) → DM-B06 → DM-B07 ; (DM-B07, DM-B08) → DM-B09. \*DM-B08 cần DM-B01 + DM-B03.
DM-U01–U03 song song giai đoạn 1 (không phụ thuộc code), PR riêng.
Frontend: DM-F01 → DM-F02 ; DM-F03 (cần DM-U02, DM-B06) ; (DM-F02, DM-F03) → DM-F04 ; DM-F03 → DM-F05 ; DM-F02 → DM-F06 ; DM-F07 ; tất cả → DM-F08. Không có phụ thuộc vòng.
**Phát hành:** xem P4 — bản zip sau giai đoạn 1/2 chỉ để thử; bản cài thật sau DM-F08.

### 7.5 Ánh xạ story → task
DM-US1: B01, B03, U01, F01, F02 · DM-US2: B04, U02, F04, F05 · DM-US3: B05, U01, F04 · DM-US4: B05, B06, U02, F03 · DM-US5: B06, U02, F05 · DM-US6: B00, B01, B02, U03, F07 · DM-US7: B08, U03, F06 · DM-US8: B07, U01, F02, F04 · Hiệu năng/hồi quy: B09, F08.

---

## 8. Test chính (tester ghi `docs/REVIEW.md`)
1. Chuyển đổi: so sánh rà soát/`ff.`/thống kê trước–sau; bản ghi & danh mục đã xóa mềm; mã/tên trùng; FK sau dựng lại 4 bảng; tiêm lỗi → ROLLBACK; idempotent; dry-run; cài mới.
2. Danh mục/trường: hệ thống không xóa/ẩn; mã bất biến; vòng lọc; đổi kiểu/đích có dữ liệu 409.
3. Giá trị: mọi kiểu, liên kết ẩn/xóa giữ nguyên, lọc phụ thuộc sai → 400 (API và nhập Excel chức năng), `lookup_attr` không lưu, giá trị hiện hành.
4. Chặn xóa ở bước 1, nơi dùng đầy đủ; Thùng rác; xóa vĩnh viễn (PR #12) không xóa được thứ đang tham chiếu.
5. Nhập Excel danh mục: trùng bỏ qua, xem trước không ghi, sao lưu, hoàn tác, 415, quyền.
6. Phân quyền 401/403, CSRF, cổng ghi 503; hồi quy toàn bộ test cũ (chức năng động, nhập Excel, quy hoạch, sao lưu/khôi phục); hiệu năng mục 5.

## 9. Phụ thuộc & xung đột với PR #12 (`origin/claude/project-thread-8oh9f2`)
- **Thứ tự bắt buộc:** PR #12 merge vào `main` trước; nhánh làm việc của kế hoạch này tạo từ `main` **sau** merge. DM-B00 là cổng kiểm tra. DM-U01–U03 (chỉ tài liệu) làm trước được.
- **Nếu PR #12 bị hoãn/hủy:** Điều phối viên báo Thuyen chọn: (a) chờ; (b) làm trên nhánh của PR #12 (rebase lại khi PR #12 đổi); (c) bỏ PR #12 — khi đó migration lấy số `006`, bỏ phần ánh xạ bảng của PR #12 và phần xóa vĩnh viễn trong DM-B07 (Thùng rác chỉ khôi phục).
- **Tệp có khả năng xung đột** (cùng sửa ở PR #12): `db/migrations/index.ts` (số migration), `db/schema.ts`, `lib/soft-delete.ts`, `lib/purge-helpers.ts`, `modules/delete-requests/*`, `modules/lookups/entity.ts`, `lib/code-list.ts`, `modules/functions/entity.ts`, `modules/planning/criteria.ts`, `modules/position-standards/*` (chứng chỉ 2 nhóm, tối đa 3 mục/nhóm), `db/seed/*` (chức năng "Chứng chỉ quản lý", migration 007), frontend `pages/admin/lookups/*`, `pages/admin/position-standards/*`, trang Thùng rác, `docs/ADMIN-GUIDE.md`, `docs/UI-SPEC.md`.
- **Nội dung phải tính tới:** (1) chứng chỉ/chuyên ngành của PR #12 lưu id mục danh mục chức năng → nằm trong ánh xạ của DM-B02 (kiểm kê ở DM-B00); (2) CDNN = `PROFESSIONAL_TITLE` → là danh mục hệ thống, thêm được trường "Xếp loại lương" mà không đổi cột `employees.professional_title_id`; (3) xóa vĩnh viễn của PR #12 phải gọi được kiểm tra tham chiếu mới (`usages.ts`) cho `lookupCatalog`, `lookupField`, `lookup` — không xóa cứng biểu ghi đang được FK `employees` hoặc JSON tham chiếu; (4) Thùng rác không còn hiện `catalog`/`catalogItem` cũ.

## 10. Rủi ro
| Rủi ro | Ảnh hưởng | Giảm thiểu |
|--------|-----------|-----------|
| Ánh xạ id sót một chỗ lưu id mục cũ (nhất là phần PR #12) | Tiêu chuẩn/rà soát sai sau nâng cấp | DM-B00 kiểm kê bằng tìm kiếm; `foreign_key_check`; test so sánh rà soát trước/sau trên `seed:demo`; dry-run báo giá trị mồ côi. |
| Dựng lại 4–5 bảng trong 1 migration SQLite | Hỏng DB khi nâng cấp | Sao lưu tự động trước migrate; 1 transaction + `defer_foreign_keys`; test trên bản sao `seed:large`; hướng dẫn `restore.cmd`. |
| Migration lỗi làm dịch vụ không khởi động | Gián đoạn | ROLLBACK toàn bộ; log rõ; dry-run trước nâng cấp; ADMIN-GUIDE nêu cách quay về bản cũ. |
| Chặn xóa biểu ghi đang dùng (P1) khác thói quen cũ | ADMIN thắc mắc | Thông báo nơi dùng + nút "Ẩn"; ghi ADMIN-GUIDE; chờ Thuyen xác nhận P1. |
| Hệ số hiện hành làm thay đổi hiển thị bản ghi cũ (P2) | Hiểu nhầm lịch sử lương | Ghi rõ trên form và ADMIN-GUIDE; phương án trường "đã chốt" nếu Thuyen cần. |
| Đọc JSON để đếm nơi dùng / lọc phụ thuộc | Chậm khi dữ liệu lớn | Nạp theo lô, đo ở DM-B09; chỉ thêm index biểu thức JSON khi vượt ngưỡng. |
| Giao diện cũ chạy trên backend mới (giữa giai đoạn) | Tab danh mục riêng mất, nguồn tiêu chí không chọn được trường mới | Route cũ trả `[]`/410 thay vì lỗi 500; P4: không cài bản giai đoạn 1 lên máy thật. |
| Biểu mẫu nhập chức năng tải trước nâng cấp | Bị từ chối | Thông báo "tải biểu mẫu mới"; ghi ADMIN-GUIDE. |
| Tên danh mục chuyển đổi bị đổi do trùng | ADMIN khó nhận ra | Dry-run liệt kê; `details.renamedCatalogs` hiện ở `/admin/system`; ghi "từ chức năng X" trên trang Danh mục. |
