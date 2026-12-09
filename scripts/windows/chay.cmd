@echo off
rem Chạy HR Manager từ mã nguồn (bản cài bằng git). Bấm đúp để chạy; đóng cửa sổ để dừng.
chcp 65001 >nul
cd /d "%~dp0..\.."
if not exist ".env" (echo [LỖI] Chưa có tệp .env trong %CD% & pause & exit /b 1)
if not exist "backend\dist\server.js" (echo [LỖI] Chưa build. Chạy cap-nhat.cmd trước. & pause & exit /b 1)
start "" "http://localhost:8080"
node backend\dist\server.js
pause
