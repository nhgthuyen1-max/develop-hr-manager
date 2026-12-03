@echo off
rem Cài đặt HR Manager (chạy bằng Administrator). Chạy lại nhiều lần an toàn:
rem giữ nguyên .env và dữ liệu, chỉ bổ sung phần còn thiếu.
rem Chạy không hỏi: đặt trước HR_PORT và HR_HOST (vd: set "HR_PORT=8080" & set "HR_HOST=0.0.0.0").
setlocal EnableExtensions
call "%~dp0_common.cmd" init || exit /b 1
call "%~dp0_common.cmd" admin || exit /b 1

echo === Cài đặt HR Manager tại %ROOT% ===

if exist "%ROOT%\.env" goto :env_ready
if defined HR_PORT goto :ask_host
set "HR_PORT=8080"
set /p "HR_PORT=Cổng PORT [8080]: "
:ask_host
if defined HR_HOST goto :validate
set "HR_HOST=0.0.0.0"
set /p "HR_HOST=Địa chỉ nghe HOST [0.0.0.0 = mọi card mạng]: "
:validate
rem Bỏ dấu cách thừa (vd: set HR_PORT=8080 & ... để lại "8080 "); giá trị hợp lệ không chứa dấu cách.
set "HR_PORT=%HR_PORT: =%"
set "HR_HOST=%HR_HOST: =%"
echo %HR_PORT%| findstr /r "^[0-9][0-9]*$" >nul || goto :bad_port
set "PORT_NUM="
set /a PORT_NUM=%HR_PORT% 2>nul
if not defined PORT_NUM goto :bad_port
if %PORT_NUM% LSS 1 goto :bad_port
if %PORT_NUM% GTR 65535 goto :bad_port
echo %HR_HOST%| findstr /r "^[0-9A-Za-z.:_-][0-9A-Za-z.:_-]*$" >nul || goto :bad_host
set "SECRET="
for /f "usebackq delims=" %%s in (`node -p "require('crypto').randomBytes(32).toString('hex')"`) do set "SECRET=%%s"
if not defined SECRET goto :no_secret
> "%ROOT%\.env" echo HOST=%HR_HOST%
if errorlevel 1 goto :env_failed
>> "%ROOT%\.env" echo PORT=%PORT_NUM%
>> "%ROOT%\.env" echo DATA_DIR=%ROOT%\data
>> "%ROOT%\.env" echo SESSION_SECRET=%SECRET%
>> "%ROOT%\.env" echo LOG_LEVEL=info
echo Đã tạo .env ^(PORT=%PORT_NUM%, HOST=%HR_HOST%, SESSION_SECRET ngẫu nhiên^).
goto :env_done
:env_ready
echo Đã có .env, giữ nguyên.
:env_done

call "%~dp0_common.cmd" loadenv || exit /b 1
for %%d in ("%HR_dataDir%" "%HR_dataDir%\logs" "%HR_dataDir%\uploads" "%HR_dataDir%\imports" "%HR_dataDir%\backups") do if not exist %%d mkdir %%d
echo Thư mục dữ liệu: %HR_dataDir%

echo.
echo === Khởi tạo cơ sở dữ liệu ^(migration + dữ liệu cơ bản^) ===
node "%ROOT%\backend\dist\cli.js" seed || goto :seed_failed

echo.
echo === Đăng ký Windows service "HR Manager" ===
node "%ROOT%\scripts\windows\service-install.js" || goto :service_failed
call "%~dp0_common.cmd" firewall
net start "HR Manager" >nul 2>&1
if errorlevel 1 echo Service chưa khởi động được hoặc đã chạy sẵn. Kiểm tra bằng:  net start "HR Manager"
if not errorlevel 1 echo Đã khởi động service.

echo.
echo === Xong. Mở trình duyệt, truy cập một trong các địa chỉ: ===
call "%~dp0_common.cmd" address
echo Đăng nhập bằng tài khoản admin ^(mật khẩu in ở phần khởi tạo cơ sở dữ liệu phía trên^); hệ thống bắt đổi mật khẩu ở lần đầu.
exit /b 0

:bad_port
echo [LỖI] PORT phải là số nguyên từ 1 đến 65535.
exit /b 1
:bad_host
echo [LỖI] HOST chỉ gồm chữ, số, dấu chấm, hai chấm, gạch ngang hoặc gạch dưới.
exit /b 1
:no_secret
echo [LỖI] Không sinh được SESSION_SECRET bằng node.
exit /b 1
:env_failed
echo [LỖI] Không ghi được %ROOT%\.env
exit /b 1
:seed_failed
echo [LỖI] Khởi tạo cơ sở dữ liệu thất bại, xem thông báo phía trên.
exit /b 1
:service_failed
echo [LỖI] Cài service thất bại. Có thể thử phương án NSSM: scripts\windows\nssm-install.cmd
exit /b 1
