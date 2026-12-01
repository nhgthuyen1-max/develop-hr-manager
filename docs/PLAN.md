# Kế hoạch dự án — Phân hệ "Lưu trữ, quản lý và khai thác thông tin nhân sự"

> Phiên bản: 2.0 (viết lại, thay toàn bộ bản 1.0) — Ngày: 2026-12-01 — Người lập: planner
> Bản 1.0 (chấm công, nghỉ phép, lương) đã **bỏ hoàn toàn**. Giai đoạn 1 chỉ làm phân hệ thông tin nhân sự.
> Repo hiện chưa có code (chỉ `README.md`, `docs/`) — công nghệ chọn ở mục 5 giữ như bản cũ.

---

## 0. Câu hỏi mở (đang dùng giả định để không phải dừng)

| # | Câu hỏi | Giả định đang dùng | Ảnh hưởng |
|---|---------|--------------------|-----------|
| Q1 | Quy mô? Bao nhiêu nhân sự, bao nhiêu người dùng đồng thời? | ≤ 3.000 nhân sự, ≤ 30 người dùng đồng thời, 1 cơ sở dữ liệu | B01, hiệu năng |
| Q2 | Danh mục đơn giản của hồ sơ chính (dân tộc, tôn giáo, chức vụ, loại nhân viên…) dùng **1 bảng danh mục dùng chung** (phân loại theo `type`) có được không? | Có — `LookupItem(type, code, name)`. Đơn vị và Khoa/phòng là bảng riêng (có phân cấp). Riêng mỗi **chức năng** vẫn có bảng danh mục riêng như yêu cầu | B02, B05 |
| Q3 | Danh sách chức năng giai đoạn 1 và trường chi tiết của từng chức năng? | 9 chức năng ở mục 5.4.3 với trường đề xuất; bổ sung/sửa trường sau bằng quy trình mục 5.5 | B09–B11 |
| Q4 | Mã CBVC có bắt buộc, duy nhất? "Mã 2" dùng làm gì? | Mã CBVC bắt buộc, duy nhất, ≤ 20 ký tự, nhập tay. Mã 2 tùy chọn, không duy nhất | B06 |
| Q5 | Có cần nhập hàng loạt từ Excel hiện có không? | Không ở giai đoạn 1 (chỉ xuất Excel) | — |
| Q6 | Nhân viên có tự xem/sửa hồ sơ của mình không? | Không. Chỉ người dùng nội bộ phòng TCCB/HR với 3 vai trò ADMIN/HR/VIEWER | B03 |
| Q7 | Giới hạn tệp đính kèm/ảnh? Lưu ở đâu? | Ảnh JPG/PNG ≤ 2 MB; tệp đính kèm PDF/DOC(X)/XLS(X)/JPG/PNG ≤ 10 MB; lưu ổ đĩa máy chủ `backend/uploads/` | B07, B11 |
| Q8 | Nhân sự nghỉ việc/chuyển đi xử lý thế nào? | Không xóa cứng; trường `status` = `WORKING` / `LEFT` + `leftDate`. Danh sách mặc định chỉ hiện `WORKING` | B06 |
| Q9 | Triển khai LAN hay cloud? | Máy chủ nội bộ, SQLite; có thể chuyển PostgreSQL (mục 5.1) | B01 |

---

## 1. Mục tiêu

**Ai dùng:** Cán bộ phòng Tổ chức cán bộ/Nhân sự (HR), quản trị viên hệ thống (Admin), lãnh đạo/người tra cứu (chỉ xem) của một đơn vị (bối cảnh y tế: khoa/phòng, CBVC, chuyên ngành y).
**Để làm gì:** Lưu trữ tập trung hồ sơ nhân sự (thông tin chung + các chức năng chi tiết như bằng cấp, quá trình công tác, gia đình…), cập nhật qua một form có tab, và khai thác (tìm kiếm, lọc, xuất Excel, thống kê).
**Thành công khi:**
- HR nhập đầy đủ thông tin chính 1 nhân sự (không tính chức năng chi tiết) trong ≤ 3 phút trên 1 màn hình.
- Tìm 1 nhân sự theo tên/mã trong danh sách 3.000 người, API trả ≤ 500 ms (p95, máy dev).
- Thêm 1 chức năng mới (bảng danh mục + bảng dữ liệu + tab giao diện) chỉ cần làm theo checklist mục 5.5, **không sửa** code chung (router, form, trang hồ sơ).
- Mọi thao tác ghi bị chặn ở backend (403) nếu vai trò không có quyền.

---

## 2. Phạm vi

### 2.1 Trong phạm vi
1. Đăng nhập (tên đăng nhập + mật khẩu), 3 vai trò `ADMIN`, `HR`, `VIEWER`; Admin quản lý tài khoản.
2. Danh mục: Đơn vị trực thuộc, Khoa/phòng (thuộc đơn vị), danh mục dùng chung (LookupItem), danh mục riêng của từng chức năng — CRUD + ẩn/hiện.
3. Hồ sơ chính (bảng `Employee`, đủ trường mục 5.4.2): thêm, sửa, xem, đánh dấu nghỉ việc; ảnh đại diện.
4. 9 chức năng chi tiết (mỗi chức năng = 1 bảng danh mục + 1 bảng dữ liệu 1-n): Bằng cấp, Quá trình công tác, Khen thưởng, Kỷ luật, Tài sản, Nguồn thu nhập, Gia đình, Đảng/Đoàn, Tập tin đính kèm.
5. Cơ chế **registry chức năng** để thêm chức năng mới theo mẫu thống nhất.
6. Khai thác: danh sách có tìm kiếm/lọc/sắp xếp/phân trang; xem hồ sơ; xuất Excel danh sách (theo bộ lọc hiện tại); thống kê theo khoa/phòng, loại nhân viên, giới tính, nhóm tuổi.
7. Nhật ký thay đổi (audit) cho mọi thao tác ghi; Admin xem được.
8. Dữ liệu mẫu (seed).

