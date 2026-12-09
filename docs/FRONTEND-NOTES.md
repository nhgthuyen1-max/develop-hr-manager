# Ghi chú triển khai Frontend

Cập nhật theo từng task (F01–F14 hoàn thành). Người đọc tiếp theo: tester.

## Lệch UI-SPEC/backend

Khi UI-SPEC khác backend thật, frontend theo backend.

| # | UI-SPEC | Backend thật | Cách xử lý ở frontend |
|---|---------|--------------|------------------------|
| 1 | 5.6: `confirmText` "danh mục = tên; mục danh mục = mã" (không nêu đơn vị, khoa/phòng, danh mục chung) | `unit`, `department`, `lookup`, `function`, `employee`, `catalogItem` = **mã**; `field` = `key`; `catalog` = **tên**; `record` = `XOA` | `ConfirmDeleteDialog` không tự suy ra chuỗi: lấy `confirmText` từ response của `POST /api/delete-requests`. |
| 2 | 5.6: lỗi 400 = "token sai/hết hạn/đã dùng/confirmText sai" | Mọi trường hợp đều là 400 `VALIDATION_ERROR` với một câu chung ("Mã xác nhận xóa không hợp lệ, đã hết hạn hoặc chuỗi xác nhận không khớp"), không phân biệt được nguyên nhân | Mọi 400 ở bước 2 hiện câu của UI-SPEC "Phiên xác nhận đã hết hạn hoặc không hợp lệ…" + nút "Làm lại từ đầu". |
| 3 | 5.6: 409 hiện ở hộp 1 | 409 chỉ xuất hiện khi **tạo delete-request** (đơn vị còn khoa/phòng, danh mục đang gắn trường, bản ghi thuộc hồ sơ/chức năng đã xóa…); DELETE bước 2 cũng có thể 409 | Hộp 1 hiện `message`, ẩn "Tiếp tục", nút "Đóng". 409 ở bước 2 đưa người dùng về hộp 1 với cùng cách hiển thị. |
| 4 | 12: DELETE `lookups/:type/:id` | Mục danh mục chung đi qua route lồng; `entity` gửi cho delete-request là `lookup` (không có `type`) | `DeleteTarget` có thêm `lookupType` (bắt buộc khi `entity = 'lookup'`). Bảng entity → đường dẫn nằm ở `api/deleteRequests.ts` (`deletePath`), có test. |
| 5 | 5.6: props `entity,id,title,onDeleted,deleteUrl`; nút [Xóa] bên ngoài gọi delete-request, hiện "Đang kiểm tra…" | — | Đơn giản hóa: component được mount khi cần xóa, tự gọi delete-request lúc mở (hộp "Đang kiểm tra tác động…"). Props: `target`, `title`, `onClose`, `onDeleted`. Không cần `deleteUrl`. Cần `<ToastProvider>` bao ngoài. |
| 6 | 8.1: "429 … hiện `Retry-After` đổi ra phút" | Backend có hai thông điệp 429 (khóa theo tên / theo IP), đều mã `TOO_MANY_ATTEMPTS`, header `Retry-After` giây | Hiện nguyên `message` của backend + "Có thể thử lại sau khoảng N phút", khóa nút đăng nhập theo `Retry-After`. |
| 7 | 5.2: "401 (trừ `/auth/login`) → `/login` + toast hết phiên" | `GET /api/auth/me` cũng trả 401 khi chưa đăng nhập (trạng thái bình thường khi mở app) | Listener 401 bỏ qua `/auth/login` và `/auth/me`; chỉ các request khác mới xóa phiên + toast "Phiên đăng nhập đã hết hạn…". |
| 8 | 5.2: mã `ApiError` | Mã thật: 401 `UNAUTHENTICATED`, `INVALID_CREDENTIALS`; 403 `FORBIDDEN`, `PASSWORD_CHANGE_REQUIRED`, `ACCOUNT_DISABLED`; 400 `VALIDATION_ERROR` (có `details`); 429 `TOO_MANY_ATTEMPTS`; 503 `IMPORT_IN_PROGRESS`/`MAINTENANCE`/`MAINTENANCE_RESTORE_FAILED`; client thêm `NETWORK_ERROR` (status 0) | `ApiError {status, code, message, details, retryAfterS}`; `details` ép về `Record<string,string>`. |
| 9 | 8.1 / mục 14.9: giá trị `maintenance` của `/api/health` | Đã đối chiếu: đúng `OPEN \| IMPORTING \| RESTORING \| RESTORE_FAILED` (`GateState`) | Trang đăng nhập thay form bằng khối đỏ khi `RESTORE_FAILED` (từ health hoặc từ 503 `MAINTENANCE_RESTORE_FAILED` của login). |
| 10 | 2.4: `build` = `build:frontend` rồi backend; `test` gồm cả frontend | Đã làm đúng. Thêm `typecheck` và `lint` gốc | Xem mục "Lệnh". |

Mục 14 UI-SPEC: #2 (nhãn "Xóa khỏi danh sách") và #3 (tiến trình nhập chỉ ước lượng — việc của F13) đã được chốt; #9 đã đối chiếu (dòng 9 ở trên).

## Phục vụ tĩnh từ backend (F01)

Backend đã có sẵn (`backend/src/app.ts`): `express.static(frontend/dist)` + fallback `index.html` cho `GET/HEAD` không phải tệp, `/api/*` lạ → 404 JSON. Không phải sửa backend. Đã chạy thật `node backend/dist/server.js` với `frontend/dist`: `/`, `/employees/12/edit`, `/login` → 200 `text/html`; `/assets/<hash>.js` → 200 `application/javascript`; `/api/health` → 200 JSON; `/api/xyz` → 404 JSON. `npm run dev` gốc: Vite `:5173` proxy `/api` → `http://localhost:8080` (đổi bằng `VITE_API_TARGET`), kiểm tra `curl localhost:5173/api/health` ra JSON của backend.

## Công cụ / phụ thuộc

- Vite 8, Vitest 5 (jsdom), React 18.3, React Router 6.30 (data router, `createBrowserRouter`), TanStack Query 5, Tailwind 3.4, RHF + `@hookform/resolvers` + Zod 4, `lucide-react` (icon, đóng gói trong bundle).
- **TypeScript:** `typescript-eslint` cần JS API của TypeScript, TypeScript 7 (backend dùng `^7.0.2`) không có. Thêm `typescript@^6` vào devDependencies của gốc và `frontend` → hoisted ở gốc; backend vẫn chạy TS 7 (nằm ở `backend/node_modules/typescript`, `tsc -v` = 7.0.2). Đừng bỏ dòng này khi dọn package.json.
- ESLint chỉ cấu hình cho `frontend` (`frontend/eslint.config.js`). **Backend chưa có ESLint** (PLAN mục 4 nói "ESLint sạch" cho cả hai) — `npm run lint` gốc hiện chỉ chạy frontend; backend chỉ có `typecheck`. Cần quyết định có bổ sung ESLint cho backend ở F14 hay không.

