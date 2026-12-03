# UI-SPEC — Phân hệ "Quản lý thông tin nhân sự"

> Phiên bản: 1.0 — Ngày: 2026-12-03 — Người lập: ui-ux-designer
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
- Khôi phục: hộp xác nhận 1 bước nhẹ "Khôi phục <tên>?" → `POST /api/trash/:entity/:id/restore` → 200 `{id, restored:true}` → toast + dòng biến mất. Lỗi 409 hiển thị trong hộp: ví dụ "Đã có trường cùng khóa đang hoạt động", hồ sơ trùng CCCD với hồ sơ đang hoạt động, khoa/phòng cần đơn vị chưa xóa, trường vượt giới hạn 40/8. Không có xóa cứng ở giai đoạn 1 (ghi chú cuối trang: "Mục trong Thùng rác được giữ lại để khôi phục.").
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