### 2.2 Ngoài phạm vi (giai đoạn 1)
- Chấm công, nghỉ phép, lương, bảo hiểm, tuyển dụng, đào tạo, đánh giá KPI, hợp đồng (xem mục 2.3).
- Nhập Excel hàng loạt; in mẫu lý lịch 2C/2a; báo cáo theo mẫu Bộ Y tế/Bộ Nội vụ.
- Nhân viên tự phục vụ (self-service), SSO, quên mật khẩu qua email, gửi thông báo.
- Đa ngôn ngữ (chỉ tiếng Việt), ứng dụng di động.
- Phân quyền theo đơn vị/khoa (HR thấy toàn bộ dữ liệu).
- Triển khai production (Docker, CI/CD, backup tự động).

### 2.3 Phân hệ tương lai (chỉ ghi nhận, không thiết kế)
Chấm công, Nghỉ phép, Lương & phụ cấp, Hợp đồng lao động, Đào tạo/bồi dưỡng, Thi đua – đánh giá, Báo cáo theo mẫu. Các phân hệ sẽ tham chiếu `Employee.id`; không thêm trường của chúng vào `Employee`.

---

## 3. User stories & tiêu chí nghiệm thu

**US-01 Đăng nhập & phân quyền.** Là người dùng, tôi muốn đăng nhập để dùng đúng chức năng theo vai trò.
- Given đúng tên đăng nhập/mật khẩu, tài khoản đang hoạt động → 200, nhận JWT (hạn 8 giờ).
- Given sai thông tin → 401 "Tên đăng nhập hoặc mật khẩu không đúng" (không phân biệt sai trường nào). Tài khoản bị khóa → 403.
- Given không token/token hết hạn → 401, frontend về `/login`. Given VIEWER gọi API ghi (POST/PUT/PATCH/DELETE) → 403. Given HR gọi API quản lý tài khoản/xem audit → 403.

**US-02 Quản lý danh mục.** Là HR, tôi muốn quản lý danh mục (đơn vị, khoa/phòng, danh mục dùng chung, danh mục chức năng) để nhập liệu bằng dropdown thống nhất.
- Given mã mới → 201; mã trùng trong cùng danh mục → 409; thiếu mã/tên → 400.
- Given mục danh mục đang được hồ sơ/bản ghi tham chiếu, When xóa → 409 "Đang được sử dụng (N bản ghi)"; được phép chuyển `isActive=false` (ẩn khỏi dropdown nhập mới, bản ghi cũ vẫn hiện tên).
- Given xóa đơn vị còn khoa/phòng → 409.

**US-03 Thêm/sửa hồ sơ chính.** Là HR, tôi muốn nhập/sửa thông tin chung của nhân sự trên form có ảnh và tab "Thông tin 1", "Thông tin 2".
- Given dữ liệu hợp lệ → 201/200; bắt buộc: họ tên, mã CBVC, giới tính, ngày sinh, khoa/phòng, loại nhân viên.
- Given mã CBVC trùng → 409; số CCCD trùng → 409 (chỉ rõ trường).
- Given ngày sinh tương lai hoặc tuổi < 18; ngày làm chính thức < ngày vào làm ban đầu; email sai định dạng; điện thoại không phải 10 chữ số bắt đầu bằng 0; CCCD không phải 9 hoặc 12 chữ số; id danh mục không tồn tại/không đúng `type` → 400 với lỗi theo trường.
- Given đánh dấu nghỉ việc (`status=LEFT`, `leftDate` ≥ ngày vào làm) → 200; không có API xóa cứng nhân sự.

**US-04 Ảnh đại diện.** Là HR, tôi muốn tải ảnh của nhân sự.
- Given JPG/PNG ≤ 2 MB → 200, ảnh hiển thị ở form và trang xem. Given sai định dạng hoặc > 2 MB → 400. Given tải ảnh mới → ảnh cũ bị xóa khỏi ổ đĩa.

**US-05 Chức năng chi tiết (áp dụng cho MỌI chức năng).** Là HR, tôi muốn thêm/sửa/xóa nhiều bản ghi của một chức năng cho một nhân sự trong tab tương ứng.
- Given mở tab → thấy bảng các bản ghi của nhân sự đó (sắp xếp theo trường ngày giảm dần nếu có); rỗng → "Chưa có dữ liệu" + nút "Thêm".
- Given thêm bản ghi hợp lệ (danh mục chọn từ dropdown có ô tìm kiếm) → 201; thiếu trường bắt buộc / danh mục không tồn tại hoặc đã ẩn → 400; nhân sự không tồn tại → 404.
- Given sửa/xóa bản ghi thuộc nhân sự khác (id bản ghi không khớp `employeeId` trên URL) → 404.
- Given xóa → hỏi xác nhận, xóa cứng bản ghi, ghi audit kèm dữ liệu cũ.
- Given VIEWER mở tab → chỉ xem, không có nút thêm/sửa/xóa.

**US-06 Tập tin đính kèm.** Là HR, tôi muốn đính kèm tài liệu (bằng, quyết định…) vào hồ sơ.
- Given tệp đúng loại ≤ 10 MB + chọn loại tài liệu → 201; sai loại/quá cỡ → 400.
- Given tải xuống → nhận đúng tệp với tên gốc; người chưa đăng nhập → 401. Given xóa bản ghi → tệp bị xóa khỏi ổ đĩa.

**US-07 Thêm chức năng mới (kỹ thuật).** Là lập trình viên, tôi muốn thêm chức năng mới theo checklist.
- Given làm đủ các bước mục 5.5 cho một chức năng mẫu → tab mới tự xuất hiện trên form, API CRUD + danh mục hoạt động, test chung (generic) tự chạy cho chức năng đó, không sửa file chung nào ngoài 2 file đăng ký (`registry.ts` backend, `schema.prisma`).

