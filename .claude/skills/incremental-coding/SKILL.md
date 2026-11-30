---
name: incremental-coding
description: Quy trình viết code từng bước nhỏ, kiểm chứng sau mỗi bước, bám sát kế hoạch. Dùng khi thực hiện một task trong docs/PLAN.md.
---

# Code tăng dần

**Đầu vào:** ID task, `docs/PLAN.md`, `docs/UI-SPEC.md` (nếu có UI).
**Đầu ra:** code chạy được, task đánh dấu [x].

## Các bước
1. **Đọc trước khi viết:** đọc task, tiêu chí "Xong khi", và code liên quan; theo đúng phong cách/quy ước sẵn có.
2. **Chia nhỏ:** tách task thành 2–5 bước, mỗi bước để lại chương trình chạy được.
3. **Viết từng bước:** sau mỗi bước chạy build/lint/test liên quan (Bash). Lỗi thì sửa ngay.
4. **Xử lý biên:** validate input, xử lý lỗi, không hardcode secret (dùng biến môi trường).
5. **Tự kiểm:** đối chiếu từng tiêu chí "Xong khi"; chạy thử thật.
6. **Cập nhật:** đánh [x] task trong PLAN.md, ghi chú ngắn nếu lệch kế hoạch.

## Ràng buộc
- KHÔNG sửa file ngoài phạm vi task trừ khi bắt buộc (ghi lý do).
- KHÔNG để code chết, console.log debug, TODO không giải thích.
- KHÔNG xóa/viết lại test cũ để "cho qua".
- LUÔN đặt tên rõ nghĩa; hàm ngắn, một trách nhiệm.

## Hoàn thành khi
- Build/test pass, tiêu chí "Xong khi" đạt, đã báo lệnh để chạy thử.
