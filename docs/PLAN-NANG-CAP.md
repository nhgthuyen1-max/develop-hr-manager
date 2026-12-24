# Kế hoạch nâng cấp — Đủ chức năng của phần mềm chuyên nghiệp quản lý viên chức nhà nước

> Phiên bản 1.0 — 2026-12-21 — Người lập: planner. Trạng thái: **chờ Thuyen chốt các câu hỏi ở mục 0 và duyệt lộ trình**.
> Đầu vào: yêu cầu của Thuyen ("lên kế hoạch cải tiến thêm phần mềm quản lý nhân sự để đảm bảo đủ các chức năng như một phần mềm chuyên nghiệp quản lý viên chức nhà nước"), `docs/PLAN.md` v3.2, `PLAN-QUY-HOACH.md`, `PLAN-DANH-MUC.md`, `PLAN-DAO-TAO.md`, `PLAN-EXCEL-DAO-TAO.md`, `UI-SPEC.md` (mục 1–26), `ADMIN-GUIDE.md`, mã nguồn tại 2026-12-21 (migration 001–011, 23 module backend).
> Tài liệu này **bổ sung**, không thay thế các PLAN cũ. Giữ nguyên mọi quy ước đã chốt: Mã CBVC là định danh nghiệp vụ; nhập chỉ `.xlsx`, có kiểm tra → xác nhận, sao lưu trước và hoàn tác; xóa mềm 2 bước + Thùng rác; cổng ghi (503 `IMPORT_IN_PROGRESS`); CSRF header; `version` khóa lạc quan; audit mọi thao tác ghi; giờ `Asia/Ho_Chi_Minh`; SQL qua Kysely, phần riêng SQLite nằm trong `dialect.ts`.
> Mã task: `NC-B..` backend, `NC-U..` thiết kế (ui-ux-designer), `NC-F..` frontend, `NC-T..` kiểm thử. Không đóng gói zip (CLAUDE.md 2026-12-09); người dùng cập nhật bằng `git pull` → cài gói → build.

---

## 0. Câu hỏi mở (★ = phương án khuyến nghị; lộ trình và task bên dưới viết theo ★)

| # | Câu hỏi | Phương án | Ảnh hưởng nếu chọn khác ★ |
|---|---|---|---|
| **Q1** | Phần mềm quản lý những đối tượng nào? | ★ **(a) Viên chức + người lao động hợp đồng** của đơn vị sự nghiệp (đơn vị y tế hiện tại). (b) Thêm cả cán bộ, công chức (Luật CBCC 80/2025/QH15: ngạch công chức, đánh giá và kỷ luật theo văn bản khác). | (b): thêm loại đối tượng ở mọi bảng quy tắc (nâng lương, đánh giá, kỷ luật), thêm khoảng +30% công sức đợt 3–5. |
| **Q2** | Lưu dữ liệu nghiệp vụ mới (hợp đồng, lương, đánh giá, biến động) như thế nào? | ★ **(a) Lai:** **bảng cố định** cho nghiệp vụ cần tính toán hoặc nhắc việc (Hợp đồng, Quá trình lương, Đánh giá, Biến động). **Khen thưởng, Kỷ luật, Chứng chỉ hành nghề giữ là chức năng động**, ADMIN chỉ định trường nguồn (giống "Nguồn dữ liệu tiêu chí"). (b) Mọi thứ là chức năng động + cấu hình nguồn. (c) Mọi thứ là bảng cố định. | (b): không kiểm được ràng buộc (chồng hợp đồng, bậc vượt số bậc), engine nâng lương phức tạp và dễ sai. (c): phải chuyển dữ liệu Khen thưởng/Kỷ luật đang có, thêm 1 đợt chuyển đổi. |
| **Q3** | Có tính **tiền lương** (bảng lương tháng) không? | ★ **Không.** Chỉ theo dõi **ngạch/bậc nghề nghiệp, bậc lương, hệ số, % phụ cấp thâm niên vượt khung (TNVK), mốc nâng lương** và lập danh sách đến hạn. Tiền lương do phần mềm kế toán tính. | Tính tiền lương: thêm phụ cấp, khấu trừ BHXH, thuế, kỳ lương. Là một phân hệ riêng (≥ 25 phiên), không khuyến nghị. |
| **Q4** | Từ 01/7/2026, NĐ 232/2026 bỏ **hạng chức danh nghề nghiệp** và chuyển sang **vị trí việc làm + 5 bậc nghề nghiệp**. Hồ sơ và báo cáo xử lý thế nào? | ★ Thêm vào hồ sơ **Vị trí việc làm** (danh mục) và **Bậc nghề nghiệp (1–5)**. Giữ Chức danh nghề nghiệp (CDNN) cũ làm dữ liệu lịch sử. Biểu 0208b vẫn giữ cột "Hạng I–V" cho tới khi Bộ Nội vụ sửa mẫu. Ở Cấu hình báo cáo, ADMIN chọn lấy cột theo **Hạng của CDNN (như hiện nay)** hoặc theo **Bậc nghề nghiệp** (ánh xạ Bậc 5→Hạng I … Bậc 1→Hạng V, sửa được). | Không thêm VTVL/bậc: hồ sơ lệch quy định hiện hành từ 01/7/2026, và đơn vị phải phê duyệt VTVL chậm nhất **01/7/2027**. |
| **Q5** | Đánh giá, xếp loại viên chức (NĐ 233/2026: chấm điểm theo tháng hoặc quý, xếp loại năm, thang 100 điểm) làm đến đâu? | ★ **Lưu kết quả**: điểm và mức xếp loại **của năm** (bắt buộc) và **của quý/tháng** (tùy chọn). Nhập tay hoặc nhập Excel. Phần mềm tự suy ra mức từ điểm theo ngưỡng cấu hình được. **Không** làm quy trình tự chấm → thủ trưởng duyệt nhiều cấp. | Làm quy trình duyệt nhiều cấp: cần tài khoản cho từng viên chức (tự phục vụ), +15 phiên, vượt mô hình 30 tài khoản. |
| **Q6** | Có **phân quyền theo đơn vị/khoa** và vai trò **chỉ xem** không? (Luật BVDLCN: chỉ xử lý dữ liệu cá nhân trong phạm vi cần thiết.) | ★ **Có.** Mỗi USER được gán phạm vi (toàn đơn vị, hoặc một số đơn vị/khoa); thêm vai trò **VIEWER** (chỉ xem trong phạm vi); thêm quyền **"Xem dữ liệu nhạy cảm"** (CCCD, BHXH, BHYT, điện thoại, địa chỉ). ADMIN giữ toàn quyền. | Không làm: bỏ NC-B02–B04, NC-B06, NC-F01, NC-F03 (−8 phiên). Mọi USER vẫn thấy toàn bộ 3.000 hồ sơ, rủi ro tuân thủ BVDLCN. |
| **Q7** | Xác thực 2 lớp (2FA)? | ★ **TOTP** (ứng dụng Google/Microsoft Authenticator, chạy offline). **Bắt buộc với ADMIN, tùy chọn với USER** (ADMIN bật bắt buộc cho từng tài khoản). Có 10 mã khôi phục dùng 1 lần. | Không làm: bỏ NC-B08, NC-F02 (−3 phiên). |
| **Q8** | Bật HTTPS trong LAN? (Hiện là HTTP, cookie `secure:false`; PLAN Q3 cũ để "không bắt buộc".) | ★ **Có, mặc định khi cài mới.** Dùng chứng chỉ do IT cấp hoặc chứng chỉ tự ký, có hướng dẫn cài chứng chỉ gốc vào máy trạm. HTTP tự chuyển sang HTTPS. Bản đang chạy HTTP vẫn chạy được cho tới khi IT cấu hình. | Giữ HTTP: mật khẩu và dữ liệu cá nhân truyền dạng rõ trong LAN. |
| **Q9** | Xuất **Sơ yếu lý lịch mẫu 2C** dạng gì? | ★ **`.docx`** (sửa tiếp được trong Word) **và trang in HTML** (Ctrl+P → in/PDF). Không tự sinh PDF ở máy chủ. | Sinh PDF ở máy chủ: cần trình duyệt headless (~150 MB) trên Windows Server, khó cài offline. |
| **Q10** | Kết nối **CSDL quốc gia về CBCCVC** (NĐ 27/2026: cập nhật biến động trong 3 ngày làm việc)? | ★ **Chưa kết nối trực tiếp** (máy chủ chạy LAN, không có Internet; đặc tả kết nối chưa có). Đợt này **chuẩn hóa trường dữ liệu** (số định danh cá nhân 12 số, VTVL, bậc…) và có **danh sách biến động chờ cập nhật lên CSDL quốc gia** để cán bộ nhập tay lên hệ thống quốc gia rồi đánh dấu "đã cập nhật". Xuất tệp theo cấu trúc chuẩn khi Bộ Nội vụ công bố đặc tả. | Kết nối trực tiếp: cần Internet hoặc trục liên thông, chứng thư số, đặc tả API. Hiện chưa khả thi. |
| **Q11** | Nghỉ phép, chấm công, nghỉ thai sản, quá trình đóng BHXH? | ★ **Ngoài phạm vi lần nâng cấp này** (P3). Chỉ lưu các mốc ảnh hưởng tới nghiệp vụ (ví dụ "nghỉ không lương" làm lùi mốc nâng lương) dưới dạng **biến động có khoảng thời gian** (NC-B25). | Làm chấm công/phép: phân hệ riêng (≥ 20 phiên), thường đã có ở phần mềm chấm công/kế toán. |
| **Q12** | Các mốc nhắc việc (số ngày báo trước)? | ★ **Cấu hình được** ở trang Tham số nghiệp vụ. Mặc định: thông báo nghỉ hưu trước **6 tháng**, ra quyết định nghỉ hưu trước **3 tháng**; hợp đồng hết hạn trước **60 ngày**; đến hạn nâng lương trước **60 ngày**; kỷ luật hết hiệu lực trước **30 ngày**; nhiệm kỳ bổ nhiệm/quy hoạch hết trước **90 ngày**. | — |
| **Q13** | Quy tắc nâng bậc lương (thời gian giữ bậc, kéo dài do kỷ luật hoặc không hoàn thành nhiệm vụ, nâng trước hạn)? | ★ **Bảng quy tắc cấu hình được** (mặc định theo quy định hiện hành mà Thuyen xác nhận, xem R3). Phần mềm **chỉ đề xuất** danh sách đủ điều kiện kèm lý do. Người dùng **xác nhận** rồi mới ghi quá trình lương. Nâng lương trước hạn: chỉ đánh dấu và ghi nhận, không tự xét tỷ lệ. | Tự động ghi nâng lương: rủi ro sai do dữ liệu kỷ luật/đánh giá thiếu. |
| **Q14** | DB thật đang có chức năng động tự tạo như "Diễn biến lương", "Hợp đồng", "Đánh giá" có dữ liệu không? | ★ Chạy **NC-B00** (báo cáo khảo sát, chỉ đọc) trên DB thật trước Đợt 2. Có dữ liệu thì thêm bước chuyển đổi một lần (dry-run → chuyển, như `CATALOG_UNIFY_V1`), **không xóa** chức năng cũ. | — |

---

## 1. Yêu cầu

### 1.1 Mục tiêu
**Ai dùng:** phòng Tổ chức cán bộ (USER), lãnh đạo/khoa phòng được xem (VIEWER, mới), quản trị (ADMIN) của đơn vị sự nghiệp y tế khoảng 3.000 nhân sự, khoảng 30 tài khoản, chạy trong LAN trên máy chủ Windows (Node 22, SQLite).
**Để làm gì:** ngoài hồ sơ, đào tạo và quy hoạch đã có, phần mềm cần theo dõi đủ **vòng đời viên chức theo pháp luật hiện hành (từ 01/7/2026)**: hợp đồng làm việc → xếp lương, vị trí việc làm, bậc nghề nghiệp → nâng lương → đánh giá, xếp loại hằng năm → khen thưởng, kỷ luật (và hệ quả) → biến động (điều động, biệt phái, thôi việc, nghỉ hưu). Phần mềm **tự nhắc việc đến hạn**, xuất **hồ sơ mẫu và báo cáo**, và **bảo vệ dữ liệu cá nhân** theo Luật BVDLCN.
**Thành công khi:**
- Không bỏ sót việc đến hạn: với dữ liệu kiểm thử có đủ ca biên, trang Nhắc việc liệt kê **100%** người đến tuổi nghỉ hưu, hợp đồng sắp hết hạn, người đến hạn nâng lương hoặc phụ cấp TNVK và kỷ luật sắp hết hiệu lực, trong khoảng thời gian chọn. Ngày tính ra khớp bảng kết quả kỳ vọng do Thuyen duyệt (NC-T02, NC-T03).
- Cán bộ TCCB lập được danh sách nâng lương của một quý cho 3.000 người trong ≤ 1 s, xác nhận hàng loạt ≤ 200 người trong 1 thao tác (toàn bộ hoặc không).
- Xuất Sơ yếu lý lịch 2C của 1 người trong ≤ 3 s; 200 người trong ≤ 60 s.
- USER có phạm vi khoa A **không xem, tìm, xuất, thống kê hoặc nhập** được hồ sơ ngoài phạm vi (kiểm bằng ma trận test ở mọi API đọc/ghi).
- Mọi lần xem hồ sơ, xuất Excel/2C và hiện dữ liệu nhạy cảm đều có trong Nhật ký.
- Hiệu năng hiện có không giảm: danh sách/tìm kiếm p95 ≤ 300 ms với 30 phiên đồng thời, kể cả khi bật phạm vi.