**US-08 Tìm kiếm & danh sách.** Là người dùng (mọi vai trò), tôi muốn tìm và lọc nhân sự.
- Given từ khóa → tìm không phân biệt hoa/thường trên họ tên, mã CBVC, mã 2, điện thoại, CCCD.
- Lọc theo: đơn vị, khoa/phòng, loại nhân viên, chức vụ, chức danh nghề nghiệp, giới tính, trạng thái (mặc định `WORKING`), khoảng tuổi.
- Phân trang `pageSize` mặc định 20, tối đa 100 (lớn hơn → giới hạn 100); có tổng số; sắp xếp theo họ tên/mã/ngày sinh.
- Given không có kết quả → "Không tìm thấy nhân sự phù hợp" + nút xóa bộ lọc. Given lỗi mạng → thông báo lỗi + nút thử lại.

**US-09 Xem hồ sơ.** Là người dùng, tôi muốn xem toàn bộ hồ sơ một nhân sự (thông tin chính + các tab chức năng) ở chế độ chỉ đọc. Given id không tồn tại → trang 404.

**US-10 Xuất Excel.** Là người dùng, tôi muốn xuất danh sách đang lọc ra Excel.
- Given bộ lọc hiện tại → tải `.xlsx` tên `danh-sach-nhan-su-YYYYMMDD.xlsx`, có dòng tiêu đề tiếng Việt, ngày dạng `dd/MM/yyyy`, danh mục hiện **tên** (không hiện id); tối đa 5.000 dòng (vượt → 400 "Vui lòng thu hẹp bộ lọc").
- Given không có kết quả → tệp chỉ có dòng tiêu đề.

**US-11 Thống kê.** Là người dùng, tôi muốn xem thống kê nhân sự đang làm việc.
- Số lượng theo khoa/phòng, theo loại nhân viên, theo giới tính, theo nhóm tuổi (`<30`, `30–39`, `40–49`, `50–59`, `≥60`, tính theo ngày hiện tại giờ VN); có tổng; lọc theo đơn vị.
- Given không có dữ liệu → hiển thị 0 / trạng thái rỗng, không lỗi. Tổng mỗi bảng thống kê = tổng nhân sự `WORKING` cùng bộ lọc.

**US-12 Nhật ký thay đổi.** Là Admin, tôi muốn biết ai đã sửa gì.
- Given mọi thao tác tạo/sửa/xóa (hồ sơ, bản ghi chức năng, danh mục, tài khoản) → ghi `AuditLog` (người, thời điểm, bảng, id, hành động, dữ liệu trước/sau dạng JSON, chỉ các trường thay đổi khi sửa).
- Admin xem danh sách audit lọc theo bảng/người/khoảng ngày/nhân sự; trên trang hồ sơ có mục "Lịch sử thay đổi" (chỉ Admin).

**US-13 Quản lý tài khoản.** Là Admin, tôi muốn tạo tài khoản, đổi vai trò, khóa/mở, đặt lại mật khẩu. Given Admin tự khóa/tự hạ quyền chính mình → 400. Mật khẩu ≥ 8 ký tự có chữ và số, nếu không → 400.

---

## 4. Giả định & ràng buộc

**Giả định:** A1 — các mục Q1–Q9. A2 — Múi giờ `Asia/Ho_Chi_Minh`; tuổi tính ở backend. A3 — Ngày hiển thị `dd/MM/yyyy`, API dùng `YYYY-MM-DD`. A4 — Seed: `admin`/`Admin@123` (chỉ dev), 1 HR, 1 VIEWER, 2 đơn vị, 8 khoa/phòng, danh mục dùng chung đầy đủ (54 dân tộc, tôn giáo phổ biến…), danh mục chức năng, 50 nhân sự mẫu có bản ghi chức năng.

**Phân quyền:**

| Thao tác | ADMIN | HR | VIEWER |
|----------|:-----:|:--:|:------:|
| Xem danh sách, hồ sơ, thống kê, xuất Excel, tải tệp đính kèm | ✔ | ✔ | ✔ |
| Thêm/sửa hồ sơ, bản ghi chức năng, ảnh, tệp | ✔ | ✔ | ✘ |
| Quản lý danh mục | ✔ | ✔ | ✘ |
| Tài khoản, xem audit | ✔ | ✘ | ✘ |

**Ràng buộc phi chức năng:**
- Web, Chrome/Edge/Firefox mới nhất, tối ưu chiều rộng ≥ 1280px.
- Hiệu năng (seed mở rộng 3.000 nhân sự, mỗi người ~10 bản ghi chức năng): danh sách/tìm kiếm ≤ 500 ms p95; thống kê ≤ 1 s; xuất 3.000 dòng ≤ 5 s.
- Bảo mật: bcrypt (cost 10); JWT HS256, `JWT_SECRET` bắt buộc (thiếu → không khởi động); kiểm tra quyền ở backend mọi endpoint; validate Zod; tệp tải lên đổi tên ngẫu nhiên (UUID), kiểm tra MIME + phần mở rộng, không phục vụ thư mục `uploads/` dạng tĩnh công khai (chỉ qua API có xác thực).
- Chất lượng: TypeScript `strict`, ESLint sạch, test backend cho mọi tiêu chí có mã HTTP.
- CSDL: chỉ dùng tính năng Prisma tương thích cả SQLite và PostgreSQL (không raw SQL đặc thù, enum lưu `String` + Zod). Tìm không phân biệt hoa/thường: lưu thêm cột `searchText` (chuẩn hóa chữ thường, bỏ dấu) vì SQLite không hỗ trợ `mode: insensitive`.

---

## 5. Kiến trúc

### 5.1 Công nghệ
| Lớp | Công nghệ |
|-----|-----------|
| Ngôn ngữ | TypeScript cả 2 phía, Node.js 20, npm workspaces (`backend`, `frontend`), `concurrently` |
| Backend | Express 4, Prisma, SQLite (`backend/prisma/dev.db`), Zod, jsonwebtoken, bcryptjs, multer (upload), exceljs (xuất Excel), date-fns-tz |
| Test backend | Vitest + Supertest, DB SQLite riêng cho test |
| Frontend | React 18 + Vite, React Router 6, TanStack Query 5, React Hook Form + Zod, Tailwind CSS 3 |
| Test frontend | Vitest + React Testing Library; Playwright smoke |

