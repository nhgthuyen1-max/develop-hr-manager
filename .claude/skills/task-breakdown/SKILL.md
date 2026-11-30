---
name: task-breakdown
description: Chia đặc tả thành danh sách task nhỏ, có thứ tự và phụ thuộc, để coder làm từng task. Dùng sau khi yêu cầu đã rõ.
---

# Chia nhỏ công việc

**Đầu ra:** phần "Kiến trúc" và "Danh sách task" trong `docs/PLAN.md`.

## Các bước
1. **Kiến trúc ngắn:** công nghệ, cấu trúc thư mục, mô hình dữ liệu, API chính (bảng hoặc gạch đầu dòng).
2. **Chia task:** mỗi task làm xong trong ~1 phiên, thay đổi ít file, có kết quả kiểm tra được.
3. **Định dạng mỗi task:**
   ```
   - [ ] T03 — Tạo API POST /todos
     Phụ thuộc: T01, T02 | Agent: coder | File: src/api/todos.ts
     Xong khi: test tạo todo hợp lệ trả 201; thiếu title trả 400
   ```
4. **Thứ tự:** nền tảng (setup, dữ liệu) → backend → UI → tích hợp → hoàn thiện.
5. Đánh dấu task cần `ui-ux-designer` trước khi code.

## Ràng buộc
- KHÔNG tạo task kiểu "Làm toàn bộ frontend".
- LUÔN có task setup ban đầu và task viết test/chạy thử cuối.

## Hoàn thành khi
- Mọi tiêu chí nghiệm thu đều được ít nhất một task bao phủ.
- Không có phụ thuộc vòng.
