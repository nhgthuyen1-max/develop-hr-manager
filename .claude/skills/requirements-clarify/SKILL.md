---
name: requirements-clarify
description: Làm rõ yêu cầu mơ hồ thành đặc tả có tiêu chí nghiệm thu. Dùng khi bắt đầu tính năng/dự án mới hoặc yêu cầu chưa rõ.
---

# Làm rõ yêu cầu

**Đầu vào:** yêu cầu thô của người dùng + code hiện có (nếu có).
**Đầu ra:** phần "Yêu cầu" trong `docs/PLAN.md`.

## Các bước
1. **Mục tiêu:** viết 1–2 câu "Ai dùng, để làm gì, thành công trông như thế nào".
2. **Phạm vi:** liệt kê *Trong phạm vi* và *Ngoài phạm vi* (bắt buộc có cả hai).
3. **User stories:** "Là [vai trò], tôi muốn [hành động] để [lợi ích]".
4. **Tiêu chí nghiệm thu** cho mỗi story, dạng Given/When/Then — phải kiểm tra được.
5. **Ràng buộc:** công nghệ, hiệu năng, bảo mật, nền tảng, hạn chót.
6. **Giả định & Câu hỏi mở:** ghi rõ mọi điều bạn tự giả định.

## Ràng buộc
- KHÔNG dùng từ không đo được ("nhanh", "đẹp", "dễ dùng") mà không kèm con số/tiêu chí.
- LUÔN nghĩ tới trường hợp biên: dữ liệu rỗng, lỗi mạng, người dùng không có quyền, nhập sai.

## Hoàn thành khi
- Mọi story có ≥1 tiêu chí nghiệm thu kiểm tra được.
- Có mục Ngoài phạm vi và Câu hỏi mở (có thể ghi "không có").