**Chuyển PostgreSQL:** đổi `provider = "postgresql"` + `DATABASE_URL`, chạy `prisma migrate dev` tạo migration mới. Không cần sửa code nếu tuân thủ ràng buộc CSDL ở mục 4.

### 5.2 Cấu trúc thư mục
```
hr-manager/
├── package.json  README.md
├── docs/  PLAN.md  UI-SPEC.md  REVIEW.md  ADD-FUNCTION.md (hướng dẫn mục 5.5, task B15)
├── backend/
│   ├── .env.example  prisma/{schema.prisma, migrations/, seed/ (index.ts + 1 file/danh mục)}
│   ├── uploads/{photos,attachments}/        # gitignore
│   ├── src/
│   │   ├── app.ts server.ts config.ts
│   │   ├── lib/        prisma.ts errors.ts pagination.ts audit.ts search-text.ts age.ts excel.ts upload.ts
│   │   ├── middleware/ auth.ts rbac.ts validate.ts errorHandler.ts
│   │   ├── modules/    auth/ users/ units/ departments/ lookups/ employees/ stats/ audit/
│   │   └── functions/                       # PHÂN HỆ CHỨC NĂNG (registry)
│   │       ├── types.ts                     # FunctionDefinition, FieldDef
│   │       ├── build-schema.ts              # FieldDef[] -> Zod
│   │       ├── router-factory.ts            # sinh route catalog + records
│   │       ├── registry.ts                  # danh sách định nghĩa đã đăng ký
│   │       └── defs/ qualifications.ts work-history.ts rewards.ts disciplines.ts
│   │                 assets.ts incomes.ts family.ts party-union.ts attachments.ts
│   └── tests/ helpers.ts  *.test.ts  functions.generic.test.ts (chạy lặp cho mọi def)
└── frontend/src/
    ├── api/ auth/ types/ utils/
    ├── components/ layout/  ui/ (Button, Input, Combobox tìm kiếm, DateInput, Table, Modal, Tabs, Pagination, EmptyState, Toast, ConfirmDialog, PhotoUpload)
    ├── features/functions/
    │   ├── FunctionTab.tsx                  # bảng + modal form, sinh từ metadata
    │   ├── FieldRenderer.tsx                # text/textarea/number/date/boolean/catalog/file
    │   └── overrides.ts                     # (tùy chọn) component riêng theo key
    └── pages/ login/ employees/ (List, Edit, View) catalogs/ stats/ users/ audit/ errors/
```

### 5.3 Quy ước API
- Tiền tố `/api`, JSON. Lỗi: `{ "error": { "code", "message" (tiếng Việt), "details": { field: msg } } }`. 500 không lộ stack.
- Phân trang: `page`, `pageSize` → `{ data, total, page, pageSize }`.

### 5.4 Mô hình dữ liệu (Prisma)
Quy ước: `id Int` tự tăng; mọi bảng có `createdAt`, `updatedAt`; bảng nghiệp vụ có `createdById?`, `updatedById?` (FK User). Enum = `String` + Zod.

**5.4.1 Hệ thống & danh mục chung**
- `User`: `username` (unique), `fullName`, `passwordHash`, `role` (`ADMIN`|`HR`|`VIEWER`), `isActive`.
- `AuditLog`: `userId`, `action` (`CREATE`|`UPDATE`|`DELETE`), `entity` (tên bảng), `entityId`, `employeeId?` (để lọc theo nhân sự), `before?`/`after?` (JSON chuỗi), `createdAt`. Index (`entity`,`entityId`), (`employeeId`).
- `Unit` (đơn vị trực thuộc): `code` unique, `name`, `sortOrder`, `isActive`.
- `Department` (khoa/phòng): `unitId` FK, `code` unique, `name`, `sortOrder`, `isActive`.
- `LookupItem` (danh mục dùng chung): `type`, `code`, `name`, `sortOrder`, `isActive`; unique(`type`,`code`). Các `type`: `POSITION` (chức vụ), `PROFESSIONAL_TITLE` (chức danh nghề nghiệp), `EMPLOYEE_TYPE` (loại nhân viên: viên chức, HĐ chuyên môn, HĐ phục vụ…), `LABOR_TYPE`, `MAIN_JOB`, `ETHNICITY`, `NATIONALITY`, `RELIGION`, `MARITAL_STATUS`, `EDUCATION_LEVEL` (trình độ văn hóa), `MEDICAL_SPECIALTY_TYPE`, `SPECIALTY_GROUP`, `STATE_MGMT_GROUP`, `LEADERSHIP_GROUP`, `ISSUE_PLACE` (nơi cấp CCCD). Danh sách `type` khai báo 1 chỗ: `backend/src/modules/lookups/types.ts`.

**5.4.2 `Employee` (hồ sơ chính)** — tab: [Đầu form] / [TT1] / [TT2]
- [Đầu] `fullName`, `staffCode` (mã CBVC, unique), `code2?`, `alias?` (bí danh), `gender` (`MALE`|`FEMALE`), `dateOfBirth`, `photoPath?`, `unitId` FK Unit, `departmentId` FK Department, `positionId?`, `professionalTitleId?`, `employeeTypeId`, `laborTypeId?`, `mainJobId?` (các FK → LookupItem), `officialDate?` (ngày làm chính thức), `initialStartDate?` (ngày vào làm ban đầu), `status` (`WORKING`|`LEFT`), `leftDate?`.
- [TT1] `email?`, `phone?`, `ethnicityId?`, `nationalityId?`, `religionId?`, `idNumber?` (CMND/CCCD, unique khi có), `idIssueDate?`, `idIssuePlaceId?`, `socialInsuranceNo?`, `socialInsuranceDate?`, `healthInsuranceNo?`, `maritalStatusId?`, `educationLevelId?`.
- [TT2] `permanentAddress?`, `temporaryAddress?`, `hometown?` (quê quán), `birthPlace?`, `medicalSpecialtyTypeId?`, `specialtyGroupId?`, `stateMgmtGroupId?`, `leadershipGroupId?`, `note?`, `evaluation?` (nhận xét đánh giá).
- Hệ thống: `searchText` (họ tên + mã + mã 2 + bí danh + điện thoại + CCCD, chữ thường bỏ dấu). Index: `departmentId`, `employeeTypeId`, `status`, `dateOfBirth`.
- Ràng buộc: `departmentId` phải thuộc `unitId`; mỗi FK LookupItem phải đúng `type` (kiểm tra ở service).