## Lệnh

| Lệnh (thư mục gốc) | Việc |
|--------------------|------|
| `npm run dev` | backend (`:8080`) + frontend (`:5173`) cùng lúc (`concurrently`), mở `http://localhost:5173` |
| `npm run build` | `frontend/dist` rồi `backend/dist` |
| `npm test` | Vitest backend rồi Vitest frontend |
| `npm run typecheck` | `tsc --noEmit` cả hai |
| `npm run lint` | ESLint frontend |

## Cấu trúc đã có (F01–F03)

- `src/api/`: `client.ts` (`apiFetch`, `apiRequest`, `ApiError`, `onApiError` — nơi F13 gắn xử lý 503 toàn cục), `auth.ts`, `health.ts`, `deleteRequests.ts`, `errors.ts` (`errorMessage`, `errorCode`).
- `src/auth/`: `AuthProvider` (`useAuth`, `useIsAdmin`), `guards.tsx` (`RequireAuth`, `RequireAdmin`, `GuestOnly`).
- `src/router.tsx`: cây route theo UI-SPEC 4.1. Mọi route đã là trang thật (F04–F13); `PlaceholderPage` đã bị xóa. `src/test/` có `mockApi` (thay `fetch`) và `renderApp(path)` cho test RTL.
- `src/components/layout/`: `AppLayout` (skip link, sidebar theo vai trò, thanh trên với ô "Mở theo Mã CBVC" + phím `/`, menu người dùng, focus về `h1` khi đổi route), `PageHeader` (đặt `document.title`), `AuthCard`. `SystemStatusBanner` (F13) nằm ở đầu `<main>`.
- `src/components/ui/`: Button, Input (+`FieldShell`), Combobox, DateInput, Modal, Pagination, Table, Tabs, Toast (`useToast`), EmptyState/ErrorState/Skeleton, StaffLabel, ConfirmDeleteDialog.

## Chưa làm / đơn giản hóa so với UI-SPEC (có chủ đích)

- `DateInput` chưa có popover lịch (chỉ gõ `dd/MM/yyyy` có tự chèn `/`).
- Sidebar: ≥ 1280 px cố định 240 px; **dưới 1280 px là ngăn kéo** (chưa có chế độ thu gọn còn icon 64 px cho 1024–1279). Chưa có khối "Màn hình hẹp" (9.4). Cột đầu của `Table` chưa dính trái khi cuộn ngang.
- Chưa có: `TextArea`, `NumberInput`, `Checkbox/Switch`, `StatusChip`, `CopyButton`, `UnsavedChangesGuard` (làm cùng task dùng đến — F05/F06/F12), `PhotoUpload`/`FileUpload` (F05/F06).
- `jest-axe` cơ bản (F14): `src/a11y.test.tsx` kiểm trang đăng nhập và trang Hệ thống (tắt `color-contrast` vì jsdom không đo được). Các trang khác chưa có.
- Client gửi header `X-Requested-With` cho **mọi** request (kể cả GET) — vô hại, đơn giản hơn.
- Nếu đăng xuất phía server lỗi (mạng), phiên phía client vẫn bị xóa và hiện toast lỗi.

## F04 — Danh sách nhân sự

- Tệp: `pages/employees/{List,ExportDialog}.tsx`, `features/dynamic/FunctionFilter.tsx`, `api/{employees,functions,lookups}.ts`, `components/ui/Select.tsx`. Test dùng chung mới: `test/fixtures.ts` (dữ liệu mẫu), `mockApi` ghi thêm `query` của mỗi lời gọi.
- Mọi bộ lọc/sort/trang nằm trên URL (`useSearchParams`); `status=WORKING` là mặc định của backend nên **không** đưa lên URL. Đổi lọc xóa `page`. Ô tìm debounce 300 ms. Nút "Xóa bộ lọc" giữ lại `sort`.
- Lọc theo chức năng dùng khóa `ff.<fieldId>` (catalog = id mục, checkbox = `true|false`, text = chuỗi) và `ff.<fieldId>.from|.to` (number/date). `describeFieldFilters` dựng chip từ URL + `/api/functions`, nên chip vẫn đúng khi tải lại trang.
- Danh mục/đơn vị/khoa-phòng lấy bằng `?includeDeleted=true` (không dùng `active=true`) để giá trị hiện có của hồ sơ vẫn hiện "(đã ẩn)"/"(đã xóa)"; `Combobox` tự giấu mục ẩn khỏi danh sách chọn. Khoa/phòng gọi `/departments?unitId=` và bị khóa khi chưa chọn đơn vị.
- Backend trả đối tượng tham chiếu là `unit`, `department`, `employeeType`, `position`, `professionalTitle` (khóa `…Id` bỏ hậu tố `Id`; `idIssuePlaceId` → `idIssuePlace`).
- Xuất Excel dùng `fetch` → blob (`downloadBlob` trong `api/employees.ts`), tên tệp lấy từ `Content-Disposition` (`filename*` ưu tiên), không có thì `danh-sach-nhan-su-YYYYMMDD.xlsx`. `page/pageSize` không gửi khi xuất. Chặn trước ở client khi tổng > 5.000; tối đa 5 chức năng.
- Tên trang giữ "Danh sách nhân sự" (test đăng nhập đã dựa vào tiêu đề này), không phải "Nhân sự" như sơ đồ 8.3.
- Đơn giản hóa: chưa ẩn cột Chức vụ/Loại NV ở 1024–1279 px, chưa có nút "Bộ lọc (n)" gập dưới 1024 px, cột Mã CBVC chưa dính trái khi cuộn ngang (cùng ghi chú của `Table` ở F03). "Lọc theo chức năng" là khối mở ngay trong panel lọc chứ không phải popover nổi.

## F05 — Form hồ sơ, ảnh, tra theo Mã CBVC

