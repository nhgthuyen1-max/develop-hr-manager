# UI-SPEC — Phân hệ "Quản lý thông tin nhân sự"

> Phiên bản: 1.1 — Ngày: 2026-12-04 (v1.0 ngày 2026-12-03; v1.1 thêm mục 15 Quy hoạch – Bổ nhiệm) — Người lập: ui-ux-designer
> Đầu vào: `docs/PLAN.md` v3.2 (US-01…US-23, mục 5.6–5.9, task U01–U07, F01–F15), `docs/REVIEW.md` (backend B01–B19, B22 đã PASS vòng 2/3), mã backend thực tế trong `backend/src` (routes, schema Zod, thông điệp lỗi).
> Đầu ra phục vụ: coder làm F01–F15, **B20** (đóng gói Windows — mục 2 và 13), **B21** (hướng dẫn cài đặt — mục 13).
> Phạm vi bản đầu: chỉ phân hệ Quản lý thông tin nhân sự. Không có chấm công, lương, hợp đồng, báo cáo mẫu Bộ, in lý lịch.
> Quy ước: "(PLAN)" = lấy nguyên từ PLAN; "(backend)" = đã đối chiếu mã backend; "(ĐỀ XUẤT)" = quyết định thiết kế mới, coder làm theo, planner có thể đổi.

---

## 1. Nguyên tắc thiết kế

1. **Người dùng:** cán bộ Tổ chức cán bộ, quen Excel, màn hình văn phòng ≥ 1280 px, Chrome/Edge mới nhất, mạng LAN, không Internet. Ưu tiên **mật độ thông tin cao, thao tác bằng bàn phím, không hoạt ảnh rườm rà**.
2. **Không có thư viện UI bên thứ ba có sẵn** (repo chưa có frontend). Hệ thống dùng **Tailwind CSS 3 + component tự viết** theo PLAN 5.2 (`components/ui/*`: Button, Input, Combobox, DateInput, Table, Modal, Tabs, Pagination, EmptyState, Toast, ConfirmDeleteDialog, PhotoUpload, FileUpload). Không thêm MUI/shadcn/Ant. Chỉ được thêm gói npm nhỏ chạy hoàn toàn ở client (vd `lucide-react` cho icon, `@dnd-kit/core` hoặc kéo-thả HTML5 cho sắp xếp trường) — đóng gói vào bundle, không CDN.
3. **Không gọi tài nguyên ngoài** (font, icon, ảnh, script, map): mọi thứ nằm trong `frontend/dist`.
4. **Nhân sự luôn hiển thị là "Mã CBVC — Họ tên"** (vd `CB001 — Nguyễn Thị Ánh`) ở mọi nơi: tiêu đề hồ sơ, nhật ký, thùng rác, kết quả nhập, hộp thoại xóa, lịch sử nhập. Mã CBVC viết IN HOA, font đơn cách (`font-mono`) trong bảng để dễ đối chiếu.
5. **Mỗi vùng chỉ 1 nút chính (primary).** Các nút còn lại là secondary (viền) hoặc ghost (chữ). Nút nguy hiểm (xóa) dùng biến thể `danger`, chỉ xuất hiện cho ADMIN và chỉ trong hộp thoại 2 bước.
6. **Quyền hiển thị = quyền backend, không thay thế nó:** USER không thấy mục/nút quản trị, xóa, đổi mã, chế độ nhập cập nhật. Backend vẫn chặn 403. Frontend xử lý 403 bất ngờ bằng trang/toast "Bạn không có quyền…".
7. **Ngày hiển thị `dd/MM/yyyy`**, API `YYYY-MM-DD` (A3). Số tiền `1.250.000` (dấu chấm hàng nghìn, `Intl.NumberFormat('vi-VN')`). Giờ theo `Asia/Ho_Chi_Minh`.
8. Ngôn ngữ giao diện: **tiếng Việt có dấu** toàn bộ. Không đa ngôn ngữ.

---

## 2. F01 — Khung dự án frontend & cách phục vụ tĩnh từ backend (cho F01, B20, B21)

### 2.1 Hiện trạng cần biết (đã đối chiếu mã)

- Root `package.json` đã khai `workspaces: ["backend","frontend"]` nhưng **thư mục `frontend/` chưa tồn tại**; script gốc hiện chỉ có `dev` (= backend), `build` (= backend), `test` (= backend). F01 phải sửa 3 script này và thêm `build:frontend`.
- Backend (`backend/src/app.ts`): sau `app.use('/api', api)` có middleware phục vụ tĩnh: `express.static(config.frontendDist, { index:false })` rồi **fallback `index.html` cho mọi `GET/HEAD` không phải tệp** (route SPA). Kiểm tra `index.html` tồn tại ở **mỗi request** nên build frontend xong sau vẫn được phục vụ, không cần khởi động lại.
- `config.frontendDist` = biến môi trường `FRONTEND_DIST` hoặc mặc định `path.join(__dirname, '../../frontend/dist')`. Với cấu trúc bản phát hành `hr-manager-<ver>/backend/dist/*.js` và `hr-manager-<ver>/frontend/dist/*` thì đường dẫn mặc định **đã đúng**, B20 không cần đặt `FRONTEND_DIST`.
- `/api/*` không khớp route → 404 JSON (`apiNotFound`) nên không bao giờ trả `index.html` cho `/api/...`. `helmet` bật với `contentSecurityPolicy:false, hsts:false` (HTTP trong LAN) nên không cần cấu hình CSP cho script/style inline của Vite.
- Cookie phiên `hrsid`: HttpOnly, **SameSite=Strict**, `secure:false`. Mọi request ghi (POST/PUT/PATCH/DELETE, kể cả login/logout) **bắt buộc** header `X-Requested-With: hr-manager`, thiếu → 403.
- Khi `frontend/dist/index.html` chưa có, `GET /` rơi xuống `next()` → trang 404 mặc định của Express (HTML thô). B20 phải có bước kiểm tra build trước khi đóng gói (mục 2.5).

### 2.2 Cấu trúc & công cụ (PLAN 5.1–5.2)

```
frontend/
  package.json            # name "frontend", scripts: dev, build, preview, test, lint(tùy)
  index.html              # lang="vi", <title>HR Manager</title>, <div id="root">, <noscript>
  vite.config.ts  tailwind.config.ts  postcss.config.js  tsconfig.json
  public/favicon.svg      # icon tĩnh (không CDN)
  src/
    main.tsx  App.tsx  index.css (@tailwind base/components/utilities + CSS biến token)
    api/  auth/  router.tsx  utils/  components/{layout,ui}  features/dynamic  pages/…
```

Công nghệ cố định: React 18, Vite, React Router 6, TanStack Query 5, Tailwind 3, React Hook Form + Zod, Vitest + RTL.

### 2.3 Yêu cầu cho `vite.config.ts` (F01)

| Mục | Giá trị bắt buộc | Lý do |
|-----|------------------|-------|
| `base` | `'/'` (tuyệt đối, **không** `'./'`) | Route SPA sâu (`/employees/12/edit`) tải `assets/…` đúng khi F5; backend fallback `index.html` ở mọi đường dẫn |
| `build.outDir` | `'dist'` → `frontend/dist` | Khớp `config.frontendDist` |
| `build.assetsDir` | `'assets'` (mặc định, tên có hash) | Cache dài hạn an toàn; mỗi bản phát hành đổi hash |
| `build.sourcemap` | `false` cho release | Không lộ mã nguồn, giảm dung lượng zip |
| `server.port` | `5173`, `host: true` không cần | Dev |
| `server.proxy` | `'/api'` → `http://localhost:8080` (`changeOrigin:false`) | Cùng origin ở dev nên cookie SameSite=Strict hoạt động, không cần CORS (backend **không** bật CORS) |
| Không dùng | `@vitejs/plugin-legacy`, CDN, `<link>` Google Fonts, `<script src="http…">` | Offline |

- Backend dev chạy cổng 8080 (`PORT` mặc định). Nếu đổi cổng backend dev, đọc từ biến `VITE_API_TARGET` (mặc định `http://localhost:8080`).
- Tailwind `content: ['./index.html','./src/**/*.{ts,tsx}']`; token ở mục 3 đặt trong `theme.extend`.
- `index.html` có `<noscript>Ứng dụng cần bật JavaScript để chạy.</noscript>` và một khối kiểm tra trình duyệt cũ (mục 9.4).

### 2.4 Script gốc cần có (F01 → B20 dùng)

| Script (root `package.json`) | Việc làm |
|------------------------------|----------|
| `dev` | Chạy song song backend (`npm run dev -w backend`) và frontend (`npm run dev -w frontend`); cần `concurrently` (devDependency gốc) hoặc tương đương; Ctrl+C dừng cả hai |
| `build:frontend` | `npm run build -w frontend` → `frontend/dist` |
| `build` | `build:frontend` rồi `npm run build -w backend` (thứ tự này; backend build không phụ thuộc dist nhưng release cần cả hai) |
| `test` | Backend + frontend (`npm test -w backend && npm test -w frontend`) |
| `release` | (B20) `node scripts/build-release.mjs` |

Test RTL tối thiểu của F01: render `<App/>` ở `/login` thấy tiêu đề "Đăng nhập" và nút "Đăng nhập".

### 2.5 Hợp đồng đóng gói cho B20

1. Bản phát hành chép **nguyên** `frontend/dist/` vào `release/hr-manager-<ver>/frontend/dist/`, cùng cấp với `backend/dist/` (không chép `src`, `node_modules` của frontend — frontend không cần ở runtime).
2. `build-release.mjs` kiểm tra trước khi nén, **dừng với lỗi rõ ràng** nếu: (a) thiếu `frontend/dist/index.html`; (b) `index.html` hoặc bất kỳ `*.js/*.css` trong `dist` chứa URL `http://`/`https://` tới host ngoài (trừ chuỗi namespace SVG `http://www.w3.org/…` và `localhost`); (c) có `*.map`.
3. Smoke test sau khi giải nén (script hoặc hướng dẫn trong B21): `node backend/dist/server.js` rồi `GET /api/health` → 200 `{status:"ok", db:"ok", maintenance:"OPEN"}`; `GET /` → 200 `text/html`; `GET /employees/1` (không phải tệp) → 200 cùng `index.html`; `GET /assets/<tệp có hash>` → 200 đúng loại MIME; `GET /api/xyz` → 404 JSON.
4. **Cache:** `express.static` mặc định gửi `Cache-Control: public, max-age=0` + ETag; tệp `assets/*` có hash nên chấp nhận được; `index.html` do `res.sendFile` gửi cũng `max-age=0`. Sau nâng cấp (B20/B21 mục "Nâng cấp"), người dùng chỉ cần F5; không cần yêu cầu xóa cache.
5. `FRONTEND_DIST` chỉ cần đặt khi IT chép `frontend/dist` sang nơi khác; ghi trong `.env.example` (đã có dòng chú thích) — không đưa vào `install.cmd` hỏi người dùng.
6. HTTPS (tùy chọn, Q3): frontend dùng đường dẫn tương đối (`/api/...`) nên chạy được dưới HTTP hoặc HTTPS sau reverse proxy mà không đổi mã; khi bật HTTPS cần đặt `secure:true` cho cookie (việc của backend/B21, ghi chú: hiện `secure:false`).
7. Kích thước bundle mục tiêu: JS gzip ≤ 400 KB tổng (máy LAN, không quan trọng tuyệt đối, nhưng tránh thêm thư viện biểu đồ nặng — biểu đồ thống kê tự vẽ SVG/CSS).

---

## 3. Design token (Tailwind `theme.extend`)

### 3.1 Màu (tỉ lệ tương phản tính trên nền ghi bên cạnh, tất cả ≥ 4.5:1 với văn bản thường)

| Token | Hex | Dùng cho | Tương phản |
|-------|-----|----------|-----------|
| `primary-600` | `#2563EB` | nút chính, liên kết, tab đang chọn | chữ trắng trên nền này 5.2:1 |
| `primary-700` | `#1D4ED8` | hover/active nút chính, focus ring | trắng 6.7:1 |
| `primary-50` | `#EFF6FF` | nền hàng chọn, nền thông tin | chữ `ink-900` > 15:1 |
| `ink-900` | `#111827` | chữ chính | trên `surface` 16:1 |
| `ink-600` | `#4B5563` | chữ phụ, nhãn | trên trắng 7.5:1 |
| `ink-500` | `#6B7280` | placeholder, chú thích (chỉ chữ ≥ 12px) | trên trắng 4.8:1 |
| `surface` | `#FFFFFF` | thẻ, bảng, modal | — |
| `canvas` | `#F3F4F6` | nền trang | `ink-900` 14:1 |
| `line` | `#D1D5DB` | viền input/bảng | (thành phần giao diện cần ≥ 3:1: viền input dùng `#9CA3AF` — token `line-strong`) |
| `danger-700` | `#B91C1C` | chữ lỗi, nút xóa | trắng 6.5:1; trên `danger-50` 5.9:1 |
| `danger-50` | `#FEF2F2` | nền thông báo lỗi, hàng lỗi | |
| `success-700` | `#15803D` | thành công | trắng 5.0:1 |
| `success-50` | `#F0FDF4` | nền thành công | |
| `warn-800` | `#92400E` | chữ cảnh báo | trên `warn-50` 7.1:1 |
| `warn-50` | `#FFFBEB` | nền banner "đang nhập dữ liệu" (viền `#F59E0B`) | |
| `sidebar` | `#111827` nền, chữ `#E5E7EB` (13:1), mục chọn nền `#1F2937` + vạch trái `primary-600` | | |

Trạng thái **không chỉ dựa vào màu**: lỗi luôn kèm icon + chữ; trạng thái "Đang làm việc/Nghỉ việc" là chip có chữ.

### 3.2 Chữ

- Font: `"Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif` (Segoe UI có sẵn trên Windows, hỗ trợ tiếng Việt đầy đủ). Mã/Số hiệu: `ui-monospace, "Cascadia Mono", Consolas, monospace`.
- Cỡ cơ sở **14px** (mật độ bảng), thang: `xs 12 / sm 13 / base 14 / lg 16 / xl 20 / 2xl 24`. Chiều cao dòng 1.45. Tiêu đề trang 20px đậm (600); tiêu đề thẻ/nhóm 16px đậm; nhãn trường 13px đậm (500) `ink-600`.
- Số trong bảng: `tabular-nums`, căn phải.

### 3.3 Khoảng cách, bo góc, bóng

- Thang 4px của Tailwind (`1`=4, `2`=8, `3`=12, `4`=16, `6`=24, `8`=32). Padding trang 24px; khoảng cách giữa thẻ 16px; giữa nhãn–input 4px; giữa 2 trường trong form 16px (cột) / 12px (dòng).
- Bo góc: `rounded` 4px (input, nút, chip), `rounded-md` 6px (thẻ, modal nhỏ), `rounded-lg` 8px (modal lớn, vùng kéo thả). Không bo tròn lớn hơn.
- Bóng: thẻ `shadow-sm`; modal/popover `shadow-lg`; không bóng ở bảng.
- Chiều cao điều khiển: input/nút **36px** (`h-9`), nút nhỏ 28px, hàng bảng 40px, thanh trên cùng 56px, sidebar rộng 240px (thu gọn 64px).
- Z-index: sidebar 20, thanh trên 30, banner toàn cục 40, popover 50, modal 60, toast 70.

### 3.4 Focus & chuyển động

- Focus hiển thị: `outline: 2px solid #1D4ED8; outline-offset: 2px` cho mọi phần tử tương tác (không bỏ `outline`). Trên nền tối (sidebar) dùng viền trắng 2px.
- Chuyển động ≤ 150 ms, chỉ đổi màu/độ mờ; tôn trọng `prefers-reduced-motion` (tắt hoàn toàn spinner xoay → thay bằng chữ "Đang tải…" tĩnh + thanh tiến trình không chuyển động).

---

## 4. Sơ đồ màn hình & điều hướng

### 4.1 Cây route

```
/login                              công khai
/change-password                    đăng nhập (bắt buộc khi mustChangePassword)
/                                   → chuyển /employees
/employees                          mọi vai trò   Danh sách + lọc + xuất Excel
/employees/new                      mọi vai trò   Thêm hồ sơ
/employees/:id                      mọi vai trò   Xem hồ sơ (chỉ đọc)
/employees/:id/edit                 mọi vai trò   Sửa hồ sơ + tab chức năng
/employees/code/:staffCode          mọi vai trò   Chuyển tới /employees/:id hoặc 404
/import                             mọi vai trò   Nhập từ Excel (3 bước)
/import/history                     mọi vai trò   Lịch sử nhập (USER: của mình)
/stats                              mọi vai trò   Thống kê
/admin/functions                    ADMIN         Danh sách chức năng
/admin/functions/:id                ADMIN         Tab Trường | Danh mục | Xem trước
/admin/lookups                      ADMIN         Đơn vị, Khoa/phòng, danh mục chung
/admin/users                        ADMIN         Tài khoản
/admin/audit                        ADMIN         Nhật ký
/admin/trash                        ADMIN         Thùng rác
/admin/system                       ADMIN         Sao lưu + trạng thái cổng ghi
/403  /404  /500(lỗi dựng trang)    công khai trong app
```

Guard: chưa đăng nhập → `/login?next=<đường dẫn cũ>`; `mustChangePassword` → ép `/change-password` (mọi route khác chuyển về đó); USER vào `/admin/*` → `/403`; `/import/history` USER chỉ thấy phiên của mình (backend lọc).

### 4.2 Khung layout (mọi trang trừ login/đổi mật khẩu)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ [BANNER TOÀN CỤC cổng ghi — chỉ hiện khi writeGate ≠ OPEN] (z 40)           │
├───────────┬────────────────────────────────────────────────────────────────┤
│ HR Manager│ Thanh trên: [Mở theo Mã CBVC: [_____] (Enter)]      Họ tên ▾   │
│           ├────────────────────────────────────────────────────────────────┤
│ Nhân sự   │ Breadcrumb / Tiêu đề trang                    [Nút chính]      │
│ Nhập Excel│ ──────────────────────────────────────────────────────────────  │
│ Thống kê  │                                                                │
│ ───────── │                    NỘI DUNG                                    │
│ QUẢN TRỊ  │                                                                │
│ Chức năng │                                                                │
│ Danh mục  │                                                                │
│ Tài khoản │                                                                │
│ Nhật ký   │                                                                │
│ Thùng rác │                                                                │
│ Hệ thống  │                                                                │
└───────────┴────────────────────────────────────────────────────────────────┘
```

- Sidebar: nhóm "Nhân sự, Nhập từ Excel, Thống kê" cho mọi vai trò; nhóm "QUẢN TRỊ" (6 mục) **chỉ render cho ADMIN** (`useIsAdmin()`). Mục đang chọn có `aria-current="page"`.
- Menu người dùng (góc phải): "Đổi mật khẩu", "Đăng xuất" (`POST /api/auth/logout`, xong → `/login`). Hiện họ tên + chip vai trò ("Quản trị viên" / "Cán bộ").
- Ô **"Mở theo Mã CBVC"**: input tối đa 20 ký tự, tự IN HOA khi gõ, Enter → điều hướng `/employees/code/<mã>` → trang ByCode gọi `GET /api/employees/by-code/:staffCode`: 200 → `replace` sang `/employees/:id`; 404 → trang "Không tìm thấy hồ sơ có Mã CBVC `XXX`" kèm nút "Về danh sách". Phím tắt `/` (khi không đang gõ trong input) focus ô này. Label ẩn cho trình đọc màn hình: "Mở hồ sơ theo Mã CBVC".

### 4.3 Sơ đồ luồng chính

1. **Đăng nhập lần đầu:** `/login` → (200, `mustChangePassword`) → `/change-password` → (200, các phiên khác bị hủy) → `/employees`.
2. **Thêm nhân sự:** `/employees` → [Thêm nhân sự] → `/employees/new` (nhập Mã CBVC + trường bắt buộc) → [Lưu] → 201 → chuyển `/employees/:id/edit` (mở được các tab chức năng) → thêm bản ghi chức năng → [Xem hồ sơ].
3. **Tra cứu:** ô "Mở theo Mã CBVC" (Enter) hoặc `/employees` gõ từ khóa/lọc → bấm dòng → `/employees/:id`.
4. **Admin tạo chức năng mới:** `/admin/functions` → [Thêm chức năng] (tên, mã tự sinh, thứ tự, mô tả) → 201 → `/admin/functions/:id` → tab Danh mục (tạo danh mục + mục) → tab Trường (thêm trường, chọn kiểu, gắn danh mục) → tab Xem trước → USER F5 thấy tab mới trên hồ sơ.
5. **Nhập Excel:** `/import` → (1) chọn đối tượng, [Tải biểu mẫu] → điền Excel → (2) chọn tệp `.xlsx`, [Kiểm tra] → (3) có lỗi: [Tải tệp lỗi] → sửa → quay (2) tải lại; hết lỗi: [Xác nhận nhập N dòng] → hộp thoại xác nhận → đang xử lý → kết quả (thành công | đã khôi phục | sao lưu thất bại | khôi phục thất bại).
6. **Xóa 2 bước (ADMIN):** [Xóa] → `POST /api/delete-requests` → hộp 1 (tác động) [Tiếp tục] → hộp 2 (gõ lại mã) [Xóa khỏi danh sách] → `DELETE` → toast + cập nhật danh sách; khôi phục tại `/admin/trash`.
7. **Sao lưu (ADMIN):** `/admin/system` → [Sao lưu ngay] → 201 → dòng mới trong bảng → [Tải xuống].
8. **Đổi Mã CBVC (ADMIN):** `/employees/:id/edit` → [Đổi mã] → hộp xác nhận (cũ → mới, cảnh báo không dùng lại) → `PATCH /api/employees/:id {staffCode, version}`.

---

## 5. Quy ước chung dùng cho mọi màn hình

### 5.1 Bộ trạng thái bắt buộc

Mỗi màn hình/vùng dữ liệu phải cài đủ 5 trạng thái; bảng ở mục 8 chỉ ghi **nội dung riêng**; phần còn lại theo mẫu:

| Trạng thái | Mẫu chuẩn |
|-----------|-----------|
| **Đang tải** | Bảng/danh sách: 8 hàng skeleton (thanh xám, không xoay) + `aria-busy="true"` trên vùng, chữ ẩn "Đang tải dữ liệu…" (`role="status"`). Form: khung skeleton các ô, nút Lưu vô hiệu. Nút bấm đang gửi: chữ đổi "Đang lưu…", `disabled`, `aria-disabled`. Giữ dữ liệu cũ khi tải trang kế (TanStack `keepPreviousData`) và mờ 60%. |
| **Rỗng** | `EmptyState`: icon 48px xám, dòng đậm (tiêu đề), dòng phụ (hướng dẫn), 1 nút chính nếu người dùng có quyền tạo. |
| **Lỗi** | Khối `danger-50` + icon cảnh báo: dòng đậm "Không tải được <đối tượng>", dòng phụ lý do (từ `error.message` nếu là lỗi nghiệp vụ; nếu mất mạng: "Không kết nối được máy chủ. Kiểm tra mạng LAN rồi thử lại."), nút "Thử lại" (secondary). Không hiện stack/mã kỹ thuật; mã lỗi (`code`) chỉ ghi nhỏ ở cuối cho IT ("Mã lỗi: IMPORT_IN_PROGRESS"). |
| **Thành công** | Toast xanh 4 s (`role="status"`) ở góc dưới phải: "Đã lưu hồ sơ CB001 — Nguyễn Thị Ánh". Thành công quan trọng (nhập Excel, sao lưu) dùng khối thành công cố định thay vì toast. |
| **Không có quyền** | 401 → tự về `/login`; 403 route → trang `/403` ("Bạn không có quyền truy cập trang này. Liên hệ quản trị viên nếu cần." + nút "Về danh sách nhân sự"); 403 khi gọi API trong trang → toast đỏ "Bạn không có quyền thực hiện thao tác này." |

### 5.2 Định dạng lỗi API & ánh xạ ra giao diện

Backend trả `{ "error": { "code", "message", "details": { <field>: <msg> } } }` (PLAN 5.3). Quy tắc:

- `details[field]` → hiện **ngay dưới ô nhập tương ứng** (`aria-describedby`, `aria-invalid="true"`), focus vào ô lỗi đầu tiên theo thứ tự trên form. Tên field = tên thuộc tính JSON camelCase (`staffCode`, `idNumber`, `unitId`…) hoặc `key` của trường chức năng.
- Lỗi không gắn trường (`message`) → khối lỗi ở đầu form/hộp thoại (`role="alert"`).
- Bảng mã trạng thái dùng chung (client `api/client.ts` ném `ApiError {status, code, message, details}`):

| Status / code | Xử lý toàn cục |
|---------------|----------------|
| 401 (trừ `/auth/login`) | Xóa cache người dùng → `/login?next=…`, toast "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại." |
| 403 `PASSWORD_CHANGE_REQUIRED` | Chuyển `/change-password` |
| 403 khác | Toast "Bạn không có quyền thực hiện thao tác này." |
| 404 | Theo ngữ cảnh: trang `/404` cho route hồ sơ; toast cho thao tác |
| 409 `version` | Hộp thoại xung đột (mục 5.5) |
| 413 / 400 body quá lớn | Toast "Dữ liệu gửi lên quá lớn." |
| 429 | Hiện `message` + `Retry-After` nếu có |
| 500 | Toast "Hệ thống gặp lỗi. Thử lại sau; nếu vẫn lỗi hãy báo bộ phận IT." |
| **503 `IMPORT_IN_PROGRESS` / `MAINTENANCE` / `MAINTENANCE_RESTORE_FAILED`** | Bật `SystemStatusBanner`, giữ nguyên dữ liệu trên form, toast + nút "Thử lại" (mục 5.4) |
| mạng đứt (fetch reject) | Trạng thái lỗi mạng ở mục 5.1 |

### 5.3 Quy tắc biểu mẫu

- Mỗi input có `<label>` hiển thị (không dùng placeholder thay nhãn). Trường bắt buộc: nhãn có dấu `*` đỏ + `aria-required="true"`; chú thích đầu form: "Trường có dấu * là bắt buộc."
- Kiểm tra phía client bằng Zod chạy **khi rời ô (blur)** và khi bấm Lưu; luôn coi phản hồi 400 từ backend là chuẩn cuối cùng.
- Nút Lưu (primary) ở thanh dưới dính đáy (sticky footer) cùng nút "Hủy" (secondary). Phím `Ctrl+S` = Lưu trên form hồ sơ.
- **Cảnh báo rời trang chưa lưu:** khi form có thay đổi (`isDirty`) → chuyển route nội bộ hiện hộp thoại "Bạn có thay đổi chưa lưu. Rời trang và bỏ thay đổi?" [Ở lại] (primary) / [Rời trang] (secondary, danger text); đóng tab/F5 dùng `beforeunload`.
- Gửi 2 lần: nút bị `disabled` trong khi chờ; không tự retry request ghi.

### 5.4 Cổng ghi & banner toàn cục (US-23, PLAN 5.3, U01)

`SystemStatusBanner` ở đầu `<main>` (trên thanh trên cùng, `role="status"`/`role="alert"` cho đỏ), đọc `GET /api/system/status` (cho phép khi bảo trì; không cần quyền ADMIN):

| `writeGate` | Banner | Màu | Ghi chú |
|-------------|--------|-----|---------|
| `OPEN` | không hiện | | |
| `IMPORTING` | "Hệ thống đang nhập dữ liệu (do **<importedBy>** thực hiện). Các thao tác lưu tạm dừng — vui lòng thử lại sau ít phút." | vàng (`warn-50`, viền `#F59E0B`, icon đồng hồ) | `importedBy` = họ tên (backend); có thể thiếu → bỏ phần "(do … thực hiện)" |
| `RESTORING` | "Hệ thống đang khôi phục dữ liệu, vui lòng chờ…" | vàng | mọi `/api/*` có thể trả 503 `MAINTENANCE` trong lúc này |
| `RESTORE_FAILED` | "Hệ thống đang bảo trì do lỗi khôi phục dữ liệu. Vui lòng liên hệ quản trị." | đỏ (`danger-50`, viền `danger-700`) | ADMIN thấy thêm: "Bản sao lưu: `<backupPath>`. Chạy `restore.cmd "<backupPath>"` trên máy chủ." (dùng ô `<code>` có nút "Sao chép") — chỉ khi `backupPath` có trong response (backend chỉ trả cho ADMIN) |

Cơ chế (PLAN F13):
- Bật khi client nhận 503 có `code` ∈ {`IMPORT_IN_PROGRESS`, `MAINTENANCE`, `MAINTENANCE_RESTORE_FAILED`} **hoặc** khi lần thăm dò trả `writeGate ≠ OPEN`. Khi bật: thăm dò `GET /api/system/status` mỗi **5 giây** (dừng khi tab ẩn — `document.hidden`); khi `OPEN` → tự ẩn + toast "Hệ thống đã sẵn sàng, bạn có thể lưu lại." + invalidate toàn bộ cache.
- Khi đang `IMPORTING` các request `GET` vẫn 200 nhưng có thể chờ ≤ 10 s ở pha ghi đồng bộ → client dùng timeout thăm dò 15 s, không coi chậm là lỗi.
- Lưu form nhận 503: **giữ nguyên mọi giá trị đã nhập**, hiện toast đỏ "Chưa lưu được: hệ thống đang nhập dữ liệu. Dữ liệu của bạn vẫn còn trên màn hình." kèm nút **"Thử lại"** (gửi lại đúng dữ liệu hiện tại; nút chỉ bật khi `writeGate = OPEN`, có thể bấm sớm — nếu còn 503 thì giữ nguyên thông báo). Không tự gửi lại.
- Người đang nhập (chủ phiên) cũng thấy banner nhưng màn hình `/import` hiển thị trạng thái riêng của lượt commit (mục 8.9), tránh trùng lặp: nếu `importedBy` = chính mình và đang ở `/import` → ẩn banner vàng.
- **Ngoại lệ:** đăng xuất vẫn hoạt động khi cổng đóng (backend cho phép).

### 5.5 Xung đột phiên bản (409 từ `version`)

Hộp thoại modal (không đóng bằng nền): tiêu đề "Hồ sơ đã được người khác cập nhật"; nội dung "Có người vừa lưu thay đổi cho hồ sơ này. Hãy tải lại để xem bản mới nhất. Nội dung bạn đang nhập sẽ không bị mất — bạn có thể sao chép trước khi tải lại."; nút primary **[Tải lại hồ sơ]** (refetch, form về dữ liệu mới), secondary **[Giữ nội dung đang nhập]** (đóng hộp, không lưu; người dùng tự đối chiếu). Dùng cho hồ sơ, bản ghi chức năng.

### 5.6 Hộp thoại xóa 2 bước — `ConfirmDeleteDialog` (US-10, chỉ ADMIN)

Props: `entity`, `id`, `title`, `onDeleted`, `deleteUrl`. Luồng:

```
Bấm [Xóa]  ──POST /api/delete-requests {entity,id}──►  { token, confirmText, impact }
   │ (đang gọi: nút "Xóa" disabled "Đang kiểm tra…")
   ▼
HỘP 1  "Xóa <loại> '<tên>'?"                      ← icon cảnh báo vàng
        Tác động: <impact>   (vd "Chức năng có 1.250 bản ghi của 820 nhân sự")
        Mục xóa sẽ được chuyển vào Thùng rác, có thể khôi phục.
        [Hủy] (secondary)              [Tiếp tục] (primary)
   ▼
HỘP 2  "Xác nhận xóa"
        Gõ lại  CB001  vào ô dưới để xác nhận.   ← confirmText trong <code>, KHÔNG cho dán? → cho phép dán (người dùng tự gõ lại là chủ ý, không chặn paste)
        [__________]  (label: "Nhập lại để xác nhận")
        [Hủy] (secondary)      [Xóa khỏi danh sách] (danger, disabled cho tới khi khớp CHÍNH XÁC, phân biệt hoa/thường)
   ▼
DELETE <deleteUrl>/:id  body { confirmToken, confirmText }  → toast + đóng + invalidate
```

- `confirmText`: hồ sơ = Mã CBVC; chức năng = mã chức năng; trường = `key`; danh mục = tên; mục danh mục = mã; bản ghi chức năng = `XOA`; (backend).
- Nút của hộp 2 nhãn **"Xóa khỏi danh sách"** (PLAN ghi "Xóa vĩnh viễn khỏi danh sách" nhưng thực chất là xóa mềm, có thùng rác → dùng nhãn trung thực: **"Xóa khỏi danh sách"**; xem mục 14).
- Lỗi: 400 (token sai/hết hạn 5 phút/đã dùng/confirmText sai) → khối lỗi trong hộp 2 "Phiên xác nhận đã hết hạn hoặc không hợp lệ. Hãy đóng và thực hiện lại." + nút "Làm lại từ đầu"; 409 (vd danh mục đang gắn trường X, đơn vị còn khoa/phòng) → hiện `message` ở **hộp 1** (xảy ra khi tạo delete-request hoặc khi xóa), bỏ nút "Tiếp tục"; 403 → toast; 503 → xử lý theo 5.4, giữ hộp 2 mở, nút "Thử lại".
- Token hết hạn sau 5 phút: hộp 2 đếm ngược nhỏ "Hết hạn sau 04:32"; hết giờ → như lỗi 400 ở trên.
- Esc đóng hộp (hủy); focus bẫy trong hộp; mở hộp 2 focus vào ô nhập.

---

## 6. Thành phần dùng chung (`components/ui`)

| Component | Props chính | Biến thể / hành vi |
|-----------|-------------|--------------------|
| `Button` | `variant: primary\|secondary\|ghost\|danger`, `size: md\|sm`, `loading`, `icon` | `loading` → chữ "Đang…", disabled. Chỉ 1 `primary` trong 1 vùng. |
| `Input` | `label`, `error`, `hint`, `required`, `maxLength`, `prefix/suffix` | Hiện bộ đếm ký tự khi `maxLength` (vd Mã CBVC 20). |
| `TextArea` | như Input, `rows`, `maxLength` | Bộ đếm "123/4.000". |
| `NumberInput` | `integer`, `min`, `max` | Chấp nhận nhập có dấu `,`/`.` thập phân khi `!integer`; hiển thị lỗi theo min/max. Không dùng `type=number` (spinner, nuốt số 0 đầu) — dùng `inputMode="decimal"`. |
| `DateInput` | `value` (`YYYY-MM-DD`), `onChange`, `min`, `max` | Gõ `dd/MM/yyyy` (tự chèn `/`), kèm nút lịch (popover); ngày không có thật (31/02) → lỗi "Ngày không hợp lệ (dd/MM/yyyy)". Không phụ thuộc `<input type=date>` (khác biệt locale). |
| `Combobox` | `options`, `value`, `onChange`, `clearable`, `placeholder`, `loading`, `renderOption`, `disabledItems` | Gõ lọc **không dấu, không phân biệt hoa/thường** trên cả mã lẫn tên; ↑/↓/Enter/Esc; nút xóa chọn. Mục `isActive=false` bị ẩn khỏi danh sách khi tạo mới; nếu giá trị hiện tại là mục đã ẩn/xóa → hiện "Tên (đã ẩn)" / "Tên (đã xóa)" (xám nghiêng) và giữ nguyên được. Role `combobox`/`listbox`. |
| `Checkbox` / `Switch` | `label`, `checked` | Checkbox của trường kiểu `checkbox`. |
| `Table` | `columns`, `rows`, `sort`, `onSort`, `loading`, `empty`, `error`, `rowActions`, `onRowClick`, `stickyHeader` | Header dính; cột đầu "Mã CBVC" dính trái khi cuộn ngang; sắp xếp có `aria-sort`; dòng bấm được có `tabIndex=0` + Enter. |
| `Pagination` | `page`, `pageSize`, `total`, `onChange`, `pageSizes=[25,50,100]` | Hiện "Hiển thị 51–100 / 3.000". Mặc định 50, tối đa 100. |
| `Tabs` | `items`, `value`, `onChange` | `role="tablist"`, ←/→ chuyển, Home/End; tab có thể có chấm cảnh báo lỗi (hồ sơ: tab chứa trường lỗi). |
| `Modal` | `title`, `size: sm\|md\|lg`, `onClose`, `closeOnOverlay=false` | Bẫy focus, trả focus về nút mở, `aria-modal`, Esc đóng (trừ khi đang gửi). Footer: nút chính ở **phải**. |
| `Toast` | `kind: success\|error\|info`, `action` | Hàng đợi tối đa 3; lỗi không tự tắt trong 8 s (hoặc tới khi bấm đóng). |
| `EmptyState`, `ErrorState`, `Skeleton`, `Spinner` | | Theo 5.1. |
| `StaffLabel` | `staffCode`, `fullName`, `link?` | Hiển thị chuẩn "CB001 — Họ tên", `link` → `/employees/code/CB001`. |
| `StatusChip` | `status: WORKING\|LEFT\|…` | Chip chữ + màu (Đang làm việc xanh, Nghỉ việc xám; trạng thái nhập: xem 8.10). |
| `PhotoUpload` | `employeeId`, `photoUrl`, `readOnly` | JPG/PNG ≤ 2 MB kiểm tra client; xem trước; thay → `PUT /api/employees/:id/photo` multipart. Chưa có ảnh: hình đại diện chữ cái đầu. `alt="Ảnh đại diện của <Họ tên>"`. |
| `FileUpload` | `value (fileId, name)`, `onChange` | PDF/DOC/DOCX/XLS/XLSX/JPG/PNG ≤ 10 MB; thanh tiến trình; `POST /api/files` → `fileId`; liên kết tải `GET /api/files/:id` (tên gốc); nút gỡ. |
| `ConfirmDeleteDialog` | mục 5.6 | |
| `SystemStatusBanner` | mục 5.4 | |
| `UnsavedChangesGuard` | `when` | mục 5.3 |
| `CopyButton` | `text` | Sao chép đường dẫn/lệnh; thông báo "Đã sao chép". |

Component nghiệp vụ động (`features/dynamic`): `FieldInput` (6 kiểu, mục 8.5), `FieldDisplay`, `buildZod(definition)`, `RecordTab`, `RecordFormModal`, `FunctionFilter` (mục 8.3).

---

## 7. Màn hình — danh sách tổng hợp

| # | Route | Mục đích | Vai trò | Dữ liệu chính |
|---|-------|----------|---------|---------------|
| 8.1 | `/login` | Đăng nhập | công khai | form |
| 8.2 | `/change-password` | Đổi mật khẩu | đăng nhập | form |
| 8.3 | `/employees` | Danh sách, tìm, lọc, xuất | mọi | `GET /api/employees` |
| 8.4 | `/employees/new`, `/:id/edit` | Thêm/sửa hồ sơ chung + tab chức năng | mọi (đổi mã: ADMIN) | `GET/POST/PATCH /api/employees` |
| 8.5 | `/employees/:id` | Xem hồ sơ chỉ đọc | mọi (lịch sử/xóa: ADMIN) | hồ sơ + bản ghi |
| 8.6 | `/employees/code/:staffCode` | Tra theo mã | mọi | `by-code` |
| 8.7 | `/admin/functions`, `/:id` | Thiết kế chức năng động | ADMIN | `/api/functions…` |
| 8.8 | `/admin/lookups` | Đơn vị, khoa/phòng, danh mục chung | ADMIN (đọc: mọi qua combobox) | `/api/units`… |
| 8.9 | `/import` | Nhập Excel 3 bước | mọi | `/api/imports…` |
| 8.10 | `/import/history` | Lịch sử nhập | mọi (USER: của mình) | `GET /api/imports` |
| 8.11 | `/stats` | Thống kê | mọi | `/api/stats…` |
| 8.12 | `/admin/users` | Tài khoản | ADMIN | `/api/users` |
| 8.13 | `/admin/audit` | Nhật ký | ADMIN | `/api/audit` |
| 8.14 | `/admin/trash` | Thùng rác | ADMIN | `/api/trash` |
| 8.15 | `/admin/system` | Sao lưu + cổng ghi | ADMIN | `/api/system/*` |
| 8.16 | `/403`, `/404` | Trang lỗi | — | — |

Ở mỗi màn hình dưới đây: **Bố cục**, **Thành phần**, **Trạng thái** (5 loại), **Responsive**, **Ghi chú**. "Trạng thái" chỉ nêu nội dung khác mẫu 5.1.

---

## 8. Chi tiết từng màn hình

### 8.1 Đăng nhập — `/login`

```
            ┌────────────────────────────────────┐
            │  [logo]  HR Manager                │
            │  Quản lý thông tin nhân sự         │
            │  ────────────────────────────────  │
            │  [Lỗi: Tên đăng nhập hoặc mật khẩu │  ← role=alert, ẩn khi không lỗi
            │   không đúng]                      │
            │  Tên đăng nhập *                   │
            │  [____________________] (max 64)   │
            │  Mật khẩu *                        │
            │  [____________________] [Hiện]     │
            │  [        Đăng nhập        ]  ← primary, duy nhất
            │  Quên mật khẩu? Liên hệ quản trị.  │
            └────────────────────────────────────┘
```

- Card 400px giữa màn hình, nền `canvas`. Enter gửi form. `autocomplete="username"` / `"current-password"`. Nút "Hiện/Ẩn" đổi `type`, `aria-pressed`.
- Gọi `POST /api/auth/login {username, password}` → 200 `{user}`; tải `?next` nếu hợp lệ (chỉ đường dẫn nội bộ bắt đầu bằng `/`, chặn `//`, `http`), nếu `user.mustChangePassword` → `/change-password`.
- **Trạng thái:** đang tải = nút "Đang đăng nhập…"; lỗi: 401 "Tên đăng nhập hoặc mật khẩu không đúng" (không nói sai trường nào); 400 (tên > 64 ký tự) "Tên đăng nhập tối đa 64 ký tự"; 403 `ACCOUNT_DISABLED` "Tài khoản đã bị khóa, vui lòng liên hệ quản trị"; 429 "Đăng nhập sai quá nhiều lần, tài khoản bị khóa tạm thời 15 phút" hoặc (theo IP) "Đăng nhập sai quá nhiều lần từ thiết bị này, vui lòng thử lại sau ít phút" (hiện `Retry-After` đổi ra phút nếu có), vô hiệu hóa nút theo giờ đó; 503 (đang nhập dữ liệu — đăng nhập cũng bị chặn!) "Hệ thống đang nhập dữ liệu, vui lòng thử lại sau ít phút." + tự thử lại thủ công; mạng lỗi như 5.1. Thành công = chuyển trang. Rỗng/không có quyền: không áp dụng. Đã đăng nhập mà vào `/login` → `/employees`.
- **Cổng bảo trì:** khi `RESTORE_FAILED`, `/api/auth/*` trả 503 `MAINTENANCE_RESTORE_FAILED` → trang login hiện **khối đỏ** thay form: "Hệ thống đang bảo trì do lỗi khôi phục dữ liệu. Vui lòng liên hệ quản trị." (đọc `/api/health` → `maintenance`, vì `/api/system/status` cần đăng nhập). Xem mục 13.
- **Responsive:** card co về `max-w-[400px] w-[calc(100%-32px)]`; nội dung không đổi.
- Tab title: "Đăng nhập — HR Manager". Không lưu mật khẩu ở client ngoài trình quản lý của trình duyệt.

### 8.2 Đổi mật khẩu — `/change-password`

- Hai ngữ cảnh: (a) **bắt buộc** (sau tài khoản mới/đặt lại, `mustChangePassword`): không có sidebar, banner xanh "Bạn cần đổi mật khẩu trước khi tiếp tục.", không có nút Hủy; (b) **tự nguyện** từ menu người dùng: trong layout thường, có nút Hủy.
- Trường: "Mật khẩu hiện tại *", "Mật khẩu mới *" (gợi ý: "Ít nhất 8 ký tự, gồm chữ và số."), "Nhập lại mật khẩu mới *" (kiểm tra khớp phía client). Nút primary **[Đổi mật khẩu]**.
- `POST /api/auth/change-password {currentPassword, newPassword}` → 200: toast "Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất." → `/employees`. Lỗi theo trường: 400 `currentPassword` "Mật khẩu hiện tại không đúng"; 400 `newPassword` "Mật khẩu mới phải khác mật khẩu cũ" hoặc yếu (≥ 8 ký tự, có chữ và số).
- **Trạng thái:** đang gửi, lỗi theo trường, 503 (như 5.4, giữ form), thành công = toast + chuyển trang; rỗng/không quyền không áp dụng (401 → `/login`). **Responsive:** như 8.1.

### 8.3 Danh sách nhân sự — `/employees`

```
Nhân sự                                          [Nhập từ Excel] [Xuất Excel] [+ Thêm nhân sự]*
┌ Tìm kiếm ──────────────────────────────────────────────────────────────────────────────┐
│ [🔍 Tìm theo họ tên, Mã CBVC, điện thoại, CCCD…        ] ☐ Tìm cả trong dữ liệu chức năng │
│ Đơn vị [▾] Khoa/phòng [▾] Loại NV [▾] Chức vụ [▾] Chức danh NN [▾] Giới tính [▾]          │
│ Trạng thái [Đang làm việc ▾] Tuổi từ [__] đến [__]  [+ Lọc theo chức năng]   [Xóa bộ lọc]  │
│ Chip: [Khen thưởng › Hình thức = Bằng khen ✕] [Trình độ › Loại bằng = ThS ✕]               │
└────────────────────────────────────────────────────────────────────────────────────────┘
 3.000 nhân sự                                        Sắp xếp: [Họ tên A→Z ▾]
┌────────┬──────────────┬───────┬──────────┬───────────────────┬──────────┬────────┬──────┐
│Mã CBVC │ Họ tên       │ Giới  │ Ngày sinh│ Đơn vị / Khoa-phòng│ Chức vụ  │ Loại NV│ T.thái│
├────────┼──────────────┼───────┼──────────┼───────────────────┼──────────┼────────┼──────┤
│CB001   │[ảnh] Nguyễn… │ Nữ    │01/01/1990│ BV A / Khoa Nội    │ Điều dưỡng│ Viên chức│ Đang LV│
└────────┴──────────────┴───────┴──────────┴───────────────────┴──────────┴────────┴──────┘
                                 Hiển thị 1–50 / 3.000   ‹ 1 2 3 … 60 ›   Mỗi trang [50 ▾]
```
(* nút primary duy nhất của vùng đầu trang là **[+ Thêm nhân sự]**; "Nhập từ Excel" và "Xuất Excel" là secondary.)

**Thành phần & hành vi**
- Ô tìm: debounce 300 ms, gửi `q`. Placeholder không thay nhãn (có label ẩn). Gợi ý dưới ô: "Gõ không dấu cũng được. Gõ đúng Mã CBVC để đưa người đó lên đầu." Checkbox "Tìm cả trong dữ liệu chức năng" → `inRecords=1`; khi bật hiện chú thích "Có thể chậm hơn" (backend ghi nhận chậm: p97,5 ≈ 2,5 s với 30.000 bản ghi — REVIEW L-01), hiện spinner ở ô tìm, **không chặn nhập**.
- Bộ lọc cố định → tham số: `unitId`, `departmentId` (phụ thuộc đơn vị — chỉ liệt kê khoa/phòng của đơn vị đã chọn; đổi đơn vị xóa khoa/phòng), `employeeTypeId`, `positionId`, `professionalTitleId`, `gender` (`MALE|FEMALE`; nhãn "Nam/Nữ"), `status` (`WORKING` mặc định | `LEFT` | `ALL`; nhãn "Đang làm việc / Đã nghỉ việc / Tất cả"), `ageFrom`, `ageTo` (tuổi nguyên; `ageFrom > ageTo` → lỗi "Tuổi từ phải ≤ tuổi đến", không gửi).
- **"+ Lọc theo chức năng"** mở popover 3 bước: (1) chọn chức năng (danh sách từ `GET /api/functions`), (2) chọn trường **có `filterable`** của chức năng đó (chức năng không có trường lọc hiện mờ "Chưa có trường nào cho phép lọc"), (3) điều kiện theo kiểu: `catalog` → Combobox mục (`ff.<fieldId>=<itemId>`); `checkbox` → Có/Không (`ff.<fieldId>=true|false`); `number` → từ/đến (`ff.<id>.from/.to`); `date` → từ/đến (DateInput); `text` → "chứa" (không dấu). Xong → thêm **chip** "Chức năng › Trường: giá trị ✕". Chú thích: "Nhân sự có ít nhất 1 bản ghi thỏa điều kiện." Nhiều chip = AND.
- Mọi bộ lọc, từ khóa, sort, trang lưu trên **URL** (`?q=&unitId=…&page=2`); thay đổi lọc reset `page=1`; nút Back của trình duyệt hoạt động.
- Sắp xếp: dropdown + bấm tiêu đề cột (Mã CBVC `code`, Họ tên `name`, Ngày sinh `dob`; tiền tố `-` = giảm).
- Cột (theo thứ tự, **Mã CBVC là cột đầu**, dính trái): Mã CBVC (mono), Họ tên (ảnh 28px + tên, `alt=""` vì tên đã có chữ), Giới tính, Ngày sinh (dd/MM/yyyy, tuổi nhỏ bên dưới), Đơn vị / Khoa/phòng (2 dòng), Chức vụ, Loại nhân viên, Trạng thái (chip). Bấm hàng (hoặc Enter) → `/employees/:id`. Cột "Thao tác" cuối: biểu tượng "Sửa" → `/employees/:id/edit`.
- **Xuất Excel** → hộp thoại: "Xuất danh sách đang lọc (N nhân sự)" + danh sách checkbox chức năng kèm theo (tối đa 5, vượt thì các ô còn lại bị vô hiệu); nút primary **[Tải về]** → `GET /api/employees/export?<bộ lọc hiện tại>&functions=1,3` tải `danh-sach-nhan-su-YYYYMMDD.xlsx`. Quá 5.000 nhân sự → 400 "Vui lòng thu hẹp bộ lọc" hiện trong hộp thoại; N > 5.000 chặn trước phía client với cùng câu. Tải bằng `fetch` → blob để bắt lỗi JSON (không dùng `<a href>` trực tiếp).
- **[Nhập từ Excel]** → `/import`. Ở danh sách chỉ là liên kết (secondary).

**Trạng thái**
- *Đang tải:* skeleton 8 hàng; thay đổi bộ lọc giữ bảng cũ mờ.
- *Rỗng, chưa lọc:* "Chưa có nhân sự nào" + "Thêm nhân sự đầu tiên hoặc nhập danh sách từ Excel." + nút [Thêm nhân sự] (primary) và liên kết "Nhập từ Excel".
- *Rỗng, đang lọc:* "Không tìm thấy nhân sự phù hợp" + nút [Xóa bộ lọc] (đặt lại mọi điều kiện, `status` về WORKING).
- *Lỗi:* khối lỗi 5.1 + [Thử lại]; 400 do bộ lọc sai (vd tuổi) hiện ngay dưới ô.
- *Thành công:* sau khi quay lại từ form lưu → toast; sau nhập Excel thành công danh sách được invalidate.
- *Không có quyền:* không có route cấm (mọi vai trò xem được).
- **Responsive:** ≥ 1280 đầy đủ cột; 1024–1279 ẩn cột Chức vụ, Loại NV (có trong hồ sơ); < 1024 bộ lọc gập trong nút "Bộ lọc (n)" mở panel dưới; < 640 bảng cuộn ngang, cột Mã CBVC dính, nút đầu trang xuống hàng.

### 8.4 Thêm/Sửa hồ sơ — `/employees/new`, `/employees/:id/edit`

```
← Danh sách    CB001 — Nguyễn Thị Ánh                              (khi tạo: "Thêm nhân sự mới")
┌──────────┐ ┌ [Thông tin 1] [Thông tin 2] [Trình độ CM] [Quá trình CT] [Khen thưởng] … ┐
│  [ảnh]   │ │ ── Định danh & công tác ───────────────────────────────────────────────  │
│ 3x4      │ │ Mã CBVC * [CB001      ] [Đổi mã]   Mã 2 [      ]  Bí danh [          ]  │
│ [Chọn ảnh]│ │ Họ tên *  [Nguyễn Thị Ánh               ]  Giới tính * (•) Nam ( ) Nữ    │
│ JPG/PNG  │ │ Ngày sinh * [01/01/1990]   Đơn vị * [▾]   Khoa/phòng * [▾]               │
│ ≤ 2 MB   │ │ Loại nhân viên * [▾]  Chức vụ [▾]  Chức danh NN [▾]  Loại lao động [▾]   │
│          │ │ Công việc chính [▾]  Ngày làm chính thức [  ]  Ngày vào làm [  ]          │
│          │ │ Trạng thái (•) Đang làm việc ( ) Nghỉ việc   Ngày nghỉ [  ] (khi nghỉ)    │
└──────────┘ └──────────────────────────────────────────────────────────────────────────┘
 ────────────────────────────────────────────────────────────────────────────────────────
 Sticky:                                         [Hủy]  [Xem hồ sơ]   [Lưu]* (primary)
```

**Chia nhóm trường (ĐỀ XUẤT, đủ trường 5.4.2):**
- **Tab "Thông tin 1" — Định danh & công tác:** `staffCode`*, `code2`, `alias`, `fullName`*, `gender`*, `dateOfBirth`*, `unitId`*, `departmentId`*, `positionId`, `professionalTitleId`, `employeeTypeId`*, `laborTypeId`, `mainJobId`, `officialDate`, `startDate`, `status`, `leftDate`.
- **Tab "Thông tin 2":** nhóm *Liên hệ & giấy tờ* — `email`, `phone`, `ethnicityId`, `nationalityId`, `religionId`, `idNumber`, `idIssueDate`, `idIssuePlaceId`, `socialInsuranceNo`, `socialInsuranceDate`, `healthInsuranceNo`, `maritalStatusId`, `educationLevelId`; nhóm *Địa chỉ & phân nhóm* — `permanentAddress`, `temporaryAddress`, `hometown`, `birthPlace`, `medicalSpecialtyTypeId`, `specialtyGroupId`, `stateMgmtGroupId`, `leadershipGroupId`, `note`, `evaluation` (2 ô nhiều dòng).
- **Tab chức năng** (sau 2 tab trên, theo `sort_order`): sinh từ `GET /api/functions` (mục 8.5). Tên tab = tên chức năng.
- Lưới 2 cột (≥ 1280: 3 cột cho nhóm công tác); nhãn trên input.

**Mã CBVC (quy tắc A7, US-04, US-22):**
- Tạo mới: ô nhập thường, tối đa 20 ký tự, tự trim + IN HOA khi rời ô (hiển thị đúng giá trị sẽ lưu). Chú thích: "Duy nhất, không phân biệt hoa/thường, không dùng lại kể cả khi hồ sơ đã xóa."
- Sửa, **USER**: ô chỉ đọc (nền xám, `readOnly`, kèm tooltip/hint "Chỉ quản trị viên được đổi Mã CBVC."), không có nút "Đổi mã". Frontend **không gửi `staffCode`** khi không đổi (backend bỏ qua nếu bằng giá trị cũ; khác → 403).
- Sửa, **ADMIN**: ô chỉ đọc + nút secondary **[Đổi mã]** → hộp thoại: "Đổi Mã CBVC"; hiển thị "**CB001** → [ô nhập mã mới]"; cảnh báo vàng "Mã cũ sẽ **không được cấp lại** cho hồ sơ khác. Bản ghi chức năng, ảnh, tệp và nhật ký vẫn gắn với đúng người."; nút primary **[Đổi mã]** (gửi `PATCH {staffCode, version}`), secondary [Hủy]. Lỗi 409 `staffCode` ("Mã CBVC đã tồn tại" / "…thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác" / mã đã từng dùng) hiện dưới ô trong hộp; 400 (rỗng, > 20).
- Lỗi theo trường khi lưu: 400 `staffCode` "Mã CBVC là bắt buộc"; 409 `staffCode` như trên; 409 `idNumber` "Số CCCD đã tồn tại".
- Khi trùng với hồ sơ đã xóa (message chứa "Thùng rác") và người dùng là ADMIN: thêm liên kết "Mở Thùng rác" → `/admin/trash?entity=employee`.

**Quy tắc trường & kiểm tra client (khớp backend, US-04):** bắt buộc: họ tên, mã CBVC, giới tính, ngày sinh, đơn vị, khoa/phòng, loại nhân viên. Ngày sinh không ở tương lai và tuổi ≥ 18; ngày làm chính thức ≥ ngày vào làm; email đúng dạng; điện thoại 10 số bắt đầu 0; CCCD 9 hoặc 12 số; khoa/phòng thuộc đơn vị; `leftDate` ≥ `startDate` khi nghỉ việc (hiện khi chọn "Nghỉ việc"). Khoa/phòng chỉ liệt kê của đơn vị đã chọn (`GET /api/departments?unitId=`), đổi đơn vị → xóa khoa/phòng đã chọn. Danh mục: `GET /api/lookups/:type?active=true` (cache), giá trị hiện tại đã ẩn vẫn hiện "(đã ẩn)".

**Tạo mới:** form chỉ có tab Thông tin 1/2; các tab chức năng hiện mờ với tooltip "Lưu hồ sơ trước khi thêm dữ liệu này." (disabled, `aria-disabled`). [Lưu] → `POST /api/employees` → 201 → `navigate('/employees/:id/edit', {replace})` + toast; tab đầu tiên giữ nguyên.

**Ảnh:** chỉ khi đã có hồ sơ (khi tạo mới, vùng ảnh hiện "Lưu hồ sơ rồi mới thêm ảnh"). Chọn ảnh → kiểm tra client (loại JPG/PNG, ≤ 2 MB: lỗi "Ảnh phải là JPG hoặc PNG, tối đa 2 MB") → xem trước ngay → `PUT /api/employees/:id/photo` (multipart `file`) tự gửi khi chọn (độc lập với nút Lưu; không đổi `version`).

**Sửa/lưu:** `PATCH /api/employees/:id` body gồm các trường đã đổi (hoặc toàn bộ) + `version`; không đổi gì → 200 (không tăng version) → toast "Không có thay đổi để lưu." 409 version → hộp 5.5. Nút **[Xem hồ sơ]** (secondary) → `/employees/:id` (cảnh báo nếu có thay đổi chưa lưu).

**Trạng thái**
- *Đang tải (sửa):* skeleton form + tab; nút Lưu disabled.
- *Rỗng:* không áp dụng cho form; tab chức năng rỗng xem 8.5.
- *Lỗi:* tải hồ sơ 404 → trang 404 "Không tìm thấy hồ sơ" (id lạ hoặc đã xóa); lỗi khác → ErrorState + Thử lại. Lưu lỗi: lỗi theo trường + **thanh tóm tắt** đầu form "Có N lỗi cần sửa" (liên kết nhảy tới từng ô; tab chứa lỗi có chấm đỏ).
- *Thành công:* toast "Đã lưu hồ sơ CB001 — Nguyễn Thị Ánh".
- *Không có quyền:* USER không thấy "Đổi mã"; nút "Xóa hồ sơ" **không có** trên trang sửa (xóa ở trang xem, ADMIN).
- **Responsive:** ≥ 1280 ảnh trái 160px + form; 1024–1279 ảnh trên cùng, form 2 cột; < 1024 form 1 cột, thanh nút dính đáy; < 640 tab cuộn ngang.

### 8.5 Tab chức năng động & bản ghi (trên `/employees/:id/edit` và `/employees/:id`)

Tab sinh theo `GET /api/functions` (`{data:[{id,code,name,sortOrder,fields[],catalogs[…items]}]}`, ETag → 304). Chức năng ADMIN vừa thêm xuất hiện sau khi tải lại trang (F5) hoặc khi dữ liệu hết `staleTime` (đặt `staleTime` 60 s; refetch khi focus lại cửa sổ).

```
[Trình độ chuyên môn]  ← tab đang chọn                                      [+ Thêm bản ghi]*
┌────────────┬─────────────────┬──────────────┬──────────┬────────────┬─────────┬──────────┐
│ Loại bằng  │ Chuyên ngành    │ Nơi đào tạo  │ Năm TN   │ Ngày cấp   │ Tệp     │ Thao tác │
├────────────┼─────────────────┼──────────────┼──────────┼────────────┼─────────┼──────────┤
│ Thạc sĩ    │ Điều dưỡng      │ ĐH Y Dược    │ 2015     │ 01/07/2015 │ 📎 bang.pdf│ Sửa  Xóa │
└────────────┴─────────────────┴──────────────┴──────────┴────────────┴─────────┴──────────┘
```

- Bảng: cột = trường có `showInList`, thứ tự `sort_order`. Sắp xếp mặc định: **trường ngày đầu tiên giảm dần**, không có thì theo ngày tạo (backend trả sẵn). Số bản ghi hiện cạnh tên tab "(3)" khi đã tải.
- `GET /api/employees/:id/records?functionId=` (bắt buộc `functionId`). Tải khi mở tab lần đầu (lazy).
- **[+ Thêm bản ghi]** (primary của vùng tab; ẩn ở trang xem chỉ đọc) → `RecordFormModal` (Modal `md`/`lg` nếu > 8 trường): tiêu đề "Thêm <tên chức năng>" / "Sửa <tên chức năng>"; mỗi trường là `FieldInput` theo kiểu; nút primary **[Lưu]**, secondary [Hủy]. `POST /api/employees/:id/records {functionId, data, version?}` / `PATCH …/records/:recordId {data, version}`.
- **Nút Xóa:** chỉ ADMIN (`useIsAdmin()`); USER không thấy. Xóa qua `ConfirmDeleteDialog` entity `record`, `confirmText = "XOA"` (gõ XOA), `DELETE /api/records/:id`.
- Chức năng `is_active=false`: bảng đọc được nhưng nút Thêm/Sửa bị ẩn kèm chú thích "Chức năng đang tắt, chỉ xem" (backend trả 409 khi ghi).

**Quy tắc input/hiển thị theo kiểu trường (`options` từ định nghĩa):**

| Kiểu | Input (`FieldInput`) | Hiển thị (`FieldDisplay`) | Kiểm tra client (khớp backend) |
|------|----------------------|---------------------------|-------------------------------|
| `text` 1 dòng | `Input`, `maxLength` = `options.maxLength` hoặc 500 | chữ, cắt 1 dòng + tooltip đầy đủ | ≤ 500 ký tự |
| `text` nhiều dòng (`options.multiline`) | `TextArea` 4 dòng, bộ đếm | xuống dòng giữ nguyên (`whitespace-pre-wrap`); trong bảng cắt 2 dòng | ≤ 4.000 |
| `number` | `NumberInput`; `integer` → chỉ số nguyên; `min/max` hiện trong hint "Từ 1950 đến 2100" | căn phải, phân cách nghìn `vi-VN` | đúng kiểu, min/max, nguyên |
| `date` | `DateInput` | `dd/MM/yyyy` | ngày có thật; lưu `YYYY-MM-DD` |
| `catalog` | `Combobox` mục của **danh mục thuộc trường** (`options.catalogId`), chỉ mục `isActive` & chưa xóa; giá trị cũ đã ẩn/xóa vẫn hiện "(đã ẩn)"/"(đã xóa)" và giữ nguyên được nếu không đổi | tên mục (+ "(đã xóa)" xám) | mục thuộc đúng danh mục |
| `checkbox` | `Checkbox` có nhãn; bắt buộc = phải là boolean (false hợp lệ → không báo "bắt buộc" cho checkbox chưa tick) | "Có"/"Không" (kèm icon ✓/–) | boolean |
| `file` | `FileUpload` (≤ 10 MB; loại cho phép nêu ở 6) | liên kết tên tệp gốc + icon 📎 → `GET /api/files/:id` | tệp đã tải lên |

- Lỗi 400 từ backend map theo **`key`** của trường vào đúng ô trong modal; thông điệp thường gặp: "Trường này là bắt buộc", "Giá trị phải là số", "Giá trị phải nằm trong khoảng …", "Quá độ dài tối đa …", "Ngày không hợp lệ", "Mục danh mục không hợp lệ hoặc đã bị ẩn". Khóa lạ không map được → khối lỗi đầu modal.
- 409 version → hộp 5.5 (trong modal, nút "Tải lại bản ghi").

**Trạng thái (mỗi tab):** *Đang tải:* skeleton 3 hàng. *Rỗng:* "Chưa có dữ liệu" + nút [+ Thêm bản ghi] (chỉ khi được phép; trang xem: chỉ "Chưa có dữ liệu"). *Lỗi:* ErrorState + Thử lại (không ảnh hưởng tab khác). *Thành công:* toast "Đã thêm/đã lưu bản ghi". *Không có quyền:* ẩn nút xóa với USER.
**Responsive:** bảng cuộn ngang; modal full-width < 640, form 1 cột.

### 8.6 Xem hồ sơ — `/employees/:id`

```
← Danh sách     CB001 — Nguyễn Thị Ánh   [Đang làm việc]      [Sửa hồ sơ]* [⋯ Thêm ▾ (ADMIN: Xóa hồ sơ)]
┌────────┐ [Thông tin chung] [Trình độ CM] [Quá trình CT] [Khen thưởng] … [Lịch sử thay đổi (ADMIN)]
│ [ảnh]  │ ── Định danh & công tác ──  (nhãn: giá trị, 2–3 cột, chỉ đọc)
└────────┘ ── Liên hệ & giấy tờ ─────  ── Địa chỉ & phân nhóm ──
```

- Tiêu đề "Mã CBVC — Họ tên" (`StaffLabel`). Nút primary **[Sửa hồ sơ]** → `/employees/:id/edit`. Menu "⋯": ADMIN thấy **"Xóa hồ sơ"** (danger) → `ConfirmDeleteDialog` entity `employee`, `confirmText` = Mã CBVC, impact "N bản ghi chức năng"; thành công → `/employees` + toast "Đã chuyển hồ sơ CB001 vào Thùng rác".
- Trường trống hiện "—" (gạch dài, `aria-label="Chưa có dữ liệu"`). Danh mục đã xóa: "Tên (đã xóa)". Ngày dd/MM/yyyy; "Tuổi" hiển thị cạnh ngày sinh (từ backend).
- Tab "Lịch sử thay đổi" **chỉ ADMIN**: `GET /api/audit?employeeId=<id>` → bảng Thời điểm, Người thực hiện, Hành động (Tạo/Sửa/Xóa/Khôi phục/Nhập Excel), Đối tượng, Chi tiết (nút "Xem thay đổi" mở diff trước/sau; lần đổi mã hiện "Mã CBVC: CB001 → CB100"), phân trang.
- Trạng thái: *Đang tải:* skeleton; *Lỗi:* 404 → trang 404 "Không tìm thấy hồ sơ (có thể đã bị xóa)"; khác → ErrorState; *Rỗng* (tab chức năng, lịch sử): "Chưa có dữ liệu"/"Chưa có thay đổi nào"; *Thành công:* sau xóa; *Không quyền:* USER không thấy tab lịch sử và nút xóa.
- **Responsive:** như 8.4; nhóm thông tin xếp 1 cột dưới 1024.

### 8.7 Tra theo Mã CBVC — `/employees/code/:staffCode`

Trang trung gian: đang tải "Đang tìm hồ sơ CB001…" → `replace` tới `/employees/:id`. 404 → trang lỗi riêng "Không tìm thấy hồ sơ có Mã CBVC **CB001**" + gợi ý "Kiểm tra lại mã hoặc tìm theo họ tên." + nút primary [Về danh sách] (có truyền `?q=CB001`). Mã sai độ dài (> 20) → báo ngay tại ô, không gọi API. Lỗi mạng: ErrorState + Thử lại.

### 8.8 Thiết kế chức năng động (ADMIN) — `/admin/functions`, `/admin/functions/:id`

**Danh sách** `/admin/functions` (`GET /api/functions?includeInactive=true`):

```
Chức năng                                            [+ Thêm chức năng]*
┌ Thứ tự │ Tên chức năng        │ Mã           │ Trường │ Danh mục │ Trạng thái │ Thao tác ┐
│ 1      │ Trình độ chuyên môn  │ trinh_do_… │ 8      │ 2        │ Đang dùng  │ Mở  Xóa  │
```
- [+ Thêm chức năng] → modal: Tên *, Mã (tự sinh không dấu từ tên bằng `slugify`, dùng `_`, cho sửa **trước khi lưu**, sau đó không đổi — hiển thị chú thích), Thứ tự tab (số), Mô tả. `POST /api/functions` → 201 → vào trang chi tiết. 409 tên/mã trùng → lỗi dưới ô.
- Hàng bấm → chi tiết. "Xóa" → `ConfirmDeleteDialog` entity `function`, confirmText = mã chức năng, impact "Chức năng có N bản ghi của M nhân sự"; sau xóa: tab biến mất khỏi hồ sơ, khôi phục tại Thùng rác.
- *Trạng thái:* rỗng "Chưa có chức năng nào" + nút thêm; lỗi/ tải như chuẩn; USER vào → `/403`.

**Chi tiết** `/admin/functions/:id` — header: tên, mã (mono, chỉ đọc), chip trạng thái, switch "Đang dùng" (`PATCH is_active`), nút [Sửa thông tin]. 3 tab: **Trường | Danh mục | Xem trước**.

*Tab Trường:*
```
                                                         [+ Thêm trường]*   (n/40 trường, m/8 trường lọc)
 ⠿ │ Nhãn            │ Khóa (key)   │ Kiểu     │ Bắt buộc │ Lọc │ Hiện ở bảng │ Thao tác
 ⠿ │ Loại bằng       │ loai_bang    │ Danh mục │ ✓        │ ✓   │ ✓           │ Sửa Xóa
```
- Kéo thả `⠿` đổi thứ tự (cũng có nút ↑/↓ cho bàn phím, `aria-label="Chuyển lên"`): lưu bằng `PUT /api/functions/:id/fields/order {fieldIds:[…đủ mọi trường]}` ngay khi thả; lỗi → hoàn lại thứ tự cũ + toast.
- **Modal trường** (thêm/sửa): Nhãn *; Khóa (sinh tự động, hiển thị chỉ đọc, "không đổi được sau khi tạo"); Kiểu * (`text|number|date|catalog|checkbox|file` — nhãn "Văn bản / Số / Ngày / Danh mục / Hộp chọn / Tệp đính kèm"); các tùy chọn theo kiểu: text → "Nhiều dòng" (checkbox), độ dài tối đa; number → "Số nguyên" (checkbox), Nhỏ nhất, Lớn nhất; catalog → Combobox **chọn danh mục của chính chức năng này** (bắt buộc; chưa có danh mục → liên kết "Tạo danh mục ở tab Danh mục"); date/checkbox/file → không tùy chọn. Chung: "Bắt buộc", "Cho phép lọc" (ẩn với `file`; kèm đếm "Còn k/8"), "Hiện ở bảng". Sửa: **Kiểu** và **Danh mục** bị vô hiệu nếu trường đã có dữ liệu, chú thích "Trường đã có dữ liệu — không đổi kiểu được. Hãy tạo trường mới."
- Cảnh báo/lỗi: 409 `FIELD_TYPE_LOCKED` "Hãy tạo trường mới" (khối lỗi trong modal); `PATCH` trả `warnings[]` ("N bản ghi đang thiếu giá trị") khi bật Bắt buộc → toast vàng "Đã bật Bắt buộc. 12 bản ghi đang thiếu giá trị — chỉ bị yêu cầu nhập khi được sửa."; 400 quá 40 trường/8 trường lọc → lỗi dưới tương ứng; catalog thiếu danh mục → 400 dưới ô danh mục. Bật "Cho phép lọc" cho trường đã có dữ liệu: nút Lưu hiện "Đang lập chỉ mục…" (≤ 5 s).
- Xóa trường: `ConfirmDeleteDialog` entity `field`, confirmText = `key`; hộp 1 nêu "Dữ liệu đã nhập được giữ lại nhưng ẩn khỏi form, bảng, bộ lọc và xuất Excel; khôi phục từ Thùng rác."

*Tab Danh mục:* bố cục 2 cột: trái danh sách danh mục của chức năng + [+ Thêm danh mục] (tên; sửa tên; xóa → entity `catalog`, confirmText = tên; 409 "Đang gắn với trường X" hiện ở hộp 1); phải: bảng **mục** của danh mục đã chọn (Mã, Tên, Thứ tự, Hiển thị switch `isActive`, Thao tác Sửa/Xóa) + [+ Thêm mục] (Mã *, Tên *, Thứ tự; **mã không đổi sau khi tạo**, chú thích "Mã dùng khi nhập Excel, ví dụ DAIHOC"). Mã trùng → 409 dưới ô; xóa mục → entity `catalogItem`, confirmText = mã mục, impact "Đang được N bản ghi dùng". Mục đã ẩn hiển thị chip "Đã ẩn" xám.

*Tab Xem trước:* hiển thị form bản ghi dựng bằng đúng `FieldInput` (chế độ chỉ xem trước, không lưu) + bảng mẫu; chú thích "Đây là giao diện cán bộ sẽ thấy." — cho ADMIN kiểm tra trước khi cho USER dùng.

*Trạng thái chung:* Tab Trường rỗng: "Chức năng chưa có trường nào" + [+ Thêm trường]; Tab Danh mục rỗng: "Chưa có danh mục. Tạo danh mục nếu cần trường kiểu Danh mục."; lỗi/tải theo mẫu; thành công: toast; 503 (đang nhập): giữ modal mở, toast + Thử lại. **Không có quyền:** `/403`.
**Responsive:** ≥ 1280 bảng đủ cột; < 1024 tab Danh mục thành 1 cột (danh sách trên, mục dưới); kéo thả dùng nút ↑/↓ khi < 1024.

### 8.9 Danh mục chung — `/admin/lookups`

```
Danh mục chung
┌ Nhóm ──────────────┐ ┌ Đơn vị                                        [+ Thêm]* [Hiện mục đã ẩn ☐]
│ Đơn vị             │ │ Mã     │ Tên           │ Thứ tự │ Hiển thị │ Thao tác
│ Khoa/phòng         │ │ ...
│ ── Danh mục khác ──│ │
│ Chức vụ            │ │
│ Chức danh nghề nghiệp
│ Loại nhân viên … (15 loại từ GET /api/lookups/types)
└────────────────────┘
```
- Trái: "Đơn vị", "Khoa/phòng", rồi các `type` từ `GET /api/lookups/types` (nhãn tiếng Việt từ backend). Phải: bảng của nhóm đang chọn (`GET /api/units`, `/api/departments?unitId=`, `/api/lookups/:type`). **Khoa/phòng**: có Combobox "Đơn vị" ở đầu bảng (bắt buộc chọn để xem/ thêm), cột Đơn vị.
- Thêm/sửa trong modal: Mã * (**không đổi sau khi tạo**, khóa ở chế độ sửa), Tên *, Thứ tự, Hiển thị (switch `isActive`; tắt = ẩn khỏi dropdown nhập mới, hồ sơ cũ vẫn hiện tên). Khoa/phòng khi tạo: chọn Đơn vị (không đổi sau đó).
- Lỗi: 409 mã trùng ("Mã đã tồn tại" — kể cả mục đã xóa, gợi ý Thùng rác), 400 thiếu mã/tên, 409 xóa đơn vị còn khoa/phòng ("Đơn vị còn khoa/phòng, hãy xóa/chuyển khoa/phòng trước").
- Xóa: `ConfirmDeleteDialog` entity `unit|department|lookup`; impact "Đang được N hồ sơ sử dụng"; confirmText = mã.
- Trạng thái: rỗng "Nhóm này chưa có mục nào" + nút Thêm; lỗi/tải theo mẫu; "Hiện mục đã ẩn" thêm `includeDeleted`/hiển thị chip "Đã ẩn". **Quyền:** ADMIN; USER `/403` (USER vẫn đọc qua combobox ở form).
- **Responsive:** < 1024 cột nhóm thành Combobox "Chọn nhóm" phía trên bảng.

### 8.10 Nhập dữ liệu từ Excel — `/import` (US-17…US-23, A8, U07/F13)

Trang 3 bước dạng **stepper dọc/ngang** (bước đã xong thu gọn, có nút "Sửa"). Khi chưa qua bước, bước sau mờ (`aria-disabled`).

```
Nhập dữ liệu từ Excel
Quy tắc: • Chỉ nhận tệp Excel .xlsx (tệp .xls/.csv: mở bằng Excel → Lưu thành → Excel Workbook) • Tối đa 10.000 dòng, 10 MB
         • Cột đầu là Mã CBVC (bắt buộc) • Danh mục nhập MÃ (xem sheet "Danh mục") • Ngày dd/MM/yyyy
         • Toàn bộ hoặc không: còn lỗi thì không dòng nào được nhập • Hệ thống tự sao lưu trước khi ghi

① Chọn đối tượng & tải biểu mẫu
   (•) Hồ sơ nhân sự (thông tin chung)
   ( ) Chức năng: [ Trình độ chuyên môn ▾ ]   ← danh sách; mục không nhập được: mờ + lý do
   [Tải biểu mẫu]  (secondary)
② Tải tệp lên
   ┌──────────────────────────────────────────────┐
   │  Kéo thả tệp .xlsx vào đây hoặc [Chọn tệp]   │   accept=".xlsx"
   └──────────────────────────────────────────────┘
   Chế độ (chỉ hồ sơ): (•) Chỉ thêm mới  ( ) Chỉ cập nhật*  ( ) Thêm mới hoặc cập nhật*   (*ADMIN)
   ☐ Vẫn nhập dòng trùng (chức năng)
   [Kiểm tra tệp]* (primary)
③ Kết quả kiểm tra …
```

**Bước ① — Đối tượng & biểu mẫu**
- Radio "Hồ sơ nhân sự" / "Một chức năng" + Combobox chức năng (từ `GET /api/functions`). Chức năng **không nhập được** (có trường `file` bắt buộc — vd "Tập tin đính kèm" — hoặc không còn trường nhập được, hoặc đang tắt) hiện **mờ** kèm lý do "Chức năng này không hỗ trợ nhập từ Excel (có trường tệp bắt buộc)" — phát hiện từ định nghĩa client (field `type=file` & `required`) và xác nhận lại bằng 409 từ API biểu mẫu. 
- **[Tải biểu mẫu]** → `GET /api/imports/templates/employees` hoặc `/templates/functions/:functionId` (dùng `fetch` → blob → lưu `mau-nhap-ho-so-YYYYMMDD.xlsx` / `mau-nhap-<mã>-YYYYMMDD.xlsx` theo header `Content-Disposition`). Lỗi 409 `IMPORT_NOT_SUPPORTED`/"Chức năng này không hỗ trợ nhập từ Excel" hiển thị dưới nút; 404 "Chức năng không còn tồn tại, hãy tải lại trang". Đang tải: nút "Đang tạo biểu mẫu…".
- Dưới nút: chú thích 2 hàng tiêu đề "Hàng 1 là tên cột, hàng 2 là mã kỹ thuật — đừng sửa 2 hàng này; dữ liệu bắt đầu từ hàng 3."

**Bước ② — Tải tệp & tùy chọn**
- Vùng kéo thả (`role="button"`, bàn phím Enter/Space mở chọn tệp, `aria-describedby` quy tắc). **Chặn phía client**, không gửi request: đuôi khác `.xlsx` (gồm `.xls`, `.csv`, `.xlsm`, `.ods`) → lỗi dưới vùng: "Chỉ nhận tệp Excel .xlsx. Hãy mở tệp bằng Excel và chọn Lưu thành → Excel Workbook (.xlsx)"; > 10 MB → "Tệp vượt quá 10 MB". Chọn tệp hợp lệ: hiện tên + kích thước + nút [Bỏ chọn].
- Chế độ hồ sơ (radio): "Chỉ thêm mới" (`CREATE`, mặc định, mô tả "Mã CBVC đã có sẽ báo lỗi"); "Chỉ cập nhật" (`UPDATE`: "Mã CBVC phải đã có. Ô trống = giữ nguyên. Không đổi được Mã CBVC."); "Thêm mới hoặc cập nhật" (`UPSERT`). **Hai chế độ sau chỉ render cho ADMIN** (USER không thấy, backend trả 403 nếu cố gửi). Với "chức năng" không có chế độ (luôn thêm mới).
- Checkbox "Vẫn nhập dòng trùng" (chức năng; `duplicatePolicy=ALLOW`; mặc định tắt = `SKIP`): chú thích "Mặc định dòng trùng với bản ghi đã có hoặc trùng dòng trên trong tệp sẽ bị bỏ qua."
- **[Kiểm tra tệp]** (primary) → `POST /api/imports/validate` multipart: `file`, `target` (`employees`|`function`), `functionId?`, `mode`, `duplicatePolicy`. Trong lúc chờ: nút "Đang kiểm tra…" + thanh tiến trình không xác định + chữ "Tệp 10.000 dòng có thể mất đến 15 giây." (nút Kiểm tra, vùng tệp bị vô hiệu).
- Lỗi của bước này (hiển thị khối lỗi dưới nút, `role="alert"`):

| Phản hồi | Thông điệp |
|----------|-----------|
| 415 `UNSUPPORTED_FILE_TYPE` | "Chỉ nhận tệp Excel .xlsx. Hãy mở tệp bằng Excel và chọn Lưu thành → Excel Workbook (.xlsx)" |
| 400 `INVALID_FILE` | "Tệp không phải Excel .xlsx hợp lệ (có thể là tệp CSV/XLS bị đổi tên)." (nếu `message` backend khác → dùng `message`) |
| 400 cấu trúc (`MISSING_REQUIRED_COLUMN`, cột lạ/trùng, thiếu cột Mã CBVC, 0 dòng, > 10.000 dòng, > 60 cột, biểu mẫu sai đối tượng) | Hiện `message` + danh sách `details` (mỗi dòng 1 gạch đầu dòng) + gợi ý "Hãy tải lại biểu mẫu mới nhất và dán dữ liệu vào đúng cột." |
| 400 quá cỡ | "Tệp vượt quá 10 MB" |
| 403 (USER gửi UPDATE/UPSERT) | "Bạn chỉ được dùng chế độ Chỉ thêm mới." |
| 404 | "Chức năng không còn tồn tại. Hãy tải lại trang." |
| 409 chức năng không hỗ trợ | như bước ① |
| 429 | "Hệ thống đang xử lý tệp khác, vui lòng thử lại" + nút [Thử lại] |
| 503 `IMPORT_IN_PROGRESS` | "Hệ thống đang nhập dữ liệu, vui lòng thử lại sau ít phút" + [Thử lại]; banner 5.4 |
| mạng | ErrorState + [Thử lại] (giữ tệp đã chọn) |

**Bước ③ — Kết quả kiểm tra** (từ 200 `{importId, totalRows, validRows, errorRows, duplicateRows, toCreate, toUpdate, unchanged, warnings, errors, errorsTruncated?, preview}`)
```
Kết quả kiểm tra: mau-nhap-ho-so.xlsx                              Hết hạn sau 29:41
┌Tổng dòng┐┌Hợp lệ┐┌Lỗi (n)┐┌Trùng┐┌Thêm mới┐┌Cập nhật┐┌Không đổi┐     ← 7 thẻ số liệu
 ⚠ Biểu mẫu cũ, định nghĩa đã thay đổi   (warnings)
 Lỗi theo dòng   Lọc cột: [Tất cả ▾]    [Tải tệp lỗi]
 ┌ Dòng │ Cột (nhãn)       │ Giá trị │ Lỗi ─────────────────────────────┐   phân trang
 │ 4    │ Loại bằng (loai_bang) │ DH  │ Mã 'DH' không có trong danh mục 'Loại bằng' (xem sheet Danh mục) │
 Xem trước 20 dòng đầu (danh mục hiện "mã — tên"; chip từng dòng: Hợp lệ / Lỗi / Trùng — bỏ qua)
 ───────────────────────────────────────────────────────────────────────────────
 [Kiểm tra lại với tệp khác] (secondary)                [Xác nhận nhập 997 dòng]* (primary; khóa khi lỗi)
```
- Thẻ số liệu: Tổng, Hợp lệ, **Lỗi** (đỏ nếu > 0), Trùng, Thêm mới, Cập nhật, Không đổi (ẩn "Cập nhật/Không đổi" khi đối tượng là chức năng).
- Bảng lỗi `{row, column, key, label, value, message}`: cột "Dòng" = số hàng thật trong Excel; phân trang qua `GET /api/imports/:importId?page=&pageSize=` (≤ 100/trang) hoặc dùng 1.000 lỗi đầu trong response; nếu `errorsTruncated` → dòng "Chỉ hiển thị 1.000 lỗi đầu. Hãy sửa rồi kiểm tra lại, hoặc tải tệp lỗi để xem đủ." Lọc theo cột là lọc client trên dữ liệu đã có. Giá trị dài cắt + tooltip. Không bao giờ chèn HTML từ giá trị ô (escape).
- **[Tải tệp lỗi]** (secondary) → `GET /api/imports/:importId/error-file` (blob; lỗi 410 → "Tệp lỗi đã bị dọn (quá 24 giờ). Hãy tải tệp lên kiểm tra lại."). Giải thích: "Tệp lỗi có thêm cột 'Lỗi' ở cuối. Sửa xong, tải chính tệp đó lên lại."
- **[Xác nhận nhập N dòng]** (primary duy nhất của vùng kết quả): **khóa** (`disabled`, `aria-disabled`) khi `errorRows > 0`, dưới nút giải thích bằng văn bản "Còn N dòng lỗi. Hãy sửa tệp rồi kiểm tra lại — hệ thống nhập toàn bộ hoặc không dòng nào." N = số dòng sẽ ghi (`toCreate + toUpdate` hồ sơ; `validRows − duplicate bị bỏ qua` chức năng — lấy `toCreate`/`totalRows − duplicateRows`; coder dùng đúng trường backend trả).
- Đồng hồ hết hạn 30 phút (tính từ lúc nhận 200): hiển thị "Hết hạn sau mm:ss"; hết giờ → bước ③ chuyển trạng thái "Phiên kiểm tra đã hết hạn, hãy tải tệp lên lại." (nút [Quay lại bước ②]); nút xác nhận khóa.
- **Hộp thoại xác nhận** (modal `md`, mở khi bấm Xác nhận):
```
Xác nhận nhập dữ liệu
Sẽ thêm mới 120, cập nhật 30, bỏ qua 2 (trùng). Tệp: mau-nhap-ho-so.xlsx
ℹ Hệ thống sẽ sao lưu toàn bộ dữ liệu trước khi ghi và tạm dừng thao tác lưu của mọi người trong khoảng ≤ 20 giây.
⚠ (khi > 2.000 dòng) Tệp lớn: nên nhập ngoài giờ cao điểm.
[Hủy]                                      [Nhập dữ liệu]* (primary)
```
- **Tiến trình sau khi xác nhận** (`POST /api/imports/:id/commit`, một request đồng bộ — không có sự kiện tiến trình thật): khối cố định thay nội dung bước ③: spinner (hoặc thanh tĩnh khi `prefers-reduced-motion`) + "**Đang sao lưu và ghi dữ liệu…**" + số giây đã chờ "(12 s)" + "Vui lòng không đóng trang này." Các thao tác khác bị vô hiệu. (Giữ ý "Đang sao lưu… → Đang ghi…" của PLAN bằng cách hiển thị chữ **đổi theo thời gian chờ** — 0–5 s "Đang sao lưu dữ liệu…", sau đó "Đang ghi dữ liệu…" — đây là ước lượng, ghi rõ ở mục 14.) `beforeunload` bật cảnh báo trong lúc này.
- **Kết quả commit** (khối kết quả thay thế, `role="alert"` cho lỗi / `status` cho thành công):

| Phản hồi | Màn hình kết quả |
|----------|------------------|
| **200** `{created, updated, unchanged, skipped, backupId}` | Khối xanh "Đã nhập xong: thêm mới 120, cập nhật 30, không đổi 5, bỏ qua 2." + "Bản sao lưu trước khi nhập: `<backupId>`" (ADMIN có liên kết `/admin/system?kind=PRE_IMPORT`; USER chỉ thấy mã) + nút primary [Về danh sách nhân sự] (hoặc về hồ sơ/ chức năng) + secondary [Nhập tệp khác] + liên kết "Xem lịch sử nhập". Invalidate cache danh sách/hồ sơ/bản ghi/thống kê. |
| **409 `IMPORT_ROLLED_BACK`** / **500 `IMPORT_ROLLED_BACK`** `details {row, column, key, message, backupId, errorFile}` | Khối **đỏ nhạt/vàng** (đã an toàn): tiêu đề "Nhập thất bại tại dòng N — dữ liệu đã được khôi phục"; "Không dòng nào được ghi, dữ liệu đã trở về như trước khi nhập." ; "Dòng 500, cột <label>: <message>"; (500) thêm "Đây là lỗi hệ thống, hãy thử lại; nếu lặp lại hãy báo bộ phận IT."; nút primary [Tải tệp lỗi] (`errorFile`), secondary [Kiểm tra lại] (về bước ②, giữ chế độ đã chọn). |
| **500 `IMPORT_BACKUP_FAILED`** | Khối đỏ "Không tạo được bản sao lưu trước khi nhập; chưa ghi dữ liệu nào." + `message` lý do (vd đĩa đầy) + [Thử lại] (commit lại cùng phiên nếu còn hạn) + "Báo bộ phận IT nếu lặp lại." |
| **500 `IMPORT_RESTORE_FAILED`** | Khối đỏ nghiêm trọng "Lỗi nghiêm trọng: không khôi phục được dữ liệu sau khi nhập thất bại. Hệ thống đã chuyển sang chế độ bảo trì. **Hãy liên hệ bộ phận IT ngay.**" ADMIN thấy thêm đường dẫn bản sao lưu + `restore.cmd "<đường dẫn>"` (CopyButton). Không có nút thử lại. Banner đỏ toàn cục tự bật. |
| **409** (còn lỗi / phiên đã kết thúc / dữ liệu đổi giữa 2 bước / định nghĩa đổi) | "Dữ liệu đã thay đổi từ lúc kiểm tra" + danh sách lỗi mới (nếu response có) → quay về bước ③ với số liệu mới (phiên giữ `VALIDATED`; nút xác nhận khóa nếu có lỗi); "Phiên đã kết thúc (trạng thái X)" → [Tải tệp lên lại]. |
| **410** | "Phiên kiểm tra đã hết hạn, hãy tải tệp lên lại." → [Quay lại bước ②] |
| **503 `IMPORT_IN_PROGRESS`** | "Có người khác đang nhập dữ liệu. Phiên của bạn vẫn còn hiệu lực — thử lại sau ít phút." + [Thử lại] (phiên giữ `VALIDATED`) |
| 404 (phiên của người khác/không có) | "Không tìm thấy phiên kiểm tra." → bước ② |
| 403 | "Bạn không có quyền xác nhận phiên này." |
| mạng đứt giữa chừng | **Không** báo thất bại: "Mất kết nối trong lúc nhập. Kết quả chưa rõ — đang kiểm tra…" → tự gọi `GET /api/imports/:id` (3 lần/5 s) rồi hiện kết quả theo `status` (`COMMITTED` → thành công; `ROLLED_BACK`/`FAILED` → tương ứng; vẫn `COMMITTING` → tiếp tục chờ; lỗi mạng kéo dài → khuyên mở `/import/history`). |

**Trạng thái bắt buộc của trang `/import`:**
- *Đang tải:* tải danh sách chức năng → skeleton Combobox. *Rỗng:* chưa có chức năng nào nhập được → chỉ còn "Hồ sơ nhân sự" (các chức năng không hỗ trợ hiện mờ). *Lỗi:* tải định nghĩa thất bại → ErrorState + Thử lại (vẫn dùng được "Hồ sơ nhân sự"). *Thành công:* khối kết quả 200 ở trên. *Không có quyền:* chế độ UPDATE/UPSERT chỉ ADMIN; còn lại mọi người dùng được vào.
- **Responsive:** < 1024 stepper dọc, thẻ số liệu 2 cột; < 640 bảng lỗi cuộn ngang; vùng kéo thả đổi thành nút "Chọn tệp".
- **Truy cập từ nơi khác:** `/import?target=function&functionId=3` mở sẵn bước ① đúng đối tượng (từ trang thiết kế chức năng, nút "Nhập từ Excel" cạnh tên chức năng — ĐỀ XUẤT) ; liên kết sidebar "Nhập từ Excel"; nút trên `/employees`.

### 8.11 Lịch sử nhập — `/import/history`

```
Lịch sử nhập                                                       [+ Nhập mới]*
Lọc: Trạng thái [Tất cả ▾]  Đối tượng [Tất cả ▾]  Từ ngày [  ] Đến ngày [  ]  Người nhập [▾ (ADMIN)]
┌ Thời điểm │ Người nhập │ Đối tượng │ Tên tệp │ Dòng │ Thêm │ Cập nhật │ Bỏ qua │ Trạng thái │ Thao tác ┐
```
- `GET /api/imports?userId=&target=&status=&from=&to=&page=&pageSize=`. USER chỉ thấy phiên của mình (cột/ô lọc "Người nhập" ẩn); ADMIN thấy tất cả.
- Trạng thái → chip (chữ + icon + màu): `VALIDATED` "Chờ xác nhận" (xanh dương), `COMMITTING` "Đang nhập" (vàng), `COMMITTED` "Thành công" (xanh lá), `ROLLED_BACK` "Đã khôi phục" (cam; tooltip "Không dòng nào được ghi"), `FAILED` "Thất bại" (đỏ), `RESTORE_FAILED` "Khôi phục thất bại" (đỏ đậm), `EXPIRED` "Hết hạn" (xám). Bộ lọc trạng thái có đủ 7 mục, nhãn như trên.
- Hàng bấm mở **panel chi tiết** bên phải (hoặc modal lớn): `GET /api/imports/:id` → thông tin phiên (`status`, `failedRow`, `rollbackMethod` hiển thị "Hoàn tác giao dịch"/"Khôi phục từ bản sao lưu", `message`, `backupId` — ADMIN thấy mã, USER thấy mã nhưng không có đường dẫn) + lỗi phân trang + nút [Tải tệp lỗi] (nếu còn; 410 → thông báo "Tệp lỗi đã bị dọn").
- Đối tượng: "Hồ sơ nhân sự" hoặc tên chức năng.
- *Trạng thái:* tải skeleton; rỗng "Chưa có lần nhập nào" + nút [Nhập mới]; lỗi theo mẫu; phiên của người khác (USER mở bằng URL) → 404 "Không tìm thấy phiên nhập".
- **Responsive:** < 1280 ẩn cột "Bỏ qua", "Tên tệp" (xem trong chi tiết); < 640 bảng cuộn ngang.

### 8.12 Thống kê — `/stats`

```
Thống kê nhân sự đang làm việc                       Đơn vị: [Tất cả ▾]
┌ Tổng: 2.950 ┐
┌ Theo khoa/phòng ────────────────┐ ┌ Theo loại nhân viên ───────────┐
│ bảng: Tên | Số lượng | thanh ▇▇▇ │ │ …                              │
└─────────────────────────────────┘ └────────────────────────────────┘
┌ Theo giới tính ─────────┐ ┌ Theo nhóm tuổi (<30, 30–39, 40–49, 50–59, ≥60) ┐
┌ Thống kê theo trường của chức năng ─ Chức năng [▾] Trường [▾ (danh mục, cho phép lọc)] ┐
```
- `GET /api/stats/summary?unitId=` → `{ total, byDepartment[], byEmployeeType[], byGender, byAgeGroup }`; bộ lọc đơn vị. Mỗi nhóm = **bảng** (Tên, Số lượng, Tỉ lệ %) + thanh ngang CSS/SVG (không thư viện); biểu đồ có `role="img"` + `aria-label` mô tả tóm tắt, **số liệu luôn có trong bảng** (không chỉ đồ thị). Tổng mỗi bảng = tổng WORKING cùng bộ lọc.
- Thẻ thứ 5: chọn Chức năng → Trường (chỉ trường `catalog` + `filterable`) → `GET /api/stats/function-field/:fieldId?unitId=` → `{ totalEmployees, items[] }` ("số nhân sự có ≥ 1 bản ghi thuộc từng mục").
- *Trạng thái:* tải skeleton thẻ; **rỗng**: mọi số 0 và thông báo "Chưa có nhân sự đang làm việc" (không lỗi); lỗi theo mẫu từng thẻ (thẻ lỗi không làm hỏng thẻ khác); chưa có trường lọc kiểu danh mục: "Chưa có trường danh mục nào cho phép lọc".
- **Responsive:** ≥ 1280 lưới 2 cột; < 1024 1 cột.

### 8.13 Tài khoản — `/admin/users`

```
Tài khoản                                            [+ Thêm tài khoản]*     [🔍 Tìm…]
┌ Tên đăng nhập │ Họ tên │ Vai trò (Quản trị viên/Cán bộ) │ Trạng thái (Hoạt động/Đã khóa) │ Thao tác ┐
│ …             │ …      │ …                              │ …                              │ Sửa · Khóa/Mở · Đặt lại mật khẩu │
```
- `GET /api/users?q=&page=&pageSize=`. Thêm: modal Tên đăng nhập * (3–50 ký tự: chữ, số, `.`, `_`, `-`), Họ tên * (≤ 100), Mật khẩu * (≥ 8, có chữ và số — hiện gợi ý), Vai trò (Combobox: Cán bộ mặc định / Quản trị viên). `POST /api/users` → 201; 409 "Tên đăng nhập đã tồn tại"; 400 theo trường. Chú thích "Người dùng sẽ phải đổi mật khẩu ở lần đăng nhập đầu."
- Sửa (`PATCH`: `fullName`, `role`, `isActive`): chọn vai trò / khóa-mở bằng switch trong modal hoặc nút "Khóa"/"Mở khóa" (có hộp xác nhận 1 bước với mô tả hậu quả; **không dùng xóa 2 bước — tài khoản không bị xóa**). Chặn từ backend: tự khóa mình, tự hạ quyền mình, khóa ADMIN hoạt động cuối cùng → 400, hiện `message` ("Không thể …") trong hộp; client **vô hiệu sẵn** nút Khóa/hạ quyền trên dòng của chính mình kèm tooltip.
- Đặt lại mật khẩu: modal Mật khẩu mới * → `POST /api/users/:id/reset-password {newPassword}` → 200 toast "Đã đặt lại mật khẩu. Mọi phiên đăng nhập cũ của tài khoản này bị hủy; người dùng phải đổi mật khẩu khi đăng nhập."
- *Trạng thái:* tải skeleton; rỗng (chỉ có chính ADMIN → luôn ≥ 1) "Không tìm thấy tài khoản" khi tìm không ra; lỗi theo mẫu; thành công toast; USER → `/403`.
- **Responsive:** < 1024 ẩn cột Họ tên phụ; thao tác thu vào menu "⋯".

### 8.14 Nhật ký — `/admin/audit`

- Bộ lọc: Đối tượng (`entity`: nhân sự, bản ghi, chức năng, trường, danh mục, mục danh mục, danh mục chung, đơn vị, khoa/phòng, tài khoản…), Hành động (Tạo, Sửa, Xóa, Khôi phục, Đăng nhập thất bại, Sao lưu, **Nhập Excel `IMPORT`**, **Khôi phục khi nhập `IMPORT_ROLLBACK`**), Người thực hiện (Combobox từ `/api/users`), Nhân sự (ô nhập **Mã CBVC** → `staffCode`; hoặc `employeeId` khi đi từ hồ sơ), Từ ngày / Đến ngày (giờ VN), [Xóa bộ lọc].
- Bảng: Thời điểm (dd/MM/yyyy HH:mm:ss), Người (`username`/họ tên; `LOGIN_FAILED` ghi tên đã thử, "(không xác định)" khi `user_id` NULL — cron sao lưu hiện "Hệ thống"), Hành động (chip), Đối tượng, **Nhân sự** (`StaffLabel` Mã CBVC hiện tại — Họ tên, từ `staffCode`/`employeeName` backend), Tóm tắt, [Xem chi tiết].
- **Chi tiết** (panel phải): bảng 3 cột Trường | Trước | Sau, chỉ các trường đổi (backend lưu chỉ các trường đổi); với `IMPORT` hiện tên tệp, đối tượng, số liệu, `backupId`, liên kết tới phiên `/import/history?…`; với `IMPORT_ROLLBACK` hiện lý do; với đổi mã "CB001 → CB100". Không có nút sửa/xóa nhật ký.
- *Trạng thái:* tải skeleton; rỗng "Không có bản ghi nhật ký phù hợp" + [Xóa bộ lọc]; lỗi theo mẫu; 400 (ngày sai/`staffCode` không có) dưới ô; USER → `/403`.
- **Responsive:** panel chi tiết thành modal toàn màn hình < 1024.

### 8.15 Thùng rác — `/admin/trash`

- Lọc theo loại (`entity`): Tất cả, Hồ sơ, Bản ghi chức năng, Chức năng, Trường, Danh mục, Mục danh mục, Danh mục chung, Đơn vị, Khoa/phòng (`GET /api/trash?entity=&page=`). Bảng: Loại, Tên/nhãn (`label` từ backend; hồ sơ hiện "Mã CBVC — Họ tên"), Xóa lúc, Xóa bởi (`deletedByName`), [Khôi phục] (secondary — **không** là nút primary).
> **[Cập nhật: ADMIN có Xóa vĩnh viễn, xem 16.5]** - Khôi phục: hộp xác nhận 1 bước nhẹ "Khôi phục <tên>?" → `POST /api/trash/:entity/:id/restore` → 200 `{id, restored:true}` → toast + dòng biến mất. Lỗi 409 hiển thị trong hộp: ví dụ "Đã có trường cùng khóa đang hoạt động", hồ sơ trùng CCCD với hồ sơ đang hoạt động, khoa/phòng cần đơn vị chưa xóa, trường vượt giới hạn 40/8. Không có xóa cứng ở giai đoạn 1 (ghi chú cuối trang: "Mục trong Thùng rác được giữ lại để khôi phục.").
- *Trạng thái:* rỗng "Thùng rác trống"; lỗi/tải theo mẫu; USER → `/403`. **Responsive:** bảng cuộn ngang.

### 8.16 Hệ thống: sao lưu & cổng ghi — `/admin/system`

```
Hệ thống
┌ Trạng thái ghi ──────────────────────────────────────────────────────────────┐
│ ● Bình thường (OPEN)   [hoặc ● Đang nhập dữ liệu bởi <họ tên> từ 14:02] [hoặc ● Bảo trì: khôi phục thất bại] │
│ (nếu RESTORE_FAILED) Bản sao lưu: C:\HRManagerData\backups\pre-import\… [Sao chép]  Lệnh: restore.cmd "…" [Sao chép] │
└──────────────────────────────────────────────────────────────────────────────┘
Sao lưu                       Loại: [Tất cả ▾ | Hằng ngày | Thủ công | Trước khi nhập]   [Sao lưu ngay]*
┌ Tên tệp │ Loại │ Thời điểm │ Kích thước │ Phiên nhập (nếu có) │ Thao tác (Tải xuống) ┐
┌ Thông tin máy chủ: phiên bản (từ /api/health), giờ sao lưu tự động, số bản giữ (mô tả) ┐
```
- Trạng thái ghi: từ `GET /api/system/status` (ADMIN thấy thêm `importJobId`, `backupPath`); thăm dò 5 s trên trang này (kể cả khi OPEN, 15 s). `importJobId` → liên kết sang `/import/history` (mở chi tiết).
- Danh sách: `GET /api/system/backups?kind=DAILY|MANUAL|PRE_IMPORT` → `{data:[…]}` (tên, `kind`, kích thước, thời điểm, `importJobId` nếu PRE_IMPORT). Loại → chip: "Hằng ngày", "Thủ công", "Trước khi nhập" (kèm liên kết tới phiên nhập). Kích thước định dạng KB/MB/GB.
- **[Sao lưu ngay]** (primary duy nhất của trang) → `POST /api/system/backups` → **201** + bản mới (dòng đầu, nháy nền xanh 2 s) + toast "Đã sao lưu: <tên>". Đang chạy: "Đang sao lưu…" (có thể vài giây). 503 `IMPORT_IN_PROGRESS` → toast "Hệ thống đang nhập dữ liệu, không sao lưu được lúc này. Thử lại sau." (không dùng "đang lỗi").
- **[Tải xuống]** → `GET /api/system/backups/:name/download` (tên khớp `hr-…db`): trình duyệt tải tệp; cảnh báo nhỏ trước tải lần đầu "Tệp chứa toàn bộ dữ liệu nhân sự, hãy bảo quản an toàn." 400/404 → toast.
- Ghi chú dưới bảng: "Khôi phục bản sao lưu thực hiện trên máy chủ bằng restore.cmd (xem hướng dẫn cài đặt). Không khôi phục được từ giao diện web."
- *Trạng thái:* tải skeleton; rỗng "Chưa có bản sao lưu nào" + [Sao lưu ngay]; lỗi theo mẫu; USER → `/403`.
- **Responsive:** thẻ trạng thái luôn trên cùng; bảng cuộn ngang.

### 8.17 Trang lỗi

- `/403`: icon khóa, "Bạn không có quyền truy cập trang này", nút primary [Về danh sách nhân sự].
- `/404`: "Không tìm thấy trang" / theo ngữ cảnh (hồ sơ): "Không tìm thấy hồ sơ" — nút [Về danh sách].
- Lỗi dựng trang (ErrorBoundary): "Có lỗi xảy ra khi hiển thị trang" + nút [Tải lại trang] (`location.reload()`); ghi `console.error`.
- Đều nằm trong layout (trừ khi chưa đăng nhập). Tiêu đề trang cập nhật `document.title`.

---

## 9. Responsive

Mục tiêu thiết kế là **máy tính văn phòng (Chrome/Edge, ≥ 1280 px)**; các mức nhỏ hơn chỉ cần dùng được, không bể bố cục.

### 9.1 Điểm gãy

| Dải | Hành vi |
|-----|---------|
| **≥ 1280 px** (mục tiêu) | Sidebar 240px cố định; bảng đủ cột; form 2–3 cột; panel chi tiết cạnh bảng |
| **1024–1279** | Sidebar thu gọn còn icon 64px (mở rộng khi hover/focus hoặc nút ☰); ẩn các cột phụ nêu ở từng màn hình; form 2 cột |
| **640–1023** (tablet/cửa sổ hẹp) | Sidebar thành ngăn kéo (☰ ở thanh trên, đóng khi chọn mục/Esc); bộ lọc gập trong nút "Bộ lọc"; form 1 cột; panel chi tiết thành modal toàn màn hình |
| **< 640 px** (mobile — chỉ hỗ trợ cơ bản) | Thanh trên: ☰ + ô "Mở theo Mã CBVC" rút gọn thành nút 🔍 mở ô nhập; bảng cuộn ngang, **cột đầu (Mã CBVC) dính trái**; nút ở đầu trang xuống hàng, nút primary full-width; modal full-screen; tab cuộn ngang; khoảng cách trang 12px; vùng bấm tối thiểu 40×40px |

### 9.2 Quy tắc chung

- Chiều cao thanh nút dính đáy (form): 56px; nội dung chừa chỗ để không che trường cuối.
- Không dùng `hover` làm cách duy nhất để lộ thao tác (tooltip có thể, nút phải thấy được). Hàng bảng: nút thao tác luôn hiện.
- Bảng không bao giờ xuống dòng làm vỡ cột số/mã: `whitespace-nowrap` cho Mã CBVC, ngày, số.
- In ấn: không hỗ trợ (ngoài phạm vi).

### 9.3 Màn hình lớn

Nội dung `max-width: 1600px` căn giữa (bảng rộng hết cỡ nếu cần); tránh dòng văn bản > 100 ký tự.

### 9.4 Trình duyệt cũ / độ phân giải thấp

Khối cảnh báo vàng ở đầu trang khi `window.innerWidth < 1024` lần đầu vào: "Màn hình hẹp — giao diện tối ưu cho màn hình rộng từ 1280 px." (đóng được, lưu `sessionStorage`). Trình duyệt không hỗ trợ (không có `fetch`/`Promise` hoặc không phải Chromium mới): `index.html` có script nhỏ không phụ thuộc bundle hiện "Vui lòng dùng Chrome hoặc Edge phiên bản mới nhất." (đặt trong `<noscript>` và kiểm tra tính năng bằng JS thuần).

---

## 10. Accessibility (WCAG 2.1 AA ở mức thực dụng)

1. **Tương phản** văn bản ≥ 4.5:1, thành phần giao diện (viền input, icon, focus) ≥ 3:1 — token ở mục 3.1 đã đáp ứng; **không** truyền đạt thông tin chỉ bằng màu (trạng thái luôn có chữ/icon; dòng lỗi nhập có chữ "Lỗi" cho trình đọc và icon).
2. **Bàn phím:** mọi chức năng dùng được không cần chuột; thứ tự tab theo thứ tự thị giác; focus luôn nhìn thấy (mục 3.4); phím tắt: `/` focus ô "Mở theo Mã CBVC", `Ctrl+S` lưu form, `Esc` đóng modal/popover, ←/→ chuyển tab, ↑/↓/Enter/Esc trong Combobox, Enter/Space kích hoạt vùng kéo thả. Liên kết "Bỏ qua tới nội dung chính" (skip link) là phần tử đầu tiên của trang.
3. **Nhãn:** mọi input có `<label for>`; nhóm radio/checkbox có `<fieldset><legend>`; nút chỉ có icon có `aria-label` (vd "Sửa", "Xóa", "Chuyển lên", "Sao chép"); input có lỗi: `aria-invalid="true"` + `aria-describedby` trỏ thông báo lỗi; trường bắt buộc: `aria-required`.
4. **Thông báo động:** toast thành công `role="status"` (`aria-live="polite"`), lỗi/banner đỏ `role="alert"`; banner vàng `role="status"`; kết quả nhập Excel gán focus vào tiêu đề kết quả (`tabindex=-1`) khi xuất hiện; spinner có chữ ẩn "Đang tải…".
5. **Modal:** `role="dialog"` (hộp xóa dùng `role="alertdialog"`), `aria-labelledby`/`aria-describedby`, bẫy focus, trả focus, nền phía sau `inert`/`aria-hidden`.
6. **Bảng:** `<table>` ngữ nghĩa, `<th scope>`, `aria-sort`; bảng cuộn ngang có `tabindex=0` + `aria-label` mô tả để cuộn bằng bàn phím; phân trang là `<nav aria-label="Phân trang">` với `aria-current` ở trang hiện tại.
7. **Ảnh:** ảnh đại diện có `alt="Ảnh đại diện của <Họ tên>"` ở trang hồ sơ/form; ảnh trang trí trong bảng `alt=""`; icon trang trí `aria-hidden="true"`; biểu đồ có `role="img"` + `aria-label` + bảng số liệu tương đương.
8. **Ngôn ngữ:** `<html lang="vi">`; cập nhật `document.title` mỗi route ("Danh sách nhân sự — HR Manager"); chuyển route SPA đưa focus về `<h1>` của trang mới.
9. **Chuyển động:** tôn trọng `prefers-reduced-motion` (mục 3.4). **Phóng to** 200% không mất nội dung (layout co theo mục 9).
10. **Kiểm thử:** RTL dùng truy vấn theo `role`/label (không `getByTestId` thay thế); thêm kiểm tra `axe` (jest-axe) cho Login, danh sách, form hồ sơ, hộp xóa, trang nhập.

---

## 11. Microcopy (tiếng Việt)

### 11.1 Nút & nhãn

| Ngữ cảnh | Văn bản |
|----------|---------|
| Chung | Lưu · Hủy · Đóng · Thử lại · Xóa bộ lọc · Tải về · Tải lên · Sao chép · Quay lại · Tiếp tục |
| Đăng nhập | Đăng nhập · Đăng xuất · Đổi mật khẩu |
| Nhân sự | + Thêm nhân sự · Sửa hồ sơ · Xem hồ sơ · Đổi mã · Xóa hồ sơ · Xuất Excel · Nhập từ Excel · Mở theo Mã CBVC |
| Bản ghi | + Thêm bản ghi · Sửa · Xóa |
| Thiết kế | + Thêm chức năng · + Thêm trường · + Thêm danh mục · + Thêm mục |
| Nhập Excel | Tải biểu mẫu · Chọn tệp · Kiểm tra tệp · Tải tệp lỗi · Xác nhận nhập N dòng · Nhập dữ liệu · Kiểm tra lại · Nhập tệp khác |
| Xóa 2 bước | Tiếp tục · Xóa khỏi danh sách · Làm lại từ đầu |
| Sao lưu | Sao lưu ngay · Tải xuống |
| Thùng rác | Khôi phục |
| Tài khoản | + Thêm tài khoản · Khóa · Mở khóa · Đặt lại mật khẩu |

### 11.2 Thông điệp lỗi/thành công (nguồn: message backend khi có; các câu mới đánh dấu *)

| Tình huống | Thông điệp |
|-----------|-----------|
| 401 sai đăng nhập | Tên đăng nhập hoặc mật khẩu không đúng |
| 401 hết phiên* | Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại. |
| 403 khóa | Tài khoản đã bị khóa, vui lòng liên hệ quản trị |
| 403 quyền* | Bạn không có quyền thực hiện thao tác này. |
| 429 khóa | Đăng nhập sai quá nhiều lần, tài khoản bị khóa tạm thời 15 phút |
| Mã CBVC trống | Mã CBVC là bắt buộc |
| Mã CBVC trùng | Mã CBVC đã tồn tại (hoặc "… thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác") |
| CCCD trùng | Số CCCD đã tồn tại |
| USER đổi mã | Chỉ ADMIN được đổi Mã CBVC |
| Xung đột | Hồ sơ đã được người khác cập nhật, vui lòng tải lại |
| 503 nhập | Hệ thống đang nhập dữ liệu, vui lòng thử lại sau ít phút |
| 503 bảo trì | Hệ thống đang bảo trì do lỗi khôi phục dữ liệu, vui lòng liên hệ quản trị |
| Lỗi mạng* | Không kết nối được máy chủ. Kiểm tra mạng LAN rồi thử lại. |
| Lỗi 500* | Hệ thống gặp lỗi. Thử lại sau; nếu vẫn lỗi hãy báo bộ phận IT. |
| Lưu thành công* | Đã lưu hồ sơ CB001 — Nguyễn Thị Ánh |
| Không thay đổi* | Không có thay đổi để lưu. |
| Chức năng không nhập được | Chức năng này không hỗ trợ nhập từ Excel |
| Sai tệp nhập | Chỉ nhận tệp Excel .xlsx. Hãy mở tệp bằng Excel và chọn Lưu thành → Excel Workbook (.xlsx) |
| Tệp quá lớn | Tệp vượt quá 10 MB |
| Phiên kiểm tra hết hạn | Phiên kiểm tra đã hết hạn, hãy tải tệp lên lại |
| Phiên đã kết thúc | Phiên đã kết thúc (trạng thái X), vui lòng tải tệp lên kiểm tra lại |
| Nhập rollback | Nhập thất bại tại dòng N; dữ liệu đã được khôi phục về trước khi nhập, không dòng nào được ghi |
| Sao lưu thất bại | Không tạo được bản sao lưu trước khi nhập; chưa ghi dữ liệu nào |
| Khôi phục thất bại | Lỗi nghiêm trọng: không khôi phục được dữ liệu. Hãy liên hệ bộ phận IT ngay |
| Xóa chặn | Đang gắn với trường X / Đang được N hồ sơ sử dụng / Đơn vị còn khoa/phòng |
| Token xóa | Phiên xác nhận đã hết hạn hoặc không hợp lệ. Hãy đóng và thực hiện lại. |
| Đổi kiểu trường | Trường đã có dữ liệu — không đổi kiểu được. Hãy tạo trường mới. |
| Bắt buộc + thiếu | Đã bật Bắt buộc. N bản ghi đang thiếu giá trị — chỉ bị yêu cầu nhập khi được sửa. |
| Danh sách rỗng lọc | Không tìm thấy nhân sự phù hợp |
| Tab rỗng | Chưa có dữ liệu |
| Xuất quá lớn | Vui lòng thu hẹp bộ lọc |

**Văn phong:** ngắn, chủ động, xưng "bạn", nêu việc cần làm tiếp theo; không nêu thuật ngữ kỹ thuật (SQLite, token, JSON) cho người dùng cuối — chỉ ADMIN/IT thấy đường dẫn, mã lỗi.

---

## 12. Ánh xạ màn hình → API

Mọi request ghi gửi header `X-Requested-With: hr-manager`, cookie `hrsid` (`credentials:'same-origin'`). Lỗi dạng `{error:{code,message,details}}`. Phân trang `page`, `pageSize` → `{data,total,page,pageSize}`. "(backend)" = có trong mã đã merge.

| Màn hình | Hành động | Method + Path | Quyền | Ghi chú / mã lỗi chính |
|----------|-----------|---------------|-------|------------------------|
| Mọi | Trạng thái cổng ghi | `GET /api/system/status` | đăng nhập | `{writeGate, since?, importedBy?, retryAfterS?; ADMIN: importJobId?, backupPath?}`; `Cache-Control: no-store` |
| Login/bảo trì | Kiểm tra sức khỏe | `GET /api/health` | công khai | `{status, version, db, maintenance}` |
| 8.1 | Đăng nhập | `POST /api/auth/login` | — | 200 `{user}`; 400 (tên > 64), 401, 403 `ACCOUNT_DISABLED`, 429, 503 |
| Layout | Người dùng hiện tại | `GET /api/auth/me` | đăng nhập (kể cả `mustChangePassword`) | `{user:{id,username,fullName,role,isActive,mustChangePassword,createdAt}}` |
| Layout | Đăng xuất | `POST /api/auth/logout` | — | 204 (được phép cả khi cổng đóng) |
| 8.2 | Đổi mật khẩu | `POST /api/auth/change-password` | đăng nhập | 200 `{user}`; 400 `currentPassword`/`newPassword` |
| Combobox, form | Danh mục | `GET /api/units`, `GET /api/departments?unitId=`, `GET /api/lookups/types`, `GET /api/lookups/:type?active=true` | đăng nhập | `{data,total}` (không phân trang); `includeDeleted=true` khi cần |
| 8.8 (định nghĩa), 8.4, 8.5, 8.10 | Định nghĩa chức năng | `GET /api/functions` (ETag), ADMIN: `?includeInactive=true` | đăng nhập (`includeInactive`: ADMIN, USER 403) | `{data:[…]}` đủ trường, danh mục, mục (kèm `deleted`/`isActive`) |
| 8.3 | Danh sách | `GET /api/employees?q&inRecords&unitId&departmentId&employeeTypeId&positionId&professionalTitleId&gender&status&ageFrom&ageTo&ff.<id>[.from\|.to]&sort&page&pageSize` | đăng nhập | `pageSize` tối đa 100 |
| 8.3 | Xuất Excel | `GET /api/employees/export?…&functions=1,3` | đăng nhập | blob `.xlsx`; 400 > 5.000 |
| 8.4/8.6/8.7 | Xem hồ sơ | `GET /api/employees/:id` | đăng nhập | 404 nếu xóa; có `version`, `photoUrl`, đối tượng danh mục `{id,code,name,deleted}` |
| 8.7 | Tra theo mã | `GET /api/employees/by-code/:staffCode` | đăng nhập | 404 |
| 8.4 | Tạo | `POST /api/employees` | đăng nhập | 201; 400 theo trường; 409 `staffCode`/`idNumber` |
| 8.4 | Sửa | `PATCH /api/employees/:id` (+`version`) | đăng nhập; `staffCode` đổi: ADMIN | 200; 403 USER đổi mã; 409 `version`/`staffCode`/`idNumber`; 404 |
| 8.4 | Ảnh | `PUT /api/employees/:id/photo` (multipart `file`), ảnh qua `photoUrl` | đăng nhập | 400 loại/cỡ; không đổi `version` |
| 8.5 | Tệp đính kèm | `POST /api/files` (multipart) → `{fileId,originalName,mime,size}`; `GET /api/files/:id` | đăng nhập | 400 loại/cỡ |
| 8.5 | Bản ghi | `GET /api/employees/:id/records?functionId=`; `POST /api/employees/:id/records`; `GET/PATCH …/records/:recordId` | đăng nhập | 400 theo `key`; 404; 409 `version`/chức năng tắt |
| 8.6 | Lịch sử | `GET /api/audit?employeeId=` | ADMIN | |
| 8.8 | Chức năng | `POST /api/functions`; `PATCH /api/functions/:id` | ADMIN | 409 trùng; 400 |
| 8.8 | Trường | `POST /api/functions/:id/fields`; `PATCH /api/fields/:id`; `PUT /api/functions/:id/fields/order {fieldIds}` | ADMIN | 409 `FIELD_TYPE_LOCKED`; `warnings[]`; 400 giới hạn 40/8 |
| 8.8 | Danh mục chức năng | `POST /api/functions/:id/catalogs`; `PATCH /api/catalogs/:id`; `POST /api/catalogs/:id/items`; `PATCH /api/catalog-items/:id` | ADMIN | 409 mã/tên trùng |
| 8.9 | Danh mục chung | `POST/PATCH /api/units`, `/api/departments`, `/api/lookups/:type` (+`/:id`) | ADMIN | mã không đổi sau khi tạo; 409 trùng |
| Xóa 2 bước | Bước 1 | `POST /api/delete-requests {entity,id}` | ADMIN | `{token,confirmText,impact}`; entity ∈ `employee, record, function, field, catalog, catalogItem, lookup, unit, department` |
| Xóa 2 bước | Bước 2 | `DELETE /api/{employees\|records\|functions\|fields\|catalogs\|catalog-items\|lookups/:type\|units\|departments}/:id` body `{confirmToken,confirmText}` | ADMIN | 400 token/confirmText; 409 chặn xóa; 403 USER |
| 8.15 | Thùng rác | `GET /api/trash?entity=&page=`; `POST /api/trash/:entity/:id/restore` | ADMIN | item `{entity,id,label,deletedAt,deletedBy,deletedByName}`; 200 `{id,restored:true}`; 409 |
| 8.10 | Biểu mẫu | `GET /api/imports/templates/employees`; `GET /api/imports/templates/functions/:functionId` | đăng nhập | blob `.xlsx`; 404; 409 (`IMPORT_NOT_SUPPORTED` hoặc thông điệp "không hỗ trợ") |
| 8.10 | Kiểm tra | `POST /api/imports/validate` (multipart `file`, `target`, `functionId?`, `mode?`, `duplicatePolicy?`) | đăng nhập; `UPDATE\|UPSERT`: ADMIN | 200 kết quả; 400/415/403/404/409/429/503 |
| 8.10 | Chi tiết/lỗi | `GET /api/imports/:id?page&pageSize` | chủ phiên/ADMIN | phiên của người khác 404 |
| 8.10 | Tệp lỗi | `GET /api/imports/:id/error-file` | chủ phiên/ADMIN | blob `loi-nhap-<8 ký tự>.xlsx`; 410 |
| 8.10 | Xác nhận | `POST /api/imports/:id/commit` | chỉ chủ phiên | 200 `{created,updated,unchanged,skipped,backupId}`; 404/409/410/500/503 (mục 8.10) |
| 8.11 | Lịch sử | `GET /api/imports?userId&target&status&from&to&page&pageSize` | đăng nhập (USER: của mình) | |
| 8.12 | Thống kê | `GET /api/stats/summary?unitId=`; `GET /api/stats/function-field/:fieldId?unitId=` | đăng nhập | `{total,byDepartment,byEmployeeType,byGender,byAgeGroup}`; `{totalEmployees,items}` |
| 8.13 | Tài khoản | `GET/POST /api/users`; `PATCH /api/users/:id`; `POST /api/users/:id/reset-password` | ADMIN | 400/409 |
| 8.14 | Nhật ký | `GET /api/audit?entity&userId&employeeId&staffCode&action&from&to&page` | ADMIN | `action` lọc có trong backend (ghi chú B04) |
| 8.16 | Sao lưu | `GET /api/system/backups?kind=`; `POST /api/system/backups` (201); `GET /api/system/backups/:name/download` | ADMIN | tên `^hr-[A-Za-z0-9-]+\.db$` (400); 404; 503 khi đang nhập |

---

## 13. Ghi chú cho B20 (đóng gói) và B21 (hướng dẫn cài đặt) liên quan giao diện

### 13.1 Với B20 (script Windows)

1. `install.cmd` kết thúc bằng in `http://<IP-LAN>:<PORT>` và **nhắc mật khẩu admin ngẫu nhiên** (in một lần từ lệnh seed) — giao diện: lần đăng nhập đầu của `admin` sẽ bị ép sang `/change-password` (mục 8.2), nên không cần màn hình cài đặt riêng trong ứng dụng.
2. Không có "trình hướng dẫn cài đặt" trong frontend: mọi cấu hình (PORT/HOST/DATA_DIR/BACKUP_*) nằm ở `.env` do IT sửa; giao diện chỉ **hiển thị** (mục 8.16: giờ sao lưu, số bản giữ — nếu muốn hiển thị cần backend trả thêm, hiện **chưa** có endpoint → chỉ hiển thị phiên bản từ `/api/health`; xem mục 14).
3. Kiểm tra sau cài (script hoặc hướng dẫn): `GET /api/health` → `status:"ok"`, `db:"ok"`, `maintenance:"OPEN"`; mở trang gốc thấy form đăng nhập.
4. `restore.cmd` phải xóa `RESTORE_REQUIRED.json`; sau đó banner đỏ tự biến mất khi service chạy lại (trang `/login` dùng `GET /api/health` → `maintenance` để nhận biết bảo trì khi chưa đăng nhập).
5. Giao diện phụ thuộc đúng cấu trúc `backend/dist` + `frontend/dist` (mục 2.5). Không có biến môi trường phía frontend lúc chạy (không `import.meta.env` cần thiết lúc runtime); đường dẫn API tương đối `/api` nên đổi PORT/IP chỉ cần khởi động lại service.
6. Cổng/IP khác: người dùng truy cập `http://<IP>:<PORT>`; cookie không gắn domain nên hoạt động với mọi IP/hostname.

### 13.2 Với B21 (INSTALL-WINDOWS.md) — thông điệp/hình ảnh người dùng sẽ gặp, để tài liệu khớp

| Mục tài liệu | Nội dung giao diện cần khớp |
|--------------|-----------------------------|
| Đăng nhập lần đầu | Tài khoản `admin` + mật khẩu in ở console; bị ép đổi mật khẩu (≥ 8 ký tự, có chữ và số); lỗi "Tên đăng nhập hoặc mật khẩu không đúng" nếu gõ sai |
| Kiểm tra từ máy khác | Trang đăng nhập "HR Manager"; nếu không vào được: kiểm tra tường lửa/IP; cửa sổ trình duyệt ≥ 1280 px, Chrome/Edge |
| Khóa đăng nhập | Sai 5 lần/15 phút cùng tên → 429 "tài khoản bị khóa tạm thời 15 phút"; bộ đếm nằm trong bộ nhớ nên **khởi động lại service sẽ mở khóa ngay** (REVIEW L-06) — nên ghi vào mục xử lý sự cố; giới hạn theo IP 20 lần sai/phút |
| Sao lưu | Màn hình `/admin/system`: "Sao lưu ngay", loại Hằng ngày/Thủ công/Trước khi nhập, tải xuống; mặc định giữ 30 bản, giờ 23:00 (`BACKUP_KEEP`, `BACKUP_TIME`); bản trước nhập giữ 10 (`IMPORT_BACKUP_KEEP`) |
| Bản sao lưu trước nhập Excel | Mỗi lần "Xác nhận nhập" hệ thống tạo bản trong `backups\pre-import\` (tên dạng `hr-YYYYMMDD-HHmmss-preimport-job<id>.db`, **không** như PLAN `hr-preimport-…-<uuid>.db` — REVIEW L-05); trong lúc nhập (≤ ~20 s/10.000 dòng) mọi người nhận banner vàng và thao tác lưu bị tạm dừng |
| Sự cố "khôi phục thất bại" | Nhận biết: **banner đỏ** "Hệ thống đang bảo trì do lỗi khôi phục dữ liệu, vui lòng liên hệ quản trị" trên mọi trang; trang đăng nhập hiện khối đỏ; `/api/health` có `"maintenance":"RESTORE_FAILED"`; log mức `fatal`; tệp `DATA_DIR\RESTORE_REQUIRED.json` (có `jobId`, `backupPath`, `failedDbPath`). ADMIN (nếu đăng nhập được trước đó) thấy đường dẫn + lệnh `restore.cmd "<backupPath>"` ở banner và ở `/admin/system`. Xử lý: chạy `restore.cmd "<đường dẫn>"` → kiểm tra → banner biến mất. Dung lượng ổ cần ≥ 2 × kích thước DB |
| Cổng bận / service không chạy | Triệu chứng giao diện: "Không kết nối được máy chủ. Kiểm tra mạng LAN rồi thử lại." |
| Nâng cấp | Sau khi thay thư mục: F5 trình duyệt (index.html `max-age=0`, asset có hash) — không cần xóa cache |
| HTTPS tự ký | Frontend dùng đường dẫn tương đối nên không cần đổi; lưu ý cookie `secure` hiện `false` |
| Trình duyệt hỗ trợ | Chrome/Edge mới nhất, ≥ 1280 px; không dùng Internet Explorer |

### 13.3 Phiên bản hiển thị

Chân sidebar hiện "Phiên bản <version>" lấy từ `GET /api/health` (đọc 1 lần khi tải); giúp IT biết đã nâng cấp thành công.

---

## 14. Điểm còn mơ hồ / cần planner hoặc coder xác nhận

1. **Hình dạng JSON chi tiết chưa được tôi đối chiếu 100%**: phần tử `data[]` của `GET /api/employees` (tên cột), `GET /api/audit`, `GET /api/imports`, `GET /api/imports/:id` (phân trang lỗi), `GET /api/system/backups` (tên trường), `GET /api/stats/*` (`CountItem`). Spec dùng tên theo PLAN/ghi chú task; coder F04/F08/F12/F13 cần đọc `backend/src/modules/*/service.ts` + test và chỉnh tên trường, không đổi hành vi giao diện.
2. **Nhãn nút xóa bước 2:** PLAN ghi "Xóa vĩnh viễn khỏi danh sách" nhưng thực chất là xóa mềm có Thùng rác → spec dùng "**Xóa khỏi danh sách**" (trung thực). Cần planner chốt.
3. **Tiến trình commit nhập Excel:** backend chỉ có 1 request đồng bộ, không phát sự kiện "đang sao lưu"/"đang ghi". Spec hiển thị chữ đổi theo thời gian chờ (ước lượng) hoặc 1 câu "Đang sao lưu và ghi dữ liệu…". Nếu cần thật, backend phải cung cấp trạng thái pha (vd `GET /api/imports/:id` trả `phase`) — chưa có.
4. **Mạng đứt giữa lúc commit:** spec đề xuất tự kiểm tra `GET /api/imports/:id` để biết kết quả; cần xác nhận `status` `COMMITTING` trả đúng và `GET` vẫn phục vụ được lúc cổng đóng (REVIEW: GET vẫn 200, có thể chờ ≤ 10 s).
5. **Số "N dòng sẽ nhập" trên nút xác nhận:** cần trường backend rõ ràng. Với hồ sơ: `toCreate + toUpdate`; với chức năng: `validRows` trừ dòng trùng bị bỏ qua — chưa chắc `toCreate` có được điền cho chức năng. Coder đối chiếu response thật.
6. **Đường dẫn DELETE của một số entity** (`lookups/:type/:id`, `units`, `departments`) và tên `entity` trong `POST /api/delete-requests` cần khớp bảng PLAN 5.6; spec dùng nguyên văn PLAN. Khi chức năng bị tắt (`is_active=false`) template trả 409 `IMPORT_NOT_SUPPORTED` (backend) — PLAN US-17 chỉ nêu 409 cho trường file bắt buộc; spec xử lý chung 409.
7. **Phân bổ trường vào tab "Thông tin 1/2"** là ĐỀ XUẤT (PLAN chỉ nêu tên tab). Planner/ADMIN có thể điều chỉnh nhóm.
8. **Hiển thị cấu hình sao lưu ở `/admin/system`** (giờ, số bản giữ): backend chưa có endpoint; hiện chỉ hiển thị phiên bản (từ `/api/health`). Nếu muốn, thêm endpoint thông tin hệ thống (PLAN 5.7 có nhắc "thông tin máy chủ").
9. **`/api/health` công khai dùng để phát hiện bảo trì ở trang đăng nhập:** `maintenance` trả `getGate().state`; cần xác nhận các giá trị khớp `OPEN|IMPORTING|RESTORING|RESTORE_FAILED` (REVIEW chỉ nêu "trạng thái cổng ghi").
10. **Khóa đăng nhập theo tên** (REVIEW L-06): ai cũng khóa được `admin` 15 phút; giao diện không có "mở khóa" — chỉ khởi động lại service. Chấp nhận như PLAN; ghi vào B21.
11. **Tìm trong nội dung bản ghi (`inRecords=1`) chậm** (REVIEW L-01, p97,5 ≈ 2,5 s): spec thêm chú thích "Có thể chậm hơn" và không chặn nhập; nếu FTS5 được làm sau, bỏ chú thích.
12. **Ngôn ngữ nhãn giới tính:** API `MALE|FEMALE`, Excel `NAM|NU`, giao diện "Nam/Nữ" — coder chú ý ánh xạ, không lộ `MALE/FEMALE` ra người dùng.
13. **Đổi `staffCode` khi PATCH:** form USER không được gửi `staffCode` nếu không đổi (backend vẫn bỏ qua nếu bằng giá trị cũ); ADMIN đổi qua hộp riêng (`PATCH` chỉ `staffCode` + `version`) để lỗi 409 rõ ràng, không lẫn với lưu các trường khác — cần xác nhận không có yêu cầu gộp chung.
14. **Không có thiết kế cho** in/ xuất PDF, thông báo realtime (SSE/WebSocket) — ngoài phạm vi; banner dùng thăm dò 5 s như PLAN.
15. **Mobile (< 640 px) chỉ hỗ trợ cơ bản** vì người dùng là máy tính văn phòng; nếu cần dùng điện thoại thật sự phải có vòng thiết kế riêng.

---

<!-- PHẦN BỔ SUNG v1.1: nối vào CUỐI docs/UI-SPEC.md (sau mục 14). Mục 1–14 giữ nguyên, trừ các chỗ chỉnh nêu ở 15.2. -->

> **Lưu ý:** mục 16 (Chỉnh sửa đợt 2) thay thế các chỗ mâu thuẫn trong mục 15 và mục 8.15.

## 15. Bổ sung v1.1 — Cấp bậc, Quy hoạch, Rà soát tiêu chuẩn quy hoạch

> Phiên bản UI-SPEC: **1.1** — Ngày: 2026-12-04 — Người lập: ui-ux-designer
> Phạm vi: task QH-U01, QH-U02, QH-U03, QH-U04 của `docs/PLAN-QUY-HOACH.md` v1.2 (QH-US1…QH-US7, mục 4.2, 4.3, 8.5).
> Đầu vào đã đối chiếu: `backend/src/modules/{library,planning,appointment,position-standards,lookups}/*` (routes, schema Zod, thông điệp lỗi, DTO). Tên trường/mã lỗi dưới đây lấy từ mã đã merge.
> Đầu ra phục vụ: QH-F01…QH-F10.
> Quy ước giữ nguyên mục 1–6 (token, component, 5 trạng thái, xóa 2 bước, cổng ghi 503, xung đột `version`). Mục này chỉ nêu phần **mới hoặc khác**. Mỗi màn hình có: bố cục, thành phần, trạng thái (tải/rỗng/lỗi/thành công/không quyền), microcopy, bàn phím/không chỉ dựa vào màu, responsive.
> **Ghi chú tooling:** phần này viết ở file riêng để nối vào UI-SPEC.md bằng `cat docs/UI-SPEC-v1.1-QUY-HOACH.md >> docs/UI-SPEC.md`; các chỉnh sửa vào mục cũ nằm ở 15.2 (coder/điều phối áp dụng và đổi dòng đầu UI-SPEC thành "Phiên bản: 1.1").

### 15.1 Quyết định đã chốt & thuật ngữ

| Chủ đề | Chốt (nguồn) | Hệ quả giao diện |
|--------|-------------|------------------|
| Cấp bậc | **Cấp 1 thấp nhất** (ĐDT/KTV trưởng = 1, Phó trưởng khoa/phòng = 2, Trưởng khoa/phòng = 3, Phó giám đốc = 4, Giám đốc = 5); số nguyên 1–20; chức vụ không cấp ("Không", "Nhân viên") không dùng để quy hoạch | Luôn ghi "Cấp N" kèm chú thích "cấp 1 thấp nhất" ở nơi ADMIN nhập; combobox chức vụ quy hoạch/rà soát chỉ liệt kê chức vụ **có cấp** |
| Chức vụ trong Quá trình công tác | Bắt buộc chọn từ danh mục Chức vụ, có mục **"Không"** (mã `KHONG`, mục hệ thống) | Trường kiểu `lookup`; "Không" ghim đầu danh sách |
| Chức danh | Trường mới `chuc_danh` từ danh mục Chức danh nghề nghiệp (CDNN) | Combobox, không bắt buộc |
| Cấp liền kề | r' = cấp lớn nhất nhỏ hơn cấp của chức vụ được rà soát | Hiển thị gợi ý ở form tiêu chuẩn |
| Thư viện tệp | Tệp tên UUID, client chỉ dùng `id`; trùng SHA-256 → dùng lại tệp cũ | Hộp chọn ưu tiên "Chọn từ thư viện" |
| Quyền | Quy hoạch: USER+ADMIN thêm/sửa, **ADMIN xóa**; Rà soát/xuất Excel/xem dòng chờ: mọi vai trò; cấp bậc, tiêu chuẩn, nguồn tiêu chí, gán hàng loạt, xóa/đổi tên tệp thư viện: **ADMIN** | Ẩn nút theo vai trò; route ADMIN → `/403` cho USER |

Trạng thái tiêu chí dùng chung (nguồn `appointment/review.ts`): `PASS` "Đạt" · `FAIL` "Không đạt" · `NO_DATA` "Thiếu dữ liệu" · `NOT_REQUIRED` "Không yêu cầu". Kết luận từng người: `QUALIFIED` "Đủ tiêu chuẩn" · `NOT_QUALIFIED` "Chưa đạt" · `INSUFFICIENT_DATA` "Chưa đủ dữ liệu".

### 15.2 Chỉnh sửa vào mục cũ (chỉ những chỗ cần thiết)

| Mục cũ | Chỉnh | Nội dung mới |
|--------|-------|--------------|
| Đầu tài liệu | Phiên bản | "Phiên bản: 1.1 — thêm mục 15 (Quy hoạch & Bổ nhiệm)" |
| 4.1 Cây route | Thêm | Route mới ở 15.3 |
| 4.2 Sidebar | Thay đoạn "Sidebar: nhóm…" | Sidebar gồm: nhóm 1 "Nhân sự, Nhập từ Excel, Thống kê" (mọi vai trò); **nhóm 2 "QUY HOẠCH – BỔ NHIỆM" (mọi vai trò, 4 mục — 15.3)**; nhóm "QUẢN TRỊ" (ADMIN) nay **7 mục**, thêm "Tiêu chuẩn chức vụ" sau "Danh mục". Hình ASCII 4.2 chèn thêm 4 dòng nhóm 2 giữa "Thống kê" và "QUẢN TRỊ" |
| 5.6 `confirmText` | Thêm | Tệp thư viện (`libraryFile`) và mục quy hoạch (`planningEntry`): `confirmText` = **số id** do backend trả (người dùng gõ lại số hiển thị trong hộp) |
| 6 Thành phần | Thêm | Các component ở 15.4 |
| 7 Danh sách màn hình | Thêm | Bảng ở 15.3 |
| 8.4/8.6 Tab hồ sơ | Thêm | Tab cố định "Quy hoạch" (15.9), đặt **sau các tab chức năng, trước "Lịch sử thay đổi"**. Hỗ trợ `?tab=planning` / `?tab=<mã chức năng>` / `&recordId=` (15.12) |
| 8.5 Bảng kiểu trường | Thêm dòng | Kiểu `lookup` (15.5) |
| 8.8 Modal trường | Sửa | Kiểu có thêm "Danh mục hệ thống" + ô "Loại danh mục hệ thống *" (15.5). Cột "Kiểu" ở bảng trường hiện "Danh mục hệ thống · Chức vụ". Xóa trường/chức năng đang là nguồn tiêu chí → 409 hiện ở hộp 1 (15.8) |
| 8.9 Danh mục chung | Sửa | Nhóm "Chức vụ": thêm cột/ô Cấp bậc, chip "Mục hệ thống" (15.6) |
| 8.10 Nhập Excel | Thêm chú thích | "Cột kiểu Danh mục hệ thống (vd Chức vụ, Chức danh) nhập **MÃ**, xem sheet 'Danh mục'" |
| 8.15 Thùng rác | Thêm | Hai loại mục: "Tệp thư viện", "Mục quy hoạch" trong bộ lọc loại; khôi phục lỗi 409 hiện nguyên văn `message` (xem 15.10, 15.9) |
| 8.16 `/admin/system` | Thêm thẻ | "Chuyển đổi dữ liệu" (15.7) |
| 11 Microcopy / 12 Ánh xạ | Thêm | 15.16, 15.17 |

### 15.3 Điều hướng, route, sidebar

**Route mới**

| Route | Màn hình | Vai trò | Mục |
|-------|----------|---------|-----|
| `/planning` | Danh sách quy hoạch | mọi | 15.11 |
| `/planning/pending` | Chuẩn hóa chức vụ cũ | mọi xem; ADMIN gán | 15.14 |
| `/appointment/review` | Rà soát tiêu chuẩn quy hoạch | mọi | 15.13 |
| `/library` | Thư viện tệp | mọi xem/tải lên; ADMIN đổi tên/xóa | 15.10 |
| `/admin/position-standards` | Tiêu chuẩn chức vụ & Nguồn tiêu chí | ADMIN | 15.8 |
| `/employees/:id?tab=planning` | Tab Quy hoạch trên hồ sơ | mọi | 15.9 |
| `/appointment/*` (khác) | **Chừa cho nhánh 2 của Bổ nhiệm**, chưa có trang, chưa có menu | | |

Guard: USER vào `/admin/position-standards` → `/403` (dù API đọc cho phép). Các route còn lại mở cho mọi vai trò đã đăng nhập. `document.title`: "Quy hoạch — HR Manager", "Chuẩn hóa chức vụ cũ — HR Manager", "Rà soát tiêu chuẩn quy hoạch — HR Manager", "Thư viện tệp — HR Manager", "Tiêu chuẩn chức vụ — HR Manager".

**Sidebar (thay thế phần liệt kê ở 4.2)**

```
 Nhân sự
 Nhập Excel
 Thống kê
 ───────────────
 QUY HOẠCH – BỔ NHIỆM          ← tiêu đề nhóm (không phải liên kết)
   Quy hoạch                       /planning
   Rà soát tiêu chuẩn              /appointment/review
   Thư viện tệp                    /library
   Chuẩn hóa chức vụ cũ  [12]      /planning/pending   ← ẩn khi 0 hoặc chưa chuyển đổi
 ───────────────
 QUẢN TRỊ (ADMIN)
   Chức năng · Danh mục · Tiêu chuẩn chức vụ · Tài khoản · Nhật ký · Thùng rác · Hệ thống
```

- Nhóm 2 hiện cho mọi vai trò. Mục đang chọn có `aria-current="page"` (khớp theo tiền tố đường dẫn, riêng `/planning/pending` không làm sáng mục "Quy hoạch").
- **Huy hiệu số** ở "Chuẩn hóa chức vụ cũ": số = `total` của `GET /api/planning/work-history/pending?view=text&pageSize=1` (**số chuỗi ghi cũ khác nhau**, không phải số dòng; tooltip/`aria-label`: "12 chuỗi ghi cũ còn chờ chuẩn hóa"). Thăm dò khi tải layout, `staleTime` 60 s, làm mới khi gán hàng loạt thành công. Nhận 409 (chưa chuyển đổi/không có trường ghi cũ) hoặc `total = 0` → **không render mục này**. Huy hiệu là chip chữ (không chỉ màu): nền `warn-50`, chữ `warn-800`, viền `#F59E0B`.
- Sidebar thu gọn (64px): icon + chấm có số; `aria-label` đầy đủ; mở khi hover/focus.
- **Chỗ chừa nhánh 2:** khi làm, thêm nhóm con "Bổ nhiệm" bao "Rà soát tiêu chuẩn" cùng mục mới. Hiện **không** hiển thị mục rỗng/mờ.
- Icon gợi ý (lucide-react, `aria-hidden`): Quy hoạch `ListChecks`, Rà soát `ClipboardCheck`, Thư viện `FolderOpen`, Chuẩn hóa `Wrench`, Tiêu chuẩn `Scale`.
- Responsive: như 9.1 (ngăn kéo < 1024). Khi ngăn kéo mở, nhóm 2 nằm giữa nhóm 1 và QUẢN TRỊ.

### 15.4 Thành phần mới / mở rộng

| Component | Props chính | Hành vi / biến thể |
|-----------|-------------|--------------------|
| `RankBadge` | `rankLevel: number\|null`, `system?` | "Cấp 3" (chip xám viền); `null` → "Chưa có cấp" (chip `warn-50`, icon cảnh báo); mục hệ thống không cấp → "Không áp dụng" |
| `PositionCombobox` | `value`, `onChange`, `mode: 'ranked'\|'all'`, `includeHidden?` | Nguồn `GET /api/lookups/POSITION?active=true`. `ranked` (quy hoạch, rà soát): chỉ chức vụ có `rankLevel`; sắp theo cấp tăng dần rồi tên; mỗi dòng "Trưởng khoa" + phụ đề "Cấp 3". `all` (gán hàng loạt, lookup trong form): mọi chức vụ, "Không" ghim đầu + đường kẻ. Gõ lọc không dấu (mã, tên). Chân danh sách khi `ranked`: "Chỉ hiện chức vụ đã có cấp bậc." |
| `DepartmentCombobox` | `value`, `onChange`, `unitId?` | `GET /api/departments?active=true[&unitId=]`; dòng "Khoa Nội" + phụ đề tên đơn vị (tra từ `GET /api/units`). Mục đã ẩn/xóa giữ nguyên giá trị cũ "(đã ẩn)"/"(đã xóa)" |
| `YearRangeInput` | `start`, `end`, `onChange`, `errors` | 2 `NumberInput` nguyên, nhãn "Từ năm *" và "Đến năm *", nối bằng "–"; min 2000, max 2100; kiểm tra client: đến ≥ từ; đến − từ ≤ 10. `inputMode="numeric"`, không spinner |
| `LibraryPicker` | `value: {id,name}\|null`, `onChange`, `disabled` | Ô hiển thị tệp đã chọn + nút mở hộp chọn (15.10) |
| `FileStatusLink` | `file: {id,name}` | Liên kết tên tệp có icon theo đuôi → tải `GET /api/library/:id/download` (fetch → blob để bắt 404) |
| `CriterionCell` | `result: {key,label,status,reason,warnings}` | Icon + chữ + lý do (15.13) |
| `OverallChip` | `overall` | `QUALIFIED` icon ✓ "Đủ tiêu chuẩn" (xanh); `NOT_QUALIFIED` icon ✗ "Chưa đạt" (đỏ); `INSUFFICIENT_DATA` icon ? "Chưa đủ dữ liệu" (vàng) |
| `TermChip` | `termEndYear` | `>= năm hiện tại` → "Còn hiệu lực" (xanh, ✓); ngược lại "Hết nhiệm kỳ" (xám, ⏱). Luôn kèm chữ |
| `StaffPicker` | `onPick(employee)` | Ô nhập Mã CBVC (IN HOA), Enter → `GET /api/employees/by-code/:staffCode`; hiện `StaffLabel` + ghi chú (15.11) |
| `CountTabs` | `items[{label,count}]` | `Tabs` có số đếm trong nhãn: "Đạt tiêu chuẩn (5)" |
| `Disclosure` | `title`, `count`, `defaultOpen` | Nhóm gập (`<button aria-expanded>` + vùng nội dung) cho 2 nhóm ở tab "Đạt tiêu chuẩn" |

### 15.5 QH-U01 — Kiểu trường "Danh mục hệ thống" (`lookup`)

**a) Modal trường (sửa 8.8)**
- Ô "Kiểu *" thêm giá trị **"Danh mục hệ thống"** (sau "Danh mục"). Chọn kiểu này hiện:
  - Combobox **"Loại danh mục hệ thống *"** (bắt buộc), nguồn `GET /api/lookups/types` (nhãn tiếng Việt: Chức vụ, Chức danh nghề nghiệp, Loại nhân viên, …). Hint: "Dùng chung danh mục của hệ thống, không phải danh mục riêng của chức năng."
  - **Ẩn** ô "Danh mục" (của kiểu catalog). Không có tùy chọn khác. Vẫn có "Bắt buộc", "Cho phép lọc", "Hiện ở bảng".
- Sửa trường đã có dữ liệu: "Kiểu" và "Loại danh mục hệ thống" bị vô hiệu + chú thích cũ "Trường đã có dữ liệu — không đổi kiểu được. Hãy tạo trường mới."
- Lỗi 400 theo trường: `options.lookupType`/`lookupType` thiếu hoặc sai → dưới ô: "Chọn loại danh mục hệ thống"; gửi kèm `catalogId` → không xảy ra do ô bị ẩn. 409 `FIELD_TYPE_LOCKED` → khối lỗi trong modal (như cũ).
- Bảng ở tab Trường, cột Kiểu: "Danh mục hệ thống · Chức vụ" (tên loại từ `lookupType`).

**b) Quy tắc nhập/hiển thị/lọc (thêm dòng vào bảng 8.5)**

| Kiểu | Input (`FieldInput`) | Hiển thị (`FieldDisplay`) | Kiểm tra client (khớp backend) |
|------|----------------------|---------------------------|-------------------------------|
| `lookup` | `Combobox` mục **đang hoạt động** của `GET /api/lookups/<lookupType>?active=true` (cache `staleTime` 5 phút). POSITION dùng `PositionCombobox mode="all"` ("Không" ghim đầu; phụ đề "Cấp N" nếu có). Giá trị hiện tại đã ẩn/xóa vẫn hiện "Tên (đã ẩn)" / "Tên (đã xóa)" (xám nghiêng) và **giữ nguyên được** khi không đổi | Tên mục (+ "(đã ẩn)"/"(đã xóa)"). Tên tra từ `GET /api/lookups/<type>?includeDeleted=true` (cache) để mục đã xóa vẫn có tên | Số nguyên là id tồn tại, đúng loại; chỉ chặn mục đã ẩn/xóa **khi người dùng đổi** giá trị; bắt buộc → "Trường này là bắt buộc" |

- Lỗi 400 map theo `key` (như catalog): "Mục danh mục không hợp lệ hoặc đã bị ẩn".
- **Lọc** (`FunctionFilter` bước 3): `lookup` → Combobox mục (`ff.<fieldId>=<id>`), chip "Quá trình công tác › Chức vụ: Trưởng khoa ✕". **Thống kê** (`/stats`): hiện như `catalog` (cột theo mục). **Xuất Excel**: cột hiện tên mục.
- **Tìm trong dữ liệu chức năng** (`inRecords=1`): khớp tên mục — không cần thao tác thêm.
- **Nhập Excel (8.10 bước ①)**: chú thích dưới nút Tải biểu mẫu: "Cột kiểu Danh mục hệ thống (vd Chức vụ, Chức danh): nhập **MÃ** (không phân biệt hoa/thường), xem sheet "Danh mục"." Lỗi dòng hiển thị nguyên văn backend ("Mã 'Trưởng khoa' không có trong danh mục…" — tên chứ không phải mã → lỗi).
- **Trạng thái:** tải danh mục lookup lỗi → ô hiện "Không tải được danh sách" + nút "Thử lại" nhỏ, nút Lưu của modal bản ghi vẫn bấm được nhưng backend sẽ trả lỗi; danh mục rỗng → "Danh mục này chưa có mục nào" (ADMIN có liên kết tới `/admin/lookups`); không quyền: không áp dụng (đọc mở cho mọi vai trò).

### 15.6 QH-U01 — Danh mục Chức vụ: cấp bậc & mục hệ thống "Không" (sửa 8.9)

```
Danh mục chung › Chức vụ                         [+ Thêm]*   [Hiện mục đã ẩn ☐]
Cấp 1 là thấp nhất. 3 chức vụ chưa có cấp bậc.   (dòng chú thích, ink-600)
┌ Mã               │ Tên                  │ Cấp bậc      │ Thứ tự │ Hiển thị │ Thao tác ┐
│ KHONG 🔒         │ Không [Mục hệ thống] │ Không áp dụng│ 0      │ ▣ (khóa) │ Sửa  ⛔   │
│ DIEUDUONGTRUONG  │ Điều dưỡng trưởng    │ Cấp 1        │ 10     │ ▣        │ Sửa  Xóa │
│ TRUONGKHOA       │ Trưởng khoa          │ Cấp 3        │ 30     │ ▣        │ Sửa  Xóa │
│ NHANVIEN         │ Nhân viên            │ ⚠ Chưa có cấp│ 90     │ ▣        │ Sửa  Xóa │
```

- Cột **"Cấp bậc"** chỉ có ở nhóm Chức vụ (các nhóm khác không đổi). Dùng `RankBadge`. Cột sắp xếp được (`aria-sort`); mặc định theo "Thứ tự". Dòng chú thích đầu bảng đếm chức vụ chưa có cấp (số từ danh sách đã tải).
- **Mục `KHONG` (`isSystem = true`)**: chip "Mục hệ thống" (icon khóa + chữ). Switch "Hiển thị" bị `disabled` (tooltip + `aria-describedby`: "Mục hệ thống, không ẩn được"). Nút "Xóa" thay bằng nút `disabled` có `aria-label="Xóa — mục hệ thống không xóa được"` và chú thích khi focus/hover "Mục hệ thống, không xóa được". "Sửa" vẫn bấm được nhưng modal chỉ cho đổi **Tên** (và Thứ tự); ô Cấp bậc `disabled` + hint "Mục "Không" không có cấp bậc."
- **ItemModal nhóm Chức vụ:** thêm ô "Cấp bậc" (`NumberInput` nguyên, 1–20, để trống được). Hint: "Cấp 1 thấp nhất. Ví dụ: Điều dưỡng trưởng = 1, Phó trưởng khoa = 2, Trưởng khoa = 3, Phó giám đốc = 4, Giám đốc = 5. Để trống nếu chức vụ này không dùng để quy hoạch (vd Nhân viên)." Gửi `PATCH /api/lookups/POSITION/:id {rankLevel: n|null, …}`; xóa nội dung ô = bỏ cấp (`null`), hộp xác nhận nhỏ khi mục đã có cấp và đang được quy hoạch dùng không cần — backend tự xử lý, nhưng hiển thị cảnh báo vàng trong modal khi xóa cấp: "Chức vụ không còn cấp bậc sẽ không chọn được khi quy hoạch/rà soát; các mục quy hoạch cũ vẫn giữ."
- **Lỗi:** 400 `rankLevel` "Cấp bậc từ 1 đến 20" (client chặn trước); 400 'Chỉ chức vụ mới có cấp bậc' (không xảy ra trên giao diện); 400 'Mục "Không" không có cấp bậc'; 409 "Mục hệ thống, không ẩn được" / "Mục hệ thống, không xóa được" → toast/hộp 1 `message`.
- **Hộp xóa (hộp 1)** của chức vụ/khoa-phòng: `impact` backend nay có thêm "N bản ghi chức năng" và "N mục quy hoạch" → hiển thị nguyên văn, mỗi ý một dòng.
- **Trạng thái:** như 8.9; thêm *không có quyền*: USER không có route này (`/403`); USER vẫn thấy cấp bậc trong combobox chức vụ.
- **Responsive:** < 1024 bảng cuộn ngang; cột Cấp bậc đặt ngay sau Tên (không ẩn).

### 15.7 QH-U01 — Trạng thái chuyển đổi dữ liệu ở `/admin/system` (thêm vào 8.16)

Thẻ mới **"Chuyển đổi dữ liệu"** đặt dưới thẻ "Trạng thái ghi", trên "Sao lưu". Nguồn: `GET /api/planning/conversions` → `{data:[{name,status,details,createdAt,updatedAt}]}` (ADMIN).

```
Chuyển đổi dữ liệu
┌ Chuyển đổi                                         │ Trạng thái          │ Thời điểm        │ Chi tiết ┐
│ Quá trình công tác: chọn chức vụ từ danh mục       │ ✓ Đã chuyển đổi     │ 04/12/2026 08:15 │ ▸ Xem    │
│  (QTCT_CHUC_VU_V1)                                                                                      │
Còn 12 chuỗi chức vụ cũ chờ chuẩn hóa  →  [Mở "Chuẩn hóa chức vụ cũ"]   (chỉ khi DONE và còn chờ)
```

| `status` | Chip (icon + chữ, không chỉ màu) | Giải thích dưới dòng |
|----------|----------------------------------|----------------------|
| `DONE` | ✓ "Đã chuyển đổi" (xanh) | Thống kê trong `details` (khớp / gán "Không" / còn chờ / tổng dòng) |
| `NOT_NEEDED` | – "Không cần" (xám) | "Cài mới, trường đã đúng kiểu." |
| `SKIPPED` | ⚠ "Đã bỏ qua" (vàng) | `details.reason` nguyên văn + "Rà soát sẽ báo 'Chưa cấu hình nguồn kinh nghiệm' cho tới khi ADMIN tạo trường Chức vụ kiểu Danh mục hệ thống và cấu hình nguồn (mục Tiêu chuẩn chức vụ › Nguồn tiêu chí)." |
| `FAILED` | ✗ "Lỗi" (đỏ, `role="alert"`) | "Chuyển đổi chưa thành công; dữ liệu cũ không bị đổi, hệ thống vẫn chạy bình thường và sẽ thử lại khi khởi động lại dịch vụ. Hãy báo bộ phận IT (xem nhật ký máy chủ)." |

- Số chuỗi chờ lấy từ `pending?view=text&pageSize=1` (`total`). "Xem chi tiết" mở vùng gập liệt kê cặp khóa–giá trị của `details` (nhãn tiếng Việt cho khóa đã biết, khóa lạ hiện nguyên văn).
- Không có nút chạy lại trên giao diện (chạy khi khởi động / CLI `convert-qtct --dry-run`).
- **Trạng thái:** tải skeleton 2 hàng; rỗng "Chưa có bản ghi chuyển đổi nào" (hiếm); lỗi theo mẫu + Thử lại; không quyền: USER `/403`; thành công: không áp dụng.
- **Responsive:** bảng cuộn ngang; < 640 mỗi hàng thành thẻ (tên, chip, thời điểm).

### 15.8 QH-U02 — Tiêu chuẩn chức vụ & Nguồn tiêu chí (ADMIN) — `/admin/position-standards`

Trang có 2 tab: **"Tiêu chuẩn chức vụ"** (mặc định) và **"Nguồn tiêu chí"**. Tab lưu trong URL (`?tab=sources`). Nếu thiếu nguồn nào, tab "Tiêu chuẩn" hiện banner vàng dẫn sang tab "Nguồn tiêu chí".

#### a) Tab "Tiêu chuẩn chức vụ"

```
Tiêu chuẩn chức vụ                                     [Tiêu chuẩn chức vụ] [Nguồn tiêu chí]
Chức vụ có cấp bậc, từ cấp thấp đến cao. Chức vụ chưa có cấp bậc không có tiêu chuẩn (đặt cấp ở Danh mục).
┌ Danh sách ──────────────────────┐ ┌ Trưởng khoa  · Cấp 3  · Đã khai báo ───────────────────────┐
│ Cấp │ Chức vụ          │ T.thái │ │ Trình độ chuyên môn tối thiểu      [ Đại học            ▾ ✕]│
│ 1   │ Điều dưỡng trưởng│ ✓ Đã   │ │ Lý luận chính trị tối thiểu        [ Trung cấp          ▾ ✕]│
│ 2   │ Phó trưởng khoa  │ ✓ Đã   │ │ Chứng chỉ quản lý                                          │
│▶3   │ Trưởng khoa      │ ✓ Đã   │ │  (•) Không yêu cầu                                         │
│ 3   │ Trưởng phòng     │ ○ Chưa │ │  ( ) Có 1 trong các chứng chỉ sau  ☐ QLNN CV  ☐ QL BV …   │
│ 4   │ Phó giám đốc     │ ○ Chưa │ │  ( ) Phải có chứng chỉ         [ QLNN CV chính ▾ ]          │
└─────────────────────────────────┘ │ Kinh nghiệm giữ chức vụ cấp thấp liền kề                   │
 [Tìm chức vụ…]  ☐ Chỉ chưa khai báo │  ▣ Yêu cầu   Tối thiểu [ 2 ] năm   (0 = chỉ cần đã từng giữ) │
                                     │  Cấp liền kề thấp hơn: cấp 2 (Phó trưởng khoa, Phó trưởng phòng) │
                                     │ Ghi chú [______________________] 0/500                      │
                                     │                          [Hủy thay đổi]  [Lưu tiêu chuẩn]*  │
                                     └─────────────────────────────────────────────────────────────┘
```

- **Danh sách (trái)** `GET /api/position-standards` → `{data:[{positionId,code,name,rankLevel,isActive,configured,…}]}`: cột Cấp (số, `tabular-nums`), Chức vụ (tên + mã nhỏ; chức vụ đã ẩn kèm "(đã ẩn)"), Trạng thái: "✓ Đã khai báo" / "○ Chưa khai báo" (icon + chữ). Dòng chọn có nền `primary-50` + `aria-selected`; ↑/↓ chuyển dòng, Enter chọn. Ô "Tìm chức vụ" (không dấu) + checkbox "Chỉ chưa khai báo". Chọn dòng cập nhật `?positionId=`. Mặc định chọn dòng đầu tiên chưa khai báo.
- **Panel tiêu chuẩn (phải)**, 4 tiêu chí (nhãn đúng như rà soát):
  1. **Trình độ chuyên môn tối thiểu** — Combobox, clearable ("Không yêu cầu" khi trống). Chỉ liệt kê mục **đã xếp bậc** ở nguồn PRO, sắp theo bậc tăng; mỗi mục phụ đề "bậc N". Nguồn chưa đặt → ô `disabled` + "Chưa chọn nguồn dữ liệu — cấu hình ở tab Nguồn tiêu chí."
  2. **Lý luận chính trị tối thiểu** — như trên (nguồn POLITICAL).
> **[ĐÃ THAY bởi 16.2]**   3. **Chứng chỉ quản lý** — `<fieldset><legend>` với **3 radio**: "Không yêu cầu" (`NONE`) · "Có 1 trong các chứng chỉ sau" (`ANY`, hiện **danh sách checkbox** các chứng chỉ đã chọn dùng ở nguồn MGMT_CERT, ≥ 1) · "Phải có chứng chỉ" (`SPECIFIC`, hiện **Combobox chọn đúng 1**). Đổi chế độ giữ lại lựa chọn hợp lệ (ANY→SPECIFIC giữ mục đầu), `NONE` xóa chọn.
  4. **Kinh nghiệm giữ chức vụ cấp thấp liền kề** — `Switch` "Yêu cầu" (`requireLowerExperience`) + `NumberInput` "Tối thiểu … năm" (0–40, cho 1 chữ số thập phân, hint "0 = chỉ cần đã từng giữ chức vụ đó"). Dòng gợi ý dưới (tính phía client từ danh sách chức vụ): "Cấp liền kề thấp hơn: cấp 2 (Phó trưởng khoa, Phó trưởng phòng). Giữ chức vụ cấp 2 trở lên đều được tính." Nếu không có cấp thấp hơn (cấp thấp nhất): "Chức vụ này đang ở cấp thấp nhất — tiêu chí kinh nghiệm không áp dụng." và Switch `disabled`.
  - "Ghi chú" (`TextArea` 2 dòng, ≤ 500, bộ đếm).
- **Lưu:** `PUT /api/position-standards/:positionId` body `{minProItemId, minPoliticalItemId, certMode, certItemIds, requireLowerExperience, minLowerYears, note, version}` (gửi `version` từ DTO để phát hiện xung đột; chưa khai báo `version = 0`). Nút primary duy nhất của panel: **[Lưu tiêu chuẩn]**; secondary [Hủy thay đổi]. Có `UnsavedChangesGuard` khi đổi chức vụ ở danh sách hoặc rời trang. Thành công: toast "Đã lưu tiêu chuẩn chức vụ Trưởng khoa", danh sách cập nhật chip.
- **Ánh xạ lỗi:**

| Phản hồi | Hiển thị |
|----------|----------|
| 400 `minProItemId` / `minPoliticalItemId` | Dưới ô: "Chỉ chọn mục đã được xếp bậc" |
| 400 `certItemIds` | Dưới nhóm chứng chỉ: "Chọn ít nhất 1 chứng chỉ" · "Chọn đúng 1 chứng chỉ bắt buộc" · "Không yêu cầu chứng chỉ thì không chọn chứng chỉ" · "Chỉ chọn mục đã được xếp bậc" |
| 400 "Chưa đặt nguồn tiêu chí …" (khóa tiêu chí tương ứng) | Dưới ô + liên kết "Cấu hình nguồn" → tab Nguồn tiêu chí |
| 400 `minLowerYears` "Số năm từ 0 đến 40" | Dưới ô số năm |
| 400 `note` "Ghi chú tối đa 500 ký tự" | Dưới ô ghi chú |
| 409 `POSITION_NO_RANK` | Khối lỗi trên panel: "Chức vụ chưa có cấp bậc, hãy gán cấp bậc trước khi khai báo tiêu chuẩn." + liên kết "Mở Danh mục › Chức vụ" |
| 409 `VERSION_CONFLICT` | Hộp xung đột (5.5) đổi chữ: tiêu đề "Tiêu chuẩn đã được người khác cập nhật"; [Tải lại tiêu chuẩn] / [Giữ nội dung đang nhập] |
| 403 | Toast quyền (5.2) |
| 503 | Giữ form, toast + Thử lại (5.4) |

- **Trạng thái:** *Đang tải:* skeleton danh sách (8 hàng) + khung panel; *Rỗng (không chức vụ nào có cấp):* EmptyState "Chưa có chức vụ nào có cấp bậc" + "Gán cấp bậc cho chức vụ ở Danh mục để khai báo tiêu chuẩn." + nút primary [Mở Danh mục › Chức vụ]; *Lỗi:* ErrorState + Thử lại (danh sách và panel lỗi độc lập); *Thành công:* toast; *Không quyền:* USER → `/403`.
- **Bàn phím/A11y:** danh sách là `role="listbox"` hoặc bảng có hàng `tabIndex=0`; radio chứng chỉ điều hướng ↑/↓; mỗi ô có `<label>`; trạng thái "Đã/Chưa khai báo" có chữ; hint nối `aria-describedby`.
- **Responsive:** ≥ 1280 hai cột (danh sách 360px + panel); 640–1279 danh sách thu thành Combobox "Chức vụ" trên đầu, panel 1 cột; < 640 nút Lưu dính đáy toàn chiều rộng.

#### b) Tab "Nguồn tiêu chí"

Giải thích đầu tab: "Chọn nơi lấy dữ liệu để rà soát tiêu chuẩn. Thay đổi ở đây ảnh hưởng mọi chức vụ." Gồm **4 thẻ** (mỗi thẻ một nút Lưu riêng; mỗi thẻ là một vùng nên có 1 nút primary).

Dữ liệu: `GET /api/planning/criteria-sources` → `{data:[{criterion,functionId,fieldId,ranks[],fieldMap,updatedAt}]}` (nguồn chưa đặt trả `functionId:null`); danh sách chức năng/trường/danh mục từ `GET /api/functions`.

**Thẻ 1–3 (PRO, POLITICAL, MGMT_CERT)** — tiêu đề: "Trình độ chuyên môn", "Lý luận chính trị", "Chứng chỉ quản lý":

```
┌ Trình độ chuyên môn ───────────────────────────────────────────── Cập nhật 04/12/2026 ┐
│ Chức năng * [Trình độ chuyên môn ▾]     Trường * [Loại bằng ▾]   (chỉ trường kiểu Danh mục)│
│ Xếp bậc các mục (bậc cao hơn = trình độ cao hơn; cho phép bằng nhau):                   │
│  Mục                   │ Bậc (1–20, để trống = không xếp)                               │
│  Trung cấp  (TRUNGCAP) │ [1]                                                            │
│  Đại học    (DAIHOC)   │ [3]                                                            │
│  Thạc sĩ / CKI         │ [4]  [4]                                                       │
│  Chứng chỉ (CHUNGCHI)  │ [ ]   ← không xếp bậc                                          │
│                                                            [Lưu nguồn Trình độ chuyên môn]│
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

- Combobox "Chức năng": chức năng chưa xóa có ít nhất 1 trường `catalog`. Combobox "Trường": chỉ trường **catalog** của chức năng đã chọn (backend 400 nếu sai: "Trường phải là trường danh mục riêng (catalog)"). Đổi chức năng/trường → bảng mục nạp lại từ danh mục của trường (`catalogs[].items`), **xóa mọi bậc đang nhập** (cảnh báo nhỏ "Đổi trường sẽ xóa các bậc đang nhập").
- Bảng bậc: `NumberInput` nguyên 1–20 mỗi mục; trống = không gửi (mục không được xếp bậc **không dùng được** làm tiêu chuẩn và không tính khi rà soát). Cho phép trùng bậc (vd ThS = CKI = 4). Mục đã ẩn hiện "(đã ẩn)".
> **[ĐÃ THAY bởi 16.3]** - **Riêng "Chứng chỉ quản lý"**: không cần so bậc; thay cột Bậc bằng checkbox **"Dùng cho tiêu chuẩn"** (gửi `rankValue: 1` cho mục được tick). Chú thích: "Tick các chứng chỉ có thể dùng làm yêu cầu. Chứng chỉ không tick sẽ không chọn được ở Tiêu chuẩn chức vụ." (xem điểm mở M6).
- Lưu: `PUT /api/planning/criteria-sources/<PRO|POLITICAL|MGMT_CERT> {functionId, fieldId, ranks:[{catalogItemId, rankValue}]}` (thay toàn bộ). Lỗi: 400 `functionId` "Chức năng không tồn tại hoặc đã bị xóa"; 400 `fieldId` "Trường không tồn tại hoặc đã bị xóa" / "Trường không thuộc chức năng đã chọn" / "Trường phải là trường danh mục riêng (catalog)"; 400 `ranks` "Mục bị trùng trong danh sách bậc" / "Mục phải thuộc danh mục của trường đã chọn" / "Bậc từ 1 đến 20" → dưới ô/hàng tương ứng.
- Cảnh báo khi đổi nguồn đã có tiêu chuẩn tham chiếu mục: hộp xác nhận "Đổi nguồn có thể làm các tiêu chuẩn đang dùng mục cũ không còn hợp lệ. Tiếp tục?" (nút primary [Lưu nguồn], secondary [Hủy]) — chỉ hiện khi nguồn đã có `functionId` và giá trị mới khác.

**Thẻ 4 — Kinh nghiệm (EXPERIENCE)**

```
┌ Kinh nghiệm giữ chức vụ ──────────────────────────────────────────────────────────────┐
│ Chức năng * [Quá trình công tác ▾]                                                      │
│ Ngày bắt đầu * [Từ ngày ▾]   Ngày kết thúc * [Đến ngày ▾]      ← chỉ trường kiểu Ngày    │
│ Chức vụ *      [Chức vụ ▾]                                      ← chỉ trường Danh mục hệ thống · Chức vụ │
│ Loại (tùy chọn)[Loại ▾ ✕]                                       ← chỉ trường kiểu Danh mục │
│ Loại bị loại   [☐ Nghỉ việc  ☐ …] (chọn nhiều; tắt nếu chưa chọn "Loại")                │
│ ⓘ Dòng có ngày kết thúc trống tính đến hôm nay. Dòng "Không"/chức vụ không cấp không tính. │
│                                                       [Lưu nguồn Kinh nghiệm]            │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

- Mỗi Combobox **lọc theo kiểu**: Ngày bắt đầu/kết thúc → trường `date`; Chức vụ → trường `lookup` có `lookupType = POSITION`; Loại → trường `catalog` (clearable). "Loại bị loại": nhóm checkbox các mục của danh mục trường Loại (chỉ bật khi đã chọn trường Loại). Không có trường hợp kiểu → hiện trong ô "Chưa có trường kiểu … trong chức năng này" + liên kết "Mở thiết kế chức năng".
- Lưu: `PUT /api/planning/criteria-sources/EXPERIENCE {functionId, fieldMap:{fromFieldId, toFieldId, positionFieldId, typeFieldId?, excludedTypeItemIds[]}}`. Lỗi map: `fieldMap.fromFieldId`/`toFieldId` "Trường phải là trường ngày (date)"; `fieldMap.positionFieldId` "Trường phải là trường danh mục hệ thống Chức vụ (lookup POSITION)"; `fieldMap.typeFieldId` "Trường phải là trường danh mục riêng (catalog)" / "Chọn trường Loại khi có loại bị loại"; `fieldMap.excludedTypeItemIds` "Mục phải thuộc danh mục của trường đã chọn"; "Trường không thuộc chức năng đã chọn".
- **Nguồn đang hỏng** (chức năng/trường bị xóa hoặc đổi kiểu): thẻ hiện banner vàng "Nguồn dữ liệu đang không dùng được — rà soát sẽ báo 'Chưa cấu hình nguồn kinh nghiệm'. Hãy chọn lại." (phát hiện phía client khi `fieldId`/trường trong `fieldMap` không còn trong `GET /api/functions`).

**Trạng thái tab Nguồn:** *Tải:* 4 thẻ skeleton; *Rỗng (nguồn chưa đặt):* thẻ hiện chip "○ Chưa cấu hình" + form trống (không phải lỗi); mỗi thẻ đã đặt chip "✓ Đã cấu hình"; *Lỗi:* ErrorState từng thẻ + Thử lại; *Thành công:* toast "Đã lưu nguồn Trình độ chuyên môn"; *Không quyền:* USER `/403`; 403 khi gọi → toast.

**Chặn xóa nguồn (liên quan 8.8):** xóa chức năng/trường đang là nguồn → 409 hiển thị ở **hộp 1** của `ConfirmDeleteDialog`: `message` "Đang là nguồn tiêu chí "Trình độ chuyên môn", hãy đổi nguồn trước khi xóa" + liên kết "Mở Nguồn tiêu chí"; ẩn nút "Tiếp tục".

**Bàn phím/A11y (cả trang):** thẻ nguồn là `<section aria-labelledby>`; bảng bậc có `<th scope>`; lỗi theo hàng dùng `aria-describedby`; chip trạng thái có chữ.
**Responsive:** ≥ 1280 thẻ 1 cột rộng 960px (bảng bậc 2 cột); < 1024 Combobox xếp dọc; < 640 bảng bậc thành danh sách "Tên mục / ô Bậc".

### 15.9 QH-U03 — Tab "Quy hoạch" trên hồ sơ (`/employees/:id/edit` và `/employees/:id`)

```
[Thông tin 1] [Thông tin 2] [Trình độ CM] [Quá trình CT] … [Quy hoạch (2/3)] [Lịch sử thay đổi]
┌ Chức vụ hiện tại (chỉ đọc) ────────────────────────────────────────────────────────────┐
│ Chức vụ: Phó trưởng khoa [Cấp 2]   Khoa/phòng: Khoa Nội   Chức danh NN: Điều dưỡng hạng III │
│ Sửa các thông tin này ở tab "Thông tin 1".                                                │
└────────────────────────────────────────────────────────────────────────────────────────┘
Chức vụ quy hoạch  [2/3 chức vụ]                          [+ Thêm quy hoạch]*  ⓘ
┌ # │ Chức vụ quy hoạch   │ Khoa/phòng │ Nhiệm kỳ         │ Số QĐ     │ Tệp quyết định │ Thao tác  ┐
│ 1 │ Trưởng khoa [Cấp 3] │ Khoa Nội   │ 2025 – 2030 ✓ Còn hiệu lực │ 123/QĐ-BV │ 📎 qd-123.pdf │ Sửa  Xóa* │
│ 2 │ Phó giám đốc [Cấp 4]│ Khoa Ngoại│ 2020 – 2025 ⏱ Hết nhiệm kỳ │ —         │ —              │ Sửa  Xóa* │
```
(* "Xóa" chỉ ADMIN.)

- **Khối "Chức vụ hiện tại"**: chỉ đọc, lấy từ hồ sơ (`positionId` → tên + `RankBadge` tra từ `GET /api/lookups/POSITION`; khoa/phòng, chức danh NN). Nền `canvas`, không có điều khiển. Chức vụ không cấp → "Chưa có cấp".
- **Tiêu đề bảng** có chip đếm "2/3 chức vụ" (chữ, không chỉ màu; `aria-label="Đã có 2 trong tối đa 3 chức vụ quy hoạch"`). Nút **[+ Thêm quy hoạch]** là primary duy nhất của tab (ẩn ở trang xem chỉ đọc).
  - Khi **3/3**: nút dùng `aria-disabled="true"` (vẫn focus được; Enter không mở) và **dòng giải thích hiện sẵn** cạnh nút: "Đã đủ 3 chức vụ quy hoạch. Sửa một mục để đổi, hoặc nhờ quản trị viên xóa bớt." (USER) / "…Xóa hoặc sửa một mục để thay đổi." (ADMIN). Không dựa vào tooltip.
  - Nhân sự `LEFT`: nút và nút Sửa bị khóa + khối thông tin "Nhân sự đã nghỉ việc, không thể thêm hoặc sửa quy hoạch." (backend 400).
- **Cột Nhiệm kỳ**: "2025 – 2030" + `TermChip`. Cột Tệp: `FileStatusLink` hoặc "—". Số QĐ trống "—". Sắp theo `slot`. Bảng ở trang xem chỉ đọc không có cột Thao tác.
- **Modal "Thêm quy hoạch" / "Sửa quy hoạch"** (Modal `md`):

```
Thêm quy hoạch — CB001 — Nguyễn Thị Ánh            (Trường có dấu * là bắt buộc.)
Chức vụ quy hoạch *     [ Trưởng khoa — cấp 3        ▾ ]   ← PositionCombobox ranked
Khoa/phòng quy hoạch *  [ Khoa Nội · BV A            ▾ ]   ← DepartmentCombobox
Nhiệm kỳ quy hoạch *    Từ năm [ 2025 ]  –  Đến năm [ 2030 ]      (tối đa 10 năm)
Số quyết định           [ 123/QĐ-BV              ] 9/50
Tệp quyết định          [ Chọn tệp từ thư viện… ]   (LibraryPicker)
                                              [Hủy]   [Lưu]*
```

  - POST `/api/employees/:id/planning-entries {positionId, departmentId, termStartYear, termEndYear, decisionNo, libraryFileId}` → 201; PATCH `/api/employees/:id/planning-entries/:entryId {…trường đổi, version}` (bắt buộc `version`).
  - Kiểm tra client: bắt buộc 4 ô đầu; năm nguyên 2000–2100; "Năm kết thúc phải từ năm bắt đầu trở đi"; "Nhiệm kỳ quy hoạch tối đa 10 năm"; Số QĐ ≤ 50. Không điền sẵn năm.
  - Nếu **không đổi gì** khi Sửa → toast "Không có thay đổi để lưu." (backend không tăng `version`).
- **Ánh xạ lỗi** (khóa `details`):

| Phản hồi | Hiển thị |
|----------|----------|
| 400 `positionId` "Chức vụ chưa có cấp bậc, không dùng để quy hoạch" / "Chức vụ đang bị ẩn" / "Chức vụ không tồn tại" | Dưới ô Chức vụ (hiếm vì combobox đã lọc; có thể do dữ liệu đổi) |
| 400 `departmentId` "Khoa/phòng đang bị ẩn" / "không tồn tại" | Dưới ô Khoa/phòng |
| 400 `termStartYear`/`termEndYear` | Dưới `YearRangeInput` |
| 400 `libraryFileId` "Tệp không có trong thư viện" | Dưới ô Tệp + nút "Chọn tệp khác" |
| 400 `employeeId` "Nhân sự đã nghỉ việc" | Khối lỗi đầu modal |
| 409 `PLANNING_LIMIT` "Nhân sự đã đủ 3 chức vụ quy hoạch" | Khối lỗi đầu modal, giữ dữ liệu nhập, làm mới danh sách (nút Thêm chuyển sang trạng thái 3/3) |
| 409 `PLANNING_DUPLICATE` "Nhân sự đã có quy hoạch cùng chức vụ và khoa/phòng này" | Dưới **cả hai** ô Chức vụ và Khoa/phòng |
| 409 `VERSION_CONFLICT` | Hộp 5.5 đổi chữ: "Mục quy hoạch đã được người khác cập nhật"; [Tải lại mục này] |
| 404 "Không tìm thấy mục quy hoạch" | Đóng modal + toast + làm mới danh sách |
| 503 | Giữ modal, toast + Thử lại (5.4) |

- **Xóa (ADMIN):** `ConfirmDeleteDialog` entity `planningEntry`; hộp 1 hiển thị `impact` ("Mục quy hoạch "Trưởng khoa" tại "Khoa Nội" của … sẽ bị ẩn; tệp đính kèm trong thư viện được giữ nguyên"); hộp 2 gõ lại **số id** (`confirmText`). Thành công: toast "Đã xóa mục quy hoạch. Tệp trong thư viện được giữ nguyên." Khôi phục ở Thùng rác: lỗi 409 hiện nguyên văn ("Nhân sự đã đủ 3 chức vụ quy hoạch", "…cùng chức vụ và khoa/phòng này", "Không khôi phục được: chức vụ, khoa/phòng, tệp đính kèm hoặc hồ sơ nhân sự đã bị xóa").
- **Trạng thái:** *Đang tải:* skeleton khối chức vụ hiện tại + 3 hàng; *Rỗng:* "Chưa có chức vụ quy hoạch" + dòng phụ "Mỗi người có tối đa 3 chức vụ quy hoạch." + nút [+ Thêm quy hoạch] (nếu được phép; trang xem: chỉ chữ); *Lỗi:* ErrorState + Thử lại (không ảnh hưởng tab khác; 404 hồ sơ → trang 404); *Thành công:* toast "Đã thêm quy hoạch" / "Đã lưu quy hoạch"; *Không quyền:* USER không thấy "Xóa"; trang xem không có nút.
- **Tạo mới hồ sơ:** tab hiện mờ `aria-disabled` + tooltip "Lưu hồ sơ trước khi thêm quy hoạch." (như các tab chức năng).
- **Bàn phím/A11y:** bảng ngữ nghĩa; chip đếm và `TermChip` luôn có chữ; modal bẫy focus, trả focus về nút mở; lỗi theo trường `aria-describedby`; khối giải thích 3/3 là `<p id>` được nút trỏ tới bằng `aria-describedby`.
- **Responsive:** bảng cuộn ngang (cột "Chức vụ quy hoạch" dính trái < 1024); modal full-screen < 640, `YearRangeInput` xếp 2 cột nhỏ rồi 1 cột < 360.

### 15.10 QH-U03 — Thư viện tệp `/library` và `LibraryPicker`

#### a) Trang `/library`

```
Thư viện tệp                                                       [Tải tệp lên]*
Tệp dùng chung (quyết định, văn bản…). Tìm trước khi tải để tránh trùng.
[🔍 Tìm theo tên tệp…                    ]       PDF, DOC, DOCX, XLS, XLSX, JPG, PNG · tối đa 10 MB
┌ Tên tệp                     │ Loại │ Kích thước │ Ngày tải lên │ Thao tác                    ┐
│ 📄 QD-123-quy-hoach.pdf      │ PDF  │ 1,2 MB     │ 04/12/2026   │ Tải xuống  Đổi tên* Xóa*    │
│    (tên gốc: scan0012.pdf)   │      │            │              │                             │
                                            Hiển thị 1–50 / 120   ‹ 1 2 3 ›
```
(* chỉ ADMIN.)

- Dữ liệu `GET /api/library?q=&page=&pageSize=` → `{data:[{id,name,originalName,displayName,mime,size,version,createdAt}], total, page, pageSize}`; sắp mới nhất trước. Tìm debounce 300 ms, không dấu, không phân biệt hoa/thường; lọc/trang lưu URL (`?q=&page=`). `pageSize` mặc định 50 (tối đa 100).
- Cột Tên: icon theo đuôi + `name` (tên hiển thị hoặc tên gốc); nếu có `displayName` thì dòng phụ "Tên gốc: …". Kích thước KB/MB. Ngày `dd/MM/yyyy`.
- **[Tải tệp lên]** (primary duy nhất): mở hộp chọn tệp (hoặc kéo-thả cả trang vào vùng bảng). Kiểm tra client không gửi request: đuôi ngoài danh sách → "Chỉ nhận tệp PDF, DOC, DOCX, XLS, XLSX, JPG, PNG"; > 10 MB → "Tệp vượt quá 10 MB"; 0 byte → "Tệp rỗng". Gửi `POST /api/library` multipart `file` (tải từng tệp; nhiều tệp xử lý lần lượt, mỗi tệp một dòng kết quả trong toast gộp):
  - **201** `{id, duplicate:false}` → toast "Đã thêm vào thư viện: <tên>"; dòng mới lên đầu (nháy nền xanh 2 s).
  - **200** `{id, duplicate:true}` → toast thông tin (xanh dương, `role="status"`): "Tệp này đã có trong thư viện, không tải thêm bản sao." kèm nút "Xem tệp có sẵn" (cuộn/tô sáng dòng có `id`; nếu dòng không nằm trang hiện tại: đặt `q` rỗng, về trang 1 và tìm dòng — xem điểm mở M3).
  - 400: hiện `message` backend dưới nút ("Tệp không hợp lệ…", sai loại/chữ ký, > 10 MB, rỗng); 503: Thử lại (5.4).
- **Tải xuống:** `GET /api/library/:id/download` bằng fetch → blob, lưu tên theo `Content-Disposition` (tên hiển thị + đuôi gốc); 404 → toast "Không tìm thấy tệp (có thể đã bị xóa)" và làm mới danh sách. Không có xem trước trong ứng dụng ("Mở tệp" = tải về).
- **Đổi tên (ADMIN)** → modal "Đổi tên hiển thị": ô "Tên hiển thị" (≤ 255, hint "Để trống để dùng lại tên gốc: scan0012.pdf"); `PATCH /api/library/:id {displayName|null, version}`; 400 "Tên không hợp lệ"/"Tên quá dài (tối đa 255 ký tự)" dưới ô; 409 `VERSION_CONFLICT` hộp 5.5 ("Tệp đã được người khác thay đổi"; [Tải lại]); thành công toast "Đã đổi tên tệp".
- **Xóa (ADMIN)** → `ConfirmDeleteDialog` entity `libraryFile`: hộp 1 nêu `impact` ("Tệp "…" đang được N mục quy hoạch sử dụng"); nếu đang dùng, 409 "Tệp đang được N mục quy hoạch sử dụng, không thể xóa" hiện ở hộp 1 và ẩn "Tiếp tục"; hộp 2 gõ lại **số id**. Xóa mềm, khôi phục ở Thùng rác (409 "Đã có tệp khác cùng nội dung trong thư viện, không thể khôi phục").
- **Trạng thái:** *Đang tải:* skeleton 8 hàng; *Rỗng chưa tìm:* "Thư viện chưa có tệp nào" + "Tải lên tệp đầu tiên, ví dụ quyết định quy hoạch." + nút [Tải tệp lên]; *Rỗng khi tìm:* "Không tìm thấy tệp phù hợp" + [Xóa tìm kiếm]; *Lỗi:* ErrorState + Thử lại; *Thành công:* toast; *Không quyền:* USER không thấy "Đổi tên"/"Xóa" (đọc/tải lên/tải xuống mở); 403 → toast.
- **Bàn phím/A11y:** vùng kéo-thả có nút thay thế (không chỉ kéo-thả); bảng ngữ nghĩa; icon loại tệp `aria-hidden` kèm cột chữ "Loại".
- **Responsive:** < 1024 ẩn cột Loại, Kích thước (hiện trong dòng phụ "PDF · 1,2 MB"); < 640 hàng thành thẻ, nút thao tác trong menu "⋯".

#### b) `LibraryPicker` (dùng trong modal quy hoạch)

Ô trong form (chưa chọn): nút secondary **"Chọn tệp từ thư viện…"** + hint "Ưu tiên chọn tệp đã có trong thư viện." Đã chọn: khối "📎 qd-123.pdf · 1,2 MB" + `FileStatusLink` (Tải xuống) + nút [Đổi tệp] + [Gỡ tệp] (ghost). Tệp bị xóa sau đó (`libraryFile = null` dù trước có id) → hiển thị "Tệp đã bị xóa khỏi thư viện" cảnh báo + [Chọn tệp khác].

```
Chọn tệp quyết định
[ Chọn từ thư viện ]  [ Tải tệp mới ]                     ← Tabs, tab 1 mặc định
[🔍 Tìm theo tên tệp…                         ]
 ( ) QD-123-quy-hoach.pdf        PDF   1,2 MB   04/12/2026
 (•) QD-45-bo-nhiem.docx         DOCX  80 KB    01/12/2026
 …                                          ‹ 1 2 ›
                                         [Hủy]   [Chọn tệp]*  (tắt đến khi chọn 1 tệp)
```

- **Tab "Chọn từ thư viện"** (mặc định, tự focus ô tìm): danh sách radio (`role="radiogroup"`, ↑/↓ chọn, Enter = [Chọn tệp]), `GET /api/library?q=&page=&pageSize=25`. Rỗng khi tìm: "Không có tệp phù hợp trong thư viện." + nút liên kết "Tải tệp mới" (chuyển tab 2). Thư viện rỗng: "Thư viện chưa có tệp nào. Hãy tải tệp mới."
- **Tab "Tải tệp mới"**: vùng chọn tệp (Enter/Space mở hộp chọn), thông tin tệp + [Bỏ chọn], nút primary **[Tải lên và chọn]**; dòng gợi ý "Nên tìm trong thư viện trước để tránh trùng." Kiểm tra client như trang `/library`. Kết quả:
  - 201 → đóng hộp, trả `{id,name}` cho form, toast "Đã thêm vào thư viện và chọn tệp".
  - 200 `duplicate:true` → **không đóng**; khối thông tin (`role="status"`): "Tệp này đã có trong thư viện nên không tải thêm. Đã chọn tệp có sẵn." + chuyển sang tab 1 với tệp đó chọn sẵn; người dùng bấm [Chọn tệp] để xác nhận.
  - 400/503: khối lỗi trong tab, giữ tệp đã chọn.
- Mỗi tab giữ trạng thái riêng khi chuyển tab; Esc đóng hộp (không lưu lựa chọn); đóng hộp trả focus về nút mở.
- **Trạng thái:** *Tải* skeleton 5 hàng; *Lỗi* ErrorState + Thử lại trong tab; *Không quyền:* không áp dụng (mọi vai trò dùng được).
- **Responsive:** modal `md`; < 640 full-screen, nút Chọn dính đáy.

### 15.11 QH-U03 — Danh sách quy hoạch `/planning`

```
Quy hoạch                                                             [+ Thêm quy hoạch]*
┌ Lọc ─────────────────────────────────────────────────────────────────────────────────┐
│ [🔍 Họ tên hoặc Mã CBVC…        ] Đơn vị [▾] Khoa/phòng quy hoạch [▾] Chức vụ quy hoạch [▾] │
│ ☑ Chỉ còn hiệu lực (đang làm việc, chưa hết nhiệm kỳ)                      [Xóa bộ lọc]  │
└──────────────────────────────────────────────────────────────────────────────────────┘
 248 mục quy hoạch
┌ Mã CBVC │ Họ tên        │ Chức vụ quy hoạch   │ Khoa/phòng QH │ Nhiệm kỳ         │ Số QĐ │ Tệp │ ┐
│ CB001   │ Nguyễn Thị Ánh│ Trưởng khoa [Cấp 3] │ Khoa Nội      │ 2025–2030 ✓ Còn…  │ 123/… │ 📎  │ Sửa ┘
                                                Hiển thị 1–50 / 248   ‹ 1 2 3 ›
```

- Dữ liệu `GET /api/planning-entries?positionId&departmentId&unitId&q&activeOnly&page&pageSize` → `{data:[PlanningEntryDto], total, page, pageSize}` với DTO: `id, employeeId, staffCode, employeeName, employeeStatus, slot, positionId, positionCode, positionName, rankLevel, departmentId, departmentName, unitId, termStartYear, termEndYear, decisionNo, libraryFile{id,name}|null, version`. Backend sắp theo Mã CBVC rồi slot — **không có điều khiển sắp xếp**.
- Bộ lọc lưu trên URL (`?q=&unitId=&departmentId=&positionId=&activeOnly=1&page=`), đổi lọc về `page=1`. "Khoa/phòng" phụ thuộc "Đơn vị" (đổi đơn vị xóa khoa/phòng). "Chức vụ" dùng `PositionCombobox ranked`. **"Chỉ còn hiệu lực" bật mặc định** (`activeOnly=true`); khi tắt hiện cột trạng thái nhân sự `LEFT` bằng chip "Đã nghỉ việc".
- Cột: Mã CBVC (mono, link `/employees/code/:staffCode`), Họ tên, Chức vụ quy hoạch + `RankBadge`, Khoa/phòng quy hoạch, Nhiệm kỳ + `TermChip`, Số QĐ, Tệp (`FileStatusLink`, rút gọn tên), Thao tác: "Sửa" (mở modal quy hoạch với mục đó — dùng chung `PlanningEntryModal`, bị khóa nếu nhân sự `LEFT`) và liên kết "Hồ sơ" → `/employees/:id?tab=planning`. Bấm hàng/Enter → `/employees/:id?tab=planning`. Không có Xóa ở trang này (xóa ở tab hồ sơ, ADMIN).
- **[+ Thêm quy hoạch]** (primary duy nhất của đầu trang) → modal "Thêm quy hoạch — chọn nhân sự" gồm `StaffPicker`: ô "Mã CBVC" (tối đa 20, tự IN HOA, Enter tìm). Kết quả:
  - Tìm thấy, còn chỗ: hiện `StaffLabel` + "Đang có 1/3 chức vụ quy hoạch." + nút primary [Tiếp tục] → mở `PlanningEntryModal` của người đó.
  - 3/3: "CB001 — … đã đủ 3 chức vụ quy hoạch. Hãy sửa một mục hiện có ở hồ sơ." + liên kết "Mở hồ sơ"; nút Tiếp tục khóa.
  - Nhân sự `LEFT`: "Nhân sự đã nghỉ việc, không thể thêm quy hoạch."
  - 404: "Không tìm thấy hồ sơ có Mã CBVC CB999."; mã dài > 20: lỗi tại ô, không gọi API.
  Số mục hiện có của người đó lấy từ `GET /api/employees/:id/planning-entries`.
- **Trạng thái:** *Đang tải:* skeleton 8 hàng, giữ bảng cũ mờ khi đổi lọc; *Rỗng chưa lọc:* "Chưa có mục quy hoạch nào" + "Thêm quy hoạch đầu tiên cho một nhân sự." + nút [+ Thêm quy hoạch]; *Rỗng đang lọc:* "Không tìm thấy mục quy hoạch phù hợp" + [Xóa bộ lọc]; *Lỗi:* ErrorState + Thử lại; *Thành công:* toast sau lưu; *Không quyền:* mọi vai trò xem/thêm/sửa; không có xóa.
- **Bàn phím/A11y:** hàng `tabIndex=0` + Enter; `TermChip` có chữ; nhãn mọi ô lọc; vùng kết quả `aria-live="polite"` thông báo "248 mục quy hoạch".
- **Responsive:** ≥ 1280 đủ cột; 1024–1279 ẩn Số QĐ, Tệp; < 1024 bộ lọc gập "Bộ lọc (n)"; < 640 bảng cuộn ngang, cột Mã CBVC dính trái.

### 15.12 QH-U03 — Quá trình công tác sau chuyển đổi: hiển thị dòng chờ & đường dẫn sâu

Áp dụng cho tab "Quá trình công tác" (chức năng động, 8.5) — chỉ phần khác biệt:

- Bảng: cột **Chức vụ** (`lookup`), **Chức danh** (`lookup`), Từ ngày, Đến ngày, Loại… Dòng **chờ chuẩn hóa** (`chuc_vu` trống): ô Chức vụ hiện chip `warn-50` "⚠ Chưa chọn chức vụ" và dòng phụ "Ghi cũ: Phó khoa" (nếu có trường "Chức vụ (ghi cũ)" và có giá trị).
- Đầu tab: nếu có ≥ 1 dòng chờ trong dữ liệu đã tải → banner vàng `role="status"`: "N dòng chưa chọn chức vụ. Bấm Sửa để chọn — rà soát tiêu chuẩn chưa tính được các dòng này." Nhãn tab: "Quá trình công tác (5) ⚠".
- `RecordFormModal` của bản ghi chờ: phía trên ô "Chức vụ" hiện khối thông tin (`ink-600`, nền `primary-50`): "Ghi cũ: «Trưởng khoa Nội». Hãy chọn chức vụ tương ứng trong danh mục." (hiện khi hàm có trường key `chuc_vu_ghi_cu*` có giá trị). Lưu khi chưa chọn → 400 `chuc_vu` "Trường này là bắt buộc".
- **Đường dẫn sâu:** `/employees/:id/edit?tab=<mã chức năng>&recordId=<id>` (và `/employees/:id?tab=planning`): mở đúng tab; có `recordId` thì tự mở modal Sửa bản ghi đó (nếu không thấy → toast "Không tìm thấy bản ghi, có thể đã bị xóa"). Dùng cho liên kết từ `/planning/pending` và lý do rà soát.
- Nhập Excel: xem 15.5.

### 15.13 QH-U04 — Rà soát tiêu chuẩn quy hoạch — `/appointment/review`

```
Rà soát tiêu chuẩn quy hoạch                                               [Xuất Excel]
┌ Chọn đối tượng rà soát ────────────────────────────────────────────────────────────────┐
│ Chức vụ * [ Trưởng khoa — cấp 3        ▾ ]   Khoa/phòng * [ Khoa Nội · BV A      ▾ ]      │
│ ☐ Bao gồm người đã hết nhiệm kỳ quy hoạch   ☐ Bao gồm người đã nghỉ việc                 │
│                                                                      [Rà soát]*           │
└───────────────────────────────────────────────────────────────────────────────────────┘
⚠ 3 dòng Quá trình công tác chưa chọn chức vụ nên chưa được tính.  [Chuẩn hóa chức vụ cũ →]
⚠ Chức vụ này chưa khai báo tiêu chuẩn: mọi tiêu chí hiện "Không yêu cầu".  [Khai báo tiêu chuẩn →] (ADMIN)
Kết quả cho: Trưởng khoa (cấp 3) tại Khoa Nội      ▸ Tiêu chuẩn áp dụng
[ Đạt tiêu chuẩn (5) ] [ Chưa đạt tiêu chuẩn (3) ]                         [🔍 Lọc theo Mã/Họ tên]
```

**Vùng chọn (1 nút primary: [Rà soát])**
- `PositionCombobox mode="ranked"` (hiện "Trưởng khoa — cấp 3"; gợi ý dưới ô khi chọn: "Cấp liền kề thấp hơn: cấp 2"); `DepartmentCombobox`. Cả hai bắt buộc; thiếu → lỗi dưới ô "Chọn chức vụ" / "Chọn khoa/phòng" khi bấm Rà soát.
- 2 checkbox → `includeExpired`, `includeLeft`. Đổi checkbox sau khi đã có kết quả **không tự chạy lại**: hiện dòng gợi ý "Tùy chọn đã đổi — bấm Rà soát để cập nhật."
- Tham số lưu URL (`?positionId=&departmentId=&includeExpired=1&includeLeft=1&tab=`); mở URL có đủ 2 id thì **tự rà soát** khi tải. Enter trong ô chọn = Rà soát.
- `GET /api/appointment/review?positionId&departmentId&includeExpired&includeLeft` → `{position, department, standard, standardConfigured, qualified:{sameDepartment[], equivalentElsewhere[]}, notQualified[], warnings:{pendingRows, invalidRows}}`.
- **[Xuất Excel]** (secondary; tắt khi chưa có kết quả hoặc đang tải): `GET /api/appointment/review/export?<cùng tham số>` → fetch → blob, tên theo header (`ra-soat-<mã chức vụ>-<mã khoa>-YYYYMMDD.xlsx`); đang xuất "Đang xuất…". Lỗi → toast.

**Banner & cảnh báo (trên kết quả)**
- `warnings.pendingRows > 0` → banner vàng: "{N} dòng Quá trình công tác chưa chọn chức vụ nên chưa được tính vào kinh nghiệm." + liên kết **"Chuẩn hóa chức vụ cũ"** → `/planning/pending`. (Con số tổng của các người được xét — ghi chú nhỏ: "Chỉ tính những người trong kết quả.")
- `warnings.invalidRows > 0` → "{M} dòng Quá trình công tác sai hoặc thiếu ngày nên bị bỏ qua."
- `standardConfigured = false` → banner vàng: "Chức vụ này chưa khai báo tiêu chuẩn: mọi tiêu chí hiển thị "Không yêu cầu", tất cả người quy hoạch được coi là đủ tiêu chuẩn." + (ADMIN) liên kết "Khai báo tiêu chuẩn" → `/admin/position-standards?positionId=<id>`; USER: "Hãy nhờ quản trị viên khai báo tiêu chuẩn."
- Các banner là `role="status"`, có icon cảnh báo và chữ (không chỉ màu).

**Vùng "Tiêu chuẩn áp dụng"** (`<details>` thu gọn): bốn dòng: "Trình độ chuyên môn: tối thiểu Đại học" / "Không yêu cầu"; "Lý luận chính trị: tối thiểu …"; "Chứng chỉ quản lý: 1 trong QLNN CV, QL BV" / "Phải có QLNN CV chính" / "Không yêu cầu"; "Kinh nghiệm cấp liền kề: tối thiểu 2 năm giữ chức vụ cấp ≥ 2" / "Không yêu cầu". Tên mục tra từ danh mục (`GET /api/functions` catalogs) theo các id trong `standard`.

**Tab 1 — "Đạt tiêu chuẩn (n)"** gồm **2 nhóm** `Disclosure` (mở sẵn), mỗi nhóm có số lượng trong tiêu đề:

1. **"Quy hoạch chức vụ này tại chính khoa/phòng (n)"** = `qualified.sameDepartment`.
2. **"Quy hoạch chức vụ cấp tương đương tại khoa/phòng khác (n)"** (ghi chú "cấp 3") = `qualified.equivalentElsewhere`.

| Cột | Nội dung |
|-----|----------|
| Mã CBVC | mono, link `/employees/code/:staffCode` |
| Họ tên | + chip "Đã nghỉ việc" nếu `employeeStatus = LEFT` |
| Khoa/phòng công tác | `departmentName` |
| Quy hoạch | từng mục `entries[]`: "Trưởng khoa · Khoa Nội · 2025–2030 · QĐ 123/…" (nhóm 2: chức vụ/khoa **của mục tương đương**) + `TermChip` |
| Tiêu chí | 4 icon nhỏ (✓ Đạt / – Không yêu cầu) có `aria-label` và chữ ẩn; nếu có `warnings[]` ở tiêu chí nào: icon "⚠ Có cảnh báo" + tooltip/`title` nguyên văn |

- Hàng trống trong nhóm: "Không có nhân sự." Sắp xếp cố định (họ tên không dấu, rồi Mã CBVC) theo backend.

**Tab 2 — "Chưa đạt tiêu chuẩn (m)"** = `notQualified` (chỉ người quy hoạch **tại chính khoa/phòng**; ghi chú đầu tab: "Chỉ gồm người quy hoạch chức vụ này tại khoa/phòng đang chọn."). Có bộ lọc nhanh (nhóm nút/`radio`): "Tất cả" · "Chưa đạt" (`NOT_QUALIFIED`) · "Chưa đủ dữ liệu" (`INSUFFICIENT_DATA`), kèm số.

| Cột | Nội dung |
|-----|----------|
| Mã CBVC · Họ tên · Quy hoạch | như tab 1 |
| Kết luận | `OverallChip` |
| Trình độ chuyên môn · Lý luận chính trị · Chứng chỉ quản lý · Kinh nghiệm cấp liền kề | `CriterionCell` mỗi ô |

`CriterionCell` — **biểu tượng + chữ + lý do**, không chỉ màu:

| `status` | Icon | Chữ | Màu chữ/nền | Lý do (`reason`) |
|----------|------|-----|-------------|------------------|
| `PASS` | ✓ (`Check`) | Đạt | `success-700` / `success-50` | không hiện (nếu có `warnings[]` thì hiện ⚠ + từng cảnh báo) |
| `FAIL` | ✗ (`X`) | Không đạt | `danger-700` / `danger-50` | hiện đầy đủ, vd "Trình độ chuyên môn: Cao đẳng, yêu cầu tối thiểu Đại học" |
| `NO_DATA` | ? (`HelpCircle`) | Thiếu dữ liệu | `warn-800` / `warn-50` | vd "Chưa có dữ liệu Lý luận chính trị", "1 dòng Quá trình công tác chưa chọn chức vụ" (kèm liên kết nhỏ "Chuẩn hóa →" khi lý do nhắc dòng chưa chọn chức vụ/sai ngày), "Chưa cấu hình nguồn dữ liệu" |
| `NOT_REQUIRED` | – (`Minus`) | Không yêu cầu | `ink-500` / không nền | không hiện |

- Lý do hiển thị dưới chữ trạng thái, cỡ 12px `ink-600`, xuống dòng (tối đa 3 dòng, bấm "Xem thêm" nếu dài; đầy đủ trong `title`). Hàng cao tự động.
- Mỗi ô là `<td>` có `aria-label` ghép "Kinh nghiệm cấp liền kề: Không đạt. Đã giữ cấp ≥ 2 tổng 1,0 năm, yêu cầu 2 năm."
- **Tab tách bằng `CountTabs`** (`role="tablist"`, ←/→, Home/End); tab đang chọn lưu `?tab=qualified|notqualified`. Ô "Lọc theo Mã/Họ tên" lọc phía client trong tab hiện hành.

**Trạng thái**
- *Chưa chạy:* EmptyState "Chọn chức vụ và khoa/phòng rồi bấm Rà soát" + dòng phụ "Kết quả gồm người đạt tiêu chuẩn và người chưa đạt kèm lý do."
- *Đang tải:* nút "Đang rà soát…"; vùng kết quả skeleton 2 tab (6 hàng); `aria-busy="true"`; vùng chọn vẫn dùng được nhưng nút tắt.
- *Rỗng (không ai quy hoạch phù hợp):* EmptyState "Chưa có ai quy hoạch chức vụ này tại khoa/phòng này hoặc cấp tương đương ở nơi khác" + liên kết "Thêm quy hoạch" → `/planning`. Rỗng từng nhóm/tab riêng: tab 1 nhóm trống "Không có nhân sự."; tab 2 trống "Không có ai chưa đạt tiêu chuẩn."
- *Lỗi:* ErrorState + [Thử lại] (giữ lựa chọn). Lỗi nghiệp vụ: **409 `POSITION_NO_RANK`** → khối lỗi "Chức vụ này chưa có cấp bậc nên không rà soát được." + (ADMIN) liên kết "Đặt cấp bậc ở Danh mục"; **404** "Không tìm thấy chức vụ" / "Không tìm thấy khoa/phòng" → "Chức vụ hoặc khoa/phòng không còn tồn tại. Hãy chọn lại." (làm mới combobox); 400 thiếu/sai tham số → lỗi dưới ô; 503 → banner cổng ghi (chỉ ghi bị chặn, GET vẫn chạy).
- *Thành công:* vùng trạng thái `aria-live="polite"` đọc "Tìm thấy 5 người đủ tiêu chuẩn, 3 người chưa đạt tiêu chuẩn."; xuất Excel thành công → toast "Đã xuất ra-soat-….xlsx".
- *Không có quyền:* mọi vai trò dùng được; USER không thấy liên kết dẫn tới màn hình ADMIN (thay bằng câu hướng dẫn).

**Bàn phím/A11y:** tab trình tự: vùng chọn → [Rà soát] → [Xuất Excel] → banner → tab → bảng; sau khi có kết quả, focus chuyển vào tiêu đề "Kết quả cho: …" (`tabindex=-1`); `Disclosure` dùng `aria-expanded`; icon trạng thái `aria-hidden` kèm chữ; bảng cuộn ngang có `tabindex=0` + `aria-label="Bảng kết quả rà soát, cuộn ngang bằng phím mũi tên"`.
**Responsive:** ≥ 1280 đủ cột; 1024–1279 cột "Quy hoạch" rút gọn (bấm mở); < 1024 vùng chọn xếp dọc, bảng cuộn ngang (Mã CBVC dính trái); < 640 tab 2 hiển thị mỗi người là **thẻ**: tiêu đề "CB001 — Họ tên", kết luận, rồi 4 dòng "Tiêu chí: icon Chữ — lý do"; nút Rà soát/Xuất Excel full-width.

### 15.14 QH-U04 — Chuẩn hóa chức vụ cũ — `/planning/pending`

Màn hình tạm: xử lý các dòng Quá trình công tác chưa chọn được chức vụ khi chuyển đổi.

```
Chuẩn hóa chức vụ cũ
Những dòng Quá trình công tác chưa chọn được chức vụ từ danh mục. Gán chức vụ để rà soát tính được kinh nghiệm.
( • Theo ghi cũ ) ( Theo dòng )                                  [🔍 Tìm ghi cũ…]
┌ Ghi cũ (văn bản gốc)       │ Số dòng │ Số người │ Thao tác                    ┐
│ Trưởng khoa Nội            │ 12      │ 9        │ [Gán chức vụ…]*  Xem dòng   │
│  Biến thể: trưởng  khoa nội · Trưởng khoa nội                                  │
│ (không có ghi cũ)          │ 3       │ 3        │ [Gán chức vụ…]*  Xem dòng   │
                                                  Hiển thị 1–50 / 12   ‹ 1 ›
```
(* chỉ ADMIN; USER không thấy nút gán.)

- Điều khiển chế độ: 2 nút radio dạng phân đoạn "Theo ghi cũ" (`view=text`, mặc định) / "Theo dòng" (`view=row`), lưu URL `?view=text|row`.
- **Chế độ "Theo ghi cũ"** (`GET /api/planning/work-history/pending?view=text&q=&page=&pageSize=` → `{data:[{text,sample[≤3],rowCount,employeeCount}],total,page,pageSize}`): cột Ghi cũ (`text`; rỗng → "(không có ghi cũ)" nghiêng), dòng phụ "Biến thể: …" khi `sample.length > 1` (các cách viết khác nhau của cùng chuỗi chuẩn hóa), Số dòng, Số người (`tabular-nums`, căn phải), Thao tác. Sắp theo số dòng giảm dần (do backend). Ô tìm lọc theo chuỗi (không dấu), debounce 300 ms.
  - **[Gán chức vụ…]** (ADMIN, secondary; không có primary vì là bảng) → modal "Gán chức vụ cho «Trưởng khoa Nội»":

```
Gán chức vụ cho «Trưởng khoa Nội»
Sẽ gán cho 12 dòng của 9 người.
Chức vụ *  [ Trưởng khoa — cấp 3  ▾ ]       ← PositionCombobox mode="all"
⚠ Thao tác ghi thẳng vào hồ sơ của 9 người và có ghi nhật ký. Văn bản gốc vẫn được giữ ở "Chức vụ (ghi cũ)" để đối chiếu.
(khi chọn "Không": ⓘ Chọn "Không" nghĩa là những dòng này không giữ chức vụ nào.)
                                              [Hủy]   [Gán cho 12 dòng]*
```

  - `POST /api/planning/work-history/bulk-assign {text, positionId, expectedCount}` (`text` là **chuỗi đại diện** của dòng, `expectedCount = rowCount` đã hiển thị) → 200 `{updated}` → đóng modal, toast "Đã gán «Trưởng khoa» cho 12 dòng.", làm mới danh sách, huy hiệu sidebar, cache hồ sơ/bản ghi.
  - Nút xác nhận nêu **số dòng** ("Gán cho 12 dòng"), tắt khi chưa chọn chức vụ; đang gửi "Đang gán…".
  - **409 `PENDING_COUNT_MISMATCH`** "Dữ liệu đã thay đổi, vui lòng tải lại danh sách": đóng modal, **tải lại danh sách**, toast vàng "Dữ liệu vừa thay đổi (còn lại N dòng). Danh sách đã được tải lại — hãy kiểm tra rồi gán lại." (N từ `details.actualCount`).
  - 400 `positionId` "Chọn một chức vụ đang hoạt động" dưới ô; 403 toast; 503 giữ modal + Thử lại.
- **Chế độ "Theo dòng"** (`view=row&text=<chuỗi>&departmentId=&q=&page=`): đầu bảng có Combobox **"Ghi cũ *"** (nguồn: danh sách nhóm của chế độ trên; gồm "(không có ghi cũ)" → `text=""`), `DepartmentCombobox` "Khoa/phòng", ô "Tìm theo Mã CBVC/họ tên". Chưa chọn ghi cũ → EmptyState "Chọn một chuỗi ghi cũ để xem từng dòng" (hoặc đi từ nút "Xem dòng" thì chọn sẵn). Bảng `{recordId,employeeId,staffCode,fullName,departmentId,legacyText,fromDate,toDate}`: Mã CBVC (mono, link hồ sơ), Họ tên, Ghi cũ, Từ ngày, Đến ngày (dd/MM/yyyy, trống "—"), **"Mở hồ sơ"** → `/employees/:employeeId/edit?tab=qua_trinh_cong_tac&recordId=<recordId>` (thẻ mới, `rel="noopener"`, nhãn rõ "Mở hồ sơ (thẻ mới)") để USER/ADMIN sửa từng dòng.
- **Trạng thái**
  - *Đang tải:* skeleton 8 hàng; đổi tìm kiếm giữ bảng cũ mờ.
  - *Rỗng — đã chuẩn hóa xong* (`total = 0`, chưa tìm): EmptyState tích xanh "Đã chuẩn hóa xong" + "Không còn dòng Quá trình công tác nào thiếu chức vụ." + (ADMIN) dòng gợi ý "Bạn có thể xóa trường "Chức vụ (ghi cũ)" ở Chức năng › Quá trình công tác." với liên kết `/admin/functions`.
  - *Rỗng khi tìm:* "Không có ghi cũ phù hợp" + [Xóa tìm kiếm].
  - *409 chưa chuyển đổi* ("Chưa có trường "Chức vụ (ghi cũ)": dữ liệu Quá trình công tác chưa được chuyển đổi" / "Không còn chức năng "Quá trình công tác""): EmptyState "Chưa có dữ liệu cần chuẩn hóa" + giải thích + (ADMIN) liên kết "Xem trạng thái chuyển đổi" → `/admin/system`.
  - *Lỗi:* ErrorState + Thử lại.
  - *Thành công:* toast sau gán.
  - *Không quyền:* USER xem được, **không** thấy "Gán chức vụ…" (thay bằng chú thích đầu bảng "Chỉ quản trị viên được gán hàng loạt. Bạn có thể mở từng dòng để sửa."); 403 → toast.
- **Bàn phím/A11y:** phân đoạn là `radiogroup`; nút thao tác trong hàng có `aria-label="Gán chức vụ cho Trưởng khoa Nội"`; modal focus vào Combobox; thông báo xác nhận số dòng nằm trong nội dung modal (đọc được).
- **Responsive:** < 1024 bảng cuộn ngang, cột Ghi cũ dính trái; < 640 mỗi hàng thành thẻ (ghi cũ, số dòng/người, nút gán full-width).

### 15.15 Chung cho mọi màn hình mục 15

- **Cổng ghi (5.4):** mọi thao tác ghi (POST/PUT/PATCH/DELETE) có thể nhận 503; giữ dữ liệu form, toast + nút "Thử lại"; các GET (rà soát, danh sách) vẫn chạy.
- **Màu không đủ:** mọi chip trạng thái ở mục này có icon + chữ; `RankBadge` luôn "Cấp N".
- **Không quá 1 nút primary mỗi vùng:** đầu trang `/planning` = [+ Thêm quy hoạch]; `/library` = [Tải tệp lên]; `/appointment/review` = [Rà soát] (Xuất Excel secondary); `/planning/pending` = không có (nút gán ở hàng là secondary; modal có primary riêng); mỗi thẻ ở tab Nguồn tiêu chí và panel tiêu chuẩn = 1 primary.
- **Phím tắt:** Ctrl+S lưu trong modal/panel có form; Esc đóng modal.
- **Giờ & ngày:** dd/MM/yyyy; năm quy hoạch hiển thị số nguyên, không dấu phân cách nghìn (2025, không 2.025).

### 15.16 Microcopy mục 15 (bổ sung vào mục 11)

| Ngữ cảnh | Văn bản |
|----------|---------|
| Nút | + Thêm quy hoạch · Lưu tiêu chuẩn · Hủy thay đổi · Lưu nguồn <tên> · Rà soát · Xuất Excel · Tải tệp lên · Tải lên và chọn · Chọn tệp · Chọn tệp từ thư viện… · Đổi tệp · Gỡ tệp · Gán chức vụ… · Gán cho N dòng · Xem dòng · Mở hồ sơ (thẻ mới) · Đổi tên · Tải xuống |
| Tab | Chọn từ thư viện · Tải tệp mới · Đạt tiêu chuẩn (n) · Chưa đạt tiêu chuẩn (n) · Tiêu chuẩn chức vụ · Nguồn tiêu chí · Quy hoạch (n/3) |
| Trạng thái tiêu chí | Đạt · Không đạt · Thiếu dữ liệu · Không yêu cầu |
| Kết luận | Đủ tiêu chuẩn · Chưa đạt · Chưa đủ dữ liệu |
| Nhiệm kỳ | Còn hiệu lực · Hết nhiệm kỳ |
| Đủ 3 quy hoạch | Đã đủ 3 chức vụ quy hoạch. Sửa một mục để đổi, hoặc nhờ quản trị viên xóa bớt. |
| Trùng quy hoạch | Nhân sự đã có quy hoạch cùng chức vụ và khoa/phòng này |
| Nhiệm kỳ sai | Năm kết thúc phải từ năm bắt đầu trở đi · Nhiệm kỳ quy hoạch tối đa 10 năm |
| Chức vụ không cấp | Chức vụ chưa có cấp bậc, không dùng để quy hoạch |
| Nghỉ việc | Nhân sự đã nghỉ việc, không thể thêm hoặc sửa quy hoạch. |
| Tệp trùng | Tệp này đã có trong thư viện, không tải thêm bản sao. |
| Tệp sai loại | Chỉ nhận tệp PDF, DOC, DOCX, XLS, XLSX, JPG, PNG |
| Tệp đang dùng | Tệp đang được N mục quy hoạch sử dụng, không thể xóa |
| Mục hệ thống | Mục hệ thống, không xóa được · Mục hệ thống, không ẩn được · Mục "Không" không có cấp bậc |
| Thiếu nguồn | Chưa chọn nguồn dữ liệu — cấu hình ở tab Nguồn tiêu chí. |
| Chưa khai báo tiêu chuẩn | Chức vụ này chưa khai báo tiêu chuẩn: mọi tiêu chí hiển thị "Không yêu cầu". |
| Dòng chờ | N dòng Quá trình công tác chưa chọn chức vụ nên chưa được tính. |
| Gán lệch số | Dữ liệu vừa thay đổi (còn lại N dòng). Danh sách đã được tải lại — hãy kiểm tra rồi gán lại. |
| Chuẩn hóa xong | Đã chuẩn hóa xong. Không còn dòng Quá trình công tác nào thiếu chức vụ. |
| Chưa chuyển đổi | Chưa có dữ liệu cần chuẩn hóa: Quá trình công tác chưa được chuyển đổi. |
| Rà soát rỗng | Chưa có ai quy hoạch chức vụ này tại khoa/phòng này hoặc cấp tương đương ở nơi khác |
| Chưa rà soát | Chọn chức vụ và khoa/phòng rồi bấm Rà soát |
| Cấp bậc hint | Cấp 1 thấp nhất. Ví dụ: Điều dưỡng trưởng = 1, Phó trưởng khoa = 2, Trưởng khoa = 3. |

### 15.17 Ánh xạ endpoint → màn hình (nguồn: mã backend đã merge)

| Màn hình | Endpoint | Quyền | Trường/ghi chú chính | Lỗi cần xử lý |
|----------|----------|-------|----------------------|---------------|
| 15.5 FieldModal, FieldInput | `POST/PATCH /api/functions/:id/fields…` (`type:"lookup"`, `options.lookupType`); `GET /api/lookups/types`; `GET /api/lookups/:type?active=&includeDeleted=`; `GET/POST/PATCH /api/employees/:id/records…` | ADMIN (thiết kế); mọi (nhập) | giá trị = id mục; hiển thị tên | 400 theo `key`/`options.lookupType`; 409 `FIELD_TYPE_LOCKED` |
| 15.6 Danh mục Chức vụ | `GET/POST/PATCH /api/lookups/POSITION[/:id]` | đọc mọi; ghi ADMIN | `rankLevel` (1–20\|null), `isSystem`; `DELETE` qua `POST /api/delete-requests` | 400 `rankLevel`; 409 "Mục hệ thống…" |
| 15.7 `/admin/system` | `GET /api/planning/conversions`; `GET /api/planning/work-history/pending?view=text&pageSize=1` | ADMIN | `{name,status,details,createdAt,updatedAt}`; `total` | 409 (chưa chuyển đổi) |
| 15.8a Tiêu chuẩn | `GET /api/position-standards`; `GET/PUT /api/position-standards/:positionId` | đọc mọi; ghi ADMIN | DTO `{positionId,code,name,rankLevel,isActive,configured,minProItemId,minPoliticalItemId,certMode(NONE\|ANY\|SPECIFIC),certItemIds,requireLowerExperience,minLowerYears,note,version,updatedAt}` | 400 theo trường; 409 `POSITION_NO_RANK`, `VERSION_CONFLICT` |
| 15.8b Nguồn | `GET /api/planning/criteria-sources[/:criterion]`; `PUT /api/planning/criteria-sources/PRO\|POLITICAL\|MGMT_CERT {functionId,fieldId,ranks[{catalogItemId,rankValue}]}`; `PUT …/EXPERIENCE {functionId,fieldMap{fromFieldId,toFieldId,positionFieldId,typeFieldId?,excludedTypeItemIds[]}}`; `GET /api/functions` | đọc mọi; ghi ADMIN | nguồn chưa đặt trả `functionId:null` | 400 theo `fieldId`/`ranks`/`fieldMap.*`; 404 tiêu chí lạ; 409 khi xóa chức năng/trường nguồn |
| 15.9 Tab Quy hoạch | `GET/POST /api/employees/:id/planning-entries`; `PATCH …/:entryId`; xóa: `POST /api/delete-requests {entity:"planningEntry"}` + `DELETE /api/planning-entries/:id` | mọi; xóa ADMIN | DTO ở 15.11; PATCH bắt buộc `version` | 400 `positionId/departmentId/termStartYear/termEndYear/libraryFileId/employeeId`; 404; 409 `PLANNING_LIMIT`, `PLANNING_DUPLICATE`, `VERSION_CONFLICT` |
| 15.10 Thư viện, LibraryPicker | `GET /api/library?q&page&pageSize`; `POST /api/library` (multipart `file`; 201 `{id,duplicate:false}` / 200 `{id,duplicate:true}`); `GET /api/library/:id/download`; `PATCH /api/library/:id {displayName\|null,version}`; xóa: `delete-requests {entity:"libraryFile"}` + `DELETE /api/library/:id` | mọi; đổi tên/xóa ADMIN | tên hiển thị = `displayName ?? originalName` | 400 sai loại/chữ ký/cỡ/rỗng; 404; 409 `VERSION_CONFLICT`, tệp đang dùng |
| 15.11 `/planning` | `GET /api/planning-entries?positionId&departmentId&unitId&q&activeOnly&page&pageSize`; `GET /api/employees/by-code/:staffCode`; `GET /api/employees/:id/planning-entries`; `GET /api/departments?unitId=&active=true`; `GET /api/units` | mọi | `activeOnly=true` mặc định | 404 mã CBVC |
| 15.12 Tab QTCT | `GET /api/employees/:id/records?functionId=` | mọi | `chuc_vu` trống = dòng chờ | 400 `chuc_vu` bắt buộc |
| 15.13 Rà soát | `GET /api/appointment/review?positionId&departmentId&includeExpired&includeLeft`; `GET /api/appointment/review/export?…` | mọi | `criteria[].status = PASS\|FAIL\|NO_DATA\|NOT_REQUIRED`, `overall`, `warnings{pendingRows,invalidRows}`, `standardConfigured` | 400; 404; 409 `POSITION_NO_RANK` |
| 15.14 Chuẩn hóa | `GET /api/planning/work-history/pending?view=text\|row&text&departmentId&q&page&pageSize`; `POST /api/planning/work-history/bulk-assign {text,positionId,expectedCount}` | xem mọi; gán ADMIN | `{updated}` | 400 `positionId`; 409 `PENDING_COUNT_MISMATCH` (`details.actualCount`) và 409 chưa chuyển đổi; 503 |

### 15.18 Điểm mở (cần planner/coder xác nhận)

1. **M1 — Huy hiệu số dòng chờ:** `pending?view=text` chỉ trả `total` = số **chuỗi**, không có tổng số dòng/số người. Spec dùng số chuỗi. Đề xuất backend thêm `summary:{rowCount, employeeCount}` vào response `view=text` để hiển thị "12 dòng của 9 người".
2. **M2 — `details` của `data_conversions`:** tên khóa thống kê (khớp / gán "Không" / chờ / tổng) chưa cố định ngoài `legacyFieldKey` và lý do; spec hiển thị cặp khóa–giá trị với nhãn cho khóa đã biết. Coder đối chiếu `qtct-chuc-vu.ts` rồi chốt nhãn.
3. **M3 — Tệp trùng:** `POST /api/library` trả `{id,duplicate}` không kèm tên; `GET /api/library/:id` không có. Muốn hiện tên tệp có sẵn phải tìm trong danh sách. Đề xuất trả thêm `name` hoặc thêm endpoint đọc 1 tệp.
4. **M4 — `GET /api/lookups/:type?includeDeleted=true`:** spec dựa vào tham số này để tra tên mục đã xóa khi hiển thị trường `lookup`; cần xác nhận `listFilterSchema` hỗ trợ cho mọi loại (đã thấy ở `departments`).
5. **M5 — Tên mục trong tiêu chuẩn:** DTO `PositionStandardDto` chỉ có id mục; giao diện tra tên từ `GET /api/functions` (catalogs). Nếu `GET /api/functions` không trả mục đã ẩn thì ô tiêu chuẩn có thể không hiện tên — xem xét thêm tên vào DTO.
6. **[ĐÃ ĐÓNG — xem 16.3]** **M6 — Nguồn "Chứng chỉ quản lý":** backend bắt `rankValue` 1–20 cho mọi nguồn danh mục. Thiết kế dùng checkbox "Dùng cho tiêu chuẩn" và gửi `rankValue: 1`. Nếu planner muốn xếp bậc chứng chỉ thật thì đổi sang ô số.
7. **M7 — `confirmText` là số id** cho `libraryFile` và `planningEntry` (backend); người dùng phải gõ lại số id. Đề xuất đổi sang chuỗi dễ nhớ (tên tệp rút gọn / "XOA").
8. **M8 — Danh sách quy hoạch toàn đơn vị:** DTO có `unitId` nhưng không có tên đơn vị và không có khoa/phòng hiện tại của nhân sự; không có tham số sắp xếp. Spec không hiển thị hai thông tin đó; cần xác nhận chấp nhận được.
9. **M9 — `warnings.pendingRows/invalidRows`:** là tổng trên mọi ứng viên được xét (kể cả người nhóm 2 không hiện ở tab 2), không theo từng người; banner ghi chú "chỉ tính những người trong kết quả". Số theo từng người nằm trong `criteria[].reason`.
10. **M10 — Gán hàng loạt với "Không":** backend cho phép gán `positionId` = "Không". Spec cho chọn kèm cảnh báo; xác nhận có muốn chặn không (rủi ro biến "chưa biết" thành "không giữ chức vụ").
11. **M11 — Đường dẫn sâu:** `?tab=` và `&recordId=` ở 15.12 là yêu cầu giao diện mới (frontend QH-F05/F09), chưa có trong mục 8.4/8.6.
12. **M12 — `activeOnly` mặc định bật** ở `/planning`: chọn theo thói quen "xem ai đang còn quy hoạch"; planner có thể đổi mặc định.
13. **M13 — Ràng buộc tiêu chí "kinh nghiệm" khi chức vụ ở cấp thấp nhất:** spec ẩn/khóa Switch vì không có cấp liền kề (tính phía client); backend trả `NOT_REQUIRED`. Nên kiểm tra khớp.
14. **M14 — Tooling:** phần này đang ở `docs/UI-SPEC-v1.1-QUY-HOACH.md` vì agent thiết kế không có công cụ sửa/nối vào tệp lớn; điều phối cần nối vào cuối `docs/UI-SPEC.md` và áp dụng bảng 15.2.

---

## 16. Chỉnh sửa đợt 2 (2026-12-04) — CS-U01

> Nguồn: `docs/PLAN-QUY-HOACH.md` mục 9 (CS-US1..US3, CS-Q1..Q5). Phục vụ CS-F01..F05. **Mục này THAY THẾ** các chỗ nêu ở 16.6; khi mâu thuẫn, theo mục 16. Dùng lại component sẵn có (Combobox, Checkbox, Banner, ConfirmDeleteDialog, Chip, Toast, EmptyState); không thêm thư viện.
> Mặc định cho câu hỏi mở (chờ Thuyen xác nhận, UI không phụ thuộc): Q1 liệt kê mọi mục chưa xóa của danh mục nguồn MGMT_CERT; Q2 một chứng chỉ chỉ ở 1 nhóm; Q3 "Thư viện tệp" và "Chuẩn hóa chức vụ cũ" ở cuối phân hệ 2; Q4 "Tiêu chuẩn chức vụ" vẫn chỉ ADMIN; Q5 hộp xóa vĩnh viễn nêu dữ liệu còn trong bản sao lưu cũ.

### 16.1 Luồng
- ADMIN: Tiêu chuẩn chức vụ → chọn chức vụ → tick nhóm chứng chỉ → chọn 1–3 mục mỗi nhóm → Lưu.
- ADMIN: Thùng rác → [Xóa vĩnh viễn] → hộp 1 (cảnh báo + tác động) → hộp 2 (gõ lại mã) → xóa → toast.

### 16.2 Form "Chứng chỉ quản lý" (thay 15.8a mục 3) — `StandardForm`

```
Chứng chỉ quản lý                                   (fieldset + legend; 2 checkbox ĐỘC LẬP)
 ☑ Có 1 trong các chứng chỉ sau            (certAnyItemIds, nhóm "ANY")
     Chứng chỉ 1 *  [ QLNN chuyên viên chính   ▾ ]
     Chứng chỉ 2    [ Chọn chứng chỉ…          ▾ ✕]
     Chứng chỉ 3    [ Chọn chứng chỉ…          ▾ ✕]
 ☑ Phải có đủ các chứng chỉ sau            (certAllItemIds, nhóm "ALL")
     Chứng chỉ 1 *  [ Quản lý bệnh viện        ▾ ]
     Chứng chỉ 2    [ Chọn chứng chỉ…          ▾ ✕]
     Chứng chỉ 3    [ Chọn chứng chỉ…          ▾ ✕]
 (không tick ô nào = "Không yêu cầu chứng chỉ")
```

- **Hai checkbox** bật cùng lúc được. Tick → hiện đúng **3 Combobox** của nhóm (ô 1 bắt buộc, ô 2–3 tùy chọn, clearable). Bỏ tick → ẩn ô và **xóa lựa chọn** của nhóm (nếu nhóm đã có chọn thì không hỏi lại; có `UnsavedChangesGuard` bao form). Không còn radio, không còn danh sách checkbox chứng chỉ, không còn `certMode`.
- **Không trùng:** mục đã chọn ở một ô bị loại khỏi danh sách của 5 ô còn lại (cả trong nhóm và giữa 2 nhóm). Bỏ chọn thì mục trở lại danh sách.
- **Danh sách mục:** mọi mục chưa xóa của danh mục nguồn MGMT_CERT, sắp theo tên, **không cần bậc và không hiện "bậc N"**. Mục đã ẩn chỉ hiện nếu đang có sẵn trong tiêu chuẩn này, kèm "(đã ẩn)". ⚠ **[LỖI THỜI — Đợt 2b, mục 17]**
- Chú thích dưới legend: "Đạt khi thỏa cả hai nhóm đã bật: có ít nhất 1 chứng chỉ ở nhóm 'Có 1 trong…' và có đủ mọi chứng chỉ ở nhóm 'Phải có đủ…'."

**Trạng thái của nhóm (mỗi nhóm độc lập)**

| Trạng thái | Hiển thị |
|-----------|----------|
| Bình thường | Như wireframe |
| Tải nguồn | Combobox skeleton + `aria-busy` |
| **Rỗng — chưa đặt nguồn** | Vẫn tick được; 3 ô `disabled`; banner vàng trong nhóm: "Chưa chọn nguồn Chứng chỉ quản lý." + link **[Cấu hình nguồn]** → `?tab=sources` | ⚠ **[LỖI THỜI — Đợt 2b, mục 17]**
| **Rỗng — danh mục không có mục** | Như trên, banner: "Danh mục chứng chỉ chưa có mục nào." + link **[Mở chức năng]** (thiết kế chức năng chứa trường nguồn). Không bao giờ hiện nhóm trống không lời |
| **Lỗi chưa chọn** (tick mà ô 1 trống, bấm Lưu) | Viền `danger` ô 1 + dòng chữ dưới nhóm có icon: "Chọn ít nhất 1 chứng chỉ"; **không gửi request**; focus về ô 1 |
| **Trùng** (400 `certAnyItemIds`/`certAllItemIds`) | Dưới nhóm: "Mỗi chứng chỉ chỉ chọn một lần, và không chọn ở cả hai nhóm". Bình thường không xảy ra vì UI đã loại mục trùng; chỉ hiện khi dữ liệu đổi giữa chừng |
| **Hơn 3 mục (dữ liệu cũ, migration giữ đủ)** | Hiện đủ N ô (N > 3) có dữ liệu; lỗi dưới nhóm: "Tối đa 3 chứng chỉ" và chặn Lưu cho đến khi ADMIN bớt còn ≤ 3. Không tự cắt |
| Mục không còn hợp lệ (400: ngoài danh mục/đã xóa) | Dưới nhóm: "Chứng chỉ không còn trong danh mục nguồn, hãy chọn lại" + ô đó đánh dấu lỗi |
| 409 `VERSION_CONFLICT` / 403 / 503 | Như 15.8a |

- Thành công: toast "Đã lưu tiêu chuẩn chức vụ <tên>". Một vùng một nút primary: **[Lưu tiêu chuẩn]** (không đổi).
- Ô tiêu chí "Trình độ chuyên môn" và "Lý luận chính trị" giữ nguyên (vẫn chỉ liệt kê mục đã xếp bậc).
- A11y: mỗi nhóm là `<fieldset>` lồng trong fieldset chứng chỉ, mỗi Combobox có `<label>` ("Chứng chỉ 1 – nhóm Có 1 trong các chứng chỉ"), lỗi nối `aria-describedby`, `aria-invalid`. Lỗi có icon + chữ (không chỉ màu).
- Responsive: ≥ 640 ba ô xếp dọc rộng 100% panel (không xếp ngang để tên dài không bị cắt); < 640 giống nhưng nút Lưu dính đáy (như 15.8a).
- Ánh xạ lỗi 15.8a dòng `certItemIds` được thay bằng 2 dòng `certAnyItemIds`/`certAllItemIds` với câu chữ ở bảng trên. Body PUT: `{minProItemId, minPoliticalItemId, certAnyItemIds, certAllItemIds, requireLowerExperience, minLowerYears, note, version}`.

### 16.3 Thẻ nguồn "Chứng chỉ quản lý" (thay 15.8b, đóng M6) ⚠ **[LỖI THỜI — Đợt 2b, mục 10]**
- Thẻ MGMT_CERT chỉ còn: Combobox **Chức năng**, Combobox **Trường** (trường danh mục), nút [Lưu nguồn Chứng chỉ quản lý]. **Bỏ** bảng bậc và cột/checkbox "Dùng cho tiêu chuẩn"; thay bằng dòng xem trước chỉ đọc: "Danh mục có N mục — tất cả dùng được làm yêu cầu chứng chỉ." (N = số mục chưa xóa).
- Không gửi `ranks`. Hộp xác nhận "Đổi nguồn…" của 15.8b giữ, chỉ cho thẻ PRO/POLITICAL.
- **409 `SOURCE_IN_USE`** (đổi trường khi tiêu chuẩn đang chọn chứng chỉ của danh mục cũ): khối lỗi đỏ trên thẻ, giữ nguyên giá trị đang chọn cũ: "Chưa đổi được: <K> chức vụ đang dùng chứng chỉ của nguồn hiện tại. Hãy bỏ chứng chỉ khỏi các tiêu chuẩn đó trước." + link **[Mở Tiêu chuẩn chức vụ]**. K lấy từ `message` backend (hiển thị nguyên văn nếu có).

### 16.4 Sidebar 3 phân hệ (thay 4.2 và 15.3) ⚠ **[LỖI THỜI — Đợt 2b, mục 10]**

```
QUẢN LÝ THÔNG TIN NHÂN SỰ            ← tiêu đề phân hệ (không phải liên kết)
  Danh sách nhân sự        /employees
  Nhập nhân sự từ Excel    /import
  Thống kê                 /stats
QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ
  Thêm chức vụ quy hoạch   /planning
  Tiêu chuẩn chức vụ       /admin/position-standards      (chỉ ADMIN)
  Rà soát tiêu chuẩn       /appointment/review
  Thư viện tệp             /library
  Chuẩn hóa chức vụ cũ [12]/planning/pending               (chỉ khi còn dòng chờ)
QUẢN TRỊ PHẦN MỀM                                         (chỉ ADMIN)
  Chức năng · Danh mục · Tài khoản · Nhật ký · Thùng rác · Hệ thống
```

| Vai trò | Thấy |
|---------|------|
| ADMIN | Cả 3 phân hệ; phân hệ 2 đủ 5 mục (mục 5 theo điều kiện chờ); phân hệ 3 đủ 6 mục |
| USER | Phân hệ 1 và 2 (không có "Tiêu chuẩn chức vụ"); **không** có tiêu đề phân hệ 3. Mở thẳng `/admin/*` → `/403` |

- Tiêu đề phân hệ: chữ hoa, `text-xs`, màu chữ phụ (≥ 4.5:1), là `<h2>`/`role="group"` có `aria-labelledby`; ngăn cách bằng đường kẻ. Route **không đổi**. Mục "Thêm chức vụ quy hoạch" có icon `ListChecks` như "Quy hoạch" cũ.
- Mục đang mở: `aria-current="page"`; khớp tiền tố, riêng `/planning` **không sáng** khi ở `/planning/pending`.
- Chip số của "Chuẩn hóa chức vụ cũ" và quy tắc ẩn khi 0/409 giữ như 15.3. Sidebar thu gọn 64px và ngăn kéo < 1024: giữ thứ tự 3 phân hệ, thu gọn chỉ hiện icon + đường kẻ giữa phân hệ.
- Trang `/planning`: dòng mô tả "Mỗi nhân sự tối đa 3 chức vụ quy hoạch." Tiêu đề trang đổi thành "Thêm chức vụ quy hoạch" (route/`document.title` thêm: "Thêm chức vụ quy hoạch — HR Manager").
- Trạng thái: sidebar không có trạng thái tải riêng; khi `role` chưa biết thì chưa render phân hệ 2–3 (tránh nhấp nháy).

### 16.5 Thùng rác — "Xóa vĩnh viễn" (thay phần cuối 8.15; chỉ ADMIN)

```
Loại        │ Tên/nhãn              │ Xóa lúc    │ Xóa bởi │ Hành động
Hồ sơ       │ CB001 — Nguyễn Văn A  │ 04/12/2026 │ admin   │ [Khôi phục]  [🗑 Xóa vĩnh viễn]
                                                              secondary     danger (đỏ)
Ghi chú cuối trang: "Mục trong Thùng rác được giữ lại để khôi phục, cho đến khi ADMIN xóa vĩnh viễn."
```

- Mỗi dòng: **[Khôi phục]** (secondary) cạnh **[Xóa vĩnh viễn]** `variant="danger"`, có icon `Trash2` + chữ (không chỉ dựa vào màu), `aria-label="Xóa vĩnh viễn <tên>"`. Trên dòng chỉ có 1 hành động nguy hiểm; không có nút primary, không có "Dọn sạch thùng rác"/xóa hàng loạt. Thêm 2 loại vào bộ lọc: "Tệp thư viện", "Mục quy hoạch" (đã có ở 15.2) — mọi 11 loại đều có nút.
- **Hộp 1 — "Xóa vĩnh viễn '<tên>'?"** (dùng `ConfirmDeleteDialog` chế độ `purge`, 5.6): `POST /api/trash/:entity/:id/purge-request` → `{token, confirmText, impact}`. Icon cảnh báo **đỏ**. Nội dung:
  - "Tác động: <impact>" (vd "Xóa kèm 1.250 bản ghi chức năng và 3 tệp đính kèm").
  - Khối cảnh báo đỏ: "**Không thể hoàn tác.** Mục sẽ bị xóa hẳn khỏi hệ thống. Dữ liệu chỉ còn trong các bản sao lưu cũ." (CS-Q5)
  - [Hủy] (secondary) · [Tiếp tục] (secondary-danger, không dùng primary xanh).
- **Hộp 2 — "Xác nhận xóa vĩnh viễn":** "Gõ lại `<confirmText>` để xác nhận." (confirmText đúng như xóa mềm: Mã CBVC, mã chức năng, key…; số id cho `libraryFile`/`planningEntry`), ô "Nhập lại để xác nhận" (cho dán), đếm ngược token 5 phút. [Hủy] · **[Xóa vĩnh viễn]** `danger`, `disabled` đến khi khớp CHÍNH XÁC (phân biệt hoa/thường). Esc = hủy, focus bẫy, mở hộp 2 focus vào ô nhập.
- Gọi `DELETE /api/trash/:entity/:id {confirmToken, confirmText}` → 200 `{id, purged:true}` → đóng hộp, dòng biến mất, toast "Đã xóa vĩnh viễn <tên>".
- **Lỗi:**

| Phản hồi | Hiển thị |
|----------|----------|
| 400 (token sai/hết hạn/đã dùng, gõ sai) | Trong hộp 2: "Phiên xác nhận đã hết hạn hoặc không hợp lệ. Hãy đóng và thực hiện lại." + [Làm lại từ đầu]. Token xóa mềm không dùng được |
| **409 chặn xóa** (còn dữ liệu tham chiếu, kể cả trong thùng rác) | Ở **hộp 1** (hoặc hộp 2 nếu phát sinh lúc xóa): `message` backend nguyên văn, vd "Mục danh mục đang được 12 bản ghi dùng." + dòng "Không có gì bị xóa." Ẩn [Tiếp tục] / [Xóa vĩnh viễn], chỉ còn [Đóng] |
| 404 | Toast "Mục không còn trong Thùng rác", làm mới danh sách, đóng hộp |
| 403 / thiếu CSRF | Toast quyền (5.2); USER không thấy nút, mở `/admin/trash` → `/403` |
| 503 (cổng ghi đóng) | Giữ hộp 2 mở, banner + nút [Thử lại] (5.4) |

- Trạng thái Thùng rác: tải = skeleton bảng; rỗng = "Thùng rác trống"; lỗi = ErrorState + Thử lại; thành công = toast; không quyền = `/403`. Nút trong lúc gọi API: `disabled` + "Đang kiểm tra…"/"Đang xóa…".
- Responsive: bảng cuộn ngang; < 640 hai nút xếp dọc, nút "Xóa vĩnh viễn" rộng 100%, tách khỏi "Khôi phục" ≥ 8px để tránh bấm nhầm. Hộp thoại toàn màn hình < 640.
- Nhật ký (`/admin/audit`): bộ lọc hành động thêm "Xóa vĩnh viễn" (`PURGE`); chip nhãn "Xóa vĩnh viễn" màu `danger` có chữ.

### 16.6 Chỗ cũ bị thay (để coder không theo nhầm)
| Chỗ cũ | Xử lý |
|--------|-------|
| 4.2 và 15.3 sidebar (nhóm "QUY HOẠCH – BỔ NHIỆM", "QUẢN TRỊ (ADMIN)", "Tiêu chuẩn chức vụ" trong QUẢN TRỊ) | Theo 16.4 |
| 8.15 "Không có xóa cứng ở giai đoạn 1" + ghi chú cuối trang | Theo 16.5 |
| 15.8a mục 3 (3 radio NONE/ANY/SPECIFIC, `certMode`, `certItemIds`), bảng lỗi `certItemIds`, body PUT | Theo 16.2 |
| 15.8b thẻ MGMT_CERT (checkbox "Dùng cho tiêu chuẩn", `rankValue: 1`) và M6 | Theo 16.3; M6 đóng |
| 5.6 chỉ đúng cho **xóa mềm** (nhãn "Xóa khỏi danh sách"); xóa vĩnh viễn dùng nhãn "Xóa vĩnh viễn" | Theo 16.5 |

### 16.7 Microcopy mới (bổ sung vào 11/15.16)
| Ngữ cảnh | Văn bản |
|----------|---------|
| Checkbox 1 / 2 | "Có 1 trong các chứng chỉ sau" / "Phải có đủ các chứng chỉ sau" |
| Nhãn ô | "Chứng chỉ 1" (bắt buộc *), "Chứng chỉ 2", "Chứng chỉ 3"; placeholder "Chọn chứng chỉ…" |
| Chưa chọn | "Chọn ít nhất 1 chứng chỉ" |
| Quá 3 | "Tối đa 3 chứng chỉ" |
| Trùng | "Mỗi chứng chỉ chỉ chọn một lần, và không chọn ở cả hai nhóm" |
| Chưa đặt nguồn / danh mục rỗng | "Chưa chọn nguồn Chứng chỉ quản lý." [Cấu hình nguồn] / "Danh mục chứng chỉ chưa có mục nào." [Mở chức năng] |
| `SOURCE_IN_USE` | "Chưa đổi được: <K> chức vụ đang dùng chứng chỉ của nguồn hiện tại. Hãy bỏ chứng chỉ khỏi các tiêu chuẩn đó trước." |
| Xem trước nguồn | "Danh mục có N mục — tất cả dùng được làm yêu cầu chứng chỉ." |
| Nút / tiêu đề | "Xóa vĩnh viễn"; hộp 1 "Xóa vĩnh viễn '<tên>'?"; hộp 2 "Xác nhận xóa vĩnh viễn" |
| Cảnh báo | "Không thể hoàn tác. Mục sẽ bị xóa hẳn khỏi hệ thống. Dữ liệu chỉ còn trong các bản sao lưu cũ." |
| Toast | "Đã xóa vĩnh viễn <tên>" |
| 409 chặn | `message` backend + "Không có gì bị xóa." |
| Menu | Tiêu đề: "QUẢN LÝ THÔNG TIN NHÂN SỰ", "QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ", "QUẢN TRỊ PHẦN MỀM"; mục: "Danh sách nhân sự", "Nhập nhân sự từ Excel", "Thêm chức vụ quy hoạch", "Tiêu chuẩn chức vụ", "Rà soát tiêu chuẩn" |
| Lý do rà soát (từ backend, hiển thị nguyên văn) | "Thiếu 1 trong các chứng chỉ: A, B; đang có: C, D" · "Thiếu chứng chỉ bắt buộc: D; đang có: A, C" |

---

## 17. Đợt 2b (2026-12-04) — bỏ nguồn Chứng chỉ quản lý, Thư viện tệp xuống Quản trị

> Nguồn: `docs/PLAN-QUY-HOACH.md` mục 10. **Mục này THAY THẾ** 16.3 (thẻ nguồn MGMT_CERT), 16.4 (vị trí "Thư viện tệp"), các dòng "Rỗng — chưa đặt nguồn" / "Danh sách mục" ở 16.2, và mọi chỗ nhắc tab "Nguồn tiêu chí" / link `?tab=sources`.

- **17.1 Form chứng chỉ (sửa 16.2).** Danh sách mục = mục chưa xóa của chức năng **"Chứng chỉ quản lý"** (không còn cấu hình nguồn). Trạng thái rỗng thay đổi: (a) chưa có chức năng → banner vàng trong nhóm `Chưa có chức năng "Chứng chỉ quản lý".` + link **[Tạo ở Chức năng]** → `/admin/functions`; (b) danh mục rỗng → `Danh mục chứng chỉ của chức năng "Chứng chỉ quản lý" chưa có mục nào.` + link **[Mở chức năng]** → `/admin/functions/<id>`. Các ô vẫn tick được nhưng bị khóa.
- **17.2 Thẻ MGMT_CERT bị bỏ (thay 16.3).** Không còn thẻ, không còn lỗi `SOURCE_IN_USE`.
- **17.3 Trang "Nguồn dữ liệu tiêu chí"** (`/admin/criteria-sources`, chỉ ADMIN, thay tab "Nguồn tiêu chí"): tiêu đề trang h1 "Nguồn dữ liệu tiêu chí"; 3 thẻ (Trình độ chuyên môn, Lý luận chính trị, Kinh nghiệm giữ chức vụ) giữ nguyên nội dung 15.8b; dòng mô tả nói rõ chứng chỉ quản lý lấy từ chức năng cùng tên. Trang "Tiêu chuẩn chức vụ" không còn tab; link "Nguồn tiêu chí" trong banner thiếu nguồn và hộp xóa 409 đổi thành "Nguồn dữ liệu tiêu chí"/"Mở Nguồn dữ liệu tiêu chí".
- **17.4 Sidebar (sửa 16.4).** Phân hệ 2 còn: Thêm chức vụ quy hoạch, Tiêu chuẩn chức vụ (ADMIN), Rà soát tiêu chuẩn, Chuẩn hóa chức vụ cũ (khi có dòng chờ). Phân hệ 3 (ADMIN): Chức năng, Danh mục, **Nguồn dữ liệu tiêu chí** (icon `Database`), **Thư viện tệp**, Tài khoản, Nhật ký, Thùng rác, Hệ thống. USER không thấy Thư viện tệp trong menu (route `/library` không đổi).


---

## 18. Đợt 3 (2026-12-04) — CS3-U01: 2 trình độ, chuyên ngành, nhóm khoa/phòng

> Nguồn: `docs/PLAN-QUY-HOACH.md` mục 11 (CS3-US1..US3, mặc định CS3-Q1..Q8). Phục vụ CS3-F01..F04. **Mục này THAY THẾ:** khối "Trình độ chuyên môn" ở 15.8a (ô `minProItemId` đơn); dòng "Trình độ chuyên môn" trong vùng "Tiêu chuẩn áp dụng" ở 15.13; trong 16.2/17.1 chỉ đổi body PUT và URL lưu (khối Chứng chỉ giữ nguyên, nay thuộc từng nhóm); danh sách chức vụ trái ở 15.8a thêm chip nhóm. Khi mâu thuẫn, theo mục 18. Dùng lại Combobox, Checkbox, Input, Chip, Banner, Modal, `ConfirmDeleteDialog`, `VersionConflictDialog`, `UnsavedChangesGuard`, `DepartmentCombobox`, Toast; chỉ thêm 1 thành phần mới `MultiCombobox`.

### 18.1 Luồng
- ADMIN: Tiêu chuẩn chức vụ → chọn chức vụ → (nhóm mặc định) sửa tiêu chí → Lưu. Cần tiêu chuẩn riêng: [+ Thêm nhóm khoa/phòng] → đặt tên, chọn khoa/phòng → sửa tiêu chí (đã sao chép từ nhóm mặc định) → Lưu.
- Trình độ: chọn PA1 → (tùy chọn) tick "Thêm trình độ thay thế" → chọn PA2 → chọn chuyên ngành mỗi PA → Lưu.
- Rà soát: Rà soát tiêu chuẩn → mở "Tiêu chuẩn áp dụng" → xem "Nhóm tiêu chuẩn: …" → ADMIN bấm "Sửa tiêu chuẩn" → vào đúng nhóm.

### 18.2 Panel chức vụ: nhóm khoa/phòng (`StandardGroups`, `GroupDepartmentsField`)

```
Danh sách chức vụ (trái)         Panel phải: Phó trưởng khoa  [Cấp 3]
┌────────────────────────┐       Nhóm tiêu chuẩn
│ Trưởng khoa  Đã khai báo│       [ Các khoa/phòng còn lại ][ Khối Cận lâm sàng (4) ][ + Thêm nhóm khoa/phòng ]
│ Phó trưởng khoa         │        ^ tab đang chọn                                      secondary, KHÔNG phải primary
│   Đã khai báo [+2 nhóm] │       ─────────────────────────────────────────────────────────────
│ Điều dưỡng trưởng       │       Tên nhóm *        [ Khối Cận lâm sàng              ]  (nhóm mặc định: chỉ đọc + chú thích)
│   Chưa khai báo         │       Khoa/phòng *      [ Chọn khoa/phòng…            ▾ ]  (MultiCombobox, chia theo đơn vị)
└────────────────────────┘        chip: [Khoa Xét nghiệm ✕] [Khoa CĐHA ✕] [Khoa Dược (đã ẩn) ✕]
                                  ─────────────────────────────────────────────────────────────
                                  1. Trình độ chuyên môn  (18.3)   2. Lý luận chính trị
                                  3. Chứng chỉ quản lý             4. Kinh nghiệm cấp liền kề   Ghi chú
                                  [Xóa nhóm] (danger, chỉ nhóm tự đặt)      [Hủy thay đổi] [Lưu tiêu chuẩn]
```

- **Tab nhóm** dùng `Tabs` có sẵn (`role=tablist`): tab đầu luôn là "Các khoa/phòng còn lại" (mặc định, có nhãn nhỏ "Mặc định", không xóa/đổi tên), sau đó nhóm tự đặt kèm số khoa/phòng "(N)". Quá 5 tab thì cuộn ngang. Nhóm đang chọn lưu trên URL `?positionId=&groupId=` (`default` cho nhóm mặc định); `groupId` lạ → về `default` + toast "Không tìm thấy nhóm".
- **Nhóm mặc định chưa lưu**: tab vẫn hiện, form trống, chú thích "Nhóm này áp dụng cho mọi khoa/phòng chưa thuộc nhóm nào. Chưa khai báo thì mọi tiêu chí là 'Không yêu cầu'." Nút [+ Thêm nhóm khoa/phòng] vẫn dùng được.
- **Danh sách chức vụ trái:** "Đã khai báo" khi nhóm mặc định đã lưu; thêm chip `+N nhóm` (màu trung tính, kèm chữ) khi có nhóm tự đặt. Chức vụ chưa có nhóm mặc định mà đã có nhóm tự đặt vẫn hiện "Chưa khai báo" + chip, kèm banner vàng ở panel: "Chưa khai báo nhóm 'Các khoa/phòng còn lại', nên các khoa/phòng ngoài nhóm tự đặt chưa được xét tiêu chuẩn."
- **Thêm nhóm:** bấm [+ Thêm nhóm khoa/phòng] → tab mới "Nhóm mới" (chưa lưu), tiêu chí **sao chép từ nhóm mặc định** (không có thì trống), focus vào "Tên nhóm". Có thay đổi chưa lưu → `UnsavedChangesGuard` hỏi trước khi đổi tab/chức vụ ("Bạn có thay đổi chưa lưu"). Tối đa 30 nhóm tự đặt: đạt 30 thì nút `disabled` + chú thích "Tối đa 30 nhóm cho mỗi chức vụ".
- **Chọn khoa/phòng** (`MultiCombobox` bọc `DepartmentCombobox`): tìm không dấu, nhóm theo đơn vị (tiêu đề nhóm không chọn được); tick từng khoa. Khoa thuộc **nhóm khác** bị `aria-disabled` kèm chú thích "thuộc nhóm Khối Lâm sàng" (không tự chuyển, CS3-Q5). Khoa đang ẩn/đã xóa mềm **đã có** trong nhóm: chip kèm "(đã ẩn)" / "(đã xóa)", bỏ được nhưng không thêm lại được; trong danh sách chọn không hiện khoa ẩn/xóa.
- **Xóa nhóm** (chỉ nhóm tự đặt) mở `ConfirmDeleteDialog` (nhãn nút "Xóa nhóm", danger): tiêu đề "Xóa nhóm 'Khối Cận lâm sàng'?"; nội dung "4 khoa/phòng sẽ dùng tiêu chuẩn nhóm 'Các khoa/phòng còn lại'." (nhóm 0 khoa: "Nhóm này chưa có khoa/phòng nào."). Xong → toast "Đã xóa nhóm 'Khối Cận lâm sàng'", chuyển về tab mặc định. Lệch version → `VersionConflictDialog`.

**Trạng thái nhóm/panel**

| Trạng thái | Hiển thị |
|-----------|----------|
| Đang tải | Skeleton tab + form; `aria-busy` |
| Rỗng (chức vụ chưa có nhóm tự đặt) | Chỉ có tab mặc định + nút thêm; chú thích "Chưa có nhóm riêng. Mọi khoa/phòng dùng nhóm 'Các khoa/phòng còn lại'." |
| Lỗi tải | `ErrorState` + [Thử lại] (như 15.8a) |
| Thành công | Toast "Đã lưu tiêu chuẩn nhóm '<tên>' của <chức vụ>" |
| Không quyền | USER mở `/admin/position-standards` → `/403`; cổng ghi 503 → banner + [Thử lại] (5.4); 403 → toast quyền (5.2) |

**Lỗi nhóm (hiện dưới ô, icon + chữ, `aria-describedby`, `aria-invalid`)**

| Phản hồi | Hiển thị |
|----------|----------|
| Tên trống / > 100 ký tự (400 `name`) | "Nhập tên nhóm (tối đa 100 ký tự)" |
| Tên trùng nhóm khác (400 `name`) | "Đã có nhóm tên này trong chức vụ. Hãy đặt tên khác." |
| Chưa chọn khoa/phòng (client, không gửi request; 400 `departmentIds`) | "Chọn ít nhất 1 khoa/phòng" |
| Khoa đã ẩn/xóa thêm mới (400 `departmentIds`) | "Khoa/phòng không còn dùng được, hãy bỏ khỏi nhóm" (chip đó viền đỏ) |
| **409 `DEPARTMENT_IN_OTHER_GROUP`** | Dưới ô khoa/phòng: "Khoa 'Khoa Xét nghiệm' vừa được thêm vào nhóm 'Khối Lâm sàng' (người khác vừa lưu). Hãy bỏ khoa này khỏi danh sách rồi lưu lại." Không ghi gì; giữ dữ liệu đang nhập; nạp lại danh sách nhóm để khóa khoa đó; focus về ô khoa/phòng |
| Quá 30 nhóm (400) | Banner đỏ "Tối đa 30 nhóm cho mỗi chức vụ" |
| Sửa/xóa nhóm mặc định (400) | Không xảy ra qua UI (ô tên chỉ đọc, ẩn nút xóa); nếu có: toast "Không thể đổi tên hoặc xóa nhóm mặc định" |
| 404 nhóm | Toast "Nhóm không còn tồn tại", làm mới, về tab mặc định |
| 409 `VERSION_CONFLICT` / 409 `POSITION_NO_RANK` | `VersionConflictDialog` như hiện nay / banner "Chức vụ chưa xếp cấp, hãy xếp cấp trước khi đặt tiêu chuẩn" |

### 18.3 Khối "Trình độ chuyên môn" (thay 15.8a mục 1) — `ProOptions` trong `StandardForm`

```
Trình độ chuyên môn                                     (fieldset + legend)
  Trình độ tối thiểu *         [ Thạc sĩ                      ▾ ✕]
  Chuyên ngành                 [ Chọn chuyên ngành…           ▾ ]      (MultiCombobox)
     [Quản lý bệnh viện ✕] [Y tế công cộng ✕]                 [Bỏ hết]
  ☑ Thêm trình độ thay thế (chỉ cần đạt 1 trong 2)
  ┌ Trình độ thay thế ───────────────────────────────────────────┐
  │ Trình độ tối thiểu *      [ CKII                    ▾ ✕]     │
  │ Chuyên ngành              [ Chọn chuyên ngành…      ▾ ]      │
  │    [Nội khoa ✕]                                     [Bỏ hết] │
  └──────────────────────────────────────────────────────────────┘
  Chú thích: "Có cả hai trình độ thì chỉ cần đạt một. Chỉ có dữ liệu của một trình độ thì phải đạt trình độ đó."
```

- **Ô trình độ**: `Combobox` như cũ (chỉ mục đã xếp bậc). Nhãn "Trình độ tối thiểu" (PA1), "Trình độ thay thế – trình độ tối thiểu" (PA2). Mục đã chọn ở PA1 bị loại khỏi danh sách PA2 và ngược lại.
- **Checkbox "Thêm trình độ thay thế…"**: `disabled` khi PA1 trống, gợi ý (`aria-describedby`, chữ phụ): "Chọn trình độ thứ nhất trước". Tick → hiện khung PA2, focus vào ô trình độ PA2. Bỏ tick → ẩn PA2 và **xóa** lựa chọn PA2 (trình độ + chuyên ngành), không hỏi lại (đã có `UnsavedChangesGuard`).
- **Chuyên ngành** (`MultiCombobox`): tìm không dấu, mục đã chọn hiện chip có ✕, nút **[Bỏ hết]** (variant link, chỉ hiện khi có chip). Để trống = "Không yêu cầu chuyên ngành" (placeholder/chú thích dưới ô). **Khóa** (`disabled`) khi PA tương ứng chưa chọn trình độ, kèm chú thích "Chọn trình độ trước" (CS3-Q3). Chuyên ngành không phụ thuộc trình độ đã chọn (một danh mục chung, tối đa 50 mục/PA; quá 50 → chặn chọn thêm, chú thích "Tối đa 50 chuyên ngành").
- Nguồn chuyên ngành lấy từ `GET /api/position-standards/major-source`, nạp 1 lần cho cả trang.

**Trạng thái ô chuyên ngành** (mỗi PA hiện độc lập; ô khóa, banner vàng nhỏ ngay dưới ô; các tiêu chí khác vẫn lưu được)

| `status` / tình huống | Hiển thị |
|----------------------|----------|
| Đang tải nguồn | Skeleton ô + `aria-busy` |
| `OK` | Bình thường |
| `NO_PRO_SOURCE` | "Chưa đặt nguồn Trình độ chuyên môn" + link **[Cấu hình nguồn]** → `/admin/criteria-sources` |
| `NO_MAJOR_FIELD` | `Chưa có danh mục "Chuyên ngành" trong chức năng "<tên chức năng nguồn>".` + link **[Tạo ở Chức năng]** → `/admin/functions/<functionId>` |
| `OK` nhưng `items` rỗng | "Danh mục Chuyên ngành chưa có mục nào." + link **[Mở chức năng]** → `/admin/functions/<functionId>` |
| Lỗi tải nguồn | Banner đỏ nhỏ "Không tải được danh mục Chuyên ngành" + [Thử lại] |
| Đã lưu chuyên ngành nhưng nguồn mất (3 trạng thái trên) | Chip **chỉ đọc** "Mục #<id>" (không mở danh sách), nút [Bỏ hết] vẫn dùng được; banner như dòng tương ứng. Một mục không còn trong `items` (nguồn còn) cũng hiện "Mục #<id>" có ✕ |
| Mục đang ẩn (`isActive=false`) đã có trong PA | Chip kèm "(đã ẩn)", bỏ được; không hiện trong danh sách chọn mới |

**Lỗi (client chặn gửi, focus vào ô lỗi, `aria-invalid`)**

| Tình huống | Hiển thị |
|-----------|----------|
| Tick mà PA2 trống | Dưới ô PA2: "Chọn trình độ thứ hai hoặc bỏ tick" |
| Xóa PA1 khi đang tick | Dưới ô PA1: "Chọn trình độ thứ nhất hoặc bỏ tick trình độ thứ hai" |
| 400 `proOptions` (hơn 2 PA) | Dưới fieldset: "Chỉ được đặt tối đa 2 trình độ" |
| 400 `proOptions.1` (PA2 giống PA1) | Dưới khung PA2: "Trình độ thay thế đang trùng trình độ thứ nhất. Hãy đổi trình độ hoặc chuyên ngành." |
| 400 `proOptions.<i>.minItemId` | Dưới ô PA tương ứng: "Trình độ này chưa được xếp bậc. Hãy xếp bậc ở Nguồn dữ liệu tiêu chí." + link |
| 400 `proOptions.<i>.majorItemIds` | Dưới ô chuyên ngành: "Chuyên ngành không còn trong danh mục (trùng, đã xóa hoặc đã ẩn). Hãy bỏ khỏi danh sách và chọn lại." |

- **[Hủy thay đổi]** khôi phục cả PA2 (kể cả tick/bỏ tick) và chuyên ngành về bản đã lưu. Body PUT/POST: `{…, proOptions:[{minItemId, majorItemIds[]}], minPoliticalItemId, certAnyItemIds, certAllItemIds, requireLowerExperience, minLowerYears, note, version}` (+ `name`, `departmentIds` cho nhóm tự đặt); **không** gửi `minProItemId`. Lưu: nhóm mặc định `PUT …/groups/default`, nhóm tự đặt `POST …/groups` (mới) hoặc `PUT …/groups/:groupId`. Một vùng một nút primary: **[Lưu tiêu chuẩn]**.

### 18.4 `MultiCombobox` (mới, `components/ui/MultiCombobox.tsx`)
Props: `label`, `options[{value, label, group?, disabled?, hint?}]`, `value[]`, `onChange`, `placeholder`, `disabled`, `error`, `max?`, `loading?`, `readOnlyChips?`, `onClearAll`, `emptyMessage`. Biến thể: chọn khoa/phòng (có `group`, `disabled`+`hint`), chọn chuyên ngành (không group).
- Bên dưới là `Combobox` (tìm không dấu), danh sách nhiều lựa chọn giữ mở sau mỗi lần chọn; chip hiển thị dưới ô; ô tìm có ô trống placeholder khi chưa chọn.
- **Bàn phím:** Tab vào ô tìm; ↓/↑ di chuyển mục; Enter hoặc Space chọn/bỏ mục; Esc đóng danh sách (không xóa chọn); Backspace khi ô tìm rỗng bỏ chip cuối (đọc "Đã bỏ <tên>"); Tab sang chip, Delete/Backspace trên chip xóa; mỗi chip là nút `aria-label="Bỏ <tên>"`.
- **A11y:** `role="combobox"` + `aria-expanded`, `aria-controls`, `aria-activedescendant`; danh sách `role="listbox"` `aria-multiselectable="true"`, mục `role="option"` `aria-selected`; mục khóa `aria-disabled="true"` đọc cả `hint`; vùng chip `role="list"` kèm `aria-label="Đã chọn: N"`; `aria-live="polite"` thông báo "Đã chọn <tên>, tổng N" / "Đã bỏ <tên>". Nhãn `<label htmlFor>`; lỗi `aria-describedby` + `aria-invalid`. Chip có chữ (không chỉ màu) cho "(đã ẩn)/(đã xóa)".
- **Rỗng/lỗi:** `emptyMessage` thay danh sách khi không có mục ("Không tìm thấy" khi lọc ra rỗng); `loading` = skeleton; `error` = viền `danger` + dòng chữ icon.

### 18.5 Trang Rà soát (thay 15.13 vùng "Tiêu chuẩn áp dụng")

```
▸ Tiêu chuẩn áp dụng
   Nhóm tiêu chuẩn: Khối Cận lâm sàng                         [Sửa tiêu chuẩn]  (chỉ ADMIN, link phụ)
   Trình độ chuyên môn: tối thiểu Thạc sĩ (chuyên ngành: QLBV, YTCC) hoặc tối thiểu CKII (chuyên ngành: Nội khoa)
   Lý luận chính trị: …   Chứng chỉ quản lý: …   Kinh nghiệm cấp liền kề: …
```
- Dòng đầu luôn là "Nhóm tiêu chuẩn: <tên>" (nhóm mặc định hiện "Các khoa/phòng còn lại"). Link "Sửa tiêu chuẩn" → `/admin/position-standards?positionId=&groupId=`; USER không thấy.
- Trình độ: 1 PA → "tối thiểu <trình độ>"; PA không chọn chuyên ngành thì **không** hiện phần ngoặc; 2 PA nối bằng chữ in thường " hoặc "; không có PA → "Không yêu cầu". Tên chuyên ngành từ danh mục; mục mất nguồn hiện "Mục #<id>".
- `standardConfigured=false` (nhóm mặc định chưa khai báo): "Nhóm tiêu chuẩn: chưa khai báo" + mọi tiêu chí "Không yêu cầu" + ADMIN có link "Khai báo tiêu chuẩn".
- `warnings[]` của PA (vd "PA1: Thạc sĩ chưa nhập chuyên ngành") hiện trong ô tiêu chí "Trình độ chuyên môn" dưới lý do chính: chữ phụ có icon cảnh báo (không chỉ màu), nhãn "Lưu ý:". Lý do `FAIL`/`NO_DATA` hiện nguyên văn từ backend. Các trạng thái tải/rỗng/lỗi/không quyền của trang Rà soát giữ như 15.13.

### 18.6 Responsive và a11y chung
- **≥ 1024:** như wireframe, panel phải cuộn riêng. **640–1023:** danh sách chức vụ thu thành `Select` phía trên panel; tab nhóm cuộn ngang. **< 640:** danh sách chức vụ thành `Select`; tab nhóm thành `Select` "Nhóm tiêu chuẩn" + nút [+ Thêm nhóm khoa/phòng] rộng 100%; ô chọn nhiều rộng 100%, danh sách chọn mở dạng bottom sheet cao ≤ 70vh, mục cao ≥ 44px; khung PA2 xếp dọc; [Lưu tiêu chuẩn] dính đáy, [Xóa nhóm] tách [Lưu] ≥ 8px; hộp thoại toàn màn hình.
- Tab nhóm: ←/→ đổi tab, `aria-selected`; focus ring rõ; chip và lỗi dùng icon + chữ; tương phản ≥ 4.5:1 cho chữ phụ/gợi ý; sau Lưu thành công focus về tiêu đề panel; sau Xóa nhóm focus về tab mặc định.

### 18.7 Microcopy mới (bổ sung vào 11/15.16)
| Ngữ cảnh | Văn bản |
|----------|---------|
| Tab/nhóm | "Các khoa/phòng còn lại" · "Nhóm tiêu chuẩn" · "+ Thêm nhóm khoa/phòng" · "Tên nhóm" · "Khoa/phòng" · chip "+N nhóm" · "thuộc nhóm <tên>" |
| Nút | "Xóa nhóm" · "Bỏ hết" · "Lưu tiêu chuẩn" · "Hủy thay đổi" · "Sửa tiêu chuẩn" |
| Checkbox | "Thêm trình độ thay thế (chỉ cần đạt 1 trong 2)" · gợi ý "Chọn trình độ thứ nhất trước" |
| Nhãn | "Trình độ tối thiểu" · "Chuyên ngành" · "Chọn chuyên ngành…" · "Không yêu cầu chuyên ngành" · "Chọn trình độ trước" |
| Hộp xóa | "Xóa nhóm '<tên>'?" / "N khoa/phòng sẽ dùng tiêu chuẩn nhóm 'Các khoa/phòng còn lại'." |
| Rà soát | "Nhóm tiêu chuẩn: <tên>" · "tối thiểu Thạc sĩ (chuyên ngành: …) hoặc tối thiểu CKII (chuyên ngành: …)" · "Lưu ý: <warning>" |
| Lỗi 400/409 | Theo các bảng 18.2 và 18.3 (dùng nguyên văn) |

---

## 19. Làm mới giao diện (v2) — 2026-12-08

> Người lập: ui-ux-designer. Phần này được viết sẵn dưới dạng **mục 19 của `docs/UI-SPEC.md`** (nối thẳng vào cuối UI-SPEC.md được; nếu tách tệp thì `docs/UI-SPEC-v2.md` là bản gốc). Mockup tĩnh ở `docs/mockups/` (mở trực tiếp bằng trình duyệt, không cần mạng).
> Đầu vào: mã `frontend/src` hiện tại (đã đọc: `tailwind.config.ts`, `index.css`, `components/layout/*`, `components/ui/*`, `pages/*`, `router.tsx`), `docs/UI-SPEC.md` mục 1–18, `docs/FRONTEND-NOTES.md`, `frontend/e2e/*`.
> Phạm vi: **chỉ thay diện mạo và bố cục**. Không đổi chức năng, API, route, quyền, luồng nghiệp vụ, thông điệp lỗi của backend. Mục 1–18 vẫn là nguồn sự thật cho hành vi; mục 19 **thay thế** mục 3 (design token), 4.2 (khung layout), 9 (responsive), và phần *hình thức* của mục 6 khi hai bên mâu thuẫn. Ngoài ra không có gì bị hủy.
> Quy ước: **(P0)** bắt buộc trong đợt này; **(P1)** nên có; **(P2)** tùy chọn/để sau.

---

### 19.1 Khảo sát giao diện hiện tại

**Điểm mạnh cần giữ:** token đã tập trung ở `tailwind.config.ts`; component dùng chung nhất quán (`Button`, `Input/FieldShell`, `Table`, `Modal`, `Tabs`, `Toast`, `EmptyState/ErrorState/Skeleton`); a11y tốt (skip link, focus về `h1`, `aria-*`, bẫy focus); mọi trạng thái rỗng/lỗi/đang tải đã có; mọi bộ lọc nằm trên URL; mã nhân sự luôn dạng "Mã — Họ tên".

**Điểm yếu thị giác / UX (căn cứ vào mã):**

| # | Vấn đề | Bằng chứng trong mã | Hệ quả |
|---|--------|--------------------|--------|
| 1 | Giao diện "bản nháp kỹ thuật": nền xám phẳng, thẻ viền mảnh, không có phân cấp thị giác giữa vùng chính/phụ | `bg-canvas` + `border-line` ở mọi thẻ; `shadow-sm` đồng loạt | Trông giống công cụ nội bộ, khó quét mắt |
| 2 | Sidebar tối `#111827` kiểu mặc định, không có logo/nhận diện; mục chọn chỉ có vạch trái 4px | `Sidebar.tsx` (`border-l-4`, chữ "HR Manager" trơn) | Thiếu chuyên nghiệp; 15 mục xếp thẳng không thu gọn được |
| 3 | Thanh trên chỉ có 1 ô nhập nhỏ + tên người dùng; không có breadcrumb, không có chỗ cho ngữ cảnh | `AppLayout.tsx` header | Người dùng không biết "đang ở đâu" ở trang sâu (`/admin/functions/:id`, `/employees/:id/edit`) |
| 4 | Tiêu đề trang chỉ là `h1` + gạch chân; không có mô tả, không có breadcrumb; nút hành động chưa có thứ bậc | `PageHeader.tsx` | Trang nào cũng giống nhau, nút "Thêm" lẫn với "Nhập"/"Xuất" |
| 5 | Bộ lọc danh sách nhân sự là 1 khối dày 8+ ô luôn mở, đẩy bảng xuống dưới màn hình 1366×768 | `List.tsx` (`grid … xl:grid-cols-4` + 3 hàng) | Bảng chỉ thấy ~3 hàng trên laptop; khó dùng |
| 6 | Bảng "phẳng": tiêu đề nền xám nhạt, không phân biệt hàng, cột thao tác chỉ là chữ "Sửa", cột đầu không dính | `Table.tsx` (`h-10`, `bg-canvas`), ghi chú F03/F04 "chưa dính trái" | Khó đối chiếu khi cuộn ngang, thao tác kém nổi bật |
| 7 | Chip trạng thái/cấp bậc/chuỗi cũ viết rời ở nhiều nơi với màu khác nhau | `List.tsx` `StatusChip`, `View.tsx` (lặp lại), `RankBadge`, `TermChip`, `position-standards/StatusChip`, `Sidebar` `PendingBadge` | Không thống nhất; khó đổi màu toàn cục |
| 8 | Hồ sơ nhân sự: ảnh + tab + `dl` dài, không có "thẻ tóm tắt" (chức vụ, đơn vị, liên hệ, tuổi) | `View.tsx` (`PhotoUpload` cạnh `Tabs`) | Phải đọc cả trang mới biết đó là ai |
| 9 | Form hồ sơ rất dài, 2 tab "Thông tin 1/2", không có mục lục nhóm | `employeeForm.ts`, `Edit.tsx` | Dễ lạc, khó biết mình đã nhập đến đâu |
| 10 | Đăng nhập: thẻ trắng nhỏ giữa nền xám, chỉ chữ "HR Manager" | `AuthCard.tsx` | Ấn tượng đầu tiên yếu |
| 11 | Toast, hộp thoại, trạng thái rỗng dùng icon xám 48px đơn điệu | `EmptyState.tsx`, `Toast.tsx`, `Modal.tsx` | Thiếu hướng dẫn hành động rõ ràng; toast không có thanh thời gian |
| 12 | Thống kê chỉ là các bảng số + thanh CSS; không có KPI nổi bật | `StatsPage.tsx`, `StatCard.tsx` | Không có "cái nhìn đầu tiên" (dashboard) |
| 13 | Tương phản biên: `line-strong #9CA3AF` làm viền input chỉ đạt ≈ **2,5:1** (< 3:1 của WCAG 1.4.11, mâu thuẫn mục 3.1 cũ); `ink-500` trên `canvas` ≈ 4,4:1 (< 4,5) | `tailwind.config.ts`; `.text-ink-500` dùng cho hint trên nền canvas | Lỗi a11y thực; cần sửa trong UI-R01 |
| 14 | Dưới 1280px là ngăn kéo; không có chế độ thu gọn icon; không có chế độ chọn mật độ bảng | Ghi chú F02/F03 | Laptop 1366×768 và cửa sổ không tối đa bị chật |
| 15 | Bo góc 4px + font 14px + viền mảnh ở mọi nơi → cảm giác "cứng", mật độ không đều (form thưa, bảng dày) | token mục 3.3 | Thiếu nhịp điệu khoảng cách |

---

### 19.2 Mẫu tham khảo rút ra

Ghi chú nguồn: các trang web chính thức của BambooHR/Base chặn hoặc chỉ là trang giới thiệu (không thấy giao diện sản phẩm) nên **không** trích được bố cục từ WebFetch; phần dưới là **mẫu bố cục/tương tác phổ biến, công khai** (ảnh chụp, tài liệu hướng dẫn, kiến thức chung về BambooHR, Workday, Base HRM, MISA AMIS, 1Office và các HRIS khác). Chỉ lấy *mẫu*, không lấy logo, bảng màu đặc trưng, tên module, biểu tượng riêng, minh họa.

| Khu vực | Mẫu phổ biến | Áp dụng cho dự án (khác gì bản gốc) |
|---------|--------------|-------------------------------------|
| Sidebar | Cột trái cố định, nhóm theo phân hệ, icon + chữ, mục chọn tô nền nhạt + chữ màu nhấn, thu gọn còn icon | Sidebar **sáng** 256px/72px, 3 nhóm đúng tên phân hệ, mục chọn nền `primary-50` (không dùng vạch trái dày) |
| Thanh trên | Ô tìm toàn cục chiếm giữa/trái, avatar + menu người dùng bên phải, breadcrumb dưới/trên tiêu đề | Ô "Mở theo Mã CBVC" dạng ô tìm có gợi ý phím `/`; breadcrumb nằm trong `PageHeader`; **không** thêm chuông/trợ giúp vì không có chức năng đó |
| Dashboard | Hàng thẻ KPI → biểu đồ (cột/thanh/donut) → lối tắt tác vụ | Chỉ dùng dữ liệu `GET /api/stats/summary` + badge chuẩn hóa đã có (mục 19.6.5); biểu đồ tự vẽ CSS/SVG |
| Bảng dữ liệu | Thanh công cụ trên bảng (tìm, lọc nhanh, chip lọc đang bật, sắp xếp), hàng cao thoáng, avatar + 2 dòng, cột thao tác ở phải, phân trang dưới | Giữ mọi lọc hiện có; thu thành **lọc nhanh + "Bộ lọc nâng cao" gập**; chuyển chip lọc lên ngay dưới thanh công cụ |
| Hồ sơ nhân sự | Thẻ tóm tắt đầu trang (ảnh lớn, tên, chức danh, trạng thái, liên hệ nhanh) + tab + thẻ thông tin theo nhóm hai cột | `ProfileHeader` mới, tab giữ nguyên tên/đếm số, `InfoPanel` thành các thẻ nhóm |
| Form | Chia nhóm bằng thẻ có tiêu đề, mục lục dính bên trái, thanh lưu dính đáy | `FormSection` + `SectionNav`; thanh lưu dính đáy đã có (giữ) |
| Bộ lọc | Chip lọc có nút bỏ, "Xóa tất cả", lưu trên URL | Giữ chip hiện có, thêm đếm "Bộ lọc (n)" |
| Trạng thái | Rỗng có minh họa nhẹ + 1 hành động; lỗi có "Thử lại"; skeleton đúng hình dạng nội dung | Nâng cấp `EmptyState`/`ErrorState`/`Skeleton` (19.7.6) |
| Thông báo | Toast góc, có icon, tự đóng, có hành động; banner hệ thống đầu trang | Giữ cơ chế, đổi hình thức; banner cổng ghi sát đầu `<main>` |

---

### 19.3 Nguyên tắc thiết kế v2

1. **Giữ tên, đổi giá trị:** mọi token Tailwind hiện có (`primary-600`, `ink-900`, `canvas`, `surface`, `danger-700`, `rounded`, `shadow-sm`…) **giữ nguyên tên**, chỉ đổi giá trị; nhờ vậy ~80% giao diện đổi diện mạo chỉ bằng UI-R01 mà không sửa từng trang.
2. **Sáng, thoáng, dễ quét:** nền `canvas` xám xanh rất nhạt, thẻ trắng có viền mảnh + bóng nhẹ, khoảng cách theo nhịp 4/8; tiêu đề trang 22px, thân 14px.
3. **Một hành động chính trong mỗi vùng** (giữ mục 1.5): nút primary là duy nhất; nút phụ là outline; thao tác trong hàng là nút icon có tooltip + nhãn trợ năng.
4. **Mật độ cho người quen Excel:** màn 1366×768 phải thấy ≥ 8 hàng bảng danh sách nhân sự ngay lần đầu (không cuộn); có chuyển "Thoáng/Gọn" cho bảng (P1).
5. **Màu truyền nghĩa nhưng không một mình:** trạng thái luôn có chữ hoặc icon (giữ mục 3.1).
6. **Chức năng bất biến:** mọi nhãn, role, tên truy cập mà e2e/RTL đang dựa vào được liệt kê ở 19.12 — không đổi.
7. **Offline tuyệt đối:** không font/CDN/ảnh ngoài; icon `lucide-react` đã có; minh họa là SVG/CSS tự vẽ nhỏ.
8. **Sáng là mặc định; tối là tùy chọn** (19.9).
9. **Đồng nhất trước, mới đẹp sau:** mọi chip/avatar/thẻ phải đi qua component dùng chung (19.7), cấm tự viết `rounded-full bg-… text-…` rời trong trang.

---

### 19.4 Design token (thay mục 3)

#### 19.4.1 Màu

Bản màu mới có tông **chàm (indigo) + xám xanh (slate)**, khác các sản phẩm tham khảo (xanh lá của BambooHR, xanh dương/cam của Workday, xanh lá/xanh dương của Base/MISA). Mọi tỉ lệ tương phản là **ước tính theo công thức WCAG** trên nền ghi bên cạnh.

| Token (Tailwind) | Hex | Dùng cho | Tương phản |
|------------------|-----|----------|------------|
| `primary-50` | `#EEF2FF` | nền mục chọn, chip thông tin, hàng hover/chọn | — |
| `primary-100` | `#E0E7FF` | nền avatar chữ, viền nhạt chip | — |
| `primary-200` | `#C7D2FE` | viền chip/khung nhấn (không là chữ) | — |
| `primary-600` | `#4F46E5` | nút chính, icon nhấn, thanh tiến trình, tab gạch chân | trắng trên nó ≈ **6,3:1**; nó trên trắng ≈ 6,3:1 |
| `primary-700` | `#4338CA` | hover nút chính, **chữ liên kết**, chữ trên `primary-50`, focus ring | trắng ≈ 7,9:1; trên `primary-50` ≈ 7,1:1 |
| `primary-800` | `#3730A3` | active/pressed | trắng ≈ 10:1 |
| `ink-900` | `#0F172A` | chữ chính, tiêu đề | trên trắng ≈ 17,8:1 |
| `ink-700` | `#334155` | chữ thân phụ, chữ menu | ≈ 10,4:1 |
| `ink-600` | `#475569` | nhãn trường, đầu cột, chữ phụ trên **mọi nền** (kể cả `canvas`) | ≈ 7,6:1 (≈ 7,0 trên canvas) |
| `ink-500` | `#64748B` | hint, placeholder, chú thích (**chỉ trên `surface` trắng**, cỡ ≥ 12px) | ≈ 4,8:1; **cấm** dùng trên `canvas`/`surface-muted` (≈ 4,4) → dùng `ink-600` |
| `ink-400` | `#94A3B8` | icon trang trí/disabled (không là chữ) | — |
| `surface` | `#FFFFFF` | thẻ, bảng, modal, sidebar | — |
| `surface-muted` | `#F8FAFC` | đầu bảng, ô chỉ đọc, vùng phụ trong thẻ | `ink-600` trên nó ≈ 7,3:1 |
| `canvas` | `#F4F6FA` | nền trang | `ink-900` ≈ 16,3:1 |
| `line` | `#E2E8F0` | viền thẻ/bảng, đường kẻ (trang trí) | — |
| `line-strong` | `#8391A7` | **viền input, checkbox, radio, switch tắt** (sửa lỗi ≈ 2,5:1 cũ) | trên trắng ≈ **3,2:1** (≥ 3 theo 1.4.11) |
| `danger-50` / `-200` / `-700` | `#FEF2F2` / `#FECACA` / `#B91C1C` | nền lỗi / viền lỗi / chữ-nút xóa | 700 trên trắng ≈ 6,5; trên 50 ≈ 6,0 |
| `success-50` / `-200` / `-700` | `#F0FDF4` / `#BBF7D0` / `#15803D` | thành công, "Đang làm việc" | 700 trên trắng ≈ 5,0; trên 50 ≈ 4,7 |
| `warn-50` / `-200` / `-500` / `-800` | `#FFFBEB` / `#FDE68A` / `#F59E0B` / `#92400E` | cảnh báo, banner nhập dữ liệu (500 chỉ làm viền/icon) | 800 trên 50 ≈ 7,0 |
| `neutral-chip` (bg) | `#EEF2F6` | chip trung tính "Đã nghỉ việc", "Đã ẩn" | `ink-600` trên nó ≈ 6,7 |
| `sidebar` (DEFAULT) | `#FFFFFF` | nền sidebar | — |
| `sidebar-hover` | `#F1F5F9` | hover mục menu | `ink-700` ≈ 9,5 |
| `sidebar-active` | `#EEF2FF` | mục đang chọn (chữ `primary-700` đậm 600) | ≈ 7,1 |
| `sidebar-text` / `sidebar-muted` | `#334155` / `#64748B` | chữ menu / tiêu đề nhóm (12px, in hoa sẵn trong DOM) | 10,4 / 4,8 |

Quy tắc dùng màu:
- **Nút chính** nền `primary-600`, chữ trắng; hover `primary-700`; disabled giữ màu, `opacity-50`.
- **Liên kết trong nội dung** `primary-700`, gạch chân khi hover/focus (không phụ thuộc màu: trong đoạn văn luôn gạch chân).
- **Focus ring (mọi phần tử tương tác):** `outline 2px solid #4338CA; offset 2px` trên nền sáng (≥ 5,8:1 so với `canvas`); trên nền `primary-600` dùng viền trắng 2px + ring `primary-800`.
- **Avatar chữ cái** (hồ sơ không có ảnh): 6 cặp nền/chữ chọn theo `id % 6` để cùng người luôn cùng màu: `#E0E7FF/#3730A3`, `#DCFCE7/#166534`, `#FEF3C7/#92400E`, `#FCE7F3/#9D174D`, `#E0F2FE/#075985`, `#F3E8FF/#6B21A8` (tất cả chữ/nền ≥ 7:1).
- **Biểu đồ:** chuỗi màu `#4F46E5`, `#0891B2`(không dùng làm chữ), `#D97706`, `#DB2777`, `#059669`, `#7C3AED`, `#64748B`; luôn kèm nhãn chữ + số trong bảng/legend (không chỉ màu).
- **Triển khai:** khai báo màu bằng **biến CSS dạng kênh RGB** trong `index.css` (`:root{ --c-primary-600: 79 70 229; … }`) và trong Tailwind `primary: { 600: 'rgb(var(--c-primary-600) / <alpha-value>)' }`; để dành cho chế độ tối (19.9) mà không phải sửa lớp ở trang. Các lớp có alpha (`bg-black/40`, `bg-white/10`) vẫn dùng bình thường.

#### 19.4.2 Chữ

- Font: giữ ngăn xếp hệ thống `"Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif` (đã hỗ trợ tiếng Việt đầy đủ, 0 KB). Mã/số: `ui-monospace, "Cascadia Mono", Consolas, monospace`. *Tùy chọn P2:* nhúng `Inter` hoặc `Be Vietnam Pro` bằng `@fontsource` (woff2, ~60–80 KB/độ đậm, chỉ 400/500/600, subset `vietnamese`+`latin`) — xem điểm mở Q3.
- Thang cỡ (px / line-height): `xs 12/16`, `sm 13/18`, `base 14/20`, `md 15/22`, `lg 16/24`, `xl 18/26` (tiêu đề thẻ), `2xl 22/28` (tiêu đề trang), `3xl 28/34` (số KPI). Độ đậm: 400 thân, 500 nhãn/menu, 600 tiêu đề/đầu cột/nút. Không dùng 700 trừ số KPI.
- Nhãn trường 13px/500 `ink-600`; giá trị trong hồ sơ 14px `ink-900`; đầu cột bảng 12px/600 `ink-600` (**không** in hoa vì dấu tiếng Việt khó đọc; chỉ tiêu đề nhóm sidebar là chữ in hoa viết sẵn trong DOM).
- Số: `tabular-nums`; số KPI `3xl` 600; tiền/năm theo mục 1.7.
- Độ dài dòng văn bản ≤ 75 ký tự; mô tả trang (`description`) 14px `ink-600`.

#### 19.4.3 Khoảng cách, kích thước, bo góc, bóng, z-index

- **Nhịp 4px.** Padding trang: 24px (≥ 1280), 16px (640–1279), 12px (< 640). Padding thẻ 20px (16px khi < 640). Khoảng giữa thẻ 16px; giữa nhóm lớn 24px. Khoảng nhãn–ô nhập 6px; giữa hai trường: 16px (cột) / 20px (dòng).
- **Chiều cao điều khiển:** nút/ô nhập/select `md` = **36px** (giữ), `sm` = 28px → 32px (tăng cho dễ bấm), `lg` = 44px (chỉ đăng nhập, mobile). Hàng bảng: **Gọn 40px**, **Thoáng 52px** (mặc định Thoáng cho danh sách nhân sự, Gọn cho bảng quản trị/nhật ký).
- **Khung:** sidebar 256px (thu gọn 72px); thanh trên 56px; nội dung `max-w-[1440px]` căn giữa (bảng nhân sự cho phép full-width).
- **Bo góc** (đổi trong `theme.extend.borderRadius` để các lớp có sẵn tự đổi): `DEFAULT 6px` (nút, input, chip vuông), `md 8px` (thẻ, bảng, popover), `lg 12px` (modal, drawer, thẻ lớn), `xl 16px` (thẻ đăng nhập), `full` (avatar, chip trạng thái, badge).
- **Bóng** (đổi `boxShadow`): `sm` = `0 1px 2px rgb(15 23 42 / .06)` (thẻ); `DEFAULT` = `0 1px 3px rgb(15 23 42 / .08), 0 1px 2px rgb(15 23 42 / .04)` (thẻ nổi); `md` = `0 8px 24px rgb(15 23 42 / .12)` (popover, menu); `lg` = `0 20px 48px rgb(15 23 42 / .20)` (modal). Bảng không thêm bóng ngoài bóng của thẻ bọc.
- **Z-index:** giữ `sidebar 20 / topbar 30 / banner 40 / popover 50 / modal 60 / toast 70`; thêm `drawer 55`.

#### 19.4.4 Icon

- Bộ **`lucide-react`** (đã cài, offline). `strokeWidth` 1,75 mặc định; kích thước 16px (trong nút/chip), 18px (menu), 20px (tiêu đề thẻ), 24px (tiêu đề trạng thái), 40–48px (minh họa rỗng/lỗi).
- Icon trang trí `aria-hidden="true"`; nút chỉ có icon bắt buộc `aria-label` + `title`.
- Bản đồ icon menu (giữ các icon đang dùng, đổi nếu nêu): Tổng quan `LayoutDashboard` *(mới, P1, 19.6.5)*; Danh sách nhân sự `Users`; Nhập nhân sự từ Excel `FileSpreadsheet`; Thống kê `ChartColumn`; Thêm chức vụ quy hoạch `ListChecks`; Tiêu chuẩn chức vụ `Scale`; Rà soát tiêu chuẩn `ClipboardCheck`; Chuẩn hóa chức vụ cũ `Wrench`; Chức năng `LayoutList`; Danh mục `BookOpen`; Nguồn dữ liệu tiêu chí `Database`; Thư viện tệp `FolderOpen`; Tài khoản `UserCog`; Nhật ký `History`; Thùng rác `Trash2`; Hệ thống `Server`.

#### 19.4.5 Chuyển động

Giữ mục 3.4: ≤ 150 ms, chỉ đổi màu/độ mờ/dịch chuyển ≤ 8px; `prefers-reduced-motion` tắt hết (kể cả shimmer/xoay). Skeleton dùng `animate-pulse` (tắt khi reduced-motion → khối xám tĩnh).

---

### 19.5 Khung ứng dụng (thay mục 4.2)

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ [Banner cổng ghi — chỉ khi writeGate ≠ OPEN, sát đầu vùng nội dung] (z 40)            │
├──────────────┬───────────────────────────────────────────────────────────────────────┤
│ ▣ HR Manager │ ≡  [🔍 Mở theo Mã CBVC… (/)           ]                 (AV) Họ tên ▾  │ 56px
│              ├───────────────────────────────────────────────────────────────────────┤
│ QUẢN LÝ THÔNG│ Nhân sự › Danh sách                            ← breadcrumb           │
│ TIN NHÂN SỰ  │ Danh sách nhân sự                      [Nhập Excel] [Xuất] [+ Thêm]  │ h1 22px + hành động
│  ▸ Danh sách │ Mô tả ngắn (tùy chọn)                                                │
│    Nhập Excel│ ───────────────────────────────────────────────────────────────────── │
│    Thống kê  │ ┌ thẻ / bảng ───────────────────────────────────────────────────┐   │
│ QUY HOẠCH –  │ │                                                                │   │
│ TIÊU CHUẨN   │ │                                                                │   │
│    ...       │ └────────────────────────────────────────────────────────────────┘   │
│ QUẢN TRỊ     │                                                                       │
│ PHẦN MỀM     │                                                                       │
│    ...       │                                                                       │
│ v1.x.x   ‹‹  │                                                                       │
└──────────────┴───────────────────────────────────────────────────────────────────────┘
```

#### 19.5.1 Sidebar (`components/layout/Sidebar.tsx`)

- **Nền sáng** (`bg-sidebar` = trắng), viền phải `line`; cố định, cuộn trong `nav` khi dài. Rộng 256px; **thu gọn 72px** chỉ icon (nút "‹‹ Thu gọn" cuối sidebar + nút ≡ ở thanh trên); trạng thái nhớ trong `localStorage` khóa `hr.sidebar` (`expanded|collapsed`). Mặc định: ≥ 1280 mở rộng; 1024–1279 thu gọn; < 1024 ngăn kéo (như hiện tại, `xl:` → `lg:` đổi điểm gãy; xem 19.8).
- **Khối thương hiệu** (cao 56px, trùng thanh trên): ô vuông bo 8px nền `primary-600` chứa chữ "HR" trắng 600 (hoặc SVG người đơn giản, tự vẽ) + chữ "HR Manager" 16px/600 `ink-900`; khi thu gọn chỉ còn ô vuông. Không dùng logo/biểu tượng của sản phẩm khác.
- **3 phân hệ**, tiêu đề giữ **nguyên văn trong DOM**: `QUẢN LÝ THÔNG TIN NHÂN SỰ`, `QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ`, `QUẢN TRỊ PHẦN MỀM` (chỉ ADMIN; e2e đang tìm đúng chuỗi này). Mỗi tiêu đề `h2` 12px/600 `sidebar-muted`, `tracking-wide`, mỗi nhóm cách nhau 16px + vạch `line` (giữ cấu trúc `<section aria-labelledby>` hiện có).
  - Nhóm 1: Tổng quan *(P1, chỉ khi duyệt dashboard)*, Danh sách nhân sự, Nhập nhân sự từ Excel, Thống kê.
  - Nhóm 2: Thêm chức vụ quy hoạch, Tiêu chuẩn chức vụ *(ADMIN)*, Rà soát tiêu chuẩn, Chuẩn hóa chức vụ cũ *(chỉ khi còn chuỗi chờ; kèm badge số)*.
  - Nhóm 3 *(ADMIN)*: Chức năng, Danh mục, Nguồn dữ liệu tiêu chí, Thư viện tệp, Tài khoản, Nhật ký, Thùng rác, Hệ thống.
  - Tên mục, thứ tự, route, điều kiện hiển thị: **giữ nguyên** (không đổi nhãn: e2e dùng `Danh sách nhân sự`, `Tài khoản`, `Nguồn dữ liệu tiêu chí`, `Thư viện tệp`).
- **Mục menu:** cao 36px, bo `rounded-md`, padding ngang 12px, icon 18px + chữ 14px/500 `sidebar-text`; hover `sidebar-hover`; **đang chọn** nền `sidebar-active`, chữ + icon `primary-700` đậm 600, `aria-current="page"` (NavLink có sẵn). Bỏ `border-l-4`. Badge số (chuỗi chờ chuẩn hóa) là `Badge tone="warn"` (19.7.3), vẫn giữ `aria-label` hiện có.
- **Thu gọn:** mục chỉ còn icon, chữ `sr-only` (giữ tên truy cập), `title` + tooltip hiện khi hover/focus; tiêu đề nhóm thay bằng vạch kẻ; badge thành chấm số nhỏ góc icon (vẫn có `aria-label`).
- **Nhóm gập (P1):** mỗi tiêu đề nhóm là nút `aria-expanded` gập/mở bằng mũi tên; trạng thái lưu `localStorage` `hr.nav.<nhóm>`; nhóm chứa route hiện tại **không** cho gập. Nhóm "Quản trị" mặc định mở với ADMIN (nhớ lựa chọn sau đó).
- **Chân sidebar:** "Phiên bản x.y.z" (đã có từ `/api/health`), 12px `sidebar-muted`.
- Điều hướng bàn phím: Tab đi tuần tự các mục; phím mũi tên không bắt buộc (là danh sách liên kết, không phải `menu`).

#### 19.5.2 Thanh trên (`AppLayout.tsx`, `StaffCodeBox.tsx`, `UserMenu.tsx`)

- Cao 56px, nền `surface`, viền dưới `line`, dính đầu cột nội dung (`z-topbar`).
- **Trái:** nút icon `PanelLeft` (thu gọn/mở rộng ≥ 1024; ≥ 1024 đổi `aria-label` "Thu gọn menu"/"Mở rộng menu"; < 1024 giữ `aria-label="Mở menu"` + `aria-expanded` hiện có) → rồi **`StaffCodeBox`** dạng ô tìm: icon `Search` bên trái, ô 288px (thu 40px nút khi < 640), bo `rounded-md`, nền `surface-muted`, viền `line-strong`, `kbd` "/" ở phải (ẩn khi đang gõ). **Giữ nguyên** `role="search"`, `aria-label="Mở hồ sơ theo Mã CBVC"`, `maxLength 20`, tự IN HOA, Enter → `/employees/code/<mã>`, phím tắt `/`, placeholder "VD: CB001". Nhãn thấy được "Mở theo Mã CBVC:" bỏ đi (ô đã tự giải thích); thay bằng `placeholder="Mở hồ sơ theo Mã CBVC — VD: CB001"` (ghi chú: `aria-label` giữ nguyên để e2e `getByRole('textbox',{name:'Mở hồ sơ theo Mã CBVC'})` vẫn đúng).
- **Phải:** `UserMenu`: avatar tròn 32px (chữ cái đầu họ tên, màu theo `id % 6` hoặc `primary-100/700`) + họ tên (ẩn < 1280) + `Badge` vai trò ("Quản trị viên" / "Cán bộ", ẩn < 1024) + mũi tên. Menu `shadow-md rounded-md` rộng 224px: đầu menu hiển thị họ tên + tên đăng nhập + vai trò (chữ, không bấm được); rồi "Đổi mật khẩu", vạch, "Đăng xuất". Mở/đóng bằng bàn phím như hiện tại (Esc, bấm ngoài, `aria-haspopup="menu"`). Không thêm mục mới.
- Không thêm chuông/ô tìm toàn hệ thống/trợ giúp (không có chức năng).

#### 19.5.3 Breadcrumb + `PageHeader`

- Component mới `Breadcrumb` (`components/layout/Breadcrumb.tsx`): `<nav aria-label="Đường dẫn"><ol>`; mục cuối `aria-current="page"` không là liên kết; dấu phân cách `ChevronRight` 14px `ink-400` (`aria-hidden`); 13px `ink-600`, hover gạch chân; trên < 640px chỉ hiện "‹ <mục cha>" (một liên kết quay lại).
- `PageHeader` giữ chữ ký cũ `({ title, actions })` và thêm tùy chọn `breadcrumb?: {label, to?}[]`, `description?: ReactNode`, `meta?: ReactNode` (chip/trạng thái cạnh tiêu đề). Hành vi giữ nguyên: `usePageTitle(title)`, `h1 tabIndex=-1` nhận focus khi đổi route. Bố cục: breadcrumb (dòng 1) → hàng [h1 + meta] ↔ [actions] → description; **bỏ** `border-b` dưới tiêu đề, thay bằng khoảng cách 24px. Trên < 640px actions xuống dòng, nút primary rộng 100%.
- **Bảng breadcrumb theo route** (đặt trong từng trang qua prop, không cần cấu hình tập trung): 

| Route | Breadcrumb |
|-------|-----------|
| `/employees` | Nhân sự › Danh sách |
| `/employees/new` | Nhân sự › Danh sách › Thêm nhân sự |
| `/employees/:id` | Nhân sự › Danh sách › `Mã — Họ tên` |
| `/employees/:id/edit` | Nhân sự › Danh sách › `Mã — Họ tên` › Chỉnh sửa |
| `/import`, `/import/history` | Nhân sự › Nhập từ Excel [› Lịch sử nhập] |
| `/stats` | Nhân sự › Thống kê |
| `/planning`, `/planning/pending`, `/appointment/review`, `/admin/position-standards`, `/admin/criteria-sources` | Quy hoạch – Tiêu chuẩn › `<tên trang>` |
| `/admin/*`, `/library` | Quản trị › `<tên trang>` [› `<tên chức năng>`] |

  Mục đầu (tên phân hệ) là **chữ không bấm được** (không có trang tổng quan); các mục giữa là liên kết. `View.tsx` hiện có liên kết "← Danh sách" riêng → thay bằng breadcrumb (không e2e nào dựa vào nó).

#### 19.5.4 Vùng nội dung & banner

- `main` nền `canvas`; padding theo 19.4.3; `max-w-[1440px]`. Banner `SystemStatusBanner` giữ vị trí đầu `<main>` nhưng làm **dính** (`sticky top-0 z-banner`) khi cuộn, bo `rounded-md`, nền theo tông (vàng/đỏ như mục 5.4), icon bên trái, nút "Sao chép" bên phải (ADMIN, lỗi khôi phục). Giữ nguyên chữ và `role`.
- Skip link giữ nguyên ("Bỏ qua tới nội dung chính"), kiểu hiện khi focus: nút nổi `primary-600` chữ trắng.

---

### 19.6 Mẫu trang

#### 19.6.1 Trang danh sách / bảng dữ liệu (mẫu cho `/employees` và các bảng quản trị)

```
 Nhân sự › Danh sách
 Danh sách nhân sự                              [Nhập từ Excel]  [↓ Xuất Excel]  [+ Thêm nhân sự]
 ┌─ Thẻ bảng ───────────────────────────────────────────────────────────────────────────────┐
 │ [🔍 Họ tên, Mã CBVC, điện thoại, CCCD…        ] [Đơn vị ▾] [Khoa/phòng ▾] [Trạng thái ▾]  │
 │ [☰ Bộ lọc nâng cao (2)]  [Lọc theo chức năng]            Sắp xếp: [Họ tên A→Z ▾]          │ ← thanh công cụ
 │ Đang lọc: (Đơn vị: Khoa Nội ✕) (CCHN: khám bệnh ✕)   Xóa bộ lọc                           │ ← chip lọc
 ├──────────────────────────────────────────────────────────────────────────────────────────┤
 │ 1.250 nhân sự                                              Mật độ: (Thoáng) (Gọn)         │
 │ Họ tên / Mã CBVC ▲ │ Giới tính │ Ngày sinh │ Đơn vị / Khoa-phòng │ Chức vụ │ Trạng thái │ ⋯ │ ← đầu cột dính
 │ (AV) Nguyễn Thị Ánh│ Nữ        │ 02/05/1988│ Bệnh viện A         │ Trưởng… │ ● Đang làm │ ✎ │
 │      CB001         │           │ 36 tuổi   │ Khoa Nội            │         │            │   │
 │ …                                                                                         │
 ├──────────────────────────────────────────────────────────────────────────────────────────┤
 │ Hiển thị 1–50 / 1.250        ‹ Trước  1 2 3 … 25  Sau ›              Mỗi trang [50 ▾]     │
 └──────────────────────────────────────────────────────────────────────────────────────────┘
```

Quy tắc:
1. **Một thẻ bọc** (`rounded-md border bg-surface shadow-sm`) chứa: thanh công cụ → chip lọc → bảng → phân trang. Phân trang nằm **trong** thẻ (cạnh dưới, nền `surface-muted`).
2. **Thanh công cụ = lọc nhanh + lọc nâng cao:** hàng 1: ô tìm (rộng ≥ 320px, icon kính lúp, giữ `type="search"` + nhãn "Tìm kiếm" cho `getByRole('searchbox',{name:'Tìm kiếm'})`) + 3 lọc nhanh dùng nhiều nhất (Đơn vị, Khoa/phòng, Trạng thái). Hàng 2: nút **"Bộ lọc nâng cao (n)"** (mở panel gập ngay dưới thanh, không phải popover: gồm Loại nhân viên, Chức vụ, Chức danh nghề nghiệp, Giới tính, Tuổi từ/đến, "Tìm cả trong dữ liệu chức năng"), nút **"Lọc theo chức năng"** (giữ nguyên tên + hành vi: e2e bấm nút này), `Select` Sắp xếp. `n` = số điều kiện đang bật trong panel (không đếm ô tìm). Panel tự mở khi URL đã có điều kiện trong panel. Tất cả giữ nguyên key URL, debounce 300ms, xóa `page` khi đổi lọc (FRONTEND-NOTES F04).
3. **Chip lọc đang bật:** hiện **mọi** điều kiện (cả lọc nhanh + nâng cao + chức năng) dạng chip `primary-50`/`primary-700` có nút `✕` (`aria-label="Bỏ điều kiện …"` như hiện nay) + nút ghost "Xóa bộ lọc". Chip không thay thế ô lọc, chỉ phản ánh.
4. **Bảng:** đầu cột `surface-muted` 12px/600 `ink-600`, dính (`sticky top-0`), nút sắp xếp có icon `ArrowUp/ArrowDown` (không còn ▲▼ ký tự), `aria-sort` giữ; **cột 1 dính trái** khi cuộn ngang (`sticky left-0`, nền tương ứng, bóng phải nhẹ khi có cuộn). Hàng: `hover:bg-primary-50/60`, chọn `bg-primary-50`; hàng bấm được giữ `tabIndex=0`, Enter mở; đường kẻ `line`. Không zebra.
5. **Ô tổ hợp (2 dòng):** "Họ tên / Mã CBVC": avatar 32px + họ tên 14px/500 + Mã CBVC `font-mono` 12px `ink-600` ngay dưới (**e2e cần `link` tên chứa Mã** → giữ liên kết "Sửa hồ sơ <Mã>" `aria-label` như hiện tại, hoặc biến tên thành `<Link aria-label>` chứa Mã; xem 19.12). Ngày sinh + tuổi 2 dòng; Đơn vị + Khoa/phòng 2 dòng.
6. **Cột thao tác:** nút icon `Pencil` 32×32 có `aria-label="Sửa hồ sơ CB001"` + tooltip "Sửa" (luôn hiện, không chỉ khi hover — mục 9.2). Menu `⋯` chỉ dùng khi ≥ 2 thao tác.
7. **Số lượng + mật độ:** dòng trên bảng "1.250 nhân sự" (`aria-live="polite"`, như hiện tại) + công tắc mật độ **Thoáng/Gọn** (P1, `localStorage hr.density`).
8. **Trạng thái:** *đang tải* — skeleton đúng hình (avatar tròn + 2 thanh) 8 hàng, `aria-busy`, chữ ẩn "Đang tải dữ liệu…"; lần tải trang kế giữ dữ liệu cũ mờ 60%. *Rỗng không lọc* — `EmptyState` minh họa + "Chưa có nhân sự nào" + [Thêm nhân sự] (primary) + liên kết "Nhập từ Excel". *Rỗng có lọc* — "Không tìm thấy nhân sự phù hợp" + [Xóa bộ lọc]. *Lỗi* — `ErrorState` trong thẻ + "Thử lại". *Không quyền* — như mục 5.1.
9. **Hành động thẻ:** nút primary duy nhất ở `PageHeader` là [Thêm nhân sự]; "Nhập từ Excel" secondary, "Xuất Excel" secondary (kèm icon). Giữ chữ nút nguyên văn (e2e: "Xuất Excel", "Lọc theo chức năng").

Mẫu này dùng lại cho: `/admin/users`, `/admin/audit`, `/admin/trash`, `/import/history`, `/planning`, `/library`, bảng bản ghi chức năng (`RecordTab`), bảng lỗi nhập (`ImportErrorsTable`), `ReviewTable`.

#### 19.6.2 Hồ sơ nhân sự chi tiết (`/employees/:id`)

```
 Nhân sự › Danh sách › CB001 — Nguyễn Thị Ánh
 ┌ ProfileHeader (thẻ) ────────────────────────────────────────────────────────────────────┐
 │ ┌────┐  CB001 — Nguyễn Thị Ánh                   ● Đang làm việc   [Sửa hồ sơ] [Thêm ▾] │
 │ │ AV │  Trưởng khoa · Khoa Nội, Bệnh viện A                                              │
 │ │96px│  📞 0912…   ✉ a@…   🎂 02/05/1988 (36 tuổi)   Viên chức                           │
 │ └────┘                                                                                   │
 ├──────────────────────────────────────────────────────────────────────────────────────────┤
 │ Thông tin chung │ Quá trình công tác (3) │ Trình độ chuyên môn │ Quy hoạch (1/3) │ Lịch sử│ ← Tabs
 └──────────────────────────────────────────────────────────────────────────────────────────┘
 ┌ Định danh & công tác ───────────────┐ ┌ Liên hệ & giấy tờ ──────────────┐   (lưới 2 cột, 3 cột ≥1600)
 │ Mã CBVC        CB001                │ │ Điện thoại      0912…           │
 │ Họ tên         …                    │ │ …                               │
 └─────────────────────────────────────┘ └─────────────────────────────────┘
```

- **`ProfileHeader`** (mới, `pages/employees/ProfileHeader.tsx`, dùng chung `View` và `Edit`): avatar 96px (`PhotoUpload` `readOnly` ở View; ở Edit có nút "Đổi ảnh") + `h1` **"Mã — Họ tên"** (giữ đúng chuỗi cho e2e `heading`) 22px/600 + dòng 2 (chức vụ · khoa/phòng, đơn vị) 14px `ink-600` + dòng 3 các "thông tin nhanh" (điện thoại, email, ngày sinh + tuổi, loại nhân viên) icon 16px + chữ 13px — mỗi mục chỉ hiện khi có giá trị; chip trạng thái `Badge` ở `meta`; nút: **[Sửa hồ sơ]** (primary duy nhất) và **[Thêm ▾]** (ADMIN, chứa "Xóa hồ sơ"; USER **không có nút này** — e2e kiểm tra `button 'Thêm'` = 0 với USER). Dữ liệu lấy từ `EmployeeDetail` đã tải (không thêm API). Trên < 1024: avatar 64px; < 640: xếp dọc, nút rộng 100%.
- **Tabs:** `Tabs` giữ API/nhãn/đếm số (`Trường (3)`, `Quy hoạch (1/3)`, "⚠"); kiểu mới: gạch chân 2px `primary-600`, chữ 14px/500, tab thường `ink-600`, hover nền `surface-muted`; vùng tab cuộn ngang < 1024 với mờ dần ở mép; thanh tab dính dưới `ProfileHeader` khi cuộn (P1, `sticky top-14`).
- **`InfoPanel`:** mỗi nhóm trong `INFO_TABS` thành `Card` tiêu đề 16px/600 + icon nhóm; `dl` 2 cột trong thẻ (nhãn 13px `ink-600` trên, giá trị 14px dưới — xếp dọc để không bể khi giá trị dài); trường rỗng "—" (`aria-label="Chưa có dữ liệu"` giữ). Lưới thẻ: 1 cột < 1024, 2 cột ≥ 1024, 3 cột ≥ 1600 không bắt buộc.
- **Tab bản ghi chức năng** (`RecordTab`): thanh tiêu đề tab [tên chức năng · số bản ghi] ↔ [Thêm bản ghi] (primary khi có quyền ghi), bảng theo mẫu 19.6.1 (hàng Gọn, cột thao tác Sửa/Xóa dạng nút icon `aria-label` giữ "Xóa bản ghi…"), rỗng: "Chưa có bản ghi" + [Thêm bản ghi]. Bản ghi mở bằng `RecordFormModal` → chuyển thành **`Drawer`** bên phải (19.7.5) rộng 560px; hành vi form giữ nguyên.
- **Tab Lịch sử** (`EmployeeHistory`, ADMIN): dạng **dòng thời gian** dọc (chấm nối + thẻ nhỏ: thời điểm, người thực hiện, hành động `Badge`, chi tiết, nút "Xem thay đổi") thay bảng; vẫn có phân trang. (Nếu tốn công: giữ bảng, chỉ đổi `Badge` — P1.)
- **Trạng thái:** tải = skeleton `ProfileHeader` + 2 thẻ; 404 = `ResourceNotFound`; lỗi = `ErrorState`; không quyền = `/403`; rỗng = tab có `EmptyState` riêng.

#### 19.6.3 Form (hồ sơ `Edit`, các modal quản trị, tài khoản)

```
 Nhân sự › Danh sách › CB001 — Nguyễn Thị Ánh › Chỉnh sửa
 ┌ ProfileHeader (rút gọn: avatar 64px + tên + [Đổi mã] (ADMIN)) ───────────────────────────┐
 ├───────────────────┬───────────────────────────────────────────────────────────────────────┤
 │ Mục lục (dính)    │ ┌ Định danh & công tác ───────────────────────────────────────────┐ │
 │ ● Định danh       │ │ Mã CBVC* [      ]  Họ tên* [              ]                   │ │
 │ ○ Liên hệ-giấy tờ │ └──────────────────────────────────────────────────────────────────┘ │
 │ ○ Địa chỉ         │ ┌ Liên hệ & giấy tờ ───────────────────────────────────────────────┐ │
 │ Tab: [Thông tin]  │ …                                                                   │ │
 │ [QTCT] [Quy hoạch]│                                                                     │ │
 ├───────────────────┴───────────────────────────────────────────────────────────────────────┤
 │ (thanh dính đáy)  Trường có dấu * là bắt buộc.        [Hủy]   [Lưu]  (primary)           │
 └────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Cấu trúc:** mỗi nhóm trường (`group` trong `employeeForm.ts`) là `FormSection` = `Card` có tiêu đề + mô tả ngắn; lưới trường 2 cột (≥ 1024), 1 cột (< 1024); trường rộng (địa chỉ, ghi chú, TextArea) chiếm 2 cột. Hai tab "Thông tin 1/2" **giữ nguyên tên và logic** (`hasError` chấm đỏ), chỉ đổi kiểu thị giác; thêm cột **mục lục** `SectionNav` bên trái (chỉ ≥ 1280) liệt kê các nhóm của tab hiện tại, bấm cuộn tới nhóm + đánh dấu nhóm đang xem (`IntersectionObserver`), nhóm có lỗi có chấm đỏ + chữ ẩn "(có lỗi)" (P1).
- **Nhãn trên ô** (không nhãn trái); nhãn 13px/500 `ink-600`; dấu `*` `danger-700`; hint 12px `ink-500` dưới ô; lỗi: viền `danger-700` + icon + chữ (không chỉ màu), `role="alert"` như `FieldShell` hiện có. Ô chỉ đọc nền `surface-muted`.
- **Thanh dính đáy** (đã có): đổi sang thẻ nổi `surface` bóng `md` đáy, cao 56px, trái: ghi chú bắt buộc + "Có N lỗi cần sửa" (khi có), phải: [Hủy] secondary, **[Lưu]** primary (duy nhất); `Ctrl+S` giữ nguyên. Ở < 640px: 2 nút chia đôi chiều ngang.
- **Combobox/DateInput/Select** theo 19.7.2; **ngày** có biểu tượng lịch ở ô (popover lịch vẫn chưa làm — P2, không thuộc đợt này).
- **Modal form** (`ChangeStaffCodeDialog`, `UserModals`, `FunctionFormModal`, `FieldModal`, `ItemModal`…): `Modal` mới (19.7.5): tiêu đề 18px/600 + nút `✕`, nội dung lưới 1–2 cột, chân [Hủy] [Lưu] (primary bên phải). Giữ nguyên nhãn nút "Lưu", "Hủy", "Đổi mã".
- **Cảnh báo chưa lưu / xung đột phiên bản / 503 cổng ghi:** giữ nguyên hành vi mục 5.3–5.5; chỉ đổi hình thức hộp thoại (icon trong vòng tròn màu + tiêu đề + mô tả).

#### 19.6.4 Master–detail và trang cấu hình (`FunctionDetail`, `LookupsPage`, `PositionStandardsPage`, `CatalogsTab`)

- Cột trái (danh sách, 280–320px, thẻ riêng, ô lọc nhanh ở đầu, mục chọn nền `primary-50` + chữ `primary-700`) + panel phải (thẻ, tiêu đề + hành động ở đầu thẻ). Giữ chức năng hiện tại; dưới 1024px cột trái thành `Select`/`Combobox` như spec cũ (đã có ở mục 15/18, chưa làm cho một số trang — làm trong UI-R14/R15 nếu thời gian cho phép, P1).
- Tab trong trang cấu hình dùng `Tabs` kiểu mới; thao tác nguy hiểm (xóa) gom ở cuối panel hoặc menu `⋯`, nút `danger` chỉ xuất hiện trong hộp 2 bước như mục 5.6.

#### 19.6.5 Dashboard / Thống kê

**(a) `/stats` — làm mới ngay (P0, UI-R12):** giữ route, chức năng, API, `region` `aria-label` "Thống kê theo trường của chức năng" (e2e dùng), tiêu đề "Thống kê nhân sự đang làm việc". Bố cục: hàng đầu 1 thẻ KPI "Tổng nhân sự đang làm việc" + bộ lọc đơn vị đưa vào `PageHeader.actions` như hiện nay; các `StatCard` đổi thành: tiêu đề thẻ + **biểu đồ thanh ngang/cột** bằng CSS (đã có, đổi màu theo 19.4.1, bo `rounded-full`, nhãn giá trị ở cuối thanh) + **bảng Tên/Số lượng/Tỉ lệ** thu gọn trong `<details>` hoặc luôn hiện bên dưới (mặc định **luôn hiện** vì e2e cần `cell` theo tên; không thu). Lưới `lg:grid-cols-2`, `2xl:grid-cols-3`.

**(b) `/dashboard` "Tổng quan" — mới, chỉ giao diện (P1, UI-R12b, cần Thuyen duyệt, xem Q1):** dùng **chỉ** `GET /api/stats/summary`, `GET /api/stats/function-field/:id` (không bắt buộc), `usePendingBadge()`, `GET /api/system/status` (đã có) và `localStorage` "hồ sơ mở gần đây". Không API mới, không đổi quyền; mọi vai trò xem được như `/stats`.

```
 Tổng quan                                                       [Đơn vị: Tất cả ▾]
 ┌ KPI ──────────┐ ┌ KPI ─────────┐ ┌ KPI ──────────┐ ┌ KPI ─────────────────┐
 │ Đang làm việc │ │ Nữ / Nam     │ │ Chuỗi cũ chờ  │ │ Cổng ghi: Mở         │
 │   1.250       │ │ 58% / 42%    │ │ chuẩn hóa: 12 │ │ (hoặc: Đang nhập…)   │
 └───────────────┘ └──────────────┘ └───────────────┘ └──────────────────────┘
 ┌ Theo khoa/phòng (thanh ngang, top 8) ──────┐ ┌ Giới tính (donut CSS) + chú giải ┐
 ┌ Theo nhóm tuổi (cột) ──────────────────────┐ ┌ Lối tắt: [Thêm nhân sự] [Nhập Excel] [Rà soát] ┐
 ┌ Hồ sơ mở gần đây (tối đa 5, lưu trình duyệt) ────────────────────────────────────────┐
```

Mặc định đề xuất: **không đổi** trang đích sau đăng nhập (vẫn `/employees`, e2e dựa vào tiêu đề này); `/dashboard` chỉ là một mục menu "Tổng quan" đầu nhóm 1. Nếu Thuyen muốn đặt làm trang chủ, đổi `Navigate` ở `/` **và** `login()` của e2e (sửa e2e = ngoài phạm vi, cần quyết riêng).

#### 19.6.6 Luồng nhiều bước (`/import`) và trang kết quả

- Thay bộ "①②③" chữ bằng **`Stepper`** (`components/ui/Stepper.tsx`): 3 chấm số nối vạch, bước hiện tại `primary-600`, bước đã xong có `Check`, bước sau `ink-400`; mỗi bước có tên ("Chọn dữ liệu", "Tải tệp & kiểm tra", "Xác nhận nhập"); `aria-current="step"`. Chỉ trình bày — không đổi logic hiện tại.
- `FileDropZone`: khung nét đứt `rounded-lg` 2px `line-strong`, nền `surface-muted`, icon `UploadCloud` 40px, dòng "Kéo thả tệp .xlsx vào đây hoặc **chọn tệp**", hint "Tối đa 10 MB"; kéo vào đổi nền `primary-50` + viền `primary-600`; đã chọn: dòng tệp (icon `FileTypeIcon`, tên, kích thước, nút "Bỏ chọn"). **Giữ `data-testid="import-file-input"` và `accept=".xlsx"`**, `role="button"`, Enter/Space.
- 7 thẻ kết quả → `KpiCard` nhỏ (số lớn + nhãn + icon tone); `ImportErrorsTable` theo mẫu bảng, vùng `region` `aria-label="Lỗi theo dòng"` giữ; kết quả cuối (thành công/lỗi) là **khối `Callout`** lớn có icon (thành công `success`, lỗi `danger`) + tóm tắt số liệu + nút kế tiếp.

---

### 19.7 Thành phần dùng chung (nâng cấp / thêm)

Tất cả nằm ở `frontend/src/components/ui/`. **Giữ nguyên tên export, props, role, `aria-*`, nhãn** của các component hiện có; chỉ thêm prop tùy chọn.

#### 19.7.1 Button (`Button.tsx`)

| Biến thể | Nền | Chữ | Viền | Hover |
|----------|-----|-----|------|-------|
| `primary` | `primary-600` | trắng | — | `primary-700` |
| `secondary` | `surface` | `ink-900` | `line-strong` | nền `surface-muted`, viền `ink-500` |
| `ghost` | trong suốt | `primary-700` | — | `primary-50` |
| `danger` | `danger-700` | trắng | — | `#991B1B` |
| `danger-ghost` *(mới)* | trong suốt | `danger-700` | — | `danger-50` |

- Kích thước: `sm` 32px, `md` 36px, `lg` 44px; `rounded` (6px); chữ 14px/500 (sm 13px). **`IconButton`** *(mới)*: 32×32 (sm) / 36×36, bắt buộc `label` → `aria-label` + `title`.
- `loading`: giữ `loadingText` + thêm icon `Loader2` quay 16px (tĩnh khi reduced-motion); `disabled` giữ `aria-disabled`.
- Liên kết trông như nút: dùng `linkButtonClass` đã có, cập nhật cùng kiểu (nên chuyển thành component `ButtonLink` — P1, không bắt buộc).
- Quy tắc: trong 1 `PageHeader` hoặc 1 chân hộp thoại **chỉ một** `primary`.

#### 19.7.2 Trường nhập (`Input`, `TextArea`, `Select`, `Combobox`, `MultiCombobox`, `DateInput`, `NumberInput`, `Checkbox`, `RadioGroup`, `Switch`)

- Ô: cao 36px, `rounded`, viền `line-strong` (3,2:1), nền `surface`, chữ 14px `ink-900`, placeholder `ink-500`; focus: viền `primary-600` + ring 2px (không bỏ `outline` — dùng `:focus-visible` chung); lỗi: viền `danger-700` + nền `danger-50/40`; disabled/readonly: nền `surface-muted`, chữ `ink-600` (đạt ≥ 4,5).
- `Input`: thêm prop tùy chọn `leading`/`trailing` (icon hoặc chữ) — dùng cho ô tìm, ô mật khẩu (nút "Hiện/Ẩn" chuyển vào trong ô bên phải, giữ `aria-pressed` + nhãn "Hiện mật khẩu/Ẩn mật khẩu").
- `Select` (native): mũi tên tùy biến bằng nền SVG, cùng chiều cao; **giữ `<select>` thật** (e2e `selectOption`).
- `Combobox`: giữ role `combobox`/`listbox`/`option`, tên truy cập `label`; popup `shadow-md rounded-md`, mục cao 36px, mục đang tô sáng `primary-50`, mục chọn có `Check`, mục "(đã ẩn)/(đã xóa)" nghiêng `ink-600`. **Tên option giữ dạng "<Mã><Tên>"** (e2e: `option` `/^TRUONGKHOATrưởng khoa/`) — không đổi cấu trúc chữ trong option (nếu muốn hiện 2 dòng, vẫn để mã trước tên liền kề trong text node).
- `Checkbox`/`RadioGroup`/`Switch`: hộp 18px viền `line-strong`, chọn nền `primary-600` + dấu `Check` trắng; `Switch` 36×20 `primary-600`/`line-strong`; vùng bấm tối thiểu 36px chiều cao; `fieldset/legend` giữ.
- `FieldShell` giữ cấu trúc nhãn–ô–lỗi/hint–bộ đếm.

#### 19.7.3 Badge, Avatar, Card, KpiCard, Callout, Stepper (mới)

- **`Badge`** (`Badge.tsx`, props `tone: 'success'|'neutral'|'info'|'warn'|'danger'`, `icon?`, `size: 'sm'|'md'`, `dot?`): `rounded-full`, 12px/500, padding 2×8px; luôn có **chữ**; `dot` tròn 6px đầu chip. Màu: `success` (`success-50`/`success-700`/viền `success-200`), `neutral` (`neutral-chip`/`ink-600`), `info` (`primary-50`/`primary-700`/`primary-200`), `warn` (`warn-50`/`warn-800`/`warn-200`), `danger` (`danger-50`/`danger-700`/`danger-200`).
  - Thay các chip tự viết: `StatusChip` trong `List.tsx` và `View.tsx` ("Đang làm việc" `success` có `dot`; "Đã nghỉ việc" `neutral`), `RankBadge`, `TermChip`, `pages/admin/position-standards/StatusChip.tsx`, `PendingBadge` ở Sidebar (`warn`), chip "Đã ẩn", chip vai trò ("Quản trị viên" `info`, "Cán bộ" `neutral`), chip trạng thái nhập/sao lưu, chip hành động nhật ký. **Giữ nguyên chữ hiển thị.**
- **`Avatar`** (`Avatar.tsx`, props `name`, `src?`, `size: 24|32|40|64|96`, `seed?`): ảnh tròn (`alt=""` trong bảng; `alt="Ảnh đại diện của <Họ tên>"` ở hồ sơ) hoặc chữ cái đầu theo bảng màu 19.4.1. Thay `Avatar` cục bộ ở `List.tsx` và vòng tròn chữ ở `PhotoUpload`.
- **`Card`** (`Card.tsx`: `Card`, `CardHeader({title, description, actions, icon})`, `CardBody`, `CardFooter`): `rounded-md border border-line bg-surface shadow-sm`, header 16–20px padding có đường kẻ dưới tùy chọn. Dùng cho mọi "thẻ" hiện đang viết `rounded-md border border-line bg-surface p-… shadow-sm`.
- **`KpiCard`** (`value`, `label`, `icon`, `tone`, `hint`, `to?`): số 28px/600 `tabular-nums`; nếu có `to` là liên kết cả thẻ (có `aria-label` đầy đủ).
- **`Callout`** (`tone`, `title`, `children`, `actions`, `icon`): khối thông báo trong trang (thay các khối `border-danger-700 bg-danger-50…` viết tay, kể cả `ErrorState` bên trong); `role="alert"` cho `danger`, `role="status"` cho còn lại.
- **`Stepper`**: mục 19.6.6.

#### 19.7.4 Bảng (`Table.tsx`, `Pagination.tsx`)

- `Table` giữ toàn bộ props hiện có (`caption`, `columns`, `rows`, `rowKey`, `loading`, `error`, `onRetry`, `empty`, `sort`, `onSort`, `onRowClick`, `skeletonRows`, `rowClassName`) và **thêm tùy chọn**: `density?: 'comfortable'|'compact'` (mặc định `comfortable` = hàng 52px? — xem 19.4.3; bảng quản trị truyền `compact`), `stickyFirstColumn?: boolean`, `footer?` (phân trang nằm trong thẻ), cột có thể có `className`, `width`, `align: 'left'|'right'|'center'`. Khối bọc thành `Card` không viền ngoài kép.
- Skeleton hàng: cột đầu có avatar tròn khi `column.skeleton === 'avatar'` (tùy chọn); còn lại thanh `h-3`.
- `Pagination` đổi kiểu nút: số trang `rounded` 32px, trang hiện tại `primary-600` chữ trắng; nút "Trước/Sau" kèm `ChevronLeft/Right`; chữ "Hiển thị 1–50 / 1.250" giữ; `nav aria-label="Phân trang"` và `aria-label="Trang N"` giữ nguyên (test hiện có).

#### 19.7.5 Phủ lớp: Modal, Drawer, ConfirmDeleteDialog, Toast

- **`Modal`** giữ props (`title`, `footer`, `size`, `onClose`, `closeOnOverlay`, `busy`, `role`, `initialFocusRef`), bẫy focus, trả focus, Esc. Hình thức: `rounded-lg shadow-lg`, nền phủ `bg-slate-900/50`, tiêu đề 18px/600 + `IconButton ✕` (`aria-label="Đóng"`; hộp `alertdialog` đang `busy` vô hiệu nút ✕), chân `surface-muted` nền, nút chính bên phải. Kích thước: `sm` 440px, `md` 576px, `lg` 768px, `xl` 960px *(mới)*; < 640px toàn màn hình (trừ hộp `sm` của xác nhận: bottom sheet). Hiệu ứng: mờ + trượt 8px ≤ 150ms.
- **`Drawer`** *(mới, `Drawer.tsx`)*: cùng hợp đồng a11y như `Modal` (`role="dialog"`, `aria-modal`, bẫy focus, Esc), neo phải, rộng 480/560/720px, `rounded-l-lg`; dùng cho `RecordFormModal`, chi tiết nhật ký (`DiffDialog`), chi tiết lịch sử nhập. **Hợp đồng test:** vẫn `getByRole('dialog')` được (không đổi role).
- **`ConfirmDeleteDialog`**: giữ `alertdialog`, các bước, chữ, `Tác động:`, nhãn ô "Nhập lại để xác nhận", nút "Tiếp tục"/"Xóa khỏi danh sách"/"Xóa vĩnh viễn" (e2e dựa vào các chuỗi này). Thêm: icon tròn `danger-50` + `TriangleAlert` đầu hộp, `confirmText` trong `<code>` nền `surface-muted` bo 4px (**giữ thẻ `code`** — e2e đọc `locator('code')`), đếm ngược token ở hộp 2 bằng `Badge neutral`.
- **`Toast`**: vị trí **góc dưới phải** (đổi lên *trên cùng phải* nếu trùng với thanh dính đáy của form — P2), rộng 380px, nền `surface`, viền trái 4px theo tông + icon tròn, tiêu đề (nếu có) + nội dung 14px `ink-900` (**không** tô chữ theo tông trên nền màu như hiện tại — dùng `ink-900` cho nội dung để đạt tương phản), nút hành động `ghost sm`, nút ✕; thanh tiến trình 2px dưới đáy chạy hết thời lượng (tĩnh khi reduced-motion); `role="status"`/`alert` giữ; hàng đợi tối đa 3; thời lượng giữ (4s/4s/8s). Cho phép tạm dừng khi hover/focus (P1).

#### 19.7.6 Trạng thái rỗng / lỗi / đang tải

- **`EmptyState`** giữ props `icon, title, description, action`; thêm `compact?`. Hình thức: vòng tròn 72px `primary-50` chứa icon 32px `primary-600` (hoặc minh họa SVG đơn giản tự vẽ: tập hồ sơ/kính lúp — tùy chọn P2), tiêu đề 16px/600, mô tả 14px `ink-600` tối đa 420px, 1 nút chính + tối đa 1 liên kết phụ; đặt trong thẻ (`py-12`).
- **`ErrorState`** = `Callout tone=danger` kích thước thẻ: icon `TriangleAlert`, tiêu đề "Không tải được …", lý do, "Mã lỗi: …" 12px, nút "Thử lại" (secondary). Giữ `role="alert"`.
- **`Skeleton`** giữ; thêm `SkeletonText`, `SkeletonAvatar`, `SkeletonCard` đúng hình trang (hồ sơ, KPI, form) — tránh nhảy bố cục.
- **Spinner** (`Spinner.tsx`): chỉ dùng cho nút/tác vụ ngắn; luôn kèm chữ ẩn "Đang tải…" (`role="status"`).
- **Trang lỗi toàn trang** (`ErrorPages.tsx`, `RouteErrorBoundary`): căn giữa, thẻ `Card` rộng 480px, minh họa SVG nhỏ (số "403"/"404"/"500" kiểu chữ lớn `primary-100`), tiêu đề, mô tả, 1 nút chính "Về danh sách nhân sự"/"Về trang đăng nhập" (giữ), liên kết phụ "Quay lại". Giữ nguyên chữ hiện có (e2e: heading "Không có quyền truy cập").

---

### 19.8 Responsive (mục tiêu chính: laptop ≥ 1366×768) — thay mục 9.1

| Dải | Sidebar | Thanh trên | Nội dung |
|-----|---------|-----------|----------|
| **≥ 1440** | 256px mở | đủ (ô tìm 288px, tên + vai trò) | `max-w-[1440px]`, lưới 2–3 cột, bảng đủ cột |
| **1280–1439** (cốt lõi 1366) | 256px mở (có thể thu gọn thủ công) | đủ | bảng đủ cột, form 2 cột + mục lục |
| **1024–1279** | 72px thu gọn mặc định (mở rộng dạng phủ lên nội dung khi bấm ≡, đóng khi chọn mục/Esc) | ẩn tên người dùng/vai trò, còn avatar | ẩn cột "Chức vụ", "Loại NV" (có trong hồ sơ); bộ lọc nâng cao gập; mục lục form ẩn |
| **640–1023** | ngăn kéo (≡) | ô tìm rút còn 200px | bảng cuộn ngang, cột 1 dính; form 1 cột; `Drawer` thành toàn màn hình |
| **< 640** | ngăn kéo | ≡ + nút 🔍 mở ô tìm toàn chiều rộng | bảng cuộn ngang (P2: dạng thẻ cho danh sách nhân sự — mỗi nhân sự 1 thẻ avatar + tên + mã + đơn vị + badge; **không bắt buộc**); modal toàn màn hình; hành động trang xuống dòng, nút primary 100%; vùng bấm ≥ 40px |

- Điểm gãy Tailwind: dùng `sm 640 / md 768 / lg 1024 / xl 1280 / 2xl 1536`; **đổi** điểm sidebar cố định từ `xl:` sang `lg:` (thu gọn ở `lg`–`xl`).
- Chiều cao: ở 768px cao, `PageHeader` + toolbar + chip không quá 220px để bảng thấy ≥ 8 hàng (đo bằng ảnh chụp ở nghiệm thu UI-R08).
- Không dùng hover làm cách duy nhất lộ thao tác (giữ mục 9.2).
- Thu phóng 200% không mất nội dung (kiểm thủ công ở UI-R16).

---

### 19.9 Chế độ tối (P2 — không làm đợt này; chuẩn bị sẵn)

- **Khuyến nghị:** chưa làm. Người dùng là cán bộ văn phòng ban ngày, bản chạy Windows nội bộ; chi phí kiểm tương phản cho ~60 màn hình lớn. UI-R01 vẫn đặt màu dưới dạng **biến CSS** (19.4.1) để UI-R17 thêm sau trong ≤ 1 ngày công.
- Nếu làm (UI-R17): bật bằng thuộc tính `data-theme="dark"` ở `<html>`, công tắc trong `UserMenu` (Tự động theo hệ thống / Sáng / Tối, lưu `localStorage hr.theme`). Bảng màu khởi điểm (cần đo lại từng cặp ≥ 4,5:1): `canvas #0B1220`, `surface #111A2E`, `surface-muted #162036`, `line #24304A`, `line-strong #6B7A93`, `ink-900 #E6EAF2`, `ink-600 #B6C0D2`, `ink-500 #94A3B8`, `primary-600 #818CF8` (nút chính nền `#4F46E5` chữ trắng giữ), `primary-700 #A5B4FC` (chữ liên kết), `primary-50 #1E2347`, `danger-700 #FCA5A5`/`danger-50 #3B1517`, `success-700 #86EFAC`/`success-50 #11301E`, `warn-800 #FCD34D`/`warn-50 #3A2A0A`. Ảnh người, biểu đồ và `code` cần rà soát riêng.

---

### 19.10 Accessibility (bổ sung cho mục 10)

1. Sửa 2 lỗi tương phản hiện có (19.1 #13): viền input `line-strong` mới; `ink-500` chỉ dùng trên nền trắng.
2. Mọi nút icon có `aria-label`; tooltip hiện khi focus lẫn hover, đóng bằng Esc, không chứa thông tin duy nhất.
3. Sidebar thu gọn giữ tên truy cập của mục (chữ `sr-only`); breadcrumb `nav aria-label="Đường dẫn"`; Stepper `aria-current="step"`; mục lục form `nav aria-label="Các nhóm thông tin"`.
4. Vòng focus rõ trên mọi nền; vùng bấm tối thiểu 32×32 (nút icon), 36px (ô), 24px khoảng cách tối thiểu giữa 2 nút icon liền kề.
5. Toast: nội dung `ink-900` trên nền trắng (không chữ màu trên nền màu); thanh tiến trình chỉ trang trí (`aria-hidden`).
6. Màu không là kênh duy nhất: `Badge` luôn chữ; `dot` chỉ trang trí; biểu đồ luôn kèm bảng số; lỗi nhập có icon + chữ.
7. Giữ nguyên: focus về `h1` khi đổi route, skip link, bẫy focus modal/drawer, `aria-sort`, `aria-live` số kết quả, `aria-busy` bảng.
8. Mở rộng `jest-axe` (đã có cho Login, Hệ thống) lên: danh sách nhân sự, hồ sơ xem, form hồ sơ, hộp xóa, trang nhập — làm ở UI-R16.
9. Hỗ trợ `forced-colors` (Windows High Contrast): không dựa vào `box-shadow` để vẽ viền; thêm `border` trong suốt cho nút/badge để còn viền khi `forced-colors: active`.

---

### 19.11 Microcopy bổ sung

| Ngữ cảnh | Văn bản |
|----------|---------|
| Nút lọc | "Bộ lọc nâng cao" (+ " (n)" khi có), "Ẩn bộ lọc", "Xóa bộ lọc" (giữ) |
| Mật độ | "Thoáng" / "Gọn" (nhóm nút, `aria-label="Mật độ bảng"`) |
| Sidebar | "Thu gọn menu" / "Mở rộng menu" / "Mở menu" (giữ) |
| Ô tìm toàn cục | placeholder "Mở hồ sơ theo Mã CBVC — VD: CB001"; gợi ý "Nhấn / để chuyển nhanh tới ô này" (giữ `title`) |
| Hồ sơ | "Sửa hồ sơ" (giữ), "Chưa có thông tin liên hệ", "Chưa cập nhật" cho trường rỗng nhanh ở `ProfileHeader` |
| Rỗng bản ghi chức năng | "Chưa có bản ghi nào trong mục này." + [Thêm bản ghi] (giữ "Thêm bản ghi") |
| Dashboard | "Tổng quan", "Đang làm việc", "Chuỗi cũ chờ chuẩn hóa", "Cổng ghi: Mở/Đang nhập dữ liệu/Đang khôi phục/Bảo trì", "Hồ sơ mở gần đây", "Chưa mở hồ sơ nào trên trình duyệt này." |
| Stepper nhập | "Bước 1/3 — Chọn dữ liệu", "Bước 2/3 — Tải tệp & kiểm tra", "Bước 3/3 — Xác nhận nhập" |
| Toast thành công | giữ câu hiện có; thêm nút hành động "Xem hồ sơ" khi lưu hồ sơ mới (P1) |
| Tooltip nút icon | "Sửa", "Xóa", "Sao chép", "Chuyển lên", "Chuyển xuống", "Đóng" |

---

### 19.12 Những gì **không được đổi** (hợp đồng với e2e/RTL)

e2e (`frontend/e2e/smoke.spec.ts`, `planning.spec.ts`, `support/*`) và test RTL dùng **role + tên truy cập + nhãn + chữ**; chỉ có **1 `data-testid`** (`import-file-input` trong `FileDropZone`). Cấm đổi, trừ khi UI-R-task nêu rõ và sửa test cùng lúc:

1. **Điều hướng:** `navigation` tên "Menu chính"; liên kết "Danh sách nhân sự", "Tài khoản", "Nguồn dữ liệu tiêu chí", "Thư viện tệp"; chuỗi `QUẢN TRỊ PHẦN MỀM` biến mất hoàn toàn với USER (không render, không chỉ ẩn bằng CSS).
2. **Đăng nhập:** nhãn "Tên đăng nhập"; `textbox` tên "Mật khẩu"; nút "Đăng nhập"; sau đăng nhập `heading` "Danh sách nhân sự". Tên truy cập của ô mật khẩu **không** được thành "Mật khẩu Hiện" (nút hiện/ẩn mật khẩu là phần tử riêng).
3. **Danh sách:** `searchbox` tên "Tìm kiếm"; nút "Lọc theo chức năng" → combobox "Chức năng", "Trường", "Giá trị"; nút "Thêm điều kiện"; nút "Xuất Excel" → checkbox theo tên chức năng, nút "Tải về"; `link` có tên chứa Mã CBVC (`Sửa hồ sơ NV001`); ô "Mở hồ sơ theo Mã CBVC" (`textbox`); heading "Danh sách nhân sự".
4. **Form hồ sơ:** `textbox` "Mã CBVC *" (tên bắt đầu "Mã CBVC"), nhãn "Họ tên", `radio` "Nam", nhãn "Ngày sinh", combobox "Đơn vị"/"Khoa/phòng"/"Loại nhân viên" (+ `listbox`/`option` cùng tên), nút "Lưu", "Đổi mã", textbox "Mã CBVC mới…"; thông báo "Mã CBVC đã tồn tại"; heading `Mã — Họ tên` (định dạng "—" dấu gạch dài + khoảng trắng).
5. **Hồ sơ xem:** `tab` theo tên chức năng/"Quy hoạch (n/3)"/"Quá trình công tác…"; nút "Thêm bản ghi"; `dialog` + nút "Lưu"; `cell` (giá trị bản ghi); USER không có nút nào tên chứa "Thêm" (kể cả nút icon); ADMIN: nút "Thêm" → menuitem "Xóa hồ sơ"; không có nút tên "Xóa bản ghi…" với USER.
6. **Hộp xóa 2 bước:** `alertdialog`; chữ "Tác động:"; nút "Tiếp tục"; thẻ `<code>` chứa chuỗi xác nhận; nhãn "Nhập lại để xác nhận"; nút "Xóa khỏi danh sách"; (planning) "Xóa vĩnh viễn".
7. **Nhập Excel:** `radio` "Hồ sơ nhân sự"/"Chức năng: <tên>"/"Chỉ cập nhật…"/"Chỉ thêm mới…"; nút "Tải biểu mẫu", "Kiểm tra tệp", "Kiểm tra lại với tệp khác", "Tải tệp lỗi", "Xác nhận nhập N dòng", "Nhập dữ liệu" (trong `alertdialog` chứa "sao lưu toàn bộ dữ liệu"); `region` "Lỗi theo dòng" (có `row` chứa mã lỗi + số dòng + tên cột), `alert` chứa "Lưu thành…" khi chọn sai đuôi; heading "Kết quả kiểm tra"; text "Đã nhập xong: thêm mới N…"; `data-testid="import-file-input"`.
8. **Quản trị:** nút "Thêm chức năng", "Thêm danh mục", "Thêm mục", "Thêm trường" (có nhiều → `.first()`), "Mở <tên chức năng>", "Xóa trường <tên>", "Khôi phục …"; nhãn "Tên chức năng", "Tên danh mục", "Nhãn", "Kiểu" (`<select>`), "Bắt buộc" (checkbox), "Cho phép lọc"; `tab` "Danh mục", "Trường (n)" (có số đếm trong tên); `table` tên "Bản sao lưu"; nhãn "Loại" (select, giá trị `PRE_IMPORT`); `/admin/users` với USER → `/403`, heading "Không có quyền truy cập".
9. **Quy hoạch/Tiêu chuẩn/Rà soát** (`planning.spec.ts`): các tên trong spec (combobox "Chức vụ quy hoạch", "Khoa/phòng quy hoạch", textbox "Từ năm"/"Đến năm"/"Số quyết định", nút "Chọn tệp từ thư viện…", "Tải lên và chọn", tab "Tải tệp mới", nút "Thêm quy hoạch", "Lưu tiêu chuẩn", "Rà soát", "+ Thêm nhóm khoa/phòng", "Sửa tiêu chuẩn", "Xuất Excel", `region`/`heading` "Kết quả cho: Trưởng khoa (cấp 3)", "Quy hoạch tại chính khoa/phòng", "Chưa đạt tiêu chuẩn", groups "Có 1 trong các chứng chỉ sau"/"Phải có đủ các chứng chỉ sau", textbox "Chứng chỉ 1 – nhóm …") — danh sách đầy đủ ở `frontend/e2e/planning.spec.ts` dòng 20–275; UI-R13/R14 phải chạy lại spec này.
10. **Cấu trúc DOM mà selector đang phụ thuộc:** `Combobox` option = "<Mã><Tên>"; `Table` có `caption` → `table` tên theo caption (e2e: `table` "Quá trình công tác…", "Bản sao lưu") và `aria-label="Bảng …"` ở vùng cuộn; `Modal`/`Drawer`/`ConfirmDeleteDialog` giữ `role` `dialog`/`alertdialog` và tên theo tiêu đề; `Tabs` giữ `role="tab"`/`tablist`.

**Chỗ buộc phải đổi (đã biết):** không có chỗ nào **buộc** đổi nhãn hay role. Hai thay đổi cần chú ý khi code: (a) bỏ chữ hiển thị "Mở theo Mã CBVC:" cạnh ô — e2e chỉ dùng `aria-label` nên không ảnh hưởng, nhưng test RTL (`App.test.tsx`, `Sidebar.test.tsx`) cần được **chạy lại**; (b) ký tự `▲▼` trong đầu cột đổi thành icon — test nào so khớp text của đầu cột có `▲` phải sửa (kiểm bằng `grep '▲\|▼'` trong `*.test.tsx`).

---

### 19.13 MAP áp dụng & danh sách task UI-R

**Quy ước chung cho mọi task (Definition of Done):** (1) không đổi API/route/quyền/logic; (2) `npm run typecheck`, `npm run lint`, `npm test` (gốc) xanh; (3) `npm run test:e2e` xanh **không sửa `frontend/e2e/**`**; (4) kiểm bằng mắt ở 1366×768, 1280×720, 1024×768 và 390×844, đối chiếu mockup/mẫu ở mục 19.6; (5) trang có đủ 5 trạng thái (tải/rỗng/lỗi/thành công/không quyền) theo mục 5.1; (6) cập nhật mục tương ứng trong `docs/FRONTEND-NOTES.md`; (7) không thêm gói npm mới trừ khi nêu (mặc định chỉ dùng `lucide-react` + Tailwind sẵn có).

**Thứ tự & phụ thuộc:**

```
R01 ─┬─ R02 ─┬─ R03 ─┬─ R04 ──┬─ R08 (danh sách) ─┐
     │       │       │        ├─ R09 (hồ sơ xem) ──┼─ R10 (form hồ sơ)
     │       └─ R05 ─ R06 ────┤                    │
     │                        ├─ R11 (nhập Excel)  │
     │                        ├─ R12 (thống kê/dashboard)
     │                        ├─ R13 (quy hoạch/rà soát) ─ R14 (tiêu chuẩn/nguồn)
     │                        └─ R15 (quản trị)
     └─ R07 (đăng nhập/lỗi; cần R02,R03) ─────────────────────── R16 (rà soát cuối) ─ R17 (tối, tùy chọn)
```
R05–R06 song song với R03–R04 sau R02. R08–R15 độc lập nhau sau khi R04 + R06 xong (có thể giao song song nếu không đụng cùng tệp).

| Task | Tên | Phụ thuộc | Ưu tiên |
|------|-----|-----------|---------|
| UI-R01 | Token & nền tảng CSS | — | P0 |
| UI-R02 | Nút & trường nhập | R01 | P0 |
| UI-R03 | Phủ lớp & phản hồi (Modal, Drawer, Toast, Empty/Error/Skeleton, ConfirmDelete) | R01, R02 | P0 |
| UI-R04 | Khối dữ liệu (Badge, Avatar, Card, KpiCard, Callout, Table, Pagination, Tabs, Stepper) | R01, R02 | P0 |
| UI-R05 | Khung ứng dụng: Sidebar + AppLayout + banner | R01, R02 | P0 |
| UI-R06 | Thanh trên, Breadcrumb, PageHeader, UserMenu, StaffCodeBox | R05, R04 (Avatar/Badge) | P0 |
| UI-R07 | Đăng nhập, đổi mật khẩu, trang lỗi | R02, R03, R04 | P0 |
| UI-R08 | Danh sách nhân sự | R04, R06 | P0 |
| UI-R09 | Hồ sơ nhân sự (xem) + tab bản ghi + lịch sử | R04, R06, R03 | P0 |
| UI-R10 | Form hồ sơ + modal/drawer bản ghi + quy hoạch trong hồ sơ | R09, R03 | P0 |
| UI-R11 | Nhập Excel + lịch sử nhập | R03, R04, R06 | P0 |
| UI-R12 | Thống kê (+ Tổng quan nếu duyệt) | R04, R06 | P0 (a) / P1 (b) |
| UI-R13 | Quy hoạch, chuẩn hóa chức vụ, rà soát | R04, R06 | P0 |
| UI-R14 | Tiêu chuẩn chức vụ, nguồn dữ liệu tiêu chí | R13, R04 | P0 |
| UI-R15 | Trang quản trị (chức năng, danh mục, tài khoản, nhật ký, thùng rác, hệ thống, thư viện) | R04, R06 | P0 |
| UI-R16 | Rà soát cuối: responsive, a11y, hiệu năng, dọn dẹp, tài liệu, đóng gói | tất cả | P0 |
| UI-R17 | Chế độ tối | R16 | P2 (chưa làm) |

#### UI-R01 — Token & nền tảng CSS

- **Tệp:** `frontend/tailwind.config.ts`, `frontend/src/index.css`, `frontend/index.html` (chỉ `theme-color` nếu muốn).
- **Việc:** (1) thêm biến CSS màu kênh RGB trong `:root` theo 19.4.1 và nối vào `theme.extend.colors` (giữ **mọi tên token cũ**, thêm `primary-100/200/800`, `ink-700/400`, `surface-muted`, `danger-200`, `success-200`, `warn-200`, `neutral-chip`, `sidebar.hover/muted`); (2) `borderRadius`, `boxShadow`, `fontSize` (thêm `md`, `3xl`, đổi `xl 18/26`? **không** — `xl` đang là 20px dùng ở `h1`; để tránh dịch chuyển, thêm `2xl` = 22 và chuyển `PageHeader` dùng `text-2xl`; kiểm `grep text-xl` trước khi đổi), `zIndex.drawer`; (3) `index.css`: focus ring mới (`#4338CA`), `::selection`, thanh cuộn mảnh (`scrollbar-width: thin`), `@media (forced-colors: active)`, `.on-dark` giữ; nền `body` `canvas`; (4) sửa 2 lỗi tương phản (19.1 #13).
- **Nghiệm thu:** build/lint/test xanh; mở app thấy màu chàm + bo góc mới trên **mọi** trang không sửa trang nào; đo tương phản các cặp ở bảng 19.4.1 (công cụ trình duyệt) ≥ ngưỡng; ảnh chụp trước/sau 3 trang (login, danh sách, hồ sơ) đính vào `docs/mockups/` không bắt buộc; không có lớp Tailwind nào bị mất (tìm `bg-sidebar`, `text-sidebar-text` còn hoạt động).
- **Rủi ro:** `text-xl`/`rounded` thay đổi kích thước cả app → kiểm mắt toàn bộ ở UI-R16.

#### UI-R02 — Nút & trường nhập

- **Tệp:** `components/ui/{Button,Input,TextArea,Select,NumberInput,DateInput,Combobox,MultiCombobox,DepartmentCombobox,PositionCombobox,Checkbox,RadioGroup,Switch}.tsx`; thêm `IconButton.tsx`; `pages/employees/List.tsx` (`linkButtonClass`, chỉ đổi nơi định nghĩa).
- **Việc:** theo 19.7.1–19.7.2: biến thể `danger-ghost`, `lg`, `loading` có spinner, `IconButton`, `leading/trailing` cho `Input`, mũi tên `Select`, popup/option `Combobox`, hộp `Checkbox/Switch`, ô lỗi/disabled/readonly.
- **Nghiệm thu:** `Basics.test.tsx`, `Combobox.test.tsx`, `MultiCombobox.test.tsx`, `DateInput.test.tsx` xanh không sửa assertion; `option` vẫn "<Mã><Tên>"; viền input ≥ 3:1; focus nhìn rõ trên mọi ô; ô có lỗi hiện icon + chữ; e2e xanh.

#### UI-R03 — Phủ lớp & phản hồi

- **Tệp:** `components/ui/{Modal,Toast,EmptyState,ConfirmDeleteDialog,PurgeDialog,VersionConflictDialog,UnsavedChangesGuard}.tsx`; thêm `Drawer.tsx`, `Spinner.tsx`; `components/layout/SystemStatusBanner.tsx` (chỉ hình thức).
- **Việc:** 19.7.5–19.7.6. `Drawer` chia sẻ hook bẫy-focus với `Modal` (tách `useFocusTrap` — được phép tái cấu trúc nội bộ). Skeleton có hình (`SkeletonText/Avatar/Card`).
- **Nghiệm thu:** `ConfirmDeleteDialog.test.tsx`, `SystemStatusBanner.test.tsx`, `RouteErrorBoundary.test.tsx` xanh; chuỗi ở 19.12 mục 6 còn nguyên; Esc/focus trap/trả focus kiểm thủ công cho Modal và Drawer; toast không còn chữ màu trên nền màu; `axe` không báo `color-contrast` trên toast (kiểm bằng trình duyệt).

#### UI-R04 — Khối dữ liệu dùng chung

- **Tệp:** thêm `components/ui/{Badge,Avatar,Card,KpiCard,Callout,Stepper}.tsx`; sửa `Table.tsx`, `Pagination.tsx`, `Tabs.tsx`, `RankBadge.tsx`, `TermChip.tsx`, `StaffLabel.tsx`, `FileTypeIcon.tsx`, `PhotoUpload.tsx` (hình thức), `pages/admin/position-standards/StatusChip.tsx` (thành bọc `Badge`).
- **Việc:** 19.7.3–19.7.4; `Tabs` kiểu mới (API, `idPrefix`, `hasError`, `title`, phím mũi tên giữ nguyên); `Table` thêm `density`, `stickyFirstColumn`, `footer`.
- **Nghiệm thu:** `Pagination.test.tsx`, `Basics.test.tsx` xanh; không còn chip tự viết ngoài `Badge` (kiểm: `grep -rn "rounded-full" frontend/src/pages` chỉ còn avatar/ảnh/chấm); `Table` mặc định không đổi hành vi nếu không truyền prop mới; cột 1 dính trái khi cuộn ngang (kiểm thủ công ở 1024px).

#### UI-R05 — Khung ứng dụng: Sidebar + AppLayout

- **Tệp:** `components/layout/{Sidebar,AppLayout}.tsx`, `components/layout/SystemStatusBanner.tsx` (vị trí dính), `Sidebar.test.tsx` (chỉ chạy lại).
- **Việc:** 19.5.1, 19.5.4, 19.8 (điểm gãy `lg`). Sidebar sáng, thu gọn/mở rộng + `localStorage`, nhóm gập (P1), khối thương hiệu, chân phiên bản. `PendingBadge` → `Badge`.
- **Nghiệm thu:** `Sidebar.test.tsx` xanh; e2e "USER không thấy menu quản trị" xanh; 3 tiêu đề phân hệ đúng chữ in hoa; mục đang chọn có `aria-current="page"` + nền `primary-50`; thu gọn vẫn có tên truy cập (kiểm bằng `getByRole('link',{name:'Danh sách nhân sự'})` ở trạng thái thu gọn); ngăn kéo < 1024 đóng bằng Esc/chọn mục/bấm nền; nhớ trạng thái sau F5.

#### UI-R06 — Thanh trên, breadcrumb, tiêu đề trang

- **Tệp:** `components/layout/{AppLayout,UserMenu,StaffCodeBox,PageHeader}.tsx`; thêm `Breadcrumb.tsx`; **mọi trang** truyền `breadcrumb` cho `PageHeader` (gom trong tác vụ này theo bảng 19.5.3 — chỉ thêm prop, không đổi nội dung trang).
- **Việc:** 19.5.2–19.5.3.
- **Nghiệm thu:** `PageHeader` cũ (không truyền prop mới) vẫn render đúng; `h1` vẫn nhận focus khi đổi route; `document.title` không đổi; ô "Mở hồ sơ theo Mã CBVC": `/` focus, Enter điều hướng, tự IN HOA, `maxLength 20` (test `App.test.tsx` xanh); `UserMenu`: Esc/bấm ngoài đóng, "Đổi mật khẩu", "Đăng xuất" như cũ; breadcrumb cuối `aria-current="page"`; ở < 640px chỉ còn liên kết quay lại.

#### UI-R07 — Đăng nhập, đổi mật khẩu, trang lỗi

- **Tệp:** `components/layout/AuthCard.tsx`, `pages/login/{LoginPage,ChangePasswordPage}.tsx`, `pages/errors/ErrorPages.tsx`, `components/RouteErrorBoundary.tsx`.
- **Bố cục đăng nhập (xem `docs/mockups/login.html`):** ≥ 1024: 2 cột — trái (45%) nền gradient chàm `#312E81 → #4F46E5` chữ trắng: logo chữ + khẩu hiệu "Quản lý thông tin nhân sự" + 3 gạch đầu dòng giá trị (đều có sẵn trong sản phẩm: hồ sơ tập trung, nhập từ Excel, quy hoạch & tiêu chuẩn), hoa văn hình học SVG tự vẽ mờ; phải: thẻ form rộng 400px. < 1024: một cột, dải thương hiệu mỏng phía trên. Tương phản chữ trắng trên gradient ≥ 4,5:1 (kiểm điểm sáng nhất của gradient).
- **Giữ:** `h1` "Đăng nhập", nhãn "Tên đăng nhập", "Mật khẩu", nút "Đăng nhập" (loading "Đang đăng nhập…"), khóa 429, khối bảo trì khi `RESTORE_FAILED`, "Quên mật khẩu? Liên hệ quản trị.". Nút Hiện/Ẩn mật khẩu chuyển vào trong ô (19.7.2).
- **Trạng thái:** đang đăng nhập (nút loading), lỗi (`Callout danger` trên form), khóa 429 (`Callout warn` + đếm ngược), bảo trì (`Callout danger` thay form), hộp mật khẩu bắt buộc đổi (`ChangePasswordPage` cùng khung).
- **Nghiệm thu:** `auth.test.tsx`, `a11y.test.tsx`, `App.test.tsx` xanh; e2e `login()` xanh; `/403` hiện heading "Không có quyền truy cập"; `/404`; lỗi dựng trang (`RouteErrorBoundary`) hiện nút "Thử lại"/về trang chủ như cũ.

#### UI-R08 — Danh sách nhân sự

- **Tệp:** `pages/employees/{List,ExportDialog}.tsx`, `features/dynamic/FunctionFilter.tsx`.
- **Việc:** 19.6.1 đầy đủ: thanh công cụ + "Bộ lọc nâng cao (n)" gập, chip lọc, bảng 2 dòng có `Avatar`, đầu cột dính + cột 1 dính, `IconButton` Sửa, mật độ Thoáng/Gọn (P1), trạng thái; `FunctionFilter` giữ là nút "Lọc theo chức năng" mở khối (đổi thành popover/`Card` nổi — P1), `ExportDialog` trên `Modal` mới.
- **Không đổi:** key URL (`q, inRecords, unitId, departmentId, employeeTypeId, positionId, professionalTitleId, gender, status, ageFrom, ageTo, sort, page, pageSize, ff.*`), debounce 300ms, chuỗi trong 19.12 mục 3, nhãn "Tuổi từ phải ≤ tuổi đến", chặn xuất > 5.000.
- **Nghiệm thu:** `List.test.tsx` xanh; e2e (lọc theo chức năng, xuất Excel, tìm `NV001B`, `link NV002`) xanh; ở 1366×768 thấy ≥ 8 hàng không cuộn (khi không có chip); 5 trạng thái đúng 19.6.1(8); F5 giữ nguyên bộ lọc (URL), panel nâng cao tự mở nếu có điều kiện trong đó; Tab/Enter trên hàng mở hồ sơ.

#### UI-R09 — Hồ sơ nhân sự (xem)

- **Tệp:** `pages/employees/{View,EmployeeHistory,ByCode}.tsx`, thêm `pages/employees/ProfileHeader.tsx`, `features/dynamic/{RecordTab,FieldDisplay}.tsx` (hình thức), `components/ui/PhotoUpload.tsx` (chế độ `readOnly` lớn).
- **Việc:** 19.6.2; thay `StatusChip` cục bộ bằng `Badge`; breadcrumb thay liên kết "← Danh sách"; `InfoPanel` thành thẻ; tab Lịch sử dạng timeline (P1); `RecordTab` chuẩn mẫu bảng. `ByCode` (tra theo mã không thấy) dùng `EmptyState`.
- **Nghiệm thu:** `View.test.tsx`, `RecordTab.test.tsx`, e2e (heading `NV001B — …`, tab chức năng, cell, USER không có "Thêm"/"Xóa bản ghi") xanh; `h1` đúng định dạng "Mã — Họ tên"; thông tin nhanh chỉ hiện khi có giá trị; tải = skeleton đúng hình.

#### UI-R10 — Form hồ sơ + bản ghi chức năng + quy hoạch

- **Tệp:** `pages/employees/{Edit,EmployeeFields,ChangeStaffCodeDialog,employeeForm.ts (chỉ metadata nhóm nếu cần)}.tsx`, `features/dynamic/{RecordFormModal,FieldInput,LookupField}.tsx`, `pages/employees/planning/{PlanningTab,PlanningEntryModal}.tsx`, `components/ui/{PhotoUpload,FileUpload,LibraryPicker}.tsx`.
- **Việc:** 19.6.3: `FormSection`/`SectionNav`, thanh lưu dính đáy dạng thẻ nổi, ProfileHeader rút gọn có "Đổi ảnh" + "Đổi mã"; `RecordFormModal` → `Drawer` 560px (cùng `role="dialog"`); `PlanningEntryModal` giữ `Modal`.
- **Không đổi:** `employeeForm.ts` là nguồn nhóm/trường; `toPayload`/baseline, chặn rời trang, `Ctrl+S`, 409 phiên bản, 503 cổng ghi (mục 5.3–5.5); chuỗi 19.12 mục 4–5 (kể cả "Thêm bản ghi", "Lưu").
- **Nghiệm thu:** `Edit.test.tsx`, `dynamic.test.tsx`, `RecordTab.test.tsx`, `planning.test.tsx`, e2e (tạo nhân sự, thêm bản ghi kèm tệp, đổi mã, trùng mã báo lỗi) xanh; lỗi trường đưa focus vào ô đầu + mở tab chứa lỗi (như cũ); thanh lưu không che trường cuối ở 1366×768; mục lục chỉ ≥ 1280.

#### UI-R11 — Nhập Excel & lịch sử nhập

- **Tệp:** `pages/import/{ImportPage,FileDropZone,ImportResult,ImportOutcome,ImportErrorsTable,ImportHistory}.tsx`.
- **Việc:** 19.6.6 — `Stepper`, `FileDropZone`, `KpiCard` cho 7 thẻ, `Callout` cho kết quả; lịch sử nhập theo mẫu bảng + chi tiết trong `Drawer`.
- **Nghiệm thu:** `import.test.tsx`, `history.test.tsx` xanh (kể cả `getByTestId('import-file-input')` và `accept=".xlsx"`); e2e nhập Excel (chặn `.csv`, báo lỗi dòng/cột, sửa rồi nhập, "Chỉ cập nhật") xanh; tiến trình "Đang sao lưu…/Đang ghi…" và cảnh báo tệp > 2.000 dòng còn nguyên.

#### UI-R12 — Thống kê (và Tổng quan)

- **Tệp:** `pages/stats/{StatsPage,StatCard}.tsx`; **P1:** thêm `pages/dashboard/DashboardPage.tsx`, mục menu + route `/dashboard` (`router.tsx`, `Sidebar.tsx`).
- **Việc:** 19.6.5(a) (P0); 19.6.5(b) (P1, **chỉ khi Thuyen duyệt Q1**). Biểu đồ: thanh ngang CSS, donut bằng `conic-gradient` hoặc SVG `<circle stroke-dasharray>`, kèm bảng/legend (không chỉ màu).
- **Nghiệm thu:** `stats.test.tsx` xanh; e2e (`region` "Thống kê theo trường của chức năng", `cell` theo tên mục) xanh; thẻ lỗi độc lập (một thẻ lỗi không làm thẻ khác lỗi); tổng 0 → thông báo "Chưa có nhân sự đang làm việc"; dashboard không gọi API nào ngoài danh sách ở 19.6.5(b).

#### UI-R13 — Quy hoạch, chuẩn hóa chức vụ cũ, rà soát

- **Tệp:** `pages/planning/{PlanningListPage,PendingWorkHistoryPage,StaffPickerDialog}.tsx`, `pages/appointment/{ReviewPage,ReviewTable,CriteriaCell}.tsx`, `components/ui/{RankBadge,TermChip}.tsx`.
- **Việc:** mẫu bảng + bộ lọc (19.6.1), `Badge` cho cấp bậc/đạt-chưa đạt (chữ + icon `Check`/`X`/`Minus`, không chỉ màu), `Tabs` đạt/chưa đạt giữ tên ("Chưa đạt tiêu chuẩn"), "Kết quả cho: <chức vụ> (cấp N)" thành tiêu đề thẻ kết quả; `StaffPickerDialog` trên `Modal`.
- **Nghiệm thu:** `planning-list.test.tsx`, `pending.test.tsx`, `review.test.tsx` xanh; `planning.spec.ts` (phần Rà soát, Quy hoạch tại chính khoa/phòng, Xuất Excel) xanh; `CriteriaCell` vẫn đọc được bằng trình đọc màn hình (icon + chữ ẩn + lý do).

#### UI-R14 — Tiêu chuẩn chức vụ & nguồn dữ liệu tiêu chí

- **Tệp:** `pages/admin/position-standards/*`, `components/ui/{MultiCombobox,LibraryPicker}.tsx`.
- **Việc:** master–detail (19.6.4): danh sách chức vụ trái, panel phải với `Tabs` nhóm tiêu chuẩn; `StandardForm`/`StandardGroups`/`CertGroups`/`ProOptions` thành các `FormSection`; thanh [Lưu tiêu chuẩn] duy nhất primary, dính đáy < 640px (đang thiếu — FRONTEND-NOTES); `Combobox "Chức vụ"` cho < 1280px (đang thiếu).
- **Nghiệm thu:** `position-standards.test.tsx` xanh; toàn bộ phần tiêu chuẩn của `planning.spec.ts` (dòng 87–232) xanh; nhãn `Tiêu chuẩn <chức vụ>`, "Yêu cầu", "Tối thiểu…", "Chứng chỉ 1 – nhóm …" không đổi.

#### UI-R15 — Trang quản trị

- **Tệp:** `pages/admin/functions/*`, `pages/admin/lookups/*`, `pages/admin/users/*`, `pages/admin/audit/AuditPage.tsx`, `pages/admin/trash/TrashPage.tsx`, `pages/admin/system/{SystemPage,ConversionsCard}.tsx`, `pages/library/LibraryPage.tsx`.
- **Việc:** mẫu bảng (Gọn), `Card`/`CardHeader`, `Badge`, master–detail ở Danh mục/Chức năng; Hệ thống: thẻ cổng ghi dùng `Callout` + `KpiCard` (trạng thái, phiên bản), bảng sao lưu; Nhật ký: `DiffDialog` trong `Drawer`.
- **Nghiệm thu:** toàn bộ `*.test.tsx` trong `pages/admin` + `library.test.tsx` xanh; e2e (tạo chức năng 3 trường, "Trường (3)", xóa 2 bước, thùng rác khôi phục, `/admin/system?kind=PRE_IMPORT` có `table` "Bản sao lưu") xanh; USER vào `/admin/*` vẫn → `/403`.

#### UI-R16 — Rà soát cuối

- **Việc:** (1) quét toàn bộ trang ở 4 cỡ cửa sổ (19.8) + zoom 200%; (2) `jest-axe` thêm cho: danh sách, hồ sơ xem, form hồ sơ, hộp xóa, nhập Excel (bật lại `color-contrast` khi chạy trình duyệt thật bằng Playwright + axe nếu có; jsdom không đo được); (3) `grep` dọn lớp/chip/khối viết tay còn sót (19.3 #9), dọn mã chết (`.on-dark` nếu không còn dùng); (4) đo kích thước bundle (≤ mục 2.5 #7; không thêm gói ngoài `lucide-react`); (5) cập nhật `docs/FRONTEND-NOTES.md`, đánh dấu mục "Chưa làm" đã xong (popover lịch ngày vẫn chưa); (6) **Điều phối viên** (theo `CLAUDE.md`): đóng gói lại bản chạy Windows (`npm ci && npm run release:exe`), commit zip, kèm PR và chép sang `/mnt/project-files/hr-manager/release/` — không phải việc của coder UI.
- **Nghiệm thu:** toàn bộ `npm test`, `typecheck`, `lint`, `test:e2e` xanh; không lỗi serious/critical axe; danh sách kiểm 19.12 còn nguyên; ảnh chụp 10 trang chính ở 1366×768 đính vào PR.

#### UI-R17 — Chế độ tối (P2, chưa giao)

Theo 19.9; chỉ làm khi Thuyen đồng ý (Q5).

**Bản đồ nhanh tệp hiện có → task:**

| Tệp / thư mục | Task |
|---------------|------|
| `tailwind.config.ts`, `index.css` | R01 |
| `ui/{Button,Input,TextArea,Select,NumberInput,DateInput,Combobox,MultiCombobox,DepartmentCombobox,PositionCombobox,Checkbox,RadioGroup,Switch}` | R02 |
| `ui/{Modal,Toast,EmptyState,ConfirmDeleteDialog,PurgeDialog,VersionConflictDialog,UnsavedChangesGuard}`, `layout/SystemStatusBanner` | R03 |
| `ui/{Table,Pagination,Tabs,RankBadge,TermChip,StaffLabel,FileTypeIcon,PhotoUpload,FileStatusLink,CopyButton,FileDownloadButton,FileUpload,LibraryPicker}` | R04 (FileUpload/LibraryPicker hình thức: R10) |
| `layout/{Sidebar,AppLayout}` | R05 |
| `layout/{UserMenu,StaffCodeBox,PageHeader,usePageTitle}` + mọi trang thêm `breadcrumb` | R06 |
| `layout/AuthCard`, `pages/login/*`, `pages/errors/*`, `RouteErrorBoundary` | R07 |
| `pages/employees/{List,ExportDialog}`, `features/dynamic/FunctionFilter` | R08 |
| `pages/employees/{View,EmployeeHistory,ByCode}`, `features/dynamic/{RecordTab,FieldDisplay}` | R09 |
| `pages/employees/{Edit,EmployeeFields,ChangeStaffCodeDialog}`, `pages/employees/planning/*`, `features/dynamic/{RecordFormModal,FieldInput,LookupField}` | R10 |
| `pages/import/*` | R11 |
| `pages/stats/*` (+ `pages/dashboard/*` mới) | R12 |
| `pages/planning/*`, `pages/appointment/*` | R13 |
| `pages/admin/position-standards/*` | R14 |
| `pages/admin/{functions,lookups,users,audit,trash,system}/*`, `pages/library/*` | R15 |

---

### 19.14 Điểm mở cần Thuyen quyết (kèm mặc định đề xuất)

| # | Câu hỏi | Mặc định đề xuất |
|---|---------|------------------|
| Q1 | Có thêm trang **"Tổng quan" (`/dashboard`)** (chỉ giao diện, dùng API thống kê sẵn có) không? Có đặt làm trang đầu sau đăng nhập không? | **Có thêm** mục menu "Tổng quan" (UI-R12b, P1) nhưng **không** đổi trang đầu (vẫn `/employees`) để không phải sửa e2e |
| Q2 | Màu chủ đạo: **chàm** `#4F46E5` (đề xuất) hay giữ **xanh dương** `#2563EB` hiện tại, hay màu thương hiệu của đơn vị? | Chàm; đổi một dòng ở UI-R01 nếu có màu thương hiệu (cần số hex để tôi kiểm tương phản) |
| Q3 | Nhúng font (`Inter`/`Be Vietnam Pro`) hay giữ font hệ thống (`Segoe UI`)? | **Giữ font hệ thống** (0 KB, đồng nhất Windows); nhúng chỉ nếu muốn giống nhau 100% trên mọi máy (+~150 KB) |
| Q4 | Sidebar **sáng** (đề xuất) hay giữ **tối**? | Sáng; nếu muốn tối chỉ đổi 5 token `sidebar.*` ở UI-R01 và vài lớp chữ ở UI-R05 |
| Q5 | Có cần **chế độ tối** không? | **Không** đợt này (UI-R17 P2); vẫn chuẩn bị biến CSS |
| Q6 | Cho phép nhớ tùy chọn giao diện (thu gọn sidebar, mật độ bảng, nhóm menu gập) trong `localStorage` của từng trình duyệt? (không lưu lên máy chủ, không đổi backend) | **Có** |
| Q7 | Bảng danh sách nhân sự: mật độ mặc định **Thoáng** (52px, đẹp hơn, ~8 hàng ở 1366×768) hay **Gọn** (40px, ~11 hàng, gần Excel)? | **Thoáng** mặc định + công tắc Gọn nhớ theo trình duyệt |
| Q8 | Dưới 640px: có làm danh sách nhân sự dạng **thẻ** thay bảng cuộn ngang không? (phần mềm chạy LAN trên máy tính) | **Không** (P2); bảng cuộn ngang + cột 1 dính là đủ |
| Q9 | Tab Lịch sử thay đổi dạng **timeline** hay giữ bảng? | Timeline (P1); nếu thiếu thời gian giữ bảng + `Badge` |
| Q10 | Logo: dùng ô chữ "HR" tự vẽ (đề xuất) hay đơn vị có logo riêng (cần tệp SVG/PNG để đóng gói offline)? | Ô chữ "HR"; thay bằng logo của đơn vị khi có (đặt `frontend/public/logo.svg`, `Sidebar` đọc nếu tồn tại) |
| Q11 | Popover chọn lịch cho `DateInput` (đang gõ tay `dd/MM/yyyy`) — làm trong đợt này? | **Không** (ngoài phạm vi "không đổi chức năng"; để backlog) |
| Q12 | Ai chạy `jest-axe`/e2e/ảnh chụp nghiệm thu mỗi task — coder tự làm hay giao `tester` sau từng task? | Coder tự chạy test sẵn có; `tester` làm 1 vòng review thị giác + a11y sau UI-R16 theo CLAUDE.md |

---

### 19.15 Mockup tĩnh

Thư mục `docs/mockups/` (mở trực tiếp bằng trình duyệt, không cần mạng, không JS bắt buộc; chỉ cần `mockup.css` cùng thư mục):

| Tệp | Nội dung |
|-----|----------|
| `index.html` | Mục lục 4 mockup |
| `login.html` | Đăng nhập 2 cột (19.6.x/UI-R07) + biến thể lỗi |
| `dashboard.html` | Tổng quan: KPI, biểu đồ CSS, lối tắt, banner cổng ghi (UI-R12b) |
| `employees.html` | Danh sách nhân sự: toolbar, chip lọc, bảng, phân trang + bộ sưu tập trạng thái (tải/rỗng/lỗi) và toast/badge (UI-R04, R08) |
| `employee-profile.html` | Hồ sơ nhân sự: `ProfileHeader`, tab, thẻ thông tin (UI-R09) |
| `mockup.css` | Token (cùng giá trị 19.4) + thành phần dùng chung của mockup; **không** dùng trong ứng dụng |

Mockup chỉ là **tham chiếu thị giác**; khi mockup và văn bản mục 19 mâu thuẫn, **văn bản mục 19 thắng**. Màu/khoảng cách trong `mockup.css` đã khớp bảng 19.4.

---

## 20. Danh mục tùy biến và nhập Excel (DM-U01–U03) — 2026-12-08

> Người lập: ui-ux-designer. Phần này là **mục 20 của `docs/UI-SPEC.md`** (nối vào cuối; `docs/UI-SPEC-20.md` là bản gốc). Nguồn: `docs/PLAN-DANH-MUC.md` v1.0 (Q1–Q8, P1–P6, DM-US1–US8, API mục 3), `docs/UI-SPEC.md` mục 19 (design system v2: token 19.4, khung 19.5, mẫu trang 19.6, thành phần 19.7, responsive 19.8, a11y 19.10, bất biến 19.12), mục 8.9 (Danh mục chung cũ), 8.10 (Nhập Excel), 8.8/15.5 (FieldModal, FieldInput), nguồn tiêu chí (QH).
> Phạm vi: **chỉ thiết kế**, không viết code. Mục 19 là gốc về hình thức; mục 20 chỉ thêm màn hình/hành vi mới và **liệt kê rõ chỗ lệch** ở 20.12. Không có mockup HTML (bố cục ASCII đủ cho coder; nếu cần Thuyen duyệt thị giác sẽ bổ sung `docs/mockups/catalogs.html`).
> Quy ước ưu tiên: **(P0)** bắt buộc; **(P1)** nên có.
> **Mọi token, thành phần, nhãn nút, độ rộng** dùng đúng mục 19 (primary `#4F46E5`, `Card`, `Badge`, `Table density="compact"`, `Drawer`, `Modal`, `Callout`, `Stepper`, `KpiCard`, `EmptyState/ErrorState/Skeleton`, `ConfirmDeleteDialog`…). Không thêm màu, cỡ chữ, bo góc mới.

---

### 20.1 Luồng người dùng

**L1 — ADMIN dựng ví dụ lương (mục tiêu ≤ 15 phút, PLAN 1.1):**
`Quản trị › Danh mục` → [Tạo danh mục] "Xếp loại lương" (mã tự sinh `XEP_LOAI_LUONG`) → tab **Nhập Excel**: Tải mẫu → điền Mã/Tên → Tải lên → Xem trước (1 dòng trùng bị bỏ qua) → Xác nhận → Kết quả
→ [Tạo danh mục] "Bậc lương" → tab **Trường thông tin** → [Thêm trường] "Xếp loại" (Danh mục → Xếp loại lương), "Bậc" (Số nguyên 1–20), "Hệ số" (Số, 0–20) → tab **Biểu ghi** nhập `A1-1`… (Xếp loại chọn từ danh mục)
→ chọn "Chức danh nghề nghiệp" (hệ thống) → Trường thông tin → thêm "Xếp loại lương" (Danh mục)
→ `Quản trị › Chức năng › Diễn biến lương › Trường` → [Thêm trường] Xếp loại (Danh mục) → Bậc lương (Danh mục, **Lọc theo** Xếp loại) → Hệ số (Thông tin theo liên kết: từ Bậc lương lấy Hệ số).

**L2 — USER nhập bản ghi phụ thuộc:** hồ sơ › tab chức năng › [Thêm bản ghi] → chọn Xếp loại → ô Bậc mở khóa, chỉ liệt kê bậc thuộc xếp loại → chọn Bậc → Hệ số tự hiện (chỉ đọc) → Lưu.

**L3 — ADMIN xóa danh mục đang dùng:** Danh mục `XEP_LOAI_LUONG` › ⋯ › Xóa → **chặn ở bước 1** → `UsageDialog` liệt kê nơi dùng → [Ẩn thay vì xóa] (hoặc [Đóng], gỡ liên kết rồi xóa lại).

**L4 — Sau nâng cấp (ADMIN):** `Quản trị › Hệ thống` thấy thẻ "Chuyển đổi danh mục (CATALOG_UNIFY_V1)" → xem tên danh mục bị đổi/giá trị mồ côi → `Quản trị › Danh mục` thấy danh mục "từ chức năng X" ở nhóm Tùy biến.

**L5 — Nguồn tiêu chí:** `Quản trị › Nguồn dữ liệu tiêu chí` › tiêu chí PRO/POLITICAL/MGMT_CERT → Chức năng → Trường (chỉ trường kiểu Danh mục) → bảng bậc nạp từ danh mục đích.

---

### 20.2 Danh sách màn hình và route

| # | Màn hình | Route | Quyền | Task |
|---|----------|-------|-------|------|
| S1 | Trang Danh mục (cột trái + panel phải: 3 tab) | `/admin/catalogs?c=<mã danh mục>&tab=items\|fields\|import` | ADMIN; USER → `/403` | DM-U01 |
| S1a | Nhóm "Đơn vị, Khoa/phòng" (giữ hành vi 8.9) | `/admin/catalogs?c=@unit` / `?c=@department` | ADMIN | DM-U01 |
| S2 | Modal tạo/sửa danh mục | (modal trên S1) | ADMIN | DM-U01 |
| S3 | Drawer biểu ghi (động) | (drawer trên S1) | ADMIN | DM-U01 |
| S4 | Hộp thoại nơi dùng `UsageDialog` | (modal; dùng ở S1, S6, Thùng rác khi 409) | ADMIN | DM-U01 |
| S5 | `FieldModal` dùng chung (danh mục và chức năng) | (modal trên S1 tab Trường, và trên `/admin/functions/:id`) | ADMIN | DM-U02 |
| S6 | Hành vi ô phụ thuộc/chỉ đọc trong form nhập và bảng | `RecordFormModal` (Drawer), `ItemDrawer`, `RecordTab`, trang xem | mọi (ghi: theo quyền hiện có) | DM-U02 |
| S7 | Tab "Nhập Excel" của danh mục | `/admin/catalogs?c=<mã>&tab=import` | ADMIN (USER: không thấy tab, vào qua URL → `/403`) | DM-U03 |
| S8 | Lịch sử nhập có mục "Danh mục" | `/import/history?target=catalog` | ADMIN | DM-U03 |
| S9 | Thẻ chuyển đổi trên Hệ thống | `/admin/system` | ADMIN | DM-U03 |
| S10 | Nguồn tiêu chí lọc trường kiểu Danh mục | `/admin/criteria-sources` | đọc mọi, ghi ADMIN | DM-U03 |

- `/admin/lookups` **chuyển hướng** (replace) sang `/admin/catalogs`; `/admin/lookups?type=X` (nếu có) → `?c=X`. Mục menu "Danh mục" (icon `BookOpen`, nhóm Quản trị) giữ tên, trỏ `/admin/catalogs`; breadcrumb **Quản trị › Danh mục** [› `<tên danh mục>`].
- Trạng thái chọn nằm trên URL (`c`, `tab`) để F5 và liên kết từ `UsageDialog` hoạt động. Không có `c` → chọn danh mục đầu tiên của nhóm đầu có dữ liệu ("Danh mục tùy biến" nếu có, ngược lại hệ thống).
- Các liên kết cũ trỏ `/admin/lookups` (mục 8 dòng ~1081 "danh mục rỗng → liên kết tới /admin/lookups") đổi thành `/admin/catalogs?c=<type>`.

---

### 20.3 S1 — Trang Danh mục (DM-U01)

Dùng mẫu master–detail 19.6.4. `PageHeader`: title "Danh mục", description "Danh mục dùng làm nguồn chọn trong hồ sơ, chức năng và tiêu chuẩn.", actions: **[+ Tạo danh mục]** (primary duy nhất của trang; chỉ ADMIN).

```
 Quản trị › Danh mục
 Danh mục                                                               [+ Tạo danh mục]
 Danh mục dùng làm nguồn chọn trong hồ sơ, chức năng và tiêu chuẩn.
 ┌ Cột trái 300px (Card) ─┐ ┌ Panel phải (Card) ───────────────────────────────────────────┐
 │ [🔍 Tìm danh mục…    ] │ │ Bậc lương  BAC_LUONG  (Tùy biến)                [Sửa] [⋯]   │
 │ ☐ Hiện danh mục đã ẩn  │ │ Bảng bậc và hệ số lương.                                      │
 │                        │ │ ─────────────────────────────────────────────────────────────│
 │ ĐƠN VỊ, KHOA/PHÒNG     │ │ Biểu ghi (12) │ Trường thông tin (3) │ Nhập Excel            │ ← Tabs
 │  Đơn vị                │ │ ─────────────────────────────────────────────────────────────│
 │  Khoa/phòng            │ │ [🔍 Tìm mã, tên, giá trị…]  ☐ Hiện đã ẩn   12 biểu ghi       │
 │ DANH MỤC HỆ THỐNG      │ │                                          [+ Thêm biểu ghi]    │
 │ 🔒 Chức vụ         (9) │ │ Mã    │ Tên      │ Xếp loại │ Bậc │ Hệ số │ Thứ tự│Hiện│ ⋯    │
 │ 🔒 Chức danh NN   (24) │ │ A1-1  │ A1 bậc 1 │ A1       │ 1   │ 2,34  │ 10    │ ◉  │ ✎ ⋯  │
 │ 🔒 …                   │ │ A1-2  │ …        │ A1       │ 2   │ 2,67  │ 20    │ ◉  │ ✎ ⋯  │
 │ DANH MỤC TÙY BIẾN      │ └──────────────────────────────────────────────────────────────┘
 │ ▸ Bậc lương       (12) │
 │ ▸ Xếp loại lương   (2) │
 │ ▸ Loại bằng (Trình độ  │
 │    chuyên môn)    (5)  │
 │    từ chức năng …      │
 └────────────────────────┘
```

**Cột trái (`Card`, rộng 300px, cuộn riêng, `nav aria-label="Danh sách danh mục"`):**
- Ô tìm (lọc client theo tên + mã, không dấu). Công tắc "Hiện danh mục đã ẩn" (lưu `includeInactive`).
- 3 nhóm, tiêu đề nhóm là `h3` 12px/600 `ink-600` (chữ in hoa viết sẵn trong DOM, như tiêu đề sidebar):
  1. **ĐƠN VỊ, KHOA/PHÒNG** — hai mục cố định "Đơn vị", "Khoa/phòng" (không có số đếm, không có Trường/Nhập Excel).
  2. **DANH MỤC HỆ THỐNG** — 15 mục `isSystem`, theo thứ tự backend, icon `Lock` 14px `ink-400` + chữ ẩn "(danh mục hệ thống)".
  3. **DANH MỤC TÙY BIẾN** — `origin` = `CUSTOM` và `FUNCTION`, sắp theo `sortOrder` rồi tên. Mục `FUNCTION` có dòng phụ 12px `ink-600`: "từ chức năng <tên chức năng>" (`originFunction`).
- Mỗi mục: cao 36px (hai dòng 48px nếu có dòng phụ), tên 14px/500 + `Badge neutral size=sm` số biểu ghi (`itemCount`); mã `font-mono` 12px chỉ hiện ở dòng phụ khi tên bị cắt (có `title`). Mục chọn: nền `primary-50`, chữ `primary-700`, `aria-current="true"`; mục đã ẩn: chữ `ink-600` + `Badge neutral` "Đã ẩn".
- Bấm mục = đổi `c` (không tải lại trang); phím: Tab/Enter, không cần mũi tên.
- Nhóm không có mục nào (khi lọc): ẩn tiêu đề nhóm; nhóm Tùy biến rỗng hoàn toàn: dòng mờ "Chưa có danh mục tùy biến. Bấm Tạo danh mục để bắt đầu." (đây chỉ là gợi ý trong cột; panel phải vẫn hiện danh mục đang chọn).

**Panel phải (`Card`):**
- `CardHeader`: tên (18px/600) + mã `font-mono` trong chip `neutral` + `Badge`: "Hệ thống" (`info`, icon `Lock`), "Tùy biến" (`neutral`), "Từ chức năng X" (`neutral`), "Đã ẩn" (`neutral`). Dòng mô tả 14px `ink-600` (nếu có). Actions: **[Sửa]** (secondary) và `⋯` (`IconButton` `aria-label="Thao tác khác"`, menu: "Ẩn danh mục"/"Hiện lại danh mục", "Xem nơi dùng", vạch, "Xóa danh mục" kiểu `danger`). Không có nút primary ở header panel (primary của trang đã là Tạo danh mục; trong mỗi tab có primary riêng của tab — vùng khác nhau, theo quy tắc 19.7.1).
- Danh mục hệ thống: "Ẩn danh mục" và "Xóa danh mục" **vẫn hiện nhưng `aria-disabled`**, nền xám; ngay dưới header là `Callout tone="info"` nhỏ: "Danh mục hệ thống gắn với cột trong hồ sơ nhân sự nên không xóa hoặc ẩn được. Bạn vẫn đổi được tên, mô tả, thứ tự và thêm trường thông tin." Mục menu bị khóa có `aria-describedby` trỏ tới Callout.
- `Tabs` (kiểu mới 19.7): "Biểu ghi (n)", "Trường thông tin (n)", "Nhập Excel" (tab cuối **chỉ ADMIN**, không render với USER). Số đếm từ `itemCount`, `fieldCount`. Chuyển tab giữ `c`, đổi `tab`.
- S1a (Đơn vị, Khoa/phòng): panel phải giữ nguyên **8.9** (bảng Mã/Tên/Thứ tự/Hiển thị/Thao tác, "Khoa/phòng" có Combobox Đơn vị bắt buộc ở đầu bảng), chỉ đổi hình thức theo 19.6.1 (`Card`, `Table compact`, `IconButton`). Không có tab, không có trường.

**Trạng thái S1:**

| Trạng thái | Hiển thị |
|-----------|----------|
| Đang tải danh sách | Cột trái: 3 nhóm `Skeleton` (8 thanh); panel: `SkeletonCard` (header + bảng 6 hàng); `aria-busy`, chữ ẩn "Đang tải danh mục…" |
| Rỗng (không danh mục nào khớp ô tìm) | Cột trái: "Không có danh mục khớp "<từ khóa>"" + liên kết "Xóa tìm kiếm"; panel giữ danh mục đang chọn nếu còn |
| Rỗng (chưa có danh mục nào được chọn — vd xóa hết tùy biến và chưa có `c`) | Panel: `EmptyState` icon `BookOpen`, "Chọn một danh mục ở cột bên trái" (ADMIN: kèm [Tạo danh mục] **nếu** chưa có nút primary hiển thị — thực tế nút ở header đã có nên bỏ) |
| Lỗi tải danh sách | `ErrorState` trong panel "Không tải được danh mục" + "Thử lại"; cột trái "Không tải được" + nút nhỏ "Thử lại" |
| Lỗi tải 1 danh mục (404, đã xóa) | `ResourceNotFound` trong panel: "Danh mục không tồn tại hoặc đã bị xóa." + liên kết "Về danh sách danh mục"; cột trái bỏ chọn |
| Thành công | Toast: "Đã tạo danh mục "<tên>"", "Đã lưu danh mục", "Đã ẩn danh mục", "Đã hiện lại danh mục", "Đã chuyển danh mục vào Thùng rác" |
| Không có quyền | USER vào route → `/403` "Không có quyền truy cập" (guard ở router; menu nhóm Quản trị vốn đã ẩn) |
| 503 cổng ghi (đang nhập/khôi phục) | Mọi nút ghi: toast lỗi + "Thử lại" như 5.4; modal giữ mở |

**Responsive S1:** ≥ 1024 hai cột. < 1024: cột trái thành **Combobox "Chọn danh mục"** (nhóm bằng tiêu đề trong popup, ô tìm trong popup) đặt trên panel; panel toàn chiều rộng; `Tabs` cuộn ngang. < 640: nút [Tạo danh mục] rộng 100% dưới tiêu đề; `Table` cuộn ngang, cột Mã dính trái; `Drawer`/`Modal` toàn màn hình.

---

### 20.4 S2 — Modal tạo/sửa danh mục

`Modal` kích thước `md` (576px). Tiêu đề "Tạo danh mục" / "Sửa danh mục". Chân: [Hủy] (secondary), **[Lưu]** (primary). Không có chặn rời trang (modal ngắn) nhưng Esc khi đã sửa hỏi lại theo `UnsavedChangesGuard`.

| Trường | Điều khiển | Quy tắc |
|--------|-----------|---------|
| **Tên danh mục \*** | `Input`, ≤ 100 | Trống → "Nhập tên danh mục" |
| **Mã danh mục \*** | `Input` `font-mono`, tự IN HOA, ≤ 50 | Khi tạo: **tự sinh từ tên** theo thời gian thực (bỏ dấu, `Đ→D`, in hoa, ký tự ngoài A–Z0–9 → `_`, gộp `_`, cắt `_` đầu/cuối, bắt đầu bằng số → tiền tố `DM_`, ≤ 50). Người dùng **sửa được trước khi lưu**; một khi gõ tay vào ô mã thì ngừng đồng bộ (hiện nút nhỏ "Sinh lại từ tên"). Khi sửa danh mục đã tạo: ô **khóa** (`readOnly`, nền `surface-muted`) + hint "Mã không đổi được sau khi tạo vì các trường liên kết dùng mã này." Hint khi tạo: "Dùng chữ in hoa, số và dấu _, bắt đầu bằng chữ." |
| Mô tả | `TextArea` 3 dòng, ≤ 500 | Tùy chọn |
| Thứ tự | `NumberInput` | Chỉ khi **sửa** (tạo mới tự đặt cuối) |
| Hiển thị | `Switch` | Chỉ khi sửa, và **không** với danh mục hệ thống (ẩn công tắc, thay bằng chữ "Danh mục hệ thống luôn hiển thị") |

Xem trước dưới ô mã khi tạo: dòng 12px `ink-600` "Mã sẽ là: `XEP_LOAI_LUONG`" (cập nhật tức thì, `aria-live="polite"`).

**Lỗi (đặt dưới ô, `role="alert"`, icon + chữ):**
- 400 `code` sai mẫu: "Mã gồm chữ in hoa A–Z, số và dấu _, bắt đầu bằng chữ, dài 2–50 ký tự."
- 400 thiếu/quá dài tên: "Nhập tên danh mục (tối đa 100 ký tự)."
- 409 tên trùng: "Đã có danh mục tên này. Hãy chọn tên khác." (nếu backend nêu đã xóa: thêm "Danh mục cùng tên đang ở Thùng rác — khôi phục thay vì tạo mới." + liên kết `/admin/trash`).
- 409 mã trùng: "Mã này đã được dùng (có thể bởi danh mục đã xóa — xem Thùng rác). Hãy đổi mã."
- 409 quá 200 danh mục: `Callout warn` đầu modal "Đã đạt tối đa 200 danh mục. Hãy xóa hoặc ẩn danh mục không dùng."
- 409 `VERSION_CONFLICT`: `VersionConflictDialog` như 5.3.
- 409 hệ thống khi ẩn: không xảy ra (công tắc ẩn đã bị loại).
- 400 gửi `code` khi sửa: không xảy ra (ô khóa; không gửi `code` ở PATCH).

**5 trạng thái modal:** đang tải (khi sửa: skeleton 3 ô đến khi có dữ liệu); lỗi tải (ErrorState trong modal + Thử lại); đang lưu (nút "Đang lưu…", modal `busy`); thành công (đóng + toast + chọn danh mục vừa tạo `c=<mã>`, `tab=fields`); không quyền (modal không mở được; USER không có nút).

**Xóa danh mục** (`⋯ › Xóa danh mục`): `ConfirmDeleteDialog` entity `lookupCatalog`, confirmText = **mã**, impact: "Danh mục có N biểu ghi và M trường sẽ vào Thùng rác." Nếu **bước 1 trả 409 `CATALOG_IN_USE`** → không mở hộp xóa mà mở **`UsageDialog`** (20.7). Xóa xong → toast "Đã chuyển vào Thùng rác", chọn mục kế.

---

### 20.5 Tab "Biểu ghi" và Drawer biểu ghi (DM-U01)

**Tab Biểu ghi** (mẫu bảng 19.6.1, `Table density="compact"`, `stickyFirstColumn`):
- Thanh công cụ: `Input type=search` nhãn "Tìm biểu ghi" (tìm không dấu trên mã, tên, giá trị văn bản, tên liên kết — gọi `q`), checkbox "Hiện biểu ghi đã ẩn", số lượng "12 biểu ghi" (`aria-live="polite"`), **[+ Thêm biểu ghi]** (primary duy nhất của tab, chỉ ADMIN).
- **Cột:** Mã (`font-mono`, dính trái), Tên, **cột động** cho mọi trường `showInList` theo `sortOrder` (tối đa 4 cột động hiển thị ở ≥ 1280; ≥ 5 thì phần còn lại chỉ xem trong Drawer; < 1280 tối đa 2), Thứ tự, Hiển thị (`Switch`, đổi = PATCH `isActive`, không gửi `data`), Thao tác (`IconButton` Sửa; `⋯`: Ẩn/Hiện, Xóa). POSITION (Chức vụ) có thêm cột **Cấp bậc** (như hiện nay; chỉ danh mục này); mục `KHONG` khóa Sửa/Ẩn/Xóa như cũ kèm tooltip "Mục hệ thống".
- **Hiển thị giá trị:** văn bản; số theo `vi-VN` (dấu phẩy thập phân, `tabular-nums`, căn phải); ngày `dd/MM/yyyy`; checkbox "Có"/"Không" (`Badge success`/`neutral`, có chữ); **liên kết** = `refs[key].display`; nếu `isActive=false` → thêm hậu tố ` (đã ẩn)` nghiêng `ink-600`, nếu `deleted` → ` (đã xóa)`; giá trị liên kết trỏ id không tìm thấy → "(không rõ)"; `lookup_attr` lấy từ `attrs[key]`, trống "—". Ô trống: "—" (`aria-label="Chưa có dữ liệu"`).
- Sắp xếp client theo mọi cột (≤ 5.000 dòng; một lần GET), mặc định `sortOrder`. Phân trang trong thẻ, 50 dòng/trang (`Pagination`).
- Biểu ghi ẩn: dòng chữ `ink-600` + `Badge neutral` "Đã ẩn" cạnh tên.

**Drawer biểu ghi** (`Drawer` 560px, `role="dialog"`, tiêu đề "Thêm biểu ghi — <tên danh mục>" / "Sửa biểu ghi — <mã>"): lý do dùng Drawer thay Modal (lệch nhẹ 19.6.3): form có thể tới 20 trường động, cùng mẫu `RecordFormModal` (19.6.2).

```
 Sửa biểu ghi — A1-2                                              ✕
 ────────────────────────────────────────────────────────────────
 Mã *            [A1-2        ] (khóa khi sửa)
 Tên *           [A1 bậc 2                              ]
 Thứ tự          [20]      Hiển thị  ◉
 ── Thông tin riêng ───────────────────────────────────────────
 Xếp loại        [A1 – Viên chức loại A1            ▾]
 Bậc             [2                                   ]   (1–20)
 Hệ số           [2,67                                ]   (0–20)
 ────────────────────────────────────────────────────────────────
                                                   [Hủy]  [Lưu]
```

- Phần trên: Mã (khóa khi sửa), Tên, Thứ tự, Hiển thị; POSITION thêm "Cấp bậc". Phần "Thông tin riêng": dùng chung **`FieldInput`/bộ nhập DM-F03** cho trường động (kể cả `lookup` có lọc phụ thuộc và `lookup_attr` chỉ đọc — 20.6). Danh mục chưa có trường: ẩn phần này.
- **Gửi dữ liệu — quy tắc M2 (bắt buộc):** khi **sửa** biểu ghi, `PATCH /api/lookups/:type/:id` phải gửi **đủ toàn bộ `data`** (thay thế nguyên khối, không merge ở server), cụ thể:
  1. Khởi tạo `formData` = bản sao **nguyên** `item.data` đã tải (gồm cả khóa của trường đã xóa mềm hoặc không hiển thị trong form — **giữ nguyên, không bỏ rơi**).
  2. Ghi đè các khóa người dùng sửa; trường người dùng **xóa trống** → **bỏ khóa đó** khỏi `data` (không gửi chuỗi rỗng; điểm mở U2).
  3. **Không** gửi khóa `lookup_attr` (chỉ đọc) và không gửi `attrs/refs`.
  4. Gửi kèm `version` của biểu ghi, `code` không gửi, `name`, `sortOrder`, `isActive`.
  5. Giữ nguyên giá trị liên kết đã ẩn/xóa nếu người dùng không đổi (hiển thị "(đã ẩn)" trong ô; backend chấp nhận).
  Các thao tác chỉ đổi 1 thuộc tính (công tắc Hiển thị, nút Ẩn/Hiện) **không** gửi `data` (PATCH chỉ `{isActive, version}`) để không vô tình ghi đè.
  Khi tạo mới: gửi `data` chỉ chứa trường có giá trị. Test RTL (DM-F04) phải kiểm: sửa 1 trường, `data` gửi đi vẫn còn đủ các khóa cũ.
- **Lỗi:** 400 `data.<key>` → dưới ô tương ứng (tên trường hiển thị = nhãn); 400 `name`/`code`; 409 mã trùng: "Mã đã có trong danh mục này (kể cả biểu ghi đã xóa — xem Thùng rác)."; 409 `VERSION_CONFLICT` → `VersionConflictDialog`; 409 `CATALOG_ITEM_IN_USE` (khi xóa) → `UsageDialog`; trỏ chính nó: "Biểu ghi không được liên kết tới chính nó."
- Chặn rời khi chưa lưu (`UnsavedChangesGuard`); `Ctrl+S` lưu.
- **Xóa biểu ghi:** `ConfirmDeleteDialog` entity `lookup`, confirmText = mã; bước 1 trả 409 → `UsageDialog` (có nút "Ẩn thay vì xóa").

**Trạng thái tab Biểu ghi:**

| Trạng thái | Hiển thị |
|-----------|----------|
| Đang tải | `Table` skeleton 8 hàng, cột đúng số cột động |
| Rỗng (danh mục chưa có biểu ghi) | `EmptyState` "Danh mục này chưa có biểu ghi nào" + [Thêm biểu ghi]; ADMIN thêm liên kết "Nhập từ Excel" (chuyển sang `tab=import`) |
| Rỗng có tìm kiếm | "Không tìm thấy biểu ghi khớp" + [Xóa tìm kiếm] |
| Lỗi | `ErrorState` "Không tải được biểu ghi" + Thử lại |
| Thành công | Toast "Đã thêm biểu ghi", "Đã lưu", "Đã ẩn", "Đã chuyển vào Thùng rác" |
| Không quyền | USER không vào được trang (`/403`) — nên không có nút ghi; (USER vẫn đọc biểu ghi qua combobox ở form khác) |

**Responsive:** < 1024 cột động tối đa 1; < 640 bảng cuộn ngang, cột Mã dính trái, hành động ở `⋯`; Drawer toàn màn hình, nút Lưu dính đáy chia đôi chiều ngang.

---

### 20.6 S5/S6 — Thiết kế trường dùng chung và hành vi ô phụ thuộc (DM-U02)

#### 20.6.1 Tab "Trường thông tin" của danh mục

```
 Trường thông tin của "Bậc lương"                     3/20 trường        [+ Thêm trường]
 ┌ Thứ tự │ Nhãn     │ Khóa (key) │ Kiểu              │ Chi tiết                    │ Hiện ở bảng │ ⋯ ┐
 │ ↑ ↓ 1  │ Xếp loại │ xep_loai   │ Danh mục          │ → Xếp loại lương            │ ◉           │ ✎ 🗑│
 │ ↑ ↓ 2  │ Bậc      │ bac        │ Số                │ nguyên, 1–20                │ ◉           │ ✎ 🗑│
 │ ↑ ↓ 3  │ Hệ số    │ he_so      │ Số                │ 0–20                        │ ◉           │ ✎ 🗑│
```
- Chi tiết: Danh mục → "→ <tên danh mục đích> · hiển thị <Mã/Tên/nhãn trường> · lọc theo <nhãn nguồn>"; Thông tin theo liên kết → "Lấy <Hệ số> từ <Bậc lương>"; Số → "nguyên, min–max"; Văn bản → "nhiều dòng, ≤ N ký tự".
- Sắp xếp bằng nút ↑/↓ (`IconButton`, `aria-label="Chuyển lên"/"Chuyển xuống"`, gọi `PUT …/fields/order`); không kéo thả (đơn giản, cùng hành vi mobile).
- "Hiện ở bảng" = `showInList` (Switch). Bộ đếm "n/20"; ở 20 trường nút [Thêm trường] `aria-disabled` + hint "Đã đạt tối đa 20 trường."
- Danh mục hệ thống: `Callout info` đầu tab "Mã và Tên là hai cột có sẵn. Trường thêm ở đây chỉ lưu trong danh mục, không thêm cột vào hồ sơ nhân sự."
- Xóa trường: `ConfirmDeleteDialog` entity `lookupField`; 409 (đang được trường khác tham chiếu qua `filter`, `lookup_attr`, trường hiển thị) → `UsageDialog` (chỉ nút [Đóng]).
- Trạng thái: tải (skeleton 3 hàng); rỗng `EmptyState` "Danh mục chưa có trường thông tin" + [Thêm trường] ("Mã và Tên luôn có sẵn."); lỗi `ErrorState`; thành công toast "Đã thêm trường", "Đã lưu trường", "Đã chuyển trường vào Thùng rác — dữ liệu giữ nguyên, khôi phục được"; không quyền như S1. Responsive < 1024: bảng cuộn ngang; ↑/↓ luôn hiện.

#### 20.6.2 `FieldModal` dùng chung (danh mục và chức năng)

`Modal` `md` (`lg` 768px khi mở "Xem trước" cạnh bên ở ≥ 1024). Hai ngữ cảnh dùng **cùng một component** (`CatalogFieldModal` bọc `FieldModal`): `context="catalog"` hoặc `"function"`. Chân: [Hủy], **[Lưu]** (primary). Giữ nhãn hiện có: "Nhãn", "Kiểu" (`<select>` thật), "Bắt buộc" (checkbox, chỉ ngữ cảnh chức năng), "Cho phép lọc" (chỉ chức năng), "Hiện ở bảng".

**Trường chung:**
- **Nhãn \*** (≤ 100). Khóa (`key`) sinh từ nhãn khi tạo, hiện dòng "Khóa: `xep_loai`" 12px dưới ô (không sửa; khi sửa nhãn khóa không đổi).
- **Kiểu \*** (`<select>`, giá trị/ nhãn):

| Kiểu (API) | Nhãn hiển thị | Danh mục | Chức năng |
|-----------|---------------|:---:|:---:|
| `text` | Văn bản | có | có |
| `number` | Số | có | có |
| `date` | Ngày | có | có |
| `checkbox` | Có/không | có | có |
| `lookup` | **Danh mục** | có | có |
| `lookup_attr` | **Thông tin theo liên kết** | có | có |
| `file` | Tệp đính kèm | **không** | có |
| `catalog` | ~~Danh mục riêng~~ | — | **bỏ** (đã gộp vào Danh mục) |

  Hint dưới ô Kiểu: "Không đổi được kiểu khi trường đã có dữ liệu — hãy tạo trường mới." Ngữ cảnh chức năng, chọn "Danh mục": thêm dòng 12px "Kiểu "Danh mục riêng" đã gộp vào Danh mục. Danh mục cũ của chức năng nằm ở Quản trị › Danh mục." (kèm liên kết).
- **Bắt buộc**, **Cho phép lọc** (chỉ chức năng). Với `lookup_attr`: cả hai bị **ẩn** và thay bằng dòng "Trường này chỉ để xem, không bắt buộc và không dùng để lọc." (backend 400 nếu gửi). Trường **chỉ đọc không xuất hiện trong biểu mẫu nhập Excel của chức năng** (ghi ở hint).
- **Hiện ở bảng** (Switch, mặc định bật).

**Khối theo kiểu:**

*Văn bản:* "Nhiều dòng" (checkbox), "Độ dài tối đa". *Số:* "Số nguyên" (checkbox), "Tối thiểu", "Tối đa". *Ngày/Có-không:* không có tùy chọn.

*Danh mục (`lookup`):*
1. **Danh mục nguồn \*** — `Combobox`, nguồn `GET /api/lookups/types` (chỉ danh mục **đang hoạt động**, chưa xóa), option "<Tên>" + dòng phụ mã `font-mono`; nhóm bằng tiêu đề: "Danh mục hệ thống" / "Danh mục tùy biến". Ngữ cảnh danh mục: có thể chọn **chính danh mục đang sửa** (P6), option ghi "(chính danh mục này)" và hint "Một biểu ghi không được liên kết tới chính nó." Lỗi 400 (ẩn/xóa/không tồn tại): "Chọn một danh mục đang hoạt động."
2. **Trường hiển thị** — `Select`: "Tên" (mặc định), "Mã", rồi nhãn các trường `text|number|date` của danh mục đích (nạp `GET /api/lookup-catalogs/:id`). Hint: "Nội dung hiện trong ô chọn và trong bảng. Mặc định là Tên." Đổi danh mục nguồn → đặt lại "Tên".
3. **Lọc theo** (tùy chọn) — Switch "Chỉ hiện lựa chọn thuộc giá trị của trường khác"; bật mới hiện 2 ô, **chỉ liệt kê lựa chọn hợp lệ**:
   - **Trường nguồn \*** — các trường `lookup` **khác** trong cùng danh mục/chức năng (loại chính nó, loại trường tạo vòng phụ thuộc: trường mà chính nó đang lọc theo). Không có trường nào → công tắc `aria-disabled` + hint "Cần có trường Danh mục khác trong cùng nơi này (ví dụ Xếp loại) trước khi lọc."
   - **Trường đối chiếu \*** — các trường `lookup` của **danh mục nguồn** mà **trỏ cùng danh mục** với trường nguồn đã chọn (vd Bậc lương.Xếp loại ↔ Xếp loại lương). Chưa chọn nguồn: khóa + "Chọn trường nguồn trước." Không có: "Danh mục <tên> không có trường nào liên kết tới <danh mục của nguồn> nên chưa lọc được." (có liên kết "Thêm trường cho <tên>" → `/admin/catalogs?c=…&tab=fields`).
   - Dòng diễn giải sống: "Ô Bậc lương chỉ hiện biểu ghi có **Xếp loại** trùng với giá trị đã chọn ở ô **Xếp loại**." (`aria-live="polite"`).
   - Đổi danh mục nguồn → xóa Lọc theo (thông báo nhỏ "Đã bỏ cài đặt lọc vì đổi danh mục nguồn").

*Thông tin theo liên kết (`lookup_attr`):*
1. **Lấy từ trường \*** — các trường `lookup` cùng nơi (vd "Bậc lương"). Không có → "Cần có trường Danh mục trước."
2. **Thông tin cần hiện \*** — danh sách theo danh mục đích của trường đã chọn: "Mã", "Tên", rồi mọi trường `text|number|date|checkbox|lookup` (không gồm Thông tin theo liên kết). Chưa chọn nguồn → khóa.
3. Hint cố định: "Giá trị lấy theo danh mục tại thời điểm xem, không lưu riêng trong từng bản ghi. Đổi hệ số trong danh mục thì mọi bản ghi cũ hiện hệ số mới." (P2; chữ này **phải hiện** để tránh hiểu nhầm lịch sử lương.)

**Xem trước** (panel phải ở ≥ 1024, dưới form khi nhỏ hơn; tiêu đề "Xem trước ô nhập"): vẽ đúng `FieldInput` ở 3 trạng thái nhỏ: (a) bình thường; (b) với `lookup` có lọc: ô bị khóa + hint "Chọn <Xếp loại> trước"; (c) `lookup_attr`: ô chỉ đọc "—". Dữ liệu mẫu lấy tối đa 3 biểu ghi thật của danh mục đích (nếu tải được; không tải được thì chỉ vẽ khung, không lỗi). Chỉ trình bày, không lưu.

**Lỗi 400/409 → vị trí:** `label` (dưới Nhãn); `type` ("Kiểu không hợp lệ" — vd chức năng chọn `catalog` cũ: **"Kiểu Danh mục riêng đã gộp vào Danh mục — hãy chọn kiểu Danh mục."**); `options.lookupType`; `options.displayFieldKey` ("Trường hiển thị không thuộc danh mục nguồn"); `options.filter` ("Lọc không hợp lệ — hai trường phải liên kết tới cùng một danh mục"; vòng: "Hai trường không được lọc theo nhau"); `options.sourceFieldKey/targetFieldKey` của `lookup_attr`; 409 `FIELD_TYPE_LOCKED`/đổi đích có dữ liệu → `Callout danger` đầu modal "Trường đã có dữ liệu nên không đổi kiểu hoặc danh mục nguồn được. Hãy tạo trường mới."; quá 20 trường (409) / key dành riêng (400: "Nhãn này trùng tên dành riêng của hệ thống. Hãy đổi nhãn."); 409 xóa trường bị tham chiếu → `UsageDialog`.

**Trạng thái modal:** tải danh mục nguồn (Combobox "Đang tải…" + skeleton); danh sách danh mục rỗng ("Chưa có danh mục nào để chọn" + liên kết Tạo danh mục); lỗi tải (hint đỏ + Thử lại nhỏ, vẫn lưu được kiểu khác); đang lưu; thành công (toast + đóng); không quyền (không có nút mở).

**Trong thiết kế chức năng (`/admin/functions/:id`):** bỏ tab "Danh mục" riêng; đầu tab "Trường" có `Callout info`: "Danh mục dùng cho các trường được quản lý ở Quản trị › Danh mục." + nút [Mở trang Danh mục] (ghost); nếu chức năng có danh mục chuyển từ cũ: dòng "Danh mục chuyển từ chức năng này: Loại bằng, …" (mỗi tên là liên kết `/admin/catalogs?c=<mã>`). `PreviewTab` (xem trước biểu mẫu) vẽ ô phụ thuộc và chỉ đọc đúng 20.6.3.

#### 20.6.3 Hành vi ô trong form nhập (`FieldInput`, `RecordFormModal`/Drawer, `ItemDrawer`)

Áp cho bản ghi chức năng và biểu ghi danh mục (cùng một bộ máy).

| Tình huống | Hành vi |
|-----------|---------|
| Ô `lookup` thường | `Combobox`; option = "<Mã><Hiển thị>" (giữ cấu trúc "<Mã><Tên>" của 19.7.2/19.12 khi trường hiển thị là Tên; khi trường hiển thị là Mã chỉ hiện mã; khi là trường khác: "<Mã><giá trị trường>"); chỉ mục `isActive`; giá trị đang lưu nhưng đã ẩn/xóa vẫn hiện "(đã ẩn)"/"(đã xóa)", giữ được nếu không đổi, không chọn lại được khi đã đổi sang mục khác |
| Ô có `filter` mà **nguồn trống** | Ô **khóa** (`disabled`, nền `surface-muted`), placeholder "Chọn Xếp loại lương trước", `aria-describedby` trỏ hint 12px `ink-600` dưới ô: "Chọn Xếp loại lương trước để xem bậc." Không để ô mở rồi mới báo |
| Chọn nguồn | Ô mở khóa ngay; danh sách = mục đích có `data[targetFieldKey] === giá trị nguồn` (lọc **client** từ bộ nạp sẵn của danh mục đích; không có thì `GET /lookups/:type?active=true&filterField=&filterValue=`; không gọi thêm API khi đã có dữ liệu); cập nhật ≤ 300 ms |
| Đổi nguồn khiến giá trị đang chọn **không còn khớp** | **Tự xóa** giá trị ô phụ thuộc; hiện thông báo nhỏ **dưới ô** (`role="status"`, 12px `warn-800`, icon `Info`): "Đã bỏ chọn Bậc lương vì không thuộc Xếp loại mới." Thông báo mất khi người dùng chọn lại hoặc lưu; **không** dùng toast (tránh che form). Nếu vẫn khớp → giữ nguyên, không thông báo |
| Xóa trống nguồn | Ô phụ thuộc bị xóa giá trị + khóa lại (kèm thông báo như trên) |
| Chuỗi 3 cấp (A lọc B, B lọc C) | Tự đi theo cùng quy tắc theo thứ tự; thông báo gộp 1 dòng "Đã bỏ chọn Bậc, Ngạch vì …" |
| Ô `lookup_attr` | Ô **chỉ đọc**: nhãn có icon `Lock` 14px (chữ ẩn "chỉ đọc"), `<input readOnly aria-readonly="true">` nền `surface-muted`, chữ `ink-600`, **không** có viền focus kiểu nhập (vẫn focus được để đọc); giá trị theo kiểu đích (số `vi-VN`, ngày `dd/MM/yyyy`, tên cho liên kết); chưa chọn nguồn: "—" + hint "Tự hiện khi chọn <nhãn nguồn>."; cập nhật tức thì khi đổi nguồn (dữ liệu từ bộ nạp sẵn, ≤ 300 ms, không API). Hint cố định 12px `ink-500`: "Tự động theo danh mục, không nhập tay." Không có `required`, không đưa vào chặn rời trang/`dirty` |
| Lỗi 400 từ backend | Hiện đúng ô: `bac_luong` "Bậc lương không thuộc Xếp loại lương đã chọn" / "Hãy chọn Xếp loại lương trước"; `he_so` "Trường chỉ đọc" (không xảy ra vì không gửi) |
| Nguồn đã ẩn/xóa (dữ liệu cũ) | Ô nguồn hiện "(đã ẩn)"; ô phụ thuộc vẫn giữ giá trị cũ nếu người dùng không đổi nguồn; lọc dùng giá trị nguồn cũ |
| Trang xem, bảng bản ghi, xuất Excel | Hiển thị theo 20.5; `lookup_attr` là cột chỉ đọc ("Hệ số" 2,67), có `title` "Theo danh mục hiện hành"; không có trong bộ lọc/thống kê |
| Bộ lọc danh sách nhân sự ("Lọc theo chức năng") | Trường `lookup` lọc theo **toàn bộ** mục hoạt động của danh mục đích (không áp lọc phụ thuộc); trường `lookup_attr` không có trong danh sách trường lọc |

Giá trị gửi lên: chỉ id số nguyên của trường `lookup`; không gửi `lookup_attr`.

Mock đầy đủ ví dụ lương (Drawer "Thêm bản ghi — Diễn biến lương"):

```
 Thêm bản ghi — Diễn biến lương                                   ✕
 Từ ngày *      [01/01/2024]
 Xếp loại *     [A1 – Viên chức loại A1                         ▾]
 Bậc *          [Chọn Xếp loại lương trước ........ (khóa)      ▾]   ← khi Xếp loại trống
                Chọn Xếp loại lương trước để xem bậc.
 ── sau khi chọn A1 ─────────────────────────────────────────────
 Bậc *          [A1-2 – A1 bậc 2                                ▾]   ← chỉ có A1-1, A1-2
 🔒 Hệ số       [2,67   (chỉ đọc)                                 ]
                Tự động theo danh mục, không nhập tay.
 ── đổi Xếp loại sang A2.1 ──────────────────────────────────────
 Bậc *          [Chọn bậc                                       ▾]
 ⓘ Đã bỏ chọn Bậc lương vì không thuộc Xếp loại mới.
 🔒 Hệ số       [—]
                                                    [Hủy]  [Lưu]
```

---

### 20.7 S4 — `UsageDialog` (hộp thoại nơi dùng, 409)

Dùng khi: xóa danh mục (`CATALOG_IN_USE`), xóa biểu ghi (`CATALOG_ITEM_IN_USE`), xóa trường (409 bị tham chiếu), xóa vĩnh viễn ở Thùng rác (409), và mục menu "Xem nơi dùng" (`GET /lookup-catalogs/:id/usages`, khi đó tiêu đề "Nơi dùng …" và không có Callout chặn).

`Modal` `md`, role `alertdialog`. Cấu trúc:

```
 ⚠  Không thể xóa danh mục "Xếp loại lương"                              ✕
 ┌ Callout warn ────────────────────────────────────────────────────────┐
 │ Danh mục đang được dùng ở 3 nơi nên chưa xóa được. Bạn có thể ẩn danh  │
 │ mục để không chọn được cho dữ liệu mới, hoặc gỡ các liên kết rồi xóa. │
 └──────────────────────────────────────────────────────────────────────┘
 Nơi đang dùng
  ▣ Danh mục Bậc lương › trường Xếp loại                         [Mở]
  ▣ Danh mục Chức danh nghề nghiệp › trường Xếp loại lương       [Mở]
  ▣ Chức năng Diễn biến lương › trường Xếp loại                  [Mở]
  … và 4 nơi khác
                                       [Đóng]   [Ẩn thay vì xóa] (primary)
```
- Danh sách tối đa 20 dòng + dòng "… và N nơi khác" (từ `more`). Mỗi dòng: icon theo loại (`BookOpen` danh mục, `LayoutList` chức năng, `Scale` nguồn tiêu chí/tiêu chuẩn, `Users` hồ sơ) + câu mô tả + liên kết [Mở] (đích: `/admin/catalogs?c=<mã>&tab=fields`, `/admin/functions/<id>`, `/admin/criteria-sources`, `/admin/position-standards`) — mở tab mới không bắt buộc; liên kết thường.
- Với `CATALOG_ITEM_IN_USE` (backend trả câu đếm): hiển thị từng dòng đếm: "2 biểu ghi Bậc lương", "1 biểu ghi Chức danh nghề nghiệp", "3 bản ghi Diễn biến lương", "N hồ sơ", "N mục quy hoạch/tiêu chuẩn", "N tiêu chuẩn/bậc nguồn tiêu chí". Dòng không đủ dữ liệu liên kết: chỉ chữ, không [Mở].
- **Nút primary duy nhất: [Ẩn thay vì xóa]** (PATCH `isActive=false` + `version`; sau đó đóng + toast "Đã ẩn "<tên>". Nơi đang dùng sẽ ghi (đã ẩn)." ). Không hiện khi: đã ẩn (khi đó nút bị thay bằng chữ "Đã ẩn sẵn"), danh mục hệ thống (không ẩn được; bỏ nút), xóa trường/xóa vĩnh viễn (không có khái niệm ẩn → chỉ [Đóng], và [Đóng] thành primary).
- Cấu trúc dữ liệu `details.usages` chưa chốt chắc (`kind`, `catalog`, `field`, …): coder (DM-F02) phải render theo `kind` đã biết (`catalogField`, `functionField`, `criteriaSource`, `positionStandard`, `employee`, `record`…) và **dự phòng**: kind lạ → hiện `label`/`message` nếu có, hoặc "Một nơi dùng khác" — không lỗi trắng.
- a11y: focus vào tiêu đề khi mở; Esc đóng; danh sách là `<ul>` có `aria-label="Nơi đang dùng"`.
- Trạng thái: đang ẩn (nút loading); lỗi khi ẩn → `Callout danger` trong hộp; 503 → như 5.4. Không có trạng thái tải riêng (dữ liệu có sẵn trong lỗi 409; "Xem nơi dùng" có skeleton 4 dòng khi gọi `usages`; rỗng "Danh mục chưa được dùng ở đâu. Bạn có thể xóa." + nút [Đóng]).
- Responsive: < 640 toàn màn hình, nút xếp dọc.

---

### 20.8 S7/S8 — Tab "Nhập Excel" (DM-U03)

Dùng lại logic và thành phần trang `/import` (8.10, 19.6.6): `Stepper`, `FileDropZone` (giữ `data-testid="import-file-input"`, `accept=".xlsx"`), `KpiCard`, `ImportErrorsTable`, `Callout`. Chỉ ADMIN. Mỗi danh mục một tệp (Q6); **danh mục đã chọn cố định** (không có bước "chọn đối tượng"): bước 1 hiện tên danh mục.

```
 Nhập Excel vào "Xếp loại lương"
 Quy tắc: • Chỉ nhận .xlsx • Tối đa 10.000 dòng, 10 MB • 2 cột: Mã *, Tên * (Mã ≤ 50, Tên ≤ 200)
          • Mã trùng với biểu ghi đã có thì bị bỏ qua • Các trường thông tin khác nhập tay sau khi nhập xong
          • Còn dòng lỗi thì không dòng nào được nhập • Hệ thống tự sao lưu trước khi ghi
 ①──②──③   Bước 1/3 — Tải biểu mẫu · Bước 2/3 — Tải tệp & kiểm tra · Bước 3/3 — Xác nhận nhập
 ① Tải biểu mẫu       Danh mục: Xếp loại lương (XEP_LOAI_LUONG)        [Tải biểu mẫu]
 ② Tải tệp lên        [ Kéo thả .xlsx vào đây hoặc chọn tệp ]          [Kiểm tra tệp]
 ③ Kết quả kiểm tra   (4 KpiCard) Tổng dòng 5 │ Sẽ thêm 3 │ Bỏ qua do trùng 1 │ Dòng lỗi 1
                      Xem trước (bảng) …        Lỗi theo dòng …       [Xác nhận nhập 3 dòng]
```

- **Quy tắc đặt tên Stepper** (lệch nhỏ so với 19.6.6: bước 1 là "Tải biểu mẫu" vì không phải chọn dữ liệu): "Bước 1/3 — Tải biểu mẫu", "Bước 2/3 — Tải tệp & kiểm tra", "Bước 3/3 — Xác nhận nhập".
- **Bước 1:** dòng tên danh mục (chữ + mã `font-mono`), nút [Tải biểu mẫu] (secondary; `GET /imports/templates/catalogs/:id`; tên tệp `mau-nhap-danh-muc-<mã thường>-YYYYMMDD.xlsx`). Danh mục đã ẩn vẫn nhập được; đã xóa → tab không tồn tại.
- **Bước 2:** `FileDropZone` (chọn sai đuôi: `alert` "Chỉ nhận tệp Excel .xlsx. Với .xls/.csv: mở bằng Excel → Lưu thành → Excel Workbook." — **giữ chuỗi chứa "Lưu thành…"** như 19.12 mục 7); nút [Kiểm tra tệp] (primary của bước; `POST /imports/validate {target:"catalog", catalogId}`), không ghi dữ liệu; sau kiểm tra có [Kiểm tra lại với tệp khác].
- **Bước 3 – xem trước:** 4 `KpiCard`: "Tổng số dòng", "Dòng sẽ thêm" (`validRows`, tone success), "Bỏ qua do trùng" (`duplicateRows`, tone warn), "Dòng lỗi" (`errorRows`, tone danger nếu > 0). Dưới đó:
  - Bảng **Xem trước** (`Table compact`, caption "Xem trước nhập danh mục"): Dòng · Mã · Tên · Kết quả (`Badge success` "Sẽ thêm" / `Badge warn` "Bỏ qua — trùng" / `Badge danger` "Lỗi") · Lý do. Lý do trùng: "Mã đã có trong danh mục", "Mã đã có (đã xóa — khôi phục từ Thùng rác)", "Mã lặp lại trong tệp (dòng <n>), dòng này bị bỏ qua". Hiển thị tối đa theo `preview` backend; có dòng "Chỉ hiện N dòng đầu".
  - **Lỗi theo dòng:** `region` `aria-label="Lỗi theo dòng"` (`ImportErrorsTable`, giữ nguyên mã lỗi + số dòng + tên cột): "Mã không được để trống", "Tên không được để trống", "Mã vượt quá 50 ký tự", "Tên vượt quá 200 ký tự"; nút [Tải tệp lỗi].
  - **Xác nhận:** nút primary **"Xác nhận nhập N dòng"** (N = dòng sẽ thêm). **Bị khóa** (`aria-disabled`) khi còn dòng lỗi (hint "Sửa các dòng lỗi rồi kiểm tra lại — còn lỗi thì không dòng nào được nhập") hoặc khi N = 0 (hint "Không có dòng mới để nhập."). Trùng **không** chặn. Bấm → `alertdialog` giữ nội dung hiện có ("Hệ thống sẽ sao lưu toàn bộ dữ liệu trước khi nhập…") với nút **"Nhập dữ liệu"**.
  - Khối thông tin `Callout info` nhỏ: "Biểu ghi mới được thêm ở trạng thái hiển thị, đặt cuối danh sách. Các trường thông tin khác để trống — nhập tay ở tab Biểu ghi."
- **Kết quả:** `Callout success`: "Đã nhập xong: thêm mới 3 biểu ghi, bỏ qua 1 dòng trùng." + "Bản sao lưu trước khi nhập: <backupId>" + [Xem biểu ghi] (→ `tab=items`) + [Xem lịch sử nhập] (→ `/import/history?target=catalog`) + [Nhập tệp khác]. Tiến trình "Đang sao lưu…" → "Đang ghi…" giữ như hiện có; cảnh báo tệp > 2.000 dòng giữ nguyên.
- **Lỗi → hiển thị:**

| Mã/tình huống | Thông điệp |
|---------------|-----------|
| 415 không phải `.xlsx` | `alert` ở khung chọn tệp, chữ như trên |
| 400 sai biểu mẫu (của chức năng/hồ sơ/danh mục khác, cột lạ) | `Callout danger`: "Tệp này không phải biểu mẫu của danh mục "<tên>". Hãy tải biểu mẫu ở bước 1 và nhập lại." |
| 400 > 10.000 dòng / 0 dòng | "Tệp có quá 10.000 dòng. Hãy chia nhỏ." / "Tệp không có dòng dữ liệu nào." |
| 503 `IMPORT_IN_PROGRESS` | `Callout warn`: "Đang có một phiên nhập khác. Thử lại sau ít phút." + [Thử lại] |
| 409/500 `IMPORT_ROLLED_BACK` | `Callout danger`: "Không biểu ghi nào được thêm vì có lỗi khi ghi. Dữ liệu đã được hoàn tác nguyên trạng." + mã sao lưu + [Thử lại] |
| 403 | không xảy ra (tab ẩn với USER); nếu có: `/403` |
| Danh mục đã xóa giữa chừng (404) | `ResourceNotFound` như S1 |

- **Trạng thái:** đang tải (nút "Đang kiểm tra…", `aria-busy` vùng kết quả, skeleton 4 KpiCard); rỗng (chưa chọn tệp: chỉ hướng dẫn); lỗi (bảng trên); thành công (Callout kết quả); không quyền (không có tab).
- **Lịch sử nhập (S8):** `/import/history` thêm giá trị lọc "Đối tượng: Danh mục" (`target=catalog`); cột Đối tượng hiện "Danh mục: <tên danh mục>"; chi tiết trong Drawer như UI-R11 (thêm "Bỏ qua do trùng: N").
- **Responsive:** < 1024 bước xếp dọc, `KpiCard` 2 cột; < 640 `FileDropZone` rút gọn "Chọn tệp", bảng cuộn ngang, nút xác nhận rộng 100% và dính đáy; vùng bấm ≥ 40px.

---

### 20.9 S9 — Trạng thái chuyển đổi `CATALOG_UNIFY_V1` trên `/admin/system`

Thêm vào thẻ "Chuyển đổi dữ liệu" hiện có (`ConversionsCard`), cùng khuôn với các chuyển đổi QH (hàng + `Badge`):

```
 Chuyển đổi danh mục (CATALOG_UNIFY_V1)                 [● Đã chuyển]
 Danh mục riêng của chức năng đã gộp vào Danh mục.        Xem: Quản trị › Danh mục
 ┌ KpiCard ──────┐ ┌ KpiCard ──────┐ ┌ KpiCard ──┐ ┌ KpiCard ───────────┐
 │ Danh mục 6    │ │ Biểu ghi 48   │ │ Trường 6  │ │ Bản ghi đổi 1.230  │
 └───────────────┘ └───────────────┘ └───────────┘ └────────────────────┘
 ⚠ 2 giá trị không rõ nguồn (mồ côi): giữ nguyên số cũ, hiển thị "(không rõ)".
 Danh mục bị đổi tên do trùng (2)                                  [▾ Xem]
   Loại bằng (Trình độ chuyên môn)  ←  "Loại bằng"   · mã TRINH_DO_CHUYEN_MON_LOAI_BANG   [Mở]
```
- `Badge`: `DONE` → success "Đã chuyển"; `NOT_NEEDED` → neutral "Không cần chuyển (cài mới)"; chưa có dòng → neutral "Chưa chạy"; lỗi (không xảy ra vì ROLLBACK, nhưng nếu API trả `FAILED`) → `danger` "Lỗi — xem hướng dẫn khôi phục" + liên kết ADMIN-GUIDE (chữ, không URL ngoài).
- `KpiCard`: Danh mục, Biểu ghi, Trường, Bản ghi đổi (từ `details`). `orphanValues` > 0 → `Callout warn`; = 0 không hiện.
- `renamedCatalogs[]` trong `<details>` gập (mặc định gập nếu > 0): bảng Tên cũ → Tên mới · Mã · [Mở] (`/admin/catalogs?c=<mã>`). Rỗng: không hiện khối.
- Trạng thái: tải (skeleton thẻ); lỗi (`ErrorState` trong thẻ + Thử lại); `NOT_NEEDED` (chỉ Badge + 1 dòng); không quyền (cả `/admin/system` đã ADMIN-only). Không có nút hành động (chuyển đổi tự chạy khi nâng cấp; chạy lại/dry-run chỉ bằng lệnh CLI, không có nút trên giao diện).

---

### 20.10 S10 — Nguồn dữ liệu tiêu chí: lọc trường kiểu Danh mục

Chỉ đổi **nguồn lựa chọn** của `Combobox "Trường"` ở các tiêu chí PRO / POLITICAL / MGMT_CERT và `typeFieldId` của EXPERIENCE (giữ nguyên bố cục, tên ô, nút "Lưu" như 15.8b):
- Combobox **"Chức năng"**: chức năng có ít nhất 1 trường `lookup` **đủ điều kiện** (xem dưới).
- Combobox **"Trường"**: chỉ trường kiểu **Danh mục** (`lookup`) của chức năng đã chọn; option "<Nhãn trường>" kèm dòng phụ "Danh mục: <tên danh mục đích>". **Đủ điều kiện = `lookup` có `lookupType` khác `POSITION`** (điểm mở U4); ô Chức vụ của EXPERIENCE (`positionFieldId`) vẫn lọc `lookup` có `lookupType = POSITION` như cũ.
- Đổi chức năng/trường → bảng bậc nạp từ danh mục đích của trường (`GET /lookups/:type`, mọi biểu ghi hoạt động, hiển thị "<Mã><Tên>"), **xóa mọi bậc đang nhập** kèm cảnh báo nhỏ "Đổi trường sẽ xóa các bậc đang nhập" (giữ như 1198).
- Ô không có trường phù hợp: "Chưa có trường kiểu Danh mục trong chức năng này" + liên kết "Mở thiết kế chức năng" (như 1218).
- **Cấu hình cũ sau chuyển đổi:** trường nguồn cũ (từng `catalog`) nay là `lookup` → vẫn được chọn sẵn đúng, bảng bậc hiển thị đúng tên (id đã ánh xạ); nếu trường nguồn trỏ danh mục đã **ẩn**: thêm chữ "(đã ẩn)" cạnh tên danh mục và vẫn cho lưu.
- Lỗi 400 cập nhật chữ: "Trường phải là trường kiểu Danh mục" (thay "Trường phải là trường danh mục riêng (catalog)"); các lỗi khác (`functionId`, `ranks`) giữ nguyên.
- Tiêu chuẩn chức vụ (`min_pro_item_id`… tra tên mục): tên tra từ `GET /lookups/:type` (danh mục của nguồn) thay vì `GET /api/functions` — nên hiện đủ tên cả mục đã ẩn kèm "(đã ẩn)" (khắc phục điểm M5 cũ 1553).
- Trạng thái: giữ như hiện có; thêm: "Không tải được danh mục của trường" (`ErrorState` nhỏ trong vùng bậc + Thử lại).

---

### 20.11 Responsive, a11y, microcopy (bổ sung)

**Responsive:** theo 19.8 và từng mục trên; điểm gãy chính của S1 là 1024 (cột trái → Combobox). Mọi `Drawer`/`Modal` < 640 toàn màn hình; `FieldModal` ≥ 1024 mới hiện Xem trước cạnh bên.

**Accessibility (bổ sung mục 19.10):**
1. Cột trái là `nav aria-label="Danh sách danh mục"`, từng nhóm là `section aria-labelledby` (h3); biểu tượng khóa `aria-hidden` + chữ `sr-only`.
2. Ô khóa vì thiếu nguồn: dùng `disabled` + `aria-describedby` trỏ hint (lý do khóa luôn đọc được); ô chỉ đọc: `readOnly` + `aria-readonly`, **không** `disabled` (để đọc bằng bàn phím).
3. Thông báo tự xóa giá trị và dòng diễn giải bộ lọc: `role="status"`/`aria-live="polite"`.
4. Nút ↑/↓ sắp xếp có `aria-label` ("Chuyển lên", "Chuyển xuống") và sau khi chuyển, focus giữ ở nút vừa bấm; cập nhật vùng `aria-live` "Đã chuyển <nhãn> lên vị trí 2".
5. Nút bị khóa vì danh mục hệ thống: `aria-disabled="true"` + `aria-describedby` tới Callout lý do (không dùng riêng `title`).
6. Badge/Trạng thái luôn kèm chữ ("Hệ thống", "Đã ẩn", "Sẽ thêm"/"Bỏ qua — trùng"/"Lỗi"); không dựa riêng màu.
7. Tương phản: mọi cặp màu dùng bảng 19.4.1; hint trên nền `surface-muted` dùng `ink-600` (không `ink-500`).
8. Bàn phím: Tab đi qua cột trái → tab → bảng; Enter mở Drawer; Esc đóng; `Ctrl+S` lưu trong Drawer/Modal; focus trả về nút đã mở.
9. Thêm `jest-axe` cho `CatalogsPage`, `FieldModal`, `UsageDialog`, tab Nhập Excel (ở DM-F08 / UI-R16 nếu chưa có).

**Microcopy tổng hợp (mới):**

| Ngữ cảnh | Văn bản |
|----------|---------|
| Nút | "Tạo danh mục", "Thêm biểu ghi", "Thêm trường", "Ẩn thay vì xóa", "Mở trang Danh mục", "Tải biểu mẫu", "Kiểm tra tệp", "Xác nhận nhập N dòng", "Nhập dữ liệu", "Xem lịch sử nhập" |
| Kiểu trường | "Văn bản", "Số", "Ngày", "Có/không", "Danh mục", "Thông tin theo liên kết", "Tệp đính kèm" (chỉ chức năng) |
| Nhóm cột trái | "ĐƠN VỊ, KHOA/PHÒNG", "DANH MỤC HỆ THỐNG", "DANH MỤC TÙY BIẾN"; dòng phụ "từ chức năng <tên>" |
| Hệ thống | "Danh mục hệ thống gắn với cột trong hồ sơ nhân sự nên không xóa hoặc ẩn được." |
| Rỗng | "Danh mục này chưa có biểu ghi nào" · "Danh mục chưa có trường thông tin" · "Chưa có danh mục tùy biến. Bấm Tạo danh mục để bắt đầu." |
| Phụ thuộc | "Chọn <nhãn nguồn> trước để xem <nhãn>." · "Đã bỏ chọn <nhãn> vì không thuộc <nhãn nguồn> mới." · "Tự động theo danh mục, không nhập tay." · "Không lưu riêng: lấy theo danh mục hiện hành." |
| 409 xóa (tiêu đề) | "Không thể xóa danh mục "<tên>"" / "Không thể xóa biểu ghi "<mã>"" / "Không thể xóa trường "<nhãn>"" |
| 409 xóa (mô tả) | "Đang được dùng ở N nơi. Bạn có thể ẩn để không chọn được cho dữ liệu mới, hoặc gỡ các liên kết rồi xóa." |
| Hệ thống 409 | "Danh mục hệ thống, không xóa được." / "Danh mục hệ thống, không ẩn được." |
| Toast | "Đã tạo danh mục", "Đã ẩn "<tên>"", "Đã thêm trường", "Đã nhập xong: thêm mới N, bỏ qua M dòng trùng" |
| Quản lý trường | "Trường đã có dữ liệu nên không đổi kiểu hoặc danh mục nguồn được. Hãy tạo trường mới." |

---

### 20.12 Chỗ lệch so với mục 19 (và mục 1–18) — cần coder/tester biết

| # | Nội dung lệch | Lý do | Xử lý |
|---|---------------|-------|-------|
| D1 | **19.12 mục 8** (hợp đồng e2e): nút "Thêm danh mục", "Thêm mục", nhãn "Tên danh mục", tab **"Danh mục"** trong thiết kế chức năng sẽ **không còn** | Danh mục riêng của chức năng đã gộp (PLAN Q7, K2) | `frontend/e2e/*` và RTL của `CatalogsTab` phải **sửa cùng task** (DM-F05/F08); không dùng được "giữ nguyên" của 19.12. Nhãn mới: "Tạo danh mục", "Thêm biểu ghi", "Tên danh mục" (trong modal S2 vẫn dùng nhãn "Tên danh mục" nên selector này **còn đúng**), tab ở trang Danh mục: "Biểu ghi (n)", "Trường thông tin (n)", "Nhập Excel" |
| D2 | Route `/admin/lookups` → `/admin/catalogs` (19.12 không đổi route) | PLAN DM-U01 | Giữ chuyển hướng; tên menu "Danh mục" giữ; e2e `/admin/users`→`/403` không đổi |
| D3 | **Drawer** cho biểu ghi danh mục thay vì Modal (19.6.3 liệt kê `ItemModal` là Modal) | Form động tới 20 trường | `role="dialog"` giữ nên `getByRole('dialog')` vẫn hợp lệ |
| D4 | **Stepper** nhập Excel bước 1 tên "Tải biểu mẫu" (19.6.6: "Chọn dữ liệu") | Danh mục đã cố định | Chỉ khác nhãn bước ở tab này |
| D5 | **Master–detail** cột trái có 3 nhóm + dòng phụ, rộng 300px (19.6.4: 280–320px — **không lệch**) nhưng `<` 1024 thành Combobox (19.6.4 chỉ "nếu thời gian cho phép, P1") | Trang mới, có 15+ mục | **Bắt buộc P0** với trang này |
| D6 | `Combobox` option trường hiển thị khác Tên | PLAN Q3 | Giữ "<Mã><Tên>" khi hiển thị Tên (khớp 19.12 mục 10); chỉ khác khi ADMIN chọn Mã/trường khác |
| D7 | Nút **disabled có giải thích** cho danh mục hệ thống (19 chỉ nói `aria-disabled` chung) | PLAN Q1, DM-U01 | Dùng `Callout info` + `aria-describedby`, không chỉ `title` |
| D8 | Thông báo tự xóa giá trị phụ thuộc là **chú thích nội tuyến**, không toast (19.7.5 mặc định toast) | Toast che form / dễ bỏ sót | Dùng `role="status"` dưới ô |
| D9 | Ô chỉ đọc có icon khóa, vẫn focus được (19.7.2 chỉ mô tả "readonly nền `surface-muted`") | A11y | Bổ sung, không mâu thuẫn |
| D10 | `FieldModal` có panel **Xem trước** (mục 19 không có) | PLAN DM-U02 | Chỉ ≥ 1024; dưới đó xếp dưới form |
| D11 | Nút primary ở `PageHeader` là [Tạo danh mục] và mỗi tab có primary riêng (Thêm biểu ghi/Thêm trường/Kiểm tra tệp) | Mỗi vùng ≤ 1 primary (19.7.1) vẫn đúng: header và tab là hai vùng | Không có hai primary trong cùng vùng |
| D12 | **`UsageDialog` mới** (không có trong 19.7.5) | PLAN Q1/P1 | Thành phần dùng chung trong `components/ui/` hoặc `pages/admin/catalogs/`; dùng `Modal` `md` + `Callout` |
| D13 | **Bố cục `/admin/system` thẻ chuyển đổi** dùng `KpiCard` (19.7.3) | — | Không lệch; ghi để coder dùng chung `ConversionsCard` |

Không có chỗ nào đổi token, màu, cỡ chữ, bo góc, bóng, z-index của mục 19.

---

### 20.13 Ánh xạ sang task frontend (DM-F01–F08)

| Task | Phần thiết kế dùng | Ghi chú tiếp nhận |
|------|-------------------|------------------|
| **DM-F01** API client, route, menu | 20.2 (route, redirect, `c`/`tab`), 20.3 (tên menu/breadcrumb) | Kiểu `LookupCatalog`, `CatalogField` (gồm `options.displayFieldKey/filter`, `lookup_attr`), `LookupItem{data,refs,attrs,version}`; guard ADMIN; chuyển hướng `/admin/lookups` |
| **DM-F02** Trang Danh mục: danh sách nhóm, CRUD danh mục, nơi dùng | 20.3 (S1, S1a), 20.4 (S2), 20.7 (`UsageDialog`) | Đơn vị/Khoa-phòng giữ 8.9; `VersionConflictDialog`; sinh mã client (hàm thuần có test) |
| **DM-F03** Bộ nhập trường dùng chung | 20.6.3 (hành vi ô phụ thuộc/chỉ đọc), 20.6.2 (định dạng hiển thị) | `useDependentOptions`; test: khóa khi nguồn trống, lọc đúng, tự xóa + thông báo, `lookup_attr` cập nhật ≤ 300 ms không gọi API, 400 vào đúng ô, "(đã ẩn)" |
| **DM-F04** Tab Trường thông tin và Biểu ghi | 20.5 (Biểu ghi + Drawer + **M2**), 20.6.1 (tab Trường), 20.6.2 (`CatalogFieldModal`) | Test M2 bắt buộc: sửa 1 trường, `data` gửi đi còn đủ khóa cũ và khóa trường đã xóa; xóa trống → bỏ khóa; không gửi khóa `lookup_attr`; công tắc Hiển thị không gửi `data` |
| **DM-F05** Thiết kế chức năng: FieldModal mới | 20.6.2 (ngữ cảnh `function`), 20.6.2 cuối (Callout thay tab Danh mục, `PreviewTab`) | Gỡ kiểu `catalog`; sửa e2e/RTL theo D1; hiển thị lỗi "Kiểu Danh mục riêng đã gộp…" |
| **DM-F06** Nhập Excel danh mục | 20.8 (S7, S8) | Tách bước dùng lại từ `pages/import/*`; tab chỉ ADMIN; giữ `data-testid`, `accept` |
| **DM-F07** Nguồn tiêu chí, tiêu chuẩn chức vụ, trạng thái chuyển đổi | 20.10 (S10), 20.9 (S9) | `ConversionsCard` nhận `CATALOG_UNIFY_V1`; tra tên mục tiêu chuẩn từ `/lookups/:type` |
| **DM-F08** ADMIN-GUIDE, E2E, kiểm thử cuối | 20.1 (L1–L5), 20.11 (a11y/microcopy), 20.12 (D1) | E2E theo L1–L3; cập nhật e2e vì D1; `jest-axe` thêm |

Story → thiết kế: DM-US1 → 20.3–20.4, DM-US2 → 20.6, DM-US3 → 20.5–20.6.3, DM-US4 → 20.6, DM-US5 → 20.6.2, DM-US6 → 20.9–20.10, DM-US7 → 20.8, DM-US8 → 20.3, 20.5, 20.7.

---

### 20.14 Điểm mở (kèm mặc định đang dùng — không chặn công việc)

| # | Câu hỏi | Mặc định |
|---|---------|----------|
| U1 | Form biểu ghi danh mục dùng `Drawer` 560px hay `Modal`? | **Drawer** (D3) |
| U2 | Khi người dùng xóa trống một trường, `data` gửi đi bỏ khóa hay đặt `null`? Cần khớp với `values.ts` (DM-B05); M2 buộc gửi đủ `data` | **Bỏ khóa** khỏi `data`; DM-B05 phải chấp nhận và coi khóa vắng = trống; nếu backend muốn `null` thì đổi một chỗ ở DM-F04 |
| U3 | Đơn vị, Khoa/phòng nằm chung trang Danh mục (nhóm đầu) hay tách riêng? | **Chung trang**, giữ hành vi 8.9 |
| U4 | Nguồn tiêu chí có cho chọn trường `lookup` trỏ danh mục `POSITION` không? | **Không** (loại `POSITION`, còn lại mọi danh mục) |
| U5 | Đổi nguồn làm mất giá trị phụ thuộc: tự xóa im lặng kèm chú thích hay hỏi xác nhận? | **Tự xóa + chú thích nội tuyến** (D8), không hỏi |
| U6 | Nút "Ẩn thay vì xóa" trong `UsageDialog` có là primary không? | **Có** (hành động gợi ý duy nhất); với xóa trường chỉ có [Đóng] |
| U7 | Cột động tối đa 4 ở bảng biểu ghi (≥ 1280) | **4** (phần còn lại trong Drawer); có thể tăng nếu Thuyen cần |
| U8 | Sắp xếp trường bằng ↑/↓, không kéo thả | **Nút ↑/↓** (cùng hành vi mobile; kéo thả để sau) |
| U9 | Chốt hệ số theo thời điểm (P2) | **Không làm**; hint "lấy theo danh mục hiện hành" luôn hiện ở FieldModal và ô chỉ đọc |
| U10 | Nhập Excel: còn dòng lỗi thì cho nhập phần hợp lệ hay chặn toàn bộ? | **Chặn toàn bộ** (như nhập hồ sơ hiện có); trùng không chặn |
| U11 | Danh mục "tùy biến" sinh từ chức năng được xếp chung nhóm Tùy biến (có dòng phụ) hay thêm nhóm thứ 4 "Từ chức năng"? | **Chung nhóm Tùy biến** (đúng PLAN DM-U01) |
| U12 | Có cần mockup HTML `docs/mockups/catalogs.html`? | **Chưa** (ASCII đủ); làm nếu Thuyen muốn duyệt thị giác trước DM-F02 |

---

## 21. Rà soát thông tin còn thiếu — `/employees/missing-info` (DT-U01, 2026-12-09)

> Nguồn: `docs/PLAN-DAO-TAO.md` DT-US1 (mục 1.4), API 4.1, ghi chú thực hiện DT-B01/B02. Giao diện theo **v2 (mục 19)**: `PageHeader` + `Breadcrumb`, `Card`, `Table`/`Pagination` (19.7.4), `MultiCombobox` (18.4 + 19.7.2), `Badge`, `EmptyState`/`ErrorState`/`Callout`. Không thêm thư viện, không thêm token mới. Dùng cho task **DT-F01**.

### 21.1 Luồng

1. Menu "Rà soát thông tin còn thiếu" → trang trống, hướng dẫn "Chọn các trường cần kiểm tra".
2. Mở hộp chọn trường → gõ tìm (không dấu) → tick nhiều trường (danh sách giữ mở) → chip hiện bên dưới.
3. (Tùy chọn) lọc Đơn vị / Khoa-phòng / Loại nhân viên / "Gồm cả người đã nghỉ việc" / ô tìm Mã CBVC-họ tên.
4. Bấm **[Rà soát]** (hoặc Enter ở ô tìm) → URL cập nhật → bảng người còn thiếu.
5. Bấm hàng (hoặc Mã CBVC) → `/employees/:id/edit?tab=…` mở đúng tab chứa trường thiếu đầu tiên → bổ sung → Quay lại trình duyệt → trang tự rà soát lại từ URL (người đã đủ biến mất).
6. **[Xuất Excel]** (đúng điều kiện đã rà soát) → tải `ra-soat-thong-tin-thieu-YYYYMMDD.xlsx`.

Mọi vai trò (USER, ADMIN) dùng như nhau; chỉ đọc nên không bị cổng ghi khóa (banner cổng ghi vẫn hiện như mọi trang).

### 21.2 Điều hướng

| Mục | Quy định |
|-----|----------|
| Route | `/employees/missing-info`, khai báo **trước** `/employees/:id` trong `router.tsx` (có test chống bắt nhầm) |
| Sidebar | Nhóm `QUẢN LÝ THÔNG TIN NHÂN SỰ`, mục **"Rà soát thông tin còn thiếu"** đặt sau "Nhập nhân sự từ Excel", trước "Thống kê"; icon `ClipboardList`; mọi vai trò. Mục "Danh sách nhân sự" phải dùng `NavLink end` (hoặc tương đương) để **không** sáng khi ở `/employees/missing-info` |
| Breadcrumb | `Nhân sự › Rà soát thông tin còn thiếu` (bổ sung bảng 19.5.3) |
| Tiêu đề | `h1` "Rà soát thông tin còn thiếu"; `usePageTitle` cùng chuỗi; mô tả: "Chọn các trường cần kiểm tra để xem ai còn thiếu và đôn đốc bổ sung." |
| Hành động `PageHeader` | chỉ **[↓ Xuất Excel]** (secondary). **Primary duy nhất của trang** là [Rà soát] trong thẻ lọc (hai vùng khác nhau, mỗi vùng ≤ 1 primary) |

### 21.3 Bố cục (≥ 1280)

```
 Nhân sự › Rà soát thông tin còn thiếu
 Rà soát thông tin còn thiếu                                               [↓ Xuất Excel]
 Chọn các trường cần kiểm tra để xem ai còn thiếu và đôn đốc bổ sung.
 ┌ Thẻ 1 — Điều kiện rà soát ─────────────────────────────────────────────────────────────┐
 │ Trường cần rà soát *                                                                    │
 │ [🔍 Tìm trường: Email, Điện thoại, Quá trình công tác…                       ▾ ]        │
 │ Người được liệt kê nếu thiếu ít nhất một trong các trường đã chọn.                      │
 │ Đã chọn 3/30: (Email ✕) (Điện thoại ✕) (Ảnh ✕)                  [Bỏ chọn tất cả]       │
 │ ────────────────────────────────────────────────────────────────────────────────────── │
 │ [Đơn vị ▾]  [Khoa/phòng ▾]  [Loại nhân viên ▾]  [🔍 Mã CBVC hoặc họ tên      ]          │
 │ ☐ Gồm cả người đã nghỉ việc                                              [Rà soát]*     │
 └─────────────────────────────────────────────────────────────────────────────────────────┘
 ┌ Thẻ 2 — Kết quả ───────────────────────────────────────────────────────────────────────┐
 │ 37 người còn thiếu thông tin · đã kiểm tra 3 trường           Mỗi trang [50 ▾]          │
 │ Mã CBVC │ Họ tên           │ Khoa/phòng        │ Các trường thiếu        │ Số trường thiếu│
 │ NV003   │ Trần Văn B       │ Khoa Nội          │ (Email) (Điện thoại)    │ 2              │
 │         │                  │ Bệnh viện A       │                         │                │
 │ NV001   │ Lê Thị C ⓘĐã nghỉ│ Khoa Ngoại        │ (Email)                 │ 1              │
 ├─────────────────────────────────────────────────────────────────────────────────────────┤
 │ Hiển thị 1–37 / 37                                      ‹ Trước  1  Sau ›               │
 └─────────────────────────────────────────────────────────────────────────────────────────┘
```

- Hai thẻ xếp dọc, cách 16px; thẻ 1 luôn hiện (không gập). Padding thẻ 20px; khoảng giữa các ô lọc 12px (nhịp 4px).
- Hàng lọc: 3 `Combobox`/`Select` rộng đều (flex-1, tối thiểu 200px) + ô tìm (flex-2); dưới là checkbox bên trái, **[Rà soát]** bên phải. ≥ 1280 một hàng; 1024–1279 ô tìm xuống hàng riêng.
- **Sắp xếp cố định theo máy chủ** (thứ tự khoa/phòng, họ tên không dấu, Mã CBVC): không có nút sắp xếp ở đầu cột; ghi chú dưới số kết quả (12px `ink-600`): "Sắp theo khoa/phòng, rồi họ tên."

### 21.4 Thành phần

| Thành phần | Tệp | Ghi chú |
|-----------|-----|---------|
| `MissingInfoPage` | `pages/missing-info/MissingInfoPage.tsx` | Giữ trạng thái "bản nháp" (draft) tách khỏi "đã áp dụng" (applied, lấy từ URL) |
| `FieldPicker` | `pages/missing-info/FieldPicker.tsx` | Bọc `MultiCombobox` (18.4) với `options` có `group`; xem 21.5 |
| `MissingChips` | cùng thư mục (hoặc trong trang) | Danh sách `Badge tone="warn" size="sm"` ở cột "Các trường thiếu" |
| Dùng lại | — | `Card`, `Combobox`/`Select` (Đơn vị, Khoa/phòng, Loại nhân viên — **cùng nguồn dữ liệu và cách phụ thuộc đơn vị → khoa/phòng như `/employees`**), `Input` (leading `Search`), `Checkbox`, `Button`, `Table`, `Pagination`, `EmptyState`, `ErrorState`, `Callout`, `Badge`, toast |

`api/missingInfo.ts`: `getFields()`, `getMissing(params)`, `exportMissing(params)` (fetch blob + tên tệp từ `Content-Disposition`, cùng cách `/appointment/review/export` ở 15.13).

### 21.5 `FieldPicker` — hộp chọn nhiều có nhóm

- Nhãn thấy được **"Trường cần rà soát"** + dấu `*` (`danger-700`); tên truy cập combobox = "Trường cần rà soát". Placeholder (`ink-500`, trên nền trắng): "Tìm trường: Email, Điện thoại, Quá trình công tác…".
- **Nhóm trong danh sách** (tiêu đề nhóm 12px/600 `ink-600` nền `surface-muted`, dính đầu nhóm khi cuộn, `role="group"` + `aria-labelledby`), thứ tự đúng API:
  1. **Thông tin chung** (`general`, thứ tự form).
  2. **Ảnh** (`photo`, dùng `label` do API trả).
  3. **Chức năng › `<Tên chức năng>`** — mỗi chức năng 1 nhóm: mục đầu **"Chưa có bản ghi"** (hint: "Người chưa có bản ghi nào trong mục này"), rồi các trường (hint: "Thiếu khi chưa có bản ghi nào có giá trị ở trường này"). Chức năng không có trường nào khác vẫn hiện (chỉ có "Chưa có bản ghi").
  4. **Đào tạo, bồi dưỡng** (`training`) — **chỉ hiện khi mảng khác rỗng** (giai đoạn A luôn rỗng → không render nhóm, không để tiêu đề trống).
- Tên truy cập của `option` trường chức năng: "`<Tên chức năng>` › `<Nhãn>`" (khớp nhãn chip, tránh mơ hồ khi nhiều chức năng có cùng tên trường); thị giác chỉ hiện `<Nhãn>` thụt vào dưới tiêu đề nhóm.
- **Tìm không dấu, không phân biệt hoa thường** trên nhãn **và** tên nhóm (gõ "quá trình" ra cả nhóm). Nhóm không còn mục khớp thì ẩn; không mục nào → "Không tìm thấy trường phù hợp".
- Danh sách **giữ mở** sau mỗi lần chọn; popup `shadow-md rounded-md`, `max-h` 360px cuộn, rộng bằng ô (tối thiểu 480px); chân popup: "Đã chọn N/30" (trái) + nút ghost **[Xong]** (đóng). Bàn phím/ARIA theo 18.4 (↑/↓, Enter/Space, Esc, Backspace bỏ chip cuối, `aria-multiselectable`, `aria-live` "Đã chọn …, tổng N").
- **Giới hạn 30:** khi đủ 30, các mục chưa chọn `aria-disabled` + hint "Tối đa 30 trường"; chân popup "Đã chọn 30/30 — đã đạt tối đa".
- **Chip đã chọn** (dưới ô, `role="list"`, `aria-label="Đã chọn: N"`): nền `primary-50`, chữ `primary-700`, viền `primary-200`, bo `rounded`, nút `✕` `aria-label="Bỏ <nhãn đầy đủ>"`. Nhãn chip: trường chức năng = "`<Chức năng>` › `<Nhãn>`", mục "Chưa có bản ghi" = "`<Chức năng>` › Chưa có bản ghi"; chip dài cắt ở 280px + `title` đầy đủ. Quá 8 chip: hiện 8 + nút ghost "Xem thêm N trường" (`aria-expanded`) / "Thu gọn".
- **[Bỏ chọn tất cả]** (ghost, cạnh dòng chip, chỉ hiện khi N ≥ 1): xóa hết lựa chọn **bản nháp**, trả focus về ô trường, đọc "Đã bỏ chọn tất cả trường". Không tự xóa kết quả đã áp dụng.
- Lỗi dưới ô (bấm Rà soát khi N = 0): "Hãy chọn ít nhất 1 trường" (`role="alert"`, viền ô `danger-700` + icon).
- Đang tải danh sách trường: ô `disabled` + `loading` (skeleton 3 dòng khi mở). Lỗi tải: `Callout danger` thay ô: "Không tải được danh sách trường." + [Thử lại]; [Rà soát] bị tắt.
- Danh sách trường lấy 1 lần khi vào trang (`staleTime` 5 phút).

### 21.6 Hành vi, URL và đồng bộ

| Tham số URL | Giá trị | Ghi chú |
|-------------|---------|---------|
| `fields` | khóa cách nhau dấu phẩy, vd `emp.email,emp.phone,fn.12` | giữ **thứ tự chọn** |
| `unitId`, `departmentId`, `employeeTypeId` | số | bỏ khỏi URL khi trống |
| `includeLeft` | `true` | bỏ khi tắt |
| `q` | chuỗi | chỉ áp dụng khi bấm Rà soát/Enter (không debounce) |
| `page`, `pageSize` | số; mặc định 1 / 50 (chọn 20, 50, 100) | đổi trang/cỡ trang **tự gọi lại**, dùng `replace` |

- **Chỉ rà soát khi bấm [Rà soát] / Enter** trong ô tìm, hoặc khi vào trang có `fields` trong URL (tự chạy). Bấm [Rà soát] ghi bản nháp vào URL (về `page=1`) rồi gọi `GET /api/missing-info`. Đổi bản nháp sau khi có kết quả **không tự chạy lại**: hiện dòng gợi ý trên bảng "Điều kiện đã đổi — bấm Rà soát để cập nhật." (`role="status"`, như 15.13), bảng giữ kết quả cũ.
- **[Xuất Excel]** luôn dùng **tham số đã áp dụng (URL)**, không dùng bản nháp. Tắt (`aria-disabled`) khi chưa có kết quả, `total = 0`, đang tải hoặc đang xuất. `total > 5000` cũng tắt, kèm `title` + dòng dưới số kết quả: "Có hơn 5.000 người — hãy thu hẹp bộ lọc để xuất Excel." Đang xuất: nút "Đang xuất…" + spinner.
- **Khóa trong URL không còn trong danh sách trường** (trường/chức năng đã xóa hoặc ẩn, liên kết cũ): sau khi tải danh sách trường, **bỏ** các khóa lạ khỏi bản nháp/URL **trước** khi gọi API; hiện `Callout warn` đóng được "Đã bỏ N trường không còn tồn tại: …". Còn ≥ 1 khóa hợp lệ → chạy tiếp; không còn khóa nào → về trạng thái "chưa chọn".
- Khoa/phòng phụ thuộc Đơn vị như danh sách nhân sự (đổi Đơn vị mà Khoa/phòng không thuộc → xóa Khoa/phòng).
- Người đã nghỉ việc chỉ có khi bật `includeLeft`: tên kèm `Badge neutral` "Đã nghỉ việc".

### 21.7 Bảng kết quả

`Table` (19.7.4), `caption` (sr-only) **"Danh sách nhân sự còn thiếu thông tin"**, `aria-label="Bảng …"` ở vùng cuộn như quy ước, mật độ **Thoáng**, đầu cột dính, **cột 1 dính trái** khi cuộn ngang. Mỗi nhân sự **đúng 1 hàng**.

| Cột | Nội dung | Rộng |
|-----|----------|------|
| Mã CBVC | `font-mono` 13px; là `<Link>` tới hồ sơ đúng tab (dưới), `aria-label="Bổ sung hồ sơ NV003"` (tên truy cập chứa Mã như e2e hiện có) | 120px |
| Họ tên | 14px/500 (+ `Badge neutral` "Đã nghỉ việc" nếu có) | 200px |
| Khoa/phòng | tên khoa/phòng 14px; dòng dưới đơn vị 12px `ink-600` | 220px |
| Các trường thiếu | `MissingChips`: các `Badge warn size="sm"` (nhãn như chip 21.5, cắt 240px + `title`), theo **thứ tự đã chọn**; > 4 nhãn → 4 nhãn + nút ghost "+N trường khác" (`aria-expanded`, bấm xổ hết trong ô, `stopPropagation` để không mở hồ sơ) | co giãn (min 280px) |
| Số trường thiếu | số `tabular-nums`, căn phải; `aria-label="Thiếu 2 trong 3 trường đã chọn"` | 110px |

- **Mở hồ sơ:** hàng bấm được (`tabIndex=0`, Enter mở; chuột giữa/Ctrl+click qua liên kết Mã CBVC). Đích `/employees/:id/edit?tab=<tab>`, `<tab>` xác định bởi **khóa thiếu đầu tiên theo thứ tự đã chọn**:
  - `emp.*` → tab chứa trường đó trong form: `info1` hoặc `info2` (tra từ `employeeForm.ts`: nhóm trường → tab);
  - `photo` → `info1` (nơi có `PhotoUpload`);
  - `fn.<id>` / `ff.<id>` → tab của chức năng `<id>`;
  - `tr.*` (khi DT-B07 bật) → tab **"Đào tạo, bồi dưỡng"** (khóa tab tĩnh `training`, do task tab Đào tạo thêm; tới lúc đó chưa có khóa `tr.*` nên chưa cần).
  - `useDeepLinkTab` hiện chỉ nhận `?tab=<mã chức năng>` hoặc khóa tĩnh; DT-F01 **mở rộng `deepLink.ts` nhận thêm `?tab=fn-<id>`** (khớp khóa tab nội bộ `fn-<id>`, khỏi phải tải `GET /functions` chỉ để tra mã; `/fields` chỉ trả `functionId`, không trả mã chức năng). Tab không tồn tại → ở lại `info1` im lặng (hành vi hiện có).
- Không đặt `recordId` (rà soát theo người, không theo bản ghi).
- Dòng tóm tắt trên bảng (`aria-live="polite"`): "**37** người còn thiếu thông tin · đã kiểm tra **3** trường"; `total = 1` → "1 người còn thiếu thông tin…".
- `Pagination` trong thẻ (19.7.4): "Hiển thị 1–50 / 120"; `total ≤ pageSize` vẫn giữ dòng "Hiển thị…" và ẩn các nút trang.

### 21.8 Trạng thái bắt buộc

| Vùng | Chưa chọn / ban đầu | Đang tải | Rỗng | Lỗi | Thành công | Không quyền |
|------|--------------------|----------|------|-----|-----------|-------------|
| **Trang / Kết quả** | Thẻ 2 hiện `EmptyState` icon `ClipboardList`: "Chọn các trường cần kiểm tra" + "Chọn ít nhất 1 trường ở trên rồi bấm Rà soát để xem ai còn thiếu."; [Xuất Excel] tắt; không gọi API | Bảng skeleton 8 hàng (thanh `h-3`), `aria-busy`, chữ ẩn "Đang tải dữ liệu…"; đổi trang giữ dữ liệu cũ mờ 60% | `EmptyState` icon `CircleCheck` (tông `success`): **"Không ai thiếu các trường đã chọn"** + "Đã kiểm tra N trường với bộ lọc hiện tại." + liên kết ghost "Đổi điều kiện" (focus về ô trường); [Xuất Excel] tắt | `ErrorState` trong thẻ 2: "Không tải được kết quả rà soát." + lý do + "Mã lỗi" + [Thử lại] (giữ bản nháp). Lỗi 400 `fields` hiện bằng `Callout danger` trong thẻ 1 dưới ô trường (microcopy 21.11), không dùng `ErrorState` | Bảng + dòng tóm tắt | 401 → `/login` theo cơ chế chung; mọi vai trò đều vào được nên **không có `/403`** |
| **FieldPicker** | Không chip, "Bỏ chọn tất cả" ẩn | Ô `disabled` + skeleton | "Không tìm thấy trường phù hợp" khi tìm ra rỗng | `Callout danger` "Không tải được danh sách trường." + [Thử lại] | Chip hiện ngay | — |
| **Xuất Excel** | tắt | nút "Đang xuất…" | tắt khi total = 0 | toast lỗi (21.11) | toast "Đã tải tệp ra-soat-thong-tin-thieu-YYYYMMDD.xlsx" | — |

### 21.9 Responsive

| Dải | Hành vi |
|-----|---------|
| ≥ 1280 | Bố cục 21.3; bảng đủ 5 cột |
| 1024–1279 | Ô tìm xuống hàng riêng; [Rà soát] căn phải ở hàng cuối; bảng đủ cột (chip xuống dòng) |
| 640–1023 | Bộ lọc 2 cột; bảng cuộn ngang trong thẻ, cột Mã CBVC dính trái; popup chọn trường rộng bằng ô |
| < 640 | Mọi ô 1 cột, rộng 100%; **bộ lọc (Đơn vị/Khoa-phòng/Loại/Ô tìm/Gồm cả người nghỉ việc) nằm trong khối gập** "Bộ lọc (n)" (`aria-expanded`, mặc định đóng, tự mở khi URL đã có điều kiện lọc); popup chọn trường thành **bottom sheet** toàn chiều ngang, `max-h` 70vh, nút [Xong] cố định ở chân (cao 44px); [Rà soát] rộng 100% dưới thẻ 1; [Xuất Excel] xuống dòng, rộng 100%, secondary; bảng cuộn ngang (cột Mã CBVC dính; chữ ≥ 13px; vùng bấm hàng ≥ 40px); phân trang rút gọn "‹ Trước | Trang x/y | Sau ›"; breadcrumb chỉ "‹ Nhân sự" |

### 21.10 Accessibility

- `h1` nhận focus khi vào trang (như mọi trang); thẻ 1 `section role="region" aria-label="Điều kiện rà soát"`, thẻ 2 `aria-label="Kết quả rà soát"`.
- Thứ tự Tab: ô trường → nút ✕ từng chip → "Bỏ chọn tất cả" → Đơn vị → Khoa/phòng → Loại NV → ô tìm → checkbox → [Rà soát] → [Xuất Excel] → bảng.
- Sau [Rà soát] thành công: không cướp focus; thông báo bằng dòng tóm tắt `aria-live="polite"`. Lỗi xác thực (chưa chọn trường): focus về ô trường.
- Tương phản: chip chọn `primary-700` trên `primary-50` ≈ 7,1:1; chip thiếu `warn-800` trên `warn-50` ≈ 7,0:1; chữ phụ trên `surface` dùng `ink-500` (≥ 12px), trên `surface-muted`/`canvas` dùng `ink-600`. "Thiếu" luôn bằng **chữ** (tên trường), không chỉ màu; icon trạng thái rỗng luôn kèm chữ.
- Mỗi ô lọc có `<label>`; ô tìm `type="search"` nhãn "Tìm theo Mã CBVC hoặc họ tên"; nút ✕ chip có `aria-label`; "+N trường khác" có `aria-expanded` + `aria-controls`.
- Tên truy cập gợi ý cho test: `heading` "Rà soát thông tin còn thiếu"; `combobox` "Trường cần rà soát"; `button` "Rà soát", "Xuất Excel", "Bỏ chọn tất cả"; `checkbox` "Gồm cả người đã nghỉ việc"; `searchbox` "Tìm theo Mã CBVC hoặc họ tên"; `table` "Danh sách nhân sự còn thiếu thông tin"; `link` "Bổ sung hồ sơ NV003". Thêm `jest-axe` cho trang (trạng thái chưa chọn và có kết quả).
- `forced-colors`, `prefers-reduced-motion`: theo 19.10 / 19.4.5.

### 21.11 Microcopy

| Ngữ cảnh | Văn bản |
|----------|---------|
| Mục menu / tiêu đề / breadcrumb | "Rà soát thông tin còn thiếu" |
| Mô tả trang | "Chọn các trường cần kiểm tra để xem ai còn thiếu và đôn đốc bổ sung." |
| Nhãn / placeholder ô trường | "Trường cần rà soát" / "Tìm trường: Email, Điện thoại, Quá trình công tác…" |
| Gợi ý dưới ô | "Người được liệt kê nếu thiếu ít nhất một trong các trường đã chọn." |
| Bộ đếm | "Đã chọn 3/30" · "Đã chọn 30/30 — đã đạt tối đa" · hint mục bị khóa "Tối đa 30 trường" |
| Nhóm | "Thông tin chung", "Ảnh", "Chức năng › <tên>", "Đào tạo, bồi dưỡng"; mục "Chưa có bản ghi" |
| Nút | "Rà soát", "Xuất Excel", "Đang xuất…", "Bỏ chọn tất cả", "Xong", "Thử lại", "Đổi điều kiện", "Xem thêm N trường", "Thu gọn", "+N trường khác" |
| Bộ lọc | "Đơn vị", "Khoa/phòng", "Loại nhân viên", "Tất cả", "Gồm cả người đã nghỉ việc", "Tìm theo Mã CBVC hoặc họ tên" |
| Chưa chọn (trang) | "Chọn các trường cần kiểm tra" / "Chọn ít nhất 1 trường ở trên rồi bấm Rà soát để xem ai còn thiếu." |
| Điều kiện đã đổi | "Điều kiện đã đổi — bấm Rà soát để cập nhật." |
| Tóm tắt | "37 người còn thiếu thông tin · đã kiểm tra 3 trường" |
| Rỗng | "Không ai thiếu các trường đã chọn" / "Đã kiểm tra 3 trường với bộ lọc hiện tại." |
| Đầu cột | "Mã CBVC", "Họ tên", "Khoa/phòng", "Các trường thiếu", "Số trường thiếu" |
| 400 — chưa chọn trường | "Hãy chọn ít nhất 1 trường" |
| 400 — quá 30 trường * | "Chỉ rà soát tối đa 30 trường mỗi lần. Hãy bỏ bớt trường." |
| 400 — khóa không hợp lệ * | "Có trường không còn dùng được: <khóa>. Hãy bỏ trường này và rà soát lại." + nút "Bỏ trường lỗi" (xóa các khóa nêu trong thông báo khỏi bản nháp) |
| Bỏ khóa lạ từ URL * | "Đã bỏ N trường không còn tồn tại: <nhãn/khóa>." |
| Lỗi tải trường * | "Không tải được danh sách trường." |
| Lỗi tải kết quả * | "Không tải được kết quả rà soát." (+ lý do/mã lỗi API theo 5.2) |
| Xuất: quá 5.000 dòng (400) * | "Có hơn 5.000 người — hãy thu hẹp bộ lọc rồi xuất lại." |
| Xuất thành công / lỗi * | "Đã tải tệp ra-soat-thong-tin-thieu-YYYYMMDD.xlsx" / "Không xuất được tệp. Hãy thử lại." |
| Nhãn nghỉ việc | "Đã nghỉ việc" |

(* = câu mới; thông báo 400 lấy `message` từ API khi có, bảng này là mặc định/dự phòng.)

### 21.12 Ánh xạ API và ghi chú cho DT-F01

| Hành động | API |
|-----------|-----|
| Nạp hộp chọn trường | `GET /api/missing-info/fields` → `{general[], photo[], functions[{functionId,name,items[]}], training[]}`, mỗi mục `{key,label,group}` |
| Rà soát / đổi trang | `GET /api/missing-info?fields=…&unitId&departmentId&employeeTypeId&includeLeft&q&page&pageSize` (≤ 100 dòng/trang) |
| Xuất Excel | `GET /api/missing-info/export?…` (cùng tham số, không `page`) |
| Đơn vị / Khoa-phòng / Loại NV | nguồn dữ liệu có sẵn của `/employees` (không API mới) |

Ghi chú: (1) nhãn chip/ô bảng cho trường chức năng do **client** ghép "`<Tên chức năng>` › `<Nhãn>`" từ `functions[].name` + `items[].label` (xuất Excel cũng ghép như vậy, ghi chú DT-B02); (2) `missing[]` trong từng dòng là danh sách khóa → tra nhãn bằng bản `/fields` đã tải, khóa không tra được thì hiện khóa thô (không bỏ); (3) chưa có migration 010: nhóm `training` rỗng, giao diện **không** hiển thị gì về đào tạo; sau DT-B07 chỉ cần `training[]` có phần tử là nhóm tự hiện (không đổi mã giao diện); (4) cần đối chiếu dạng chính xác của dòng kết quả (`missing[]`, tên khóa đơn vị/khoa-phòng) trong `backend/src/modules/missing-info/service.ts` khi code.

### 21.13 Điểm mở (mặc định đang dùng, không chặn DT-F01)

| # | Câu hỏi | Mặc định |
|---|---------|----------|
| R1 | Nút "Chọn cả nhóm" ở tiêu đề nhóm? | **Không** (tối đa 30 trường, dễ chạm giới hạn) |
| R2 | Lưu bộ trường hay dùng? | **Không**; lưu bằng URL/dấu trang trình duyệt |
| R3 | Bảng < 640px dạng thẻ thay vì cuộn ngang? | **Cuộn ngang** (nhất quán 19.8); dạng thẻ là P2 |
| R4 | Tự rà soát khi đổi bộ lọc? | **Không**, chỉ khi bấm Rà soát (tránh gọi API theo từng lần chọn) |