**5.4.3 Chức năng chi tiết** — mỗi chức năng có 2 bảng theo mẫu:
- Bảng danh mục `<Fn>Catalog`: `code` unique, `name`, `sortOrder`, `isActive`.
- Bảng dữ liệu `<Fn>Record`: `employeeId` FK (onDelete Restrict), `catalogId` FK `<Fn>Catalog`, các trường riêng, `note?`, `createdById`, `updatedById`. Index `employeeId`.

| key (URL) | Tab | Danh mục (ý nghĩa) | Trường riêng của bản ghi (đề xuất) |
|-----------|-----|-------------------|-------------------------------|
| `qualifications` | Bằng cấp | Loại bằng/trình độ (Tiến sĩ, CKII, Thạc sĩ, CKI, Đại học, Cao đẳng, Chứng chỉ…) | `major`* (chuyên ngành), `school`, `trainingMode` (chính quy/vừa làm vừa học…), `graduationYear`, `ranking`, `certificateNo`, `issueDate` |
| `work-history` | Quá trình công tác | Loại quá trình (tuyển dụng, điều động, bổ nhiệm, biệt phái…) | `fromDate`*, `toDate`, `workplace`*, `positionText`, `decisionNo`, `decisionDate` |
| `rewards` | Khen thưởng | Hình thức khen thưởng | `date`*, `level` (cấp khen), `decisionNo`, `content`* |
| `disciplines` | Kỷ luật | Hình thức kỷ luật | `date`*, `decisionNo`, `reason`*, `endDate` |
| `assets` | Tài sản | Loại tài sản (nhà, đất, xe…) | `description`*, `value` (VND, số nguyên ≥ 0), `declaredDate` |
| `incomes` | Nguồn thu nhập | Loại thu nhập | `year`*, `amount`* (VND, số nguyên ≥ 0), `source` |
| `family` | Gia đình | Quan hệ (cha, mẹ, vợ, chồng, con…) | `fullName`*, `birthYear`, `occupation`, `address`, `isDependent` (bool) |
| `party-union` | Đảng/Đoàn | Loại (vào Đảng, Đảng chính thức, vào Đoàn, Công đoàn…) | `date`*, `place`, `cardNo`, `roleText` |
| `attachments` | Tập tin đính kèm | Loại tài liệu | `fileName`* (tên gốc), `filePath`*, `mimeType`, `size`, `description` |

`*` = bắt buộc; `catalogId` luôn bắt buộc. Tab "Thông tin 1/2" là phần của `Employee`, không phải chức năng.

### 5.5 Registry chức năng & cách thêm chức năng mới
`FunctionDefinition` (backend `functions/types.ts`) gồm: `key`, `label`, `catalogLabel`, `tabOrder`, `catalogModel`/`recordModel` (tên delegate Prisma), `fields: FieldDef[]` (`name`, `label`, `type`: `text|textarea|number|money|date|year|boolean|file`, `required`, `maxLength`, `min`/`max`, `showInList`), `defaultSort`, `hasFile?`.
- `router-factory.ts` sinh route catalog + records (mục 5.6) từ định nghĩa, tự áp RBAC, validate (Zod sinh từ `fields`), audit, kiểm tra `catalogId` tồn tại & `isActive`, kiểm tra bản ghi thuộc `employeeId`.
- `GET /api/functions` trả metadata (không gồm tên model) → frontend tự dựng tab, bảng, form, dropdown; frontend **không** cần định nghĩa riêng, trừ khi muốn giao diện đặc biệt (`overrides.ts`).
- Test `functions.generic.test.ts` lặp qua `registry` và chạy bộ kiểm thử US-05 cho từng chức năng.

**Checklist thêm chức năng mới** (ghi chi tiết trong `docs/ADD-FUNCTION.md`, task B15):
1. `schema.prisma`: thêm 2 model `<Fn>Catalog`, `<Fn>Record` theo mẫu 5.4.3 + quan hệ ngược trong `Employee`; `npx prisma migrate dev --name add_<fn>`.
2. Tạo `backend/src/functions/defs/<key>.ts` (copy mẫu `_template.ts`).
3. Thêm 1 dòng import vào `backend/src/functions/registry.ts`.
4. (Tùy chọn) seed danh mục: `backend/prisma/seed/<key>.ts`.
5. Chạy `npm test -w backend` — test generic tự bao phủ chức năng mới. Tab tự xuất hiện trên frontend.