- Tệp: `pages/employees/{Edit,ByCode,EmployeeFields,ChangeStaffCodeDialog,employeeForm}.tsx|ts`, `components/ui/{PhotoUpload,TextArea,RadioGroup,UnsavedChangesGuard,VersionConflictDialog}.tsx`, `ResourceNotFound` trong `pages/errors/ErrorPages.tsx`. Ô "Mở theo Mã CBVC" đã có từ F02 (`StaffCodeBox`, `maxLength` 20), F05 chỉ làm trang đích.
- Form dùng React Hook Form + Zod (`buildEmployeeSchema`) khớp backend: bắt buộc (họ tên, Mã CBVC, giới tính, ngày sinh, đơn vị, khoa/phòng, loại NV), ngày sinh không tương lai và ≥ 18 tuổi, ngày làm chính thức ≥ ngày vào làm, ngày nghỉ ≥ ngày vào làm, email/điện thoại/CCCD theo regex backend. Ô "Ngày nghỉ việc" chỉ hiện khi trạng thái = Nghỉ việc. Khoa/phòng chỉ liệt kê theo đơn vị; đổi đơn vị xóa khoa/phòng.
- `employeeForm.ts` là nơi duy nhất liệt kê trường + nhóm tab ("Thông tin 1/2"). `toPayload` chỉ gửi **trường đã đổi** so với `baseline` (xóa trắng gửi `null`), không bao giờ gửi `staffCode` khi sửa; đổi mã đi qua `ChangeStaffCodeDialog` (`PATCH {staffCode, version}`) và dùng `resetField` để không mất các chỉnh sửa khác chưa lưu.
- Lỗi backend: 400/409 có `details[key]` → `setError` tại trường (mở tab chứa lỗi + focus ô đầu tiên) kèm thanh "Có N lỗi cần sửa"; lỗi không gắn trường → khối lỗi đầu form. Xung đột phiên bản nhận biết bằng `status 409` + `code VERSION_CONFLICT` (409 khác như trùng Mã/CCCD là lỗi trường). Liên kết "Mở Thùng rác" hiện khi message chứa "Thùng rác" và là ADMIN.
- `useUnsavedChangesGuard(when)` (hook, thay cho component `UnsavedChangesGuard` của UI-SPEC vì cần `bypass()` để điều hướng sau khi lưu không bị chặn): chặn chuyển route nội bộ bằng `useBlocker` và `beforeunload`. F12 (Tài khoản) và F07 (modal bản ghi) dùng lại.
- `VersionConflictDialog` (5.5) dùng chung cho hồ sơ và bản ghi (`subject`).
- Chưa làm trong F05, để F07: tab chức năng khi **sửa** (khi tạo mới đã có tab mờ kèm tooltip "Lưu hồ sơ trước khi thêm dữ liệu này."). Nút "Xóa hồ sơ" không có ở trang sửa (đúng spec; thuộc F08).
- Ảnh: kiểm tra JPG/PNG ≤ 2 MB ở client, xem trước bằng `URL.createObjectURL`, `PUT /employees/:id/photo` (multipart `file`) tự gửi khi chọn; chưa có ảnh → chữ cái đầu. `photoUrl` của backend là `/api/employees/:id/photo` (cookie phiên đủ để `<img>` tải).
- `/employees/code/:staffCode`: chuẩn hóa (trim + hoa) rồi `GET /employees/by-code/:code`, `replace` sang `/employees/:id`, 404 hoặc mã > 20 ký tự → trang "Không tìm thấy hồ sơ" (nút về `/employees?q=<mã>`), không gọi API khi mã quá dài.
- Đơn giản hóa: không có popover lịch ở ô ngày (như F03); `Ctrl+S` gắn ở cấp `<form>` (chỉ khi focus nằm trong form).

## F06 — Bộ dựng trường động

- Tệp: `features/dynamic/{FieldInput,FieldDisplay,buildZod}`, `components/ui/{FileUpload,FileDownloadButton,NumberInput,Checkbox}.tsx`, `api/{functions,files,download}.ts`. Tệp kiểm thử: `features/dynamic/dynamic.test.tsx`.
- Biểu diễn giá trị **trong form** (`FieldValue`): text/number/date = chuỗi (số giữ nguyên chuỗi gõ để không nuốt số 0 đầu), catalog/file = id số hoặc `null`, checkbox = boolean. `toFormValues(fields, data)` (API → form) và `toRecordData(fields, values)` (form → `data` gửi backend: bỏ trường trống, parse số, trim text, checkbox luôn gửi boolean) là cặp chuyển đổi duy nhất; F07 dùng lại.
- `buildZod(fields)` bám đúng `dynamic-validator.ts`: bắt buộc `"<nhãn> là bắt buộc"`, text ≤ min(`maxLength`, 500 một dòng / 4.000 nhiều dòng), số `phải là số` / `phải là số nguyên` / `phải ≥ min` / `phải ≤ max`, ngày phải có thật. Checkbox bắt buộc chỉ cần là boolean (chưa tick = `false` vẫn hợp lệ). Thông điệp ngày dùng "dd/MM/yyyy" thay cho "YYYY-MM-DD" của backend vì người dùng thấy dạng đó.
- Catalog: `FieldInput` nhận `catalog` (danh mục của trường, tìm bằng `catalogFor(definition.catalogs, field)`); `Combobox` giấu mục ẩn/đã xóa khỏi danh sách chọn nhưng giữ nguyên giá trị hiện có và hiện "(đã ẩn)"/"(đã xóa)". `FieldDisplay` chỉ thêm "(đã xóa)" (backend không trả mục ẩn ở dạng khác với "isActive").
- **Lệch UI-SPEC 8.5 (tệp đính kèm):** bản ghi chỉ lưu `fileId` và `GET /api/records` không trả tên tệp, nên bảng/trang xem hiện nhãn chung "Tệp đính kèm" (nút tải); tên gốc chỉ biết ngay sau khi vừa tải lên (hiện trong `FileUpload`) và khi tải xuống (lấy từ `Content-Disposition`, `filename*=UTF-8''` ưu tiên). Muốn hiện tên ở bảng cần backend trả `fileName` trong bản ghi.
- Tải lên dùng `XMLHttpRequest` (`uploadWithProgress` trong `api/client.ts`) vì `fetch` không báo tiến trình gửi; vẫn gửi header CSRF, chuẩn hóa lỗi thành `ApiError` và báo cho listener toàn cục. Kiểm tra client: đuôi PDF/DOC/DOCX/XLS/XLSX/JPG/JPEG/PNG và ≤ 10 MB (backend còn kiểm tra chữ ký tệp).
- `api/employees.ts` không còn chứa `downloadBlob/saveBlob/fileNameFromDisposition`: đã chuyển sang `api/download.ts` (dùng chung với tải tệp).
- Giá trị `FileDownloadButton`/`FieldDisplay` kiểu file cần `<ToastProvider>` (báo lỗi tải). Trong ô bảng truyền `compact` để cắt dòng.

## F07 — Tab bản ghi chức năng

