@echo off
rem Gỡ service và rule tường lửa của HR Manager (chạy bằng Administrator).
rem KHÔNG xóa .env, DATA_DIR (CSDL, tệp đính kèm, sao lưu) hay thư mục cài đặt. Chạy lại an toàn.
setlocal EnableExtensions
call "%~dp0_common.cmd" init || exit /b 1
call "%~dp0_common.cmd" admin || exit /b 1

echo === Gỡ HR Manager ===
net stop "HR Manager" >nul 2>&1
if exist "%ROOT%\node_modules\node-windows" node "%ROOT%\scripts\windows\service-uninstall.js"
rem Service tạo bằng NSSM (nssm-install.cmd) có tên đúng "HR Manager".
sc query "HR Manager" >nul 2>&1
if errorlevel 1 goto :remove_firewall
rem Dò nssm.exe giống nssm-install.cmd: PATH, cạnh script, thư mục cài đặt.
set "NSSM=nssm"
if exist "%~dp0nssm.exe" set "NSSM=%~dp0nssm.exe"
if exist "%ROOT%\nssm.exe" set "NSSM=%ROOT%\nssm.exe"
"%NSSM%" version >nul 2>&1
if errorlevel 1 goto :nssm_missing
"%NSSM%" remove "HR Manager" confirm
goto :remove_firewall
:nssm_missing
echo [CẢNH BÁO] Còn service "HR Manager" tạo bằng NSSM nhưng không thấy nssm trong PATH. Chạy: nssm remove "HR Manager" confirm

:remove_firewall
netsh advfirewall firewall delete rule name="HR Manager" >nul 2>&1
echo Đã gỡ service và rule tường lửa ^(nếu có^).
echo Dữ liệu và .env được giữ nguyên. Muốn xóa hẳn, tự xóa thư mục cài đặt sau khi đã sao lưu DATA_DIR.
exit /b 0