### 5.6 API chính
| Method | Đường dẫn | Quyền | Mô tả |
|--------|-----------|-------|-------|
| GET | `/api/health` | công khai | |
| POST | `/api/auth/login`; GET `/api/auth/me`; POST `/api/auth/change-password` | — / đăng nhập | |
| GET/POST, PATCH | `/api/users`, `/api/users/:id` (+ `/reset-password`) | ADMIN | Tài khoản |
| GET/POST, PATCH/DELETE | `/api/units`, `/api/units/:id` | đọc: mọi vai trò; ghi: ADMIN, HR | Đơn vị |
| GET/POST, PATCH/DELETE | `/api/departments` (`?unitId=`), `/api/departments/:id` | như trên | Khoa/phòng |
| GET | `/api/lookups/types` | mọi vai trò | Danh sách `type` + nhãn |
| GET/POST, PATCH/DELETE | `/api/lookups/:type` (`?q=&active=`), `/api/lookups/:type/:id` | như trên | Danh mục dùng chung |
| GET | `/api/employees` | mọi vai trò | `q, unitId, departmentId, employeeTypeId, positionId, professionalTitleId, gender, status, ageFrom, ageTo, sort, page, pageSize` |
| GET | `/api/employees/export` | mọi vai trò | Cùng bộ lọc → `.xlsx` |
| POST / GET / PATCH | `/api/employees`, `/api/employees/:id` | ghi: ADMIN, HR | Hồ sơ chính (GET trả kèm tên danh mục) |
| PUT / GET | `/api/employees/:id/photo` | ghi: ADMIN, HR | Tải lên (multipart) / lấy ảnh |
| GET | `/api/functions` | mọi vai trò | Metadata registry |
| GET/POST, PATCH/DELETE | `/api/functions/:key/catalog`, `/api/functions/:key/catalog/:id` | đọc: mọi vai trò; ghi: ADMIN, HR | Danh mục của chức năng |
| GET/POST, PATCH/DELETE | `/api/employees/:id/functions/:key`, `/api/employees/:id/functions/:key/:recordId` | như trên | Bản ghi chức năng (POST/PATCH multipart nếu `hasFile`) |
| GET | `/api/employees/:id/functions/attachments/:recordId/download` | mọi vai trò | Tải tệp |
| GET | `/api/stats/summary?unitId=` | mọi vai trò | `{ total, byDepartment[], byEmployeeType[], byGender[], byAgeGroup[] }` |
| GET | `/api/audit` (`?entity=&userId=&employeeId=&from=&to=`) | ADMIN | Nhật ký |

`:key` không có trong registry → 404.

### 5.7 Màn hình (chi tiết trong UI-SPEC)
`/login`; `/employees` (danh sách + lọc + xuất Excel); `/employees/new`, `/employees/:id/edit` (form "Cập nhật thông tin nhân viên": ảnh + thông tin chính ở đầu; tab Thông tin 1, Thông tin 2, rồi tab các chức năng theo `tabOrder`); `/employees/:id` (xem chỉ đọc, cùng bố cục); `/catalogs` (đơn vị, khoa/phòng, danh mục dùng chung, danh mục chức năng — một màn hình chung); `/stats`; `/users`, `/audit` (ADMIN); `/403`, `404`.

---

## 6. Danh sách task

Quy ước: mỗi task một phiên; task BACKEND kèm test Vitest/Supertest, `npm test -w backend` xanh mới đánh dấu `[x]`. Task [FRONTEND] chỉ bắt đầu khi task [UI-DESIGN] ghi ở "Phụ thuộc" xong. Task [UI-DESIGN] do `ui-ux-designer` làm, chỉ ghi `docs/UI-SPEC.md`, làm song song BACKEND.

### 6.1 [BACKEND]
- [ ] B01 — Khởi tạo monorepo & backend
  Phụ thuộc: — | Agent: coder | File: `package.json`, `.gitignore`, `backend/{package.json,tsconfig.json,vitest.config.ts,.env.example}`, `backend/src/{app,server,config}.ts`, `backend/src/lib/errors.ts`, `backend/src/middleware/errorHandler.ts`
  Xong khi: `npm install` gốc chạy được; `GET /api/health` 200; route lạ 404 đúng định dạng lỗi; thiếu `JWT_SECRET` → thoát kèm thông báo; `.gitignore` loại `node_modules`, `.env`, `*.db`, `uploads/`; 1 test health xanh.

- [ ] B02 — Prisma schema lõi + helpers test
  Phụ thuộc: B01 | Agent: coder | File: `backend/prisma/schema.prisma`, `backend/src/lib/{prisma,search-text,age}.ts`, `backend/src/modules/lookups/types.ts`, `backend/tests/helpers.ts`
  Xong khi: có model User, AuditLog, Unit, Department, LookupItem, Employee đủ trường 5.4.1–5.4.2, unique/index đúng; migrate tạo DB; unit test `searchText("Nguyễn Văn Ấn")` = `"nguyen van an"` và `age()` đúng ở ranh giới sinh nhật (giờ VN); helpers reset DB + tạo user/token theo vai trò.

- [ ] B03 — Xác thực, RBAC, quản lý tài khoản
  Phụ thuộc: B02 | Agent: coder | File: `backend/src/modules/{auth,users}/*`, `backend/src/middleware/{auth,rbac,validate}.ts`
  Xong khi: test US-01 (200, 401 cùng thông báo, 403 bị khóa, 401 token hết hạn, VIEWER ghi → 403, HR gọi `/api/users` → 403) và US-13 (tự khóa/tự hạ 400, mật khẩu yếu 400); không response nào chứa `passwordHash`.

- [ ] B04 — Thư viện audit
  Phụ thuộc: B03 | Agent: coder | File: `backend/src/lib/audit.ts`, `backend/src/modules/audit/*`
  Xong khi: hàm `audit(tx, {...})` dùng trong transaction, UPDATE chỉ lưu trường thay đổi; tài khoản (B03) đã ghi audit; `GET /api/audit` lọc + phân trang; HR/VIEWER → 403 (US-12 phần API).

- [ ] B05 — API Đơn vị, Khoa/phòng, Danh mục dùng chung
  Phụ thuộc: B04 | Agent: coder | File: `backend/src/modules/{units,departments,lookups}/*`
  Xong khi: test US-02: 201, mã trùng 409, thiếu trường 400, xóa khi đang dùng 409 kèm số bản ghi, xóa đơn vị còn khoa 409, `isActive=false` ẩn khỏi `?active=true`; `type` không hợp lệ 404; VIEWER ghi 403; có audit.

- [ ] B06 — API hồ sơ chính (CRUD + danh sách/tìm kiếm/lọc)
  Phụ thuộc: B05 | Agent: coder | File: `backend/src/modules/employees/{routes,service,schemas}.ts`, `backend/src/lib/pagination.ts`
  Xong khi: test US-03 (bắt buộc, 409 mã CBVC/CCCD, 400 theo từng quy tắc, khoa không thuộc đơn vị 400, LookupItem sai `type` 400, nghỉ việc), US-08 (tìm có/không dấu, mọi bộ lọc, tuổi, mặc định WORKING, pageSize>100 → 100, sắp xếp), US-09 (GET kèm tên danh mục, 404); `searchText` cập nhật khi sửa; audit kèm `employeeId`.

