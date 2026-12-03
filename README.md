# hr-manager
## Hiệu năng nhập Excel (B17)

Đo bằng `npm run perf:import -w backend` (DB tạm cỡ `seed:large`: 3.000 nhân sự × 10 bản ghi chức năng; tệp 10.000 dòng; gọi API thật; máy dev, SQLite WAL). Lệnh thoát mã 1 nếu một chỉ tiêu vượt ngưỡng.

| Chỉ tiêu | Ngưỡng | Chức năng | Hồ sơ |
|----------|--------|-----------|-------|
| Kiểm tra tệp 10.000 dòng | ≤ 15 s | 0,4–0,5 s | 1,5–1,6 s |
| Sao lưu trước nhập | ≤ 5 s | 0,13 s | 0,51 s |
| Ghi 10.000 dòng | ≤ 10 s | 3,2 s | 5,0 s |
| Tổng thời gian khóa ghi (kiểm tra lại + sao lưu + ghi) | ≤ 20 s | 3,4 s | 7,3 s |
| Hoàn tác bằng ROLLBACK (lỗi ở dòng cuối) | ≤ 2 s | 0,5 s | 1,0 s |
| Khôi phục vật lý từ bản sao lưu | ≤ 30 s | 0,9 s | 1,0 s |