- Tệp: `features/dynamic/{RecordTab,RecordFormModal}.tsx`, `api/records.ts`; `Table` có thêm prop `skeletonRows` (tab dùng 3 hàng theo 8.5). Kiểm thử: `features/dynamic/RecordTab.test.tsx` (chạy qua `renderApp('/employees/1/edit')`).
- `RecordTab({ employeeId, definition, readOnly })`: cột = trường `showInList` (thứ tự backend đã sắp theo `sort_order`), thứ tự hàng do backend trả (trường ngày đầu tiên giảm dần). `readOnly` (dùng ở F08) ẩn Thêm/Sửa/Xóa. Chức năng `isActive=false` chỉ xem + chú thích "Chức năng đang tắt, chỉ xem" — thực tế `GET /api/functions` (không `includeInactive`) đã không trả chức năng tắt cho người dùng thường, nên nhánh này chỉ phòng hờ.
- Bản ghi tải **lazy**: trang sửa chỉ mount `RecordTab` của tab đã mở (giữ mount sau khi mở để không mất trạng thái); số lượng "(n)" cạnh tên tab lấy từ cache bằng `useLoadedRecordCounts` (query `enabled:false`, không tự gọi API) nên chỉ hiện sau khi tab đó được mở.
- **Bố cục:** form thông tin chung (`<form>`) chỉ bọc 2 tab "Thông tin"; các tab chức năng nằm **ngoài** `<form>` vì `RecordFormModal` có form riêng và React lan sự kiện submit/phím qua portal — nếu lồng sẽ vừa kích hoạt `Ctrl+S`/submit của hồ sơ. Khi đang ở tab chức năng, form hồ sơ được ẩn (`hidden`) nhưng vẫn mount nên không mất dữ liệu đang nhập.
- Thêm bản ghi: `POST /employees/:id/records {functionId, data}` (không gửi `version`); sửa: `PATCH …/records/:recordId {data, version}` (không gửi `functionId`). Backend yêu cầu `version` khi sửa, trả `409 VERSION_CONFLICT`; "Tải lại bản ghi" refetch cả danh sách của chức năng, tìm bản ghi theo id (không còn → toast + đóng), nạp lại form và dùng `version` mới.
- Lỗi 400: `details[key]` khớp `key` trường → ô tương ứng; khóa không có trong form → khối lỗi đầu hộp. 
- Xóa: `ConfirmDeleteDialog` entity `record` (confirmText `XOA` do backend trả), chỉ ADMIN (`useIsAdmin`); hộp tự báo toast thành công, `onDeleted` chỉ invalidate cache.
- Số hiển thị theo `vi-VN` nên năm hiện "2.020" (đúng mục 8.5 "phân cách nghìn"); có thể đổi nếu muốn năm không có dấu chấm (cần cờ trong `options` — backend chưa có).

## F08 — Xem hồ sơ + lịch sử

- Tệp: `pages/employees/{View,EmployeeHistory}.tsx`, `api/audit.ts`; `employeeQueryKey` chuyển sang `api/employees.ts` (dùng chung Edit/ByCode/View). Kiểm thử: `pages/employees/View.test.tsx`.
- Tiêu đề h1 = "Mã CBVC — Họ tên"; chip trạng thái + nút **Sửa hồ sơ** (primary) ở đầu trang; ADMIN có nút "Thêm" mở menu `role="menu"` với "Xóa hồ sơ" (USER không thấy menu). Tab: "Thông tin chung" (3 nhóm như form: Định danh & công tác, Liên hệ & giấy tờ, Địa chỉ & phân nhóm; trường trống "—"; tuổi cạnh ngày sinh lấy từ `age` của backend; "Ngày nghỉ việc" chỉ hiện khi đã nghỉ; tham chiếu đã xóa hiện "(đã xóa)"), các tab chức năng (`RecordTab readOnly`, mount lazy), "Lịch sử thay đổi" (chỉ ADMIN; không gọi `/api/audit` với USER).
- Lịch sử: `GET /api/audit?employeeId=&page=&pageSize=` (id giảm dần như backend). Cột Thời điểm (giờ VN `dd/MM/yyyy HH:mm`), Người thực hiện (`userFullName`, rỗng thì `username`), Hành động, Đối tượng, Chi tiết. Lần đổi mã hiện ngay "Mã CBVC: CB001 → CB100" (từ `before/after.staffCode` của dòng `UPDATE employee`); "Xem thay đổi" mở bảng trước/sau của các khóa khác nhau (khóa lạ hiện nguyên key, chỉ vài khóa có nhãn tiếng Việt). Nhật ký trả JSON `before/after` tùy entity, nên chưa dịch được tên trường của bản ghi chức năng (hiện key kỹ thuật) — F12 (trang Nhật ký) có thể dùng lại `changedValues`.
- Xóa hồ sơ: `ConfirmDeleteDialog` entity `employee`, gõ lại Mã CBVC; xong → `/employees`, invalidate danh sách, đánh dấu cache hồ sơ cũ (không refetch ngay) để mở lại gặp 404. Toast do hộp thoại phát ("Đã xóa hồ sơ … khỏi danh sách. Có thể khôi phục từ Thùng rác.") khác câu "Đã chuyển hồ sơ CB001 vào Thùng rác" của 8.6 — chấp nhận.
- id không phải số hoặc 404 → `ResourceNotFound` "Không tìm thấy hồ sơ (có thể đã bị xóa)"; lỗi khác → `ErrorState` + Thử lại.
- Chưa làm: lọc/xuất nhật ký theo hành động ở tab lịch sử (chỉ phân trang), hiển thị tệp đính kèm bằng tên gốc (xem F06).

## F09 — Thiết kế chức năng (ADMIN)

- Tệp: `pages/admin/functions/{FunctionList,FunctionDetail,FunctionFormModal,FieldsTab,FieldModal,CatalogsTab,PreviewTab}.tsx`, `api/functionAdmin.ts`, `components/ui/Switch.tsx`, `pages/admin/formErrors.ts` (`toSubmitError`: gom `details` theo khóa ô; dùng lại ở F10/F12). Kiểm thử: `pages/admin/functions/functions.test.tsx`.
- Danh sách lấy `GET /functions?includeInactive=true` (khóa cache `['functions','admin']`, nằm dưới `['functions']` nên mọi mutation chỉ cần invalidate `FUNCTIONS_QUERY_KEY` để cả form hồ sơ lẫn trang này tải lại). Mã chức năng tự sinh bằng `slugify` (bản sao của backend) cho tới khi người dùng tự gõ mã; khi sửa mã chỉ đọc.
- Trường: thứ tự lưu ngay `PUT /functions/:id/fields/order` (đủ mọi `fieldIds`), kéo thả HTML5 trên hàng + nút ↑/↓ (`aria-label` "Chuyển lên/xuống: <nhãn>"); lỗi → toast, thứ tự trở lại như cũ. `options` chỉ gửi khóa hợp lệ với kiểu đang chọn.
- **Lệch UI-SPEC 8.8:** backend không cho biết trường đã có dữ liệu hay chưa nên modal **không vô hiệu sẵn** ô Kiểu/Danh mục; chỉ ghi chú "Nếu trường đã có dữ liệu thì không đổi được…" và hiện 409 `FIELD_TYPE_LOCKED` thành khối lỗi (modal giữ mở). Cảnh báo bật Bắt buộc lấy từ `warnings[]` của PATCH → toast thông tin.
- Danh mục: danh sách trái + bảng mục phải (switch `isActive`, chip "Đã ẩn", mã chỉ nhập khi tạo). Mục đã xóa mềm không hiện trong bảng. Xóa danh mục/mục/trường/chức năng dùng `ConfirmDeleteDialog` (entity `catalog|catalogItem|field|function`).
- Chưa làm: cột "Danh mục" ở danh sách chỉ đếm số danh mục (không liệt kê); tab Danh mục chưa chuyển 1 cột riêng cho < 1024 px (lưới `lg:` tự xếp 1 cột); không có nút "Thử lại" riêng cho 503 trong modal (xử lý 503 toàn cục là F13, lỗi hiện ngay trong modal, dữ liệu nhập giữ nguyên).