- [ ] B07 — Ảnh đại diện
  Phụ thuộc: B06 | Agent: coder | File: `backend/src/lib/upload.ts`, `backend/src/modules/employees/photo.ts`
  Xong khi: test US-04 (JPG/PNG ≤ 2 MB 200; sai loại/ > 2 MB 400; ảnh cũ bị xóa; GET không token 401; VIEWER PUT 403).

- [ ] B08 — Khung registry chức năng
  Phụ thuộc: B04, B06 | Agent: coder | File: `backend/src/functions/{types,build-schema,router-factory,registry}.ts`, `backend/src/functions/defs/_template.ts`, `backend/tests/functions.generic.test.ts`
  Xong khi: có 1 chức năng mẫu `qualifications` (2 model trong schema + def) chạy qua factory; `GET /api/functions` trả metadata; test generic lặp mọi def bao phủ US-05 (201, 400 thiếu trường/danh mục ẩn, 404 nhân sự, 404 bản ghi khác nhân sự, xóa có audit, VIEWER 403) và US-02 cho danh mục chức năng; `:key` lạ 404; unit test `build-schema` cho từng `type` field.

- [ ] B09 — Chức năng nhóm 1: Quá trình công tác, Gia đình, Đảng/Đoàn
  Phụ thuộc: B08 | Agent: coder | File: `schema.prisma` (6 model), `backend/src/functions/defs/{work-history,family,party-union}.ts`, `registry.ts`
  Xong khi: test generic xanh cho 3 chức năng; thêm test riêng: `toDate` < `fromDate` → 400 (work-history).

- [ ] B10 — Chức năng nhóm 2: Khen thưởng, Kỷ luật, Tài sản, Nguồn thu nhập
  Phụ thuộc: B08 | Agent: coder | File: `schema.prisma` (8 model), `backend/src/functions/defs/{rewards,disciplines,assets,incomes}.ts`, `registry.ts`
  Xong khi: test generic xanh cho 4 chức năng; tiền âm/thập phân → 400.

- [ ] B11 — Chức năng Tập tin đính kèm (có file)
  Phụ thuộc: B07, B08 | Agent: coder | File: `schema.prisma` (2 model), `backend/src/functions/defs/attachments.ts`, `router-factory.ts` (nhánh `hasFile`), `registry.ts`
  Xong khi: test US-06 (đúng loại ≤ 10 MB 201; sai loại/quá cỡ 400; tải xuống đúng nội dung + header tên gốc UTF-8; không token 401; xóa bản ghi xóa tệp).

- [ ] B12 — Xuất Excel
  Phụ thuộc: B06 | Agent: coder | File: `backend/src/lib/excel.ts`, `backend/src/modules/employees/export.ts`
  Xong khi: test US-10 (đọc lại tệp bằng exceljs: tiêu đề tiếng Việt, tên danh mục, ngày `dd/MM/yyyy`, đúng bộ lọc; rỗng chỉ tiêu đề; > 5.000 dòng 400); 3.000 dòng ≤ 5 s.

- [ ] B13 — Thống kê
  Phụ thuộc: B06 | Agent: coder | File: `backend/src/modules/stats/*`
  Xong khi: test US-11 với dữ liệu cố định (đếm đúng từng nhóm, ranh giới tuổi 29/30 và 59/60, chỉ WORKING, lọc `unitId`, tổng mỗi nhóm = total, DB rỗng trả 0).

- [ ] B14 — Seed dữ liệu mẫu + seed mở rộng
  Phụ thuộc: B09, B10, B11 | Agent: coder | File: `backend/prisma/seed/*`, `backend/package.json` (script `seed`, `seed:large`)
  Xong khi: `npm run seed -w backend` tạo dữ liệu theo A4, chạy 2 lần không lỗi/không trùng; `seed:large` tạo 3.000 nhân sự để đo hiệu năng; test đo danh sách/tìm kiếm ≤ 500 ms, thống kê ≤ 1 s trên dữ liệu lớn.

- [ ] B15 — Tài liệu thêm chức năng + nghiệm thu US-07
  Phụ thuộc: B11 | Agent: coder | File: `docs/ADD-FUNCTION.md`, `README.md`
  Xong khi: tài liệu ghi đủ checklist 5.5 kèm ví dụ; kiểm chứng bằng cách thêm thử chức năng giả trong nhánh/thư mục tạm theo đúng checklist → test generic xanh, rồi gỡ bỏ (ghi kết quả vào README mục "Mở rộng"); README có cách cài, chạy, tài khoản seed, chuyển PostgreSQL.

### 6.2 [UI-DESIGN] (ui-ux-designer → `docs/UI-SPEC.md`)
- [ ] U01 — Hệ thống thiết kế, layout, đăng nhập, trang lỗi
  Phụ thuộc: PLAN được duyệt | Xong khi: có token màu/chữ/khoảng cách cho Tailwind, sidebar + header, trạng thái loading/rỗng/lỗi chuẩn, component Combobox tìm kiếm (gõ ≥ 1 ký tự lọc, điều hướng phím, hiển thị mục đã ẩn ở bản ghi cũ).
- [ ] U02 — Danh sách nhân sự & bộ lọc & xuất Excel
  Phụ thuộc: U01 | Xong khi: mô tả cột, bộ lọc, phân trang, trạng thái rỗng/lỗi, nút xuất, ẩn nút ghi với VIEWER.
- [ ] U03 — Form "Cập nhật thông tin nhân viên" (đầu form + ảnh + tab TT1/TT2) và trang xem
  Phụ thuộc: U01 | Xong khi: bố trí đủ mọi trường 5.4.2 theo nhóm, hiển thị lỗi theo trường, cảnh báo rời trang khi chưa lưu, chế độ chỉ đọc.
