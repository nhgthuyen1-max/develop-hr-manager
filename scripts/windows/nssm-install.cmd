@echo off
rem Phương án thay cho node-windows: cài service "HR Manager" bằng NSSM (chạy bằng Administrator).
rem Cần nssm.exe trong PATH, hoặc đặt cạnh tệp này, hoặc ở thư mục cài đặt. Tải: https://nssm.cc
rem   nssm-install.cmd          cài hoặc cập nhật cấu hình (chạy lại an toàn)
rem   nssm-install.cmd remove   gỡ service
setlocal EnableExtensions
call "%~dp0_common.cmd" init || exit /b 1
call "%~dp0_common.cmd" admin || exit /b 1
call "%~dp0_common.cmd" loadenv || exit /b 1

set "NSSM=nssm"
if exist "%~dp0nssm.exe" set "NSSM=%~dp0nssm.exe"
if exist "%ROOT%\nssm.exe" set "NSSM=%ROOT%\nssm.exe"
"%NSSM%" version >nul 2>&1
if errorlevel 1 goto :no_nssm

if /i "%~1"=="remove" goto :remove

set "NODE_EXE="
for /f "delims=" %%n in ('where node') do if not defined NODE_EXE set "NODE_EXE=%%n"
if not defined NODE_EXE goto :no_node

sc query "HR Manager" >nul 2>&1
if not errorlevel 1 goto :update
"%NSSM%" install "HR Manager" "%NODE_EXE%" "\"%ROOT%\backend\dist\server.js\"" >nul
if errorlevel 1 goto :failed
goto :configure
:update
echo Service "HR Manager" đã có, cập nhật cấu hình.
"%NSSM%" stop "HR Manager" >nul 2>&1
"%NSSM%" set "HR Manager" Application "%NODE_EXE%" >nul
if errorlevel 1 goto :failed
"%NSSM%" set "HR Manager" AppParameters "\"%ROOT%\backend\dist\server.js\"" >nul
if errorlevel 1 goto :failed
:configure
"%NSSM%" set "HR Manager" AppDirectory "%ROOT%" >nul
"%NSSM%" set "HR Manager" DisplayName "HR Manager" >nul
"%NSSM%" set "HR Manager" Description "Phân hệ quản lý thông tin nhân sự (HR Manager)" >nul
"%NSSM%" set "HR Manager" Start SERVICE_AUTO_START >nul
"%NSSM%" set "HR Manager" AppExit Default Restart >nul
"%NSSM%" set "HR Manager" AppRestartDelay 5000 >nul
if not exist "%HR_dataDir%\logs" mkdir "%HR_dataDir%\logs"
"%NSSM%" set "HR Manager" AppStdout "%HR_dataDir%\logs\service-out.log" >nul
"%NSSM%" set "HR Manager" AppStderr "%HR_dataDir%\logs\service-err.log" >nul
"%NSSM%" set "HR Manager" AppRotateFiles 1 >nul
"%NSSM%" set "HR Manager" AppRotateOnline 1 >nul
"%NSSM%" set "HR Manager" AppRotateBytes 10485760 >nul

call "%~dp0_common.cmd" firewall
"%NSSM%" start "HR Manager" >nul 2>&1
echo Đã cài/cập nhật service "HR Manager" bằng NSSM. Log: %HR_dataDir%\logs
call "%~dp0_common.cmd" address
exit /b 0

:remove
net stop "HR Manager" >nul 2>&1
"%NSSM%" remove "HR Manager" confirm
netsh advfirewall firewall delete rule name="HR Manager" >nul 2>&1
exit /b 0

:no_nssm
echo [LỖI] Không tìm thấy nssm.exe. Tải từ https://nssm.cc, đặt vào PATH hoặc cạnh tệp này rồi chạy lại.
exit /b 1
:no_node
echo [LỖI] Không tìm thấy node.exe trong PATH.
exit /b 1
:failed
echo [LỖI] NSSM không cài/cập nhật được service.
exit /b 1