## F10 — Danh mục chung

- Tệp: `pages/admin/lookups/{LookupsPage,ItemModal}.tsx`, `api/lookupAdmin.ts`. Kiểm thử: `pages/admin/lookups/lookups.test.tsx`.
- Nhóm bên trái: "Đơn vị", "Khoa/phòng" rồi các loại từ `GET /api/lookups/types`. Bảng phải dùng `GET /units`, `/departments?unitId=`, `/lookups/:type` **không** kèm `includeDeleted` (mục đã xóa nằm ở Thùng rác); mục ẩn (`isActive=false`) chỉ hiện khi bật "Hiện mục đã ẩn" (mặc định tắt), có chip "Đã ẩn". Khoa/phòng bắt buộc chọn đơn vị trước (nút Thêm bị khóa tới lúc đó).
- Khóa cache riêng `['admin-lookups', nhóm, unitId]`; sau mọi thay đổi `useInvalidateLookups` làm mới cả `['units']`, `['departments']`, `['lookups']` để form hồ sơ/bộ lọc thấy ngay.
- Sửa: mã (và đơn vị của khoa/phòng) bị khóa; PATCH chỉ gửi `name`, `sortOrder`, `isActive`. Lỗi 409 mã trùng hiện ở ô Mã (backend gợi ý Thùng rác), 409 khi tạo delete-request (đơn vị còn khoa/phòng) hiện ở hộp 1 của `ConfirmDeleteDialog`.
- Chưa làm: dưới 1024 px cột nhóm vẫn là danh sách (chưa chuyển thành Combobox "Chọn nhóm").

## F11 — Thống kê

- Tệp: `pages/stats/{StatsPage,StatCard}.tsx`, `api/stats.ts`. Kiểm thử: `pages/stats/stats.test.tsx`.
- `GET /stats/summary?unitId=` (một truy vấn cho 4 thẻ cố định + ô "Tổng") và `GET /stats/function-field/:fieldId?unitId=` (thẻ riêng). Mỗi thẻ là bảng Tên/Số lượng/Tỉ lệ (%, 1 chữ số thập phân, `vi-VN`) + dòng Tổng, thanh ngang bằng CSS với `role="img"` + `aria-label`; số liệu luôn nằm trong bảng.
- Backend trả `byGender`/`byAgeGroup` đã đủ mọi nhóm (kể cả 0) nên bảng giới tính/tuổi luôn đủ dòng; khoa/phòng và loại NV chỉ có dòng có người. Tổng 0 → thông báo "Chưa có nhân sự đang làm việc" (không phải lỗi).
- Thẻ theo trường: chỉ liệt kê chức năng có trường `catalog` + `filterable` (từ `/api/functions`, đã loại chức năng tắt); mặc định chọn chức năng/trường đầu tiên; không có → "Chưa có trường danh mục nào cho phép lọc". Lỗi thẻ này không ảnh hưởng thẻ khác; summary lỗi thì 4 thẻ cố định cùng báo lỗi (cùng một request).
- Bộ lọc đơn vị chỉ giữ trong state (chưa đưa lên URL).

## F12 — Tài khoản, nhật ký, thùng rác, hệ thống

- Tệp: `pages/admin/{users/{UsersPage,UserModals},audit/AuditPage,trash/TrashPage,system/SystemPage}.tsx`, `api/{users,trash,system}.ts`, `api/audit.ts` (thêm `fetchAudit`), `utils/format.ts` (`formatBytes`). Kiểm thử: `*.test.tsx` cạnh từng trang. `api/system.ts` có sẵn `useSystemStatus(interval)` + `SYSTEM_STATUS_QUERY_KEY` để F13 dùng cho `SystemStatusBanner`.
- Tài khoản: tìm (debounce 300 ms, gửi `q`), phân trang; thêm/sửa/khóa-mở khóa/đặt lại mật khẩu; không có xóa. Dòng của chính mình: nút Khóa và ô Vai trò/"Đang hoạt động" trong modal sửa bị vô hiệu kèm chú thích; các chặn khác (khóa ADMIN cuối cùng) do backend trả 400 `message` hiện trong hộp. Lỗi 400/409 có `details` hiện dưới từng ô qua `toSubmitError`.
- Nhật ký: bộ lọc nằm trên URL (`entity, action, userId, employeeId, staffCode, from, to, page, pageSize`); `employeeId` chỉ lọc qua URL (hiện dòng "Đang lọc theo hồ sơ #id"). Danh sách người thực hiện lấy từ `/users?pageSize=100` (tối đa 100 tài khoản). Chi tiết dùng lại `DiffDialog` của `EmployeeHistory` (nay export, cùng `ACTION_LABEL`/`ENTITY_LABEL`; nhãn entity `import` là "Phiên nhập" để khác hành động "Nhập Excel"). Nhật ký `IMPORT` hiện "tệp: thêm N, cập nhật M", `IMPORT_ROLLBACK` hiện thông báo; chi tiết có liên kết `/import/history?job=<entityId>` — **F13 cần hỗ trợ tham số `job` để mở sẵn phiên đó**. Backend không trả `importJobId` riêng nên dùng `entityId` của dòng `entity=import`.
- Thùng rác: lọc `entity` trên URL, khôi phục qua hộp 1 bước, lỗi 409 hiện trong hộp (hộp giữ mở), thành công thì invalidate toàn bộ cache (khôi phục có thể làm hồ sơ/chức năng/danh mục xuất hiện lại ở nhiều nơi). Hồ sơ hiện "Mã CBVC — Họ tên" nhờ `label` của backend.
- Hệ thống: thẻ cổng ghi thăm dò 15 s khi `OPEN`, 5 s khi khác; `RESTORE_FAILED` hiện đường dẫn + `restore.cmd "<đường dẫn>"` có nút Sao chép (`navigator.clipboard`); `importJobId` (ADMIN) → liên kết phiên nhập. Sao lưu ngay: 201 → dòng mới tô nền xanh (không tự tắt sau 2 s), toast; 503 `IMPORT_IN_PROGRESS` → câu "Hệ thống đang nhập dữ liệu, không sao lưu được lúc này. Thử lại sau.". Tải xuống qua `downloadBlob` (lần đầu toast cảnh báo bảo quản an toàn). Khối "thông tin máy chủ" chỉ có phiên bản từ `/api/health` (giờ sao lưu tự động/số bản giữ không có trong API).
- Chưa làm: bảng nhật ký chưa có lọc/xuất nâng cao ngoài danh sách trên; panel chi tiết nhật ký là modal ở mọi kích thước; thao tác tài khoản chưa thu vào menu "⋯" ở < 1024 px.