### 1.2 Trong phạm vi
1. **Nền tảng:** Tham số nghiệp vụ (ADMIN cấu hình mốc nhắc, lộ trình tuổi hưu, ngưỡng điểm đánh giá, quy tắc nâng lương); khảo sát dữ liệu (NC-B00).
2. **Bảo mật & BVDLCN:** phân quyền theo phạm vi đơn vị/khoa; vai trò VIEWER; quyền xem dữ liệu nhạy cảm (che/hiện); nhật ký truy cập (xem hồ sơ, xuất, in, hiện dữ liệu nhạy cảm, đăng nhập thành công); HTTPS; 2FA TOTP; chính sách mật khẩu.
3. **Nhắc việc tập trung:** trang Nhắc việc, widget trên Tổng quan, đánh dấu "đã xử lý"; nhắc theo **trường ngày của chức năng động bất kỳ** (ví dụ ngày hết hạn chứng chỉ hành nghề).
4. **Nghỉ hưu:** tính ngày đủ tuổi và thời điểm nghỉ hưu theo lộ trình; danh sách nghỉ hưu dự kiến theo năm.
5. **Hợp đồng làm việc / hợp đồng lao động / hợp đồng dịch vụ:** quá trình hợp đồng, cảnh báo hết hạn, nhập Excel.
6. **Lương:** bảng ngạch/nhóm lương, bậc, hệ số; vị trí việc làm và bậc nghề nghiệp; quá trình lương; engine đề xuất nâng bậc thường xuyên và phụ cấp TNVK; xác nhận hàng loạt; nhập Excel.
7. **Đánh giá, xếp loại:** kết quả năm (và quý/tháng nếu có); thống kê tỷ lệ; ảnh hưởng tới nâng lương và cảnh báo.
8. **Khen thưởng, kỷ luật:** cấu hình nguồn từ chức năng động; hệ quả kỷ luật (kéo dài nâng lương, thời hạn hiệu lực 12 tháng); báo cáo.
9. **Biến động nhân sự:** tuyển dụng/tiếp nhận, điều động nội bộ, biệt phái (có thời hạn), chuyển công tác, thôi việc, nghỉ hưu, từ trần, nghỉ không lương. Lý do nghỉ; báo cáo tăng/giảm; danh sách chờ cập nhật CSDL quốc gia.
10. **Báo cáo, biểu mẫu:** biểu số lượng, chất lượng viên chức theo TT 18/2025/TT-BNV (mẫu lấy nguyên văn và Thuyen duyệt trước khi code); Sơ yếu lý lịch 2C (`.docx` + trang in); danh sách trích ngang; báo cáo nâng lương, nghỉ hưu, biến động, đánh giá.
11. **P2:** theo dõi kê khai tài sản, thu nhập hằng năm (NĐ 164/2026); nhắc bổ nhiệm lại khi hết thời hạn giữ chức vụ; sao lưu nhân bản sang ổ thứ hai, cảnh báo sao lưu cũ, mã hóa bản sao lưu; Tổng quan mở rộng.

### 1.3 Ngoài phạm vi
- Tính tiền lương, bảng lương, thuế TNCN, khấu trừ BHXH (Q3).
- Nghỉ phép, chấm công, ca trực, nghỉ thai sản chi tiết, quá trình đóng BHXH/BHYT theo tháng (Q11). Vẫn giữ các cột số sổ BHXH, thẻ BHYT đang có.
- Kết nối trực tiếp CSDL quốc gia, VNeID, VssID, trục liên thông (Q10); SSO/AD; gửi email/SMS (không có Internet).
- Quy trình tuyển dụng đầy đủ (thông báo, nhận hồ sơ dự tuyển, chấm thi). Chỉ ghi nhận **kết quả tuyển dụng** (hình thức, ngày, quyết định) dưới dạng biến động.
- Quy trình duyệt nhiều cấp cho đánh giá/kỷ luật/khen thưởng; chữ ký số; cổng tự phục vụ cho viên chức (P3).
- Theo dõi chi tiết đảng viên, công đoàn ngoài chức năng "Đảng/Đoàn" hiện có (P3).
- Đánh giá tác động xử lý dữ liệu cá nhân (hồ sơ DPIA): là **tài liệu** của đơn vị, phần mềm chỉ cung cấp nhật ký và cấu hình làm bằng chứng.
- Nhiều máy chủ, cloud, ứng dụng di động, PostgreSQL.

### 1.4 User stories & tiêu chí nghiệm thu
Quy ước chung cho mọi story: chưa đăng nhập → 401; thiếu CSRF → 403; cổng ghi đóng → 503 `IMPORT_IN_PROGRESS`; `version` cũ → 409; hồ sơ ngoài phạm vi → **404** (không lộ sự tồn tại); VIEWER gửi request ghi → 403; danh sách rỗng → 200 `data: []` và giao diện hiện "Chưa có dữ liệu"; lỗi mạng → thông báo + nút Thử lại.

**NC-US01 Tham số nghiệp vụ.** Là ADMIN, tôi muốn chỉnh mốc nhắc, lộ trình tuổi hưu, ngưỡng điểm đánh giá, quy tắc nâng lương mà không sửa code.
- Given ADMIN đổi "Hợp đồng: báo trước" từ 60 thành 90 ngày When lưu → 200, audit `UPDATE` entity `business_setting`; lần gọi `/api/reminders` sau đó dùng 90.
- Given giá trị sai (số ngày < 0 hoặc > 730; ngưỡng điểm không giảm dần 90 > 70 > 50; số tháng của tuổi hưu > 11) → 400 lỗi theo trường. USER/VIEWER PUT → 403; GET → 200 (chỉ đọc).

**NC-US02 Phạm vi dữ liệu.** Là ADMIN, tôi muốn giới hạn mỗi USER/VIEWER vào đơn vị/khoa được giao.
- Given USER U có phạm vi {Khoa A} When `GET /api/employees` → chỉ người có `department_id` = A; `GET /api/employees/:id` của người khoa B → 404; `by-code` mã khoa B → 404; xuất Excel, thống kê, rà soát thiếu, đào tạo, quy hoạch, nhắc việc, báo cáo chỉ tính người trong phạm vi.
- Given U nhập Excel có dòng Mã CBVC thuộc khoa B → lỗi dòng "Mã CBVC không tồn tại hoặc ngoài phạm vi quản lý"; tạo hồ sơ mới vào khoa B → 400 `departmentId`.
- Given tài khoản chưa gán phạm vi → mặc định **toàn đơn vị** (giữ hành vi cũ cho tài khoản hiện có). ADMIN luôn toàn quyền.
- Given VIEWER When gửi bất kỳ POST/PUT/PATCH/DELETE (trừ đăng xuất, đổi mật khẩu của mình, 2FA của mình) → 403.

**NC-US03 Dữ liệu nhạy cảm.** Là người dùng không có quyền "Xem dữ liệu nhạy cảm", tôi chỉ thấy bản che.
- Given không có quyền When xem hồ sơ/danh sách/xuất Excel → `idNumber` dạng `*********123` (giữ 3 số cuối); `socialInsuranceNo`, `healthInsuranceNo`, `phone`, `permanentAddress`, `temporaryAddress` bị che tương tự; tìm theo CCCD đầy đủ vẫn ra kết quả nhưng hiển thị bản che.
- Given có quyền When bấm "Hiện" → `POST /api/employees/:id/reveal` trả giá trị đầy đủ và ghi audit `REVEAL`; xuất Excel đầy đủ ghi audit `EXPORT` kèm `sensitive=true`.

**NC-US04 Nhật ký truy cập.** Là ADMIN, tôi muốn biết ai đã xem, xuất hoặc in dữ liệu cá nhân.
- Mở trang hồ sơ → 1 dòng `VIEW` (cùng người, cùng hồ sơ trong 15 phút chỉ ghi 1 lần). Xuất Excel/2C/in → `EXPORT`/`PRINT` kèm bộ lọc và số người. Đăng nhập thành công → `LOGIN`. Trang Nhật ký lọc được theo các hành động mới. Nhật ký vẫn chỉ đọc.

**NC-US05 Đăng nhập an toàn.** Là ADMIN, tôi muốn bắt buộc 2FA và HTTPS.
- Given tài khoản bật 2FA When đăng nhập đúng mật khẩu → 200 `{ twoFactorRequired: true }`, chưa tạo phiên đầy đủ; nhập mã TOTP đúng (lệch ±30 s) → 200 phiên; sai 5 lần/15 phút → 429; mã khôi phục dùng được 1 lần (lần 2 → 401).
- Given ADMIN chưa bật 2FA mà tham số "Bắt buộc 2FA với ADMIN" = bật → sau đăng nhập bị chuyển tới trang thiết lập 2FA; mọi API khác → 403 `TWO_FACTOR_SETUP_REQUIRED`.
- Given `.env` có `HTTPS_CERT_FILE`/`HTTPS_KEY_FILE` hợp lệ → dịch vụ nghe HTTPS, cookie `Secure`, cổng HTTP (nếu bật) trả 301 sang HTTPS; tệp chứng chỉ sai → dịch vụ không khởi động, log `fatal` nêu rõ tệp.

**NC-US06 Nghỉ hưu.** Là cán bộ TCCB, tôi muốn biết ai sắp đến tuổi nghỉ hưu để thông báo và ra quyết định đúng hạn.
- Given nam sinh 15/03/1965, lộ trình mặc định (nam: 60 tuổi 3 tháng năm 2021, +3 tháng/năm tới 62; nữ: 55 tuổi 4 tháng năm 2021, +4 tháng/năm tới 60) → hệ thống trả ngày đủ tuổi và **thời điểm nghỉ hưu** đúng bảng kỳ vọng do Thuyen duyệt (NC-T02 có ≥ 15 ca gồm sinh 29/02, sinh cuối tháng, nữ/nam, năm chuyển tiếp).
- Hồ sơ có "Ngày nghỉ hưu điều chỉnh" (kéo dài/nghỉ sớm theo quyết định) → dùng ngày này, hiện nhãn "Điều chỉnh".
- Trang Nhắc việc liệt kê người có thời điểm nghỉ hưu trong [hôm nay, hôm nay + mốc]; người đã nghỉ (`LEFT`) hoặc đã xóa không xuất hiện. Thiếu ngày sinh hợp lệ → không tính, có ở Rà soát thiếu.
- Danh sách nghỉ hưu dự kiến năm N xuất Excel đúng số người.

**NC-US07 Hợp đồng.** Là cán bộ TCCB, tôi muốn quản lý quá trình hợp đồng và được nhắc khi sắp hết hạn.
- Tạo hợp đồng (loại*, số, ngày ký, từ ngày*, đến ngày, người ký, tệp) → 201. Loại "không xác định thời hạn" mà có "đến ngày" → 400. "Đến ngày" < "từ ngày" → 400. Hai hợp đồng còn hiệu lực chồng thời gian của cùng người → 409 "Trùng thời gian với hợp đồng số …".
- Hợp đồng có thời hạn, hết hạn trong mốc nhắc, và người đó chưa có hợp đồng nối tiếp → xuất hiện ở Nhắc việc. Đã có hợp đồng nối tiếp → không xuất hiện.
- Nhập Excel hợp đồng theo quy trình chung (kiểm tra → xác nhận, sao lưu trước, toàn bộ hoặc không).

**NC-US08 Vị trí việc làm & bậc nghề nghiệp.** Là cán bộ TCCB, tôi muốn ghi vị trí việc làm và bậc nghề nghiệp (1–5) của viên chức theo NĐ 232/2026.
- Danh mục hệ thống "Vị trí việc làm" có trường "Bậc tối thiểu", "Bậc tối đa". Gán bậc ngoài khoảng → 400. Lọc và thống kê theo VTVL/bậc ở danh sách và thống kê.
- Thống kê số người theo bậc trong đơn vị so với trần tỷ lệ cấu hình được (mặc định bậc cao nhất ≤ 30%, bậc kế tiếp ≤ 50%; bật/tắt theo loại tự chủ). Vượt → cảnh báo, không chặn.

**NC-US09 Quá trình lương & nâng lương.** Là cán bộ TCCB, tôi muốn phần mềm đề xuất danh sách đến hạn nâng bậc lương/TNVK để lập tờ trình.
- Bảng ngạch: mỗi nhóm có số bậc, hệ số từng bậc, thời gian giữ bậc (tháng), có TNVK hay không. Quá trình lương ghi: ngày hưởng*, nhóm*, bậc*, hệ số (mặc định lấy theo bảng, lưu **chốt** tại thời điểm ghi), % TNVK, số/ngày QĐ, lý do. Bậc > số bậc của nhóm → 400; trùng ngày hưởng → 409.
- Đề xuất: ngày đủ điều kiện = ngày hưởng bậc hiện tại + thời gian giữ bậc + tháng kéo dài (theo kỷ luật có hiệu lực trong thời gian giữ bậc và theo năm "Không hoàn thành nhiệm vụ", cấu hình ở Q13) + thời gian nghỉ không lương. Ở bậc cuối: TNVK 5% sau đủ thời gian giữ bậc, sau đó mỗi năm +1%.
- `GET /api/salary/raise-candidates?from&to` trả mỗi người: bậc/hệ số hiện tại, đề xuất mới, ngày đủ điều kiện, **giải thích** (các khoản cộng/trừ tháng). Người thiếu quá trình lương → không đề xuất, có ở Rà soát thiếu.
- Xác nhận hàng loạt (≤ 200 người, cùng số/ngày QĐ) → tạo bản ghi mới cho mọi người trong 1 transaction; 1 người lỗi (ví dụ đã có bản ghi cùng ngày) → 409, không ghi ai. Audit mỗi bản ghi.

