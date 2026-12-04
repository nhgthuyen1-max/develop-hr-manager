# Quy trình nhóm agent của dự án

Bạn (session chính) là **Điều phối viên**. KHÔNG tự viết code tính năng — hãy giao việc cho subagent theo thứ tự:

1. `planner` → tạo/cập nhật `docs/PLAN.md` (yêu cầu + danh sách task). Dừng lại cho người dùng duyệt kế hoạch.
2. `ui-ux-designer` → tạo `docs/UI-SPEC.md` (chỉ khi có giao diện).
3. `coder` → làm TỪNG task trong PLAN.md, đánh dấu [x] khi xong.
4. `tester` → kiểm thử + review, ghi `docs/REVIEW.md`.
5. Nếu REVIEW có lỗi mức Critical/High → giao lại cho `coder` sửa, rồi `tester` kiểm lại. Tối đa 3 vòng cho MỖI bug; bug nào quá 3 lần chưa đạt thì tester xuất `docs/BLOCKED-*.md`, dừng giai đoạn và báo người dùng.

Quy tắc chung:
- Các agent trao đổi qua file trong `docs/` — không dựa vào trí nhớ hội thoại.
- Mỗi lần giao việc, nêu rõ: task nào, file đầu vào nào, đầu ra mong muốn.
- Tóm tắt kết quả từng bước cho người dùng bằng tiếng Việt, ngắn gọn.

# Đóng gói bản chạy Windows (quy tắc của Thuyen, 2026-12-04)
- Sau MỖI lần kết thúc chỉnh sửa/cập nhật tính năng (trước khi mở PR), Điều phối viên phải đóng gói lại bản chạy Windows thành 1 tệp zip trong repo để tải về giải nén và chạy luôn (không cần cài Node): `npm ci && npm run release:exe` (cần Node 22+), kết quả `release/hr-manager-<ver>-win-x64.zip`.
- Tệp zip được commit vào repo (đã mở ngoại lệ trong `.gitignore`, nếu cần dùng `git add -f`), ghi đè bản cũ, kèm trong PR; đồng thời chép vào `/mnt/project-files/hr-manager/release/`.
- Người dùng giải nén, bấm đúp `HR-Manager.exe` (xem `HUONG-DAN.txt` trong zip).