## F13 — Nhập Excel, lịch sử nhập, cổng ghi toàn cục

- Tệp: `pages/import/{ImportPage,FileDropZone,ImportResult,ImportOutcome,ImportErrorsTable,ImportHistory,importErrors}.tsx|ts`, `api/imports.ts`, `components/layout/SystemStatusBanner.tsx`, `components/ui/CopyButton.tsx`, `api/client.ts` (`isGateError`, `GATE_SAVE_MESSAGE`). Kiểm thử: `pages/import/{import,history}.test.tsx`, `components/layout/SystemStatusBanner.test.tsx`. Test `auth.test.tsx` về `/import` đổi tiêu đề mong đợi thành "Nhập dữ liệu từ Excel" (trước đây là tiêu đề của trang giữ chỗ). Nút "Nhập từ Excel" trên danh sách nhân sự và mục menu sidebar đã có từ F02/F04.
- `/import`: bước ① là danh sách radio "Hồ sơ nhân sự" + từng chức năng; chức năng có trường `file` bắt buộc (hoặc toàn trường tệp) hiện mờ kèm lý do ngay từ định nghĩa, và 409 `IMPORT_NOT_SUPPORTED` từ API biểu mẫu cũng làm mờ chức năng đó. `GET /functions` mặc định không trả chức năng đang tắt nên chúng không xuất hiện. `?target=function&functionId=` mở sẵn đối tượng. Bước ②: `FileDropZone` (`role="button"`, Enter/Space, `accept=".xlsx"`); chặn client mọi đuôi khác `.xlsx` và > 10 MB trước khi gọi API. `POST /imports/validate` là multipart (`apiFetch` với `FormData`). Chế độ UPDATE/UPSERT chỉ render cho ADMIN; chức năng luôn gửi `mode=CREATE` + `duplicatePolicy` (checkbox "Vẫn nhập dòng trùng" → `ALLOW`).
- Ánh xạ lỗi (`importErrors.describeImportError`): 415 → hướng dẫn "Lưu thành .xlsx"; 400 cấu trúc → `message` + mỗi giá trị `details` một gạch đầu dòng + gợi ý tải lại biểu mẫu; 403/404/429/503/mạng như UI-SPEC (429, 503 và mạng có "Thử lại" và giữ tệp đã chọn). Lưu ý `ApiError.details` ép mọi giá trị về chuỗi nên mảng `columns` của lỗi cấu trúc hiện thành một dòng nối bằng dấu phẩy.
- Bước ③ (`ImportResult`): 7 thẻ (ẩn "Cập nhật/Không đổi" với chức năng); bảng lỗi phân trang + lọc cột **phía client** trên `errors` của phản hồi (tối đa 1.000 — backend cắt, `errorsTruncated`); xem trước 20 dòng, chip trạng thái bằng chữ; đồng hồ 30 phút tính từ lúc nhận kết quả (phản hồi validate không có `expiresAt`). Số dòng sẽ ghi: hồ sơ = `toCreate + toUpdate`, chức năng = `toCreate`; nút xác nhận khóa khi `errorRows > 0`, hết hạn hoặc 0 dòng, kèm giải thích. Hộp xác nhận nêu thêm/cập nhật/bỏ qua (bỏ qua = `duplicateRows` khi `SKIP`), thông báo sao lưu + tạm khóa ghi, cảnh báo tệp > 2.000 dòng. Tiến trình: "Đang sao lưu dữ liệu…" (< 5 s) rồi "Đang ghi dữ liệu…" (ước lượng, backend không báo pha) + số giây + `beforeunload`.
- Kết quả commit (`ImportOutcome`): 200 → `backupId` (+ liên kết `/admin/system?kind=PRE_IMPORT` cho ADMIN; trang hệ thống chưa đọc tham số `kind` từ URL); `IMPORT_ROLLED_BACK` 409/500 → dòng/cột/thông điệp từ `details`, "không dòng nào được ghi", nút tải tệp lỗi và Kiểm tra lại; `IMPORT_BACKUP_FAILED` (nêu `details.reason`, Thử lại); `IMPORT_RESTORE_FAILED` (ADMIN thấy `backupPath`/`restoreCommand`); 409 `IMPORT_DATA_CHANGED`/`IMPORT_HAS_ERRORS` → gọi lại `GET /imports/:id` lấy số liệu/lỗi mới và quay về bước ③ (nút xác nhận khóa); các 409 khác (`IMPORT_SESSION_CLOSED`, `IMPORT_DEFINITION_CHANGED`), 410, 503, 404, 403 theo bảng UI-SPEC. Mất mạng giữa chừng → "Kết quả chưa rõ — đang kiểm tra…", 3 lần × 5 s gọi `GET /imports/:id` rồi hiện theo `status` (hết lần vẫn chưa rõ → liên kết lịch sử). Thành công → invalidate khóa `employees`, `employee`, `records`, `stats`, `employee-by-code`, `audit`.
- `/import/history`: lọc trạng thái (7 mục) / đối tượng / từ-đến ngày / người nhập (chỉ ADMIN, gửi `userId`; USER không gọi `/users`); `?job=<uuid>` mở sẵn modal chi tiết (nhật ký F12 và trang Hệ thống trỏ tới đây); chi tiết hiện cách hoàn tác, thông báo, `backupId`, `backupPath` (ADMIN), bảng lỗi + tải tệp lỗi. Chưa làm: lọc theo chức năng cụ thể, panel bên phải (đang là modal).
- **Cổng ghi toàn cục:** `SystemStatusBanner` (trong `AppLayout`) bật khi `onApiError` thấy 503 `IMPORT_IN_PROGRESS`/`MAINTENANCE`/`MAINTENANCE_RESTORE_FAILED` **hoặc** khi kiểm tra nền (mỗi 30 s, không chạy khi tab ẩn) thấy `writeGate ≠ OPEN`; khi bật thăm dò `/system/status` mỗi 5 s (`setGatePollInterval` chỉ để test), tự ẩn khi `OPEN` + toast "Hệ thống đã sẵn sàng, bạn có thể lưu lại." + invalidate toàn bộ cache. Không thăm dò ngay lúc mở trang (tránh thêm request ở mọi màn hình). Chủ phiên nhập ở `/import` không thấy banner vàng (so tên `importedBy` với họ tên đăng nhập). `RESTORE_FAILED` banner đỏ, ADMIN thấy `backupPath` + lệnh có nút Sao chép.
- Lưu form hồ sơ (`Edit.tsx`) và bản ghi chức năng (`RecordFormModal.tsx`) nhận 503 của cổng ghi: giữ nguyên giá trị, toast đỏ "Chưa lưu được: hệ thống đang nhập dữ liệu. Dữ liệu của bạn vẫn còn trên màn hình." + nút **Thử lại** gửi lại đúng dữ liệu hiện tại (nút luôn bấm được; còn 503 thì hiện lại thông báo). Các nơi ghi khác (xóa, đổi mã, quản trị) vẫn chỉ hiện `message` lỗi thường và banner toàn cục.
- Chưa làm: `jest-axe`; panel chi tiết lịch sử dạng bên phải; lọc/phân trang lỗi phía server trong bước ③ (chỉ dùng dữ liệu đã có trong phản hồi validate).