**NC-US10 Đánh giá, xếp loại.** Là cán bộ TCCB, tôi muốn lưu kết quả đánh giá năm (và quý/tháng nếu có) để làm căn cứ nâng lương, quy hoạch, thôi việc.
- Tạo kết quả (năm*, kỳ: NĂM/QUÝ 1–4/THÁNG 1–12, điểm 0–100 tùy chọn, mức*) → 201. Có điểm mà không có mức → mức tự suy theo ngưỡng (mặc định ≥ 90 HTXS; 70–<90 HTT; 50–<70 HTNV; < 50 KHT). Mức khác mức suy ra từ điểm → bắt buộc nhập "Lý do điều chỉnh", nếu không → 400. Trùng (người, năm, kỳ) → 409.
- Thống kê theo năm và đơn vị/khoa: số và % từng mức; người chưa có kết quả năm. Viên chức có 2 năm liên tiếp "Không hoàn thành nhiệm vụ" → xuất hiện ở Nhắc việc loại "Xem xét bố trí/cho thôi việc".
- Nhập Excel kết quả đánh giá theo quy trình chung.

**NC-US11 Kỷ luật & khen thưởng (cấu hình nguồn).** Là ADMIN, tôi muốn chỉ định chức năng/trường Kỷ luật và Khen thưởng đang dùng để phần mềm tính hệ quả.
- ADMIN chọn chức năng + trường Hình thức (danh mục), Ngày hiệu lực, Ngày hết hiệu lực (tùy chọn) → lưu. Chọn trường sai kiểu → 400. Với mỗi hình thức kỷ luật đặt "Kéo dài nâng lương (tháng)" và "Thời gian hiệu lực (tháng, mặc định 12)".
- Bản ghi kỷ luật không có Ngày hết hiệu lực → coi là ngày hiệu lực + thời gian hiệu lực. Kỷ luật sắp hết hiệu lực → Nhắc việc. Engine nâng lương dùng các giá trị này (NC-US09).
- Báo cáo khen thưởng/kỷ luật theo năm × hình thức × khoa, xuất Excel.

**NC-US12 Biến động nhân sự.** Là cán bộ TCCB, tôi muốn ghi một biến động kèm quyết định và để hệ thống tự cập nhật hồ sơ.
- Ghi "Nghỉ hưu"/"Thôi việc"/"Chuyển công tác"/"Buộc thôi việc"/"Từ trần" có ngày hiệu lực → cùng transaction: `status=LEFT`, `left_date`, `left_reason` tương ứng; audit cả 2. Ngày hiệu lực < ngày vào làm → 400. Ghi lần 2 cho người đã nghỉ → 409.
- "Điều động nội bộ" (đổi khoa/đơn vị) → cập nhật `unit_id`/`department_id`, khoa phải thuộc đơn vị. "Biệt phái" bắt buộc có "đến ngày", sắp hết → Nhắc việc. "Nghỉ không lương" có từ–đến → engine lương cộng thời gian này.
- Hủy (xóa mềm) biến động gần nhất đã làm đổi trạng thái → hồ sơ trở lại trạng thái trước (chỉ ADMIN, 2 bước). Hủy biến động không phải gần nhất → 409.
- Mỗi biến động có cờ "Đã cập nhật CSDL quốc gia" + ngày. Danh sách "Chờ cập nhật" có cột "Quá 3 ngày làm việc" (ngày làm việc = trừ Thứ 7, Chủ nhật; ngày lễ nhập ở Tham số).
- Báo cáo tăng/giảm theo kỳ: tổng đầu kỳ + tăng − giảm = tổng cuối kỳ (tự kiểm, lệch thì hiện cảnh báo).

**NC-US13 Sơ yếu lý lịch 2C & in ấn.** Là cán bộ TCCB, tôi muốn xuất 2C của một hoặc nhiều người.
- `GET /api/employees/:id/profile-2c.docx` → tệp `.docx` mở được bằng Word, đúng bố cục mẫu đã duyệt (`docs/MAU-2C.md`); mục không có dữ liệu để trống (không in "null"/"undefined"); có ảnh nếu có. Chọn ≤ 200 người → `.zip`; > 200 → 400. Audit `EXPORT`.
- Trang in `/employees/:id/print/2c` in A4 đúng lề; danh sách trích ngang in theo bộ lọc đang chọn (≤ 5.000 người).

**NC-US14 Báo cáo số lượng, chất lượng viên chức (TT 18/2025).** Là cán bộ TCCB, tôi muốn xuất biểu báo cáo Bộ Nội vụ về số lượng, chất lượng viên chức từ dữ liệu hồ sơ.
- Bố cục (mã dòng, cột) lấy **nguyên văn** phụ lục TT 18/2025/TT-BNV vào `docs/MAU-BNV-<mã>.md`, Thuyen duyệt trước khi code. Xem trước có số và danh sách người thiếu dữ liệu; xuất chính thức bị chặn khi còn thiếu, cho xuất "BẢN NHÁP" (cùng cơ chế 0208b). Tự kiểm tổng dòng = tổng dòng con.

**NC-US15 Nhắc việc tập trung.** Là USER, tôi muốn mở một trang thấy mọi việc đến hạn trong phạm vi của mình.
- `/reminders`: nhóm theo loại, mỗi dòng có Mã CBVC, họ tên, khoa, ngày đến hạn, số ngày còn lại (âm = quá hạn), liên kết mở đúng tab hồ sơ. Lọc theo loại, khoa, khoảng ngày; xuất Excel.
- "Đánh dấu đã xử lý" (kèm ghi chú) → ẩn dòng đó (cùng loại, người, ngày đến hạn); dữ liệu nguồn đổi làm ngày đến hạn đổi → dòng hiện lại. Widget Tổng quan hiện số theo loại, dùng `/api/reminders/summary` ≤ 500 ms với 3.000 người.
- ADMIN thêm "Nhắc theo trường ngày": chọn chức năng + trường kiểu Ngày + số ngày báo trước + tên loại nhắc (ví dụ "Chứng chỉ hành nghề hết hạn") → xuất hiện như loại nhắc mới. Xóa trường đang dùng → bị chặn (409, như quy tắc nơi đang dùng).

**NC-US16 (P2) Kê khai tài sản, thu nhập.** Là cán bộ TCCB, tôi muốn biết ai phải kê khai hằng năm và ai đã nộp.
- Danh mục Chức vụ có trường "Phải kê khai hằng năm". ADMIN tạo đợt kê khai (năm, hạn nộp) → danh sách đối tượng = người đang làm có chức vụ được đánh dấu (cộng thêm người được thêm tay). Đánh dấu đã nộp (ngày) / chưa nộp. Quá hạn → Nhắc việc. Tạo đợt trùng năm → 409.

**NC-US17 (P2) Sao lưu nâng cao.** Là ADMIN, tôi muốn có bản sao lưu ở ổ thứ hai và được cảnh báo khi sao lưu không chạy.
- `BACKUP_MIRROR_DIR` có giá trị → mỗi bản sao lưu hằng ngày/thủ công được chép sang; chép lỗi → cảnh báo ở Hệ thống và Tổng quan (ADMIN), không làm hỏng bản chính. Bản mới nhất cũ hơn 26 giờ → cảnh báo. `BACKUP_ENCRYPTION_KEY` có giá trị → bản sao lưu được mã hóa (AES-256-GCM, đuôi `.db.enc`); `restore.cmd` giải mã được; sai khóa → báo lỗi, không ghi đè DB.

### 1.5 Ràng buộc
- Công nghệ giữ nguyên: Node 22, Express 4, better-sqlite3 + Kysely, React 18, TanStack Query, Tailwind; thư viện mới phải **thuần JS, chạy offline**: `docx` (xuất Word), `otplib` (TOTP), `qrcode` (QR thiết lập 2FA, sinh ở máy chủ). Không gọi tài nguyên Internet.
- Mọi quy tắc ngày là **hàm thuần** nhận `today` từ ngoài (test cố định ngày), giờ VN, ngày dạng `YYYY-MM-DD`.
- Hiệu năng (dữ liệu `seed:large`, 30 phiên): danh sách/tìm kiếm p95 ≤ 300 ms (kể cả có phạm vi); `/api/reminders/summary` ≤ 500 ms; `raise-candidates` cả đơn vị ≤ 1 s; báo cáo năm ≤ 2 s; 2C 1 người ≤ 3 s.
- Bảo mật: phạm vi kiểm ở **backend** cho mọi endpoint; 404 cho hồ sơ ngoài phạm vi; khóa bí mật TOTP lưu mã hóa bằng khóa dẫn xuất từ `SESSION_SECRET` (hoặc `APP_ENCRYPTION_KEY`); mã khôi phục lưu hash.
- Migration mới đánh số `012`–`018` theo mục 4.2; mọi migration đổi CHECK (ví dụ hành động audit) dùng cách dựng lại bảng như `006`; tự sao lưu trước migrate (đã có `migrate-safely.ts`).
- Tương thích ngược: tài khoản hiện có không bị khóa ngoài ý muốn (phạm vi mặc định = toàn đơn vị; 2FA bắt buộc chỉ bật sau khi ADMIN chủ động bật tham số).

---

## 2. Hiện trạng (kiểm trong mã ngày 2026-12-21)

Đã có: đăng nhập bcrypt + phiên cookie, khóa tạm khi sai 5 lần, bắt đổi mật khẩu lần đầu; 2 vai trò ADMIN/USER; hồ sơ thông tin chung (`employees`, khoảng 45 cột, gồm CCCD, số sổ BHXH, ngày tham gia BHXH, số thẻ BHYT, dân tộc, tôn giáo…), Mã CBVC; **chức năng động** (9 chức năng mặc định: Trình độ chuyên môn, Quá trình công tác, Khen thưởng, Kỷ luật [có "Ngày hết hiệu lực"], Tài sản, Thu nhập, Gia đình, Đảng/Đoàn, Tập tin đính kèm) + danh mục động có trường và liên kết; nhập Excel có sao lưu và hoàn tác; xuất Excel; Tổng quan (`DashboardPage`) và Thống kê (khoa, loại NV, giới tính, nhóm tuổi); Rà soát thông tin còn thiếu; Quy hoạch – tiêu chuẩn chức vụ – rà soát; Đào tạo, bồi dưỡng + biểu BNV 0208b; Nhật ký (CREATE/UPDATE/DELETE/RESTORE/LOGIN_FAILED/BACKUP/IMPORT/IMPORT_ROLLBACK/PURGE); Thùng rác + xóa vĩnh viễn; sao lưu hằng ngày/thủ công/trước nhập + `restore.cmd`; Thư viện tệp.
Chưa có: hợp đồng, lương (chỉ có ví dụ "Diễn biến lương" trong `seed:demo`, không có ở bản cài thật), vị trí việc làm/bậc nghề nghiệp, đánh giá, biến động có quyết định (chỉ `status WORKING|LEFT` + `left_date`), nghỉ hưu, nhắc việc, phân quyền theo phạm vi, nhật ký xem/xuất, che dữ liệu, HTTPS (cookie `secure:false`), 2FA, in/xuất 2C, biểu BNV ngoài 0208b.

---

## 3. Ma trận đối chiếu

Ký hiệu: **CÓ** đã có · **1P** có một phần · **CHƯA** chưa có. Ưu tiên: **P1** bắt buộc theo pháp luật (đơn vị có nghĩa vụ thực hiện đúng hạn, phần mềm cần hỗ trợ) · **P2** nên có · **P3** tốt nếu có. Công sức tính theo **phiên coder** (1 phiên ≈ 1 task): S ≤ 3 · M 4–8 · L 9–15.

