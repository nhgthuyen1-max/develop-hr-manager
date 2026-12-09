@echo off
rem Cập nhật HR Manager từ git: lấy mã mới, cài thư viện, build. Không đụng .env và data\.
rem Nhớ dừng phần mềm (đóng cửa sổ chay.cmd) trước khi chạy. Sau khi xong, bấm chay.cmd.
chcp 65001 >nul
cd /d "%~dp0..\.."
tasklist /fi "imagename eq node.exe" 2>nul | find /i "node.exe" >nul
if not errorlevel 1 goto :dang_chay
echo === 1/3 Lấy mã mới (git pull) ===
git pull || goto :loi
echo === 2/3 Cài thư viện (npm ci --ignore-scripts) ===
call npm ci --ignore-scripts || goto :loi
echo === 3/3 Build ===
call npm run build || goto :loi
echo.
echo XONG. Bấm chay.cmd để chạy bản mới (cơ sở dữ liệu tự nâng cấp và tự sao lưu trước khi nâng).
pause
exit /b 0
:dang_chay
echo [CẢNH BÁO] Đang có node.exe chạy; hãy đóng cửa sổ HR Manager rồi chạy lại.
pause
exit /b 1
:loi
echo.
echo [LỖI] Có bước thất bại, xem thông báo phía trên. Dữ liệu trong data\ không bị ảnh hưởng.
pause
exit /b 1
