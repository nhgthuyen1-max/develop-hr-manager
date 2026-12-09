# Hướng dẫn cài đặt HR Manager trên Windows

Dành cho người làm IT. Hệ thống chạy trong mạng LAN, **một máy chủ Windows** chạy dịch vụ "HR Manager"; người dùng mở trình duyệt vào `http://<IP-máy-chủ>:<cổng>`. Dữ liệu nằm trong một tệp SQLite (`hr.db`) cùng thư mục tệp đính kèm, không cần cài máy chủ cơ sở dữ liệu.

> **Quan trọng — phiên bản Node.js:** kế hoạch ban đầu ghi Node 20; Thuyen đã chốt Node 22 (2026-12-03) vì `better-sqlite3` 13.2.0 (thư viện CSDL) **bị crash (SIGSEGV) trên Node 20.20.2** và khai báo cần Node >= 22. Vì vậy hệ thống yêu cầu **Node.js 22 LTS trở lên**; `install.cmd` từ chối chạy trên bản thấp hơn. Xem mục [Đã kiểm thử](#17-đã-kiểm-thử).

## 1. Yêu cầu máy chủ

| Hạng mục | Yêu cầu |
|----------|---------|
| Hệ điều hành | Windows 10/11 hoặc Windows Server 2016 trở lên, 64-bit |
| CPU / RAM | 2 nhân, 4 GB RAM là đủ cho ~30 người dùng đồng thời |
| Ổ đĩa | Thư mục cài đặt (mã nguồn + `node_modules` + bản build) vài trăm MB. Dữ liệu: dự phòng tối thiểu **2 × kích thước `hr.db`** trống (sao lưu trước nhập Excel + bản khôi phục), cộng dung lượng tệp đính kèm và các bản sao lưu hằng ngày (giữ 30 bản) |
| Node.js | **22 LTS trở lên, 64-bit** (bản `.msi` từ nodejs.org) |
| Mạng | IP tĩnh hoặc DHCP giữ chỗ cho máy chủ; máy khách cùng LAN truy cập được cổng đã chọn |
| Quyền | Tài khoản Administrator để cài service và rule tường lửa |
| Internet | **Cần** khi cài và khi cập nhật (git lấy mã, `npm ci` tải gói). Lúc chạy hằng ngày không cần |

## 2. Cài Node.js offline

1. Trên máy có Internet, tải `node-v22.x.x-x64.msi` từ https://nodejs.org (mục Previous Releases nếu cần đúng bản 22) và chép sang máy chủ bằng USB.
2. Chạy tệp `.msi`, để mặc định (có tùy chọn "Add to PATH"). Không cần "Tools for Native Modules".
3. Mở **Command Prompt mới** và kiểm tra: `node -v` phải in `v22.x.x` hoặc cao hơn.

## 3. Lấy mã nguồn bằng git

Không còn đóng gói tệp zip (quy tắc từ 2026-12-09). Cài mới và cập nhật đều lấy mã từ git; các bước chi tiết ở [mục 19](#19-cài-và-cập-nhật-từ-git).

1. Cài **Git for Windows** và Node.js 22 (mục 2), mở PowerShell mới.
2. Chọn thư mục **không chứa dấu cách hoặc ký tự đặc biệt**, ví dụ `C:\HRManager` (tránh `Program Files`, vì phần mềm ghi `.env`, `data`, `daemon` vào thư mục này).
3. `git clone <địa chỉ repo> C:\HRManager`, rồi trong thư mục đó chạy `npm ci --ignore-scripts` và `npm run build`. Sau khi build phải có `C:\HRManager\backend\dist\server.js`.
4. Thư mục vừa clone là thư mục cài đặt (gọi là `<cài đặt>` trong tài liệu này).

Cấu trúc: mã nguồn, `backend\dist`, `frontend\dist`, `node_modules`, `scripts\windows`, `.env.example`; sau khi cài thêm `.env`, `data\`, `daemon\`.

## 4. Chạy `install.cmd`

1. Mở thư mục `<cài đặt>\scripts\windows`, bấm chuột phải `install.cmd` → **Run as administrator**.
2. Trả lời 2 câu hỏi (Enter để lấy mặc định): `PORT` (mặc định **8080**) và `HOST` (mặc định **0.0.0.0** = mọi card mạng).
3. Tệp sẽ lần lượt:
   - kiểm tra Node >= 22 và quyền Administrator;
   - tạo `.env` (chỉ khi chưa có) với `SESSION_SECRET` ngẫu nhiên và `DATA_DIR=<cài đặt>\data`;
   - tạo `data\{logs,uploads,imports,backups}`;
   - chạy migration và dữ liệu cơ bản (tài khoản `admin`, danh mục, 9 chức năng mặc định). **Mật khẩu `admin` chỉ in ra một lần ở bước này — ghi lại ngay.** Lần đăng nhập đầu hệ thống bắt đổi mật khẩu;
   - đăng ký và khởi động service "HR Manager" (tự chạy cùng Windows, tự chạy lại khi lỗi);
   - tạo rule tường lửa `HR Manager` (TCP, profile domain và private);
   - in các địa chỉ truy cập.
4. Chạy lại `install.cmd` bất kỳ lúc nào là **an toàn**: giữ nguyên `.env`, dữ liệu và mật khẩu `admin`; service đã có thì không cài lại; rule tường lửa được đặt lại.

Chạy không hỏi (script hóa): `set "HR_PORT=8080" & set "HR_HOST=0.0.0.0" & install.cmd` (mở cmd bằng Administrator; nhớ để cả `VAR=giá trị` trong ngoặc kép).

## 5. Xác định IP LAN

Trên máy chủ mở Command Prompt, chạy `ipconfig` và lấy dòng **IPv4 Address** của card mạng đang nối LAN (ví dụ `192.168.1.20`). `install.cmd` cũng in sẵn `http://<IP>:<PORT>` cho từng card mạng. Nên nhờ quản trị mạng cố định IP này.

## 6. Đổi cổng / IP

1. Mở `<cài đặt>\.env` bằng Notepad, sửa `PORT` (và `HOST` nếu chỉ muốn nghe một card mạng: đặt đúng IP LAN, ví dụ `HOST=192.168.1.20`; `0.0.0.0` là mọi card).
2. Khởi động lại service: `net stop "HR Manager"` rồi `net start "HR Manager"` (hoặc `services.msc`).
3. Cập nhật rule tường lửa: chạy lại `install.cmd` (đặt lại rule theo `PORT` mới, an toàn) hoặc:
   `netsh advfirewall firewall delete rule name="HR Manager"` rồi
   `netsh advfirewall firewall add rule name="HR Manager" dir=in action=allow protocol=TCP localport=<PORT> profile=domain,private`.
4. Thông báo cho người dùng địa chỉ mới.

## 7. Tường lửa

- Rule do `install.cmd` tạo chỉ áp dụng cho profile **domain** và **private**. Nếu card mạng LAN bị Windows xếp loại **Public**, máy khác sẽ không vào được: đổi loại mạng thành Private (Settings → Network → Properties) hoặc tự thêm rule cho profile `public` nếu chính sách cho phép.
- Kiểm tra: `netsh advfirewall firewall show rule name="HR Manager"`.
- Phần mềm diệt virus/tường lửa của bên thứ ba cần được cho phép cổng này.

## 8. Kiểm tra từ máy khác

1. Trên máy khách cùng LAN, mở trình duyệt vào `http://<IP-máy-chủ>:<PORT>` — phải hiện trang đăng nhập.
2. Kiểm tra nhanh trạng thái: `http://<IP>:<PORT>/api/health` phải trả `{"status":"ok",...,"db":"ok","maintenance":"OPEN"}`.
3. Không vào được: xem [mục 13](#13-xử-lý-sự-cố) (ping, `Test-NetConnection <IP> -Port <PORT>` bằng PowerShell).
4. Đăng nhập `admin` với mật khẩu đã ghi, đổi mật khẩu, rồi vào **Tài khoản** tạo tài khoản cho người dùng (xem `ADMIN-GUIDE.md`).

## 9. Quản lý service

| Việc | Lệnh (Command Prompt chạy bằng Administrator) |
|------|-----------------------------------------------|
| Khởi động | `net start "HR Manager"` |
| Dừng | `net stop "HR Manager"` |
| Khởi động lại | `net stop "HR Manager"` rồi `net start "HR Manager"` |
| Giao diện | `services.msc` → "HR Manager" |
| Gỡ cài đặt | `scripts\windows\uninstall.cmd` (xem mục 12) |

Dùng `net start/stop` với tên hiển thị "HR Manager". Lệnh `sc` cần tên ngắn của service; với bản cài bằng node-windows tên ngắn có thể khác tên hiển thị (xem `services.msc` → Properties → Service name).

## 10. Sao lưu và khôi phục

### 10.1 Sao lưu tự động và thủ công

- Hệ thống tự sao lưu mỗi ngày lúc `BACKUP_TIME` (mặc định **23:00**, giờ Việt Nam), giữ `BACKUP_KEEP` bản (mặc định 30) trong `<DATA_DIR>\backups\hr-YYYYMMDD-HHmm.db`; tệp đính kèm mới được chép sang `backups\uploads\` (chỉ thêm, không xóa).
- Sao lưu ngay (không cần dừng service): chạy `scripts\windows\backup-now.cmd` hoặc nút ở màn hình **Hệ thống** (ADMIN).
- Tự sao lưu DB trước mỗi lần migration khi nâng cấp.

### 10.2 Chép bản sao lưu sang ổ khác

Bản sao lưu cùng ổ với dữ liệu **không bảo vệ khi hỏng ổ đĩa**. Hằng ngày/tuần hãy chép **toàn bộ thư mục `<DATA_DIR>\backups`** sang ổ khác (USB, ổ mạng, máy khác), ví dụ bằng Task Scheduler:
`robocopy "C:\HRManager\data\backups" "E:\HRBackup" /E /XO`
(`/XO` không ghi đè bản mới hơn; không dùng `/MIR` để lỡ xóa nhầm không làm mất bản đã chép).

### 10.3 Khôi phục

`scripts\windows\restore.cmd "<tệp.db>"` (chạy bằng Administrator). Tệp có thể là đường dẫn đầy đủ hoặc chỉ tên tệp nằm trong `backups\` hoặc `backups\pre-import\`. Các bước:

1. dừng service;
2. **kiểm tra `PRAGMA integrity_check` của bản sao lưu trước khi đụng vào dữ liệu hiện tại** (tệp hỏng → dừng, `hr.db` giữ nguyên);
3. đổi tên `hr.db` hiện tại thành `hr.db.before-restore` (đã có thì thêm hậu tố thời gian, không ghi đè), đồng thời đổi tên `hr.db-wal`/`hr.db-shm` thành `hr.db.before-restore-wal`/`-shm` (lỗi ở bước này được hoàn tác);
4. chép bản sao lưu thành `hr.db` và chạy lại `integrity_check` (lỗi → trả `hr.db` cũ về chỗ cũ);
5. xóa `RESTORE_REQUIRED.json` (nếu có), **chỉ sau khi khôi phục thành công**;
6. khởi động service.

Sau khi khôi phục: dữ liệu quay về thời điểm của bản sao lưu, mọi thay đổi sau đó mất (còn lại trong `hr.db.before-restore`). Tệp đính kèm không bị lùi lại. Kiểm tra bằng cách đăng nhập và xem lại dữ liệu; `/api/health` phải có `"maintenance":"OPEN"`. Khi chắc chắn không cần nữa mới xóa `hr.db.before-restore*`.

## 11. Sao lưu trước khi nhập Excel và sự cố "khôi phục thất bại"

### 11.1 Bản sao lưu trước nhập

Mỗi lần xác nhận nhập từ Excel, hệ thống **tạm khóa ghi với mọi người** (họ nhận thông báo "đang nhập dữ liệu", thử lại sau), tự sao lưu toàn bộ CSDL vào `<DATA_DIR>\backups\pre-import\hr-<thời điểm>-preimport.db`, rồi mới ghi. Dòng nào lỗi thì dừng và đưa dữ liệu về đúng trạng thái trước nhập. Giữ `IMPORT_BACKUP_KEEP` bản gần nhất (mặc định 10), không lẫn với bản sao lưu hằng ngày. Cần **dung lượng trống >= 2 × kích thước `hr.db`** tại thời điểm nhập; thiếu thì lần nhập bị từ chối và không có gì thay đổi.

### 11.2 Nhận biết "khôi phục thất bại"

Hiếm khi hệ thống tự đưa dữ liệu về được sau một lần nhập lỗi. Khi đó:

- người dùng thấy **banner "chế độ bảo trì"** trên mọi trang; màn hình **Hệ thống** (ADMIN) hiện đường dẫn bản sao lưu và lệnh khôi phục; mọi thao tác ghi trả HTTP 503 `MAINTENANCE_RESTORE_FAILED`;
- `/api/health` trả `maintenance` khác `OPEN` (trạng thái `RESTORE_FAILED`);
- log `<DATA_DIR>\logs\app.log` có dòng mức **`fatal`** (JSON, tìm `"level":60`);
- có tệp `<DATA_DIR>\RESTORE_REQUIRED.json`. Tệp này khiến hệ thống **vẫn ở chế độ bảo trì sau khi khởi động lại** cho tới khi bị xóa.

### 11.3 Cách xử lý

1. Đọc `<DATA_DIR>\RESTORE_REQUIRED.json` (Notepad): `backupPath` là bản sao lưu trước nhập cần khôi phục, `failedDbPath` là tệp DB hỏng được giữ lại để phân tích, `jobId`, `at`.
2. Chạy (Administrator): `scripts\windows\restore.cmd "<backupPath>"`, ví dụ
   `restore.cmd "C:\HRManager\data\backups\pre-import\hr-20260115-101530-preimport.db"`.
   Tệp này tự xóa `RESTORE_REQUIRED.json` khi thành công.
3. Kiểm tra lại: `/api/health` → `"maintenance":"OPEN"`; đăng nhập, mở vài hồ sơ; màn hình **Hệ thống** không còn banner. Báo người dùng nhập lại sau khi đã sửa nguyên nhân lỗi (xem tệp lỗi của lần nhập).
4. Nếu `restore.cmd` báo `integrity_check` không đạt hoặc không có `hr.db` dùng được: **đừng xóa `RESTORE_REQUIRED.json` thủ công**; thử bản sao lưu khác trong `backups\` rồi liên hệ nhà phát triển, gửi kèm `app.log` và `RESTORE_REQUIRED.json`.
5. Dung lượng đĩa cần >= 2 × kích thước `hr.db` (một bản đang dùng/cũ giữ lại + một bản mới chép).

## 12. Nâng cấp và gỡ cài đặt

### 12.1 Nâng cấp phiên bản

1. Chạy `backup-now.cmd` và chép bản sao lưu sang ổ khác.
2. `net stop "HR Manager"`.
3. Trong thư mục cài đặt: `git pull`, `npm ci --ignore-scripts`, `npm run build` (hoặc bấm đúp `scripts\windows\cap-nhat.cmd`). `.env`, `data\`, `daemon\` nằm ngoài git nên không bị đụng tới.
4. `net start "HR Manager"`. Migration tự chạy khi khởi động và tự sao lưu DB trước khi migrate (tệp có nhãn `premigrate` trong `backups\`).
5. Nếu service không nhận bản mới (hiếm), chạy `install.cmd` lại (an toàn) hoặc `uninstall.cmd` rồi `install.cmd`.

### 12.2 Gỡ cài đặt

`scripts\windows\uninstall.cmd` (Administrator): dừng và gỡ service, xóa rule tường lửa. **Không xóa `.env`, `data\` hay thư mục cài đặt.** Muốn xóa hẳn: sao lưu `data\` ra nơi khác rồi tự xóa thư mục cài đặt. Chạy lại khi đã gỡ là an toàn.

## 13. Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
|-------------|-----------------------|------------|
| **Cổng bận** (log `EADDRINUSE`, service dừng ngay) | Cổng đã có chương trình khác dùng | `netstat -ano \| findstr :8080` để xem PID, `tasklist /fi "PID eq <PID>"`; tắt chương trình đó hoặc đổi `PORT` (mục 6) |
| **Service không chạy** | `.env` thiếu/ sai (`SESSION_SECRET` < 32 ký tự), thiếu quyền ghi `data\`, Node bị gỡ | Chạy thử thủ công trong Command Prompt: `cd /d <cài đặt>` rồi `node backend\dist\server.js`, đọc lỗi in ra; kiểm tra `net start "HR Manager"`; xem Event Viewer → Windows Logs → Application |
| Chạy báo lỗi `Segmentation fault` / crash ngay | Node thấp hơn 22 | Cài Node 22 LTS trở lên |
| Máy khác không vào được, máy chủ vào được | Tường lửa/loại mạng Public/`HOST` đặt `127.0.0.1` | Mục 6, 7; kiểm tra `HOST` trong `.env` |
| Trang báo "bảo trì" | `RESTORE_REQUIRED.json` | Mục 11 |
| Nhiều người nhận 503 "đang nhập dữ liệu" | Có người đang nhập Excel | Chờ vài phút; nếu kéo dài bất thường kiểm tra `/api/system/status` (ADMIN) và log |
| Quên mật khẩu `admin` | | Dùng một ADMIN khác đặt lại; nếu không còn ADMIN nào, liên hệ nhà phát triển (không có lệnh đặt lại mật khẩu trong bản này) |

**Xem log:** ứng dụng ghi JSON vào `<DATA_DIR>\logs\app.log`; dịch vụ node-windows ghi thêm log của trình bao service vào thư mục `logs` (tên tệp chưa kiểm trên Windows); bản NSSM ghi `service-out.log`, `service-err.log`. Mở bằng Notepad hoặc PowerShell: `Get-Content <DATA_DIR>\logs\app.log -Tail 50`. Mức log đặt bằng `LOG_LEVEL` trong `.env` (khởi động lại service để áp dụng).

## 14. Phương án NSSM

Thay cho node-windows khi cần (ví dụ node-windows không cài được): tải `nssm.exe` (https://nssm.cc, 64-bit) và đặt vào PATH, hoặc cạnh `nssm-install.cmd`, hoặc ở thư mục cài đặt. Chạy `scripts\windows\nssm-install.cmd` (Administrator). Tệp này tạo (hoặc cập nhật nếu đã có) service "HR Manager" dùng đường dẫn `node.exe` hiện tại và `backend\dist\server.js`, `AppDirectory` = thư mục cài đặt, log stdout/stderr vào `<DATA_DIR>\logs\service-*.log` (xoay vòng 10 MB), tự chạy lại sau 5 giây khi lỗi, tự khởi động cùng Windows, cùng rule tường lửa. Chạy lại an toàn. Đường dẫn script được truyền cho NSSM kèm dấu nháy nên thư mục cài đặt có dấu cách vẫn dùng được (chưa kiểm trên NSSM thật). Gỡ: `nssm-install.cmd remove` hoặc `uninstall.cmd` (cả hai dò `nssm.exe` ở PATH, cạnh script, thư mục cài đặt). Không chạy đồng thời hai phương án cho cùng một thư mục cài đặt: nếu đã cài bằng `install.cmd`, hãy `uninstall.cmd` trước.

## 15. Bật HTTPS tự ký (tùy chọn)

Giai đoạn 1 chạy HTTP trong LAN là đủ. Nếu cần HTTPS, đặt một reverse proxy phía trước (ứng dụng không tự phục vụ TLS), ví dụ **Caddy** (một tệp `caddy.exe`, chạy offline được):

1. Đặt `HOST=127.0.0.1` và `PORT=8080` trong `.env` rồi khởi động lại service (để chỉ proxy mới truy cập được ứng dụng).
2. Tạo `Caddyfile`:
   ```
   https://192.168.1.20 {
       tls internal
       reverse_proxy 127.0.0.1:8080
   }
   ```
   (thay bằng IP LAN thật), chạy `caddy run --config Caddyfile` hoặc đăng ký thành service bằng NSSM.
3. Mở cổng 443 trên tường lửa (thay cho cổng ứng dụng); xóa rule `HR Manager` cho cổng 8080.
4. Chứng chỉ do Caddy tự ký: chép chứng chỉ gốc (`%AppData%\Caddy\pki\authorities\local\root.crt` hoặc thư mục dữ liệu của tài khoản chạy Caddy) sang máy khách và nhập vào **Trusted Root Certification Authorities**, nếu không trình duyệt sẽ cảnh báo.

Lưu ý: cookie phiên của ứng dụng hiện không đặt cờ `Secure` nên vẫn hoạt động qua HTTPS. Phần này **chưa được thử** (không có Windows/Caddy trong môi trường phát triển); coi như hướng dẫn tham khảo.

## 16. Chuyển sang PostgreSQL (tóm tắt)

Không làm ở giai đoạn 1. Khi số người dùng/dung lượng vượt khả năng của SQLite: truy vấn đi qua Kysely nên đổi dialect sang `PostgresDialect` (thư viện `pg`), viết lại `backend/src/db/dialect.ts` (PRAGMA bỏ, `json_extract` → `->>`, cột `data` thành `jsonb`), chạy lại migration trên PostgreSQL, di chuyển dữ liệu từ `hr.db`, và đổi cơ chế sao lưu/khôi phục sang `pg_dump`/`pg_restore`. Cần nhà phát triển thực hiện.

## 17. Đã kiểm thử

Ngày kiểm: 2026-12-03. **Không có máy Windows trong môi trường phát triển**, nên tài liệu này tách rõ phần đã kiểm bằng máy thật (Linux) và phần CHƯA thử trên Windows.

### 17.1 Đã kiểm (Linux, Node 22.23.5)

> Ghi chú: hai dòng `npm run release` và `npm run release:verify` dưới đây là kết quả kiểm cũ của cách đóng gói zip (2026-12-03). Cách đó và các script tương ứng đã bị xóa; giữ lại làm lịch sử.

| Hạng mục | Kết quả |
|----------|---------|
| `npm run release` (build frontend + backend, cài `node_modules` production theo `package-lock.json`, tạo thư mục + zip) | Đạt: `release/hr-manager-0.1.0/` ~107 MB, zip ~26 MB, ~10.200 tệp; có `better-sqlite3/prebuilds/win32-x64.node` |
| `npm run release:verify` (giải nén **zip** vào thư mục tạm, chạy bằng `node backend/dist/server.js`/`cli.js` từ đó, không dùng mã nguồn repo) | Đạt toàn bộ: các tệp bắt buộc có mặt; `.cmd` dùng CRLF; `cli seed` tạo admin và chạy lại không lỗi; `/api/health` = `ok`/`db ok`/`OPEN`; `GET /` và route SPA `/employees` trả `index.html`; tệp `/assets/*.js` phục vụ được; đăng nhập `admin` bằng mật khẩu seed và `/api/auth/me`; `cli backup` (cơ chế của `backup-now.cmd`) khi server đang chạy và khi đã dừng; có `RESTORE_REQUIRED.json` → health báo bảo trì; `cli restore` từ chối tệp hỏng (giữ nguyên `hr.db` và tệp đánh dấu); `cli restore` thành công + `integrity_check = ok`, xóa `RESTORE_REQUIRED.json`, giữ `hr.db.before-restore`, chạy lại không lỗi; sau khôi phục health `OPEN` |
| Test tự động (`npm run typecheck`, `npm run lint`, `npm test`) | Đạt: backend 26 tệp / 472 test (gồm `offline-restore.test.ts`), frontend 25 tệp / 257 test |

### 17.2 Node 20 — KHÔNG đạt (đã thử với Node 20.20.2 qua `npx node@20`)

- Server/CLI của **bản release** trên Node 20: `better-sqlite3` 13.2.0 bị `Segmentation fault` ngay khi mở CSDL (`node -e "new (require('better-sqlite3'))(':memory:')"` cũng crash). Gói này khai báo `engines: node >=22`.
- `npm test` backend trên Node 20: 24/26 tệp test chết do worker SIGSEGV (chỉ 2 tệp không dùng CSDL chạy được).
- `npm test` frontend trên Node 20: vitest 5 không khởi động được worker (`Cannot read properties of undefined (reading 'bind')`); vitest cần Node `^22.12`, jsdom cần `^22.22`.
- Kết luận: chuỗi công cụ hiện tại không dùng được Node 20, nên `install.cmd` yêu cầu Node >= 22. **Đã chốt Node 22 (2026-12-03)**: `engines` gốc và PLAN đã cập nhật theo.

### 17.3 CHƯA thử trên Windows thật (cần làm trước khi đưa vào sử dụng)

Đánh dấu `[ ]` khi đã thử xong và ghi ngày/người kiểm vào đây:

- [ ] `install.cmd` trên máy sạch (hỏi PORT/HOST, kiểm tra Node/Admin, sinh `.env`, tạo thư mục, seed in mật khẩu, tạo rule tường lửa, in địa chỉ); chạy lần 2 không lỗi; chạy không hỏi bằng `HR_PORT`/`HR_HOST`.
- [ ] `service-install.js` (node-windows 1.0.0-beta.8): service "HR Manager" xuất hiện, tự khởi động cùng Windows, tự chạy lại sau khi kill `node.exe`; tên ngắn của service; tệp trong `<cài đặt>\daemon`; log trong `<DATA_DIR>\logs`.
- [ ] `uninstall.cmd`: gỡ service, xóa rule tường lửa; chạy lại không lỗi.
- [ ] `backup-now.cmd` (kể cả lúc service đang chạy) và hiển thị tiếng Việt (UTF-8, `chcp 65001`) trong Command Prompt/PowerShell.
- [ ] `restore.cmd` với tệp trong `backups\pre-import\` (đường dẫn đầy đủ và chỉ tên tệp): dừng service, khôi phục, xóa `RESTORE_REQUIRED.json`, khởi động lại; thử cả tệp hỏng và thiếu tham số. (Phần Node `cli.js restore` đã kiểm ở 17.1; phần chưa kiểm là điều phối `net stop/start`, `timeout`, nhả khóa tệp trên Windows khi đổi tên `hr.db`.)
- [ ] `nssm-install.cmd` (cài, chạy lại, `remove`) với NSSM thật.
- [ ] Rule `netsh advfirewall` và truy cập từ máy khác trong LAN.
- [ ] `better-sqlite3` nạp được `win32-x64.node` trên Windows với Node 22 (tệp có trong bản release nhưng chưa chạy trên Windows).
- [ ] Hướng dẫn HTTPS (Caddy) ở mục 15.
- [ ] Nâng cấp theo mục 12.1 (`git pull`, `npm ci --ignore-scripts`, `npm run build`; `.env`/`data`/`daemon` giữ nguyên).

## 18. Bản chạy một tệp exe (đã bỏ)

Không còn đóng gói `HR-Manager.exe` hay tệp zip Windows (quy tắc từ 2026-12-09). Máy đã có bản cài từ các lần tải trước tự cập nhật bằng git, xem mục 19.

## 19. Cài và cập nhật từ git

Đây là cách duy nhất để cài và cập nhật. Chạy trực tiếp từ mã nguồn bằng Node 22 + git. Dữ liệu (`.env`, `data\`) nằm ngoài git nên `git pull` không bao giờ đụng tới.
Repo là **private**: lần `git clone` đầu, Git for Windows (đã gồm Git Credential Manager) sẽ mở cửa sổ đăng nhập GitHub; đăng nhập tài khoản có quyền vào repo là xong. Nếu không hiện, tạo Personal Access Token (GitHub → Settings → Developer settings → Fine-grained tokens, quyền Contents: Read-only cho repo này) và dùng làm mật khẩu.

### 19.1 Thiết lập một lần (chuyển từ bản zip cũ)

1. Đóng cửa sổ `HR-Manager.exe` cũ. Chép nguyên thư mục cũ (ví dụ `D:\HR-Manager`) sang `D:\HR-Manager-saoluu` để dự phòng.
2. Cài **Git for Windows** (git-scm.com) và **Node.js 22 LTS** (nodejs.org, bản .msi 64-bit). Mở PowerShell mới, kiểm tra `git --version` và `node -v` (phải v22 trở lên).
3. Lấy mã: `cd D:\` rồi `git clone https://github.com/nhgthuyen1-max/hr-manager.git HR-Manager-git` rồi `cd HR-Manager-git`.
4. Chuyển dữ liệu cũ: `copy D:\HR-Manager\.env .env` và `robocopy D:\HR-Manager\data data /E`. Mở `.env` bằng Notepad, sửa dòng `DATA_DIR=` thành `DATA_DIR=D:\HR-Manager-git\data`. Giữ nguyên `SESSION_SECRET` và `PORT`.
5. `npm ci --ignore-scripts` (bắt buộc: bỏ bước biên dịch không cần, nếu không npm đòi Python + Visual Studio Build Tools) rồi `npm run build` (vài phút).
6. Chạy: bấm đúp `scripts\windows\chay.cmd` (hoặc `node backend\dist\server.js`). Lần đầu bản mới tự sao lưu rồi nâng cấp cơ sở dữ liệu (tệp `premigrate` trong `data\backups\`). Mật khẩu admin và người dùng giữ nguyên.
7. Kiểm tra dữ liệu đủ rồi mới xóa thư mục cũ; nên giữ `HR-Manager-saoluu` vài tuần.

### 19.2 Mỗi lần cập nhật

1. Đóng cửa sổ đang chạy HR Manager.
2. Bấm đúp `scripts\windows\cap-nhat.cmd` (làm `git pull`, `npm ci --ignore-scripts`, `npm run build`), hoặc gõ tay trong thư mục `D:\HR-Manager-git`: `git pull`, `npm ci --ignore-scripts`, `npm run build`.
3. Bấm `scripts\windows\chay.cmd`. Migration tự chạy và tự sao lưu trước khi nâng.
4. Muốn lùi về bản trước: `git log --oneline` để tìm bản, `git checkout <mã>`, `npm ci --ignore-scripts`, `npm run build`; nếu bản mới đã nâng CSDL thì khôi phục thêm tệp sao lưu `premigrate` (mục 10.3). Quay lại bản mới nhất: `git checkout main`.

Lưu ý: `git pull` chỉ lấy được những thay đổi đã **merge vào nhánh main**. Nếu `git pull` báo có thay đổi cục bộ, đừng sửa tệp trong thư mục này; liên hệ người hỗ trợ.