## F14 — E2E smoke (Playwright)

- Chạy: `npm run test:e2e` (gốc; tự `npm run build` trước) hoặc `npm run test:e2e -w frontend` khi bản build đã có. Một tiến trình, tuần tự, 9 kịch bản trong `frontend/e2e/smoke.spec.ts` nối tiếp nhau trên cùng một CSDL.
- `playwright.config.ts` khởi động `e2e/start-server.mjs`: xóa `frontend/e2e/.data`, seed, ghi mật khẩu admin ngẫu nhiên ra `.data/admin-password.txt`, chạy `backend/dist/server.js` ở cổng 8091 phục vụ `frontend/dist`. `e2e/global-setup.ts` đổi mật khẩu admin/USER (bắt buộc ở lần đầu) và tạo đơn vị, khoa/phòng, tài khoản `canbo1` qua API. Tài khoản/đơn vị ở `e2e/support/accounts.ts`.
- Chromium dùng bản có sẵn (`/opt/pw-browsers/chromium-1243/...`, đổi bằng `PW_CHROMIUM_PATH`); không chạy `playwright install`; `trace: 'off'`.
- Biểu mẫu nhập được tải bằng UI rồi điền bằng ExcelJS (`e2e/support/xlsx.ts`), nhận cột theo mã kỹ thuật ở hàng 2.
- Trang Hệ thống đọc `?kind=` từ URL (liên kết "Xem bản sao lưu" của trang nhập), giá trị lạ bị bỏ qua; đổi bộ lọc ghi lại vào URL.
- Backend vẫn chưa có ESLint (`npm run lint` chỉ chạy frontend, nay gồm cả `e2e/`).

## Quy hoạch – Bổ nhiệm (QH-F01 → QH-F10)

Các điểm mở M1–M14 (UI-SPEC 15.18) lấy mặc định khuyến nghị của spec; riêng M10: gán hàng loạt vẫn cho chọn "Không", kèm giải thích.

Lệch/giả định so với spec và backend:
- Backend không có `GET /library/:id`: dùng `findLibraryItem` (tìm trong danh sách) để tra tên tệp trùng/đổi tên.
- Tạo chức vụ không nhận `rankLevel`: modal POST tạo rồi PATCH cấp bậc.
- Tệp thư viện bị mất trên đĩa: `FileStatusLink` hiện "Tệp không còn trên máy chủ" (trạng thái `missing`).
- Mã lỗi/khóa `details` dùng đúng backend: `PENDING_COUNT_MISMATCH` (`details.actualCount`), `POSITION_NO_RANK`, `PLANNING_LIMIT`, `PLANNING_DUPLICATE`, khóa lỗi `fieldMap.*`, `ranks`, `certItemIds`; 409 `details.criterion` của xóa chức năng/trường đang là nguồn → liên kết "Mở Nguồn tiêu chí" ở hộp xóa 1.
- Deep link: `?tab=planning`, `?tab=<mã chức năng>&recordId=` (mở sửa bản ghi, hoặc toast nếu đã bị xóa); URL các trang mới lưu bộ lọc (`/planning`, `/planning/pending`, `/appointment/review`, `/admin/position-standards?tab=&positionId=`).
- `/planning`: "Chỉ còn hiệu lực" bật mặc định; tắt → `activeOnly=0` trên URL, gửi `activeOnly=false`.
- Chuẩn hóa chức vụ cũ: danh sách chọn "Ghi cũ" ở chế độ Theo dòng lấy tối đa 100 nhóm đầu (backend giới hạn pageSize 100); chuỗi chọn từ URL luôn được giữ.
- Rà soát: ô tiêu chí ở tab "Chưa đạt" không có `aria-label` ghép trên `<td>` (Table dùng chung không hỗ trợ); icon + chữ ẩn + lý do nằm trong ô nên đọc được theo tiêu đề cột. Chưa làm: thẻ (card) cho < 640px và rút gọn cột "Quy hoạch" 1024–1279.
- Trang tiêu chuẩn: đã có Combobox "Chức vụ" thay danh sách ở < 1280px và thanh lưu dính đáy (UI-R14).
- Danh sách bản ghi QTCT mặc định không hiện cột Chức vụ (seed đặt `showInList=false`); hiện trong form sửa.
- E2E `frontend/e2e/planning.spec.ts` (6 kịch bản) chạy sau `npm run build`: `npx playwright test e2e/planning.spec.ts -w frontend` hoặc `npm run test:e2e`.

## Giao diện v2 — UI-R12 → UI-R16 (2026-12-08)

