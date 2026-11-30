---
name: ui-ux-spec
description: Viết đặc tả UI/UX (luồng, màn hình, thành phần, trạng thái, design token, accessibility) để coder dựng giao diện chính xác.
---

# Đặc tả UI/UX

**Đầu vào:** `docs/PLAN.md`, design system hiện có (nếu có).
**Đầu ra:** `docs/UI-SPEC.md`.

## Các bước
1. **Luồng người dùng:** sơ đồ bước (A → B → C) cho mỗi user story chính.
2. **Danh sách màn hình:** mục đích, đường dẫn/route, dữ liệu hiển thị.
3. **Bố cục từng màn hình:** mockup ASCII hoặc mô tả vùng (header, nội dung, hành động chính).
4. **Thành phần:** tên component, props, biến thể; tái sử dụng tối đa.
5. **Trạng thái bắt buộc** cho mỗi màn hình: đang tải, rỗng, lỗi, thành công, không có quyền.
6. **Design token:** màu (primary, nền, chữ, lỗi), font + cỡ chữ, khoảng cách (thang 4/8px), bo góc.
7. **Responsive:** hành vi ở mobile (<640px) và desktop.
8. **Accessibility:** tương phản ≥ 4.5:1, điều hướng bàn phím, label cho input, alt cho ảnh.
9. **Microcopy:** văn bản nút, thông báo lỗi bằng ngôn ngữ người dùng.

## Ràng buộc
- KHÔNG bỏ sót trạng thái rỗng/lỗi/đang tải.
- KHÔNG dùng quá 1 hành động chính (primary) trên một vùng.
- LUÔN ưu tiên thành phần có sẵn của thư viện UI dự án.

## Hoàn thành khi
- Mỗi màn hình có bố cục + đủ 5 trạng thái + hành vi mobile.
