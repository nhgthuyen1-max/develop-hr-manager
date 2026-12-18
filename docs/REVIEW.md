# REVIEW — Backend B01–B19, B22 (PLAN v3.2)

> Người kiểm: tester — Ngày: 2026-12-03 — Phạm vi: toàn bộ `backend/` (B20/B21 cố ý hoãn sang giai đoạn Frontend, không tính lỗi).
> Vòng kiểm: **2/3** (kiểm lại ngày 2026-12-03 sau khi coder sửa vòng 1). Số lần kiểm từng bug: xem mục 8.

## 1. Kết luận

**PASS (vòng 2/3)** — không còn Critical/High. H-01 và M-01 đã hết (tự tái hiện lại, xem mục 8). Kết luận vòng 1 là FAIL (H-01) — giữ nguyên bên dưới để truy vết. Còn lại chỉ Low đã được chấp nhận (L-01, L-03, L-04, L-06, L-07) và L-05 (phần tên tệp trước nhập).

## 2. Kết quả chạy thật

| Lệnh | Kết quả |
|------|---------|
| `npm install` | Xong. `npm audit`: 3 cảnh báo (kysely high, exceljs/uuid moderate) — xem L-04 |
| `npm test -w backend` (23 tệp có sẵn) | **345/345 xanh**, ~15 s |
| `npx tsc -p backend/tsconfig.json --noEmit` | 0 lỗi |
| Test QA mới `backend/tests/qa-review.test.ts` | 118 test: **117 xanh, 1 đỏ** (đỏ = M-01, cố ý để làm bằng chứng) |
| `npm run perf -w backend` (seed:large, 30 kết nối) | Đạt mọi chỉ tiêu bắt buộc: danh sách p97,5 211 ms, tìm tên 127 ms, `ff.` 276 ms, hồ sơ+bản ghi 57 ms, thống kê 269 ms, xuất 3.000 dòng 1,1 s, ghi đồng thời 0 lỗi, 0 `SQLITE_BUSY`. `inRecords`: p97,5 **2.531 ms** (p50 562 ms) — mục tham khảo, xem L-01 |
| `npm run perf:import -w backend` (10.000 dòng) | Đạt: kiểm tra 0,4 s (chức năng)/2,1 s (hồ sơ); sao lưu 0,12/0,55 s; ghi 3,4/6,1 s; tổng khóa ghi 3,7/8,3 s; ROLLBACK 0,44/0,79 s; khôi phục vật lý 0,9/1,1 s |
| `npx eslint` | Không chạy được: repo không có cấu hình ESLint, không có script `lint` — xem L-03 |

Test QA bổ sung phủ: ma trận RBAC (35 endpoint quản trị × USER → 403, × chưa đăng nhập → 401), CSRF (10 route ghi + header sai giá trị), cờ cookie phiên, khóa tài khoản có hiệu lực ngay, SQL injection (q/sort/status/unitId/pageSize/`ff.`/by-code/audit), đường dẫn tệp (6 biến thể traversal sao lưu, tên tệp tải lên `../..`, tệp đổi đuôi, nosniff + attachment), chống chèn công thức khi xuất (5 payload), đồng thời (2 PATCH cùng version; 20 request tạo cùng Mã CBVC khác hoa/thường → 1×201 + 19×409), mass assignment, đầu vào đăng nhập xấu, body > 1 MB → 413.

## 3. Danh sách lỗi

| ID | Mức độ | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa |
|----|--------|--------|--------|---------------|-----------|
| H-01 | **High** | `backend/src/modules/import/xlsx-reader.ts:61-72` (`inspectZip` chỉ cộng `entry.uncompressedSize` khai báo trong central directory) và `:229-232` (`parseWorkbook` → `workbook.xlsx.load`) | Chống zip bomb có thể bị qua mặt: kẻ tải lên khai báo kích thước giải nén nhỏ trong central directory/local header nhưng dữ liệu thật rất lớn. yauzl cho qua, exceljs/JSZip giải nén toàn bộ vào bộ nhớ rồi mới phát hiện lệch và từ chối. Bất kỳ tài khoản USER nào cũng gọi được `POST /api/imports/validate` → có thể làm cạn RAM và làm sập cả tiến trình Node phục vụ toàn đơn vị (máy mục tiêu chỉ ≥ 4 GB, PLAN A5). Vi phạm ý định US-18 / B14 ("giải nén > 100 MB → 400, không gọi exceljs"). | Dựng `.xlsx` hợp lệ, thay `xl/worksheets/sheet1.xml` bằng 1.000 MB ký tự trắng (nén chỉ ~1 MB), vá `uncompressedSize` = 2000 ở central directory (offset +24) và local header (offset +22), rồi gọi `readXlsxUpload({originalname:'a.xlsx', buffer}, {maxRows:10000, maxBytes:10 MiB})` với `node --max-old-space-size=512`. Kết quả đo: tệp zip 1,0 MB → RSS **2.187 MB**, 5,2 s rồi mới trả `INVALID_FILE` (mẫu 300 MB: RSS 1.050 MB, 1,7 s). Tỉ lệ tuyến tính → tệp 10 MB (giới hạn cho phép) tương đương ~10 GB giải nén. | Trước khi gọi exceljs, đọc từng mục bằng `yauzl.openReadStream` và đếm byte thực tế; hủy ngay khi tổng > 100 MB (hoặc một mục > ngưỡng, ví dụ 50 MB). Từ chối luôn mục có `uncompressedSize` khai báo ≠ số byte đọc được. Thêm test zip khai báo sai kích thước (kiểm tra thời gian < 2 s, bộ nhớ không tăng quá ngưỡng) vào `tests/import-foundation.test.ts`. |
| M-01 | Medium | `backend/src/modules/auth/routes.ts:15` (`loginSchema.username` không có `.max`), `:57-64` (ghi `after: { username, ip }` vào `audit_logs`) | Người chưa đăng nhập ghi được tối đa ~1 MB (giới hạn body JSON) vào `audit_logs` cho mỗi request đăng nhập sai; throttle chỉ theo từng tên (đổi tên mỗi lần là qua mặt) và không theo IP → làm phình CSDL, sao lưu, làm chậm trang Nhật ký. | Test đỏ: `tests/qa-review.test.ts` › "Đăng nhập: đầu vào xấu › tên đăng nhập quá dài…": POST `/api/auth/login` với `username` 200.000 ký tự → 401, `audit_logs.after` dài **200.032** ký tự (kỳ vọng < 2.000). | Giới hạn `username` ≤ 64 ký tự trong `loginSchema` (quá dài → 400 hoặc 401 không ghi audit); cắt `username` khi ghi audit; thêm giới hạn tần suất theo IP (ví dụ 20 lần sai/phút) cho `/auth/login`. |
| L-01 | Low (ngoài ngưỡng, đã biết) | `backend/src/modules/employees/list-query.ts:163-165` (`recordKeywordCondition`, quét `LIKE` trên `function_records.search_text`) | Tìm `inRecords=1` trên 30.000 bản ghi: p97,5 2,5 s, p50 562 ms ở 30 kết nối (đo lại hôm nay). Truy vấn đồng bộ làm các request khác xếp hàng. PLAN không đặt chỉ tiêu bắt buộc cho `inRecords` (B11) nên không chặn PASS. | `npm run perf -w backend`, dòng "THAM KHẢO Tìm trong nội dung bản ghi". | FTS5 trên `function_records.search_text`, hoặc giới hạn tần suất/ghi chú trên giao diện; cân nhắc `LIMIT` trên EXISTS. |
| L-02 | Low | `backend/src/modules/import/routes.ts:93-99, 105-110` | Tên tệp biểu mẫu lệch PLAN US-17: `mau-nhap-nhan-su.xlsx` / `mau-nhap-<mã>.xlsx` (PLAN: `mau-nhap-ho-so-YYYYMMDD.xlsx` / `mau-nhap-<mã>-YYYYMMDD.xlsx`). Coder đã ghi ở B15 nhưng chưa được duyệt. | `GET /api/imports/templates/employees` → xem `Content-Disposition`. | Thêm hậu tố ngày `YYYYMMDD` (giờ VN) và đổi `nhan-su` → `ho-so`, hoặc sửa PLAN cho khớp. |
| L-03 | Low | Gốc repo, `backend/package.json` | Không có cấu hình ESLint và script `lint`, trong khi PLAN mục 4 yêu cầu "ESLint sạch" (có cả chú thích `eslint-disable` trong `lib/files.ts:68`). `npx eslint` báo thiếu `eslint.config.*`. | `cd backend && npx eslint src tests`. | Thêm `eslint.config.mjs` (typescript-eslint) + script `lint`; sửa các cảnh báo. |
| L-04 | Low | `backend/package.json` (kysely 0.27, exceljs) | `npm audit --omit=dev`: kysely ≤ 0.28.16 (JSON-path/`sql.lit`, mức high theo advisory), exceljs → uuid (moderate). Đã rà: mã không dùng `sql.lit`, `JSONPathBuilder.key()/.at()`; `dialect.ts:23` kiểm khóa JSON bằng `^[a-z0-9_]+$` và truyền tham số ràng buộc → hiện không khai thác được. | `npm audit --omit=dev`. | Ghi nhận rủi ro; nâng kysely khi chuyển sang ESM; theo dõi bản vá exceljs. |
| L-05 | Low | `backend/src/lib/backup.ts:115-118`, `backend/.env.example` | Lệch PLAN đã được coder ghi chú: tên bản sao lưu trước nhập `hr-YYYYMMDD-HHmmss-preimport-job<id>.db` (PLAN US-23: `hr-preimport-…-<8 ký tự uuid>.db`); `BACKUP_KEEP=14`, `BACKUP_TIME=02:00` (PLAN US-16: 30 và 23:00). Chức năng không ảnh hưởng. | Đọc `.env.example`, chạy commit nhập. | Thống nhất PLAN và mã (sửa một trong hai). |
| L-06 | Low | `backend/src/modules/auth/routes.ts:43-52`, `throttle.ts` | Khóa 15 phút theo tên đăng nhập trước khi kiểm mật khẩu → ai cũng khóa được tài khoản `admin` bằng 5 lần sai (DoS đăng nhập). Đúng theo đặc tả US-01 nên chỉ ghi nhận. Bộ đếm trong RAM nên mất khi khởi động lại (đã ghi ở B03). | 5 lần POST login sai với `username=admin` → lần 6 (đúng mật khẩu) vẫn 429. | Cân nhắc khóa theo cặp (tên, IP) hoặc cho ADMIN cách mở khóa; giữ nguyên nếu chấp nhận rủi ro LAN. |
| L-07 | Low | `backend/src/lib/backup.ts:90-93` (`copyNewUploads` dùng `fs.cpSync` đồng bộ), `backend/src/modules/import/jobs.ts` (thư mục phiên chỉ dọn sau 24 giờ) | (a) Sao lưu hằng ngày chép `uploads` đồng bộ → chặn event loop khi thư mục lớn. (b) Mỗi lượt kiểm tra lưu `source.xlsx` (≤ 10 MB) + `rows.json`; không giới hạn số lượt/người → có thể đầy ổ trong 24 giờ. | (a) tạo vài GB tệp trong `uploads`, chạy sao lưu; (b) gọi `/imports/validate` lặp lại. | (a) `fs.promises.cp` hoặc chép theo lô; (b) giới hạn số phiên `VALIDATED` còn hiệu lực mỗi người (ví dụ 5) và dọn phiên hết hạn 30 phút sớm hơn. |
| L-08 | Low | `backend/src/modules/users/service.ts` (`listUsers`, ~dòng 55) | `q` tìm tài khoản không thoát ký tự `%`/`_` của LIKE (các module khác đã dùng `escapeLike`). Không phải injection, chỉ sai kết quả (ADMIN-only). | `GET /api/users?q=%` → trả mọi tài khoản. | Dùng `escapeLike` + `ESCAPE '\\'` như `list-query.ts`. |

## 4. Đối chiếu từng task

Ký hiệu: Đạt = các mục "Xong khi" có test xanh hoặc đã đối chiếu mã; Đạt* = đạt, có lệch nhỏ đã ghi ở "Lệch".

| Task | KQ | Bằng chứng | Lệch / ghi chú |
|------|----|-----------|----------------|
| B01 Khung Express | Đạt | `tests/app.test.ts`; `.gitignore` có `node_modules`, `.env`, `*.db*`, `release/`, dữ liệu; `express.json` 1 MB (QA: 413) | — |
| B02 CSDL/migration/tiện ích | Đạt | `db.test.ts`, `lib.test.ts` (PRAGMA WAL, UNIQUE `staff_code` kể cả xóa mềm, `normalize`, `normalizeStaffCode`, `age`); migration chạy 2 lần | — |
| B03 Phiên/RBAC/CSRF/tài khoản | Đạt* | `auth.test.ts`, `users.test.ts` + QA: cookie HttpOnly/SameSite=Strict, regenerate phiên khi login, khóa tài khoản hiệu lực ngay, ma trận RBAC 35 endpoint, CSRF 10 route; không lộ `password_hash` | `secure:false` (HTTP trong LAN, khớp Q3). L-06, M-01 |
| B04 Audit | Đạt | `audit.test.ts`; không có route sửa/xóa audit (QA ma trận 401/403) | M-01 (audit đăng nhập sai không giới hạn độ dài) |
| B05 Xóa 2 bước/thùng rác | Đạt | `delete.test.ts` (token sai/hết hạn/dùng lại/khác người → 400, USER 403) | — |
| B06 Đơn vị/khoa/danh mục | Đạt | `catalogs.test.ts` | — |
| B07 Hồ sơ, Mã CBVC | Đạt | `employees.test.ts` + QA: 20 request đồng thời cùng mã → 1×201 + 19×409; 2 PATCH cùng `version` → 200/409; mass-assignment (`id`, `createdBy`, `deletedAt`, `photoFileId`, `version`, `status`) không ghi đè; USER đổi mã → 403 không lưu gì | — |
| B08 Ảnh & tệp | Đạt | `files.test.ts` + QA: tệp đổi đuôi/đuôi `.svg`/không đuôi → 400, tên `../../evil\..\x.pdf` → `x.pdf`, `attachment` + `filename*=UTF-8''` + `nosniff` | Tệp lưu UUID không đuôi, ngoài thư mục web (đối chiếu mã `lib/files.ts:111-118`) |
| B09 Chức năng động | Đạt | `functions.test.ts` | — |
| B10 Bản ghi/validator/chỉ mục | Đạt* | `records.test.ts` | Giới hạn đã ghi: đổi tên mục danh mục không cập nhật `search_text` bản ghi cũ |
| B11 Lọc/tìm theo bản ghi | Đạt* | `records-filter.test.ts` + QA injection (`ff.*`, `q`, `sort`, `%`) | Hiệu năng `inRecords`: L-01 |
| B12 Xuất Excel | Đạt | `export.test.ts` + QA chèn công thức: 5 payload (`=`, `+`, `-`, `@`, tab) đều được thoát, không có ô công thức thật; perf xuất 3.000 dòng 1,1 s | — |
| B13 Thống kê | Đạt | `stats.test.ts`; perf p97,5 269 ms | — |
| B14 Nền tảng nhập | **Đạt có điều kiện** | `import-foundation.test.ts`: 415/400/zip/vba/>1.000 mục/>10.000 dòng/>60 cột/ô ngày/Mã CBVC… đều xanh | **H-01**: chống zip bomb chỉ dựa kích thước khai báo, bị qua mặt |
| B15 Biểu mẫu nhập | Đạt* | `import-template.test.ts` (7 cột/nhãn `*`/mã kỹ thuật/Hướng dẫn/Danh mục/`_meta`/409/404/401) | L-02 (tên tệp) |
| B16 Nhập bản ghi chức năng | Đạt* | `import-function.test.ts` (21 test) gồm lỗi dòng 500/1.000 → hoàn tác, `SNAPSHOT`, 503, 410, trùng `SKIP`/`ALLOW` | Lệch đã ghi: thông báo "còn dòng lỗi" không nêu số dòng (PLAN: "Tệp còn N dòng lỗi"); chức năng chỉ nhận `mode=CREATE` |
| B17 Nhập hồ sơ + đo hiệu năng | Đạt* | `import-employee.test.ts` (13); `perf:import` đạt mọi ngưỡng (xem mục 2) | `duplicateRows` hồ sơ luôn 0 (trùng là lỗi) — khớp US-20 |
| B18 Seed + đo tải | Đạt* | `seed.test.ts`; `perf` đạt | `inRecords` L-01 (không bắt buộc). Có thêm migration 004 và sửa `list-query.ts` ngoài file task (đã ghi, hợp lý) |
| B19 Sao lưu/khôi phục | Đạt* | `backup.test.ts`, `backup-migrate.test.ts`; QA traversal 6 biến thể → 400/404; tên tệp phải khớp `^hr-[A-Za-z0-9-]+\.db$` | Chữ ký `backup(config, opts)` khác PLAN (đã ghi); L-05, L-07 |
| B22 Cổng ghi/sao lưu trước nhập/khôi phục | Đạt | `import-safety.test.ts` (30 test, mục (1)–(11)); đối chiếu mã `lib/import-safety.ts`: sao lưu → so dấu vân tay bản sao với dữ liệu sống → ghi 1 transaction (trạng thái `COMMITTED` nằm trong cùng transaction) → lỗi: ROLLBACK + đối chiếu vân tay, khôi phục vật lý dự phòng; `RESTORE_REQUIRED.json` bền qua khởi động lại; `initWriteGate` gọi lại trong `createApp` an toàn vì tệp đánh dấu vẫn còn | Cửa sổ hẹp đã ghi (f): request đã qua cổng ngay trước lúc giành khóa có thể ghi lọt, được phát hiện bằng so vân tay bản sao lưu và người dùng thử lại — chấp nhận được |
| B20, B21 | Hoãn | Theo yêu cầu — không tính | — |

## 5. Review theo checklist

- **Xác thực/RBAC:** mọi router đều gắn `requireAuth`; endpoint quản trị gắn `requireAdmin` (rà từng `routes.ts` + ma trận test). `loadUser` đọc lại DB mỗi request nên khóa/đổi vai trò có hiệu lực ngay. Reset/đổi mật khẩu hủy các phiên khác. bcrypt cost 10, mật khẩu tối đa 128 ký tự (không treo bcrypt; QA: mật khẩu 900 KB → bị chặn < 3 s).
- **CSRF:** `requireCsrfHeader` áp cho mọi POST/PUT/PATCH/DELETE trong `/api`, kể cả login/logout; kết hợp SameSite=Strict.
- **SQL injection:** mọi giá trị đi qua tham số ràng buộc; chỗ dùng `sql.raw`/`sql.ref`/`sql.table` chỉ nhận hằng nội bộ (`SORTS` là enum kiểm bởi Zod, tên bảng/cột từ registry cố định). LIKE được thoát (`escapeLike`) — trừ L-08.
- **Upload/đường dẫn:** kiểm đuôi + chữ ký + kích thước, không tin mimetype, lưu UUID không đuôi, tải xuống ép `attachment`; `GET /api/files/:id` chỉ nhận số; tải sao lưu kiểm tên bằng regex. Tệp nhập `.xlsx`: kiểm theo thứ tự đuôi → kích thước → chữ ký ZIP → yauzl → exceljs; từ chối `vbaProject.bin`; tên tệp phiên là UUID do máy chủ sinh. Điểm yếu duy nhất: H-01.
- **Chống chèn công thức:** `safeCell` áp cho xuất, biểu mẫu (nhãn, danh mục, ví dụ), tệp lỗi; có test.
- **Toàn vẹn nhập Excel/sao lưu/khôi phục:** trình tự khớp 5.9.4; sao lưu bị lỗi không ghi gì; lỗi ghi → dừng ngay + hoàn tác bằng transaction, có đường khôi phục vật lý đã được test ép; audit `IMPORT_ROLLBACK` ghi sau khôi phục; sao lưu/xoay vòng tách theo loại và bảo vệ bản `RESTORE_FAILED`.
- **Đồng thời:** chỉ 1 lượt nhập giữ cổng (kiểm tra và đặt trạng thái đồng bộ); version tối ưu (`WHERE version = ?`) cho hồ sơ và bản ghi; UNIQUE index chặn trùng Mã CBVC (QA 20 request đồng thời đạt); SQLite một kết nối nên không có `SQLITE_BUSY` ở perf.
- **Hiệu năng:** không thấy N+1 trong luồng nhập (tra mã bằng bản đồ nạp trước, nạp ngữ cảnh 1 lần cho cả lượt ghi); số liệu đo ở mục 2. Điểm nghẽn duy nhất: L-01.
- **Dễ bảo trì:** mô-đun tách rõ, có khung dùng chung (`code-list`, `soft-delete`, `TargetHandler`); thiếu ESLint (L-03).

## 6. Việc cần coder làm (vòng 2)

1. **H-01 (bắt buộc):** kiểm tra kích thước giải nén thực tế khi đọc `.xlsx`; thêm test.
2. **M-01 (khuyến nghị mạnh):** giới hạn độ dài `username` đăng nhập và cắt khi ghi audit; test `tests/qa-review.test.ts` hiện đỏ sẽ xanh khi sửa xong.
3. Low: L-02…L-08 xử lý hoặc ghi nhận chấp nhận vào PLAN; L-01 chỉ ghi nhận.

Sau khi coder sửa, tester kiểm lại H-01 và M-01 (lần 2/3).

## 7. Coder đã sửa vòng 1

- **H-01 — Đã sửa** (commit 0a1d3bf): `inspectZip` giải nén từng mục bằng `yauzl.openReadStream`, đếm byte thực, hủy khi tổng > 100 MB hoặc khi byte thật ≠ `uncompressedSize` khai báo; chỉ tệp qua bước này mới tới exceljs (cùng bộ đệm bất biến nên không thể giải nén vượt giới hạn). Test mới trong `tests/import-foundation.test.ts` (bom 300 MB khai báo 2.000 byte: 400 trong < 2 s, RSS tăng < 200 MB; đỏ trên mã cũ, RSS +325 MB).
- **M-01 — Đã sửa** (commit 7fbf25c): `username` ≤ 64 ký tự (dài hơn → 400, không ghi audit nên không cần cắt chuỗi); giới hạn 20 lần sai/phút theo IP (`IpLoginThrottle`, 429 + `Retry-After`). Test `qa-review.test.ts` xanh; thêm `tests/auth-ip-throttle.test.ts` và test 64/65 ký tự trong `auth.test.ts`.
- **L-08 — Đã sửa** (ad45054): `escapeLike` + `ESCAPE` ở `listUsers`; test `q=%`.
- **L-02 — Đã sửa** (9a5d5a5): `mau-nhap-ho-so-YYYYMMDD.xlsx`, `mau-nhap-<mã>-YYYYMMDD.xlsx` (giờ VN).
- **L-05 — Đã sửa một phần** (794fc6d): mặc định `BACKUP_KEEP=30`, `BACKUP_TIME=23:00` khớp PLAN. Tên bản sao lưu trước nhập giữ `…-preimport-job<id>.db` (chấp nhận, vì mang mã phiên nhập, phục vụ suy ra `kind` và tra cứu).
- **Chấp nhận (không sửa):** L-01 (`inRecords` ngoài ngưỡng, không bắt buộc), L-03 (ESLint chưa cấu hình), L-04 (kysely/exceljs — rủi ro đã rà, không khai thác được), L-06 (khóa theo tên đúng đặc tả US-01), L-07 (sao lưu `uploads` đồng bộ, phiên nhập chưa giới hạn số lượng).
- Kết quả: `npm test -w backend` 467/467 xanh; `npx tsc -p backend/tsconfig.json --noEmit` 0 lỗi.

## 8. Kiểm lại vòng 2/3 (2026-12-03)

**Chạy thật:** `npm test -w backend` → 25 tệp, **467/467 xanh** (18,6 s). `npx tsc -p backend/tsconfig.json --noEmit` → 0 lỗi.

| Bug | Số lần kiểm | Kết quả | Bằng chứng |
|-----|-------------|---------|-----------|
| H-01 | 2/3 | **ĐÃ HẾT** | Tự dựng zip bom (mục 1.000 MB ký tự trắng, nén ~1 MB, khai báo `uncompressedSize`=2000 ở cả local header lẫn central directory) rồi gọi `readXlsxUpload` → 400 `INVALID_FILE`, < 2 s (test tạm, đã xóa). `inspectZip` nay đọc stream từng mục, đếm byte thực, hủy khi vượt 100 MB hoặc lệch kích thước khai báo (`xlsx-reader.ts:60-125`). |
| M-01 | 2/3 | **ĐÃ HẾT** | `username` 200.000 ký tự → 400, 65 ký tự → 400, 64 ký tự → 401; không ghi audit cho request bị 400. 25 lần sai với tên khác nhau từ cùng IP → lần 21+ trả 429, đăng nhập đúng mật khẩu lúc đó cũng 429 (`Retry-After`). `qa-review.test.ts` xanh. |
| L-08 | 2/3 | Đã hết | `users.test.ts:135` (`q=%25`) xanh. |
| L-02 | 2/3 | Đã hết | `GET /imports/templates/employees` → `mau-nhap-ho-so-YYYYMMDD.xlsx`; theo chức năng `mau-nhap-<mã>-YYYYMMDD.xlsx` (`routes.ts:96,108`; test `import-template.test.ts:89,253`). Khớp PLAN US-17. |
| L-05 | 2/3 | Còn lệch nhẹ (Low, chấp nhận) | Mặc định `BACKUP_KEEP=30`, `BACKUP_TIME=23:00` (`config.ts:18,24`, `.env.example:22-23`) **đúng**. Tên bản trước nhập `hr-…-preimport-job<id>.db` ≠ PLAN US-23 (`hr-preimport-…-<8 ký tự uuid>.db`): chức năng không ảnh hưởng, đề nghị cập nhật PLAN. |

**Đối chiếu mặc định sao lưu với PLAN:** bản đúng theo đặc tả gốc là **BACKUP_KEEP=30, BACKUP_TIME=23:00** (PLAN dòng 133, tiêu chí "Xong khi" của US-16; mục 5.8 dòng 364-370 và 5.9.4 không nêu số khác). Ghi chú B19 ở **PLAN dòng 545** ("mặc định 14 … `BACKUP_TIME=02:00`") là ghi chú của coder khi làm B19, không phải đặc tả; nay đã cũ so với mã (30/23:00). Đề nghị planner/điều phối sửa ghi chú dòng 545 (tester không sửa PLAN). Test `backup.test.ts:170` khẳng định mặc định `23:00`; `backup.test.ts:164` chỉ kiểm hàm `cronExpression('02:00')` (đầu vào tùy ý, không phải mặc định).

**Rà regression ở phần đã sửa:** không thấy hồi quy. Lưu ý (Low, không chặn): (a) `inspectZip` giải nén mỗi tệp thêm 1 lần trước exceljs (tăng CPU, tệp ≤ 10 MB nên chấp nhận); (b) `IpLoginThrottle` theo `req.ip` — nếu sau này đặt sau reverse proxy mà không cấu hình `trust proxy` thì mọi người dùng chung 1 IP; hiện LAN trực tiếp nên không ảnh hưởng.

**Không có bug nào vượt 3 lần kiểm → không có `docs/BLOCKED-*.md`.**

---

# REVIEW — Frontend F01–F15 — Frontend vòng 1

> Người kiểm: tester — Ngày: 2026-12-03 — Phạm vi: toàn bộ `frontend/` + `docs/ADMIN-GUIDE.md` (F15), đối chiếu PLAN 6.3 ("Xong khi" F04–F15), UI-SPEC, FRONTEND-NOTES.
> Vòng kiểm: **1/3**. Số lần kiểm từng bug: xem bảng bên dưới (cột "Lần kiểm").

## FE-1. Kết luận

**PASS (vòng 1/3)** — không còn Critical/High. Còn 1 Medium và 5 Low (đều không chặn), không có bug nào vượt giới hạn kiểm → không có `docs/BLOCKED-*.md`.

## FE-2. Kết quả chạy thật

| Lệnh | Kết quả |
|------|---------|
| `npm run typecheck` | 0 lỗi (backend + frontend) |
| `npm run lint` | 0 lỗi/cảnh báo (ESLint frontend, gồm `e2e/`) |
| `npm test` | Backend 25 tệp/467 test xanh; Frontend **24 tệp/256 test xanh**. Có dòng "Not implemented: navigation to another Document" của jsdom (do `<a download>`/điều hướng, vô hại) |
| `npm run test:e2e` (build + Playwright, Chromium có sẵn, trace off) | **9/9 xanh** (~11 s): tạo chức năng, thêm bản ghi kèm tệp, lọc/xuất/thống kê, Mã CBVC trùng và tra theo mã, đổi mã, nhập Excel (chặn .csv, lỗi dòng/cột, sao lưu trước nhập), chế độ "Chỉ cập nhật", phân quyền USER, xóa 2 bước + thùng rác |
| `vite build` | Thành công; cảnh báo 1 chunk JS 582 kB (> 500 kB) — xem FE-L1 |

