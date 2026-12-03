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