| # | Nhóm chức năng | Hiện trạng | Ưu tiên | Căn cứ chính | Công sức | Phụ thuộc | Đợt |
|---|---|---|---|---|---|---|---|
| 1 | Hồ sơ thông tin chung + chức năng động, Mã CBVC | CÓ | — | Luật VC 2025 Đ41 | — | — | — |
| 2 | Số định danh cá nhân (CCCD 12 số) làm mã hồ sơ điện tử | 1P (CCCD nhận 9 hoặc 12 số, không bắt buộc) | P1 | NĐ 27/2026 | S | — | 6 |
| 3 | Vị trí việc làm + bậc nghề nghiệp 1–5 | CHƯA (có CDNN; "hạng" chỉ ở cấu hình báo cáo đào tạo) | P1 | NĐ 232/2026 | M | 0 | 3 |
| 4 | Hợp đồng làm việc/lao động/dịch vụ, cảnh báo hết hạn | CHƯA | P1 | Luật VC 2025 Đ20–22 | M | 25 (nhắc việc) | 2 |
| 5 | Quá trình lương, nâng bậc thường xuyên, TNVK | CHƯA (chỉ ví dụ demo) | P1 | NĐ 204/2004 (Bảng 3), NĐ 232/2026, quy định nâng lương hiện hành (R3) | L | 3, 9, 10 | 3–4 |
| 6 | Nâng lương trước hạn | CHƯA | P2 | như trên | S | 5 | 3 |
| 7 | Nghỉ hưu: tính tuổi, thời điểm, cảnh báo | CHƯA (chỉ có tuổi, nhóm tuổi) | P1 | BLLĐ 2019 Đ169, NĐ 135/2020 | S | 25 | 2 |
| 8 | Biến động: tuyển dụng, điều động, biệt phái, chuyển công tác, thôi việc, nghỉ hưu | 1P (`LEFT` + ngày nghỉ; QTCT ghi tay) | P1 | Luật VC 2025, NĐ 259/2026, NĐ 27/2026 (cập nhật 3 ngày) | M | 28 | 5 |
| 9 | Đánh giá, xếp loại năm/quý/tháng | CHƯA | P1 | Luật VC 2025 Đ25–26, NĐ 233/2026 | M | 28 | 4 |
| 10 | Kỷ luật: hiệu lực 12 tháng, hệ quả nâng lương/bổ nhiệm | 1P (chức năng động có ngày hết hiệu lực, không tính hệ quả) | P1 | Luật VC 2025 Đ36, NĐ 234/2026 | S | 5 | 4 |
| 11 | Khen thưởng: báo cáo | 1P (chức năng động) | P2 | Luật Thi đua, khen thưởng 2022 | S | — | 4 |
| 12 | Quy hoạch, tiêu chuẩn, bổ nhiệm | CÓ (quy hoạch, rà soát) | — | — | — | — | — |
| 13 | Nhắc bổ nhiệm lại / hết thời hạn giữ chức vụ | CHƯA | P2 | NĐ 259/2026 (bổ nhiệm viên chức quản lý) | S | 8, 25 | 7 |
| 14 | Đào tạo, bồi dưỡng + biểu 0208b | CÓ | — (chỉnh cột Hạng theo Q4) | TT 18/2025/TT-BNV | S | 3 | 3 |
| 15 | Chứng chỉ/giấy phép hành nghề hết hạn (đặc thù y tế) | 1P (tạo được chức năng, không nhắc) | P2 | Luật Khám bệnh, chữa bệnh 2023 (chưa tra cứu kỹ, R8) | S (nhắc theo trường ngày) | 25 | 2 |
| 16 | Kê khai tài sản, thu nhập hằng năm | 1P (chức năng Tài sản, Thu nhập; không có đợt, đối tượng) | P2 | NĐ 164/2026 | M | 25 | 7 |
| 17 | Đảng viên, công đoàn | 1P (chức năng Đảng/Đoàn) | P3 | — | — | — | backlog |
| 18 | BHXH/BHYT | 1P (số sổ, ngày tham gia, số thẻ) | P3 | Luật BHXH 2024 | — | — | backlog |
| 19 | Nghỉ phép, chấm công, thai sản | CHƯA | P3 (Q11) | — | L | — | ngoài phạm vi |
| 20 | Gia đình, quan hệ | CÓ | — | — | — | — | — |
| 21 | Sơ yếu lý lịch 2C (xuất/in) | CHƯA | P1 | Mẫu hồ sơ CBCCVC của Bộ Nội vụ (R5), NĐ 27/2026 (SYL điện tử) | M | 3, 8 | 6 |
| 22 | Báo cáo BNV số lượng, chất lượng viên chức | 1P (chỉ có 0208b đào tạo) | P1 | TT 18/2025/TT-BNV | M | 3, 8, 9 | 5 |
| 23 | Báo cáo nâng lương, nghỉ hưu, biến động, đánh giá | CHƯA | P1 | như các nhóm trên | S (trong từng đợt) | từng nhóm | 2–5 |
| 24 | Đồng bộ CSDL quốc gia CBCCVC | CHƯA | P2 (Q10: danh sách chờ cập nhật) | NĐ 27/2026 | S | 8 | 5 |
| 25 | Nhắc việc tập trung | CHƯA | P1 (công cụ để đúng hạn các mục 4, 5, 7, 10) | — | M | 0 | 2 |
| 26 | Tổng quan (dashboard) | CÓ (KPI cơ bản) | P2 mở rộng | — | S | 25 | 7 |
| 27 | Thống kê | CÓ (4 nhóm + trường lọc) | P2 thêm VTVL/bậc/đánh giá | — | S | 3, 9 | 3–4 |
| 28 | Phân quyền theo đơn vị/khoa, vai trò chỉ xem | CHƯA | P1 | Luật BVDLCN 91/2025 (tối thiểu hóa, phân quyền truy cập) | L | 0 | 1 |
| 29 | Che dữ liệu nhạy cảm, quyền xem | CHƯA | P1 | Luật BVDLCN, NĐ 356/2025 | S | 28 | 1 |
| 30 | Nhật ký thao tác ghi | CÓ | — | — | — | — | — |
| 31 | Nhật ký xem/xuất/in, đăng nhập thành công | CHƯA | P1 | Luật BVDLCN | S | — | 1 |
| 32 | HTTPS trong LAN | CHƯA | P1 | Luật BVDLCN (biện pháp kỹ thuật) | S | — | 1 |
| 33 | 2FA, chính sách mật khẩu | 1P (bcrypt, khóa tạm) | P2 | — | S | — | 1 |
| 34 | Thùng rác, xóa 2 bước | CÓ | — | — | — | — | — |
| 35 | Sao lưu tự động hằng ngày | CÓ | — | — | — | — | — |
| 36 | Sao lưu ổ thứ hai, cảnh báo, mã hóa | 1P (`BACKUP_DIR` trỏ được ổ khác) | P2 | Luật BVDLCN | S | — | 7 |
| 37 | Tệp đính kèm hồ sơ | CÓ (trường file, Thư viện tệp) | — | — | — | — | — |
| 38 | Danh mục thành phần hồ sơ bắt buộc (checklist) | CHƯA | P3 | — | S | — | backlog |
| 39 | Nhập Excel | CÓ | mở rộng cho hợp đồng, lương, đánh giá | — | S mỗi loại | khung nhập | 2–4 |
| 40 | Tuyển dụng (kết quả, hình thức, quyết định) | 1P (QTCT loại "Tuyển dụng") | P2 | Luật VC 2025 Đ17, NĐ 259/2026 | S (là 1 loại biến động) | 8 | 5 |
| 41 | Cổng tự phục vụ cho viên chức | CHƯA | P3 | NĐ 27/2026 (cá nhân tự cập nhật, nhưng làm trên hệ thống quốc gia) | L | 28 | backlog |

Cột "Phụ thuộc" ghi số thứ tự dòng trong bảng; "0" = Đợt 0 (tham số nghiệp vụ).
**Tóm tắt:** 11 nhóm đã có; 13 nhóm có một phần; 17 nhóm chưa có. Trong số chưa có hoặc có một phần, **14 nhóm là P1**.

---

## 4. Kiến trúc

### 4.1 Nguyên tắc
- **Bảng cố định** (Q2 ★) cho: `work_contracts`, `salary_scales`, `salary_history`, `evaluations`, `employee_movements`, `reminder_acks`, `user_scopes`, `business_settings`, `date_reminder_rules`, (P2) `asset_declaration_rounds`, `asset_declarations`.
- **Cấu hình nguồn** cho dữ liệu đang ở chức năng động (Kỷ luật, Khen thưởng, Chứng chỉ hành nghề): bảng `domain_sources` (giống `criteria_sources`): `domain` (`DISCIPLINE|REWARD`), `function_id`, `field_map` JSON (`form`, `effectiveDate`, `endDate`). Xóa chức năng/trường đang là nguồn bị chặn (nối vào `catalogs/usages.ts` và kiểm tra xóa trường).
- **Quy tắc ngày** gom vào `backend/src/lib/rules/`: `retirement.ts`, `salary-raise.ts`, `contracts.ts`, `working-days.ts`, `evaluation.ts`. Tất cả là hàm thuần, có test bảng.
- **Nhắc việc** = tập hợp *provider* (`backend/src/modules/reminders/providers/*.ts`). Mỗi provider nhận `(db, scope, today, settings, range)` và trả `ReminderItem[]` (`type, employeeId, staffCode, fullName, departmentName, dueDate, daysLeft, link, detail`). Không lưu sẵn kết quả, tính khi gọi; chỉ lưu `reminder_acks`.
- **Phạm vi**: middleware `loadScope` gắn `req.scope = { all: true } | { unitIds, departmentIds }`; helper `applyEmployeeScope(qb, scope, alias)` dùng **ở mọi truy vấn** có `employees`. Một test "quét route" (NC-B03) liệt kê mọi route GET có trả nhân sự và kiểm 404/lọc.

### 4.2 Mô hình dữ liệu (migration mới)
- **012_business_settings** (Đợt 0): `business_settings(key PK, value JSON, version, updated_by, updated_at)`. Khóa: `reminder.leadDays.*`, `retirement.schedule` (năm gốc, tuổi gốc, bước tăng, mốc trần cho nam/nữ), `evaluation.thresholds`, `salary.rules` (kéo dài theo KHT/kỷ luật, TNVK), `twoFactor.requiredForAdmin`, `password.maxAgeDays`, `holidays[]`, `careerLevel.ratioCaps`, `employee.requireIdNumber12`, `appointment.termYears`.
- **013_access_scope** (Đợt 1): `users.role` CHECK thêm `VIEWER` (dựng lại bảng); `users.can_view_sensitive` (0/1), `users.totp_secret_enc`, `users.totp_enabled`, `users.password_changed_at`; `user_scopes(user_id, unit_id?, department_id?)`; `user_recovery_codes(user_id, code_hash, used_at)`; `password_history(user_id, hash, created_at)`; `audit_logs.action` CHECK thêm `VIEW|EXPORT|PRINT|REVEAL|LOGIN` (dựng lại như 006).
- **014_contracts_reminders** (Đợt 2): `work_contracts(id, employee_id, contract_type [HDLV_XDTH|HDLV_KXDTH|HDLD|HDDV], number, sign_date, start_date, end_date?, signer, file_id?, note, version, audit/xóa mềm)`, index (`employee_id`), (`end_date`); `employees.retirement_override_date`; `reminder_acks(type, employee_id, due_date, ref_id?, acked_by, acked_at, note)` UNIQUE(`type`,`employee_id`,`due_date`,`ref_id`); `date_reminder_rules(id, name, function_id, field_id, lead_days, is_active, version)`.
- **015_salary** (Đợt 3): `salary_scales(id, code UNIQUE, name, career_level?, steps JSON [{step, coefficient}], step_months, has_tnvk, is_active, version)` (seed nhóm A3.1, A3.2, A2.1, A2.2, A1, A0, B, C1… theo Bảng 3 NĐ 204/2004, **hệ số do Thuyen đối chiếu trước khi phát hành**, R3); danh mục hệ thống mới `JOB_POSITION` (trường `minLevel`, `maxLevel`); `employees.job_position_id`, `employees.career_level` (1–5); `salary_history(id, employee_id, effective_date, scale_id, step, coefficient, tnvk_percent, decision_no, decision_date, reason [INITIAL|REGULAR|EARLY|TNVK|CONVERSION|OTHER], note, version, audit/xóa mềm)`, UNIQUE(`employee_id`,`effective_date`) với bản ghi chưa xóa.
- **016_evaluation_domain** (Đợt 4): `evaluations(id, employee_id, year, period_type [YEAR|QUARTER|MONTH], period_no, score?, rating [HTXS|HTT|HTNV|KHT], override_reason?, decision_no?, note, version, audit/xóa mềm)`, UNIQUE(`employee_id`,`year`,`period_type`,`period_no`); `domain_sources`; `discipline_effects(item_id → biểu ghi hình thức kỷ luật, raise_delay_months, effect_months)`.
- **017_movements** (Đợt 5): `employees.left_reason` (`RETIRED|RESIGNED|TRANSFERRED_OUT|DISMISSED|DECEASED|OTHER`; hồ sơ `LEFT` cũ → `OTHER`). **Giữ** `status WORKING|LEFT` để không đụng mọi truy vấn hiện có. `employee_movements(id, employee_id, type [RECRUIT|TRANSFER_IN|INTERNAL_MOVE|SECONDMENT|UNPAID_LEAVE|TRANSFER_OUT|RETIRE|RESIGN|DISMISS|DECEASE|REHIRE], effective_date, end_date?, decision_no, decision_date, from_unit_id?, from_department_id?, to_unit_id?, to_department_id?, prev_state JSON (để hủy), national_db_synced_at?, file_id?, note, version, audit/xóa mềm)`.
- **018_asset_declarations** (Đợt 7, P2): `asset_declaration_rounds(year UNIQUE, deadline, note)`, `asset_declarations(round_id, employee_id, submitted_at?, note)`; "Phải kê khai hằng năm" là trường của danh mục Chức vụ (dùng cơ chế trường danh mục động sẵn có).

### 4.3 API chính (mới; lỗi, CSRF, cổng ghi, phạm vi theo quy ước mục 1.4)
| Method | Đường dẫn | Quyền |
|---|---|---|
| GET / PUT | `/api/business-settings`, `/api/business-settings/:key` | đọc: đăng nhập; ghi: ADMIN |
| GET/PUT | `/api/users/:id/scope`; PATCH `/api/users/:id` thêm `role=VIEWER`, `canViewSensitive` | ADMIN |
| POST | `/api/auth/2fa/setup`, `/verify`, `/disable`, `/recovery-codes`; `/api/auth/login/2fa` | chính chủ / ADMIN tắt hộ |
| POST | `/api/employees/:id/reveal` | có quyền xem nhạy cảm |
| GET/POST/PATCH/DELETE | `/api/employees/:id/contracts[/:cid]`; GET `/api/contracts?expiringFrom&to` | ghi: ADMIN, USER; xóa: ADMIN 2 bước |
| GET/POST/PATCH | `/api/salary-scales[/:id]` | đọc: đăng nhập; ghi: ADMIN |
| GET/POST/PATCH/DELETE | `/api/employees/:id/salary[/:sid]` | như hợp đồng |
| GET / POST | `/api/salary/raise-candidates?from&to&kind=REGULAR\|TNVK` / `/api/salary/raise-batch` | đọc: đăng nhập; ghi: ADMIN, USER |
| GET/POST/PATCH/DELETE | `/api/employees/:id/evaluations[/:eid]`; GET `/api/evaluations/summary?year&unitId` | như hợp đồng |
| GET/PUT | `/api/domain-sources/:domain`, `/api/discipline-effects` | ADMIN ghi |
| GET/POST | `/api/employees/:id/movements`; POST `/api/movements/:mid/cancel`; PATCH `/api/movements/:mid/national-sync` | ghi: ADMIN, USER; hủy: ADMIN 2 bước |
| GET | `/api/movements/report?from&to&unitId`, `/api/movements/pending-national-sync` | đăng nhập |
| GET | `/api/reminders?type&from&to&departmentId`, `/api/reminders/summary`, `/api/reminders/export` | đăng nhập (theo phạm vi) |
| POST/DELETE | `/api/reminders/acks` | ADMIN, USER |
| GET/POST/PATCH/DELETE | `/api/date-reminder-rules[/:id]` | ADMIN |
| GET | `/api/retirement/forecast?year` (+ `/export`) | đăng nhập |
| GET / POST | `/api/employees/:id/profile-2c.docx` / `/api/employees/profile-2c.zip` `{ids}` | đăng nhập; audit EXPORT |
| GET | `/api/reports/bnv-<mã>?year&draft` | đăng nhập |
| `/api/imports/*` | thêm `target=contract\|salary\|evaluation` | như nhập chức năng |