Không thêm tệp test mới: các tiêu chí "Xong khi" đã có test RTL theo từng trang + 9 kịch bản E2E + 2 test axe; không tìm được lỗi cần test chứng minh.

## FE-3. Đối chiếu "Xong khi" (F01–F15)

| Task | Kết quả | Bằng chứng |
|------|---------|-----------|
| F01 | Đạt | build ra `frontend/dist`, backend phục vụ (E2E chạy trên bản build); test RTL xanh |
| F02 | Đạt | `api/client.ts:57-120` gửi `X-Requested-With: hr-manager` + `credentials: same-origin`; `auth/guards.tsx` (401 → `/login?next`, đổi mật khẩu bắt buộc, `RequireAdmin` → `/403`); `ApiError{status,code}` |
| F03 | Đạt | test Combobox/DateInput/Pagination/ConfirmDeleteDialog xanh |
| F04 | Đạt | lọc nằm trên URL, `ff.<id>`, xuất tải tệp theo bộ lọc (E2E #3) |
| F05 | Đạt | form RHF+Zod khớp backend, tra theo mã, ảnh (E2E #4, #5) |
| F06–F07 | Đạt | trường động, tab bản ghi, 409 `VERSION_CONFLICT`, 503 giữ dữ liệu (E2E #2) |
| F08 | Đạt | trang xem + lịch sử đổi mã |
| F09–F10 | Đạt | thiết kế chức năng, danh mục chung; ADMIN-only (E2E #1, #9) |
| F11 | Đạt | thống kê (E2E #3) |
| F12 | Đạt | tài khoản/nhật ký/thùng rác/hệ thống |
| F13 | Đạt | nhập Excel 3 bước, lịch sử nhập, banner cổng ghi (E2E #6, #7) |
| F14 | Đạt | E2E 9 kịch bản xanh |
| F15 | Đạt | `docs/ADMIN-GUIDE.md` có đủ mục: tài khoản, danh mục, Mã CBVC (không cấp lại…), kiểu trường/bắt buộc/lọc 8 trường, danh mục riêng, xóa 2 bước/thùng rác/hậu quả, giới hạn tìm kiếm-thống kê, nhập Excel 8.1–8.11 (Lưu thành .xlsx, 3 chế độ, tệp lỗi, sao lưu/khóa ghi/tự khôi phục, trạng thái), nhật ký, sao lưu, ví dụ "Chứng chỉ hành nghề" |

## FE-4. Danh sách phát hiện

Không có Critical/High.

| Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa | Lần kiểm |
|-----|--------|--------|---------------|-----------|----------|
| Medium | `frontend/src/router.tsx` (không có `errorElement`), `src/main.tsx`/`App.tsx` (không có ErrorBoundary — `grep errorElement\|ErrorBoundary\|componentDidCatch src` rỗng) | Một lỗi ném trong lúc render (ví dụ dữ liệu API bất ngờ làm `.map` trên `undefined`) làm cả ứng dụng trắng trang hoặc hiện màn hình lỗi mặc định của React Router bằng tiếng Anh, mất dữ liệu đang nhập | Mock một response làm component ném khi render (vd. `GET /api/functions` trả `{}`), mở `/employees` | Thêm `errorElement` ở route gốc (và/hoặc ErrorBoundary quanh `AppLayout`) hiện `ErrorState` tiếng Việt + nút "Tải lại trang" | 1/3 — **Đã sửa**: `components/RouteErrorBoundary.tsx` gắn làm `errorElement` ở route gốc (`router.tsx`), test `RouteErrorBoundary.test.tsx` |
| Low | `frontend/src/components/ui/Modal.tsx:48-89` | Hộp thoại có focus trap và trả focus nhưng không làm nền `inert`/`aria-hidden`; trình đọc màn hình vẫn duyệt được nội dung phía sau | Mở bất kỳ modal, dùng screen reader duyệt ngoài hộp | Đặt `inert` (hoặc `aria-hidden`) cho `#root` khi có modal | 1/3 |
| Low | Test a11y `src/a11y.test.tsx` | Mới có 2 trang (đăng nhập, Hệ thống) chạy axe, không đo `color-contrast` (jsdom) | Đọc tệp | Thêm axe cho danh sách, form hồ sơ, nhập Excel; kiểm tay tương phản | 1/3 |
| Low | Build: `vite build` cảnh báo chunk 582 kB (gzip 176 kB) | Không tách mã theo route; LAN nên chấp nhận được | `npm run build -w frontend` | `React.lazy` cho nhóm `/admin/*`, `/import`, `/stats` | 1/3 |
| Low | `api/client.ts` `stringifyDetails` | `details` ép về chuỗi nên mảng (vd. `columns` lỗi cấu trúc nhập) hiện thành một dòng nối dấu phẩy | Xem notes F13 | Giữ kiểu gốc cho khóa đã biết | 1/3 |
| Low | `docs/FRONTEND-NOTES.md` (F04) | Tên trang "Danh sách nhân sự" thay vì "Nhân sự" của sơ đồ 8.3 | — | Cập nhật UI-SPEC cho khớp | 1/3 |

## FE-5. Rà soát bảo mật

- **XSS:** không có `dangerouslySetInnerHTML`/`innerHTML`/`eval`/`window.open` trong `src` (grep). Mọi dữ liệu người dùng (tên, danh mục, thông điệp lỗi backend, tên tệp) hiển thị qua JSX nên được React thoát ký tự. Không dùng `localStorage`/`sessionStorage` (phiên chỉ ở cookie). `<a href>` duy nhất là liên kết bỏ qua điều hướng `#main`. Tải xuống dùng blob + `<a download>` tạm, có `revokeObjectURL`.
- **Open redirect:** `?next` đi qua `utils/safeNext.ts` (chặn `//`, `/\`, `scheme:`) ở `GuestOnly`.
- **CSRF:** mọi request (fetch và XHR upload) gửi `X-Requested-With: hr-manager`, cookie `same-origin`; backend kiểm tra header.
- **Phân quyền:** `RequireAdmin` bọc toàn bộ `/admin/*` (USER → `/403`, E2E #8 xác nhận); `useIsAdmin` ẩn menu quản trị, nút Xóa (hồ sơ, bản ghi), đổi Mã CBVC, chế độ nhập "Cập nhật/Chỉ cập nhật", bộ lọc người nhập, `backupPath`. Đây chỉ là lớp UI — backend vẫn là nơi cưỡng chế (đã có test backend). Đăng xuất/401 xóa toàn bộ cache (`clearSession`, `logout`) nên không rò dữ liệu sang người dùng khác trên cùng trình duyệt.
- **Mật khẩu:** quy tắc đổi mật khẩu phía client (≥ 8, chữ + số, ≤ 128) khớp `backend/src/modules/auth/password.ts`.
- **Ảnh/tệp:** `<img src=/api/employees/:id/photo>` dùng cookie; backend trả `Cache-Control: private, no-cache` nên đổi ảnh được làm mới.

## FE-6. Các điểm "Chưa làm" trong FRONTEND-NOTES — có phải lỗi?

| Mục | Kết luận |
|-----|----------|
| Responsive dưới 1024/1280 px (ẩn cột, nút "Bộ lọc (n)", cột Mã CBVC dính trái, menu "⋯", Combobox chọn nhóm) ở F04/F09/F10/F12 | Chấp nhận: UI dành cho máy tính trong LAN; bố cục vẫn tự xếp 1 cột/cuộn ngang, không mất chức năng |
| Không có popover lịch ở ô ngày | Chấp nhận: nhập `dd/MM/yyyy` có kiểm tra |
| Modal thay panel bên phải (nhật ký, lịch sử nhập) | Chấp nhận (khác bố cục, cùng nội dung) |
| Tệp đính kèm hiện nhãn chung "Tệp đính kèm" thay tên tệp (F06) | Chấp nhận, ghi nhận lệch UI-SPEC 8.5; nguyên nhân ở API `GET /records` thiếu `fileName` (nếu muốn: backend thêm trường) |
| Modal trường không vô hiệu sẵn Kiểu/Danh mục khi đã có dữ liệu (F09) | Chấp nhận: backend chặn 409 `FIELD_TYPE_LOCKED` và UI hiện rõ |
| Tab chức năng khi sửa (F05 "để F07") | Đã làm ở F07 |
| Lịch sử hồ sơ không lọc/xuất theo hành động; lọc nhập theo chức năng cụ thể; lọc/phân trang lỗi phía server | Chấp nhận (ngoài "Xong khi") |
| Bộ lọc đơn vị của Thống kê không lên URL | Chấp nhận (Low, không ảnh hưởng chức năng) |
| `jest-axe` chưa làm (F13) | Đã có từ F14 (2 trang) — xem Low ở FE-4 |
| 503 ở các thao tác ghi khác (xóa, đổi mã, quản trị) chỉ hiện `message` thường, không có "Thử lại" | Chấp nhận: banner toàn cục + thông điệp backend đủ; dữ liệu nhập không mất |
| Backend chưa có ESLint | Ngoài phạm vi frontend (đã ghi ở review backend L-03) |

## FE-7. Ghi chú

- Không có bug nào được kiểm lại; không có file `docs/BLOCKED-*.md`.
- Chưa kiểm bằng screen reader/trình duyệt thật ngoài Chromium headless của E2E; chưa đo hiệu năng giao diện với dữ liệu lớn (backend đã có perf riêng).

---

# REL — Kiểm thử + review: sửa FE-4, B20 (đóng gói release), B21 (hướng dẫn cài đặt)

> Người kiểm: tester — Ngày: 2026-12-03 — Phạm vi: commit 4164937 (FE-4), 525389b (B20), 1503328 (B21). Không sửa code ứng dụng; chỉ thêm `backend/tests/offline-restore-qa.test.ts`.

## REL-1. Kết luận

**PASS** — không có Critical/High. Có 3 lỗi Medium, 5 lỗi Low (REL-4). FE-4 đã đạt (kiểm 1/3). Các tệp `.cmd` **chưa chạy trên Windows thật** (môi trường không có Windows): phần `.cmd` chỉ được đọc kỹ logic, không có bằng chứng chạy; mọi phát hiện về `.cmd` là suy luận theo ngữ nghĩa `cmd.exe`, ghi rõ ở cột "Độ chắc".

## REL-2. Kết quả chạy thật (Linux, Node v22.23.5)

| Lệnh | Kết quả |
|------|---------|
| `npm run typecheck` | 0 lỗi (backend + frontend) |
| `npm run lint` | 0 lỗi (ESLint frontend) |
| `npm test` | backend 26 tệp / 472 test xanh; frontend 25 tệp / 257 test xanh (gồm `RouteErrorBoundary.test.tsx`) |
| `npm run release` (chạy lại từ đầu, 18 s) | Đạt: thư mục + zip 27 MB; lần này zip CÓ `INSTALL-WINDOWS.md` và `ADMIN-GUIDE.md` (zip cũ lúc 11:48 chưa có `INSTALL-WINDOWS.md` do build trước B21; `release/` nằm trong .gitignore nên không phải lỗi mã) |
| `npm run release:verify` (chạy 2 lần, trên zip mới) | 31/31 mục OK, "Tất cả kiểm tra phần Node đều đạt" |
| Kiểm tay zip | `.cmd` trong zip dùng CRLF (nguồn trong repo là LF, `build-release.mjs:60-62` đổi sang CRLF); không có `.env`/`data`/`*.db`; `better-sqlite3/prebuilds/win32-x64.node` có mặt; không có addon `.node` nào khác (bcryptjs thuần JS) |
| Test QA mới `offline-restore-qa.test.ts` | 4 test: 2 xanh, 2 `it.fails` (chứng cứ REL-B20-1; khi coder sửa xong thì đổi `it.fails` -> `it`) |

## REL-3. Đối chiếu

**(a) FE-4 (errorElement/RouteErrorBoundary): ĐẠT — kiểm 1/3.** `router.tsx` bọc mọi route bằng route gốc không đường dẫn có `errorElement={<RouteErrorBoundary />}`; component hiện `ErrorState` tiếng Việt "Đã xảy ra lỗi không mong muốn", câu hướng dẫn và nút "Tải lại trang" (`window.location.reload`). Test gây lỗi thật (phần tử `null` trong danh sách -> `TypeError` lúc render) xác nhận có thông báo tiếng Việt, không còn "Unexpected Application Error", nút gọi `reload`. Chuỗi tiếng Việt có trong `frontend/dist` của bản release. Ghi chú nhỏ: nhánh lỗi nằm ngoài `AppLayout` nên mất thanh điều hướng (chấp nhận được).

**(b) B20.**

| Tiêu chí "Xong khi" | Kết quả |
|---------------------|---------|
| `npm run release` -> thư mục + zip chạy bằng `node backend/dist/server.js`, phục vụ cả frontend | Đạt (release:verify: health, `/`, SPA route, asset, đăng nhập) |
| 5 tệp `.cmd` theo 5.8, idempotent | Đạt theo đọc mã: `install` giữ `.env`/dữ liệu (nhãn `:env_ready`), `service-install.js` thoát 0 khi `alreadyinstalled`, firewall xóa rồi tạo lại, `uninstall`/`nssm-install` chạy lại được. **Chưa chạy trên Windows** |
| `restore.cmd` nhận tệp trong `backups\pre-import\`, `integrity_check`, xóa `RESTORE_REQUIRED.json` sau thành công | Đạt (phần Node thật; `.cmd` tìm tên tệp trong `backups\pre-import\` rồi `backups\`, `restore.cmd:13-17`) |
| Kiểm thử thủ công trên Windows ghi trong "Đã kiểm thử" | **Chưa đạt, được ghi trung thực**: mục 17.3 liệt kê checklist CHƯA thử. Chấp nhận có điều kiện; phải làm trước khi dùng thật |
| Bảo mật restore | Không ghi đè dữ liệu: có (`.before-restore` + hậu tố thời gian, hoàn tác khi lỗi, kiểm `integrity_check` bản sao lưu trước khi đụng `hr.db`, marker chỉ xóa sau thành công — đã kiểm bằng test và verify). Tên tệp: chỉ kiểm tồn tại + là tệp thường + khác `hr.db` (không có whitelist thư mục/đuôi; chấp nhận vì lệnh chạy offline bằng Administrator). Không có nội suy chuỗi vào lệnh shell trong `cli.js`. Điểm yếu: REL-B20-1 |
| Cú pháp/logic `.cmd` | Không thấy lỗi cú pháp rõ ràng: nhãn `goto` đủ, `%ROOT%` được đặt trong ngoặc kép và tránh khối `( )` (comment `_common.cmd:8`), `^(` `^)` được thoát trong `echo`, `set "VAR=..."` dùng ngoặc kép, `for /f usebackq` đúng. Lỗi tìm thấy: REL-B20-2, 5, 7, 8 |

**(c) B21: ĐẠT về nội dung.** `INSTALL-WINDOWS.md` có đủ mọi mục của "Xong khi" (yêu cầu máy 1, Node offline 2, giải nén 3, `install.cmd` 4, `ipconfig` 5, đổi cổng/IP 6, tường lửa 7, kiểm tra từ máy khác 8, quản lý service 9, sao lưu/khôi phục/ổ khác 10, sao lưu trước nhập + "khôi phục thất bại" 11 (banner, `/api/health`, log `fatal`, `RESTORE_REQUIRED.json`, `restore.cmd "<đường dẫn>"`, kiểm tra lại, 2 × DB), nâng cấp/gỡ 12, sự cố 13, NSSM 14, HTTPS 15, PostgreSQL 16, "Đã kiểm thử" 17). README có chạy dev + tài khoản seed. Đối chiếu với mã thật: `app.log` (`logger.ts:10`), nhãn `-manual`/`-preimport`/`premigrate`, `MAINTENANCE_RESTORE_FAILED`, `/system/status`, script `seed`/`seed:demo`/`seed:large` đều khớp. Chỗ lệch: REL-B20-2 (lệnh ví dụ), REL-B20-6 (mô tả bước khôi phục), REL-B20-3 (Node 22 so với PLAN).

## REL-4. Danh sách phát hiện

Không có Critical/High. Cột "Lần kiểm" là số lần đã kiểm bug đó (tối đa 3).

| ID | Mức | Vị trí | Vấn đề | Cách tái hiện | Độ chắc | Gợi ý sửa | Lần kiểm |
|----|-----|--------|--------|---------------|---------|-----------|----------|
| REL-B20-1 | Medium | `backend/src/lib/offline-restore.ts:16-27` (`assertIntegrity`), gọi ở dòng 51 | Tệp rỗng 0 byte hoặc CSDL SQLite hợp lệ nhưng không phải của ứng dụng đều qua `integrity_check = ok` (SQLite coi tệp rỗng là CSDL trống) và được chép đè thành `hr.db`; marker `RESTORE_REQUIRED.json` bị xóa, dịch vụ khởi động với CSDL trống. DB cũ vẫn còn ở `hr.db.before-restore` nên khôi phục lại được, nhưng người quản trị gõ nhầm tên tệp sẽ làm hệ thống "mất dữ liệu" tạm thời | `cd backend && npx vitest run tests/offline-restore-qa.test.ts` (2 test `it.fails`); hoặc `: > e.db` rồi `node dist/cli.js restore e.db` -> thành công | Đã tái hiện bằng test | Từ chối tệp `size === 0`; sau `integrity_check` kiểm thêm các bảng bắt buộc (`users`, `employees`, `kysely_migration`...) bằng `sqlite_master`; có thể kiểm `PRAGMA user_version`/bảng migration | 1/3 | **Đã sửa: từ chối tệp 0 byte và CSDL thiếu bảng users/employees/kysely_migration; 2 `it.fails` đổi thành `it`.**
| REL-B20-2 | Medium | `docs/INSTALL-WINDOWS.md:47` + `scripts/windows/install.cmd:20,26` | Lệnh "chạy không hỏi" `set HR_PORT=8080 & set HR_HOST=0.0.0.0 & install.cmd` gán biến CÓ dấu cách thừa cuối (`8080 `, `0.0.0.0 `). `echo %HR_PORT%| findstr /r "^[0-9][0-9]*$"` nhận cả dấu cách thừa nên không khớp -> báo "PORT phải là số nguyên..." và thoát. Cách script hóa được ghi trong tài liệu (và trong comment `install.cmd:4`) sẽ không chạy | Trong cmd quản trị: `set HR_PORT=8080 & set HR_HOST=0.0.0.0 & install.cmd` | Suy luận ngữ nghĩa cmd.exe (chưa chạy Windows); rất chắc | Sửa tài liệu và comment: `set "HR_PORT=8080" & set "HR_HOST=0.0.0.0" & install.cmd`; hoặc trong script cắt dấu cách (`for /f "tokens=*" %%p in ("%HR_PORT%") do set "HR_PORT=%%p"`). Ghi thêm: phải mở cmd bằng Administrator | 1/3 | **Đã sửa: tài liệu/comment dùng `set "VAR=..."`, `install.cmd` cắt dấu cách thừa.**
| REL-B20-3 | Medium (lệch PLAN — ĐÃ GIẢI QUYẾT: Thuyen chốt Node 22 ngày 2026-12-03; engines + PLAN đã sửa) | `package.json:11` (`engines.node >=20`), PLAN 5.8/B20/B21 ("Node 20 offline"), `docs/INSTALL-WINDOWS.md:5`, `_common.cmd:37` | Bản release yêu cầu Node >= 22 (better-sqlite3 13 yêu cầu >=22, crash SIGSEGV trên Node 20) thay vì Node 20 như PLAN. Tài liệu và `install.cmd` nhất quán với nhau và nói rõ; nhưng `engines` ở `package.json` gốc vẫn `>=20` (mâu thuẫn), và PLAN chưa được cập nhật | Đọc các tệp trên | Ghi nhận theo yêu cầu điều phối | Người dùng quyết: (a) chốt Node 22 và sửa `engines`, PLAN 5.8; hoặc (b) hạ better-sqlite3 về 12.x và chạy lại toàn bộ test trên Node 20 | 1/3 |
| REL-B20-4 | Low | `scripts/windows/uninstall.cmd:14` | Chỉ tìm `nssm` trong PATH, trong khi `nssm-install.cmd:11-13` và tài liệu mục 14 cho phép `nssm.exe` nằm cạnh script hoặc ở thư mục cài đặt. Khi đó `uninstall.cmd` chỉ cảnh báo và để lại service NSSM | Cài bằng `nssm-install.cmd` với `nssm.exe` đặt trong thư mục cài đặt (không trong PATH), chạy `uninstall.cmd` | Suy luận từ mã | Dùng cùng logic dò `%~dp0nssm.exe`, `%ROOT%\nssm.exe` như `nssm-install.cmd` | 1/3 | **Đã sửa: `uninstall.cmd` dò nssm.exe như `nssm-install.cmd`.**
| REL-B20-5 | Low | `scripts/windows/nssm-install.cmd:25,33` | Đường dẫn script truyền cho NSSM không có dấu nháy lồng (`\"...\"`); nếu thư mục cài đặt có dấu cách, `AppParameters` bị tách và service không chạy. Tài liệu mục 3 khuyên thư mục không có dấu cách nên chỉ là giới hạn, nhưng không được ghi ở mục 14. (`install.cmd`/`service-install.js` thì ổn: mọi đường dẫn đều có nháy, ngoặc `( )` được tránh trong khối) | Cài vào `C:\HR Manager` rồi chạy `nssm-install.cmd` | Suy luận (chưa chạy NSSM) | Truyền `"\"%ROOT%\backend\dist\server.js\""` hoặc ghi rõ ràng buộc ở mục 14 | 1/3 | **Đã sửa: nháy lồng quanh đường dẫn server.js; ghi chú ở mục 14.**
| REL-B20-6 | Low | `docs/INSTALL-WINDOWS.md:107` ↔ `backend/src/lib/offline-restore.ts:53-60` | Tài liệu nói "xóa `hr.db-wal`/`hr.db-shm`", mã thực tế ĐỔI TÊN chúng thành `hr.db.before-restore-wal/-shm`. Ngoài ra việc đổi tên `-wal/-shm` (dòng 57-59) nằm ngoài khối `try`/`undo`: nếu lỗi sau khi đã đổi tên `hr.db` thì `hr.db` bị mất tại chỗ cũ và không được hoàn tác, trái với comment "hr.db hiện tại được giữ nguyên" của `restore.cmd:6` (tệp vẫn còn dưới tên `.before-restore`) | Đọc mã; khó tái hiện (cần lỗi quyền trên `-wal`) | Đọc mã | Đưa khối đổi tên vào `try` và gọi `undo()`; sửa câu mô tả trong tài liệu | 1/3 | **Đã sửa: đổi tên -wal/-shm nằm trong try/undo; tài liệu mục 11 khớp mã.**
| REL-B20-7 | Low | `scripts/windows/_common.cmd:53,70-72` + `env-info.js:20` | Máy không có IP LAN: dòng `lanIps=` rỗng; với `tokens=1,*` biến `%%b` không được gán, cmd để lại chuỗi `%b` nên `HR_lanIps` có thể thành `%b` và `address` in `http://%b:8080` thay vì thông báo dự phòng. Chỉ ảnh hưởng hiển thị | Máy không có card mạng IPv4 ngoài loopback, chạy `install.cmd`/`backup`... | Chưa chắc (cần Windows) | `env-info.js` in `lanIps=none` khi rỗng và `_common.cmd` xử lý giá trị `none` | 1/3 |
| REL-B20-8 | Low (rủi ro chưa kiểm) | `scripts/windows/*.cmd` (UTF-8 có dấu, `_common.cmd:18` `chcp 65001`) | Các `.cmd` chứa tiếng Việt UTF-8 không BOM; `chcp 65001` chạy giữa chừng. Trên một số bản Windows, đa byte + đổi code page có thể làm `goto`/`call :nhãn` nhảy sai hoặc in lỗi font. Không có bằng chứng lỗi, nhưng cũng chưa thử | Chạy trên Windows 10/11 và Server 2016/2019 | Chưa kiểm | Mục 17.3 của tài liệu đã có checklist; thử trước khi dùng thật. Nếu lỗi: giữ phần lệnh `.cmd` thuần ASCII (không dấu) hoặc đặt `chcp 65001` ở đầu mỗi tệp chính | 1/3 |

## REL-5. Rà soát bảo mật (B20)

- Không có command injection mới ở phần Node: `build-release.mjs` dùng `spawnSync` với mảng tham số, `verify-release.mjs` kiểm tra `zip-slip` khi giải nén.
- `install.cmd` chỉ nhận PORT (số 1-65535) và HOST (ký tự cho phép) qua `findstr`; do `echo %HR_PORT%` được mở rộng trước khi `findstr` chạy nên giá trị có `&`/`|` có thể chèn lệnh, nhưng người nhập đã là Administrator đang cài đặt (Low, không tính lỗi).
- `SESSION_SECRET` sinh bằng `crypto.randomBytes(32)`; `.env` không có trong zip; mật khẩu admin chỉ in ra một lần.
- Sao lưu không bị ghi đè (kiểm tra bằng test có sẵn và `release:verify`).

## REL-6. Ghi chú vòng kiểm

- Lần kiểm mỗi bug: FE-4 1/3 (đạt, đóng); REL-B20-1..8 mỗi bug 1/3 (chưa đạt/mở). Chưa bug nào chạm 3 lần nên KHÔNG có `docs/BLOCKED-*.md`.
- Chưa kiểm được: toàn bộ hành vi của `.cmd`, `node-windows`, NSSM, `netsh`, tải `win32-x64.node` trên Windows thật.
- Đề nghị coder (mức ưu tiên): REL-B20-1 và REL-B20-2 (sửa nhỏ), rồi REL-B20-4..7; REL-B20-3 chờ quyết định của người dùng.

---

# QH-BE. Kiểm thử + review backend Quy hoạch – Bổ nhiệm (QH-B01..B13)

Phạm vi: nhánh `claude/project-thread-trwt0i`, commit `50cdc03`..`479e460`, đối chiếu `docs/PLAN-QUY-HOACH.md` v1.2 (tiêu chí "Xong khi", QH-US1..7, thuật toán 4.3, quyết định Đ4/Đ1/Đ11). Người kiểm: tester. Lần kiểm: 1.

## QH-BE-1. Kết quả chạy thật

| Lệnh | Kết quả |
|------|---------|
| `npm run typecheck -w backend` | Sạch, 0 lỗi |
| `npm test -w backend` (trước khi thêm test) | 39 file, 628 test, tất cả xanh |
| `npm test -w backend` (sau khi thêm `tests/qa-planning.test.ts`) | 40 file, 636 xanh + 6 `expected fail` (ghi nhận lỗi QH-BE-M1..M3, L1), 0 đỏ |
| `npm run perf:planning -w backend` (3000 nhân sự, 6000 mục quy hoạch, 33.020 dòng QTCT) | Rà soát p95 86 ms (≤ 500); xuất Excel 151 ms (≤ 3000); chuyển đổi 30.000 dòng 874 ms (≤ 15.000). Tham khảo: 10 kết nối song song cặp đông nhất p97,5 1875 ms (SQLite đồng bộ, không phải tiêu chí) |

Test mới (QA): `backend/tests/qa-planning.test.ts` (14 test): biên ngày kinh nghiệm (5), IDOR sửa mục quy hoạch qua nhân sự khác, 401 cho 8 endpoint mới, 403 cho 6 thao tác ADMIN với USER, đường dẫn trong tên tệp thư viện (tải xuống/đổi tên), `libraryFileId` sai kiểu/không có, thiếu tham số rà soát 400/404, ký tự LIKE/SQL trong `q`, Số QĐ > 50, nhiệm kỳ > 10 năm. Dùng `it.fails` cho lỗi đã biết; coder sửa xong thì test đỏ và phải đổi `it.fails` thành `it`.

## QH-BE-2. Đối chiếu tiêu chí

| Hạng mục | Kết luận |
|----------|----------|
| QH-US1 cấp bậc, `KHONG` (400/409, audit, USER 403) | Đạt (đọc mã `lookups/routes.ts`, `lib/code-list.ts`, `lookups/entity.ts` + test `lookups-rank`) |
| QH-US2 kiểu `lookup`, nhập Excel bằng mã | Đạt (test `field-lookup`, `import-lookup`) |
| QH-US3 chuyển đổi QTCT (1 transaction, idempotent, FAILED/SKIPPED, dry-run, gán hàng loạt `expectedCount`) | Đạt. Đọc `conversions/qtct-chuc-vu.ts`: ghi đủ bản ghi kể cả đã xóa mềm, dựng lại chỉ mục, không đổi `version`; lỗi giữa chừng rollback và ghi FAILED riêng; `bulkAssign` dùng `version` tối ưu, audit từng bản ghi |
| QH-US4 thư viện tệp | Đạt: UUID, `wx`, kiểm đuôi + chữ ký + 10 MB, SHA-256 trùng (có xử lý đua UNIQUE), `cleanOriginalName` chặn `..\`, tải xuống `attachment`, xóa chặn khi đang dùng, USER 403 |
| QH-US5 tiêu chuẩn, nguồn tiêu chí | Đạt (kiểm kiểu trường, thuộc chức năng, mục thuộc danh mục, chặn xóa nguồn) |
| QH-US6 quy hoạch tối đa 3, trùng, version, LEFT, khôi phục | Đạt, trừ lệch Đ11 (M3, L1). Hai lớp chặn (service + UNIQUE slot) có test đồng thời |
| QH-US7 rà soát + bộ A–N + xuất Excel | Đạt về thuật toán; lệch ở biên ngày (M1, M2) |
| Phân quyền | Đạt: mọi route mới có `requireAuth`; ghi ADMIN dùng `requireAdmin`; `delete-requests` toàn bộ ADMIN. Không IDOR (sửa mục quy hoạch ràng buộc `employee_id` + `id`) |
| Injection | Không thấy: toàn bộ SQL dùng tham số (`sql` template/Kysely); LIKE có `escapeLike` + `ESCAPE`; tên tệp xuất qua `fileSafe`; Excel qua `safeCell` (`= + - @ \t \r`) cho cả 2 sheet |
| Path traversal | Không thấy: đường dẫn đĩa chỉ từ `uuid` do server sinh; client chỉ gửi id |

## QH-BE-3. Danh sách phát hiện

Không có Critical/High. "Lần kiểm" = số lần đã kiểm bug đó (tối đa 3).

| ID | Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa | Lần kiểm |
|----|-----|--------|--------|---------------|-----------|----------|
| QH-BE-M1 | Medium | `backend/src/modules/appointment/review.ts:160-171` (`scanExperience`) | Khoảng thời gian ở tương lai vẫn được cộng vào số năm kinh nghiệm: dòng `tu_ngay = 2030-01-01`, `den_ngay = 2035-01-01` ra 5 năm và `PASS`; dòng bắt đầu quá khứ, `den_ngay` tương lai cũng tính quá `today`. Trái G7 ("tu_ngay ở tương lai → bỏ qua, tính vào cảnh báo") và cho kết quả "Đạt" sai chỉ vì nhập nhầm năm | `npx vitest run tests/qa-planning.test.ts -t "tương lai"` (2 test `it.fails`) | Nếu `from > today` thì `invalid++` và bỏ qua; `to = min(to, today)` | 2/3 | **Đạt, đóng** (lần 2, commit 2a7c34d)
| QH-BE-M2 | Medium | `review.ts:104-116` (`mergedDays`), `review.ts:201` | Khoảng tính `end - start` không bao gồm ngày cuối: `2020-01-01`..`2021-12-31` (đủ 2 năm theo cách nhập thường dùng, `den_ngay` là ngày cuối cùng giữ chức) chỉ ra 730 ngày = 1,998 năm nên FAIL với yêu cầu 2 năm, và thông báo tự mâu thuẫn "Đã giữ cấp ≥ 2 tổng 2,0 năm, yêu cầu 2 năm" (do làm tròn 1 chữ số). Ngưỡng bị lệch 1 ngày/khoảng | `npx vitest run tests/qa-planning.test.ts -t "2 năm tròn"` (2 `it.fails`) | Cộng 1 ngày cho mỗi khoảng sau khi gộp (cuối bao gồm) hoặc so sánh với dung sai; cập nhật PLAN nếu chọn nửa mở; nếu giữ nguyên thì hiển thị 2 chữ số thập phân để thông báo không mâu thuẫn | 2/3 | **Đạt, đóng** (lần 2, commit 2a7c34d)
| QH-BE-M3 | Medium | `backend/src/modules/planning/schemas.ts:3-5`, `entries-service.ts:102-104` (`assertTerm`) | PLAN Đ11 yêu cầu nhiệm kỳ ≤ 10 năm; code chỉ kiểm 2000–2100 và kết thúc ≥ bắt đầu, nên `2000..2100` (101 năm) được lưu (201) | `npx vitest run tests/qa-planning.test.ts -t "10 năm"` (`it.fails`) | Trong `assertTerm`: `end - start > 10` → 400 theo `termEndYear`; áp dụng cả PATCH | 2/3 | **Đạt, đóng** (lần 2, commit 2a7c34d)
| QH-BE-L1 | Low | `schemas.ts:9-13` (`decisionNo`) | Số QĐ cho phép 100 ký tự, PLAN Đ11 ghi ≤ 50 | `-t "Số QĐ"` (`it.fails`) | `.max(50, ...)` hoặc cập nhật PLAN lên 100 (chọn một) | 2/3 | **Đạt, đóng** (lần 2, commit 2a7c34d)
| QH-BE-L2 | Low | `entries-service.ts:210` | `activeOnly` dùng `new Date().getFullYear()` (múi giờ máy chủ) trong khi rà soát dùng `todayVN()`; quanh 0 giờ ngày 1/1 hai nơi có thể lệch năm | Đặt TZ máy chủ UTC, thời điểm 31/12 17:00–24:00 UTC | Dùng `Number(todayVN().slice(0,4))` như `loader.ts:245` | 2/3 | **Đạt, đóng** (lần 2, commit 2a7c34d)
| QH-BE-L3 | Low | `modules/lookups/entity.ts` (xóa POSITION), `lookups/routes.ts:28-40` (`guardUpdate`), `appointment/loader.ts:163` | Xóa hoặc bỏ cấp bậc (`rankLevel: null`) một chức vụ đang có mục quy hoạch/tiêu chuẩn không bị chặn (bước 1 chỉ cảnh báo "N mục quy hoạch"). Sau đó mục đó biến mất khỏi rà soát (JOIN `p.deleted_at IS NULL`/`rank_level`) mà không có cảnh báo | ADMIN gỡ cấp bậc chức vụ đã có mục quy hoạch, rà soát chức vụ đó vẫn chạy nhưng người cũ không còn trong kết quả | Chặn 409 khi bỏ cấp/xóa chức vụ đang có mục quy hoạch, hoặc ghi rõ hành vi trong ADMIN-GUIDE | 1/3 (không kiểm lại) | **Tồn đọng (Low, không chặn)**
| QH-BE-L4 | Low (hiệu năng, tham khảo) | `appointment/loader.ts` (rà soát đồng bộ trong 1 transaction) | Cặp đông nhất (1088 ứng viên) khi 10 kết nối song song: p97,5 1875 ms. Đơn lẻ vẫn 67 ms nên đạt Đ9; chỉ là lưu ý nếu nhiều người cùng rà soát | `npm run perf:planning -w backend` | Chưa cần; cân nhắc cache theo (chức vụ, khoa/phòng) ngắn hạn nếu thực tế chậm | 1/3 (không kiểm lại) | **Tồn đọng (Low, không chặn)**
| QH-BE-L5 | Low | `review.ts` `mergedDays` / `DAYS_PER_YEAR` (G8 365,25) | Sau sửa M2, 2 năm dương lịch không nhuận đủ ngày đầu–ngày cuối (`2021-01-01`..`2022-12-31`) = 730 ngày = 1,9986 năm nên vẫn `FAIL` yêu cầu 2 năm (1 năm `2021-01-01`..`2021-12-31` = 0,9993 cũng FAIL yêu cầu 1 năm). Ngưỡng 730,5 ngày do G8 đã chốt; chỉ lệch vì làm tròn năm nhuận | Gọi `mergedDays([[d('2021-01-01'),d('2022-12-31')]])/365.25` | Tùy chọn: so sánh theo tháng/ngày lịch (cộng năm vào `tu_ngay`) hoặc dung sai 1 ngày/năm; hoặc ghi chú ADMIN-GUIDE | 1/3 | Mới (Low, không chặn) |

Ghi chú không tính lỗi: tiền tố `'` của `safeCell` hiển thị nguyên văn trong Excel (quy ước chung của dự án, đúng yêu cầu "ô bắt đầu = + - @ là văn bản"); `PUT /position-standards` không gửi `version` thì ghi đè (đúng PLAN: "bỏ qua để ghi đè").

## QH-BE-4. Kết luận

### Lần kiểm 2/3 (sau commit 2a7c34d)

| Lệnh | Kết quả |
|------|---------|
| `npm run typecheck -w backend` | Sạch |
| `npm test -w backend` | 40 file, 642 test xanh, 0 đỏ, 0 `expected fail` (6 `it.fails` đã đổi thành `it`) |
| `npm run perf:planning -w backend` | Rà soát p95 78 ms (≤ 500); xuất Excel 204 ms (≤ 3000); chuyển đổi 30.000 dòng 759 ms (≤ 15.000); song song 10 kết nối p97,5 1878 ms (tham khảo, L4) |

Kết quả từng bug: M1, M2, M3, L1, L2 đều ĐẠT (test tương ứng xanh, đọc mã khớp PLAN 4.3 mục c đã cập nhật; `assertTerm` áp dụng cho cả POST/PATCH; `activeOnly` dùng `todayVN`).

Đánh giá `mergedDays` (gộp liền kề, cộng 1 ngày): hợp lý và khớp PLAN 4.3c. Đã kiểm biên: `[0,10]+[11,15]` = 16 (liền kề gộp đúng, không đếm đôi), `[0,10]+[10,15]` = 16 (chồng 1 ngày), khoảng rời giữ nguyên, rỗng = 0, `from = today` = 1 ngày, `to` cắt về `today`, `from > today` vào `invalid`; `2020-01-01..2021-12-31` = 731 ngày = 2,0014 năm PASS; `..2021-12-30` = FAIL. Ghi nhận biên phụ L5 (Low): 2 năm dương lịch không nhuận = 730 ngày < 730,5 nên vẫn FAIL, do G8 = 365,25. Không chặn.

Tồn đọng (Low, không chặn): L3 (xóa/bỏ cấp bậc chức vụ đang có quy hoạch không bị chặn), L4 (rà soát song song chậm), L5 (biên năm nhuận). Không cần sửa trước khi dùng; coder xử lý khi có thời gian.

**PASS** cho backend Quy hoạch – Bổ nhiệm (không còn Critical/High/Medium).

Vòng kiểm: M1, M2, M3, L1, L2 = 2/3, đã đạt và đóng. L3, L4 = 1/3 (không kiểm lại, tồn đọng). L5 mới 1/3. Chưa bug nào chạm 3 lần nên KHÔNG có `docs/BLOCKED-*.md`.

---

# QH-F. Kiểm thử + review frontend Quy hoạch – Bổ nhiệm (QH-F01..F10)

Phạm vi: commit `a4d5945`..`ea2597c` (83 tệp frontend, +7.012 dòng), đối chiếu `docs/PLAN-QUY-HOACH.md` mục 6.3, `docs/UI-SPEC.md` mục 15 (gồm microcopy 15.16, phân quyền ADMIN/USER, xóa 2 bước, 400/409, 15.18 M1–M14) và `docs/FRONTEND-NOTES.md` (mục QH). Người kiểm: tester. Lần kiểm: 1/3 cho mọi lỗi dưới đây. Không sửa code ứng dụng; chỉ thêm `frontend/src/qa-planning.test.tsx`.

## QH-F-1. Kết luận

**PASS** (không còn Critical/High). Có 1 lỗi Medium (QH-F-M1, lệch UI-SPEC 15.12 do seed `showInList=false`) và 9 lỗi Low (QH-F-L1..L9). Khuyến nghị coder sửa QH-F-M1 trước khi đưa cho người dùng thật. Không có bug nào chạm giới hạn 3 lần kiểm nên KHÔNG có `docs/BLOCKED-*.md`.

## QH-F-2. Kết quả chạy thật (Node 22, Linux)

| Lệnh | Kết quả |
|------|---------|
| `npm test` (backend) | 40 tệp, 642 test xanh |
| `npm test` (frontend, trước khi thêm test QA) | 35 tệp, 379 test xanh |
| `npm test` (frontend, sau khi thêm `qa-planning.test.tsx`) | 36 tệp, 410 xanh + 2 `expected fail` (QH-F-L1, QH-F-L2), 0 đỏ |
| `npm run lint` | 0 lỗi (đã chạy lại sau khi thêm test QA; bắt được 1 import thừa trong test QA, đã sửa) |
| `npm run typecheck` (backend + frontend) | 0 lỗi |
| `npm run build` | Đạt. Cảnh báo: `index-*.js` 690 kB (204 kB gzip) > 500 kB, không tách mã (Low, mạng LAN nội bộ) |
| `npm run test:e2e -w frontend` (Playwright, build mới) | 15/15 xanh (6 `planning.spec.ts` + 9 `smoke.spec.ts`), 24 s |

Test QA mới (`frontend/src/qa-planning.test.tsx`, 33 test): biên nhiệm kỳ (12 ca: 2000/2100, 10 năm, đảo ngược, rỗng, chữ, âm, 5 chữ số, số thập phân), biên tệp thư viện (10 ca: 10 MB đúng/vượt, 0 byte, đuôi hoa, `.pdf.exe`, không đuôi, `qd.`), axe (không vi phạm) cho `/appointment/review` (2 tab), `/planning`, `/library`, `/planning/pending` (2 chế độ), `/admin/position-standards` (2 tab), phân quyền (USER → trang 403 và không gọi API tiêu chuẩn; USER không có Gán chức vụ/Đổi tên/Xóa), hồi quy tab QTCT. `it.fails` cho QH-F-L1, QH-F-L2: coder sửa xong thì test đỏ và phải đổi `it.fails` thành `it`. Đã chạy riêng hai test này ở dạng `it` để xác nhận chúng đỏ đúng lý do (không phải lỗi dựng test).

## QH-F-3. Đối chiếu PLAN 6.3 và UI-SPEC 15

| Task / hạng mục | Kết luận |
|-----------------|----------|
| QH-F01 route + sidebar | Đạt: 5 route; `/admin/position-standards` trong `RequireAdmin`; nhóm "QUY HOẠCH – BỔ NHIỆM" cho mọi vai trò, "Tiêu chuẩn chức vụ" chỉ ADMIN; `/planning` dùng `end` nên không sáng ở `/planning/pending`; mục "Chuẩn hóa chức vụ cũ" + huy hiệu chữ, ẩn khi 0 hoặc 409 |
| QH-F02 trường `lookup` | Đạt: FieldModal, FieldInput/Display (Combobox, "(đã ẩn)/(đã xóa)"), lọc + chip, thống kê, buildZod. Nhưng xem QH-F-M1 (cột Chức vụ không hiện ở bảng QTCT) |
| QH-F03 cấp bậc, `KHONG`, trạng thái chuyển đổi | Đạt: cột Cấp bậc chỉ ở Chức vụ, `KHONG` khóa ẩn/xóa/cấp + chip "Mục hệ thống", thẻ `ConversionsCard` đủ 4 trạng thái, nhãn khóa `details` khớp `qtct-chuc-vu.ts` (M2). Lệch nhỏ: QH-F-L3, QH-F-L6 |
| QH-F04 thư viện + LibraryPicker | Đạt: tìm không dấu, trùng → thông báo + chọn tệp cũ, kiểm đuôi/cỡ/rỗng phía client, ADMIN đổi tên/xóa 2 bước, USER không thấy Đổi tên/Xóa. Lệch nhỏ: QH-F-L2, QH-F-L8 |
| QH-F05 tab Quy hoạch | Đạt: 3/3 khóa nhưng vẫn focus được + giải thích hiện sẵn (khác nhau theo vai trò), LEFT khóa, 400/409 đúng chỗ (`PLANNING_DUPLICATE` ở cả hai ô, `PLANNING_LIMIT` ở đầu modal + làm mới, `VERSION_CONFLICT` → hộp 5.5), không đổi → toast "Không có thay đổi để lưu.", 503 giữ dữ liệu + Thử lại |
| QH-F06 `/planning` | Đạt: bộ lọc trên URL, "Chỉ còn hiệu lực" mặc định (M12; URL dùng `activeOnly=0` thay vì `activeOnly=1` như 15.11 — đã ghi ở FRONTEND-NOTES), thêm theo Mã CBVC (tối đa 20, 404, LEFT, 3/3), phân trang |
| QH-F07 tiêu chuẩn + nguồn | Đạt: chỉ mục đã xếp bậc, radio chứng chỉ 3 chế độ, cấp liền kề tính ở client (M13), Switch khóa ở cấp thấp nhất, xung đột phiên bản, hộp xác nhận đổi nguồn, nguồn hỏng, USER → `/403`. |
| QH-F08 Rà soát | Đạt: 2 tab theo mock A–N, tham số URL + tự rà soát, banner dòng chờ/ngày sai/chưa khai báo (ADMIN thấy liên kết, USER thấy câu hướng dẫn), `POSITION_NO_RANK`/404, xuất Excel (tên theo header), focus vào tiêu đề kết quả, icon + chữ cho mọi trạng thái. Lệch: QH-F-L1, QH-F-L7 |
| QH-F09 Chuẩn hóa chức vụ cũ | Đạt: 2 chế độ, tìm, phân trang, gán hàng loạt nêu số dòng, `PENDING_COUNT_MISMATCH` → tải lại + toast kèm `actualCount`, USER chỉ xem, "Đã chuẩn hóa xong" + gợi ý ADMIN, 409 chưa chuyển đổi. M10: vẫn cho chọn "Không" kèm giải thích (đúng quyết định) |
| QH-F10 ADMIN-GUIDE + E2E | E2E 6 kịch bản xanh, nội dung 13.1–13.6 đủ các ý của "Xong khi". Lệch nhỏ: QH-F-L9 |
| Phân quyền | Đạt: USER không có menu/route/nút của ADMIN; liên kết sang màn hình ADMIN chỉ hiện với ADMIN (Rà soát, Chuẩn hóa, LookupInput); `ConfirmDeleteDialog` luôn gọi backend (`planningEntry`/`libraryFile` ánh xạ đúng `routePath`); backend vẫn là chốt chặn thật (đã PASS ở QH-BE) |
| Xóa 2 bước | Đạt: `confirmText` lấy từ backend (số id cho `planningEntry`/`libraryFile`), 409 ở hộp 1 ẩn "Tiếp tục", `details.criterion` → liên kết "Mở Nguồn tiêu chí". Câu toast xóa khác spec: QH-F-L4 |
| 400/409 | Đạt (đã đối chiếu mã lỗi/khóa `details` với backend: `PLANNING_LIMIT`, `PLANNING_DUPLICATE`, `POSITION_NO_RANK`, `PENDING_COUNT_MISMATCH.details.actualCount`, `fieldMap.*`, `ranks`, `certItemIds`, `criterion`) |
| Bảo mật | Không thấy `dangerouslySetInnerHTML`/`eval`; mọi giá trị người dùng/backend render qua React (tự escape); `href` chỉ ghép số id từ API; CSRF: `apiFetch` và `uploadWithProgress` đều gửi header chống CSRF; không có secret trong mã |
| Hiệu năng | Không có truy vấn trong vòng lặp; tab Quy hoạch/QTCT tải lazy; lọc/phân trang phía server ở `/planning`, `/library`, `/planning/pending`. Nhược: `findLibraryItem` duyệt tối đa 20 trang × 100 chỉ khi tệp trùng/đổi tên xung đột (chấp nhận được); bundle không tách |

## QH-F-4. Câu hỏi riêng: seed đặt `showInList=false` cho cột Chức vụ của QTCT có làm lệch yêu cầu không?

**Có, lệch UI-SPEC 15.12 (Medium).** Bằng chứng:
- `backend/src/db/seed/function-insert.ts:31` đặt `show_in_list = index < 4 ? 1 : 0`; `chuc_vu` là trường thứ 5 của `qua_trinh_cong_tac` (`backend/src/db/seed/functions.ts:62`). Đã truy vấn DB cài mới do e2e tạo: `loai`, `tu_ngay`, `den_ngay`, `noi_cong_tac` = 1; `chuc_vu`, `chuc_danh`, `so_qd`, `ngay_qd` = 0.
- UI-SPEC 15.12 yêu cầu bảng QTCT có cột **Chức vụ** và **Chức danh**; dòng chờ hiện chip "⚠ Chưa chọn chức vụ" kèm "Ghi cũ: …" **trong ô Chức vụ**. Trong `RecordTab.tsx` chip chỉ được dựng khi cột Chức vụ có trong `listFields` (= trường `showInList`), nên với seed mặc định chip không bao giờ hiện; chỉ còn banner "N dòng chưa chọn chức vụ" và dấu ⚠ ở nhãn tab.
- Trang **xem** hồ sơ (`readOnly`) không có hộp Sửa, nên người dùng không có cách nào thấy chức vụ của từng giai đoạn công tác (dữ liệu trọng tâm của tính năng rà soát). Chỉ còn mở hộp Sửa ở trang sửa.
- DB nâng cấp (chuyển đổi, `qtct-chuc-vu.ts:202`) tạo `chuc_vu_ghi_cu` với `showInList: true` nhưng `chuc_vu` giữ nguyên `show_in_list = 0`. Sau khi ADMIN gán hàng loạt, bảng vẫn chỉ hiện văn bản ghi cũ và không hiện giá trị vừa chuẩn hóa, nên người dùng không thấy kết quả thao tác.
- FRONTEND-NOTES ghi "hiện trong form sửa" như một mặc định, không nêu đây là lệch spec.
- Không phải lỗi logic frontend; gốc là backend (seed + chuyển đổi). Test ghi nhận hành vi hiện tại: `qa-planning.test.tsx` › "seed showInList=false…".

## QH-F-5. Danh sách phát hiện

Không có Critical/High. "Lần kiểm" = số lần đã kiểm bug đó (tối đa 3).

| ID | Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa | Lần kiểm |
|----|-----|--------|--------|---------------|-----------|----------|
| QH-F-M1 (**Đã sửa**) | Medium | `backend/src/db/seed/function-insert.ts:31`, `seed/functions.ts:62-63`, `conversions/qtct-chuc-vu.ts:202-207` (nguồn); hệ quả ở `frontend/src/features/dynamic/RecordTab.tsx:55-71` | Cột Chức vụ (và Chức danh) của QTCT không hiện ở bảng; chip "Chưa chọn chức vụ" + "Ghi cũ" (15.12) không bao giờ hiện; trang xem hồ sơ không thấy chức vụ; sau chuyển đổi chỉ thấy "Chức vụ (ghi cũ)". Chi tiết ở QH-F-4 | Cài mới (`npm run seed`), mở hồ sơ có dòng QTCT → bảng chỉ có Loại/Từ ngày/Đến ngày/Nơi công tác. `node` đọc `function_fields` của `qua_trinh_cong_tac`: `chuc_vu.show_in_list = 0`. Test: `npx vitest run src/qa-planning.test.tsx -t "showInList"` | Seed: cho `lookup('chuc_vu', …)` `showInList: true` (thêm cờ `showInList` vào `FieldSpec`, thay `index < 4`); `005_planning`/chuyển đổi: đặt `show_in_list = 1` cho `chuc_vu` (và `chuc_danh`) khi chuyển đổi; DB đã chuyển đổi: một migration nhỏ hoặc hướng dẫn ADMIN bật "Hiện ở bảng" trong ADMIN-GUIDE 13.3. Đổi test QA sang khẳng định cột có hiện | 2/3 (đạt, đóng) |
| QH-F-L1 (**Đã sửa**) | Low | `frontend/src/pages/appointment/ReviewPage.tsx:62-65` (`StandardSummary.lowerRank`) và `:100-104` (`lowerRank` gợi ý) | Cấp liền kề tính cả chức vụ **đã xóa** (`useLookupItems` gọi `includeDeleted=true`). Backend `loadPositions` (`appointment/loader.ts:87`) bỏ chức vụ đã xóa, nên "Cấp liền kề thấp hơn: cấp 2" và dòng "Kinh nghiệm cấp liền kề: … cấp ≥ 2" trong "Tiêu chuẩn áp dụng" có thể sai so với kết quả thật | Danh mục có "Phó trưởng khoa" cấp 2 đã xóa + "Điều dưỡng trưởng" cấp 1; rà soát Trưởng khoa (cấp 3): trang ghi cấp ≥ 2, backend dùng r' = 1. Test `it.fails` "Rà soát: Cấp liền kề…" | Lọc `!item.deleted` ở hai `reduce`; tốt hơn là backend trả sẵn `lowerRank` trong `standard` | 2/3 (đạt, đóng) |
| QH-F-L2 (**Đã sửa**) | Low | `frontend/src/pages/employees/planning/PlanningEntryModal.tsx:205-210` + `components/ui/LibraryPicker.tsx` | `LibraryPickerDialog` (portal) là con theo cây React của `<form>` quy hoạch; phím Ctrl+S trong hộp "Chọn tệp quyết định" nổi bọt lên `onKeyDown` của form và chạy `submit()` (lưu/kiểm tra form phía sau). Lỗi cùng loại với ghi chú F07 về bản ghi lồng | Mở modal Thêm quy hoạch → "Chọn tệp từ thư viện…" → gõ Ctrl+S trong ô tìm → form phía sau hiện lỗi "Chọn chức vụ quy hoạch" (hoặc lưu thật nếu đã nhập đủ). Test `it.fails` "Ctrl+S trong hộp…" | Ở `onKeyDown` của form kiểm `event.currentTarget.contains(event.target as Node)`; hoặc dừng nổi bọt `keydown` ở `Modal` | 2/3 (đạt, đóng) |
| QH-F-L3 | Low | `frontend/src/pages/admin/lookups/ItemModal.tsx` (nhánh tạo chức vụ: `createGroupItem` rồi `updateGroupItem`) | Tạo chức vụ kèm cấp bậc là 2 request không nguyên tử. Nếu PATCH cấp lỗi (503, 400…), chức vụ đã tạo nhưng modal vẫn ở chế độ "Thêm" và danh sách không làm mới; bấm Lưu lần nữa → POST lần hai → 409 trùng mã | Giả lập PATCH lỗi sau khi POST 201 (đọc mã; không tái hiện bằng backend thật vì PATCH hợp lệ luôn qua) | Khi PATCH lỗi: gọi `onSaved()` làm mới danh sách và chuyển modal sang chế độ Sửa chức vụ vừa tạo; hoặc cho backend nhận `rankLevel` ở POST (FRONTEND-NOTES đã ghi) | 1/3 |
| QH-F-L4 | Low | `components/ui/ConfirmDeleteDialog.tsx:79` | Toast sau xóa là câu chung "Đã xóa … khỏi danh sách. Có thể khôi phục từ Thùng rác." Spec 15.9 yêu cầu "Đã xóa mục quy hoạch. Tệp trong thư viện được giữ nguyên." (và 15.10 cho tệp). Tiêu đề hộp xóa quy hoạch cũng dài ("Xóa quy hoạch Trưởng khoa — Khoa Nội?") | ADMIN xóa 1 mục quy hoạch, đọc toast | Cho `ConfirmDeleteDialog` nhận `successMessage` tùy chọn; truyền câu theo 15.9/15.10 | 1/3 |
| QH-F-L5 | Low | `ReviewTable.tsx`, `PlanningListPage.tsx`, `PositionStandardsPage.tsx`, `LibraryPage.tsx`, `PendingWorkHistoryPage.tsx` | Các hạng mục responsive của UI-SPEC 15 chưa làm (đã ghi ở FRONTEND-NOTES, chấp nhận có điều kiện): thẻ cho < 640 px ở tab Chưa đạt, rút gọn cột "Quy hoạch" 1024–1279, Combobox "Chức vụ" thay danh sách < 1280, nút Lưu dính đáy < 640, bộ lọc gập "Bộ lọc (n)", ẩn cột Loại/Kích thước ở `/library`, cột dính trái, thẻ ở `/planning/pending` < 640. Chỉ còn cuộn ngang | Thu hẹp cửa sổ < 640 px | Làm ở một đợt riêng nếu người dùng dùng điện thoại; với máy tính văn phòng LAN không chặn | 1/3 |
| QH-F-L6 | Low | `pages/admin/lookups/LookupsPage.tsx` (cột Cấp bậc) | UI-SPEC 15.6: cột Cấp bậc sắp xếp được (`aria-sort`), mặc định theo Thứ tự. Hiện cột không có điều khiển sắp xếp | Mở Danh mục › Chức vụ | Thêm sắp xếp client cho cột Cấp bậc | 1/3 |
| QH-F-L7 | Low | `ReviewPage.tsx:114-123` (`submitted` khởi tạo một lần từ URL) | Điều hướng trong ứng dụng đổi tham số URL của `/appointment/review` không đồng bộ lại trạng thái: đã kiểm bằng `router.navigate` sang `?positionId=2…` hoặc sang `/appointment/review` trần (bấm lại mục menu) thì kết quả cũ vẫn hiện, lệch URL hiện tại. Bình thường không gặp vì `run()` dùng `replace` và không có liên kết nội bộ nào mang tham số vào trang này | Đang ở `/appointment/review?positionId=3&departmentId=1` có kết quả → bấm mục menu "Rà soát tiêu chuẩn" → URL trống nhưng kết quả cũ còn nguyên | Suy `submitted` từ `useSearchParams` (nguồn duy nhất) thay vì state riêng | 1/3 |
| QH-F-L8 | Low | `components/ui/LibraryPicker.tsx` (prop `missing`), `PlanningEntryModal.tsx:230` | Trạng thái "Tệp đã bị xóa khỏi thư viện" (15.10b) có trong `LibraryPicker` nhưng không nơi nào truyền `missing`. Thực tế gần như không xảy ra vì backend chặn xóa tệp đang dùng (409) và DTO chỉ trả `libraryFile: null` | Đọc mã | Bỏ prop chết, hoặc nối khi backend trả cờ | 1/3 |
| QH-F-L9 (**Đã sửa**) | Low | `docs/ADMIN-GUIDE.md` (dòng 308, 338; 13.2–13.3) | (a) Mục "13. Quy hoạch – Bổ nhiệm" đặt **trước** mục "12. Danh sách kiểm tra định kỳ" (thứ tự 11 → 13 → 12). (b) Chưa nói rõ: gỡ cấp bậc/xóa chức vụ đang có mục quy hoạch không bị chặn và khiến người đó biến mất khỏi rà soát (QH-BE-L3, backend REVIEW đề nghị ghi vào ADMIN-GUIDE); modal Cấp bậc chỉ nói "các mục quy hoạch cũ vẫn giữ". (c) Chưa nêu rằng cột "Chức vụ" của QTCT mặc định không hiện (liên quan QH-F-M1) | Đọc tài liệu | Đổi số thành 12/13 (hoặc đưa mục 13 xuống cuối), thêm 2 ý còn thiếu | 2/3 (đạt, đóng) |

Ghi chú không tính lỗi: (1) bundle một tệp 690 kB; (2) `ItemModal` cho chọn "Không" khi gán hàng loạt (M10) kèm giải thích — đúng quyết định hiện hành, nhưng rủi ro "chưa biết → không giữ chức vụ" vẫn còn, nên ADMIN-GUIDE nên khuyến cáo; (3) combobox "Ghi cũ" ở chế độ Theo dòng chỉ tải 100 nhóm đầu (đã ghi ở FRONTEND-NOTES; nút "Xem dòng" vẫn mở được mọi nhóm).

## QH-F-6. Ghi chú vòng kiểm

- Lần kiểm QH-F-L3..L8 (chưa sửa, Low, không chặn): **1/3**.
- Đề nghị coder: QH-F-M1 (backend seed + chuyển đổi, kèm đổi test QA), rồi QH-F-L1, L2 (đổi `it.fails` thành `it`), L4, L9; các mục còn lại tùy thời gian.
- Chưa kiểm được: hiển thị thật trên trình duyệt ở các điểm gãy responsive và tương phản màu (axe trong jsdom không đo `color-contrast`); e2e chỉ chạy Chromium.

**PASS** cho frontend Quy hoạch – Bổ nhiệm (không còn Critical/High).

## QH-F-7. Kiểm lại lần 2 (commit 6dddd2c: QH-F-M1, L1, L2, L9)

| Bug | Lần kiểm | Kết quả | Bằng chứng |
|-----|----------|---------|------------|
| QH-F-M1 | 2/3 | **Đạt** | Seed: `FieldSpec.showInList` + `function-insert.ts:31` (`field.showInList ?? index < 4`), chỉ `chuc_vu`, `chuc_danh` của QTCT đặt tường minh nên chức năng khác giữ quy tắc 4 trường đầu. Chuyển đổi: `qtct-chuc-vu.ts:204,207` đặt `show_in_list = 1` cho `chuc_vu` và `Chức danh`. Test mới `backend/tests/qa-qtct-showinlist.test.ts` (2 test xanh): DB cài mới (`chuc_vu`=1, `chuc_danh`=1, `so_qd`/`ngay_qd`=0, chức năng khác đúng quy tắc cũ) và DB cũ qua `runQtctConversion` (`chuc_vu`, `chuc_vu_ghi_cu`, `chuc_danh`=1; `tu_ngay`, `so_qd` không đổi). Test frontend "showInList=true cho Chức vụ" xanh. Test chuyển đổi cũ `qtct-conversion.test.ts` và `NOT_NEEDED` (cài mới) vẫn xanh, không hồi quy |
| QH-F-L1 | 2/3 | **Đạt** | `ReviewPage.tsx` hai `reduce` thêm `!item.deleted`; `it.fails` đã đổi thành `it` và xanh (r' = 1 khi cấp 2 đã xóa) |
| QH-F-L2 | 2/3 | **Đạt** | `PlanningEntryModal.tsx:206` kiểm `event.currentTarget.contains(event.target)`; test Ctrl+S trong hộp chọn tệp xanh |
| QH-F-L9 | 2/3 | **Đạt** | ADMIN-GUIDE: mục 12 nay đứng trước 13; 13.2 nêu việc gỡ cấp bậc/xóa chức vụ không bị chặn; 13.3 bước 5 nêu cột Chức vụ/Chức danh hiện mặc định |

Kết quả chạy thật lần 2 (Node 22): `npm run typecheck` (2 workspace) sạch; `npm run lint` sạch; `npm test -w backend` 40 tệp, 642 xanh (chưa gồm 2 test mới `qa-qtct-showinlist.test.ts`, chạy riêng 2/2 xanh); `npm test -w frontend` 36 tệp, 412 xanh, 0 `expected fail`; `npm run test:e2e` 15/15 xanh.

Lưu ý còn lại (Low, không chặn, không tính bug mới): DB đã chuyển đổi bằng bản cũ KHÔNG được sửa tự động (không có migration); `chuc_vu` vẫn `show_in_list = 0` cho tới khi ADMIN bật tay theo ADMIN-GUIDE 13.3 bước 5. Chấp nhận được vì đã tài liệu hóa và chưa có DB sản xuất nào được ghi nhận.

Không bug nào chạm giới hạn 3 lần kiểm nên KHÔNG có `docs/BLOCKED-*.md`.

**Kết luận cuối: PASS** (không còn Critical/High; QH-F-M1, L1, L2, L9 đã đóng; L3..L8 còn mở mức Low).


---

# Đợt 2 (CS-B01..B04, CS-F01..F05; commit 0aef081..8aa8f62) — kiểm lần 1/3

Phạm vi: chứng chỉ 2 nhóm (ANY/ALL, ≤ 3 mỗi nhóm), migration 006, nguồn MGMT_CERT không xếp bậc, sidebar 3 phân hệ, xóa vĩnh viễn ở Thùng rác. Đối chiếu `docs/PLAN-QUY-HOACH.md` mục 9 và `docs/UI-SPEC.md` mục 16.

## CS-R1. Kết quả chạy thật (Node 22)
| Lệnh | Kết quả |
|------|---------|
| `npm run typecheck` | Sạch (backend + frontend) |
| `npm run lint` | Sạch |
| `npm test -w backend` | 42 tệp, 691 test xanh |
| `npm test -w frontend` | 36 tệp, 424 test xanh |
| `npm run test:e2e` | 17/17 xanh (gồm: chứng chỉ 2 nhóm lưu/tải lại/Rà soát; xóa mềm rồi xóa vĩnh viễn + Nhật ký PURGE; USER không vào được Tiêu chuẩn chức vụ) |
| Test QA mới `backend/tests/qa-cs-round2.test.ts` | 3/3 xanh: 3+3 khác nhau đúng giới hạn lưu được; `null`/chuỗi/số/đối tượng cho nhóm → 400; số thực/âm/0 trong nhóm → 400 |

## CS-R2. Migration 006 thử trên DB cũ thật
Dựng DB bằng mã commit 0322079 (`seed demo`, tức DB trước đợt 2, đã có 8 tiêu chuẩn, 8 dòng chứng chỉ ở chế độ SPECIFIC/ANY/NONE) cộng 2 dòng `audit_logs`, rồi chạy `cli migrate` bằng mã HEAD:
- Bản sao lưu "premigrate" được tạo tự động; migration 006 chạy thành công.
- `SPECIFIC` → nhóm ALL (CV 1, 2: mục 72); `ANY` → nhóm ANY (CV 3, 5: mục 71, 73, 74); `NONE` không còn dòng chứng chỉ. Cả 8 tiêu chuẩn còn nguyên, `version` giữ.
- `audit_logs` giữ 2 dòng, đủ 4 index, `foreign_key_check` rỗng, `integrity_check = ok`.
- Nguồn MGMT_CERT giữ nguyên vì DB đã có tiêu chuẩn chọn chứng chỉ (đúng CS-Q1). Test `planning-migration.test.ts` còn phủ trường hợp chưa có chứng chỉ (trỏ lại sang "Trình độ chuyên môn").
Kết luận: ĐẠT.

## CS-R3. Đối chiếu trọng tâm
| Hạng mục | Kết quả |
|----------|---------|
| (1a) Lỗi gốc ô chọn chứng chỉ không hiện | Gốc: form cũ dùng `rankedItemsOf` (chỉ mục đã xếp bậc) nên danh mục chưa xếp bậc thì rỗng. Nay `allItemsOf` (`sourceItems.ts`) lấy mọi mục chưa xóa của danh mục nguồn; có trạng thái rỗng kèm link. Test frontend + e2e xác nhận. ĐẠT |
| (1b) 2 nhóm ≤ 3, không trùng trong nhóm và giữa 2 nhóm | Backend `assertCertGroups` (400 theo `certAnyItemIds`/`certAllItemIds`), frontend `certGroupProblem` + loại mục đã chọn khỏi 5 ô còn lại. Trường cũ `certMode`/`certItemIds` bị `.strict()` từ chối. ĐẠT |
| (1c) Logic rà soát | `review.ts` `evaluateCert`: không nhóm nào → NOT_REQUIRED; đạt ⇔ (ANY rỗng hoặc ≥ 1) VÀ (ALL rỗng hoặc đủ); lý do ghép đủ 2 nhóm trượt. Bảng chân trị đã có test (`appointment-review.test.ts` 105–141). ĐẠT |
| (2) Sidebar | Đúng 3 phân hệ, nhãn và thứ tự theo UI-SPEC 16.4; USER không thấy "Tiêu chuẩn chức vụ" và không có phân hệ 3; chip "Chuẩn hóa chức vụ cũ" theo điều kiện; `/planning` có `end`. Test `Sidebar.test.tsx` + e2e USER. ĐẠT |
| (3) Xóa vĩnh viễn | 2 bước (`purge-request` rồi `DELETE`), token riêng `purge:<entity>` (token xóa mềm không dùng lẫn, đã có test), 409 ở hộp 1 ẩn "Tiếp tục", nút `variant="danger"` có icon + chữ, audit `PURGE` (migration 006 mở CHECK), tệp trên đĩa chỉ xóa SAU khi transaction thành công (lỗi xóa tệp chỉ ghi log), preview chạy thử rồi ROLLBACK (không đổi dữ liệu, không ghi nhật ký), chặn 409 khi còn tham chiếu kể cả mục đã xóa mềm, FK còn sót được đổi thành 409, 404 khi chưa ở trong thùng rác, USER 403/chưa đăng nhập 401/thiếu CSRF 403/cổng ghi đóng 503. 11 loại thực thể có `purge`. ĐẠT |
| (4) Hồi quy | Toàn bộ test xanh, không `it.fails`/skip mới |
| Bảo mật | Không SQL ghép chuỗi từ người dùng (tên bảng lấy từ registry; `sql.table`); xác nhận bằng token + gõ lại mã; không có xóa hàng loạt |

## CS-R4. Danh sách phát hiện
Không có Critical/High/Medium. "Lần kiểm" = số lần đã kiểm bug đó (tối đa 3).

| ID | Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa | Lần kiểm |
|----|-----|--------|--------|---------------|-----------|----------|
| CS-L1 | Low | `backend/src/modules/position-standards/service.ts` (`assertCertGroups`, `assertCertItems`) và `frontend/.../CertGroups.tsx` (hiện nguyên văn `fields[key]`) | Câu lỗi 400 lệch microcopy UI-SPEC 16.2/16.7: backend trả "Chứng chỉ bị trùng trong nhóm" / "Chứng chỉ không được nằm ở cả 2 nhóm" / "Chứng chỉ phải thuộc danh mục nguồn và chưa bị xóa"; spec yêu cầu "Mỗi chứng chỉ chỉ chọn một lần, và không chọn ở cả hai nhóm" và "Chứng chỉ không còn trong danh mục nguồn, hãy chọn lại". UI chặn trùng nên chỉ thấy khi dữ liệu đổi giữa chừng | PUT `{certAnyItemIds:[a], certAllItemIds:[a]}` | Đổi chuỗi ở backend cho đúng spec (test hiện tại chỉ kiểm tên trường nên không vỡ) | 1/3 — **Giữ lại (2026-12-09):** chỉ lệch microcopy, thông báo vẫn đủ nghĩa. |
| CS-L2 | Low | `backend/src/modules/position-standards/schemas.ts:9` (`.default([])`) | Bỏ hẳn `certAnyItemIds`/`certAllItemIds` khỏi body PUT vẫn trả 200 và XÓA chứng chỉ đang có (client cũ hoặc script quên trường sẽ mất dữ liệu âm thầm). `certMode` cũ thì bị chặn (`.strict()`), nhưng body không có cả `certMode` lẫn nhóm mới lại qua | PUT body chỉ có `minProItemId, minPoliticalItemId, requireLowerExperience, minLowerYears` lên chức vụ đã có chứng chỉ → `certAny/AllItemIds` về `[]` | Bỏ `.default([])` (bắt buộc truyền, UI-SPEC 16.2 đã liệt kê hai trường trong body PUT); sửa các test đang dựa vào mặc định | 1/3 — **Giữ lại (2026-12-09):** đổi `.default([])` sẽ vỡ client/test hiện có; PUT là ghi đè toàn bộ theo thiết kế. |
| CS-L3 | Low | `backend/src/lib/soft-delete.ts` `previewPurge` | Bước 1 (`purge-request`) chạy thật toàn bộ xóa rồi ROLLBACK: với hồ sơ có hàng nghìn bản ghi sẽ giữ khóa ghi SQLite và chặn vòng lặp sự kiện lâu hơn cần thiết chỉ để đếm. Đúng chức năng, không mất dữ liệu | Thùng rác có hồ sơ rất nhiều bản ghi, bấm "Xóa vĩnh viễn", đo thời gian bước 1 | Chấp nhận được cho LAN; nếu chậm thì đếm bằng `SELECT COUNT(*)` thay vì xóa thử | 1/3 — **Giữ lại (2026-12-09):** `previewPurge` chạy thật rồi ROLLBACK là thiết kế để số liệu tác động chính xác; chỉ hồ sơ rất lớn mới chậm. |

Ghi chú không tính lỗi: (1) DB đã chuyển đổi bằng bản cũ vẫn dùng `show_in_list` cũ (đã nêu ở QH-F-7); (2) chưa kiểm hiển thị thật ở trình duyệt/tương phản màu và responsive < 640 của hộp xóa vĩnh viễn (jsdom không đo); e2e chỉ chạy Chromium.

## CS-R5. Kết luận đợt 2
Không có bug nào chạm giới hạn 3 lần kiểm, nên KHÔNG có `docs/BLOCKED-*.md`.

**PASS** (không còn Critical/High; CS-L1..L3 mức Low, không chặn).


---

# Đợt 2b (commit 7d34d82) — kiểm lần 1/3

Phạm vi: nguồn chứng chỉ lấy từ chức năng "Chứng chỉ quản lý" (`cert-source.ts`, `GET /api/position-standards/cert-source`, migration 007), bỏ thẻ/nguồn MGMT_CERT, trang `/admin/criteria-sources` (PRO/POLITICAL/Kinh nghiệm), sidebar (Thư viện tệp ở phân hệ 3), phân quyền, form chứng chỉ khi chưa có chức năng / danh mục rỗng. Đối chiếu `docs/PLAN-QUY-HOACH.md` mục 10 và `docs/UI-SPEC.md` mục 17.

## 2b-R1. Kết quả chạy thật (Node 22.23)
| Lệnh | Kết quả |
|------|---------|
| `npm run typecheck` | Sạch (backend + frontend) |
| `npm run lint` | Sạch |
| `npm test -w backend` | 46 tệp, 704 test xanh (gồm tệp QA mới) |
| `npm test -w frontend` | 36 tệp, 423 test xanh |
| `npm run test:e2e` (chạy sau thay đổi cuối, build lại) | 17/17 xanh |
| Test QA mới `backend/tests/qa-cert-source-2b.test.ts` | 3/3 xanh: chưa đăng nhập 401; GET/PUT `criteria-sources/MGMT_CERT` 404; tên không dấu/hoa thường ("CHUNG CHI quan LY") khớp; mục xóa mềm không hiện; xóa mềm chức năng → `{null,null,[]}`, khôi phục → có lại; tên gần giống ("Chứng chỉ quản lý 2") không nhận nhầm |

## 2b-R2. Migration 007 thử trên DB cũ thật
Dựng DB bằng mã commit 364f7c3 (`seed demo`: 8 tiêu chuẩn, 8 dòng chứng chỉ, nguồn MGMT_CERT trỏ chức năng id 11 `chung_chi_boi_duong` tên "Chứng chỉ bồi dưỡng", 5 dòng xếp bậc MGMT_CERT), rồi `cli migrate` bằng mã HEAD:
- Tự sao lưu "premigrate"; chạy `007_cert_from_function`; chạy lại báo "đã ở phiên bản mới nhất".
- Chức năng 11 đổi tên thành "Chứng chỉ quản lý" (giữ mã); `criteria_sources` còn PRO/POLITICAL/EXPERIENCE; `criteria_item_ranks` còn POLITICAL 4, PRO 7 (MGMT_CERT bị xóa); `position_standards` 8 và `position_standard_certs` 8 giữ nguyên.
- `foreign_key_check` rỗng, `integrity_check = ok`. `seed demo` chạy lại sau migrate không tạo trùng chức năng.
- `getCertSource()` trên DB đã migrate trả 5 mục (QLNN..., Khác); `getStandard` vẫn trả đúng nhóm ANY [71,73,74] / ALL [72].
Kết luận: ĐẠT. Các nhánh khác (nguồn trỏ chức năng khác, đã có tên trùng, tên đã xóa mềm) do `planning-migration.test.ts` phủ (xanh).

## 2b-R3. Đối chiếu trọng tâm
| Hạng mục | Kết quả |
|----------|---------|
| Nguồn chứng chỉ từ chức năng | `findCertSource` chọn chức năng chưa xóa theo `normalize(name)`; ưu tiên trường catalog có nhãn chứa "chứng chỉ", sau đó trường đầu theo `sort_order,id`. Dùng nhất quán ở form (`getCertSource`), kiểm tra khi lưu (`assertCertItems`) và rà soát (`resolveSources`). Chưa có chức năng → PUT 400 theo `certAnyItemIds`/`certAllItemIds`. ĐẠT |
| `GET /cert-source` | Đứng trước `/:positionId` nên không bị bắt nhầm; mọi vai trò đọc được, chưa đăng nhập 401. ĐẠT |
| Bỏ MGMT_CERT | `CriterionCode` chỉ còn PRO/POLITICAL/EXPERIENCE; `GET/PUT criteria-sources/MGMT_CERT` 404; hết `SOURCE_IN_USE`; seed không tạo nguồn MGMT_CERT. ĐẠT |
| Trang `/admin/criteria-sources` | h1 "Nguồn dữ liệu tiêu chí", 3 thẻ, mô tả nói chứng chỉ lấy từ chức năng cùng tên; trang Tiêu chuẩn chức vụ không còn tab; link cũ `?tab=sources` không còn trong mã. ĐẠT |
| Sidebar / phân quyền | Phân hệ 3 (ADMIN): Chức năng, Danh mục, Nguồn dữ liệu tiêu chí, Thư viện tệp, Tài khoản, Nhật ký, Thùng rác, Hệ thống; USER không thấy Thư viện tệp nhưng `/library` vẫn mở được (theo Đ2b-Q2); `/admin/criteria-sources` nằm trong `RequireAdmin` (USER → /403, có test). ĐẠT |
| Form chứng chỉ | Chưa có chức năng → banner + link "Tạo ở Chức năng" (`/admin/functions`); danh mục rỗng → câu đúng spec 17.1 + link "Mở chức năng" (`/admin/functions/<id>`); ô khóa. Có test frontend. ĐẠT |
| Hồi quy | Toàn bộ test xanh, không `it.fails`/skip mới |

## 2b-R4. Danh sách phát hiện
Không có Critical/High/Medium. "Lần kiểm" = số lần đã kiểm bug đó (tối đa 3).

| ID | Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa | Lần kiểm |
|----|-----|--------|--------|---------------|-----------|----------|
| 2B-L1 | Low | `backend/src/db/migrations/007_cert_from_function.ts:17-24` (`renameSeedCertFunction`) | Chú thích/ADMIN-GUIDE nói chỉ đổi tên khi chức năng seed "chưa đổi tên", nhưng mã chỉ kiểm `code = chung_chi_boi_duong`, không kiểm tên hiện tại; nếu ADMIN đã tự đổi tên (ví dụ "Chứng chỉ ABC") mà nguồn MGMT_CERT còn trỏ tới đó thì migration vẫn ghi đè tên | DB cũ: đổi tên chức năng mã `chung_chi_boi_duong` thành tên khác rồi `cli migrate` | Thêm điều kiện `normalize(name) === normalize('Chứng chỉ bồi dưỡng')` hoặc sửa chú thích/tài liệu cho khớp hành vi (đổi tên có chủ đích vì nguồn trỏ đúng chức năng đó) | 1/3 — **Giữ lại (2026-12-09):** chỉ lệch chú thích/ADMIN-GUIDE, mã an toàn. |
| 2B-L2 | Low | `backend/src/modules/planning/cert-source.ts:21-30` | `findCertSource` không kiểm tra danh mục (`function_catalogs.deleted_at`) của trường nguồn; nếu danh mục bị xóa mềm mà trường vẫn còn (hiện bị chặn bởi luồng xóa nên chỉ xảy ra khi dữ liệu lệch), vẫn trả `catalogId` và danh sách mục có thể gồm mục của danh mục đã xóa | Khó tái hiện qua API (xóa danh mục đang được trường dùng bị chặn); chỉ xảy ra khi sửa trực tiếp DB | Join `function_catalogs` chưa xóa, hoặc bỏ qua trường có danh mục đã xóa | 1/3 — **Giữ lại (2026-12-09):** hiện được chặn ở nơi khác (xóa danh mục nguồn không cho khi còn trường), không có đường tái hiện thật. |
| 2B-L3 | Low | `frontend/src/api/positionStandards.ts` (`CERT_SOURCE_QUERY_KEY`) cùng `App.tsx:13` (`staleTime: 60_000`) | Khóa query cert-source không bị invalidate khi ADMIN thêm/sửa mục danh mục của chức năng "Chứng chỉ quản lý"; mở lại trang Tiêu chuẩn chức vụ trong vòng 60 giây có thể chưa thấy mục mới/đổi tên (hết sau 60 giây hoặc khi tải lại trang). Chỉ lệch ngắn hạn, không mất dữ liệu | Mở Tiêu chuẩn chức vụ, sang Chức năng thêm mục chứng chỉ, quay lại ngay | Invalidate `CERT_SOURCE_QUERY_KEY` ở các mutation danh mục/chức năng, hoặc đặt `staleTime: 0` cho query này | 1/3 — **Đã sửa (2026-12-09):** `useCertSource` đặt `staleTime: 0` nên mở lại trang luôn lấy mới. |

Ghi chú không tính lỗi: (1) CS-L1..L3 của đợt 2 vẫn như cũ (Low); (2) chưa kiểm hiển thị thật ở trình duyệt/responsive của trang `/admin/criteria-sources` (jsdom không đo; e2e chỉ Chromium); (3) xóa/ẩn chức năng "Chứng chỉ quản lý" không còn bị chặn (Đ2b-Q4, theo thiết kế): các tiêu chuẩn đã chọn giữ dữ liệu, rà soát trả NO_DATA đúng như PLAN; (4) bản cài cũ dùng chức năng không phải bản seed làm nguồn cần ADMIN tự đổi tên (Đ2b-Q3, đã ghi ADMIN-GUIDE).

## 2b-R5. Kết luận đợt 2b
Không bug nào chạm giới hạn 3 lần kiểm, nên KHÔNG có `docs/BLOCKED-*.md`.

**PASS** (không còn Critical/High/Medium; 2B-L1..L3 mức Low, không chặn).


---

# Đợt 3 (commit cde95dd..HEAD, CS3-T01) — kiểm lần 1/3

Phạm vi: tiêu chuẩn chức vụ 2 phương án trình độ (PA) + chuyên ngành + nhóm khoa/phòng; migration 008; rà soát, Excel, nhật ký, version; giao diện. Đối chiếu `docs/PLAN-QUY-HOACH.md` mục 11 và `docs/UI-SPEC.md` mục 18.

## 3-R1. Kết quả chạy thật (Node 22.23)
| Lệnh | Kết quả |
|------|---------|
| `npm run typecheck` | Sạch (backend + frontend) |
| `npm run lint` | Sạch |
| `npm test -w backend` (sau khi thêm test QA) | 50 tệp, 763 test xanh |
| `npm test -w frontend` | 37 tệp, 455 test xanh |
| `npm run test:e2e` (build lại, chạy sau thay đổi cuối; chỉ có tệp test QA mới được thêm, không đổi mã ứng dụng) | 18/18 xanh, gồm "ADMIN tạo nhóm khoa/phòng cho Trưởng khoa..." |
| `npm run perf:planning -w backend` (3000 nhân sự, 6000 quy hoạch) | Rà soát p95 117 ms (≤ 500), xuất Excel 240 ms (≤ 3000), chuyển đổi 30000 dòng 879 ms; 0 lỗi |
| Test QA mới `backend/tests/qa-cs3.test.ts` | 9/9 xanh (xem 3-R2, 3-R3) |

## 3-R2. Bảng ví dụ 11.4 chạy bằng test thật
`qa-cs3.test.ts` dựng DB thật qua API (nguồn PRO có bậc, danh mục Chuyên ngành, tiêu chuẩn PA1 = từ Thạc sĩ {QLBV, YTCC}, PA2 = từ CKII {Nội khoa}), 10 nhân sự, gọi `GET /appointment/review`:
| Dòng | Kết quả thực tế | Đạt |
|------|-----------------|-----|
| 1 Thạc sĩ–QLBV; 2 CKII–Nội khoa; 3 Tiến sĩ–QLBV | PASS, không lý do | Có |
| 4 Thạc sĩ–Kinh tế y tế + Đại học–QLBV | FAIL, lý do "PA1: Chưa có bằng từ Thạc sĩ trở lên thuộc chuyên ngành ...; đang có: Thạc sĩ – Kinh tế y tế, Đại học – Quản lý bệnh viện; PA2: ..." | Có |
| 5 Thạc sĩ chưa nhập chuyên ngành | FAIL + warnings `["PA1: Thạc sĩ chưa nhập chuyên ngành"]` | Có |
| 6 CKII chưa nhập chuyên ngành | NO_DATA "CKII chưa nhập chuyên ngành" (tổng: INSUFFICIENT_DATA) | Có |
| 7 không bản ghi / chỉ "Chứng chỉ" | NO_DATA "Chưa có dữ liệu Trình độ chuyên môn" | Có |
| 8 Đại học–QLBV | FAIL | Có |
| 9 Thạc sĩ–QLBV + CKII–trống | PASS | Có |
Quy tắc "chỉ 1 PA có dữ liệu thì phải đạt PA đó" (dòng 5, 6) và "đủ dữ liệu cả 2 thì đạt 1 trong 2" (dòng 1–3, 9) đúng yêu cầu của Thuyen. Các biên (a)–(c) và câu lý do 5 văn bằng đã có trong `appointment-review.test.ts` (xanh); rà soát mã `review.ts` `evaluateProOption`/`evaluatePro` khớp 11.4.

## 3-R3. Đối chiếu trọng tâm khác
| Hạng mục | Kết quả |
|----------|---------|
| Chuyên ngành chọn nhiều, 3 trạng thái chưa có danh mục | `major-source.test.ts` (3 trạng thái) và `position-standards.test.tsx` xanh; `ProOptions.tsx` `MajorNotice` hiện đúng 3 thông điệp + link `/admin/criteria-sources`, `/admin/functions/<id>`; form vẫn lưu được khi chuyên ngành rỗng; chip "Mục #id" chỉ đọc khi mất nguồn. ĐẠT |
| Mỗi khoa chỉ 1 nhóm/chức vụ | Test song song `Promise.all` 2 POST cùng khoa: đúng 1×201 + 1×409 `DEPARTMENT_IN_OTHER_GROUP`, DB còn 1 nhóm và đúng 2 dòng khoa (không ghi dở). ĐẠT |
| Nhóm mặc định | Không xóa (400), không đổi tên qua `/groups/default` (strict 400), không sửa qua `/groups/:id` (400); tạo nhóm trùng tên mặc định (hoa/không dấu) → 400; nhóm của chức vụ khác → 404 (cả PUT và DELETE). ĐẠT |
| Rà soát chọn đúng nhóm | Khoa trong nhóm → tiêu chí nhóm, khoa ngoài → mặc định; xóa nhóm thì khoa quay về mặc định; `standardConfigured=false` khi chưa có nhóm mặc định (test coder + QA). ĐẠT |
| Excel / nhật ký / version | Sheet "Tiêu chuẩn áp dụng" và nhật ký CREATE/UPDATE/DELETE do `appointment-groups.test.ts`, `position-standard-groups.test.ts` phủ (xanh); 2 PUT cùng version song song → 1×200 + 1×409 `VERSION_CONFLICT`. ĐẠT |
| Chặn xóa vĩnh viễn | Khoa/phòng thuộc nhóm → 409 nêu "nhóm tiêu chuẩn"; chức vụ có nhóm → 409; mục danh mục được dùng làm chuyên ngành → 409; dữ liệu còn nguyên. ĐẠT |
| Quyền | USER đọc `major-source`, `GET /:positionId` được; ghi nhóm/xóa nhóm → 403. ĐẠT |
| Biên đầu vào | Tên toàn khoảng trắng/101 ký tự → 400, 100 ký tự → 201; `departmentIds` 0/âm/chữ/không phải mảng, `majorItemIds` chữ/số lẻ, `minItemId` chữ, `proOptions` null/chuỗi, `version` chữ → 400, không 500. ĐẠT (trừ 3-L1) |

## 3-R4. Migration 008 trên DB cũ dựng từ bản trước
Dựng DB bằng mã commit cde95dd (`seed demo`: 50 nhân sự, 8 tiêu chuẩn), dùng script gọi `reviewPlanning` cho mọi cặp chức vụ × khoa/phòng (80 cặp, 80 cặp đều có tiêu chuẩn, JSON 923 KB, bỏ trường `standard`), sau đó `cli migrate` bằng mã HEAD:
- Chạy `008_standard_groups`, tự sao lưu; 8 `position_standards` → 8 nhóm mặc định, 8 `pro_options`, 8 `certs` giữ nguyên; bảng cũ `position_standards` biến mất.
- Kết quả rà soát trước và sau migration giống hệt từng byte (`cmp`: SAME).
- Chạy migrate lần 2: "CSDL đã ở phiên bản mới nhất", rà soát lần 3 vẫn giống hệt.
- `foreign_key_check` rỗng, `integrity_check = ok`.
- `seed:large` (3000 nhân sự, DB 30 MB) bằng mã cũ rồi migrate bằng mã mới: 0,9 s (≤ 15 s).
Kết luận: ĐẠT.

## 3-R5. Danh sách phát hiện
Không có Critical/High/Medium. "Lần kiểm" = số lần đã kiểm bug đó (tối đa 3).

| ID | Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa | Lần kiểm |
|----|-----|--------|--------|---------------|-----------|----------|
| 3-L1 | Low | `backend/src/modules/position-standards/schemas.ts:46` (`departmentIds`, không có `.max`) và `service.ts` `assertDepartments` (`where('id','in',ids)`) | Mảng `departmentIds` không giới hạn độ dài; khoảng 33.000 id duy nhất vượt giới hạn biến SQLite nên trả 500 `INTERNAL_ERROR` thay vì 400. Chỉ ADMIN gọi được, không mất dữ liệu, không sập dịch vụ | ADMIN `POST /api/position-standards/<id>/groups` với `departmentIds` = 1..33000 (body < 1 MB) | Thêm `.max(...)` (ví dụ 500, hoặc bằng số khoa/phòng hiện có) vào `departmentIds`; cân nhắc cùng cách cho `certAnyItemIds`/`certAllItemIds` (đã có từ trước) | 1/3 — **Đã sửa (2026-12-09):** `departmentIds` thêm `.max(500)`. |
| 3-L2 | Low | `backend/src/modules/position-standards/service.ts` `saveDefaultGroup` (`validateCriteria` trước kiểm `version`) và `updateGroup` | Khi gửi version cũ kèm tiêu chí nay không hợp lệ (ví dụ mục chuyên ngành đã chọn vừa bị xóa mềm) thì nhận 400 theo trường thay vì 409 `VERSION_CONFLICT`; người dùng thấy lỗi ô nhập thay vì hộp "đã bị người khác sửa". Hiếm, không mất dữ liệu | Đã chạy thật: lưu nhóm mặc định có chuyên ngành A (200), xóa mềm mục A, PUT lại `version: 0` → 400 `VALIDATION_ERROR` (mong đợi 409 `VERSION_CONFLICT`); tương tự khi người khác đã sửa nhóm (version tăng) rồi xóa mềm mục | Kiểm `version` trước `validateCriteria` (đổi thứ tự 2 dòng) | 1/3 — **Giữ lại (2026-12-09):** đảo thứ tự kiểm tra version/tiêu chí đụng nhiều luồng lưu, hiếm gặp, không mất dữ liệu. |

Ghi chú không tính lỗi: (1) giao diện chưa kiểm trên trình duyệt thật về tương phản/responsive < 640 và thao tác bàn phím `MultiCombobox` (jsdom không đo; e2e chỉ Chromium, chỉ phủ luồng tạo nhóm); (2) UI loại trình độ đã chọn ở PA1 khỏi danh sách PA2 (đúng UI-SPEC 18.3) nên thông báo 400 `proOptions.1` "đang trùng trình độ thứ nhất" thực tế khó gặp trên giao diện, nhưng PA cùng trình độ khác chuyên ngành tương đương gộp chuyên ngành vào 1 PA nên không mất khả năng; (3) nhãn ô PA1 trong mã là "Trình độ chuyên môn tối thiểu", UI-SPEC ghi "Trình độ tối thiểu" (chênh chữ, không ảnh hưởng); (4) chỉ số tham khảo song song 10 kết nối p97,5 2638 ms giữ như đợt trước (không phải tiêu chí).

## 3-R6. Kết luận đợt 3
Không bug nào chạm giới hạn 3 lần kiểm, nên KHÔNG có `docs/BLOCKED-*.md`.

**PASS** (không còn Critical/High/Medium; 3-L1, 3-L2 mức Low, không chặn). Điều phối viên có thể đóng gói bản Windows theo CLAUDE.md.

---

## Danh mục tùy biến — Backend (DM-B00..B09)

Ngày: 2026-12-05 | Nhánh `claude/project-thread-m248gn` (commit 1cb83e6..c064777) | Người kiểm: tester | Số lần kiểm lại mỗi bug: 0/3 (phát hiện lần đầu, chưa có vòng sửa).

### Kết quả chạy thật
| Lệnh | Kết quả |
|------|---------|
| `npm ci` | OK |
| `npx tsc --noEmit -p backend` | sạch |
| `npm test -w backend` | 60 file / 907 test xanh (887 của coder + 20 test QA mới trong `backend/tests/qa-catalogs-backend.test.ts`) |
| `npm test -w frontend` | 37 file / 455 test xanh (hồi quy giao diện cũ) |
| `npm run perf:catalogs -w backend` | tất cả ĐẠT: list 5.000 biểu ghi p95 44 ms (≤300), filter p95 5 ms, đếm nơi dùng 0,01 s, nhập 10.000 dòng kiểm tra 0,17 s / ghi 0,32 s, chuyển đổi seed:large 1,77 s, `foreign_key_check` rỗng |

### Đã kiểm tra và đạt
- **Phân quyền/CSRF:** mọi route ghi mới (`/lookup-catalogs`, `/:id/fields`, `/fields/order`, `/lookup-fields/:id`, `/lookups/:type` POST/PATCH, tải mẫu, validate nhập) -> USER 403, chưa đăng nhập 401, thiếu header CSRF 403; USER không gọi được `delete-requests`, `trash purge-request/restore` cho entity `lookupCatalog|lookupField|lookup`; `usages` chỉ ADMIN.
- **SQL injection:** `q`, `filterField`, `:type`, key trường độc hại (`a'b`, `a.b`, `$x`...) không gây 500; `jsonExtract` kiểm khóa `^[A-Za-z0-9_]+$`; mọi truy vấn dùng tham số; bảng không bị ảnh hưởng.
- **Đầu vào biên (27 dạng `data`, code/name/sortOrder, id params lạ):** không có 500.
- **Chặn xóa/xóa vĩnh viễn:** xóa danh mục đang có trường trỏ tới -> 409; xóa trường là đích của `lookup_attr`/`displayFieldKey`/`filter` (danh mục và chức năng) -> 409 `FIELD_IN_USE` kèm nơi dùng; token xóa dùng chéo thực thể bị từ chối; khôi phục danh mục khi tên đã bị dùng lại -> 409; danh mục đã xóa -> `/lookups/:code` 404 (đọc và ghi).
- **Nhập Excel:** USER 403; vào danh mục hệ thống `POSITION` được (rank_level để trống); danh mục bị xóa giữa kiểm tra và xác nhận -> bị chặn 409, không ghi mục; xuất Excel chống công thức (`lib/excel.ts`); mẫu tải về không chứa ô công thức từ tên danh mục.
- **Migration 009/chuyển đổi:** schema bản cài mới và bản nâng cấp khớp; 5 bảng quy hoạch dựng lại đúng cột/chỉ mục/CHECK/UNIQUE như 008; `position_standard_group_departments` giữ nguyên; rollback tiêm lỗi, chạy lại, NOT_NEEDED, so sánh rà soát trước/sau đã có test của coder và xanh.

### Danh sách phát hiện
Không có Critical, không có High.

| Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa |
|-----|--------|--------|---------------|-----------|
| Medium (M1) | `backend/src/db/migrations/009_dynamic_catalogs.ts:~148-195` (dựng lại 5 bảng), `docs/PLAN-DANH-MUC.md` mục 2 + DM-US6 "FK trỏ `lookup_items(id)`" | Mất toàn vẹn tham chiếu: `criteria_item_ranks.catalog_item_id`, `position_standard_groups.min_political_item_id`, `position_standard_pro_options.min_item_id`, `position_standard_pro_majors.catalog_item_id`, `position_standard_certs.catalog_item_id` KHÔNG còn FK nào (trước 009 có FK tới `function_catalog_items`); lệch kế hoạch đã được coder ghi nhận (B02a, B06a) nhưng tiêu chí "Xong khi" chưa đạt. Hiện chỉ được bù bằng kiểm tra tầng ứng dụng + chặn xóa vĩnh viễn theo nơi dùng. | `PRAGMA foreign_key_list(position_standard_certs)` trên DB mới/đã nâng cấp: chỉ còn FK `group_id`. `INSERT INTO position_standard_certs VALUES (1,'ANY',999999)` thành công. | Thêm migration 010 dựng lại 5 bảng với `REFERENCES lookup_items(id)` (nay không còn đường ghi id `function_catalog_items` vì kiểu `catalog` đã bị 400), hoặc ghi rõ chấp nhận rủi ro vào PLAN và thêm test `foreign_key_check`-tương đương cho các cột này. |
| Medium (M2) | `backend/src/modules/catalogs/items-service.ts` (PATCH `data`), ghi chú DM-B05(b) | `PATCH /api/lookups/:type/:id {data:{…}}` là thay thế TOÀN BỘ `data`: client chỉ gửi trường đổi sẽ xóa im lặng mọi trường khác (không cảnh báo, không lỗi). Dễ gây mất dữ liệu nếu frontend/Excel/API ngoài gửi một phần. | Tạo danh mục 2 trường text, biểu ghi `{ten1:'a',ten2:'b'}`; `PATCH {data:{ten1:'z'}}` -> trả `data={"ten1":"z"}` (ten2 mất). Test: `qa-catalogs-backend.test.ts` "PATCH data một phần". | Gộp (merge) theo khóa gửi lên, hoặc bắt buộc `version` khi gửi `data` và ghi rõ trong UI-SPEC/ADMIN-GUIDE; frontend DM-F05 phải luôn gửi đủ `data`. |
| Low (L1) | `catalogs/service.ts`, `items-service.ts` | `version` tùy chọn ở PATCH danh mục/biểu ghi -> bỏ qua kiểm khóa lạc quan, hai ADMIN sửa đồng thời sẽ ghi đè nhau. Có chủ đích (tương thích UI cũ). | PATCH không gửi `version` -> 200 dù đã có người sửa. | Sau khi frontend mới (DM-F) gửi `version`, bắt buộc trường này. — **Giữ lại (2026-12-09):** `version` tùy chọn là chủ đích để tương thích UI cũ. |
| Low (L2) | `backend/src/modules/import/service.ts` (revalidate/commit) | Danh mục bị xóa sau bước kiểm tra, commit trả 409 `IMPORT_DEFINITION_CHANGED` "Định nghĩa chức năng đã thay đổi" — nội dung nhắc "chức năng" gây hiểu nhầm với nhập danh mục. An toàn dữ liệu vẫn đạt (không ghi). | Validate nhập danh mục, xóa danh mục (2 bước), commit. | Thông báo riêng cho target `catalog` ("Danh mục đã bị xóa hoặc thay đổi"). — **Đã sửa (2026-12-09):** 409 `IMPORT_DEFINITION_CHANGED` của nhập danh mục nói "Danh mục đã bị xóa hoặc thay đổi". |
| Low (L3) | `catalogs/routes.ts:25-34` (`includeDeleted=true`), `lookups/routes.ts` (`includeDeleted`) | USER (không phải ADMIN) liệt kê được danh mục/biểu ghi đã xóa (Thùng rác) qua `includeDeleted=true`. Chỉ lộ tên/mã, không ghi được. | USER `GET /api/lookup-catalogs?includeDeleted=true` -> 200, có danh mục đã xóa. | Chỉ chấp nhận `includeDeleted` cho ADMIN (USER -> bỏ qua hoặc 403). — **Giữ lại (2026-12-09):** frontend của USER cần `includeDeleted=true` để hiện tên mục "(đã xóa)" trên hồ sơ; chỉ lộ tên/mã, không lộ dữ liệu nhạy cảm. |
| Low (L4) | `catalogs/usages.ts`, DM-B07 | Khôi phục bản ghi/biểu ghi đã xóa mềm sau khi mục nó liên kết đã bị xóa -> trỏ tới mục "(đã xóa)" (dangling mềm). Đúng thiết kế P1 (hiển thị "(đã xóa)") nhưng không cảnh báo khi khôi phục. | Biểu ghi X liên kết A2; xóa X, xóa A2 (cho phép vì X đã xóa), khôi phục X -> 200. | Tùy chọn: cảnh báo trong kết quả khôi phục (`warnings`). — **Giữ lại (2026-12-09):** đúng thiết kế P1 (hiển thị "(đã xóa)"). |
| Info | Hồi quy | Giao diện cũ (frontend) chưa đổi (P4): 455 test frontend xanh nhưng màn hình Nguồn tiêu chí/FieldModal chưa dùng được trường mới; route danh mục riêng cũ trả 410/`[]` — đúng kế hoạch, cần DM-F. | — | Làm giai đoạn 3. |

### Kết luận: **PASS** (không còn Critical/High). Khuyến nghị coder xử lý M1 và M2 trước/trong giai đoạn frontend; L1-L4 tùy chọn.

---

## Làm mới giao diện v2 (UI-R01–R16, UI-SPEC mục 19) — lần kiểm 1

Phạm vi: nhánh `claude/project-thread-0sr1vk` (16 commit UI-R01–R16) so với `origin/main` (3cb56ad; nhánh `main` cục bộ đã cũ nên không dùng làm mốc). Người kiểm: tester, ngày 2026-12-08. Số lần kiểm mỗi lỗi bên dưới: **1/3** (chưa lỗi nào chạm giới hạn, không có `BLOCKED-*.md`).

### Kết quả chạy thật

| Lệnh | Kết quả |
|------|---------|
| `cd frontend && npm run typecheck` | sạch |
| `npm run lint` | sạch |
| `npm test` | 38 file / 462 test xanh |
| `npm run build` | OK (cảnh báo chunk 751 kB, đã có từ trước) |
| `git diff origin/main...HEAD -- backend` | **rỗng** (không đổi backend). Ngoài `frontend/src` chỉ đổi `frontend/tailwind.config.ts`, `docs/FRONTEND-NOTES.md`, zip phát hành. `frontend/e2e/**` không bị sửa (đúng 19.13 mục 3) |
| e2e Playwright, chạy nguyên bộ (serial) | 18 kịch bản: 1 đạt, 2 hỏng (`planning.spec.ts:96`, `smoke.spec.ts:49`), 15 không chạy do serial. Hai kịch bản hỏng này **hỏng y hệt trên `origin/main`** (đã dựng worktree main, build, chạy lại: cùng lỗi) |
| e2e bản sao tạm (bỏ serial, KHÔNG commit, đã xóa) | `smoke.spec.ts`: 9/9 đạt sau khi vá tạm 2 chỗ (kịch bản :49 dựng chức năng bằng API vì UI/backend danh mục đã đổi; :220 thêm `.first()`, xem H1). `planning.spec.ts`: 5/9 đạt (:85, nhóm tệp/tạo người, thư viện tệp, Thùng rác + xóa vĩnh viễn, 403); 4 hỏng cùng gốc ở mục "Có sẵn trên main" |
| Quét axe-core (1366/1024/390 px × 22 trang) | thêm kết quả ở H2, H3, M1, M2; không có cuộn ngang toàn trang ở trang nào |

Đã xác nhận đạt (không hồi quy): nhập Excel chức năng (chặn .csv, lỗi đúng dòng/cột, sao lưu "Trước khi nhập"), nhập hồ sơ chế độ "Chỉ cập nhật", đổi Mã CBVC (bản ghi còn nguyên), xóa trường 2 bước + khôi phục từ Thùng rác, xóa mềm hồ sơ rồi xóa vĩnh viễn + Nhật ký, USER không thấy menu quản trị/nút xóa/Đổi mã/403, mã trùng khác hoa/thường, ô "Mở hồ sơ theo Mã CBVC", lọc theo chức năng + xuất Excel + thống kê, hộp xóa 2 bước. Token trong `tailwind.config.ts`/`index.css` khớp 19.4; sidebar 256/72px, mặc định thu gọn 1024–1279 (`AppLayout.tsx:20`), `aria-label="Menu chính"`, chuỗi `QUẢN TRỊ PHẦN MỀM` còn trong DOM chỉ với ADMIN; `Callout` giữ `role` alert/status; không còn ký tự `▲▼` trong test; `data-testid="import-file-input"` còn nguyên.

### Danh sách phát hiện (do giao diện v2)

| Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa |
|-----|--------|--------|---------------|-----------|
| **High (H1)** — lần kiểm 1/3 | `frontend/src/pages/employees/ProfileHeader.tsx:54` (và `InfoPanel` "Liên hệ & giấy tờ" trong `View.tsx`) | ProfileHeader mới hiện Điện thoại ngay đầu trang, trùng với giá trị trong thẻ "Liên hệ & giấy tờ" nên `getByText('0912345678')` ra 2 phần tử, **vi phạm strict mode**. Kịch bản `smoke.spec.ts:220` (nhập hồ sơ chế độ "Chỉ cập nhật") hỏng, trái điều kiện 19.13(3) "e2e xanh, không sửa e2e". Chức năng nhập vẫn đúng (đã kiểm giá trị đổi) | Mở hồ sơ có điện thoại (sau khi nhập `phone: 0912345678`) rồi chạy `smoke.spec.ts:201`; hoặc `getByText('0912345678').count()` = 2 ở `/employees/<id>` | Bỏ điện thoại (và email nếu cùng lỗi với e2e khác) khỏi QuickInfo của header, hoặc đặt giá trị dạng không trùng văn bản (vd gắn `aria-label`/chỉ hiện icon + `title`), không sửa e2e |
| **High (H2)** — 1/3 | `frontend/src/components/layout/UserMenu.tsx:44-55` | Nút menu người dùng không có tên truy cập khi < 1024 px: họ tên `hidden xl:inline`, vai trò `hidden lg:inline-flex`, avatar `aria-hidden`. axe: `button-name` mức **critical** trên mọi trang ở 390 px; ở 1024–1279 tên chỉ còn "Quản trị viên" (vai trò) chứ không phải tên người. Không đạt tiêu chí nghiệm thu R16 (không lỗi serious/critical) | Mở bất kỳ trang đăng nhập ở viewport 390×844, chạy axe, hoặc xem cây truy cập của nút `aria-haspopup="menu"` | Thêm `aria-label={`Tài khoản ${user.fullName}`}` (kiểm tra không phá tên mà e2e/RTL đang dùng: ở ≥ 1280 tên hiện là "Quản trị viên Quản trị viên") hoặc dùng `sr-only` thay `hidden` cho họ tên |
| **High (H3)** — 1/3 | `frontend/src/pages/employees/Edit.tsx:312` (`<FormSection id={group.title}>`), `frontend/src/pages/employees/FormSection.tsx:14,18,40` | `id` DOM lấy trực tiếp tiêu đề nhóm có dấu cách và `&` (`form-section-Định danh & công tác`, `…-title`). `aria-labelledby` tách theo khoảng trắng nên trỏ vào id không tồn tại: axe `aria-valid-attr-value` **critical** (3 nút), `landmark-unique`; vùng `region` mất tên truy cập; liên kết `href="#form-section-…"` của mục lục cũng sai chuẩn. Xảy ra ở `/employees/new` và `/employees/:id/edit` mọi cỡ màn hình | Mở `/employees/new`, chạy axe `aria-valid-attr-value` | Sinh id từ khóa nhóm không dấu cách (slug hoặc chỉ số: `form-section-${index}`), giữ tiêu đề riêng cho hiển thị |
| Medium (M1) — 1/3 | `frontend/src/pages/admin/lookups/LookupsPage.tsx` (nhãn "Danh mục khác", `text-ink-500 text-xs` trên nền canvas) và danh sách chức vụ ở `PositionStandardsPage.tsx` (mã chức vụ `text-xs text-ink-500` trên `bg-primary-50`) | Tương phản 4,39:1 và 4,25:1 (< 4,5:1; axe `color-contrast` serious). UI-SPEC 19.4/19.1 #13 nói `ink-500` chỉ dùng trên nền trắng | `/admin/lookups` và `/admin/position-standards` ở 1366 px, chạy axe `color-contrast` | Dùng `ink-600` cho chữ nhỏ trên nền canvas/primary-50 |
| Medium (M2) — 1/3 | `frontend/src/components/ui/Stepper.tsx:40` (`whitespace-nowrap`) | Ở 390 px bước 3 "Xác nhận nhập" và nhãn bị cắt ngoài mép phải (Stepper tràn, không cuộn, không rút gọn). Thấy trên `/import` (ảnh tự chụp 390×844) | `/import` ở 390 px | Ở < `sm` chỉ hiện nhãn bước hiện tại (các bước khác chỉ số), hoặc cho phép xuống dòng/`overflow-x-auto` |
| Low (L1) | `frontend/src/components/layout/StaffCodeBox.tsx:41` | Placeholder "Mở hồ sơ theo Mã CBVC — VD: CB001" bị cắt thành "…VD: C" ở mọi cỡ (ảnh 01–19 ở 1366/1024/683) | Xem thanh trên bất kỳ trang | Rút placeholder ("VD: CB001") hoặc tăng bề rộng; tên truy cập vẫn do `aria-label` |
| Low (L2) | `frontend/src/pages/employees/List.tsx` (bảng ở ≤ 683 px; ảnh `03-employees-683.png`) | Cột "Đơn vị / Khoa-phòng", "Chức vụ", "Loại NV" bị ép hẹp, chữ xuống 3–4 dòng; nên đặt `min-width` cột và cho cuộn ngang | `/employees` ở 683 px | Đặt `min-w` cho cột, cuộn ngang trong vùng bảng |
| Low (L3) | `frontend/src/utils/recentProfiles.ts`, `AuthProvider.tsx:58` (`clearSession`) | "Hồ sơ mở gần đây" lưu Mã + Họ tên trong `localStorage` (`hr.recentProfiles`), không xóa khi đăng xuất: người dùng kế tiếp trên máy dùng chung thấy danh sách này ở Tổng quan | Mở hồ sơ, đăng xuất, đăng nhập tài khoản khác, vào `/dashboard` | Xóa khóa khi đăng xuất/hết phiên, hoặc gắn theo `user.id` |
| Low (L4) | `frontend/src/pages/admin/system/SystemPage.tsx` (mục "Sao lưu", ảnh `17-system-1366.png`) | Tiêu đề "Sao lưu" và bảng nằm ngoài thẻ, lệch với "Trạng thái ghi"/"Chuyển đổi dữ liệu" đã thành thẻ | `/admin/system` | Đưa phần Sao lưu vào `Card` cho đồng bộ |
| Low (L5) | `/404` (`ErrorPages.tsx`, chữ "404" trang trí `text-primary-100`); `FileDropZone` / `/library` (`input[type=file]` `sr-only tabindex=-1`) | axe báo `color-contrast` (1,23:1, chữ `aria-hidden` trang trí) và `scrollable-region-focusable` (moderate, phần tử ẩn); `fieldset` bị `aria-allowed-role` (minor, 2 chỗ ở form hồ sơ) | Chạy axe ở các trang trên | Đánh dấu trang trí đúng cách / bỏ `role` thừa trên `fieldset`; không ảnh hưởng người dùng thực |

### Có sẵn trên `main` (KHÔNG do v2; đã xác nhận bằng worktree `origin/main`)

| Mức | Vị trí | Vấn đề | Ghi chú |
|-----|--------|--------|---------|
| High (có sẵn) | `frontend/src/pages/admin/position-standards/sourceItems.ts:18-28` (`rankedItemsOf` đọc `definition.catalogs`), tương tự tên chứng chỉ ở `ReviewPage.tsx` | Backend DM đã chuyển danh mục riêng sang `lookup_catalogs` (`GET /functions` trả `catalogs: []`), nhưng frontend vẫn đọc mục từ `definition.catalogs`: ô "Trình độ chuyên môn tối thiểu" ở Tiêu chuẩn chức vụ "Không có kết quả" (không đặt được tiêu chuẩn Trình độ), Rà soát hiện "Mục #294" thay tên chứng chỉ, `FieldModal` kiểu "Danh mục" bị backend từ chối (`CATALOG_TYPE_MOVED`) và tab "Danh mục" của chức năng không tạo được danh mục | Đã nêu ở mục DM-B "Info: giao diện cũ chưa đổi (P4)"; cần task DM-U01–U03 (UI-SPEC mục 20). Gây ra các kịch bản e2e hỏng: `smoke.spec.ts:49`, `planning.spec.ts:96`, và hệ quả `planning.spec.ts:144`, `:169`, `:195` (không có tiêu chuẩn Trình độ nên cả hai người đều "đạt"; tên chứng chỉ "Mục #…"). Không chặn nghiệm thu v2 nhưng chặn bộ e2e xanh |

### Hạn chế của đợt kiểm
- Ba kịch bản rà soát (`planning.spec.ts:144/169/195`) chưa kiểm được phần giao diện v2 của trang Rà soát/Tiêu chuẩn đến cùng do hỏng ở dữ liệu nền nêu trên; mới kiểm bằng ảnh chụp, RTL (462 test xanh) và axe (không lỗi riêng ở `/appointment/review`, `/admin/position-standards` ngoài M1). Cần chạy lại khi DM-U xong.
- Chưa kiểm thủ công Esc/focus trap/trả focus của Modal-Drawer bằng bàn phím trên trình duyệt (chỉ có RTL và axe).

### Kết luận: **FAIL** (còn 3 lỗi High: H1, H2, H3; backend không đổi, 462 test đơn vị xanh). Giao coder sửa H1–H3, nên kèm M1–M2; tester kiểm lại (lần kiểm 2/3).

---

### Làm mới giao diện v2 — lần kiểm 2/3 (sau commit 84e5421)

Người kiểm: tester, 2026-12-08. Số lần kiểm các lỗi H1, H2, H3, M1, M2, L1, L3: **2/3** (không lỗi nào chạm giới hạn, không có `BLOCKED-*.md`).

| Lệnh / kiểm tra | Kết quả |
|-----------------|---------|
| `cd frontend && npm run typecheck && npm run lint && npm test && npm run build` | sạch; 38 file / **465** test xanh (thêm 3 test RTL của H2, H3, L3); build OK (cảnh báo chunk 751 kB có từ trước) |
| `git diff origin/main...HEAD -- backend` | **rỗng** (0 tệp) |
| Quét axe-core (wcag2a/aa + best-practice; API giả, `vite preview` bản build mới) | Hồ sơ `/employees/1` 1366px: 0 lỗi. `/admin/lookups`, `/admin/position-standards` 1366px: 0 lỗi. `/import` 390px: 0 lỗi, không cuộn ngang. `/dashboard` 390/800/1024px (UserMenu): 0 lỗi (hết `button-name` critical). Form `/employees/new`, `/employees/:id/edit` (1366 và 390px): **hết** `aria-valid-attr-value` và `landmark-unique`; còn `aria-allowed-role` minor (2) và `scrollable-region-focusable` moderate (1 ở form sửa), đều thuộc L5 đã ghi, không ảnh hưởng người dùng |
| e2e `smoke.spec.ts:220` (bản sao tạm bỏ serial, dựng sẵn 2 hồ sơ NV001/NV002 bằng giao diện, thân kịch bản giữ nguyên, đã xóa, KHÔNG commit) | **ĐẠT** (`getByText('0912345678')` chỉ còn 1 phần tử). Chạy cả tệp smoke bỏ serial thì 7 kịch bản hỏng dây chuyền từ `:49` (lỗi có sẵn trên `main`, mục DM-U), không liên quan thay đổi lần này |

| Lỗi | Kết quả lần kiểm 2/3 | Bằng chứng |
|-----|----------------------|------------|
| H1 (điện thoại trùng ở ProfileHeader) | **ĐẠT** | Kịch bản :220 đạt; axe hồ sơ sạch |
| H2 (UserMenu thiếu tên truy cập) | **ĐẠT** | axe 390/800/1024px: 0 `button-name`; họ tên `sr-only` dưới xl |
| H3 (id FormSection có dấu cách) | **ĐẠT** | axe form mới/sửa: hết `aria-valid-attr-value`, `landmark-unique` |
| M1 (tương phản ink-500) | **ĐẠT** | Đổi sang `ink-600` (`LookupsPage`, `PositionStandardsPage`, `CriteriaSourcesPage`, `ItemModal`); tính tương phản 7,0:1 trên canvas và 6,78:1 trên primary-50 (axe trang với dữ liệu giả rỗng không có phần tử này nên xác nhận bằng tính toán + đọc mã) |
| M2 (Stepper bị cắt ở 390px) | **ĐẠT** | Ảnh chụp `/import` 390px: 3 bước vừa khung, chỉ hiện nhãn bước hiện tại |
| L1 (placeholder Mã CBVC bị cắt) | **ĐẠT** | Placeholder "VD: CB001" hiển thị đủ trên ảnh 390px |
| L3 (Hồ sơ mở gần đây còn sau đăng xuất) | **ĐẠT** | `AuthProvider.tsx` xóa khóa khi đăng xuất/hết phiên; test RTL mới trong `auth.test.tsx` xanh (chưa thử tay trên trình duyệt) |

Lỗi mới do commit 84e5421: **không có**. Còn lại như cũ, không chặn: L2, L4, L5 (Low), và lỗi có sẵn trên `main` (DM-U: `sourceItems.ts`, e2e `smoke:49`, `planning:96/144/169/195`).

### Kết luận (lần kiểm 2/3): **PASS** (không còn Critical/High; H1–H3, M1, M2, L1, L3 đều đạt; backend không đổi; 465 test xanh). Bộ e2e nguyên vẹn chỉ xanh sau khi làm xong DM-U01–U03.

## Tab khóa khi thêm mới

Phạm vi: `Tabs.tsx` (prop `onDisabledClick`), `Edit.tsx` (toast hướng dẫn), 2 test cập nhật (`Edit.test.tsx`, `planning.test.tsx`).

| Kiểm tra | Kết quả |
|----------|---------|
| `npx tsc --noEmit` | sạch |
| `npx vitest run` | 38 file / 465 test xanh (trước khi thêm test mới) |
| Test mới `Tabs.disabledClick.test.tsx` (3 test) | bấm tab khóa gọi `onDisabledClick`, không gọi `onChange`; ArrowRight từ A nhảy sang C (bỏ qua B khóa); không có prop thì `disabled` gốc |
| Chế độ sửa | `disabled` chỉ đặt khi `mode === 'create'` (`Edit.tsx:222,232`), nên sửa không bị ảnh hưởng |

Review: `handleKeyDown` vẫn lọc `enabled` nên bàn phím bỏ qua tab khóa; tab khóa `tabIndex=-1` (không vào bằng Tab), vẫn có `aria-disabled`. Không có Critical/High. Low: toast không có `aria-live` riêng cho người dùng đọc màn hình ngoài cơ chế sẵn có của Toast (chưa kiểm).

### Kết luận: **PASS**

## Giai đoạn A — Rà soát thông tin còn thiếu (DT-B01, DT-B02, DT-U01, DT-F01)

Phạm vi: `backend/src/modules/missing-info/*`, `db/dialect.ts` (`jsonHasValue`), `frontend/src/pages/missing-info/*`, `api/missingInfo.ts`, `router.tsx`, `Sidebar.tsx`, `employees/deepLink.ts`. Lần kiểm: 1/3 (mỗi bug đếm riêng, hiện mọi bug ở lần 1).

### Kết quả chạy
| Kiểm tra | Kết quả |
|----------|---------|
| `npm test -w backend` | 61 tệp / 925 test xanh |
| `npm test -w frontend` | 40 tệp / 485 test xanh |
| `npm run build` (frontend + backend `tsc`) | thành công (chỉ cảnh báo chunk > 500 kB có sẵn) |
| `npm run perf:missing-info -w backend` (seed:large 3.000 NV, 29.949 bản ghi) | p50 10 ms, p95 13 ms (≤ 500); xuất 3.000 dòng 461 ms (≤ 3 s): ĐẠT |
| Test QA mới `backend/tests/missing-info-qa.test.ts` | 3 xanh + 1 `it.fails` (L1) |

### Đối chiếu yêu cầu (DT-US1)
Hợp OR, mỗi người 1 dòng, `missing` đúng thứ tự chọn, `fn.`/`ff.`/`photo`, bản ghi xóa mềm không tính, nhân sự xóa mềm bị loại, `includeLeft`, lọc đơn vị/khoa/loại + `q`, sắp xếp, phân trang (kể cả trang vượt cuối), 400 theo khóa `fields`, 401, USER dùng được, xuất 2 sheet, chặn > 5.000: đều có test sẵn của coder và xanh. Route `/employees/missing-info` khai báo trước `/employees/:id` và có test. Đạt.

### Bảo mật
- SQL injection: `fields` chỉ chấp nhận khóa có trong bảng tra (khóa lạ → 400), `jsonHasValue` kiểm khóa JSON bằng regex, mọi giá trị khác là tham số ràng buộc; `q` qua `escapeLike` + tham số. Đã thử `emp.email'; DROP TABLE employees;--`, `ff.1 OR 1=1`, `' OR 1=1 --`, `%`, `_`, `\`, chuỗi 5.000 ký tự, `unitId=1;DROP`, `page=-5`, `pageSize=99999`, `fields[]=photo`: không có 500, bảng còn nguyên. Đạt.
- 401: cả 3 route dưới `requireAuth()`. Đạt.
- Chống công thức Excel: ô dữ liệu và sheet "Điều kiện" qua `safeCell`; riêng tiêu đề cột chưa (L1).
- Hiệu năng: không N+1 (2 truy vấn/trang; xuất chia lô 500); số liệu ở trên. Đạt.

### Lỗi
| Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa | Lần kiểm |
|-----|--------|--------|---------------|-----------|----------|
| Low (L1) | `backend/src/lib/excel.ts:42` (`addTableSheet`, `sheet.addRow([...headers])`), gọi từ `missing-info/export.ts:51` | Tiêu đề cột không qua `safeCell`. Nhãn chức năng/trường do ADMIN đặt, bắt đầu bằng `=` thì tiêu đề thành `=HYPERLINK(...) › Chưa có bản ghi`. ExcelJS ghi chuỗi (không phải công thức) nên Excel không tự chạy; rủi ro chỉ khi người dùng chuyển sang CSV. Là lỗi có sẵn của helper dùng chung, không riêng giai đoạn A | Test `missing-info-qa.test.ts` ("xuất: nhãn chức năng bắt đầu bằng =") đang đánh `it.fails` | Dùng `headers.map(safeCell)` trong `addTableSheet`; rồi đổi `it.fails` thành `it` | 1/3 — **Đã sửa (2026-12-09):** `addTableSheet` dùng `headers.map(safeCell)`; test `missing-info-qa` đổi `it.fails` thành `it`. |
| Medium (M1) | `FieldPicker.tsx:40` + `components/ui/MultiCombobox` | Chưa có chân popup "Xong / Đã chọn N/30", tiêu đề nhóm chưa dính đầu nhóm, chưa tìm theo tên nhóm, chưa có hint mục (UI-SPEC 21.5). Chức năng vẫn dùng được (tìm, chọn, giới hạn 30, "Bỏ chọn tất cả") | Mở hộp chọn trường | Mở rộng `MultiCombobox` (prop `footer`, `groupSticky`, `searchGroups`, `hint` mỗi mục) | 1/3 |
| Medium (M2) | `MissingInfoPage.tsx:176-318` | Chưa responsive < 640px: không có khối gập "Bộ lọc", bottom sheet; cột Mã CBVC chỉ `stickyFirstColumn` (UI-SPEC 21.9). Bảng cuộn ngang được, không hỏng chức năng | Thu cửa sổ còn 390px | Thêm khối gập bộ lọc + bố cục thẻ theo UI-SPEC 21.9 | 1/3 |
| Low (L2) | `MissingInfoPage.tsx:30-31,107` | Chip gập ở 4 chip với nút "+N trường khác" thay vì 8 chip + "Xem thêm N trường" của UI-SPEC; chấp nhận được, có `aria-expanded` | Chọn > 4 trường, 1 người thiếu hết | Đồng bộ UI-SPEC hoặc cập nhật UI-SPEC theo bản đang làm | 1/3 — **Giữ lại (2026-12-09):** 4 chip + "+N trường khác" vừa bảng hẹp, có `aria-expanded` và test; khác UI-SPEC 21 chỉ về số chip, không ảnh hưởng chức năng. |
| Low (L3) | `MissingInfoPage.tsx:121-128` | Khóa lạ trong URL bị tự bỏ kèm ghi chú, chưa có nút "Bỏ trường lỗi" cho 400 từ máy chủ (chỉ hiện thông báo). Hiếm gặp vì khóa lạ đã bị lọc phía client | Sửa `fields` trong URL thành khóa hợp lệ ở client nhưng đã bị ẩn ở máy chủ giữa chừng (race) | Thêm nút "Bỏ trường lỗi" theo UI-SPEC | 1/3 — **Giữ lại (2026-12-09):** chỉ xảy ra khi trường bị ẩn giữa chừng (race); hiện đã báo lỗi và tự bỏ khóa lạ, nút "Bỏ trường lỗi" không đáng thêm. |
| Low (L4) | `service.ts:79` | Sắp theo `search_text` (không phải họ tên không dấu thuần): chỉ lệch khi trùng họ tên; coder đã ghi chú | Hai người trùng họ tên khác bí danh | Chấp nhận hoặc thêm cột chuẩn hóa sau | 1/3 — **Giữ lại (2026-12-09):** thêm cột chuẩn hóa họ tên cần migration, chỉ lệch thứ tự khi trùng họ tên. |
| Low (L5) | `MissingInfoPage.tsx:53` | `includeLeft` đọc từ URL chỉ nhận `true` (không nhận `1`) trong khi API nhận `1/0/true/false`; đường dẫn gõ tay `includeLeft=1` bị bỏ qua | Mở `/employees/missing-info?fields=photo&includeLeft=1` | `['true','1'].includes(...)` | 1/3 — **Đã sửa (2026-12-09):** `includeLeft` nhận `true` và `1`. |

Các điểm đơn giản hóa so UI-SPEC (MultiCombobox chưa chân popup/gập chip, chưa responsive < 640px, chưa "Bỏ trường lỗi") đã ghi ở M1, M2, L2, L3: mức Medium/Low, không chặn. Chưa có e2e (thuộc DT-T01, đã ghi trong PLAN). Lưu ý đã biết: mục "Danh sách nhân sự" dùng `end` nên không sáng ở `/employees/:id` (đổi hành vi có chủ đích, Low, không ghi lỗi riêng).

Không có Critical/High. Không có bug nào chạm giới hạn 3 lần: không tạo `docs/BLOCKED-*.md`.

### Kết luận (lần kiểm 1/3): **PASS**


---

## Review backend Đào tạo, bồi dưỡng (DT-B03..DT-B10) — 2026-12-09

### Kết quả chạy
| Lệnh | Kết quả |
|------|---------|
| `npx tsc --noEmit` (backend) | Sạch |
| `npm test` (backend) | 72 tệp / 1055 test xanh + 1 expected fail sẵn có (L1 missing-info), 0 đỏ |
| Test QA mới `backend/tests/training-qa.test.ts` | 7 xanh |

Test QA gồm: USER PUT link-config 403, thiếu CSRF 403, chưa đăng nhập 401 (danh sách/xuất/link-config); `sort`/`q`/`typeItemId`/ngày/`pageSize`/`page` lạ không gây 500, injection không phá bảng; biên POST (cost sai kiểu/âm/thập phân/quá lớn, tên lớp trắng/quá dài, `linkData` sai kiểu, ngày không có thật, `employeeId`/`typeItemId` không tồn tại, id sai, thân JSON mảng/null); xuất Excel với tên lớp `=HYPERLINK(...)` và trường `+cmd|calc` (không ô nào thành công thức); sửa/xóa/thêm bản ghi liên kết qua API hồ sơ đều 409; PATCH lệch/thiếu `version`, đổi `employeeId`.

### Đối chiếu yêu cầu
| Task | Đánh giá |
|------|----------|
| DT-B03 migration 010, danh mục hệ thống thứ 16, dựng lại `import_jobs` | Đạt (13 test migration, `foreign_key_check` rỗng) |
| DT-B04 link-config, chặn xóa/đổi tên/đổi nguồn | Đạt (14 test; PUT ADMIN, GET mọi vai trò) |
| DT-B05 CRUD lớp + đồng bộ | Đạt (31 test + 7 test QA); mọi lỗi 400 theo khóa, version 409 |
| DT-B06 bảo vệ bản ghi liên kết, xóa/khôi phục/xóa vĩnh viễn | Đạt (16 test + QA); USER 403 xóa/khôi phục |
| DT-B07 danh sách/xuất/rà soát `tr.` | Đạt (13 test; p95 73 ms) |
| DT-B08 nhập Excel lớp | Đạt (18 test; 10.000 dòng kiểm tra 0,8 s, ghi 6,6 s) |
| DT-B09 chuyển dữ liệu cũ + dry-run | Đạt (10 test; so sánh JSON rà soát giống hệt trên seed:demo; seed:large 0,4 s) |
| DT-B10 seed + hiệu năng + hồi quy | Đạt, kèm 2 điểm cần quyết bên dưới |

### Bảo mật
- Phân quyền: PUT link-config `requireAdmin`; xóa/khôi phục/xóa vĩnh viễn lớp chỉ ADMIN (đã test 403 cho USER); thêm/sửa/xem/xuất/nhập Excel mở cho USER theo kế hoạch.
- CSRF: cả `/api/training`, `/api/training-courses`, `/api/employees/:id/training-courses` nằm dưới `requireCsrfHeader`; test thiếu header → 403.
- Injection: `sort` là enum ánh xạ sang chuỗi cố định; mọi giá trị khác là tham số ràng buộc; `q` qua `escapeLike`; không phát hiện lỗ hổng.
- Chống công thức Excel: ô dữ liệu xuất lớp qua `safeCell` (đã test); tiêu đề cột xuất lớp là hằng số nên không bị ảnh hưởng. Nhập Excel đọc kết quả đã tính của ô công thức, không ghi công thức vào DB. Lỗi L1 cũ (tiêu đề cột `addTableSheet` không qua `safeCell`) vẫn mở, không thuộc phạm vi phân hệ này nhưng nay ảnh hưởng thêm nhãn "Đào tạo › <loại hình>" của rà soát (do ADMIN đặt).
- Không thấy secret trong mã mới.

### Lỗi và điểm cần quyết
| Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa | Lần kiểm |
|-----|--------|--------|---------------|-----------|----------|
| Medium (Q1, cần quyết) | `backend/src/db/seed/planning-sample.ts:202-209` (`createWriter.write` chèn thẳng `function_records`), gọi từ `seed/demo.ts`, `seed/large.ts` | Quy hoạch mẫu vẫn ghi trực tiếp bản ghi Trình độ chuyên môn/LLCT/Chứng chỉ quản lý (chức năng do Đào tạo quản lý) mà không có lớp tương ứng. Dữ liệu demo/large mâu thuẫn quy tắc DT-US5 (bản ghi tồn tại không qua lớp) và rà soát `tr.<loại>` báo "chưa có lớp" cho người đã có văn bằng. Không ảnh hưởng dữ liệu thật hay migration. | `npm run seed:demo`, so `function_records` của 3 chức năng đích với `training_courses.linked_record_id` | Nên sửa (S): trong `planning-sample.ts` bỏ qua chức năng thuộc `managedFunctions` và nhờ `seedTrainingSample` sinh lớp mang đúng mức bằng/LLCT/chứng chỉ mà quy hoạch cần (hoặc gọi `createCourseInTx`). Nếu không sửa, phải ghi chú rõ "dữ liệu mẫu quy hoạch không đi qua lớp" ở ADMIN-GUIDE/seed | 1/3 |
| Medium (Q2, cần quyết) | `backend/src/db/migrations/010_training.ts:59-60`; cách tránh ở `modules/missing-info/service.ts` (điều kiện `tr`, `+c.type_item_id`) | Thiếu chỉ mục kép `training_courses(employee_id, type_item_id)` (lọc `deleted_at IS NULL`). Coder phải ép SQLite bỏ `ix_training_courses_type` bằng `+c.type_item_id` (lần đo đầu p95 263 ms, xuất 13,6 s). Đây là cách vá dựa vào bộ lập kế hoạch truy vấn, dễ hỏng khi đổi truy vấn khác (vd. `levelKeys`, `EXISTS` ở nơi khác); số liệu hiện tại (p95 13 ms) vẫn đạt | `EXPLAIN QUERY PLAN` truy vấn `tr.` trên `seed:large` nếu bỏ dấu `+` | Nên thêm: `CREATE INDEX ix_training_courses_employee_type ON training_courses(employee_id, type_item_id)` (thay `ix_training_courses_employee`, vì tiền tố trùng). Nếu 010 chưa phát hành cho khách thì sửa thẳng 010; nếu đã phát hành thì migration 011. Giữ `+` cũng được nhưng nên bỏ sau khi có index | 1/3 |
| Low (Q3) | `modules/training/list-query.ts` `levelKeysByType()` | Mỗi lần gọi danh sách/xuất chạy 3 lần `resolveTarget` (3-9 truy vấn nhỏ) kể cả khi trang rỗng; không N+1 theo số dòng nên chấp nhận được | Bật log SQL, gọi `GET /api/training-courses` | Lưu đệm theo yêu cầu hoặc bỏ qua khi `rows` rỗng | 1/3 — **Đã sửa (2026-12-09):** `toRows` thoát sớm khi trang rỗng (không chạy `levelKeysByType`). |
| Low (Q4) | `modules/records/service.ts` (chặn sửa bản ghi liên kết đặt sau kiểm tra 400, ghi nhận ở B06 điểm 8) | PATCH bản ghi liên kết với `data` thiếu trường bắt buộc trả 400 (VALIDATION_ERROR) thay vì 409 `RECORD_LINKED_TRAINING`; thông báo dẫn người dùng sửa dữ liệu thay vì sang lớp. Chặn vẫn đúng khi dữ liệu hợp lệ | PATCH `/api/employees/:id/records/:rid` với `data` thiếu `loai_bang` trên bản ghi liên kết | Cân nhắc kiểm tra liên kết trước validate khi giá trị khác (chấp nhận vì UI luôn gửi đủ) | 1/3 — **Đã sửa (2026-12-09):** `updateRecordInTx` bắt 400 do dữ liệu và kiểm tra liên kết trước (409 `RECORD_LINKED_TRAINING`); test thêm ở `training-guard.test.ts`. |
| Low (L1, cũ) | `backend/src/lib/excel.ts:42` | Xem mục missing-info phía trên, vẫn mở (`it.fails`) | — | — | 1/3 (giữ nguyên) — **Đã sửa (2026-12-09):** xem L1 của missing-info. |

Không có Critical/High. Không bug nào chạm giới hạn 3 lần: không tạo `docs/BLOCKED-*.md`. Phạm vi chưa kiểm: frontend (DT-F*), e2e (DT-T01), hiệu năng không đo lại (dựa số liệu coder, đã chạy lại bộ test 1055 xanh).

- **Q1 — Đã sửa:** `planning-sample.ts` bỏ qua chức năng thuộc `managedFunctions` (khi DB đã có 010); bản ghi trình độ/LLCT/chứng chỉ chỉ sinh qua lớp của `seedTrainingSample`.
- **Q2 — Đã sửa:** `010_training.ts` thay `ix_training_courses_employee` bằng `ix_training_courses_employee_type(employee_id, type_item_id)`; cập nhật test migration; bỏ `+c.type_item_id` ở missing-info (perf p95 15 ms, xuất 516 ms, đạt).

### Kết luận (lần kiểm 1/3): **PASS** (không Critical/High; 2 điểm Q1, Q2 cần Thuyen quyết)


---

# Review frontend Danh mục tùy biến (DM-F01..F08) — 2026-12-09

Phạm vi: 8 commit `0d3e2ca..7be48ef` (77 tệp, +5.641/-1.113) so với `origin/main`; đối chiếu `docs/PLAN-DANH-MUC.md` mục 7.3 + `docs/UI-SPEC.md` mục 19–20. Lần kiểm 1/3 (chưa có bug cũ nào để đếm lại).

## Kết quả chạy thật
| Lệnh | Kết quả |
|------|---------|
| `npm test` (frontend) | 47 file / 579 test xanh |
| `npx tsc --noEmit` (frontend) | sạch |
| `npx eslint .` | Ở thư mục gốc: lỗi "không tìm thấy eslint.config.*" (repo chỉ có cấu hình ở `frontend/`, không phải lỗi mới). Trong `frontend/`: sạch, 0 cảnh báo |
| `npm test -w backend` | 72 file / 1055 test xanh + 1 expected fail sẵn có (L1) |
| `npm run build` + `npx playwright test --trace off` (frontend) | build OK (chỉ cảnh báo chunk > 500 kB sẵn có); e2e 24/24 xanh (6 catalogs + 9 planning + 9 smoke) |

## Đối chiếu tiêu chí
- F01 route/menu/chuyển hướng `/admin/lookups?type=X` -> `?c=X` (có `encodeURIComponent`), nằm trong `RequireAdmin`: Đạt (USER -> 403 đã có test + e2e).
- F02 trang Danh mục, CRUD, ẩn/xóa bị chặn có "Nơi đang dùng", xung đột `version`: Đạt.
- F03 lọc phụ thuộc, tự bỏ chọn kèm chú thích, `lookup_attr` chỉ đọc không gửi lên: Đạt (12 test + e2e USER).
- F04 tab Trường/Biểu ghi, quy tắc M2 (giữ khóa cũ, không gửi `lookup_attr`): Đạt (36 test).
- F05 FieldModal, bỏ tab Danh mục riêng, panel Xem trước: Đạt, lệch nhỏ (xem L-3).
- F06 Nhập Excel danh mục (kiểm tra/xem trước/xác nhận/lịch sử): Đạt, lệch chữ thông báo (L-4).
- F07 nguồn tiêu chí/tiêu chuẩn từ danh mục, thẻ `CATALOG_UNIFY_V1`: Đạt.
- F08 ADMIN-GUIDE + e2e: Đạt; e2e bắt và sửa được lỗi thật (không tải lại bảng sau nhập Excel).

## Bảo mật
- XSS: `grep dangerouslySetInnerHTML|innerHTML` trong `pages/admin/catalogs`, `pages/import`, `features/dynamic`, `system/CatalogUnifySection.tsx`: không có. Mọi chuỗi từ API (tên danh mục/biểu ghi/nơi dùng) render qua JSX (tự thoát). Liên kết `to=` đều dùng `encodeURIComponent` (`LookupsRedirect.tsx:7`, `UsageDialog.tsx:53`, `CatalogUnifySection.tsx:86`). Không phát hiện lỗ hổng.
- Quyền: `/admin/catalogs`, `/admin/lookups` nằm trong `RequireAdmin` (`router.tsx:58-63`); tab Nhập Excel và nút Thêm/Sửa/Xóa chỉ ADMIN (`useIsAdmin`); quyền thật do backend (test 401/403 đã xanh). Các GET nguồn tiêu chí/cert-source/major-source mở cho mọi vai trò nên `useItemNames` ở trang Rà soát (USER dùng được) không gây 403.
- CSRF: client dùng chung `api/client.ts` (header `X-Requested-With`); không có `fetch` riêng mới. Đạt.
- Secret: không thấy.

## Regression
Không phát hiện. `lookups.test.tsx` cũ được chuyển/viết lại có chủ đích (các ca Đơn vị/Khoa phòng/Chức vụ giữ nguyên trong `catalogs.test.tsx`); e2e smoke/planning phải sửa theo hành vi mới (tên danh mục, văn bằng qua Đào tạo) đúng như ghi chú, tất cả xanh.

## Lỗi và điểm lệch
| Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa | Lần kiểm |
|-----|--------|--------|---------------|-----------|----------|
| Medium (M-1) | `pages/admin/catalogs/CatalogModal.tsx` (ghi nhận ở F02 (b)) | Nhấn Esc/bấm nền khi đã sửa dở không hỏi lại, mất dữ liệu nhập; UI-SPEC 20.4 yêu cầu `UnsavedChangesGuard`. `ItemModal` (Drawer) có guard nhưng `CatalogModal` thì không | Trang Danh mục > Thêm danh mục, gõ tên, nhấn Esc: modal đóng ngay, không hỏi | Hỏi xác nhận khi `isDirty` ở `onClose`/Esc của modal (dùng lại hộp xác nhận của Drawer) | 1/3. **Đã sửa** (DT-F08, 2026-12-09): `CatalogModal` hỏi "Bạn có thay đổi chưa lưu" khi Esc/Hủy/X lúc đã sửa dở; test RTL trong `CatalogsPage.test.tsx` |
| Low (L-1) | `pages/admin/catalogs/ItemsTab.tsx` (F04 (b)) | Mục `KHONG` vẫn cho Sửa, UI-SPEC 20.5 nói khóa Sửa/Ẩn/Xóa. Backend cho đổi tên nên không hỏng dữ liệu | Danh mục Chức vụ > mục Không: nút Sửa còn bật | Chấp nhận (ghi chú trong UI-SPEC) hoặc khóa nút Sửa | 1/3 — **Giữ lại (2026-12-09):** backend cho đổi tên mục `KHONG` an toàn (mã không đổi; ẩn/xóa/cấp bậc đã khóa) và hộp Sửa đã dựng riêng cho trường hợp này (có test); đã ghi quyết định vào UI-SPEC 20.5. |
| Low (L-2) | `frontend/e2e/catalogs.spec.ts` (F08 (a)) | E2E dùng CDNN là trường Danh mục ở chức năng, chưa có kịch bản thêm trường `xep_loai_luong` vào danh mục hệ thống Chức danh nghề nghiệp qua giao diện (ví dụ lương theo kế hoạch). Phần này chỉ có test backend + RTL | Đọc `catalogs.spec.ts:111` | Thêm 1 kịch bản e2e khi rảnh | 1/3 — **Giữ lại (2026-12-09):** kịch bản e2e thêm trường vào danh mục hệ thống tốn nhiều bước giao diện; đã có test backend + RTL, đủ bao phủ. |
| Low (L-3) | `FieldModal.tsx` / `CatalogFieldModal.tsx` (F05 (a), (b)) | Hai component riêng (UI-SPEC: một component); xem trước dùng danh sách thật thay vì 3 biểu ghi mẫu. Có trùng lặp nhưng đã tách phần soạn tùy chọn dùng chung | Đọc mã | Gộp khi bảo trì | 1/3 — **Giữ lại (2026-12-09):** gộp `FieldModal`/`CatalogFieldModal` là refactor lớn, rủi ro hồi quy cao hơn lợi ích; phần dùng chung đã tách. |
| Low (L-4) | `ImportResult`/`ImportOutcome` (F06 (a), (b), (e)) | 503 `IMPORT_IN_PROGRESS` và `IMPORT_ROLLED_BACK` dùng chữ chung, không đúng chữ UI-SPEC 20.8; chưa có test tiến trình "Đang sao lưu…" riêng cho danh mục | Nhập 2 phiên đồng thời / tiêm lỗi commit | Đổi chữ + Callout warn theo 20.8 | 1/3 — **Đã sửa (2026-12-09):** nhập danh mục dùng đúng chữ 20.8 cho 503 `IMPORT_IN_PROGRESS` (bước kiểm tra và commit, kèm [Thử lại]) và `IMPORT_ROLLED_BACK` (Callout danger, mã sao lưu, [Thử lại]); test cập nhật. Test tiến trình "Đang sao lưu…" riêng cho danh mục: giữ lại (dùng chung thành phần đã có test). |
| Low (L-5) | `docs/INSTALL-WINDOWS.md`, `docs/ADMIN-GUIDE.md` (F08 (c)) | Hướng dẫn khôi phục dẫn tới `INSTALL-WINDOWS.md` vẫn nhắc gói zip; CLAUDE.md (2026-12-09) đã bỏ đóng gói zip | Đọc tài liệu | Cập nhật `INSTALL-WINDOWS.md` sang `git pull` + cài lại + build | 1/3. **Đã sửa** (DT-F08, 2026-12-09): mục 3, 12.1, 17, 18, 19 bỏ phần zip/exe, dùng git |
| Low (L-6) | `repo root` | `npx eslint .` ở gốc không chạy (không có `eslint.config.*` gốc); lint chỉ chạy được trong `frontend/`, backend không có lint | Chạy lệnh ở gốc | Thêm cấu hình gốc hoặc ghi rõ lệnh `npm run lint -w frontend` | 1/3 — **Đã sửa (2026-12-09):** thêm `eslint.config.mjs` ở gốc (thay `frontend/eslint.config.js`), devDependency ESLint chuyển lên gốc; `npx eslint .` và `npm run lint` kiểm cả frontend, backend, scripts; sửa 14 lỗi lint backend (biến thừa, `any` có chú thích). |

## Đánh giá các điểm lệch coder đã nêu
- F02 (a),(c),(d); F03 (a)-(c); F04 (a),(c),(d),(e); F05 (c),(d); F06 (c),(d); F07 (a)-(d); F08 (b),(d): chấp nhận, không ảnh hưởng đúng đắn (đa số là việc đã bổ sung ở task sau, hoặc đổi nhỏ về cách triển khai). F07 (c) (`MGMT_CERT` không có thẻ cấu hình) khớp hành vi cũ.
- F02 (b) -> M-1 (Medium). F04 (b) -> L-1. F05 (a),(b) -> L-3. F06 (a),(b),(e) -> L-4. F08 (a) -> L-2. F08 (c) -> L-5.
- Không có điểm lệch nào ở mức Critical/High.

## Test thêm
Không thêm test mới: bộ test hiện có đã phủ các tiêu chí nghiệm thu (579 frontend, 1055 backend, 24 e2e) và không phát hiện bug tái hiện được cần test hồi quy. Gợi ý M-1: thêm 1 ca RTL "Esc khi form dirty hiện hộp xác nhận" khi coder sửa.

## Kết luận (lần kiểm 1/3): **PASS** (không Critical/High; 1 Medium M-1, 6 Low). Không bug nào chạm giới hạn 3 lần: không tạo `docs/BLOCKED-*.md`.


---

# Review frontend Đào tạo, bồi dưỡng + sidebar thu/bung (DT-T01) — 2026-12-09

Phạm vi: 9 commit `e4cba24..bc77887` so với `origin/main` (64 tệp, +5.023/-207): DT-B11 (`totalCost`), NAV-F01, DT-F02..F08, sửa M-1 và `INSTALL-WINDOWS.md`. Đối chiếu `docs/UI-SPEC.md` mục 22–24 và `docs/PLAN-DAO-TAO.md`. Lần kiểm 1/3 cho mọi mục mới (chưa có bug nào phải đếm lại, không tạo `docs/BLOCKED-*.md`).

## Kết quả chạy thật
| Lệnh | Kết quả |
|------|---------|
| `npm test` (frontend) | 55 tệp / 695 test xanh |
| `npx tsc --noEmit` (frontend và backend) | Sạch |
| `npx eslint .` (frontend) | Sạch (cả tệp e2e mới) |
| `npm test -w backend` | Chạy riêng: 72 tệp / 1056 test xanh + 1 expected fail sẵn có (L1 missing-info). Lần đầu chạy **song song** với test frontend: 1 đỏ (`import-training.test.ts:442`, xem QA-L2); chạy riêng tệp đó 18/18 xanh |
| `npm run build` + `npx playwright test --trace off` (frontend) | 33/33 e2e xanh (gồm `training.spec.ts` 7 bước, `missing-info.spec.ts`, `planning.spec.ts` đã đổi `addDegree` qua giao diện, `smoke.spec.ts`). Sau khi thêm QA: 38 test (33 + 5 mới) |
| Test QA mới `frontend/e2e/qa-training-nav.spec.ts` | 5 test: 4 xanh + 1 `test.fail` (bug QA-M1, đã xác nhận bằng bản sao đổi `test.fail` → `test`: lỗi đúng chỗ, Drawer không đóng) |

Test QA gồm: (1) sidebar trên Chromium thật: mặc định bung hết, thu nhóm Quy hoạch ẩn mục và nhớ sau `reload` (`hr.nav.collapsed = ["planning"]`), vào `/appointment/review` thì tự bung và link có `aria-current`; (2) thu nhóm đang chứa trang chỉ còn dòng sáng, Enter/Space bật tắt, "Thu gọn tất cả/Bung tất cả phân hệ" kèm vùng `status`, rail 72px vẫn có nút tiêu đề đúng tên; (3) USER: không có nút "Xóa lớp" ở danh sách và Drawer sửa, `/admin/training-links` → `/403`, POST/PUT/DELETE thiếu `X-Requested-With` → 403, USER PUT link-config / DELETE lớp → 403; (4) XSS: tên lớp `<img onerror>` và tên trường `<script>` hiện nguyên văn ở danh sách, tab hồ sơ, hộp xóa, không chạy script (`window.__xss` không đặt); (5) chức năng đích đang tắt (QA-M1).

## Đối chiếu yêu cầu (UI-SPEC 22–24, PLAN-DAO-TAO)
| Task | Đánh giá |
|------|----------|
| DT-B11 `totalCost` | Đạt: `SUM(cost)` cùng `conditions`/`FROM` với danh sách, không đổi theo trang, 0 khi rỗng (4 test). Giá trị truyền qua UI đúng ("không còn nhãn trang này") |
| NAV-F01 sidebar (mục 24) | Đạt: DOM `h2 > button` đúng, `aria-expanded`/`aria-controls`, `hidden` cho `li`, tự bung theo `pathname`, nhớ `localStorage`, parse JSON hỏng không ném lỗi, huy hiệu ngoài `h2`, rail 72px, nút thu/bung tất cả. Đã chạy e2e thật (coder chưa chạy được) — đạt |
| DT-F02 route/menu | Đạt: `/training` mọi vai trò, `/admin/training-links` trong `RequireAdmin` (USER → `/403`), phân hệ nằm giữa Nhân sự và Quy hoạch |
| DT-F03 danh sách | Đạt về chức năng: lọc/tìm/sắp xếp/phân trang trên URL (giá trị lạ bị bỏ qua, không lỗi), tổng kinh phí, xuất Excel, xóa 2 bước chỉ ADMIN. Lệch responsive: xem QA-L5 |
| DT-F04 form lớp | Đạt phần lớn: khối văn bằng động, G5 "Tự điền từ", `linkData.<key>` vào đúng ô, 409 `TRAINING_LINK_UNAVAILABLE`, `VersionConflictDialog`, cảnh báo chưa lưu. Lỗi QA-M1 (chức năng đích tắt) |
| DT-F05 tab hồ sơ + 3 tab chỉ xem | Đạt: dòng nhắc nguyên văn, ẩn Thêm/Sửa/Xóa ở dòng liên kết, "Mở lớp đào tạo", "Đính kèm tệp" (chỉ trường Tệp), dòng "Nhập tay" vẫn sửa/xóa được, tab đếm số lớp trước tab Quy hoạch. e2e `smoke.spec.ts` (USER không thấy "Thêm bản ghi") vẫn xanh |
| DT-F06 nhập Excel | Đạt: radio "Đào tạo, bồi dưỡng — <loại hình>", chức năng bị quản lý bị khóa kèm giải thích, lịch sử lọc "Đào tạo", `/import?target=training` |
| DT-F07 Liên kết đào tạo | Đạt: 3 thẻ, ánh xạ có lọc theo kiểu/trùng/trường mức, xác nhận "đồng bộ lại N bản ghi", 400 theo `fieldMap.<KEY>`, 409 `TRAINING_RESYNC_FAILED` (1 lớp hoặc mảng), hàng `TRAINING_FROM_RECORDS_V1` ở `/admin/system` |
| DT-F08 hướng dẫn + e2e | Đạt: `ADMIN-GUIDE.md` mục 14, e2e đúng kịch bản "Xong khi", `INSTALL-WINDOWS.md` chuyển sang git (L-5 đạt), M-1 đạt (test RTL + đọc mã: Esc/Hủy/X hỏi lại khi `dirty`) |

## Bảo mật
- Phân quyền ADMIN/USER: nút xóa chỉ render cho ADMIN ở danh sách, tab hồ sơ và chân Drawer (đã kiểm trên trình duyệt thật); phía máy chủ `requireAdmin` cho PUT link-config và xóa lớp, USER nhận 403 (đã gọi API trực tiếp, không dựa vào giao diện). `/admin/training-links` bọc `RequireAdmin`.
- CSRF: mọi ghi qua `apiFetch` kèm `X-Requested-With`; gọi thẳng thiếu header → 403 (POST lớp, PUT link-config của ADMIN).
- XSS: không có `dangerouslySetInnerHTML`/`innerHTML` trong mã mới; mọi chuỗi người dùng đi qua React text; `href` chỉ ghép id số (`/employees/${id}`, `/training?course=${id}`); `?course=`, `?type=`, `?sort=` được lọc (`positiveInt`, danh sách cho phép). Đã kiểm bằng payload thật (e2e mục 4).
- Excel: xuất lớp qua `safeCell` (đã review ở đợt backend). Không thấy secret trong mã mới.

## Regression
`Sidebar.test`, `auth.test` (số liên kết 16 → 18 ADMIN), `RecordTab.test`, `import.test`/`history.test`, `ConversionsCard.test`, `CatalogsPage.test`, toàn bộ e2e cũ đều xanh. `Danh sách nhân sự` dùng `end` nên không còn sáng ở `/employees/:id` (đã ghi từ DT-F01, chấp nhận).

## Lỗi và điểm lệch
| Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa | Lần kiểm |
|-----|--------|--------|---------------|-----------|----------|
| Medium (QA-M1) | `frontend/src/pages/training/linkTarget.ts:108-109` (`useFunctions().data.find`), `TrainingFormDrawer.tsx:158-215`, `pages/admin/training-links/TrainingLinksPage.tsx:140`; nguyên nhân: `GET /functions` mặc định bỏ chức năng `is_active=0`, trong khi backend cố ý nhận chức năng tắt (`allowInactiveFunction`, `training/sync.ts:113`) | Khi ADMIN tắt chức năng đích (vd "Trình độ chuyên môn"), khối văn bằng báo "Không tải được thông tin văn bằng.", nút Lưu vẫn bật và không gửi `linkData`; lớp "Đã hoàn thành" bị 400 `linkData.<khóa bắt buộc>` mà không có ô nào để nhập (chỉ hiện Callout chung). Bảng ánh xạ ở Liên kết đào tạo cũng chỉ còn "Không ánh xạ". Cách thoát duy nhất: bỏ chọn "Đã hoàn thành" (lớp không vào hồ sơ). Coder đã nêu (F04 lệch 3, F07 lệch 2) nhưng chưa xử lý | `PATCH /api/functions/<id Trình độ chuyên môn> {isActive:false}`, USER mở `/training?course=new&type=CHUYEN_MON`, chọn nhân sự, gõ Tên lớp, bấm Lưu: Drawer không đóng. Có sẵn trong `e2e/qa-training-nav.spec.ts` (`test.fail`) | Cách gọn: `link-config` trả kèm định nghĩa trường của chức năng đích (kể cả đang tắt), hoặc `GET /functions?includeInactive=true` cho khối này; khi nhận được lỗi thì tắt Lưu cho lớp đã hoàn thành kèm hướng dẫn. Khi sửa, đổi `test.fail` thành `test` | 1/3 — **Đã sửa (2026-12-09): `GET /training/link-config` trả thêm `targetDefinition` (định nghĩa chức năng đích, kể cả đang tắt; backend `link-config.ts`, test mới trong `training-link-config.test.ts`); `useLinkTarget` và `TrainingLinksPage` dùng trường này thay `GET /functions`. E2E đổi `test.fail` thành `test` (nay nhập Loại bằng + Chuyên ngành rồi lưu), xanh.** |
| Low (QA-L1) | `README.md:34-39`, `package.json` (script `release`, `release:exe`, `release:verify`), `scripts/build-release.mjs`, `build-exe.mjs`, `verify-release.mjs`, và tệp `release/hr-manager-0.1.0-win-x64.zip` (53 MB) vẫn được git theo dõi | Trái quy tắc CLAUDE.md (2026-12-09) "không đóng gói zip, không commit zip": README vẫn hướng dẫn `npm run release` tạo zip; zip cũ (chưa có phân hệ Đào tạo) còn nằm trong repo và kéo theo mỗi lần `git clone` | `git ls-files release`; đọc README.md mục lệnh | Quyết định của Thuyen: bỏ dòng README + script (hoặc ghi "ngừng dùng") và `git rm` zip cũ. Không commit thêm zip mới | 1/3 — **Đã sửa (2026-12-09):** `git rm` zip cũ và script `build-release/verify-release/build-exe`, thư mục `scripts/exe`, script `release*`, jszip gốc, ngoại lệ `.gitignore`; README/INSTALL-WINDOWS/PLAN/UI-SPEC sửa theo git pull. |
| Low (QA-L2) | `backend/tests/import-training.test.ts:440-442` (perf nhập 10.000 dòng, giới hạn ghi ≤ 10 s) | Test hiệu năng đỏ khi chạy song song với test khác trên cùng máy (lần đầu: 15,7 s); chạy riêng 18/18 xanh, chạy lại cả bộ riêng xanh. Gây đỏ giả khi Điều phối viên chạy 2 workspace cùng lúc | Chạy `npm test -w backend` đồng thời với `npm test` frontend | Chạy tuần tự trong CI/quy trình, hoặc tách các test `[perf]` ra cấu hình riêng/nới giới hạn bằng biến môi trường | 1/3 — **Đã sửa (2026-12-09):** giới hạn test hiệu năng nới gấp đôi mặc định (30 s / 20 s); `PERF_STRICT=1` đo đúng giới hạn gốc. |
| Low (QA-L3) | `components/layout/Sidebar.tsx:188` | Vùng `role="status"` chỉ được tạo cùng lúc với nội dung ("Đã thu gọn tất cả phân hệ"). Vùng live mới chèn kèm chữ thường không được trình đọc màn hình đọc ra; UI-SPEC 24.4 yêu cầu thông báo. Coder nêu nguyên nhân: vùng rỗng làm vỡ `getByRole('status')` ở test Tiêu chuẩn chức vụ | Bật NVDA/VoiceOver, bấm "Thu gọn tất cả phân hệ" | Luôn render vùng `role="status"` (có `aria-label`/`data-testid` riêng) và chỉ đổi nội dung; sửa selector test Tiêu chuẩn chức vụ cho cụ thể hơn | 1/3 — **Đã sửa: Sidebar luôn render `<p role="status" aria-label="Thông báo thanh bên">`; test Tiêu chuẩn chức vụ chọn banner theo nội dung.** |
| Low (QA-L4) | `components/layout/Sidebar.tsx:79` (`<ul hidden className="flex …">`) | Tailwind 3: `.flex` đè luật `[hidden]{display:none}` nên `ul` của phân hệ đang thu vẫn `display:flex` (đo trên Chromium: `display: flex`, cao 0 px, vì mọi `li` đã `hidden`). Không lỗi nhìn thấy nhưng mong manh: thêm padding dọc/`gap` sẽ để lại khoảng trống, và công cụ đọc màn hình có thể coi là danh sách rỗng | Thu nhóm Quy hoạch ở `/employees`, đọc `getComputedStyle('#nav-planning-list').display` | Bỏ `flex` khỏi `ul` khi `hidden` (vd `folded ? 'hidden' : 'flex'` dùng class, hoặc `[&[hidden]]:hidden`) | 1/3 — **Đã sửa: `ul` dùng class `hidden`/`flex` thay thuộc tính `hidden` (kèm test).** |
| Low (QA-L5) | `TrainingListPage.tsx:181` và `TrainingFilters.tsx` (UI-SPEC 22.10; F03 điểm 5, F01 điểm 3) | Responsive chưa đủ: 1024–1279 chỉ ẩn cột "Mức", chưa gộp "Liên kết hồ sơ" dưới "Hoàn thành"; < 640 chưa có khối gập "Bộ lọc (n)" và phân trang rút gọn; hiện vẫn dùng được nhờ cuộn ngang | Thu cửa sổ 390×844 ở `/training` | Làm tiếp ở đợt UI sau (P2), ghi vào FRONTEND-NOTES | 1/3 — **Đã sửa (2026-12-09):** `/training` dưới 640px có khối gập "Bộ lọc (n)" (ô tìm vẫn hiện), `Pagination` rút gọn "Trang x/y" (dùng chung), 1024–1279 ẩn cột "Liên kết hồ sơ" và xếp dưới "Hoàn thành"; test RTL + e2e cập nhật. |
| Low (QA-L6) | `TrainingFormDrawer.tsx:297-303` (F04 điểm 10; F05 điểm 1–2; F06 điểm 2–3; F07 điểm 1,5) | Các chỗ lệch nhỏ so với UI-SPEC chưa làm: ô Kinh phí chưa định dạng nghìn khi rời ô; toast tab bằng cấp là chữ chung; 409 phòng thủ `FUNCTION_MANAGED_BY_TRAINING`/`RECORD_LINKED_TRAINING` chưa có Callout riêng; `IMPORT_DEFINITION_CHANGED` chưa có nút "Kiểm tra lại với tệp khác"; nút Lưu ở Liên kết đào tạo chưa tắt theo `writeGate`; thông báo 23.4 (xóa trường đang ánh xạ, đổi tên "Chứng chỉ quản lý", đổi nguồn tiêu chí) chỉ hiện lỗi chung của máy chủ | Đọc mã / thử từng tình huống | Gom vào một task "DT-F09 hoàn thiện microcopy" nếu Thuyen muốn | 1/3 — **Đã sửa một phần, phần còn lại Giữ lại (2026-12-09):** đã làm: Kinh phí định dạng nghìn khi rời ô; 409 phòng thủ `FUNCTION_MANAGED_BY_TRAINING`/`RECORD_LINKED_TRAINING` có Callout riêng ở form bản ghi; nút "Kiểm tra lại với tệp khác" cho `IMPORT_DEFINITION_CHANGED`; nút Lưu ánh xạ tắt theo `writeGate`; thông báo 23.4 (xóa trường đang ánh xạ, đổi nguồn tiêu chí; đổi tên "Chứng chỉ quản lý" backend đã trả đúng câu). Giữ lại: toast tab bằng cấp (UI-SPEC không nêu chữ cụ thể, câu chung hiện tại đủ nghĩa). |
| Low (QA-L7) | `TrainingFormDrawer.tsx:282-291` | `Ctrl+S` gắn ở `document` nên vẫn gửi form lớp phía sau khi hộp "Bạn có thay đổi chưa lưu" hoặc hộp xóa đang mở. Hiếm, và máy chủ kiểm tra lại | Mở Drawer sửa, gõ, Esc (hộp xác nhận hiện), bấm Ctrl+S | Gắn `onKeyDown` vào Drawer/form thay vì `document` (như `Edit.tsx`) | 1/3 — **Đã sửa: bỏ nghe Ctrl+S khi hộp xác nhận đóng/xóa đang mở (kèm test).** |
| Low (QA-L8) | `api/training.ts:143` (`trainingKeys.linkConfig = ['training','link-config']` nằm ngoài `trainingKeys.all = ['training-courses']`) | Thêm/xóa lớp chỉ làm mới `training-courses`, không làm mới `link-config`, nên `linkedCount` ở trang Liên kết đào tạo và dòng "bản ghi cũng bị xóa" (lấy tên chức năng từ link-config) có thể cũ đến lần tải lại. Ảnh hưởng nhỏ: số trong hộp xác nhận "đồng bộ lại N bản ghi" có thể lệch | Thêm lớp, vào ngay `/admin/training-links` trong cùng phiên (nếu cache còn tươi) | Invalidate thêm `trainingKeys.linkConfig` sau lưu/xóa lớp | 1/3 — **Đã sửa: invalidate thêm `trainingKeys.linkConfig` sau lưu/xóa lớp (Drawer, danh sách, tab hồ sơ).** |

Không có Critical/High.

## Đánh giá các điểm lệch coder nêu trong PLAN-DAO-TAO.md
- **Chấp nhận được:** `TrainingFormDrawer` thay `TrainingFormModal` (đúng UI-SPEC 22.5); dựng khối văn bằng từ `GET /functions` + `fieldMap` thay vì `formFields` (đúng X3); form dùng state cục bộ thay react-hook-form; Drawer không đóng khi bấm nền (tránh mất dữ liệu); xóa lớp có nút ở chân Drawer; `managedBy`/`trainingCourseId` khai báo tùy chọn ở kiểu frontend; chính sách trùng dùng lại ô tích "Vẫn nhập dòng trùng"; `localStorage.clear()` ở `test/setup.ts`; "Danh sách nhân sự" dùng `end`.
- **Cần sửa:** chức năng đích đang tắt (QA-M1); vùng `status` của sidebar (QA-L3).
- **Hoãn được:** responsive (QA-L5), chữ toast/Callout 409 phòng thủ/nút Lưu theo `writeGate`/thông báo 23.4 (QA-L6).
- **Đã đạt khi kiểm:** M-1 (CatalogModal hỏi lại khi Esc/Hủy/X) và L-5 (INSTALL-WINDOWS bỏ zip). Phần còn sót của quy tắc bỏ zip: QA-L1.

## Test thêm
`frontend/e2e/qa-training-nav.spec.ts` (5 test, mô tả ở trên; tệp này nên giữ trong bộ e2e). Không sửa mã ứng dụng.

## Kết luận (lần kiểm 1/3): **PASS** (không Critical/High; 1 Medium QA-M1, 8 Low QA-L1..L8). Nên giao `coder` sửa QA-M1 (kèm QA-L3, QA-L4, QA-L7, QA-L8 vì sửa nhỏ); QA-L1 cần Thuyen quyết (xóa zip/script release hay giữ).


---
# Xử lý các lỗi Low còn mở — 2026-12-09

Đã ghi "Đã sửa"/"Giữ lại" cạnh từng mục ở các bảng phía trên (missing-info L1–L5, Đào tạo backend Q3/Q4/L1 cũ, DM-F L-1..L-6, DT-T01 QA-L1..L8, DM-B L1–L4, 3-L1/L2, 2B-L1..L3, CS-L1..L3). Các mục Low cũ hơn không nằm trong bảng trên được chốt như sau.

**Đã hết/đã sửa từ trước:** L-02, L-08 (mục 8); QH-F-L1, L2, L9; QH-BE-L1; L1, L3 của giao diện v2; L-03 (không có ESLint ở backend) nay đã **Đã sửa** bằng cấu hình ESLint ở gốc (xem DM-F L-6).

**Giữ lại (lý do):**
- L-01 (quét `LIKE` `inRecords=1` trên 30.000 bản ghi): cần FTS5/chỉ mục tìm kiếm, đổi kiến trúc tìm kiếm; ngoài ngưỡng đã biết, chưa ảnh hưởng thực tế.
- L-04 (kysely/exceljs có advisory): đã rà mã không dùng hàm bị ảnh hưởng; nâng phiên bản lớn có rủi ro hồi quy, theo dõi khi có bản vá tương thích.
- L-05 (tên bản sao lưu trước nhập), L-06 (khóa đăng nhập theo tên), L-07 (chép `uploads` đồng bộ, dọn phiên 24 giờ): đúng theo đặc tả hoặc chấp nhận ở vòng 2/3; không đổi.
- QH-BE-L2..L5 (múi giờ năm hiện tại, xóa chức vụ đang có quy hoạch, tải song song, biên năm nhuận), QH-F-L3..L8 (tạo chức vụ 2 request, toast, responsive trang quy hoạch/thư viện, sắp xếp cột cấp bậc, đồng bộ URL, trạng thái `missing`): sửa cần thay đổi nghiệp vụ/thiết kế lớn hoặc không có đường tái hiện thật; ghi nhận, chưa có người dùng bị ảnh hưởng.
- FE-4 (modal `inert`, axe thêm trang, tách chunk bằng `React.lazy`, `stringifyDetails`, tên trang): tách chunk và `inert` thay đổi toàn cục, rủi ro hồi quy lớn; mạng LAN nên chấp nhận.
- REL-B20-4..8 (các `.cmd`: nssm cạnh script, dấu nháy, đổi tên `-wal/-shm`, `lanIps` rỗng, UTF-8 không BOM): cần chạy thật trên Windows để kiểm chứng; không có máy Windows trong môi trường phát triển nên không sửa mù.
- UI-R L2, L4, L5 (bảng hẹp ở 683px, thẻ Sao lưu, axe trang 404/FileDropZone): thuần giao diện, không ảnh hưởng chức năng; để đợt làm mới giao diện sau.
- Q1/Q2 của Đào tạo backend: đã sửa từ trước (Medium, không thuộc đợt này).

**Kết quả kiểm sau khi sửa (Node 22, chạy tuần tự):** frontend `npm test` 55 tệp / 699 test xanh; `npx tsc --noEmit` và `npx eslint .` (ở cả gốc và `frontend/`) sạch; `npm test -w backend` 72 tệp / 1057 test xanh (không còn expected fail); `npm run build -w backend`, `npm run build` đạt; Playwright 38/38 xanh.


---
# Kiểm thử và review: bỏ đóng gói zip + sửa Low (commit 172c4fa, 347be4f) — 2026-12-09

Lần kiểm 1/3 cho các mục dưới đây. Không có bug nào bị kiểm quá 1 lần, không có `docs/BLOCKED-*.md`.

## Kết quả chạy thật (tuần tự, Node 22)
| Lệnh | Kết quả |
|---|---|
| frontend `npm test` | 55 tệp / 699 test xanh |
| frontend `npx tsc --noEmit` | sạch |
| frontend `npx eslint .` và gốc `npm run lint` | sạch (không lỗi, không cảnh báo) |
| `npm test -w backend` | 72 tệp / 1057 test xanh |
| `npm run build -w backend`, `npm run build` | đạt |
| `git archive HEAD` ra thư mục sạch, `npm ci --ignore-scripts && npm run build` | đạt (package-lock nhất quán, có `backend/dist/server.js`, `frontend/dist/index.html`) |
| frontend `npx playwright test --trace off` | 38/38 xanh |

## Đối chiếu yêu cầu
1. Tham chiếu hỏng: không còn `build-release|build-exe|verify-release|launcher.js|HUONG-DAN` ở mã/script/package.json. `scripts/windows/` còn `chay.cmd`, `cap-nhat.cmd`, `install/uninstall/restore/backup-now/nssm-install.cmd`; `_common.cmd` chỉ đổi thông báo. `jszip` còn ở backend (devDependency, dùng trong `backend/tests/import-helpers.ts`) nên đúng; khỏi gốc đã đúng. Phát hiện ở bảng dưới.
2. Sửa Low: Q4 (`records/service.ts:256-263`, bắt 400 rồi `assertRecordNotLinked` trước khi ném; bỏ qua khi `bypassTrainingGuard`; có test mới `training-guard.test.ts:64-67` trả 409 `RECORD_LINKED_TRAINING`) đúng. safeCell tiêu đề (`lib/excel.ts:42`) đúng; chỉ tác động khi tiêu đề bắt đầu bằng `= + - @`. `departmentIds .max(500)` (`position-standards/schemas.ts:43`) đúng. Responsive /training (`TrainingFilters.tsx` nút Bộ lọc `sm:hidden` + khối lọc ẩn/hiện; `TrainingListPage.tsx` ẩn cột liên kết ở dưới xl, hiện dưới cột Hoàn thành) có test; unit và E2E xanh, không regression. ESLint gốc (`eslint.config.mjs`) thay `frontend/eslint.config.js`, chạy được từ gốc và từ `frontend/`, backend nay được lint. `toRows` trả sớm khi rỗng, `definitionChangedMessage` cho danh mục: đúng.

## Lỗi và điểm lệch
| Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa |
|---|---|---|---|---|
| Medium | `scripts/windows/install.cmd:55`, `scripts/windows/service-install.js:5`, `uninstall.cmd:10` | `service-install.js` làm `require('node-windows')`, nhưng gói này trước đây chỉ được `build-release.mjs` chèn vào bản zip; không có trong `package.json`/`package-lock.json` nào (đã grep) và `node_modules/node-windows` không tồn tại sau `npm ci`. Cài bằng git rồi chạy `install.cmd` sẽ lỗi `MODULE_NOT_FOUND` và rơi vào nhánh "Cài service thất bại". Trước đây zip che lỗi này; nay bỏ zip thì thành hồi quy cho đường cài duy nhất (chưa chạy trên Windows thật, kết luận từ đọc mã và kiểm `node_modules`). | Thư mục sạch: `npm ci --ignore-scripts`; `ls node_modules/node-windows` (không có); `node scripts/windows/service-install.js` | Thêm `node-windows` vào `dependencies`/`optionalDependencies` của gốc rồi cập nhật lock; hoặc đổi `install.cmd` sang NSSM; hoặc ghi rõ trong hướng dẫn rằng cài service dùng `nssm-install.cmd` và dùng `chay.cmd`. Cần Thuyen chọn hướng. | **Đã sửa (2026-12-09)**: thêm `node-windows@1.0.0-beta.8` vào `dependencies` gốc + cập nhật lock.
| Low | `docs/INSTALL-WINDOWS.md:212, 228` | Còn nhắc "bản release". Mục 202-207 đã ghi chú là lịch sử, hai dòng này thì chưa. | `grep -n "bản release" docs/INSTALL-WINDOWS.md` | Đổi thành "bản cài từ git" hoặc đánh dấu lịch sử. | **Đã sửa (2026-12-09)**: bỏ nhắc bản release / gắn ghi chú "đã bỏ"; FRONTEND-NOTES, .gitignore cũng đã cập nhật.
| Low | `docs/FRONTEND-NOTES.md:32` | Nói ESLint chỉ cho `frontend/eslint.config.js` và backend chưa có ESLint; nay sai. | Mở dòng 32; `ls frontend/eslint.config.js` (không còn) | Cập nhật: cấu hình duy nhất ở `eslint.config.mjs` gốc, bao cả backend. |
| Low | `docs/PLAN.md:369,555,557`, `docs/PLAN-QUY-HOACH.md:479,671`, `docs/UI-SPEC.md:79-80,2453` | Còn hướng dẫn `npm run release`, `release:exe`, `build-release.mjs`, "đóng gói theo CLAUDE.md" (quy tắc đã bỏ). | `git grep -n "release:exe\|build-release" docs` | Gắn ghi chú "đã bỏ (2026-12-09)" hoặc xóa; nếu coi là lịch sử kế hoạch thì chấp nhận được. | **Đã sửa (2026-12-09)**: bỏ nhắc bản release / gắn ghi chú "đã bỏ"; FRONTEND-NOTES, .gitignore cũng đã cập nhật.
| Low | `.gitignore:6`, `eslint.config.mjs` ignores `release` | Thư mục `release/` không còn dùng. | Xem `.gitignore` | Có thể giữ để an toàn; dọn khi tiện. |

CLAUDE.md đã cập nhật đúng quy tắc mới, không còn nhắc zip theo kiểu bắt buộc.

## Kết luận (lần kiểm 1/3): **PASS** (không Critical/High). 1 Medium (node-windows thiếu khi cài từ git) cần coder hoặc Thuyen quyết; 4 Low là tài liệu.


---
# Excel đào tạo — backend (EX-B00..EX-B11) — 2026-12-18

Lần kiểm 1/3 cho mọi mục dưới đây. Chưa có bug nào bị kiểm quá 1 lần, không có `docs/BLOCKED-*.md`. Chỉ thêm test, không sửa mã tính năng.
Phạm vi: `backend/src/modules/training-reports/`, `training/`, `import/nhaptt-*`, migration 011, `docs/MAU-BNV-0208b.md` (mục 10 ưu tiên), `docs/ADMIN-GUIDE.md` mục 15. Frontend (EX-F*) ngoài phạm vi.

## Kết quả chạy thật (Node 22.23.5)
| Lệnh | Kết quả |
|---|---|
| `npm run typecheck -w backend` | sạch |
| `npx eslint .` (gốc, gồm backend và test mới) | sạch |
| `npx vitest run` (backend) | 83 tệp / 1163 test xanh (trước khi thêm test QA: 82 tệp / 1149) |
| `npm run perf:training-list` (3.000 nhân sự, 30.000 lớp, 13 kiểu lọc gồm 6 bộ lọc mới) | p50 51 ms, p95 96 ms (giới hạn 300 ms); xuất 2.015 ms (≤ 5.000) |
| `tests/perf/qa-reports.ts` (mới; 30.000 lớp, 3.000 lượt năm 2026, đã cấu hình để mọi lượt vào biểu) | bnv 42-51 ms; check 31; classes 35; lists 25/18; xuất bnv 84, check 147, classes 211, lists 216/85 ms (giới hạn 2.000 / 3.000 ms): ĐẠT |

Test thêm: `backend/tests/qa-excel-backend.test.ts` (14 test), `backend/tests/perf/qa-reports.ts`.

## Đối chiếu tiêu chí
| Mục | Kết luận | Bằng chứng |
|---|---|---|
| EX-US1 trường mới | Đạt | `training-fields.test.ts` (400 theo khóa, 200 không tăng version); bulk 201 + audit riêng từng lớp (test QA) |
| EX-US2 cấu hình | Đạt | `training-reports-config.test.ts` (200/400/403/409/503 + audit); USER PUT 403, chưa đăng nhập 401 (test QA) |
| EX-US3 bulk | Đạt | 0 hoặc 201 người, trùng id → 400; lỗi liên kết hồ sơ (`linkData.loai_bang`, `linkData.chuyen_nganh`) → 400 và không tạo lớp nào (test QA) |
| EX-US4 tra cứu | Đạt | `training-list-filters.test.ts`; p95 96 ms; tham số sai (`sort`, `typeItemId`, `costMin`, `scope`, `planned`) → 400 |
| EX-US5 THONG KE | Đạt theo mục 10.5 | QL+QH+VC+NLĐ cùng lớp: vcql 1, vcqh 1 (người QL không tính lại), vc 1, nld 1, total 4, turns 4, costVc 6.000.000 (test QA, tự tính) |
| EX-US6 danh sách | Đạt | `training-reports-lists.test.ts`; doctorCount đếm người duy nhất |
| EX-US7 kiểm tra | Đạt | `training-reports-check.test.ts` (mỗi lý do ≥ 1 test); sửa hồ sơ thì lý do biến mất |
| EX-US8 BNV | Đạt | 12 cột, 68 dòng, mã 01-68; 409 `TRAINING_REPORT_INCOMPLETE`; năm ngoài 2000-2100 → 400; ≤ 51 ms |
| EX-US9 NHAP TT | Đạt | `import-nhaptt.test.ts`: bỏ hậu tố, trùng tên liệt kê mã, mã ưu tiên, lỗi giữa chừng → `ROLLED_BACK` và hash DB không đổi, sao lưu (`backupId`), lịch sử "NHAP TT", 2.000 dòng ≤ 5 s |
| EX-US10 quyền | Đạt | 401 mọi endpoint; USER đọc/xuất/bulk được, PUT config 403 |
| "Xong khi" EX-B00..B11 | Đạt | Fixture, `bnv-expected.json`, migration, ADMIN-GUIDE 15 đều có; điểm lệch ở bảng dưới |

## Kiểm thủ công bằng test/script
- **BNV độc lập**: tự cộng tay từ `howToCompute` của `bnv-expected.json` 6 ô, đều khớp: "TS, CKII trong nước" `[2,1,0,0,1,0,0,0,1,1,0,0]`; "ThS, CKI trong nước" `[4,1,1,0,1,1,0,1,1,0,1,1]`; "dân tộc thiểu số trong nước" `[3,1,0,0,2,0,0,1,1,1,0,0]`; kinh phí đào tạo trong nước tổng 308,735 (NSNN 290 + khác 18,734567); đào tạo nước ngoài 240 = 215 + 25; bồi dưỡng trong nước kinh phí 108,5 = 107 + 1,5. Thêm kịch bản mới (3 viên chức + 1 NLĐ, năm 2031): "Bồi dưỡng trong nước" ra `[3,1,0,0,0,2,0,1,0,0,2,0]` đúng tay (tuổi 51, 60, 30; Q quản lý không vào hạng); dòng "Chức danh nghề nghiệp chuyên ngành" = 3; kinh phí tổng 7,5 triệu.
- **Quản lý ưu tiên hơn Quy hoạch (10.5)**: đúng, người vừa QL vừa QH chỉ vào vcql; NLĐ có chức vụ vẫn vào nld nên total > turns (đúng ý Excel).
- **CSRF**: thiếu `X-Requested-With` → POST bulk, POST tạo lớp, PUT config đều 403; GET vẫn 200.
- **Audit**: PUT config có audit `UPDATE trainingReportConfig` (before/after); bulk 2 người có 2 audit `CREATE trainingCourse`.
- **Tiêm công thức**: tên lớp, trường, ghi chú, họ tên bắt đầu bằng `=`, `+`, `-`, `@` ở 5 tệp xuất (danh sách lớp, thống kê lớp, kiểm tra, BD, CM) không còn ô công thức/đối tượng; "Người xuất" = `=1+1` được ghi `'=1+1`. Không có lỗi.
- **SQL injection**: `q`, `sort`, `typeItemId`, `costMin`, `scope`, `planned`, `draft`, `year` với `' OR 1=1 --`, `'; DROP TABLE ...`, `%`, `_`, `\`: `q` an toàn (200, tham số hóa + `ESCAPE`), các tham số còn lại bị zod chặn 400, không 500, bảng còn nguyên.
- **NHAP TT, 5 loại hình mới, migrate DB cũ**: `training-reports-migration.test.ts` dựng DB ở 010 có lớp cũ, migrate lên 011: 4 cột trống, 5 loại hình, cấu hình mặc định, chạy lần 2 không đổi, `foreign_key_check` rỗng, CHECK từ chối `scope='X'`, `cost_other=-1`; cài mới và seed lại không đổi.

## Lỗi và điểm lệch
Không có Critical/High.

| Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa |
|---|---|---|---|---|
| Medium (ĐÃ SỬA 2026-12-18: `configIncomplete`/`configReasons` ở bnv và check, xuất chính thức 409, test `qa-excel-backend`) | `training-reports/facts.ts:202` (`isCivilServant: rs.civilServants.has(...)`), `facts.ts:207` (`minority`), `bnv-service.ts:106` | Cấu hình chưa đủ không bị chặn mà ra biểu sai nhưng `status = OK`, xuất chính thức 200. (1) `civilServantTypeIds` rỗng (ADMIN bỏ chọn hết, hoặc DB không có loại nhân viên tên "Viên chức" nên mặc định rỗng) thì mọi lượt thành NLĐ: biểu toàn 0, không lý do thiếu. (2) `majorityEthnicityIds` rỗng thì mọi người có dân tộc đều là thiểu số, ô "dân tộc thiểu số" phình to, không cảnh báo. Chỉ `GET /config` có cờ `unconfigured`, biểu không dùng. | Test QA "Cấu hình trống": đặt `civilServantTypeIds: []` rồi `GET /bnv?year=2031` được `status OK`, `blockingCount 0`, "I. Bồi dưỡng trong nước" = 0, `GET /bnv/export` 200 (không `draft`). Với `seed:large` (không có loại "Viên chức") `perf` ban đầu cũng ra biểu toàn 0, `OK`. | Khi `civilServantTypeIds` hoặc `majorityEthnicityIds` rỗng: đặt `status = INCOMPLETE`, thêm lý do/cảnh báo cấp báo cáo "Chưa cấu hình loại nhân viên viên chức / dân tộc đa số" (dùng sẵn `unconfigured`), chặn xuất chính thức; thêm test. |
| Medium (ĐÃ SỬA 2026-12-18: PUT 400 với `ANQP_1`, cấu hình cũ coi là chưa xếp nhóm và bị chặn, ADMIN-GUIDE 15.1/15.2/15.4 sửa) | `constants.ts:4` (`REPORT_GROUPS` có `ANQP_1`), `config.ts:110`, `bnv-0208b.ts` (`bd_anqp_1` luôn `false`) | ADMIN lưu được loại hình vào nhóm `ANQP_1`. Lượt đó được đếm ở "Bồi dưỡng trong nước" (`isCourse`) nhưng không vào dòng con nào và không có lý do chặn; `balance` lệch, trong khi ADMIN-GUIDE 15.4 viết "Đủ dữ liệu thì luôn khớp" và 15.1 nhắc "ANQP đối tượng 1–4". Quyết định 10.3 nói dòng ĐT1 luôn 0, nên chọn nhóm này là cấu hình sai chứ không phải dữ liệu thiếu. | Test QA "ANQP_1": xếp "ANQP đối tượng 2" vào `ANQP_1` qua `PUT /config` (200). Phép `PARENT_CHILDREN` của "I. Bồi dưỡng trong nước" từ `ok` thành lệch 1; lượt không bị chặn. | Bỏ `ANQP_1` khỏi giá trị PUT cho phép (400), hoặc coi là lý do thiếu "nhóm không có dòng biểu"; sửa câu "luôn khớp" ở ADMIN-GUIDE. |
| Low | `bnv-service.ts:106`, `check.ts` (điểm lệch a) | `blockingCount` tính cả NLĐ thiếu phạm vi/nhóm loại hình. NLĐ không vào ô nào của biểu, nhưng biểu thành `INCOMPLETE` và xuất chính thức bị chặn (409). Có chủ ý (MAU 11.5, EX-US7) nên không phải lỗi. | Test QA: thêm lượt NLĐ `scope = null` năm 2031: `status INCOMPLETE`, `blockingCount 1`, ô biểu không đổi, `bnv/export` 409. | Ý kiến: chấp nhận được vì buộc dữ liệu đồng nhất, nhưng gây khó chịu vì phải sửa dữ liệu không ảnh hưởng biểu. Nên tách hai số: `blockingCount` (ảnh hưởng ô, chỉ viên chức) và `otherMissingCount` (NLĐ); chặn xuất chính thức theo số đầu, số sau chỉ cảnh báo. Nếu giữ, thêm chú thích ở màn hình "không ảnh hưởng ô nào". |
| Low (ĐÃ SỬA 2026-12-18: đủ dữ liệu thì bỏ qua `draft`) | `bnv-export.ts:86` | (b) `draft=1` khi đủ dữ liệu: tên tệp `-NHAP` nhưng không có dòng đỏ, sheet "Điều kiện" ghi "Chính thức". Mâu thuẫn nhẹ. | Test QA: `GET /bnv/export?year=2031&draft=1` (đủ dữ liệu) trả `...-2031-NHAP.xlsx`, A1 không có "BẢN NHÁP". | Ý kiến: hành vi hợp lý (không in "còn 0 lượt thiếu"), nhưng nên khi `status = OK` bỏ qua `draft` và đặt tên chính thức, hoặc vẫn ghi dòng "BẢN NHÁP" để khớp tên tệp. Chọn một. |
| Low (ĐÃ SỬA 2026-12-18: thêm cột "Số lượt", tiêu đề "Kinh phí NSNN viên chức (đồng)") | `classes.ts:63` (`total`), `classes-export.ts:7` | (c) `total` có thể lớn hơn số lượt thực (NLĐ có chức vụ tính cả vcql lẫn nld). Đúng như Excel và có ghi chú dưới bảng, nhưng tệp xuất không có cột `turns` nên người đọc không biết số thực. Cột "Tổng kinh phí viên chức (đồng)" chỉ gồm NSNN, không gồm nguồn khác. | Test QA: NLĐ có chức vụ trong lớp 2032: `vcql 1, nld 1, total 2, turns 1`. | Ý kiến: giữ theo Excel là hợp lý với quyết định 10.5; thêm cột "Số lượt" vào tệp xuất và giao diện (đã có sẵn `turns`), đổi tiêu đề kinh phí thành "Kinh phí NSNN viên chức (đồng)". |
| Low | `import/nhaptt-importer.ts:237` (`type.code !== 'CHUYEN_MON'`) | NHAP TT chỉ điền/gợi ý trình độ cho lớp Chuyên môn. Lớp Lý luận chính trị nhập với `completed=false` và không có cấp, nên mọi lớp LLCT bị báo thiếu ("Thiếu trình độ lý luận chính trị") cho đến khi sửa tay từng lớp. Đúng EX-US9 nhưng tốn công. | Fixture `nhap-tt-mau.xlsx`, lớp "Cao cấp lý luận chính trị" (GIA002): `completed = 0`, `link_data` rỗng. | Gợi ý cấp từ tên lớp ("cao cấp/trung cấp/sơ cấp") giống đã làm với bằng, đánh dấu "suy từ tên lớp". |
| Low | `facts.ts:117-120` (`foreignDurationOf`) | Nhóm thời gian dùng tháng lịch: 31/01 → 28/02 (28 ngày) vẫn là "1-12 tháng". Có chủ ý và có test ranh giới. | `foreignDurationOf('2026-01-31','2026-02-28')` = `FROM_1_TO_12_MONTHS`. | Chấp nhận; chỉ ghi vào ADMIN-GUIDE 15.1 nếu muốn. |

## Ý kiến về 3 điểm lệch Thuyen nêu
- (a) Đồng ý là điểm lệch nhưng không phải lỗi; xem dòng Low "blockingCount". Khuyến nghị tách số lượt ảnh hưởng ô và số lượt chỉ cần đồng nhất dữ liệu.
- (b) Nên làm nhất quán giữa tên tệp và nội dung; xem dòng Low "draft=1".
- (c) Giữ `total` theo Excel nhưng hiển thị thêm số lượt thực; xem dòng Low "total".

## Kết luận (lần kiểm 1/3): **PASS** — không còn Critical/High. 2 Medium (cấu hình trống/`ANQP_1` ra biểu "OK" sai) và 5 Low đề nghị coder xử lý trước khi nghiệm thu số liệu EX-T01 với dữ liệu thật; EX-T01 (so với biểu Excel thật bằng LibreOffice) chưa làm được vì không có tệp Excel gốc và LibreOffice trong môi trường, nên số liệu mới được đối chiếu với `bnv-expected.json` và tính tay độc lập ở trên.

---

# EX-F — Frontend Excel đào tạo (EX-F01..EX-F09, 9 commit ee3fc69..89cc4ab) — 2026-12-18

Lần kiểm 1/3 cho mọi mục dưới đây. Không có bug nào bị kiểm quá 1 lần, không có `docs/BLOCKED-*.md`. Chỉ thêm test, không sửa mã tính năng.
Phạm vi: `frontend/src/api/training*.ts`, `pages/training/*`, `pages/training-reports/*`, `pages/admin/training-report-config/*`, `pages/import/*` (NHAP TT), `router.tsx`, `navConfig.ts`; đối chiếu UI-SPEC §25–§26, `PLAN-EXCEL-DAO-TAO.md` (EX-F), API backend thật (`backend/src/modules/training-reports`, `training`, `import/nhaptt-*`).

## Kết quả chạy thật
| Lệnh (thư mục `frontend`) | Kết quả |
|---|---|
| `tsc --noEmit -p tsconfig.json` | sạch |
| `eslint` (cả gốc và tệp test mới) | sạch |
| `vitest run` | 60 tệp / 798 test xanh (trước khi thêm test QA); thêm `qaEdge.test.tsx` 16 test xanh |
| `vite build` | thành công (chỉ cảnh báo chunk > 500 kB, có từ trước) |

Test thêm: `frontend/src/pages/training-reports/qaEdge.test.tsx` (năm URL ở biên 1999/2000/2100/2101/chữ/chèn SQL; `parseHeadcount` biên 0 / 1.000.000 / 1.000.001 / âm / thập phân; `splitDegree`, `nhapTtMismatchMessage`, `fixOf` với chuỗi XSS, `groupByReason` rỗng, `lockReason` USER/ADMIN).

## Đối chiếu tiêu chí "Xong khi"
| Task | Kết luận | Bằng chứng |
|---|---|---|
| F01 API client/kiểu | Đạt | Kiểu `trainingReports.ts` khớp interface backend (`ClassRow`, `ListRow`, `BoiDuongList`, `CheckResult`, `BnvReport` kèm `configIncomplete/configReasons`); `ReportGroup` đúng không có `ANQP_1` (backend đã chặn PUT) |
| F02 form lớp | Đạt | test `TrainingFormDrawer.test.tsx` (ẩn/hiện nội dung nước ngoài, 400 vào đúng ô, mặc định Trong nước) |
| F03 nhiều người | Đạt | Khóa lỗi `employeeIds.<i>` khớp backend `service.ts:224-240`; thông báo "Chưa tạo lớp nào. Người thứ i (…)"; N ≥ 10 hỏi xác nhận (E1) |
| F04 bộ lọc | Đạt | lên URL, chip xóa được, xuất theo bộ lọc (test `TrainingListPage.test.tsx`) |
| F05 thống kê theo lớp | Đạt | dòng tổng lấy `totals` máy chủ; có cột "Số lượt" (xl) và chú thích Tổng ≠ Số lượt; rỗng/lỗi/xuất có test |
| F06 báo cáo năm | Đạt | INCOMPLETE khóa "Xuất chính thức" kèm lý do (`aria-disabled` + `aria-describedby`, không gọi API), "Xuất bản nháp" dùng được; đủ dữ liệu ẩn nháp (R1, khớp backend bỏ qua `draft`); 409 `TRAINING_REPORT_INCOMPLETE` hiện Callout và làm mới; lý do ở lớp → "Mở lớp" (Drawer tại chỗ), lý do ở hồ sơ → "Mở hồ sơ" |
| F07 cấu hình ADMIN | Đạt | USER → `/403` (`RequireAdmin`), không có mục menu (test `Sidebar.test.tsx`); 409 `VERSION_CONFLICT` → hộp tải lại; 400 ánh xạ `titles.<i>.…`; cổng ghi đóng thì Lưu `aria-disabled` |
| F08 NHAP TT | Đạt (có Low) | radio mới, không có "Tải biểu mẫu", cột "Khớp với", nhãn "suy từ tên lớp", trùng tên liệt kê Mã CBVC (chuỗi backend nguyên văn), commit đi qua luồng cũ |
| F09 menu/router | Đạt | 3 mục phân hệ Đào tạo (`end` cho mục cha, đã sửa X12), 1 mục Quản trị chỉ ADMIN; `/training/classes`, `/training/reports` mở được cho USER |

## Quyền và bảo mật
- Route `/admin/training-report-config` nằm trong nhóm `RequireAdmin`; USER → `/403`; menu không render với USER. Máy chủ vẫn là chốt chặn thật: `PUT /config` có `requireAdmin` (đã có test backend 403). Trang báo cáo và nhập NHAP TT mở cho mọi vai trò, đúng §26.1.
- Không có `dangerouslySetInnerHTML`. Mọi chuỗi từ máy chủ (tên lớp, lý do, Mã CBVC, `matched`) hiển thị qua JSX nên React tự thoát; Mã CBVC đưa vào URL đều qua `encodeURIComponent` (`CheckTab.tsx:189`, `ListsTab.tsx:46`, `NhapTtPreview.tsx:60`, `ClassStatsPage.tsx:177`). Liên kết `target="_blank"` đều có `rel="noopener"`.
- Lý do kiểm tra lạ (kể cả chuỗi HTML) rơi vào `UNKNOWN_REASON_FIX` (hiện cả hai nút) và được hiển thị như văn bản (test QA).
- Cổng ghi (`writeGate`) và CSRF: tiêu đề `X-Requested-With` do `apiFetch` chung đã gắn; trang cấu hình xử lý `isGateError`.

## Ý kiến về các điểm lệch coder báo
| Điểm lệch | Kết luận |
|---|---|
| X12–X18 (đặc tả §26.11 chủ động chấp nhận: `end` ở menu, trạng thái `OK/INCOMPLETE`, lý do dạng chuỗi, lookup cho loại nhân viên/dân tộc, hiển thị 0, không có nút hoàn tác, "Tổng kinh phí NSNN") | Chấp nhận được, không phải bug. `check` trả lý do dạng chuỗi nên UI so khớp nguyên văn; rủi ro "dễ vỡ khi backend đổi chữ" đã được giảm bằng `reasonFixes.test.ts` (đối chiếu `REASON`/`WARNING` của `facts.ts`, 14 lý do không trùng id, đã kiểm). Lý do lạ có phương án dự phòng |
| NHAP TT thiếu `fullName` | Là điểm lệch thật so với §26.6 nhưng mức Low; xem EXF-L1 (gốc ở backend) |
| Không có hoàn tác (R7) | Chấp nhận: §26.6/R7/X17 mặc định "không"; UI có ghi chú `restore.cmd` và mã sao lưu, và hộp Callout khi tự hoàn tác. Chỉ là "thiếu tính năng" so với mô tả nhiệm vụ gốc; nếu Thuyen muốn thì cần task backend riêng |
| Chưa làm E3 (dán danh sách Mã CBVC) | Chấp nhận: §25.9 ghi "Chưa làm (P2)" |
| Chưa làm E5 (giữ danh sách chọn khi hết phiên 401, `sessionStorage` 10 phút) | Chấp nhận: spec ghi "khuyến nghị; bỏ được". Low, xem EXF-L2 |

## Lỗi và điểm lệch
Không có Critical/High. Không có Medium.

| Mức | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa |
|---|---|---|---|---|
| Low (EXF-L1) | `pages/import/NhapTtPreview.tsx:80` (`fileNameOf`); gốc ở `backend/src/modules/import/nhaptt-importer.ts` (`shown`, dòng 275-280: không gán `shown.fullName` cho dòng hợp lệ) | Cột "Họ và tên trong tệp" hiện "—" ở mọi dòng hợp lệ (chỉ có giá trị khi dòng lỗi ở ô họ tên). Người dùng không đối chiếu được tên có hậu tố "-1980" với "Khớp với". Cột "Khớp với" vẫn có tên theo hồ sơ nên không mất thông tin quyết định | Nhập tệp NHAP TT có dòng khớp theo họ tên, xem trước: cột 2 là "—" | Backend: gán `shown.fullName = text` ở `matchPerson` trước khi return. Frontend đã sẵn sàng nhận `values.fullName`, không cần sửa |
| Low (EXF-L2) | `pages/training/TrainingFormDrawer.tsx` / `EmployeePicker.tsx` | Danh sách nhiều người đã chọn không được giữ khi phiên hết hạn (E5 khuyến nghị) nên 401 giữa chừng làm mất danh sách đã chọn (tối đa 200 người) | Chọn 30 người, để phiên hết hạn, bấm Lưu | Lưu `employeeIds` vào `sessionStorage` 10 phút như spec, hoặc ghi nhận bỏ E5 vào PLAN |
| Low (EXF-L3) | `components/ui/VersionConflictDialog.tsx`, `TrainingReportConfigPage.tsx` | Nút "Giữ nội dung đang nhập" khác nhãn spec "Ở lại để xem lại" (coder đã ghi chú). Không ảnh hưởng chức năng | Gây 409 khi lưu cấu hình | Giữ như hiện tại, sửa UI-SPEC cho khớp |
| Low (EXF-L4) | `pages/training-reports/YearReportPage.tsx`; `TrainingReportConfigPage` (ghi chú coder) | Chưa kiểm được thực tế 3 mục UI phụ thuộc bố cục: bảng BNV 12 cột ở 1280 px không tràn, dòng lệch cân đối, bảng cấu hình ở < 1024 px không tách Select. jsdom không đo layout, QA cũng không có trình duyệt trong môi trường này | Mở `/training/reports` ở 1280 px và `/admin/training-report-config` ở 900 px | Chạy thử bằng Playwright (`npm run test:e2e`) hoặc duyệt mắt trước khi nghiệm thu; chưa chặn |
| Low (EXF-L5) | `pages/training-reports/YearReportPage.tsx:50` | Số lượt thiếu hiện dạng "Kiểm tra dữ liệu (n)" trong nhãn tab thay vì `Badge` (Tabs chưa hỗ trợ). Đọc màn hình ổn; chỉ lệch thẩm mỹ so với spec | Năm có lượt thiếu | Chấp nhận, hoặc thêm `badge` vào `Tabs` sau |

axe (`jest-axe`) đã chạy trong test của F05–F08 cho các tab chính, không có vi phạm; `color-contrast` bị tắt trong jsdom (như toàn dự án), chưa kiểm tương phản thật.

## Kết luận (lần kiểm 1/3): **PASS** — không còn Critical/High/Medium; 5 Low (EXF-L1..L5), không bug nào cần kiểm lần 2. Đề nghị coder xử lý EXF-L1 (sửa nhỏ ở backend) khi tiện; EXF-L4 nên được người dùng duyệt mắt ở 1280 px trước nghiệm thu.
