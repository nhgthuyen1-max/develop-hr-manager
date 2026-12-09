@echo off
rem Hàm dùng chung cho các tệp .cmd. Gọi:  call "%~dp0_common.cmd" <init|admin|loadenv|firewall|address>
rem   init     : chuyển về thư mục cài đặt, đặt ROOT, kiểm tra Node (>= 22)
rem   admin    : yêu cầu quyền Administrator
rem   loadenv  : đọc .env -> HR_dataDir, HR_port, HR_host, HR_lanIps
rem   firewall : tạo lại rule tường lửa "HR Manager" cho cổng HR_port (profile domain,private)
rem   address  : in địa chỉ truy cập từ máy khác
rem Lưu ý: không đặt %ROOT% (có thể chứa dấu ngoặc) bên trong khối ( ... ).
if /i "%~1"=="init" goto :init
if /i "%~1"=="admin" goto :admin
if /i "%~1"=="loadenv" goto :loadenv
if /i "%~1"=="firewall" goto :firewall
if /i "%~1"=="address" goto :address
echo Lệnh nội bộ không hợp lệ: %~1
exit /b 2

:init
chcp 65001 >nul
cd /d "%~dp0..\.." || exit /b 1
set "ROOT=%CD%"
if exist "%ROOT%\backend\dist\server.js" goto :init_node
echo [LỖI] Không thấy backend\dist\server.js trong thư mục %ROOT%.
echo Hãy chạy từ thư mục gốc của mã nguồn đã build (npm run build).
exit /b 1
:init_node
where node >nul 2>&1
if not errorlevel 1 goto :init_version
echo [LỖI] Chưa cài Node.js. Cài Node.js 22 LTS trở lên ^(bản .msi 64-bit^) rồi chạy lại.
exit /b 1
:init_version
set "NODE_MAJOR="
for /f "usebackq delims=" %%v in (`node -p "parseInt(process.versions.node, 10)"`) do set "NODE_MAJOR=%%v"
if defined NODE_MAJOR goto :init_check
echo [LỖI] Không chạy được node.
exit /b 1
:init_check
if %NODE_MAJOR% GEQ 22 exit /b 0
echo [LỖI] Cần Node.js 22 trở lên, máy đang có phiên bản %NODE_MAJOR%.
echo ^(better-sqlite3 13 không chạy được trên Node 20: tiến trình bị crash^)
exit /b 1

:admin
net session >nul 2>&1
if not errorlevel 1 exit /b 0
echo [LỖI] Cần quyền Administrator: bấm chuột phải vào tệp .cmd, chọn "Run as administrator".
exit /b 1

:loadenv
set "HR_dataDir="
set "HR_port="
set "HR_host="
set "HR_lanIps="
for /f "usebackq tokens=1,* delims==" %%a in (`node "%ROOT%\scripts\windows\env-info.js"`) do set "HR_%%a=%%b"
if defined HR_dataDir exit /b 0
echo [LỖI] Không đọc được .env trong thư mục %ROOT%.
echo Chạy install.cmd trước, hoặc kiểm tra SESSION_SECRET trong .env.
exit /b 1

:firewall
netsh advfirewall firewall delete rule name="HR Manager" >nul 2>&1
netsh advfirewall firewall add rule name="HR Manager" dir=in action=allow protocol=TCP localport=%HR_port% profile=domain,private >nul
if not errorlevel 1 goto :firewall_ok
echo [CẢNH BÁO] Không tạo được rule tường lửa. Hãy tự thêm rule cho TCP %HR_port% ^(profile domain, private^).
exit /b 0
:firewall_ok
echo Đã đặt rule tường lửa "HR Manager" cho cổng TCP %HR_port% ^(domain, private^).
exit /b 0

:address
if not "%HR_host%"=="0.0.0.0" goto :address_host
if not defined HR_lanIps goto :address_none
for %%i in (%HR_lanIps%) do echo   http://%%i:%HR_port%
exit /b 0
:address_none
echo   http://localhost:%HR_port%   ^(không tìm thấy IP LAN, dùng ipconfig để xem^)
exit /b 0
:address_host
echo   http://%HR_host%:%HR_port%
exit /b 0