### 4.4 Frontend (route mới)
`/reminders`; `/contracts` (sắp hết hạn); `/salary/raise` (đến hạn nâng lương); `/evaluations` (tổng hợp năm); `/movements` (báo cáo + chờ cập nhật CSDL QG); `/retirement` (dự kiến nghỉ hưu); `/reports/bnv-*`; `/admin/business-settings`; `/admin/salary-scales`; `/admin/domain-sources`; `/admin/date-reminders`; `/account/security` (2FA). Tab hồ sơ mới: **Hợp đồng**, **Quá trình lương**, **Đánh giá**, **Biến động**. Sidebar thêm phân hệ **"CHẾ ĐỘ – CHÍNH SÁCH"** (Nhắc việc, Hợp đồng, Nâng lương, Nghỉ hưu, Đánh giá, Biến động) và mục báo cáo. Ẩn mọi nút ghi khi vai trò là VIEWER.

---

## 5. Lộ trình & danh sách task

Thứ tự: **Đợt 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7**. Mỗi đợt là 1 PR, chạy đủ vòng coder → tester theo CLAUDE.md và **dừng cho Thuyen duyệt** trước đợt sau. Mỗi task "Xong khi" có test Vitest/Supertest (backend) hoặc Vitest + RTL (frontend), `npm run lint` và `npm run build` sạch. **[UI]** = cần ui-ux-designer trước khi code. Agent mặc định: coder (B, F), ui-ux-designer (U), tester (T).

### Đợt 0 — Chuẩn bị (≈ 2 phiên)
- [ ] **NC-B00** — CLI khảo sát dữ liệu thật (chỉ đọc): `node dist/cli.js survey-upgrade`
  Phụ thuộc: — | Agent: coder | File: `backend/src/conversions/survey-upgrade.ts`, `backend/src/cli.ts`
  Xong khi: in ra (1) số hồ sơ WORKING thiếu ngày sinh hợp lệ, CCCD khác 12 số, thiếu loại NV; (2) mọi chức năng động có tên/trường gần "lương", "hợp đồng", "đánh giá", "xếp loại", "kỷ luật", "khen", "chứng chỉ hành nghề" (so không dấu) kèm số bản ghi; (3) phân bố CDNN. Test: chạy trên DB `seed:demo` và đếm bảng trước/sau bằng nhau (không ghi).
- [ ] **NC-B01** — Nền tảng tham số nghiệp vụ: migration `012_business_settings`, seed giá trị mặc định (Q12, lộ trình tuổi hưu, ngưỡng đánh giá), API GET/PUT, `lib/rules/working-days.ts`
  Phụ thuộc: — | Agent: coder | File: `backend/src/db/migrations/012_*.ts`, `backend/src/modules/business-settings/*`, `backend/src/lib/rules/working-days.ts`
  Xong khi: NC-US01 đạt; PUT với `version` cũ → 409; cổng ghi đóng → 503; `addWorkingDays('2026-12-31', 3, holidays=['2027-01-01'])` = `2027-01-06`.

### Đợt 1 — Bảo mật, phân quyền, BVDLCN (P1, ≈ 14 phiên)
- [ ] **NC-B02** — Migration `013_access_scope` + middleware `loadScope` + helper `applyEmployeeScope`; vai trò VIEWER; API phạm vi tài khoản
  Phụ thuộc: NC-B01 | File: `migrations/013_*.ts`, `middleware/scope.ts`, `lib/scope.ts`, `modules/users/*`
  Xong khi: tài khoản cũ có phạm vi "toàn đơn vị"; gán phạm vi khoa không thuộc đơn vị đã chọn → 400; ADMIN luôn toàn quyền (không gán phạm vi được); VIEWER POST bất kỳ (trừ logout/đổi mật khẩu) → 403; audit log cũ còn đủ số dòng sau migrate.
- [ ] **NC-B03** — Áp phạm vi vào **mọi API đọc**: employees (list, detail, by-code, export), records, files của hồ sơ, stats, missing-info, training (list, export, báo cáo), planning, appointment review, training-reports, audit lọc theo nhân sự
  Phụ thuộc: NC-B02 | File: các `modules/*/list-query.ts`, `service.ts` liên quan; `tests/scope-matrix.test.ts`
  Xong khi: test ma trận (USER phạm vi khoa A) cho từng route: hồ sơ khoa B → 404 hoặc không có trong danh sách; tổng thống kê = số người trong phạm vi; p95 danh sách ≤ 300 ms (`perf/load.ts`).
- [ ] **NC-B04** — Áp phạm vi vào **API ghi và nhập Excel** (tạo/sửa hồ sơ, bản ghi, lớp đào tạo, quy hoạch; dòng nhập ngoài phạm vi = lỗi dòng)
  Phụ thuộc: NC-B03 | File: `modules/employees/service.ts`, `modules/records/*`, `modules/import/*-importer.ts`, `modules/training/service.ts`, `modules/planning/*`
  Xong khi: NC-US02 tiêu chí 2 đạt; nhập 10.000 dòng vẫn ≤ 15 s ở bước kiểm tra.
- [ ] **NC-B05** — Nhật ký truy cập: hành động `VIEW` (gộp 15 phút), `EXPORT`, `PRINT`, `REVEAL`, `LOGIN`; lọc ở `/api/audit`
  Phụ thuộc: NC-B02 | File: `lib/audit.ts`, `modules/audit/routes.ts`, `modules/auth/routes.ts`, các route export
  Xong khi: NC-US04 đạt; xem 1 hồ sơ 3 lần trong 10 phút → 1 dòng VIEW; audit vẫn không sửa/xóa được qua API.
- [ ] **NC-B06** — Che dữ liệu nhạy cảm + `POST /reveal` + quyền `canViewSensitive` (áp cả xuất Excel)
  Phụ thuộc: NC-B05 | File: `lib/mask.ts`, `modules/employees/*`, `modules/employees/export.ts`
  Xong khi: NC-US03 đạt; tìm theo CCCD đầy đủ vẫn ra kết quả; xuất Excel của người không có quyền chứa bản che.
- [ ] **NC-B07** — HTTPS tùy chọn (`HTTPS_CERT_FILE`, `HTTPS_KEY_FILE`, `HTTP_REDIRECT_PORT`), cookie `Secure` khi HTTPS; cập nhật `INSTALL-WINDOWS.md` (tạo chứng chỉ, cài chứng chỉ gốc vào máy trạm, mở tường lửa)
  Phụ thuộc: — | File: `server.ts`, `config.ts`, `middleware/session.ts`, `docs/INSTALL-WINDOWS.md`, `scripts/windows/*`
  Xong khi: NC-US05 tiêu chí 3 đạt (test với chứng chỉ tự ký sinh trong test); không cấu hình → chạy HTTP như cũ.
- [ ] **NC-B08** — 2FA TOTP + mã khôi phục + đăng nhập 2 bước + bắt buộc với ADMIN theo tham số
  Phụ thuộc: NC-B02 | File: `modules/auth/two-factor.ts`, `modules/auth/routes.ts`, `lib/crypto.ts`
  Xong khi: NC-US05 tiêu chí 1–2 đạt; secret lưu mã hóa (đọc DB không thấy chuỗi base32); ADMIN tắt 2FA hộ người khác → audit.
- [ ] **NC-B09** — Chính sách mật khẩu: không trùng 5 mật khẩu gần nhất; hết hạn sau N ngày (mặc định 0 = tắt); "Đăng xuất mọi phiên" của mình
  Phụ thuộc: NC-B01, NC-B02 | File: `modules/auth/*`, `modules/users/*`
  Xong khi: đổi trùng mật khẩu cũ → 400; mật khẩu hết hạn → đăng nhập xong bắt đổi; đăng xuất mọi phiên → phiên khác nhận 401.
- [ ] **NC-U01** [UI] — UI-SPEC mục 27: form tài khoản (vai trò, phạm vi, quyền nhạy cảm), che/hiện dữ liệu, đăng nhập 2 bước, trang Bảo mật tài khoản, lọc nhật ký mới, trạng thái chỉ xem
  Phụ thuộc: — (song song B) | Agent: ui-ux-designer | File: `docs/UI-SPEC.md`
  Xong khi: có wireframe + microcopy + trạng thái lỗi/rỗng/không quyền cho từng màn hình.
- [ ] **NC-F01** — Tài khoản: chọn vai trò VIEWER, phạm vi đơn vị/khoa (chọn nhiều), công tắc "Xem dữ liệu nhạy cảm"; ẩn mọi nút ghi khi vai trò VIEWER (dùng hook `useCan()` chung)
  Phụ thuộc: NC-B02, NC-U01 | File: `pages/admin/users/*`, `auth/useCan.ts`
  Xong khi: test RTL: VIEWER không thấy nút Thêm/Sửa/Nhập ở danh sách, hồ sơ, đào tạo, quy hoạch.
- [ ] **NC-F02** — Đăng nhập 2 bước, trang `/account/security` (QR, xác minh, mã khôi phục tải `.txt`), chặn khi bắt buộc 2FA
  Phụ thuộc: NC-B08, NC-U01 | File: `pages/login/*`, `pages/account/SecurityPage.tsx`
  Xong khi: test RTL các nhánh: mã sai, hết lượt (429), mã khôi phục, bắt buộc thiết lập.
- [ ] **NC-F03** — Hiển thị che + nút "Hiện" (có xác nhận), Nhật ký lọc VIEW/EXPORT/PRINT/REVEAL/LOGIN; cập nhật `ADMIN-GUIDE.md` (mục mới "Phân quyền & bảo vệ dữ liệu cá nhân")
  Phụ thuộc: NC-B05, NC-B06, NC-U01 | File: `pages/employees/*`, `pages/admin/audit/*`, `docs/ADMIN-GUIDE.md`
  Xong khi: test RTL; bấm Hiện gọi đúng API, hiện giá trị 60 s rồi che lại.
- [ ] **NC-T01** — Kiểm thử Đợt 1: ma trận vai trò (ADMIN / USER có phạm vi / USER toàn đơn vị / VIEWER) × mọi route; hồi quy toàn bộ test cũ; hiệu năng; HTTPS thủ công trên Windows (hoặc ghi rõ "chưa kiểm trên Windows")
  Phụ thuộc: NC-B02..B09, NC-F01..F03 | Agent: tester | File: `docs/REVIEW.md`
  Xong khi: REVIEW không còn lỗi Critical/High.

### Đợt 2 — Nhắc việc, Nghỉ hưu, Hợp đồng (P1, ≈ 12 phiên)
- [ ] **NC-B10** — `lib/rules/retirement.ts`: ngày đủ tuổi, thời điểm nghỉ hưu theo lộ trình trong tham số; cột `retirement_override_date` (migration `014`); API `/api/retirement/forecast` + xuất Excel
  Phụ thuộc: NC-B01 | File: `lib/rules/retirement.ts`, `migrations/014_*.ts`, `modules/retirement/*`
  Xong khi: bảng test ≥ 15 ca (NC-US06) khớp bảng kỳ vọng Thuyen duyệt; danh sách năm N đúng số người với `seed:demo` cố định `today`.
- [ ] **NC-B11** — Bảng `work_contracts` (migration `014`) + API hợp đồng (CRUD, chồng thời gian, xóa 2 bước, Thùng rác) + `GET /api/contracts?expiring…`
  Phụ thuộc: NC-B03, NC-B10 (cùng migration) | File: `migrations/014_*.ts`, `modules/contracts/*`, `modules/delete-requests/entities.ts`, `modules/trash/*`
  Xong khi: NC-US07 tiêu chí 1–2 đạt; khôi phục từ Thùng rác bị chặn nếu làm chồng thời gian (409).
- [ ] **NC-B12** — Nhập Excel hợp đồng (`target=contract`: biểu mẫu, kiểm tra, xác nhận, tệp lỗi, lịch sử) dùng khung nhập sẵn có
  Phụ thuộc: NC-B11 | File: `modules/import/contract-importer.ts`, `columns-contract.ts`, `routes.ts`
  Xong khi: test: 1.000 dòng hợp lệ nhập đủ; 1 dòng chồng thời gian → không ghi dòng nào; lỗi lúc ghi → hoàn tác (hash bảng bằng trước).
- [ ] **NC-B13** — Module nhắc việc: bảng `reminder_acks`, `date_reminder_rules` (migration `014`), khung provider, API `/api/reminders`, `/summary`, `/export`, `/acks`, `/api/date-reminder-rules`; provider: RETIREMENT_NOTICE, RETIREMENT_DECISION, CONTRACT_EXPIRING, PLANNING_TERM_END (quy hoạch hết nhiệm kỳ), DATE_RULE (nhắc theo trường ngày)
  Phụ thuộc: NC-B10, NC-B11 | File: `migrations/014_*.ts`, `modules/reminders/*`, `modules/catalogs/usages.ts`
  Xong khi: NC-US15 đạt; summary ≤ 500 ms với `seed:large`; xóa trường đang được nhắc theo trường ngày → 409.