- **R12 Thống kê/Tổng quan:** `/stats` dùng `KpiCard` + `StatCard` trong `Card` (bảng Tên/Số lượng/Tỉ lệ luôn hiện, thanh biểu đồ nằm trong cột cuối của bảng để tên mục chỉ xuất hiện một lần — e2e/RTL tìm `cell` theo tên). `/dashboard` "Tổng quan" mới (mục đầu nhóm 1; trang đầu sau đăng nhập vẫn `/employees`): chỉ gọi `/stats/summary`, `usePendingBadge()`, `/system/status` (+ `/units` cho ô lọc); thanh ngang top 8 khoa/phòng, donut `conic-gradient` kèm bảng chú giải, cột nhóm tuổi, lối tắt, "Hồ sơ mở gần đây" (tối đa 5, `localStorage` khóa `hr.recentProfiles`, ghi ở trang xem hồ sơ; `utils/recentProfiles.ts`). Mỗi thẻ biểu đồ có tải/lỗi/rỗng độc lập.
- **R13:** danh sách quy hoạch trong một `Card` (lọc + bảng + phân trang), kết luận/trạng thái tiêu chí là `Badge` (icon + chữ), `Callout` thay các khối cảnh báo của Rà soát và Chuẩn hóa chức vụ cũ.
- **R14:** Tiêu chuẩn chức vụ: danh sách chức vụ trong thẻ ≥ 1280px, dưới đó là `Combobox` "Chức vụ"; mỗi nhóm tiêu chuẩn là một thẻ (không dùng `FormSection` vì nó có `role="region"` trùng tên "Chứng chỉ quản lý" mà e2e đếm), thanh lưu dính đáy; `Callout`/`Badge` thay khối viết tay ở các trang Nguồn dữ liệu tiêu chí.
- **R15:** Hệ thống: `KpiCard` (cổng ghi, phiên bản), thẻ trạng thái ghi bằng `Callout` (giữ nguyên chữ "● Bình thường (OPEN)"…), `Badge` cho loại sao lưu/trạng thái chuyển đổi (`ConversionsCard`); Nhật ký dùng `ActionBadge` (đã bỏ chip tự viết cho "Xóa vĩnh viễn"); `DiffDialog` chuyển từ `Modal` sang `Drawer` (vẫn `role="dialog"` tên "Thay đổi"); `Badge`/`Callout` thay chip/khối viết tay ở Danh mục, Chức năng, Thư viện tệp.
- **R16:** `jest-axe` mở rộng: danh sách nhân sự, hồ sơ xem, hộp xóa hồ sơ, form thêm hồ sơ, nhập Excel, Tổng quan (đã sửa lỗi thật `aria-allowed-attr`: `RadioGroup` là `fieldset` có `aria-required` → thêm `role="radiogroup"`). `color-contrast` vẫn không kiểm được trong jsdom. Đã chụp ảnh các trang chính ở 1366/1024/683 (≈ zoom 200%), không có cuộn ngang. Bundle `index-*.js` 751 kB (gzip 223 kB), không thêm gói ngoài.
- Dòng log `TypeError: Cannot read properties of null (reading 'fullName')` trong `npm test` đến từ `RouteErrorBoundary.test.tsx`: test cố ý nạp danh sách có phần tử `null` để làm trang ném lỗi; jsdom in lại lỗi "Uncaught". Không phải lỗi code — đã chặn bằng listener `error` trong chính test.
- Chưa làm: popover lịch của `DateInput`; thẻ (card) < 640px cho bảng Rà soát; master–detail Danh mục/Chức năng dùng `Combobox` < 1024px; e2e `smoke.spec.ts:49` và `planning.spec.ts:96` lỗi sẵn do backend đã chuyển danh mục sang Quản trị › Danh mục (e2e lỗi thời; các kịch bản nối tiếp trong chuỗi `serial` không chạy được — cần cập nhật e2e ở giai đoạn DM-F).

## Sidebar phân hệ thu gọn/bung — NAV-F01 (2026-12-09)

- UI-SPEC mục 24 thay quy tắc "Nhóm gập (P1)" ở 19.5.1 (đã sửa câu đó). Cấu hình phân hệ theo dữ liệu ở `components/layout/navConfig.ts` (`NAV_GROUPS`, `groupOfPath`, `isItemActive`); thêm phân hệ chỉ là thêm một phần tử. Hook `useNavGroups.ts` giữ trạng thái, khóa `hr.nav.collapsed` (mảng id phân hệ đang thu).
- Tự bung: so sánh đường dẫn ngay lúc render (cập nhật state khi `pathname` đổi) chứ không dùng effect; ghi `localStorage` trong một effect chỉ khi giá trị đổi (không ghi lần đầu).
- Vùng `role="status"` của nút "Thu gọn/Bung tất cả phân hệ" chỉ được render khi đã có thông báo (lệch nhỏ với 24.4): vùng rỗng thường trực làm vỡ các test `getByRole('status')` của trang khác (ví dụ Tiêu chuẩn chức vụ).
- `src/test/setup.ts` gọi `localStorage.clear()` trước mỗi test (thay vì từng tệp như 24.9), để trạng thái thu/bung không rò giữa các test.
- Chưa chạy `npm run test:e2e` (môi trường không có trình duyệt Playwright); chưa kiểm bằng mắt 1366×768 / 1024×768 / 390×844.


## Đào tạo, bồi dưỡng — DT-F02..DT-F04 (2026-12-09)

- API client `api/training.ts` (kiểu `TrainingCourse`/`TrainingCourseRow`/`LinkConfigRow`, `totalCost` do DT-B11); `/training` mọi vai trò, `/admin/training-links` trong `RequireAdmin` (trang giữ chỗ tới DT-F07); phân hệ `training` thêm vào `navConfig.ts`.
- `/training`: lọc/sắp xếp/phân trang nằm trong URL (`parseTrainingUrl` ở `pages/training/trainingParams.ts`, giá trị lạ bị bỏ); từ > đến ở ngày bắt đầu thì không gọi API; Drawer mở bằng `?course=new|<id>` (kèm `employeeId` + `type` để khóa nhân sự/chọn sẵn loại hình), đóng thì xóa `course` và `type`, giữ bộ lọc/trang.
- `TrainingFormDrawer` dùng chung (DT-F05 gắn vào hồ sơ): props `mode`, `courseId`, `employee` (khóa), `presetTypeCode`, `onClose`, `onSaved`, `onDeleted`. Khối văn bằng dựng từ `GET /functions` + `link-config` (xem `linkTarget.ts`); `managedBy` và `trainingCourseId` khai báo tùy chọn trong kiểu frontend để fixture test cũ không phải sửa.
- Combobox dùng chung hiện cả mã danh mục trong nhãn option khi có `code` — form lớp không truyền `code` để chỉ thấy tên loại hình. Combobox chỉ mở khi nhận focus nên test chọn lần thứ hai phải bỏ focus trước (`user.click(document.body)`).
- Chưa làm ở phạm vi DT-F02..F04: responsive < 1280px đầy đủ (gộp cột, khối gập bộ lọc, phân trang rút gọn), e2e Playwright (DT-F08).