- [ ] U04 — Tab chức năng chung (bảng + modal thêm/sửa + xác nhận xóa) và tab tệp đính kèm
  Phụ thuộc: U03 | Xong khi: quy tắc hiển thị cho mỗi `type` field, cách cột được chọn (`showInList`), upload/tải tệp.
- [ ] U05 — Quản lý danh mục, thống kê, tài khoản, audit
  Phụ thuộc: U01 | Xong khi: màn hình danh mục chung (chọn nhóm danh mục bên trái, bảng bên phải), thống kê (bảng + biểu đồ cột/tròn đơn giản), users, audit (bảng + xem diff trước/sau).

### 6.3 [FRONTEND]
- [ ] F01 — Khởi tạo frontend
  Phụ thuộc: B01 | Agent: coder | File: `frontend/{package.json,vite.config.ts,tailwind.config.ts,index.html}`, `frontend/src/{main,App}.tsx`
  Xong khi: `npm run dev` gốc chạy cả 2 phía; proxy `/api` hoạt động; 1 test RTL xanh.
- [ ] F02 — API client, xác thực, guard, layout, trang lỗi
  Phụ thuộc: F01, B03, U01 | File: `frontend/src/{api/client.ts,auth/*,router.tsx,components/layout/*,pages/{login,errors}/*}`
  Xong khi: đăng nhập/đăng xuất; 401 → về `/login`; route ADMIN với HR → trang 403; hook `useCan(action)` ẩn nút ghi với VIEWER.
- [ ] F03 — Bộ component UI dùng chung
  Phụ thuộc: F01, U01 | File: `frontend/src/components/ui/*`
  Xong khi: test RTL cho Combobox (lọc theo từ khóa không dấu, chọn bằng phím, xóa chọn), Pagination, ConfirmDialog, DateInput (`dd/MM/yyyy` ↔ `YYYY-MM-DD`).
- [ ] F04 — Trang danh sách nhân sự + xuất Excel
  Phụ thuộc: F02, F03, B06, B12, U02 | File: `frontend/src/pages/employees/List.tsx`, `frontend/src/api/employees.ts`
  Xong khi: bộ lọc đồng bộ URL query; phân trang; rỗng/lỗi + thử lại; nút xuất tải tệp theo bộ lọc hiện tại.
- [ ] F05 — Form hồ sơ chính (tạo/sửa) + ảnh
  Phụ thuộc: F03, B06, B07, U03 | File: `frontend/src/pages/employees/Edit.tsx`, `frontend/src/components/ui/PhotoUpload.tsx`
  Xong khi: đủ trường, dropdown khoa/phòng lọc theo đơn vị đã chọn; lỗi 400/409 hiện tại trường; ảnh xem trước + kiểm tra ≤ 2 MB phía client; cảnh báo rời trang chưa lưu.
- [ ] F06 — Tab chức năng sinh từ metadata
  Phụ thuộc: F05, B08, U04 | File: `frontend/src/features/functions/{FunctionTab,FieldRenderer}.tsx`, `overrides.ts`, `frontend/src/api/functions.ts`
  Xong khi: tab tự sinh theo `GET /api/functions` (`tabOrder`); thêm/sửa/xóa bản ghi; test RTL với metadata giả có đủ mọi `type` field; thêm def mới ở backend → tab xuất hiện không sửa frontend.
- [ ] F07 — Tab tệp đính kèm
  Phụ thuộc: F06, B11 | File: `FieldRenderer.tsx` (type `file`), `overrides.ts` nếu cần
  Xong khi: upload có thanh tiến trình/khóa nút khi đang gửi, kiểm tra loại & ≤ 10 MB phía client, tải xuống đúng tên.
- [ ] F08 — Trang xem hồ sơ (chỉ đọc) + lịch sử thay đổi
  Phụ thuộc: F06, B04, U03 | File: `frontend/src/pages/employees/View.tsx`
  Xong khi: VIEWER xem đủ thông tin & tab, không có nút ghi; ADMIN thấy "Lịch sử thay đổi"; id lạ → 404.
- [ ] F09 — Quản lý danh mục
  Phụ thuộc: F03, B05, B08, U05 | File: `frontend/src/pages/catalogs/*`
  Xong khi: CRUD đơn vị, khoa/phòng, mọi `type` LookupItem và danh mục mọi chức năng (lấy từ metadata) trên 1 màn hình; lỗi 409 "đang sử dụng" hiển thị rõ; bật/tắt `isActive`.
- [ ] F10 — Thống kê
  Phụ thuộc: F02, B13, U05 | File: `frontend/src/pages/stats/*`
  Xong khi: 4 nhóm thống kê + tổng, lọc đơn vị, trạng thái rỗng.
- [ ] F11 — Tài khoản & nhật ký (ADMIN)
  Phụ thuộc: F02, B03, B04, U05 | File: `frontend/src/pages/{users,audit}/*`
  Xong khi: tạo/sửa vai trò/khóa/đặt lại mật khẩu; audit lọc + xem trước/sau.
- [ ] F12 — Kiểm thử cuối & E2E smoke
  Phụ thuộc: F04–F11, B14, B15 | File: `frontend/playwright.config.ts`, `frontend/e2e/*`
  Xong khi: Playwright: đăng nhập HR → tạo nhân sự → thêm 1 bản ghi Bằng cấp + 1 tệp → tìm thấy trong danh sách → xuất Excel → xem thống kê; đăng nhập VIEWER không thấy nút ghi; `npm test` gốc (backend + frontend) và `npm run lint` đều xanh.

### 6.4 Ánh xạ story → task
US-01: B03, F02 · US-02: B05, B08, F09 · US-03: B06, F05 · US-04: B07, F05 · US-05: B08–B10, F06 · US-06: B11, F07 · US-07: B08, B15, F06 · US-08: B06, F04 · US-09: B06, F08 · US-10: B12, F04 · US-11: B13, F10 · US-12: B04, F08, F11 · US-13: B03, F11 · Hiệu năng: B12, B14 · Tổng kiểm: F12.
