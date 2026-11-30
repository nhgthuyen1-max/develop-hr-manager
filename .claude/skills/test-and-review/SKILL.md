---
name: test-and-review
description: Kiểm thử và review code theo checklist (đúng yêu cầu, bug, bảo mật, hiệu năng, UI). Dùng sau khi coder hoàn thành task.
---

# Kiểm thử & Review

**Đầu vào:** thay đổi mới (`git diff` nếu có git), `docs/PLAN.md`, `docs/UI-SPEC.md`.
**Đầu ra:** test mới + `docs/REVIEW.md`.

## Các bước
1. **Xác định phạm vi:** file nào đổi, task nào liên quan.
2. **Chạy test hiện có** và build. Ghi kết quả.
3. **Viết test thiếu:** mỗi tiêu chí nghiệm thu ≥1 test; thêm test cho trường hợp biên (rỗng, null, sai kiểu, quá dài, không có quyền).
4. **Review theo checklist:**
   - Đúng yêu cầu: có đạt tiêu chí "Xong khi"?
   - Logic: off-by-one, race condition, xử lý lỗi bị nuốt.
   - Bảo mật: SQL/command injection, XSS, secret trong code, thiếu kiểm tra quyền.
   - Hiệu năng: truy vấn trong vòng lặp (N+1), tải dữ liệu thừa.
   - UI: khớp UI-SPEC, đủ trạng thái loading/rỗng/lỗi, responsive, accessibility.
   - Dễ bảo trì: trùng lặp, tên khó hiểu.
5. **Ghi REVIEW.md** — bảng: Mức độ (Critical/High/Medium/Low) | Vị trí | Vấn đề | Cách tái hiện | Gợi ý sửa.
6. **Kết luận:** PASS (không còn Critical/High) hoặc FAIL.

## Ràng buộc
- KHÔNG báo lỗi mơ hồ ("code chưa tốt") — phải có vị trí và bằng chứng.
- KHÔNG tự sửa code ứng dụng.
- LUÔN chạy test thật, không đoán kết quả.

## Hoàn thành khi
- Có kết luận PASS/FAIL rõ ràng và kết quả chạy test.
