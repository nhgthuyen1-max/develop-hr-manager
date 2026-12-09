# hr-manager

Phân hệ lưu trữ, quản lý và khai thác thông tin nhân sự (Node.js + Express + SQLite, giao diện React). Tài liệu: kế hoạch `docs/PLAN.md`, giao diện `docs/UI-SPEC.md`, hướng dẫn ADMIN `docs/ADMIN-GUIDE.md`, cài đặt Windows `docs/INSTALL-WINDOWS.md`.

## Chạy môi trường phát triển

Yêu cầu **Node.js 22 trở lên** (xem `docs/INSTALL-WINDOWS.md`: Node 20 không dùng được với `better-sqlite3` 13 và vitest 5) và npm.

```bash
npm ci --ignore-scripts                              # cài phụ thuộc (workspaces backend + frontend)
cp backend/.env.example backend/.env   # rồi điền SESSION_SECRET (>= 32 ký tự ngẫu nhiên), ví dụ:
node -p "require('crypto').randomBytes(32).toString('hex')"
npm run seed -w backend             # migration + tài khoản admin + danh mục + 9 chức năng; IN MẬT KHẨU admin MỘT LẦN
npm run dev                         # API http://localhost:8080 + giao diện http://localhost:5173 (proxy /api)
```

Mở http://localhost:5173 và đăng nhập. Muốn có dữ liệu thử: `npm run seed:demo -w backend` (thêm 50 nhân sự mẫu).

### Tài khoản seed

| Tên đăng nhập | Vai trò | Mật khẩu |
|---------------|---------|----------|
| `admin` | ADMIN | **Ngẫu nhiên, in ra một lần** ở lệnh `seed` (ghi lại; hệ thống bắt đổi ở lần đăng nhập đầu). Chạy `seed` lại không tạo mật khẩu mới. Quên mật khẩu khi dev: xóa `backend/data/hr.db*` rồi seed lại |

Seed chỉ tạo `admin`. Tài khoản `USER` do ADMIN tạo ở màn hình **Tài khoản** sau khi đăng nhập.

### Lệnh thường dùng

| Lệnh | Tác dụng |
|------|----------|
| `npm run typecheck` / `npm run lint` / `npm test` | Kiểm kiểu, ESLint (frontend), test backend + frontend |
| `npm run build` | Build frontend rồi backend (`frontend/dist`, `backend/dist`); chạy thật: `node backend/dist/server.js` (phục vụ cả giao diện ở cổng `PORT`) |
| `npm run test:e2e` | Build rồi chạy Playwright (frontend) |
| `npm run release` | Đóng gói `release/hr-manager-<ver>/` + `.zip` để cài trên Windows (B20) |
| `npm run release:verify` | Giải nén zip và chạy server thật từ bản release để kiểm tra |

## Đóng gói và cài đặt trên Windows

`npm run release` tạo thư mục + zip (gồm `node_modules` production và `scripts\windows\*.cmd`). Cách cài, sao lưu/khôi phục, nâng cấp, NSSM, HTTPS và sự cố: `docs/INSTALL-WINDOWS.md`.

## Dữ liệu mẫu (seed)

Chạy trong thư mục gốc (cần `.env` có `SESSION_SECRET`, hoặc đặt biến môi trường; `DATA_DIR` chọn nơi chứa `hr.db`):

| Lệnh | Tác dụng |
|------|----------|
| `npm run seed -w backend` | Migration, rồi tạo tài khoản `admin` (mật khẩu ngẫu nhiên in ra **một lần**, bắt đổi ở lần đăng nhập đầu), danh mục chung (54 dân tộc, tôn giáo, quốc tịch, 63 nơi cấp…) và 9 chức năng mặc định (PLAN 5.5) |
| `npm run seed:demo -w backend` | Như trên + 50 nhân sự mẫu (Mã CBVC `DM00001`…) với vài bản ghi chức năng mỗi người |
| `npm run seed:large -w backend` | Như trên + 3.000 nhân sự × ~10 bản ghi (`LG00001`…) — chỉ để đo hiệu năng |

Sau khi build: `node backend/dist/cli.js seed [demo|large]`. Chạy lại không tạo trùng và không ghi đè chỉnh sửa của ADMIN (mục danh mục/chức năng đã có, kể cả đã ẩn hoặc xóa, được giữ nguyên; mật khẩu admin không đổi). Dữ liệu mẫu ngẫu nhiên nhưng có hạt giống cố định nên mỗi nhân sự giống nhau ở mọi lần chạy.

## Đo tải API (B18)

`npm run perf -w backend`: dựng DB tạm với `seed:large`, chạy ứng dụng thật và tải bằng autocannon, 30 kết nối × 8 giây mỗi kịch bản; lệnh thoát mã 1 nếu chỉ tiêu không đạt hoặc có lỗi/`SQLITE_BUSY`. autocannon không báo p95 nên dùng p97,5 (chặt hơn) để so với ngưỡng p95. Kết quả trên máy dev:

| Chỉ tiêu | Ngưỡng | Kết quả (p97,5) |
|----------|--------|-----------------|
| Danh sách (sắp xếp theo tên) | p95 ≤ 300 ms | 180–220 ms |
| Tìm theo tên | p95 ≤ 300 ms | 110–130 ms |
| Lọc theo trường chức năng (`ff.`) | p95 ≤ 300 ms | 240–280 ms |
| Hồ sơ + bản ghi | ≤ 300 ms | 50–60 ms |
| Thống kê | ≤ 1 s | 250–310 ms |
| Xuất 3.000 dòng | ≤ 5 s | 0,9 s |
| Ghi đồng thời (30 kết nối `POST` bản ghi) | không lỗi | 430 req/s, 0 lỗi, 0 `SQLITE_BUSY` |
| Tìm trong nội dung bản ghi (`inRecords=1`) | (tham khảo) | 1,6–2,0 s |

Lưu ý `inRecords`: quét `LIKE '%…%'` trên `search_text` của ~30.000 bản ghi (không có chỉ mục toàn văn), ~14 ms mỗi yêu cầu nên 30 kết nối chạy liên tục xếp hàng dài; kịch bản này chỉ ghi nhận để tham khảo, không tính vào chỉ tiêu (muốn đạt cần chỉ mục toàn văn FTS5 — chưa làm).

## Hiệu năng nhập Excel (B17)

Đo bằng `npm run perf:import -w backend` (DB tạm với `seed:large`: 3.000 nhân sự × ~10 bản ghi chức năng; tệp 10.000 dòng; gọi API thật; máy dev, SQLite WAL). Lệnh thoát mã 1 nếu một chỉ tiêu vượt ngưỡng.

| Chỉ tiêu | Ngưỡng | Chức năng | Hồ sơ |
|----------|--------|-----------|-------|
| Kiểm tra tệp 10.000 dòng | ≤ 15 s | 0,3–0,4 s | 1,5–2,3 s |
| Sao lưu trước nhập | ≤ 5 s | 0,10 s | 0,56 s |
| Ghi 10.000 dòng | ≤ 10 s | 3,2 s | 6,1 s |
| Tổng thời gian khóa ghi (kiểm tra lại + sao lưu + ghi) | ≤ 20 s | 3,3 s | 8,7 s |
| Hoàn tác bằng ROLLBACK (lỗi ở dòng cuối) | ≤ 2 s | 0,4 s | 0,8 s |
| Khôi phục vật lý từ bản sao lưu | ≤ 30 s | 1,1 s | 1,6 s |