- [ ] **NC-U02** [UI] — UI-SPEC mục 28: Nhắc việc, widget Tổng quan, tab Hợp đồng, danh sách hợp đồng sắp hết hạn, Tham số nghiệp vụ, Nghỉ hưu dự kiến, hiển thị ngày nghỉ hưu trong hồ sơ, quản trị "Nhắc theo trường ngày", phân hệ sidebar "CHẾ ĐỘ – CHÍNH SÁCH"
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md`
  Xong khi: đủ trạng thái rỗng/lỗi/quá hạn/không quyền.
- [ ] **NC-F04** — Trang Tham số nghiệp vụ (ADMIN; USER/VIEWER xem chỉ đọc)
  Phụ thuộc: NC-B01, NC-U02 | File: `pages/admin/business-settings/*`
  Xong khi: test RTL lưu, lỗi theo trường, 409 tải lại.
- [ ] **NC-F05** — Tab "Hợp đồng" trong hồ sơ + trang `/contracts` + mục Hợp đồng trong trang Nhập Excel
  Phụ thuộc: NC-B11, NC-B12, NC-U02 | File: `pages/employees/contracts/*`, `pages/contracts/*`, `pages/import/*`
  Xong khi: test RTL: thêm, sửa, lỗi chồng thời gian hiện ở đúng trường, VIEWER chỉ xem.
- [ ] **NC-F06** — Trang `/reminders` + widget Tổng quan + số đếm trên sidebar + trang `/admin/date-reminders`
  Phụ thuộc: NC-B13, NC-U02 | File: `pages/reminders/*`, `pages/dashboard/*`, `pages/admin/date-reminders/*`
  Xong khi: test RTL lọc, đánh dấu đã xử lý, xuất, rỗng.
- [ ] **NC-F07** — Hồ sơ: hiển thị "Ngày nghỉ hưu dự kiến" (nhãn Điều chỉnh; ADMIN/USER sửa ngày điều chỉnh); trang `/retirement`; cập nhật `ADMIN-GUIDE.md` (Nhắc việc, Hợp đồng, Nghỉ hưu, Tham số)
  Phụ thuộc: NC-B10, NC-U02 | File: `pages/employees/ProfileHeader.tsx`, `pages/retirement/*`, `docs/ADMIN-GUIDE.md`
  Xong khi: test RTL; hồ sơ thiếu ngày sinh hiện "Chưa tính được".
- [ ] **NC-T02** — Kiểm thử Đợt 2 (bảng ca nghỉ hưu, ca biên hợp đồng, nhắc việc theo phạm vi, hiệu năng summary)
  Phụ thuộc: NC-B10..B13, NC-F04..F07 | Agent: tester | File: `docs/REVIEW.md`
  Xong khi: REVIEW không còn lỗi Critical/High.

### Đợt 3 — Vị trí việc làm, bậc nghề nghiệp, Quá trình lương (P1, ≈ 13 phiên)
- [ ] **NC-B14** — Migration `015_salary` (phần VTVL/bậc): danh mục hệ thống `JOB_POSITION`, `employees.job_position_id`, `career_level`; cập nhật API, nhập/xuất Excel, lọc, thống kê hồ sơ cho 2 cột mới
  Phụ thuộc: NC-B03 | File: `migrations/015_*.ts`, `modules/lookups/types.ts`, `modules/employees/*`, `modules/import/columns-employee.ts`, `modules/stats/*`
  Xong khi: NC-US08 đạt; nhập Excel hồ sơ có 2 cột mới; thống kê theo bậc có cảnh báo vượt trần tỷ lệ.
- [ ] **NC-B15** — Bảng `salary_scales` + seed, `salary_history` (migration `015`); API bảng ngạch (ADMIN) + API quá trình lương (CRUD, hệ số chốt, trùng ngày hưởng 409, bậc vượt 400, xóa 2 bước)
  Phụ thuộc: NC-B14 | File: `migrations/015_*.ts`, `modules/salary/*`
  Xong khi: NC-US09 tiêu chí 1 đạt; sửa hệ số trong bảng ngạch **không** đổi hệ số đã chốt ở bản ghi cũ.
- [ ] **NC-B16** — `lib/rules/salary-raise.ts` + `GET /api/salary/raise-candidates` + provider SALARY_DUE (chưa tính kỷ luật/đánh giá; các đầu vào đó để rỗng, Đợt 4 nối vào)
  Phụ thuộc: NC-B15, NC-B13 | File: `lib/rules/salary-raise.ts`, `modules/salary/candidates.ts`, `modules/reminders/providers/salary.ts`
  Xong khi: bảng test ≥ 20 ca (bậc giữa, bậc cuối → TNVK 5%, TNVK +1%/năm, chưa có quá trình lương, nhóm B/C và A khác thời gian giữ bậc) khớp bảng kỳ vọng; cả đơn vị ≤ 1 s.
- [ ] **NC-B17** — Xác nhận nâng lương hàng loạt `POST /api/salary/raise-batch` (≤ 200, toàn bộ hoặc không, audit)
  Phụ thuộc: NC-B16 | File: `modules/salary/batch.ts`
  Xong khi: NC-US09 tiêu chí 4 đạt; > 200 → 400; cổng ghi đóng → 503.
- [ ] **NC-B18** — Nhập Excel quá trình lương (`target=salary`) + chuyển đổi một lần `SALARY_FROM_RECORDS_V1` (dry-run + chạy, chỉ khi NC-B00 thấy chức năng kiểu "Diễn biến lương" có dữ liệu và Thuyen duyệt ánh xạ)
  Phụ thuộc: NC-B15, NC-B00 | File: `modules/import/salary-importer.ts`, `conversions/salary-from-records*.ts`
  Xong khi: nhập theo quy trình chung; dry-run không ghi; chuyển đổi tự sao lưu trước và hoàn tác khi lỗi; chức năng cũ giữ nguyên.
- [ ] **NC-B19** — Báo cáo đào tạo: cấu hình "Nguồn cột Hạng" = Hạng CDNN | Bậc nghề nghiệp (ánh xạ sửa được) theo Q4
  Phụ thuộc: NC-B14 | File: `modules/training-reports/*`, migration nhỏ cho `training_report_config` (gộp vào `015`)
  Xong khi: mặc định giữ nguyên kết quả 0208b hiện tại (test cũ vẫn xanh); chọn "Bậc" → cột Hạng tính theo bậc.
- [ ] **NC-U03** [UI] — UI-SPEC mục 29: bảng ngạch–bậc–hệ số, tab Quá trình lương, trường VTVL/bậc trong form, trang Đến hạn nâng lương + hộp xác nhận hàng loạt, cấu hình cột Hạng
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md`
  Xong khi: đủ trạng thái rỗng/lỗi/không quyền; có mẫu dòng "giải thích" đề xuất nâng lương.
- [ ] **NC-F08** — Trang quản trị Bảng ngạch (`/admin/salary-scales`)
  Phụ thuộc: NC-B15, NC-U03 | File: `pages/admin/salary-scales/*`
  Xong khi: test RTL thêm/sửa bậc, lỗi bậc trùng.
- [ ] **NC-F09** — Tab "Quá trình lương" + trường VTVL/bậc trong form và trang xem hồ sơ
  Phụ thuộc: NC-B14, NC-B15, NC-U03 | File: `pages/employees/salary/*`, `pages/employees/EmployeeFields.tsx`
  Xong khi: test RTL: chọn nhóm → bậc → hệ số tự điền; VIEWER chỉ xem.
- [ ] **NC-F10** — Trang `/salary/raise` (chọn kỳ, giải thích từng dòng, chọn nhiều → xác nhận, xuất Excel) + mục nhập Excel lương + cấu hình cột Hạng; cập nhật `ADMIN-GUIDE.md`
  Phụ thuộc: NC-B16, NC-B17, NC-B19, NC-U03 | File: `pages/salary/*`, `pages/admin/training-report-config/*`, `docs/ADMIN-GUIDE.md`
  Xong khi: test RTL: chọn 201 người → nút xác nhận khóa kèm thông báo; 409 hiện người gây lỗi.
- [ ] **NC-T03** — Kiểm thử Đợt 3 (bảng ca nâng lương, toàn bộ hoặc không, chuyển đổi trên bản sao DB thật nếu có, hồi quy 0208b)
  Phụ thuộc: NC-B14..B19, NC-F08..F10 | Agent: tester | File: `docs/REVIEW.md`
  Xong khi: REVIEW không còn lỗi Critical/High.

### Đợt 4 — Đánh giá, Kỷ luật & Khen thưởng (P1, ≈ 10 phiên)
- [ ] **NC-B20** — Migration `016_evaluation_domain` + API đánh giá (CRUD, suy mức từ điểm, lý do điều chỉnh, xóa 2 bước) + `/api/evaluations/summary`
  Phụ thuộc: NC-B01, NC-B03 | File: `migrations/016_*.ts`, `modules/evaluations/*`, `lib/rules/evaluation.ts`
  Xong khi: NC-US10 tiêu chí 1–2 đạt.
- [ ] **NC-B21** — Nhập Excel đánh giá (`target=evaluation`)
  Phụ thuộc: NC-B20 | File: `modules/import/evaluation-importer.ts`
  Xong khi: trùng (người, năm, kỳ) với DB → lỗi dòng; trùng trong tệp → lỗi cả 2 dòng; lỗi lúc ghi → hoàn tác.
- [ ] **NC-B22** — `domain_sources` cho Kỷ luật/Khen thưởng + `discipline_effects` + chặn xóa chức năng/trường nguồn + provider DISCIPLINE_EXPIRING + provider EVAL_TWO_YEARS_KHT
  Phụ thuộc: NC-B20, NC-B13 | File: `modules/domain-sources/*`, `modules/catalogs/usages.ts`, `modules/reminders/providers/*`
  Xong khi: NC-US11 tiêu chí 1–2 đạt; NC-US10 tiêu chí 3 đạt.
- [ ] **NC-B23** — Nối kỷ luật + đánh giá KHT + nghỉ không lương (khi Đợt 5 có) vào engine nâng lương (kéo dài tháng theo cấu hình, giải thích trong kết quả)
  Phụ thuộc: NC-B22, NC-B16 | File: `lib/rules/salary-raise.ts`, `modules/salary/candidates.ts`
  Xong khi: thêm ≥ 10 ca test (kỷ luật trong/ngoài thời gian giữ bậc, KHT 1 năm, kỷ luật đã xóa mềm không tính).
- [ ] **NC-B24** — Báo cáo khen thưởng/kỷ luật theo năm × hình thức × khoa (+ xuất Excel); (tùy chọn, nếu Thuyen đồng ý) thêm tiêu chí "Đánh giá N năm gần nhất ≥ mức" và "Không đang chịu kỷ luật" vào Tiêu chuẩn chức vụ
  Phụ thuộc: NC-B22 | File: `modules/domain-reports/*`, (tùy chọn) `modules/appointment/review.ts`
  Xong khi: tổng báo cáo = số bản ghi chưa xóa trong năm, theo phạm vi.
- [ ] **NC-U04** [UI] — UI-SPEC mục 30: tab Đánh giá, trang tổng hợp năm, cấu hình nguồn Kỷ luật/Khen thưởng + hệ quả, báo cáo
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md`
- [ ] **NC-F11** — Tab "Đánh giá" + mục nhập Excel đánh giá
  Phụ thuộc: NC-B20, NC-B21, NC-U04 | File: `pages/employees/evaluations/*`, `pages/import/*`
  Xong khi: test RTL: mức tự suy hiện ngay khi gõ điểm; lý do điều chỉnh bắt buộc khi đổi mức.
- [ ] **NC-F12** — Trang `/evaluations` (theo năm, khoa: số và %, người chưa có kết quả, xuất)
  Phụ thuộc: NC-B20, NC-U04 | File: `pages/evaluations/*`
  Xong khi: test RTL rỗng/có dữ liệu/lỗi.
- [ ] **NC-F13** — Trang `/admin/domain-sources` + báo cáo khen thưởng/kỷ luật; cập nhật `ADMIN-GUIDE.md`
  Phụ thuộc: NC-B22, NC-B24, NC-U04 | File: `pages/admin/domain-sources/*`, `pages/reports/*`, `docs/ADMIN-GUIDE.md`
  Xong khi: test RTL: chọn trường sai kiểu hiện lỗi; xóa trường nguồn bị chặn kèm "Nơi đang dùng".
- [ ] **NC-T04** — Kiểm thử Đợt 4
  Phụ thuộc: NC-B20..B24, NC-F11..F13 | Agent: tester | File: `docs/REVIEW.md`
  Xong khi: REVIEW không còn lỗi Critical/High.

### Đợt 5 — Biến động, CSDL quốc gia, Báo cáo BNV (P1, ≈ 10 phiên)
- [ ] **NC-B25** — Migration `017_movements` (`left_reason`, `employee_movements`) + API ghi biến động (cập nhật hồ sơ cùng transaction, hủy biến động gần nhất bằng `prev_state`) + provider SECONDMENT_ENDING; nghỉ không lương đưa vào engine lương
  Phụ thuộc: NC-B03, NC-B23 | File: `migrations/017_*.ts`, `modules/movements/*`, `lib/rules/salary-raise.ts`
  Xong khi: NC-US12 tiêu chí 1–3 đạt; hồ sơ `LEFT` cũ có `left_reason=OTHER`; mọi test cũ về `status` vẫn xanh.
- [ ] **NC-B26** — Báo cáo tăng/giảm theo kỳ (tự kiểm cân đối) + danh sách chờ cập nhật CSDL quốc gia (quá 3 ngày làm việc) + PATCH đánh dấu đã cập nhật
  Phụ thuộc: NC-B25, NC-B01 | File: `modules/movements/report.ts`
  Xong khi: NC-US12 tiêu chí 4–5 đạt.
- [ ] **NC-B27** — Tài liệu mẫu biểu số lượng, chất lượng viên chức theo TT 18/2025/TT-BNV: chép **nguyên văn** mã biểu, dòng, cột, cách tính vào `docs/MAU-BNV-<mã>.md`, nêu nguồn dữ liệu từng ô và chỗ thiếu → **Thuyen duyệt**
  Phụ thuộc: NC-B14, NC-B20, NC-B25 | Agent: coder (như EX-B00) | File: `docs/MAU-BNV-*.md`
  Xong khi: Thuyen duyệt; mọi ô có nguồn hoặc ghi "nhập tay"; đã kiểm có thông tư sửa đổi TT 18/2025 hay không.
- [ ] **NC-B28** — Cài đặt biểu theo mẫu đã duyệt (khai báo dạng dữ liệu như `bnv-0208b.ts`, xem trước, kiểm thiếu, bản nháp, chính thức, xuất)
  Phụ thuộc: NC-B27 | File: `modules/hr-reports/*`
  Xong khi: NC-US14 đạt; test cân đối dòng tổng.
- [ ] **NC-U05** [UI] — UI-SPEC mục 31: hộp thoại Ghi biến động (theo loại), tab Biến động, trang `/movements` (báo cáo + chờ cập nhật CSDL QG), trang biểu BNV mới
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md`
- [ ] **NC-F14** — Hộp thoại Ghi biến động + tab "Biến động" (thay nút "Đánh dấu nghỉ việc" cũ bằng hộp thoại mới)
  Phụ thuộc: NC-B25, NC-U05 | File: `pages/employees/movements/*`, `pages/employees/Edit.tsx`
  Xong khi: test RTL: trường bắt buộc thay đổi theo loại; hủy biến động cần 2 bước (ADMIN).
- [ ] **NC-F15** — Trang `/movements` + trang biểu BNV mới; cập nhật `ADMIN-GUIDE.md`
  Phụ thuộc: NC-B26, NC-B28, NC-U05 | File: `pages/movements/*`, `pages/reports/*`, `docs/ADMIN-GUIDE.md`
  Xong khi: test RTL; cảnh báo lệch cân đối hiển thị khi API trả lệch.
- [ ] **NC-T05** — Kiểm thử Đợt 5
  Phụ thuộc: NC-B25..B28, NC-F14..F15 | Agent: tester | File: `docs/REVIEW.md`
  Xong khi: REVIEW không còn lỗi Critical/High.

### Đợt 6 — Sơ yếu lý lịch 2C, in ấn, chuẩn hóa định danh (P1, ≈ 8 phiên)
- [ ] **NC-B29** — Tài liệu `docs/MAU-2C.md`: xác minh văn bản quy định mẫu sơ yếu lý lịch hiện hành (R5), chép bố cục, ánh xạ từng mục ↔ cột/chức năng hiện có, liệt kê mục còn thiếu và đề xuất nơi lưu (thường là trường của chức năng động có sẵn) → **Thuyen duyệt**
  Phụ thuộc: NC-B14, NC-B25 | Agent: coder | File: `docs/MAU-2C.md`
  Xong khi: Thuyen duyệt; mọi mục của mẫu có nguồn hoặc ghi "để trống".
- [ ] **NC-B30** — Xuất 2C `.docx` (1 người; ≤ 200 người thành `.zip`), audit EXPORT
  Phụ thuộc: NC-B29 | File: `modules/profile-2c/*`, thêm gói `docx`
  Xong khi: NC-US13 tiêu chí 1 đạt; tệp mở được (test giải nén, đọc `word/document.xml`); 200 người ≤ 60 s.
- [ ] **NC-B31** — Dữ liệu cho trang in (2C, trích ngang theo bộ lọc ≤ 5.000), audit PRINT
  Phụ thuộc: NC-B29 | File: `modules/print/*`
  Xong khi: > 5.000 → 400 "Vui lòng thu hẹp bộ lọc"; ngoài phạm vi → 404.
- [ ] **NC-B32** — Chuẩn hóa định danh theo NĐ 27/2026: Rà soát thiếu thêm điều kiện "CCCD/số định danh không đủ 12 số"; tham số "Bắt buộc 12 số khi tạo mới" (mặc định tắt cho tới khi dữ liệu sạch)
  Phụ thuộc: NC-B01 | File: `modules/missing-info/*`, `modules/employees/schemas.ts`
  Xong khi: bật tham số → tạo hồ sơ với CCCD 9 số → 400; hồ sơ cũ sửa trường khác không bị chặn.
- [ ] **NC-U06** [UI] — UI-SPEC mục 32: nút Xuất/In 2C, chọn nhiều để xuất, trang in A4, trích ngang
  Phụ thuộc: NC-B29 | Agent: ui-ux-designer | File: `docs/UI-SPEC.md`
- [ ] **NC-F16** — Nút xuất 2C (hồ sơ, danh sách chọn nhiều), trang in `/employees/:id/print/2c`, `/employees/print/list`; cập nhật `ADMIN-GUIDE.md`
  Phụ thuộc: NC-B30, NC-B31, NC-U06 | File: `pages/employees/print/*`, `pages/employees/List.tsx`, `docs/ADMIN-GUIDE.md`
  Xong khi: test RTL; CSS in A4 (kiểm thủ công bằng xem trước in của Chrome/Edge).
- [ ] **NC-T06** — Kiểm thử Đợt 6
  Phụ thuộc: NC-B29..B32, NC-F16 | Agent: tester | File: `docs/REVIEW.md`
  Xong khi: REVIEW không còn lỗi Critical/High.

### Đợt 7 — Mở rộng P2 (≈ 10 phiên)
- [ ] **NC-B33** — Kê khai tài sản, thu nhập (NC-US16): migration `018_asset_declarations`, API đợt/đối tượng/trạng thái, provider ASSET_DECLARATION_DUE
  Phụ thuộc: NC-B13 | File: `migrations/018_*.ts`, `modules/asset-declarations/*`
  Xong khi: NC-US16 đạt.
- [ ] **NC-B34** — Nhắc bổ nhiệm lại: thời hạn giữ chức vụ (tham số `appointment.termYears`, mặc định 5 năm) tính từ quá trình công tác loại Bổ nhiệm; provider REAPPOINTMENT_DUE
  Phụ thuộc: NC-B25, NC-B13 | File: `modules/reminders/providers/reappointment.ts`
  Xong khi: test ≥ 6 ca (đã bổ nhiệm lại → không nhắc; đã nghỉ → không nhắc; thiếu ngày → có ở "không tính được").
- [ ] **NC-B35** — Sao lưu nâng cao (NC-US17): nhân bản `BACKUP_MIRROR_DIR`, cảnh báo bản cũ > 26 giờ, mã hóa tùy chọn, `restore.cmd` giải mã; cập nhật `INSTALL-WINDOWS.md`
  Phụ thuộc: — | File: `lib/backup.ts`, `lib/backup-cron.ts`, `scripts/windows/restore.cmd`, `cli.ts`, `docs/INSTALL-WINDOWS.md`
  Xong khi: test mã hóa → giải mã → `quick_check=ok`; sai khóa → lỗi, DB không đổi.
- [ ] **NC-B36** — Tổng quan mở rộng: API tổng hợp (biến động tháng, cơ cấu bậc/trình độ, đánh giá năm trước, cảnh báo sao lưu cho ADMIN)
  Phụ thuộc: NC-B26, NC-B20 | File: `modules/stats/dashboard.ts`
  Xong khi: ≤ 1 s với `seed:large`; theo phạm vi.
- [ ] **NC-U07** [UI] — UI-SPEC mục 33: kê khai tài sản, cảnh báo sao lưu, Tổng quan mở rộng
  Phụ thuộc: — | Agent: ui-ux-designer | File: `docs/UI-SPEC.md`
- [ ] **NC-F17** — Trang kê khai tài sản (`/asset-declarations`)
  Phụ thuộc: NC-B33, NC-U07 | File: `pages/asset-declarations/*`
  Xong khi: test RTL tạo đợt, đánh dấu đã nộp, lọc chưa nộp.
- [ ] **NC-F18** — Tổng quan mở rộng + cảnh báo sao lưu (Hệ thống, Tổng quan)
  Phụ thuộc: NC-B35, NC-B36, NC-U07 | File: `pages/dashboard/*`, `pages/admin/system/*`
  Xong khi: test RTL; USER không thấy cảnh báo sao lưu.
- [ ] **NC-F19** — Cập nhật `ADMIN-GUIDE.md` toàn bộ phần mới + mục "Danh sách kiểm tra định kỳ" (tháng: nhắc việc, CSDL QG; quý: nâng lương; năm: đánh giá, kê khai tài sản, báo cáo BNV)
  Phụ thuộc: NC-F17, NC-F18 | File: `docs/ADMIN-GUIDE.md`
  Xong khi: mọi trang mới đều có mục hướng dẫn.
- [ ] **NC-T07** — Kiểm thử Đợt 7 + **hồi quy toàn hệ thống** (toàn bộ test, Playwright smoke, `perf/load.ts`, `perf/import.ts`), đối chiếu mọi tiêu chí NC-US01–US17
  Phụ thuộc: NC-B33..B36, NC-F17..F19 | Agent: tester | File: `docs/REVIEW.md`
  Xong khi: REVIEW không còn lỗi Critical/High; mọi tiêu chí NC-US có test hoặc ghi chú kiểm tay.

### Backlog P3 (không lập task, chờ nhu cầu)
Nghỉ phép/chấm công/thai sản; quá trình đóng BHXH; đảng viên/công đoàn chi tiết; cổng tự phục vụ; checklist thành phần hồ sơ; kết nối trực tiếp CSDL quốc gia khi có đặc tả và đường truyền.

### 5.1 Thứ tự & phụ thuộc (không vòng)
NC-B00, NC-B01 → **Đợt 1** (B02 → B03 → B04; B02 → B05 → B06; B07 độc lập; B02 → B08; B01 + B02 → B09) → **Đợt 2** (B01 → B10 → B11 → B12; B10 + B11 → B13) → **Đợt 3** (B03 → B14 → B15 → B16 (+B13) → B17; B15 + B00 → B18; B14 → B19) → **Đợt 4** (B20 → B21; B20 + B13 → B22 → B23 (+B16); B22 → B24) → **Đợt 5** (B23 → B25 → B26; B14 + B20 + B25 → B27 → B28) → **Đợt 6** (B29 → B30, B31; B32 chỉ cần B01) → **Đợt 7** (B33, B34, B35, B36). Task U làm song song với B cùng đợt (riêng NC-U06 chờ NC-B29); F chạy sau B và U tương ứng; T cuối mỗi đợt.

### 5.2 Ánh xạ story → task
| Story | Task |
|---|---|
| US01 | B01, F04 |
| US02 | B02, B03, B04, F01 |
| US03 | B06, F03 |
| US04 | B05, F03 |
| US05 | B07, B08, B09, F02 |
| US06 | B10, B13, F07 |
| US07 | B11, B12, B13, F05 |
| US08 | B14, F09 |
| US09 | B15, B16, B17, B18, B23, B25, F08, F09, F10 |
| US10 | B20, B21, B22, F11, F12 |
| US11 | B22, B23, B24, F13 |
| US12 | B25, B26, F14, F15 |
| US13 | B29, B30, B31, F16 |
| US14 | B27, B28, F15 |
| US15 | B13, F06 |
| US16 | B33, F17 |
| US17 | B35, F18 |

Mọi đợt kết thúc bằng NC-T01…T07; NC-T07 kiểm lại toàn bộ.

### 5.3 Ước tính tổng
| Đợt | Nội dung | Phiên (≈) | Ưu tiên |
|---|---|---|---|
| 0 | Khảo sát + tham số | 2 | nền |
| 1 | Bảo mật, phân quyền, BVDLCN | 14 | P1 |
| 2 | Nhắc việc, nghỉ hưu, hợp đồng | 12 | P1 |
| 3 | VTVL, bậc, lương, nâng lương | 13 | P1 |
| 4 | Đánh giá, kỷ luật, khen thưởng | 10 | P1 |
| 5 | Biến động, CSDL QG, báo cáo BNV | 10 | P1 |
| 6 | 2C, in ấn, định danh | 8 | P1 |
| 7 | Kê khai TS, bổ nhiệm lại, sao lưu, Tổng quan | 10 | P2 |
| | **Tổng** | **≈ 79** (Đợt 0–6: 69) | |

Ước tính chưa tính vòng sửa lỗi theo REVIEW (thường +20–30%).

---

## 6. Rủi ro / Giả định

### 6.1 Rủi ro
- **R1 — Pháp luật vừa thay đổi lớn (01/7/2026)**: Luật Viên chức 2025 và các nghị định 232, 233, 234, 259/2026 vừa có hiệu lực. Thông tư hướng dẫn (chuyển hạng → bậc, mẫu hồ sơ, biểu thống kê) **có thể còn đang ban hành hoặc sửa**. Ví dụ: đã có dự thảo sửa NĐ 27/2026 (10/2026). Giảm thiểu: mọi ngưỡng, mốc, ánh xạ đều **cấu hình được**; biểu mẫu khai báo dạng dữ liệu; trước mỗi đợt, planner tra lại văn bản (mục 7).
- **R2 — Báo cáo 0208b đang dùng "Hạng I–V"** trong khi hạng CDNN đã bị bỏ: số liệu có thể lệch với yêu cầu mới của Sở. Giảm thiểu: NC-B19 (chọn nguồn cột), không đổi mặc định.
- **R3 — Quy tắc nâng lương chưa xác minh đủ**: chưa xác nhận các thông tư nâng bậc lương thường xuyên/trước hạn trước đây (TT 08/2013/TT-BNV, TT 03/2021/TT-BNV) còn áp dụng nguyên vẹn sau NĐ 232/2026 hay không, cũng như hệ số từng bậc của Bảng 3 NĐ 204/2004 dùng để seed. Giảm thiểu: Q13 (cấu hình được, chỉ đề xuất); Thuyen hoặc phòng TCCB **duyệt bảng ca kỳ vọng** trước NC-T03; hệ số seed phải được đối chiếu trước khi phát hành.
- **R4 — Thời điểm nghỉ hưu**: cách tính "thời điểm nghỉ hưu" (cuối tháng đủ tuổi) và mốc thông báo 6 tháng/quyết định 3 tháng là theo hiểu biết của planner, **chưa đối chiếu nguyên văn điều khoản**. Giảm thiểu: cấu hình được; bảng ca kỳ vọng do Thuyen duyệt.
- **R5 — Mẫu sơ yếu lý lịch**: chưa xác minh văn bản đang quy định mẫu 2C cho viên chức sau NĐ 27/2026 (sơ yếu lý lịch điện tử). Giảm thiểu: NC-B29 xác minh và chép mẫu, Thuyen duyệt trước khi code.
- **R6 — Phân quyền theo phạm vi chạm vào mọi truy vấn**: dễ sót route (lộ dữ liệu) hoặc làm chậm. Giảm thiểu: helper duy nhất, test ma trận quét mọi route, đo p95.
- **R7 — Đổi CHECK constraint (`users.role`, `audit_logs.action`) cần dựng lại bảng** trên SQLite: rủi ro mất dữ liệu nhật ký. Giảm thiểu: theo mẫu `006`, tự sao lưu trước migrate (đã có), test trên bản sao DB thật.
- **R8 — Chứng chỉ/giấy phép hành nghề y tế** (Luật Khám bệnh, chữa bệnh 2023) chưa tra cứu chi tiết; kế hoạch chỉ cung cấp cơ chế "nhắc theo trường ngày" chung.
- **R9 — Dữ liệu thật thiếu** (ngày sinh, quá trình lương, kỷ luật không có ngày hiệu lực) làm nhắc việc sai hoặc thiếu. Giảm thiểu: NC-B00, mọi danh sách có phần "không tính được do thiếu dữ liệu", Rà soát thiếu bổ sung điều kiện mới.
- **R10 — HTTPS với chứng chỉ tự ký** gây cảnh báo trình duyệt nếu máy trạm chưa cài chứng chỉ gốc. Giảm thiểu: hướng dẫn GPO/cài tay trong INSTALL-WINDOWS; HTTPS chưa cấu hình thì vẫn chạy HTTP.
- **R11 — Khối lượng lớn (≈ 79 phiên)**: kéo dài. Giảm thiểu: mỗi đợt dùng độc lập được; Thuyen có thể dừng sau Đợt 5 hoặc 6.

### 6.2 Giả định (đang dùng, Thuyen sửa nếu khác)
- **GA1** Đơn vị là đơn vị sự nghiệp công lập ngành y tế; đối tượng chính là viên chức (Q1).
- **GA2** Mọi ngày tính theo giờ VN; "hôm nay" đổi lúc 00:00 giờ VN.
- **GA3** Ngày làm việc = Thứ 2 tới Thứ 6, trừ ngày lễ ADMIN nhập ở Tham số (không tự biết lịch nghỉ bù).
- **GA4** Viên chức đang có `status=LEFT` không xuất hiện trong mọi nhắc việc; hồ sơ xóa mềm không xuất hiện ở bất kỳ báo cáo nào.
- **GA5** Phạm vi theo đơn vị **hoặc** khoa (chọn khoa là chỉ khoa đó; chọn đơn vị là mọi khoa của đơn vị). Không có phạm vi theo chức năng.
- **GA6** Hợp đồng, lương, đánh giá, biến động: USER và ADMIN tạo/sửa; chỉ ADMIN xóa (2 bước), như quy ước hiện có.
- **GA7** Tuyển dụng chỉ ghi kết quả (loại biến động `RECRUIT`), không làm quy trình thi tuyển.
- **GA8** Khi chuyển đổi dữ liệu từ chức năng động cũ: không xóa chức năng cũ; chỉ đọc và tạo bản ghi mới; có dry-run.
- **GA9** Thư viện `docx`, `otplib`, `qrcode` cài được qua npm trên máy Windows (thuần JS, không biên dịch native).

---

## 7. Nguồn pháp lý đã tra cứu (2026-12-21)

Đã xác minh qua nguồn tin chính thống hoặc báo pháp luật. Số điều khoản cụ thể cần đối chiếu văn bản gốc trước khi viết bảng ca kiểm thử.

| Văn bản | Nội dung dùng trong kế hoạch | Tình trạng | Nguồn |
|---|---|---|---|
| Luật Viên chức số **129/2025/QH15** | 3 loại hợp đồng (Đ20–21); đánh giá theo phẩm chất, năng lực, kết quả sản phẩm (Đ25); không hoàn thành nhiệm vụ có thể bố trí VTVL thấp hơn hoặc cho thôi việc (Đ22, 26); thời hiệu kỷ luật 5/10 năm (Đ36); hồ sơ giấy + điện tử, đồng bộ CSDL quốc gia (Đ41) | Hiệu lực 01/7/2026, thay Luật Viên chức 2010 | [thuvienphapluat](https://thuvienphapluat.vn/van-ban/Bo-may-hanh-chinh/Luat-Vien-chuc-2025-so-129-2025-QH15-675261.aspx), [lsvn.vn](https://lsvn.vn/nhung-diem-moi-dang-chu-y-cua-luat-vien-chuc-2025-a167152.html), [luatvietnam – 10 điểm mới](https://luatvietnam.vn/can-bo-cong-chuc/luat-vien-chuc-2025-10-diem-moi-dang-chu-y-tu-01-7-2026-566-105872-article.html), [luatvietnam – thôi việc](https://luatvietnam.vn/tin-van-ban-moi/vien-chuc-co-the-bi-cho-thoi-viec-neu-khong-hoan-thanh-nhiem-vu-186-106058-article.html) |
| Luật Cán bộ, công chức số **80/2025/QH15** | Chỉ dùng nếu Q1 = (b) | Đang hiệu lực | [luatvietnam](https://luatvietnam.vn/tin-van-ban-moi/da-co-luat-can-bo-cong-chuc-2025-so-80-2025-qh15-186-102753-article.html) |
| **NĐ 259/2026/NĐ-CP** (30/6/2026) tuyển dụng, sử dụng, quản lý viên chức | Thay NĐ 115/2020, 85/2023, 101/2017 (theo bài viết); thay đổi bậc nghề nghiệp trong cùng VTVL (Đ25); bổ nhiệm/miễn nhiệm viên chức quản lý (Đ29–45) | Hiệu lực 01/7/2026 | [tcnnld.vn](https://tcnnld.vn/news/detail/72523/Nhung-diem-moi-ve-tuyen-dung-su-dung-va-quan-ly-vien-chuc-theo-Nghi-dinh-so-2592026ND-CP.html), [baolamdong](https://baolamdong.vn/nghi-dinh-so-259-2026-nd-cp-quy-dinh-ve-tuyen-dung-su-dung-va-quan-ly-vien-chuc-452245.html) |
| **NĐ 232/2026/NĐ-CP** (26/6/2026) vị trí việc làm viên chức | 5 bậc nghề nghiệp ↔ Bảng 3 NĐ 204/2004 (Bậc 1: B; 2: A0; 3: A1; 4: A2.1; 5: A3.1); trần tỷ lệ bậc cao nhất 30%, bậc kế 50% (đơn vị chưa tự chủ); phê duyệt VTVL chậm nhất 01/7/2027 | Hiệu lực 01/7/2026 | [vov.vn](https://vov.vn/xa-hoi/quy-dinh-moi-ve-vi-tri-viec-lam-cach-xep-luong-vien-chuc-theo-5-bac-nghe-nghiep-post1310897.vov), [vietnamplus](https://www.vietnamplus.vn/vien-chuc-duoc-xep-luong-theo-bac-nghe-nghiep-cua-vi-tri-viec-lam-post1122333.amp), [plo.vn](https://plo.vn/chinh-phu-neu-han-chot-phai-phe-duyet-vi-tri-viec-lam-vien-chuc-la-1-7-2027-post913364.html), [pbgdpl Cần Thơ](https://pbgdpl.cantho.gov.vn/nghi-dinh-so-2322026nd-cp-ngay-2662026-cua-chinh-phu-quy-dinh-ve-vi-tri-viec-lam-vien-chuc) |
| **NĐ 233/2026/NĐ-CP** đánh giá, xếp loại chất lượng ĐVSNCL và viên chức | Thay NĐ 90/2020; thang 100 (30 + 70); ≥ 90 HTXS, 70–<90 HTT, 50–<70 HTNV, < 50 KHT; đánh giá theo tháng/quý + xếp loại năm; đơn vị ban hành quy chế trước 30/11/2026 | Hiệu lực 01/7/2026 | [hatinh.gov.vn](https://hatinh.gov.vn/vi/bai-viet/quy-dinh-moi-ve-danh-gia-xep-loai-chat-luong-don-vi-su-nghiep-cong-lap-va-vien-chuc) |
| **NĐ 234/2026/NĐ-CP** xử lý kỷ luật viên chức | Thay NĐ 112/2020; 4 hình thức (khiển trách, cảnh cáo, cách chức, buộc thôi việc); quyết định kỷ luật có hiệu lực 12 tháng; ghi vào hồ sơ và CSDL | Hiệu lực 01/7/2026 | [vov.vn](https://vov.vn/chinh-tri/nhieu-diem-moi-trong-quy-dinh-xu-ly-ky-luat-vien-chuc-tu-17-post1311043.vov) |
| **NĐ 27/2026/NĐ-CP** (19/1/2026) CSDL quốc gia về CBCCVC | Số định danh cá nhân là mã hồ sơ điện tử; sơ yếu lý lịch điện tử; cơ quan cập nhật biến động trong 3 ngày làm việc; có dự thảo sửa đổi (10/2026) | Hiệu lực 01/7/2026 | [hatinh.gov.vn](https://hatinh.gov.vn/vi/bai-viet/tu-ngay-172026-su-dung-so-dinh-danh-ca-nhan-lam-ma-dinh-danh-ho-so-dien-tu-can-bo-cong-chuc-vien-chuc), [dự thảo sửa đổi](https://datafiles.chinhphu.vn/cpp/files/duthaovbpl/2026/Thang10/261021.nghidinhsuadoind27.2026-duthao.pdf) |
| **TT 18/2025/TT-BNV** chế độ báo cáo thống kê ngành Nội vụ | Biểu 0208b (đã làm); biểu số lượng, chất lượng viên chức (Đợt 5) | Đang dùng; cần kiểm có thông tư sửa đổi năm 2026 không trước NC-B27 | [baolamdong](https://baolamdong.vn/da-co-thong-tu-18-2025-tt-bnv-quy-dinh-che-do-bao-cao-thong-ke-nganh-noi-vu-395243.html), [vbpl.vn](https://vbpl.vn/TW/Lists/vbpq/Attachments/183970/18_2025_TT-BNV_676204.doc) |
| **NĐ 161/2026/NĐ-CP** lương cơ sở | 2.530.000 đ/tháng từ 01/7/2026 (chỉ tham khảo; Q3 không tính tiền lương) | Hiệu lực 01/7/2026 | [hatinh.gov.vn](https://hatinh.gov.vn/vi/bai-viet/chinh-thuc-tang-luong-co-so-len-2530000-dongthang-tu-0172026), [EY](https://www.ey.com/vi_vn/technical/tax/tax-and-law-updates/nghi-dinh-161-2026-nd-cp-tang-muc-luong-co-so-tu-ngay-1-thang-7-nam-2026) |
| **NĐ 164/2026/NĐ-CP** (15/5/2026) kiểm soát tài sản, thu nhập | Thay NĐ 130/2020; kê khai hằng năm với người từ Trưởng phòng và tương đương có phụ cấp chức vụ ≥ 0,25…; 4 loại kê khai | Hiệu lực 01/7/2026 | [quanlynhanuoc.vn](https://www.quanlynhanuoc.vn/2026/05/21/quy-dinh-moi-ve-ke-khai-tai-san-thu-nhap-cua-nguoi-giu-chuc-vu/) |
| Bộ luật Lao động 2019 Đ169 + **NĐ 135/2020/NĐ-CP** tuổi nghỉ hưu | 2021: nam 60t3th, nữ 55t4th; mỗi năm nam +3 tháng, nữ +4 tháng; 2027: nam 61t9th, nữ 57t4th | Đang hiệu lực | [vneconomy](https://vneconomy.vn/tiep-tuc-tang-tuoi-nghi-huu-trong-nam-2027.htm) |
| Luật Bảo vệ dữ liệu cá nhân **91/2025/QH15** + **NĐ 356/2025/NĐ-CP** | Căn cứ cho phân quyền tối thiểu, che dữ liệu nhạy cảm, nhật ký truy cập, mã hóa đường truyền/bản sao lưu | Đang hiệu lực (ngày hiệu lực cụ thể cần đối chiếu) | [thuvienphapluat – Luật](https://thuvienphapluat.vn/van-ban/Bo-may-hanh-chinh/Luat-Bao-ve-du-lieu-ca-nhan-2025-so-91-2025-QH15-625628.aspx?tab=1), [thuvienphapluat – NĐ 356](https://thuvienphapluat.vn/van-ban/Quyen-dan-su/Nghi-dinh-356-2025-ND-CP-huong-dan-Luat-Bao-ve-du-lieu-ca-nhan-687428.aspx) |

**Chưa xác minh (cần kiểm trước đợt liên quan):** thông tư hướng dẫn nâng bậc lương thường xuyên/trước hạn sau NĐ 232/2026 (R3, trước Đợt 3); văn bản quy định mẫu sơ yếu lý lịch 2C hiện hành (R5, trước Đợt 6); quy định thông báo/quyết định nghỉ hưu trước 6/3 tháng (R4, trước Đợt 2); Luật Khám bệnh, chữa bệnh 2023 về thời hạn giấy phép hành nghề (R8); Luật BHXH 2024 (chỉ liên quan P3).
