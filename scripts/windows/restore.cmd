@echo off
rem Khôi phục CSDL từ một bản sao lưu (chạy bằng Administrator):
rem   restore.cmd "<đường dẫn tệp.db>"      hoặc chỉ tên tệp trong backups\ hoặc backups\pre-import\
rem Dừng service -> kiểm tra integrity_check bản sao lưu -> đổi tên hr.db thành hr.db.before-restore ->
rem chép bản sao lưu (bỏ -wal, -shm) -> integrity_check -> xóa RESTORE_REQUIRED.json -> khởi động service.
rem Lỗi ở bất kỳ bước nào trước khi chép xong: hr.db hiện tại được giữ nguyên.
setlocal EnableExtensions
call "%~dp0_common.cmd" init || exit /b 1
call "%~dp0_common.cmd" admin || exit /b 1
call "%~dp0_common.cmd" loadenv || exit /b 1

if "%~1"=="" goto :usage
set "SOURCE=%~f1"
if exist "%SOURCE%" goto :found
if exist "%HR_dataDir%\backups\pre-import\%~1" set "SOURCE=%HR_dataDir%\backups\pre-import\%~1"
if exist "%HR_dataDir%\backups\%~1" set "SOURCE=%HR_dataDir%\backups\%~1"
if not exist "%SOURCE%" goto :missing
:found

echo Khôi phục từ: %SOURCE%
echo Dừng service "HR Manager"...
net stop "HR Manager" >nul 2>&1
timeout /t 3 /nobreak >nul

node "%ROOT%\backend\dist\cli.js" restore "%SOURCE%"
set "RESTORE_RESULT=%ERRORLEVEL%"
echo Khởi động lại service "HR Manager"...
net start "HR Manager" >nul 2>&1
if errorlevel 1 echo ^(Không khởi động được service; nếu chưa cài service thì bỏ qua, nếu đã cài hãy chạy: net start "HR Manager"^)
if not "%RESTORE_RESULT%"=="0" goto :failed
echo Đã khôi phục xong. Kiểm tra: mở trang web, đăng nhập và xem lại dữ liệu; /api/health phải trả "maintenance":"OPEN".
echo Tệp CSDL cũ được giữ dưới tên hr.db.before-restore* trong %HR_dataDir%.
exit /b 0

:usage
echo Cách dùng: restore.cmd "<đường dẫn tệp .db>"
echo Ví dụ:     restore.cmd "%HR_dataDir%\backups\pre-import\hr-20260101-120000-preimport.db"
exit /b 2
:missing
echo [LỖI] Không tìm thấy tệp sao lưu: %~1
exit /b 1
:failed
echo [LỖI] Khôi phục thất bại ^(hr.db hiện tại không bị thay đổi^), xem thông báo phía trên.
exit /b 1
