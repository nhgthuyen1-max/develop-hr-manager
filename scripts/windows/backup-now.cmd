@echo off
rem Sao lưu ngay (không cần dừng dịch vụ): backups\hr-YYYYMMDD-HHmmss-manual.db + tệp mới trong uploads\.
setlocal EnableExtensions
call "%~dp0_common.cmd" init || exit /b 1
call "%~dp0_common.cmd" loadenv || exit /b 1

node "%ROOT%\backend\dist\cli.js" backup
if errorlevel 1 goto :failed
echo Thư mục sao lưu: %HR_dataDir%\backups
echo Nên chép các tệp mới trong thư mục này sang ổ khác ^(USB, ổ mạng^).
exit /b 0
:failed
echo [LỖI] Sao lưu thất bại, xem thông báo phía trên.
exit /b 1
