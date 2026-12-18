# Đặc tả mẫu biểu 0208b.N.CBCCVC và các biểu liên quan — chép từ tệp Excel gốc (EX-B00)

> Người lập: coder, 2026-12-18. Nguồn: tệp Excel "ĐỀ ÁN CTCL – THỐNG KÊ ĐÀO TẠO 2026" (chỉ đọc; công thức đọc bằng openpyxl). Đầu vào kế hoạch: `docs/PLAN-EXCEL-DAO-TAO.md` §3, §4.1; `docs/PHAN-TICH-EXCEL-DAO-TAO-2026.md` (PT).
> Tài liệu này **không chứa tên/thông tin người thật**. Các ô tên người ký (người lập bảng, Giám đốc, Phó trưởng phòng TCCB) ở cuối các biểu cố ý **không chép**; chỉ ghi chức danh.
> Fixture: `backend/tests/fixtures/nhap-tt-mau.xlsx` (xem mục 9).
> Chờ Thuyen duyệt (GA7): mục 1–2 là bố cục để code `bnv-0208b.ts`.

## 0. Quy ước đọc tài liệu

- "NHAP TT" là sheet nhập liệu (dòng 1 = tiêu đề, dữ liệu từ dòng 2; công thức/vùng đếm kéo đến dòng 2024). Ký hiệu **cột NHAP TT** viết hoa: D, G, H, AO, AU…
- Các điều kiện chung trong công thức biểu (viết tắt dùng suốt tài liệu):
  - **Y**: cột AW = ô `Q2` (năm báo cáo; AW = năm của NGÀY BẮT ĐẦU cột H). `Q2` = `YEAR(NOW())` (tự lấy năm hiện tại, không có ô nhập tay).
  - **VC**: cột AX = "Viên chức" (AX là Loại nhân viên đối chiếu, lấy từ cột R).
  - **D≠rỗng**: cột D (HỌ VÀ TÊN) có giá trị.
  - **TN** / **NN**: cột AO = "Trong nước" / "Nước ngoài".
  - **ĐT**: cột AU = "Đào tạo"; **BD**: cột AU = "Bồi dưỡng".
  - "lượt" = một dòng NHAP TT thỏa điều kiện. Mọi số đếm là đếm DÒNG (COUNTIFS), không loại trùng người.
- **Ô để trống (`""`) khi có chặn.** Mỗi ô số liệu là `IF(OR(chặn1, chặn2, …), "", số)`. Khi một chặn đúng, ô hiện **trống** (không phải 0). Các dòng "Tổng số" (cộng các dòng con) cũng trống nếu **bất kỳ** dòng con nào trống (`IF(COUNT(..)=n, SUM(..), "")`). "0" nghĩa là không phát sinh.
- Hai chặn chung của mọi ô số liệu thuộc nhóm g (g = ĐT cho dòng 13–36; g = BD cho dòng 38–79):
  - **K1(g)**: có lượt (AU = g, Y) mà AX = "Chưa xác định" (loại nhân viên thiếu/lỗi) — tính cả lượt NLĐ.
  - **K2(g)**: có lượt VC (AU = g, Y, D≠rỗng) mà AO không phải "Trong nước"/"Nước ngoài" (thiếu phạm vi học). Công thức: số lượt VC − số lượt VC TN − số lượt VC NN > 0.
  Nếu K1 hoặc K2 đúng thì **mọi ô** (kể cả mọi cột C–N) của nhóm g đều trống.
- Lượt không có năm bắt đầu (AW = "Chưa xác định") hoặc thuộc năm khác **bị loại im lặng** (không báo gì trong biểu; chỉ hiện trong cột BC "Ngày bắt đầu" và `Q19` không tính).
- Lượt có AU = "Chưa phân loại" (Loại hình ngoài danh sách) **không vào dòng nào** của biểu; chỉ hiện ở cột BC "Loại hình; ".

## 1. Mọi dòng biểu sheet "MAU BC BNV" (dòng 12–79)

Cột "Mã số" (cột B) **để trống ở mọi dòng** (chỉ có tiêu đề "Mã số"; không có mã dòng như 01, 02…). Cột A chứa nhãn có đánh số tay (xem "5." bị thiếu ở dòng 53). Nhãn chép **nguyên văn**, kể cả khoảng trắng đôi và xuống dòng.

### 1.1 Điều kiện theo cột (áp cho mọi dòng số liệu; cột C là gốc)

| Cột | Tiêu đề (dòng 8–10) | Mã cột (dòng 11) | Điều kiện thêm vào điều kiện của cột C | Chặn thêm (trắng ô) — xét trên TOÀN BỘ lượt TN/NN của dòng (không thu hẹp theo cột), trừ dòng kinh phí |
|---|---|---|---|---|
| C | Tổng số | C | (không thêm) | không |
| D | Viên chức giữ vị trí việc làm lãnh đạo, quản lý | 1 | AY = "Quản lý" | có lượt có AY = "Chưa xác định" |
| E | Hạng I | 4 | AY = "Không quản lý" và AZ = 1 | AY = "Chưa xác định"; hoặc (AY = "Không quản lý" và AZ = "Chưa xác định") |
| F | Hạng II | 6 | AY = "Không quản lý" và AZ = 2 | như E |
| G | Hạng III | 8 | AY = "Không quản lý" và AZ = 3 | như E |
| H | Hạng IV | 9 | AY = "Không quản lý" và AZ = 4 | như E |
| I | Hạng V | 10 | AY = "Không quản lý" và AZ = 5 | như E |
| J | Từ 30 trở xuống | 11 | BA > 0 và BA ≤ 30 | có lượt có BA = "Chưa xác định" |
| K | Từ 31 đến 40 | 12 | BA ≥ 31 và BA ≤ 40 | như J |
| L | Từ 41 đến 50 | 13 | BA ≥ 41 và BA ≤ 50 | như J |
| M | Từ 51 đến 60 | 14 | BA ≥ 51 và BA ≤ 60 | như J |
| N | Trên 60 tuổi | 15 | BA > 60 | như J |

Với **dòng kinh phí** (23, 24, 35, 36, 56, 57, 78, 79) chặn "số" (AS/AT không phải số) được xét **trong phạm vi của cột** (ví dụ cột J chỉ xét lượt có BA ≤ 30); xem 1.3.

Tính chất cần nhớ: cột C **không** chặn theo hạng/tuổi, nên C có thể có số khi D–N trống. Biểu không có cột "Tổng số" = D + E..I; hai đẳng thức C = D + ΣE..I và C = ΣJ..N chỉ được **kiểm tra** ở khối P18–S93 (mục 7), không ép.

### 1.2 Bảng dòng

Ký hiệu "cơ sở" cho từng nhóm:
- **Cơ sở ĐT-TN** = ĐT + Y + VC + D≠rỗng + TN. **Cơ sở ĐT-NN** = như trên với NN.
- **Cơ sở BD-TN** = BD + Y + VC + D≠rỗng + TN. **Cơ sở BD-NN** = như trên với NN.
- "Chặn riêng" = chặn thêm ngoài K1/K2; "chặn xét trên toàn bộ cơ sở của dòng".

| Dòng Excel | STT/mã (nhãn) | Nhãn NGUYÊN VĂN (cột A) | Điều kiện tính (cột C) và chặn riêng |
|---|---|---|---|
| 12 | — | `A. Đào tạo viên chức` | Dòng tiêu đề nhóm, không có số. |
| 13 | I | `I. Đào tạo trong nước` | Đếm lượt Cơ sở ĐT-TN. Chỉ K1, K2. |
| 14 | — | `Tổng số:` | Bằng dòng 13 (`IF(COUNT(x13)=1, SUM(x13), "")`) — mọi cột. |
| 15 | 1 | `1. Trong đó:` | Tiêu đề, không số. |
| 16 | — | `- Người dân tộc thiểu số` | Cơ sở ĐT-TN và AV = "Có". Chặn riêng: có lượt Cơ sở ĐT-TN có AV = "Chưa xác định". |
| 17 | — | `- Nữ` | Cơ sở ĐT-TN và BB = "Nữ". Chặn riêng: có lượt Cơ sở ĐT-TN có BB = "Chưa xác định". |
| 18 | 2 | `2. Đào tạo sau đại học` | Tiêu đề, không số. |
| 19 | — | `- Tiến sĩ, CKII` | Cơ sở ĐT-TN và AP = "Tiến sĩ" **cộng** Cơ sở ĐT-TN và AP = "CKII". Chặn riêng: có lượt Cơ sở ĐT-TN có AP = "Chưa xác định". |
| 20 | — | `- Thạc sĩ, CKI` | Cơ sở ĐT-TN và AP = "Thạc sĩ" **cộng** AP = "CKI". Chặn riêng: AP = "Chưa xác định" (Cơ sở ĐT-TN). |
| 21 | 3 | `3. Kinh phí (Triệu đồng)` | Tiêu đề, không số. |
| 22 | — | `Tổng số:` | = dòng 23 + dòng 24 (trống nếu một trong hai trống). |
| 23 | — | `- Nguồn NSNN` | `SUMIFS(AS, Cơ sở ĐT-TN) / 1.000.000`. Chặn riêng: có lượt Cơ sở ĐT-TN mà AS không phải số. |
| 24 | — | `- Nguồn khác` | `SUMIFS(AT, Cơ sở ĐT-TN) / 1.000.000`. Chặn riêng: AT không phải số. |
| 25 | II | `II. Đào tạo ở nước ngoài` | Đếm lượt Cơ sở ĐT-NN. Chỉ K1, K2. (Không có dòng "Tổng số:" riêng.) |
| 26 | 1 | `1. Trong đó:` | Tiêu đề, không số. |
| 27 | — | `- Người dân tộc thiểu số` | Cơ sở ĐT-NN và AV = "Có". Chặn: AV = "Chưa xác định" (Cơ sở ĐT-NN). |
| 28 | — | `- Nữ` | Cơ sở ĐT-NN và BB = "Nữ". Chặn: BB = "Chưa xác định". |
| 29 | 2 | `2. Đào tạo sau đại học` | Tiêu đề, không số. |
| 30 | — | `- Tiến sĩ` | Cơ sở ĐT-NN và AP = "Tiến sĩ" (**không** cộng CKII). Chặn: AP = "Chưa xác định". |
| 31 | — | `- Thạc sĩ` | Cơ sở ĐT-NN và AP = "Thạc sĩ" (**không** cộng CKI). Chặn: AP = "Chưa xác định". |
| 32 | 3 | `3. Kinh phí (Triệu đồng)` | Tiêu đề, không số. |
| 33 | — | `Tổng số:` | = dòng 35 + dòng 36. |
| 34 | — | `Trong đó:` | Tiêu đề, không số. |
| 35 | — | `- Nguồn NSNN` | `SUMIFS(AS, Cơ sở ĐT-NN) / 1.000.000`. Chặn: AS không phải số. |
| 36 | — | `- Nguồn khác` | `SUMIFS(AT, Cơ sở ĐT-NN) / 1.000.000`. Chặn: AT không phải số. |
| 37 | B | `B. Bồi dưỡng viên chức` | Dòng tiêu đề nhóm, không số. |
| 38 | I | `I. Bồi dưỡng trong nước` | Đếm lượt Cơ sở BD-TN (mọi Loại hình thuộc nhóm BD). Chỉ K1, K2. |
| 39 | 1 | `1. Lý luận chính trị` | = dòng 40 + 41 + 42. |
| 40 | — | `- Cao cấp` | Cơ sở BD-TN và N = "Lý luận chính trị" và **G (Tên lớp) = "Cao cấp lý luận chính trị"** (so khớp nguyên chuỗi). Không chặn riêng. |
| 41 | — | `- Trung cấp` | Cơ sở BD-TN và N = "Lý luận chính trị" và G = "Trung cấp lý luận chính trị". (Cột D của dòng này viết `"<>"&""` thay `"<>"` — tương đương, không khác nghĩa.) |
| 42 | — | `- Sơ cấp` | Cơ sở BD-TN và N = "Lý luận chính trị" và G = "Sơ cấp lý luận chính trị". |
| 43 | 2 | `2. Quốc phòng An ninh` | = dòng 44 + 45 + 46 + 47. |
| 44 | — | `- Đối tượng 1` | Cơ sở BD-TN và N = "ANQP ĐT 1". |
| 45 | — | `- Đối tượng 2` | Cơ sở BD-TN và N = "ANQP ĐT 2". |
| 46 | — | `- Đối tượng 3 và tương  đương đối tượng 3` (2 dấu cách giữa "tương" và "đương") | Cơ sở BD-TN và N = "ANQP ĐT 3". |
| 47 | — | `- Đối tượng 4 và tương  đương đối tượng 4` (2 dấu cách) | Cơ sở BD-TN và N = "ANQP ĐT 4". |
| 48 | 3 | `3. Theo tiêu chuẩn chức danh nghề nghiệp viên chức chuyên ngành` | Cơ sở BD-TN và N = "CDNN". (Dòng cha có số liệu; không có dòng con.) |
| 49 | 4 | `4. Theo yêu cầu vị trí việc làm viên chức` | = dòng 50 + 51 + 52. |
| 50 | — | `- Chức danh nghề nghiệp chuyên\nngành` (có ký tự xuống dòng) | Cơ sở BD-TN và AA = "CM" và N ∈ {"Bồi dưỡng", "Chứng chỉ quản lý"} (cộng hai phép đếm). AA = nhóm CM/HC/HTPV của CDNN người học (bảng CSDL). |
| 51 | — | `- Chức danh nghề nghiệp chuyên môn dùng chung` | như dòng 50 với AA = "HC". |
| 52 | — | `- Hỗ trợ, phục vụ` | như dòng 50 với AA = "HTPV". |
| 53 | **6** (không có "5.") | `6. Kinh phí (Triệu đồng)` | Tiêu đề, không số. Nhãn đánh số nhảy từ "4." sang "6." — chép nguyên văn khi xuất. |
| 54 | — | `Tổng số:` | = dòng 56 + dòng 57. |
| 55 | — | `Trong đó:` | Tiêu đề, không số. |
| 56 | — | `- Nguồn ngân sách nhà nước` | `SUMIFS(AS, Cơ sở BD-TN) / 1.000.000`. Chặn: AS không phải số. |
| 57 | — | `- Nguồn khác` | `SUMIFS(AT, Cơ sở BD-TN) / 1.000.000`. Chặn: AT không phải số. |
| 58 | II | `II. Bồi dưỡng ở nước ngoài` | Đếm lượt Cơ sở BD-NN. Chỉ K1, K2. |
| 59 | 1 | `1. Trong đó:` | Tiêu đề, không số. |
| 60 | — | `- Người dân tộc thiểu số` | Cơ sở BD-NN và AV = "Có". Chặn: AV = "Chưa xác định". |
| 61 | — | `- Nữ` | Cơ sở BD-NN và BB = "Nữ". Chặn: BB = "Chưa xác định". |
| 62 | 2 | `2. Nội dung bồi dưỡng` | Tiêu đề, không số. |
| 63 | — | `Quản lý, điều hành chương trình KT - XH` | Cơ sở BD-NN và AQ = nguyên chuỗi nhãn này. Chặn chung cho 63–70: có lượt Cơ sở BD-NN mà AQ trống. |
| 64 | — | `Quản lý hành chính công` | Cơ sở BD-NN và AQ = nhãn. |
| 65 | — | `Quản lý nhà nước, chuyên ngành, lĩnh vực` | Cơ sở BD-NN và AQ = nhãn. |
| 66 | — | `Xây dựng và phát triển nguồn nhân lực` | Cơ sở BD-NN và AQ = nhãn. |
| 67 | — | `Quản lý ngân sách nhà nước` | Cơ sở BD-NN và AQ = nhãn. |
| 68 | — | `Phương pháp giảng dạy` | Cơ sở BD-NN và AQ = nhãn. |
| 69 | — | `Ngoại ngữ` | Cơ sở BD-NN và AQ = nhãn. |
| 70 | — | `Nội dung khác` | Cơ sở BD-NN và AQ = nhãn. |
| 71 | 3 | `3. Theo thời gian bồi dưỡng` | Tiêu đề, không số. |
| 72 | — | `Trên 1 năm` | Cơ sở BD-NN và AR = "Trên 1 năm". Chặn chung cho 72–74: có lượt Cơ sở BD-NN mà AR trống. |
| 73 | — | `Từ 1 tháng đến 12 tháng` | Cơ sở BD-NN và AR = "Từ 1 tháng đến 12 tháng". |
| 74 | — | `Dưới 1 tháng` | Cơ sở BD-NN và AR = "Dưới 1 tháng". |
| 75 | 4 | `4. Kinh phí bồi dưỡng (Triệu đồng)` | Tiêu đề, không số. |
| 76 | — | `Tổng số:` | = dòng 78 + dòng 79. |
| 77 | — | `Trong đó:` | Tiêu đề, không số. |
| 78 | — | `- Nguồn ngân  sách nhà nước` (2 dấu cách giữa "ngân" và "sách") | `SUMIFS(AS, Cơ sở BD-NN) / 1.000.000`. Chặn: AS không phải số. |
| 79 | — | `- Nguồn khác` | `SUMIFS(AT, Cơ sở BD-NN) / 1.000.000`. Chặn: AT không phải số. |

Ghi chú về bảng:
1. Nhãn nội dung BD nước ngoài ở dòng 63–70 **chính là danh sách chọn** của cột AQ (kiểm tra dữ liệu `INDIRECT('MAU BC BNV'!$A$63:$A$70)`); khi nhập lại tệp NHAP TT phải so khớp đúng các chuỗi này.
2. Dòng "Dân tộc thiểu số", "Nữ" của phần BD trong nước **không có** (chỉ có ở Đào tạo trong nước/ngoài nước và BD nước ngoài). Phần BD trong nước không có dòng "Trong đó" nào ngoài các dòng 39–52.
3. Dòng 38 (tổng BD trong nước) được **đếm độc lập**, không phải tổng của 39 + 43 + 48 + 49. Lượt có Loại hình "Bồi dưỡng"/"Chứng chỉ quản lý" mà CDNN không có nhóm (AA lỗi `#N/A`), lượt LLCT có tên lớp khác 3 tên chuẩn, v.v. nằm trong dòng 38 nhưng **không nằm ở dòng con nào và không có cảnh báo**.
4. Dòng 25 và 58 là dòng cha có số liệu thật (đếm lượt), không phải tiêu đề.
5. Dòng 14 chỉ nhắc lại dòng 13; dòng "Tổng số:" của các nhóm kinh phí là tổng hai dòng con.

### 1.3 Chặn của dòng kinh phí theo cột

Với dòng 23/24/35/36/56/57/78/79, ô cột X (X ∈ C…N) trống khi: K1/K2 đúng, **hoặc** (chặn cột, nếu X ∈ D…N: có lượt trong cơ sở dòng với AY/AZ/BA chưa xác định như bảng 1.1), **hoặc** có lượt trong **cơ sở dòng đã thu hẹp theo điều kiện cột X** mà AS (hoặc AT) không phải số. Số tiền = tổng AS (hoặc AT) của các lượt thuộc cột X chia 1.000.000, **không làm tròn** trong công thức. Định dạng hiển thị: dòng 22–24 và 54–57: `#,##0.00`; dòng 33–36 và 76–79: `#,##0.000`; các ô đếm: `#,##0` (số 0 hiện dấu "-").

Lưu ý quan trọng về AS/AT: AS là công thức `=K` nên **K để trống cho AS = 0 (là số, không bị chặn)**; chỉ khi K chứa **chữ** (ví dụ "-") thì AS không phải số và chặn dòng kinh phí. AT là hằng số 0 nhập sẵn cho mọi dòng; để trống/xóa AT mới bị chặn.

## 2. Đầu biểu, 12 cột, chân biểu

- Vùng in: `A1:N87`. Cột P, Q, R **ẩn**; S hiện. Ô gộp: `A1:C6`, `D1:H6`, `I1:N6`, `A7:N7`, `A8:A10`, `B8:B10`, `C8:C10`, `D8:N8`, `D9:D10`, `E9:I9`, `J9:N9`, `A81:D81`, `I81:N81`, `A87:D87`, `I87:N87`.
- **A1 (gộp A1:C6)**, 4 dòng: `Biểu số: 0208b.N.CBCCVC` / `Ban hành theo Thông tư số 18/2025/TT-BNV ` / `ngày 08/10/2025 của Bộ trưởng Bộ Nội vụ` / `Ngày nhận báo cáo:`.
- **D1 (gộp D1:H6)**, công thức: `="SỐ LƯỢT VIÊN CHỨC ĐƯỢC "&CHAR(10)&"ĐÀO TẠO, BỒI DƯỠNG"&CHAR(10)&"NĂM "&$Q$2` → 3 dòng: `SỐ LƯỢT VIÊN CHỨC ĐƯỢC ` / `ĐÀO TẠO, BỒI DƯỠNG` / `NĂM <năm>`.
- **I1 (gộp I1:N6)**: `Đơn vị báo cáo: Bệnh viện Mắt` / `Đơn vị nhận báo cáo: Sở Y tế TP. Hồ Chí Minh`.
- **A7 (gộp A7:N7)**: `Đơn vị tính: Số lượt; Kinh phí: Triệu đồng.`
- **Dòng 8–10 (tiêu đề cột)**: A8 `Nội dung`; B8 `Mã số`; C8 `Tổng số`; D8 `Trong đó` (gộp D8:N8); D9 `Viên chức giữ vị trí việc làm lãnh đạo, quản lý` (gộp D9:D10); E9 `Viên chức không giữ vị trí việc làm lãnh đạo, quản lý` (gộp E9:I9) với E10 `Hạng I`, F10 `Hạng II`, G10 `Hạng III`, H10 `Hạng IV`, I10 `Hạng V`; J9 `Chia theo nhóm tuổi` (gộp J9:N9) với J10 `Từ 30 trở xuống`, K10 `Từ 31 đến 40`, L10 `Từ 41 đến 50`, M10 `Từ 51 đến 60`, N10 `Trên 60 tuổi`.
- **Dòng 11 (đánh mã cột)**: A11 `A`, B11 `B`, C11 `C`, D11 `1`, E11 `4`, F11 `6`, G11 `8`, H11 `9`, I11 `10`, J11 `11`, K11 `12`, L11 `13`, M11 `14`, N11 `15`. (Là chuỗi ký tự; số 2,3,5,7 không dùng — chép nguyên văn.)
- **12 cột số liệu**: C (Tổng số), D (lãnh đạo, quản lý), E–I (Hạng I–V), J–N (5 nhóm tuổi). Cột A/B không phải số liệu.
- **Chân biểu**: A81 (gộp A81:D81) `Người lập bảng`; I81 (gộp I81:N81) `GIÁM ĐỐC`; dòng 82–86 trống (chỗ ký); dòng 87: tên người lập (A87) và tên Giám đốc (I87) — **không chép tên**, khi xuất chỉ để trống hoặc lấy cấu hình.
- **Ô điều khiển (cột P/Q, ẩn)**: `P2` `Năm báo cáo`, `Q2` `=YEAR(NOW())`; `P3` `Cách tính kỳ`, `Q3` `Theo năm bắt đầu học tại cột H`; `P5` `Hướng dẫn bổ sung dữ liệu: xem dòng 96–105 bên dưới.`

## 3. Tiêu đề và cột sheet NHAP TT (A–BF)

Tiêu đề lấy nguyên văn dòng 1 (kể cả dấu cách cuối, ký tự xuống dòng `\n`). Công thức `dtb` = vùng `'[FILE TONG CONG]'!C4:BF5000` của tệp ngoài **FILE THEO DOI NHAN SU** (liên kết gãy). Số "cột n của dtb" tính từ cột C của tệp ngoài (n = 1 là C). Tên cột của tệp ngoài **không có** trong bộ nhớ đệm nên các cột bên dưới chỉ suy ra từ công thức và giá trị đệm (xem điểm không chắc).

**Phải đọc cột theo vị trí, không theo tiêu đề:** nhiều tiêu đề lặp (`Giới tính` ở O và T; `NGÀY BẮT ĐẦU ` ở H và AM; `NGÀY KẾT THÚC ` ở I và AN; `TÊN LỚP` ở G và AE; `KINH PHÍ` ở K và AH; `Loại hình` ở N và AI; `TÊN TRƯỜNG ` ở J và AG; `CHỨC DANH/ CHỨC VỤ` ở F và AD; `Họ và tên` ở AB cũng gần giống `HỌ VÀ TÊN ` ở D). Importer phải lấy **lần xuất hiện đầu tiên** hoặc dùng vị trí A–BF. Ô B1 là số `0`; C1…, Q1, X1, AL1 trống (Q, X, AL là cột đệm không dùng).

| Cột | Tiêu đề (dòng 1) | Nhập tay / Công thức | Nội dung |
|---|---|---|---|
| A | `Tổng hợp` | Công thức | `=IF(AK=1, SUM($AK$2:AK), "")` — đếm kết quả tra cứu. |
| B | `0` | Công thức | Số thứ tự LỚP: tăng thêm 1 khi khóa lớp `Y` (G&"-"&H) xuất hiện lần đầu; `""` nếu `Y = "-"`. Dùng cho sheet THONG KE. |
| C | `STT` | Nhập tay | Số thứ tự dòng. |
| D | `HỌ VÀ TÊN ` | **Nhập tay** | Họ tên (có thể kèm hậu tố năm, ví dụ "Họ Tên-1980", để tránh trùng khi VLOOKUP). |
| E | `KHOA\nPHÒNG ` | Công thức | Tra khoa/phòng: `VLOOKUP(D, dtb, 2)`. |
| F | `CHỨC DANH/ CHỨC VỤ` | Công thức | Nếu chức vụ (dtb cột 6) trống/0 hoặc bắt đầu bằng "Xử lý" (5 ký tự) hoặc "Phụ tr" (6 ký tự) → lấy chức danh (dtb cột 12); ngược lại lấy chức vụ. |
| G | `TÊN LỚP` | **Nhập tay** | |
| H | `NGÀY BẮT ĐẦU ` | **Nhập tay** (ngày) | Quyết định năm báo cáo (cột AW). |
| I | `NGÀY KẾT THÚC ` | **Nhập tay** (ngày) | |
| J | `TÊN TRƯỜNG ` | **Nhập tay** | |
| K | `KINH PHÍ` | **Nhập tay** (số, đồng) | Là kinh phí NSNN (AS = K). |
| L | `NGÀY LÀM HS CỬ ĐT, BD` | **Nhập tay** (ngày, có thể trống) | |
| M | `Ghi chú` | **Nhập tay** (có thể trống) | |
| N | `Loại hình` | **Nhập tay** | Văn bản tự do, **không có danh sách chọn** trên sheet (danh sách tham chiếu nằm ở CSDL!A2:A8: Đào tạo chuyên môn, Bồi dưỡng, Lý luận chính trị, Chứng chỉ quản lý, ANQP ĐT 3, ANQP ĐT 4, CDNN). Công thức AU còn chấp nhận "ANQP ĐT 1", "ANQP ĐT 2" dù CSDL không liệt kê. |
| O | `Giới tính` | Công thức | `VLOOKUP(D, dtb, 5)` (cột chưa bọc IFERROR; lỗi `#N/A` nếu không có người). |
| P | `Dân tộc` | Công thức | `dtb` cột 36; lỗi hoặc rỗng/0 → "Kinh". |
| Q | (trống) | — | |
| R | `Loại nhân viên` | Công thức | `dtb` cột 26; lỗi → "Khác". |
| S | `Tuổi` | Công thức | `dtb` cột 4 (tuổi do tệp ngoài tính sẵn); lỗi → "". |
| T | `Giới tính` | Công thức | như O nhưng bọc IFERROR → "". |
| U | `CDNN` | Công thức | Tên CDNN: `VLOOKUP(VLOOKUP(D, dtb, 11), CSDL!$C$2:$F$100, 2)` (dtb cột 11 = mã số CDNN, tra sang cột "CDNN" của CSDL); lỗi → "". |
| V | `Chức vụ` | Công thức | Chức vụ (dtb cột 6); nếu rỗng/0, hoặc bắt đầu "Phụ trách" (9 ký tự) hoặc "Xử lý" (5 ký tự) → `0`; còn lại giữ nguyên chức vụ. |
| W | `Chức vụ QH` | Công thức | `VLOOKUP(D, '[2]TONG KET BANG CAP VCQH'!B4:H999, 6)`, lỗi → `0` (tra tệp QUY HOẠCH ngoài; khác 0 = có trong danh sách quy hoạch, **không** xét nhiệm kỳ). |
| X | (trống) | — | |
| Y | `Check STT` | Công thức | `=G&"-"&H` — khóa lớp (Tên lớp + "-" + số ngày Excel của ngày bắt đầu). Không có Loại hình trong khóa. |
| Z | `Check Hạng CDNN` | Công thức | `VLOOKUP(mã CDNN, CSDL!C2:F100, 4)` = cột "Hạng" (1–5). |
| AA | `Check loại CDNN` | Công thức | `VLOOKUP(mã CDNN, CSDL!C2:G100, 5)` = nhóm "CM" / "HC" / "HTPV" (CSDL cột G). Lỗi `#N/A` nếu CDNN không có trong CSDL. |
| AB | `Họ và tên` | Công thức | Cờ tra cứu: D bằng ô điều kiện `'TRA CỨU'!B3`. |
| AC | `KHOA/PHÒNG ` | Công thức | Cờ tra cứu theo khoa/phòng (`'TRA CỨU'!C3`). |
| AD | `CHỨC DANH/ CHỨC VỤ` | Công thức | Cờ theo chức danh (`D3`). |
| AE | `TÊN LỚP` | Công thức | Cờ theo tên lớp (`E3`). |
| AF | `THỜI GIAN` | Công thức | `=OR(AM=1, AN=1)`. |
| AG | `TÊN TRƯỜNG ` | Công thức | Cờ theo trường (`H3`). |
| AH | `KINH PHÍ` | Công thức | Cờ: K ≥ kinh phí tối thiểu (`I3`). |
| AI | `Loại hình` | Công thức | Cờ theo loại hình (`J3`). |
| AJ | `VCQH` | Công thức | Cờ: W ≠ 0 khi ô `K3` có giá trị. |
| AK | `TỔNG HỢP` | Công thức | 1 khi mọi cờ AB..AJ bằng 1 theo các điều kiện tra cứu đã nhập. |
| AL | (trống) | — | |
| AM | `NGÀY BẮT ĐẦU ` | Công thức | Cờ: ngày bắt đầu nằm trong khoảng tra cứu (`F3`..`G3`) hoặc cùng tháng/năm với `F3`. |
| AN | `NGÀY KẾT THÚC ` | Công thức | Tương tự cho ngày kết thúc. |
| AO | `Phạm vi học` | **Nhập tay** | Danh sách chọn: "Trong nước", "Nước ngoài", "Chưa xác định" (trong tệp mẫu 425/425 dòng đã nhập "Trong nước"). |
| AP | `Trình độ đào tạo` | Công thức (ghi đè được tay) | Nếu D rỗng → ""; nếu N ≠ "Đào tạo chuyên môn" → ""; tìm trong G (SEARCH, không phân biệt hoa/thường) theo thứ tự: "Tiến sĩ" → "Tiến sĩ"; "Chuyên khoa II" → "CKII"; "Thạc sĩ" → "Thạc sĩ"; "Chuyên khoa I" → "CKI"; "Cử nhân" → "Đại học"; không khớp → "Chưa xác định". Danh sách chọn: "Tiến sĩ, CKII, Thạc sĩ, CKI, Đại học, Khác, Chưa xác định". |
| AQ | `Nội dung BD nước ngoài` | **Nhập tay** | Danh sách chọn = nhãn dòng 63–70 biểu BNV (chỉ nhập khi BD nước ngoài). |
| AR | `Nhóm thời gian BD nước ngoài` | **Nhập tay** | Danh sách chọn: "Trên 1 năm", "Từ 1 tháng đến 12 tháng", "Dưới 1 tháng". **Không có công thức tự tính** (khác Q5 của PLAN). |
| AS | `Kinh phí NSNN (đồng)` | Công thức | `=K`. |
| AT | `Kinh phí nguồn khác (đồng)` | **Nhập tay** (mặc định 0) | Hằng số 0 điền sẵn cho mọi dòng. |
| AU | `Nhóm hoạt động` | Công thức | D rỗng → ""; N = "Đào tạo chuyên môn" → "Đào tạo"; N ∈ {"Bồi dưỡng", "Lý luận chính trị", "Chứng chỉ quản lý", "ANQP ĐT 1", "ANQP ĐT 2", "ANQP ĐT 3", "ANQP ĐT 4", "CDNN"} → "Bồi dưỡng"; khác → "Chưa phân loại". |
| AV | `Dân tộc thiểu số` | Công thức | P (cắt khoảng trắng, không phân biệt hoa/thường) = "kinh" → "Không"; = "hoa" hoặc "nùng" → "Có"; **mọi dân tộc khác → "Chưa xác định"** (chặn biểu); lỗi → "Chưa xác định". |
| AW | `Năm bắt đầu học` | Công thức | `YEAR(H)` nếu H là số > 0; ngược lại "Chưa xác định". |
| AX | `Loại nhân viên đối chiếu` | Công thức | R; lỗi/rỗng/0 → "Chưa xác định". Giá trị thực tế gặp: "Viên chức", "Nhân viên hợp đồng"…, "Hợp đồng chuyên môn", "Khác". |
| AY | `Nhóm chức vụ đối chiếu` | Công thức | V lỗi/rỗng → "Chưa xác định"; V = 0 → "Không quản lý"; còn lại → "Quản lý". |
| AZ | `Hạng CDNN đối chiếu` | Công thức | Z nếu là số 1–5; ngược lại "Chưa xác định". |
| BA | `Tuổi đối chiếu` | Công thức | S nếu là số > 0; ngược lại "Chưa xác định". |
| BB | `Giới tính đối chiếu` | Công thức | O nếu "Nam"/"Nữ"; ngược lại "Chưa xác định". |
| BC | `Thông tin cần bổ sung` | Công thức | Nối chuỗi các lý do thiếu, mỗi lý do kết thúc bằng "; ": `Phạm vi học` (AO rỗng/Chưa xác định); `Loại nhân viên` (AX); `Chức vụ` (AY); `Hạng CDNN` (khi AY = "Không quản lý" và AZ chưa xác định); `Tuổi`; `Giới tính`; `Dân tộc`; `Trình độ` (AU = "Đào tạo" và AP chưa xác định); `Nội dung BD nước ngoài` (AU = "Bồi dưỡng", AO = "Nước ngoài", AQ rỗng); `Thời gian BD nước ngoài` (AR rỗng); `Nguồn kinh phí` (AS hoặc AT không phải số); `Loại hình` (AU = "Chưa phân loại"); `Ngày bắt đầu` (AW chưa xác định). |
| BD | `STT chuyển báo cáo BD` | Công thức | Nếu D, N khác rỗng và N ≠ "Đào tạo chuyên môn": số thứ tự luỹ kế (đếm các dòng từ dòng 2 đến dòng hiện tại có D, N khác rỗng và N ≠ "Đào tạo chuyên môn"); ngược lại "". **Không lọc năm, không lọc loại nhân viên.** |
| BE | `Thống kê BS` | Công thức | Xem mục 5. |
| BF | `Thống kê ĐD` | Công thức | Xem mục 5. |

Dòng dữ liệu mẫu trong tệp gốc: 417 dòng (390 Bồi dưỡng, 9 Chứng chỉ quản lý, 9 Lý luận chính trị, 9 Đào tạo chuyên môn). Vùng đếm công thức đến dòng 2024 (dòng hướng dẫn nói "đến dòng 2000").

## 4. Cột của BC BD, BC CM, THONG KE

### 4.1 BC BD — "Danh sách viên chức, NLĐ được cử tham gia BỒI DƯỠNG"
- Đầu: A1 `BỆNH VIỆN MẮT`, A2 `PHÒNG TỔ CHỨC CÁN BỘ`; F1 `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM `, F2 `Độc lập - Tự do - Hạnh phúc `; F4 `Thành phố Hồ Chí Minh, ngày <d> tháng <m> năm 2026` (**gõ tay**); A6 (gộp A6:I6) `DANH SÁCH VIÊN CHỨC, NGƯỜI LAO ĐỘNG BỆNH VIỆN MẮT ` + xuống dòng + `ĐƯỢC CỬ THAM GIA BỒI DƯỠNG NĂM 2026` (năm **gõ cứng**, không theo ô Q2).
- Dòng tiêu đề 8: A `STT`; B `HỌ VÀ TÊN `; C `KHOA\nPHÒNG `; D `CHỨC DANH/ CHỨC VỤ`; E `TÊN LỚP`; F `NGÀY BẮT ĐẦU `; G `NGÀY KẾT THÚC `; H `TÊN TRƯỜNG `; I `KINH PHÍ`; J `Loại hình`; K `CDNN để thống kê`. Phần in là A–I; J, K là cột phụ.
- Dữ liệu từ dòng 9 đến 398 (390 dòng, bằng đúng số lượt BD của dữ liệu mẫu — **sức chứa gần như kín**). A = `STT` nếu số dòng ≤ số lượt có BD > 0 (`COUNTIFS(BD, ">0")`), else ""; B–I lấy từ NHAP TT cột D–K theo `MATCH(STT, cột BD)`; J = N; K = U. **Không lọc năm**; gồm cả NLĐ.
- Cuối (dòng 400–401, công thức): `   - Số lượng Bác sĩ đã cử tham gia đào tạo, bồi dưỡng nâng cao chuyên môn, nghiệp vụ: <N1>/<O1> Bác sĩ, đạt <N1/O1*100 làm tròn 2>%`; dòng 401 tương tự với "Điều dưỡng" (`<N2>/<O2> Điều dưỡng`). `M1` `Số Bác sĩ đã cử đi học` → `N1 = SUM(NHAP TT!BE)`; `M2` `Số Điều dưỡng đã cử đi học` → `N2 = SUM(BF)`; **`O1`, `O2` là hằng số nhập tay** (154 và 451 trong tệp mẫu — hiểu là tổng số bác sĩ / điều dưỡng của bệnh viện; không có nguồn công thức).
- Chân: A403 `NGƯỜI LẬP BẢNG` (tên không chép); H403 `KT. TRƯỞNG PHÒNG`, H404 `PTP. TỔ CHỨC CÁN BỘ` (tên không chép).

### 4.2 BC CM — "Danh sách viên chức, NLĐ được cử tham gia ĐÀO TẠO nâng cao trình độ chuyên môn"
- Sheet này **nhập tay, không nối công thức với NHAP TT**: cột B (họ tên), E/F/G (tên lớp), H, I, J/K là giá trị gõ tay; chỉ A (`SUBTOTAL(103, B…)`), C (khoa/phòng) và D (chức danh) là công thức tra `dtb`.
- Đầu như BC BD; A6 (gộp A6:K6): `DANH SÁCH VIÊN CHỨC, NGƯỜI LAO ĐỘNG BỆNH VIỆN MẮT ĐƯỢC CỬ` + xuống dòng + ` THAM GIA ĐÀO TẠO NÂNG CAO TRÌNH ĐỘ CHUYÊN MÔN NĂM 2026` (năm gõ cứng).
- Tiêu đề (dòng 8–9): A `STT` (A8:A9); B `HỌ VÀ TÊN ` (B8:B9); C `KHOA\nPHÒNG ` (C8:C9); D `CHỨC DANH ` (D8:D9); **E8 `TÊN LỚP` gộp E8:G8** với E9 `ĐẠI HỌC`, F9 `SAU ĐẠI HỌC `, G9 `KHÁC `; H `NGÀY BẮT ĐẦU ` (H8:H9); I `NGÀY KẾT THÚC ` (I8:I9); **J8 `TÊN TRƯỜNG ` gộp J8:K8** với J9 `TRONG NƯỚC `, K9 `NGOÀI NƯỚC `.
- Mỗi người ghi **tên lớp vào đúng một trong ba cột** E/F/G (tên lớp dạng "CKII Nhãn khoa", "Thạc sĩ Điều dưỡng", "Cử nhân chuyên ngành…"); trường ghi vào J hoặc K. Cột I (ngày kết thúc) thường chỉ là **năm** (dự kiến). Dữ liệu từ dòng 10 (36 dòng + một số dòng ghi tay); chân và người ký như BC BD.

### 4.3 THONG KE — thống kê theo lớp
- Dòng 1–2 tiêu đề (A1 `CheckTT`; B1:B2 `TT`; C1:C2 `Lớp đào tạo, bồi dưỡng`; D1:D2 `Đơn vị tổ chức`; E1:E2 `Thời gian`; F1:F2 `Loại hình`; G1 `VCQL`; H1 `VCQH`; I1 `VC`; J1 `NLĐ`; K1 `Tổng`; L1 `Tổng kinh phí viên chức`). Dòng 2 (G2:L2) là tổng cột. Dữ liệu dòng 3–197 (195 lớp tối đa). A, B = số thứ tự lớp (tương ứng NHAP TT cột B).
- C = Tên lớp (NHAP TT G); D = `Đơn vị tổ chức` = Tên trường (J); E = `dd/mm/yyyy - dd/mm/yyyy` (H, I); F = Loại hình (N) của dòng đầu tiên của lớp.
- Khóa lớp: NHAP TT cột B (khóa `Tên lớp + "-" + ngày bắt đầu`, **không gồm Loại hình**). Các cột đếm còn lọc thêm theo `H = ngày trong E`.
- **G `VCQL`**: số dòng của lớp có V ≠ 0 (có chức vụ quản lý), **kể cả NLĐ**.
- **H `VCQH`**: số dòng của lớp có V = 0 **và** W ≠ 0 (thuộc quy hoạch, không quản lý).
- **I `VC`**: số dòng có V = 0, W = 0 và R = "Viên chức".
- **J `NLĐ`**: số dòng có R ≠ "Viên chức" (**kể cả người có chức vụ quản lý/quy hoạch** nên cộng trùng với G/H).
- **K `Tổng`** = G + H + I + J; `K2` hiển thị chỉ khi tổng bốn ô tổng bằng tổng cột K, nếu không để trống.
- **L**: tổng K (kinh phí NSNN, đồng) của các dòng của lớp có R = "Viên chức".
- Nhóm G, H, I loại trừ nhau; J **không** loại trừ với G, H (xem mục 8).

## 5. Công thức đếm bác sĩ / điều dưỡng (BE, BF)

- **BE** (dòng i): `IF(AND(BD_i ≠ "", COUNTIFS(U_i, "Bác sĩ*") = 1), IF(COUNTIFS(D$2:D_i, D_i, U$2:U_i, "Bác sĩ*", BD$2:BD_i, ">0") = 1, 1, 0), 0)`.
  Bằng lời: dòng thuộc danh sách BD (có STT BD) và CDNN của người (cột U) **bắt đầu bằng "Bác sĩ"** → được 1 điểm nếu đây là dòng BD **đầu tiên** của họ tên đó (các dòng từ đầu đến dòng hiện tại có cùng D, U bắt đầu "Bác sĩ", BD > 0 đúng bằng 1); ngược lại 0. Tổng cột BE = số bác sĩ khác nhau đã cử BD.
- **BF**: như BE với tiền tố "Điều dưỡng*".
- Đặc điểm: (1) loại trùng theo **chuỗi họ tên D** (kể cả hậu tố năm, nên "Tên-1980" và "Tên" bị tính là hai người); (2) chỉ xét lượt BD (loại "Đào tạo chuyên môn" không có STT BD); (3) **không lọc theo năm báo cáo** và không lọc VC/NLĐ; (4) tiền tố so khớp không phân biệt hoa/thường (COUNTIFS với ký tự đại diện).
- Trên BC BD: `N1 = SUM(BE)`, `N2 = SUM(BF)`; mẫu số `O1`, `O2` là hằng số nhập tay.

## 6. Công thức tính tuổi của Excel và chênh lệch với quy tắc 31/12

- Cột S (`Tuổi`) = `dtb` cột 4 — **công thức nằm trong tệp ngoài, không đọc được** (liên kết gãy). Bộ nhớ đệm của tệp ngoài cho thấy với **1.295 trong 1.296 dòng** có ngày sinh (cột 3 của `dtb`) và tuổi, **tuổi = 2026 − năm sinh** (kể cả người sinh tháng 11, tháng 12 và tháng 1; không có ca nào lệch 1; 1 dòng còn lại có ngày sinh bất thường, bỏ qua). Tức là Excel tính tuổi theo **hiệu năm** (năm hiện tại − năm sinh), **không** theo ngày sinh/ngày hiện tại.
- Tuổi chỉ lấy khi là số > 0, ngược lại "Chưa xác định" (BA). Biên nhóm tuổi: ≤ 30; 31–40; 41–50; 51–60; > 60 (số nguyên).
- So với quy tắc PLAN (Q1: tuổi = **năm báo cáo − năm sinh**, tức tuổi tại 31/12): **trùng công thức** khi năm báo cáo = năm lúc Excel tính. Hai chênh lệch tiềm tàng:
  1. Nếu công thức ngoài dùng `YEAR(TODAY())` (hoặc `NOW()`), Excel tính theo **năm đang mở tệp**, không theo ô `Q2`; ở bản gốc `Q2 = YEAR(NOW())` nên hai giá trị cùng đổi theo năm. Mở tệp 2027 → tuổi và năm báo cáo cùng tăng, biểu 2026 không còn tái lập được. Phần mềm luôn ổn định (tuổi theo năm báo cáo chọn).
  2. Nếu công thức ngoài là hằng số năm (ví dụ 2026) thì cho cùng kết quả với phần mềm cho biểu 2026.
  Kết luận: với biểu năm hiện hành, nhóm tuổi **không chênh** so với quy tắc 31/12 (cùng hiệu năm). **Không chắc** về dạng công thức của tệp ngoài (xem mục 8.3).

## 7. Khối kiểm tra P18–S93 và dòng hướng dẫn P96–P105 (cột P–R ẩn, S hiện)

### 7.1 Khối "Chỉ tiêu" (P18:Q22)
`P18` `Chỉ tiêu`, `Q18` `Số lượt cần kiểm tra`. Mọi đếm lọc theo Y (năm báo cáo):
| Dòng | Nhãn (cột P) | Công thức (cột Q) |
|---|---|---|
| 19 | `Chưa xác định phạm vi học` | Số lượt (D≠rỗng, Y) − số lượt TN − số lượt NN (mọi loại hình, mọi loại nhân viên). |
| 20 | `Chưa xác định loại nhân viên` | Số lượt (Y) có AX = "Chưa xác định". |
| 21 | `Viên chức chưa xác định hạng` | Số lượt (Y) VC có AY = "Không quản lý" và AZ = "Chưa xác định". |
| 22 | `Viên chức chưa xác định dân tộc` | Số lượt (Y) VC có AV = "Chưa xác định". |

### 7.2 Khối "Đối chiếu từng dòng" (P25:S93)
`P25` `Đối chiếu từng dòng`, `Q25` `Lệch chức vụ / hạng`, `R25` `Lệch nhóm tuổi`, `S25` `Tình trạng`. Với **52 dòng biểu có số liệu** (13, 14, 16, 17, 19, 20, 22, 23, 24, 25, 27, 28, 30, 31, 33, 35, 36, 38–52, 54, 56, 57, 58, 60, 61, 63–70, 72–74, 76, 78, 79), mỗi dòng kiểm tra có nhãn dạng `Dòng <n> — <nhãn nguyên văn dòng đó>` (cột P; các dòng kiểm tra nằm ở dòng 27–93, bỏ trống tại các dòng của tiêu đề nhóm), và:
- **Q** = `C − SUM(D:I)` nếu cả 7 ô C..I đều là số (`COUNT(C:I)=7`), ngược lại "".
- **R** = `C − SUM(J:N)` nếu `COUNT(C, J:N) = 6`, ngược lại "".
- **S**: `"Thiếu dữ liệu"` nếu `COUNT(C:N) < 12` (còn ô trống); ngược lại `"Khớp"` khi cả |Q| và |R| < 0,000001, còn lại `"Cần kiểm tra"`.
Kết quả trong tệp mẫu: hầu hết "Khớp"; "Thiếu dữ liệu" ở dòng 19, 20 (còn lượt có trình độ chưa xác định) và 54, 56 (có kinh phí không phải số).

### 7.3 Dòng hướng dẫn (P96–P105) — nguyên văn
1. `1. NHAP TT: điền AO = Trong nước / Nước ngoài cho từng lượt học.`
2. `2. AS và AT: nhập tiền theo từng nguồn (đồng); không phát sinh nhập 0.`
3. `3. AP tự nhận dạng từ tên lớp; kiểm tra và sửa nếu tên lớp chưa rõ.`
4. `4. Bồi dưỡng nước ngoài: chọn thêm AQ và AR.`
5. `5. Kiểm tra các ô nguồn lỗi nhân sự; xem cột BC để biết thông tin thiếu.`
6. `6. Ô báo cáo để trống khi thiếu dữ liệu cần thiết; số 0 là không phát sinh.`
7. `7. Chức vụ có nội dung được xếp quản lý theo quy ước file gốc; cần rà lại.`
8. `8. Đếm lượt học, không đếm người duy nhất. Mỗi khoản tiền chỉ ghi một lần.`
9. `9. Công thức đến dòng 2000; mở rộng công thức và vùng đếm khi vượt.`
10. `10. Không cộng D:N: một lượt có mặt trong cả nhóm chức vụ/hạng và nhóm tuổi.`

## 8. Chỗ lệch với §3 PLAN (để planner cập nhật) và điểm không chắc

### 8.1 Lệch với PLAN §3 / §0 / §2.4
1. **Mã dòng**: cột "Mã số" (B) của biểu Excel **trống ở mọi dòng**; không có mã 01, 02… `ROWS[].code` trong §3.3 phải do ta đặt (ví dụ `A.I`, `A.I.1.DT`…) hoặc để trống khi xuất; không chép từ Excel. Mã cột dòng 11 là `A, B, C, 1, 4, 6, 8, 9, 10, 11, 12, 13, 14, 15` (không phải 1…12).
2. **Bố cục dòng**: 12 cột số liệu (C…N) đúng như plan, nhưng nhãn dòng có "6. Kinh phí" (nhảy số, không có "5."), dòng 25 và 58 là dòng cha có số liệu, và cấu trúc "Trong nước/Nước ngoài" khác nhau (nước ngoài BD không có LLCT/ANQP/CDNN/VTVL). §3.3 cần bảng 52 dòng số liệu ở mục 1.2.
3. **Đào tạo nước ngoài**: dòng 30 chỉ đếm AP = "Tiến sĩ", dòng 31 chỉ "Thạc sĩ" (không gộp CKII/CKI). GA4 của PLAN gộp "TS, CKII" = bậc 5, "ThS, CKI" = bậc 4 cho cả hai; với nước ngoài Excel không tính CKII/CKI. Cần planner chọn: giữ như Excel (CKI/CKII nước ngoài không vào dòng nào) hoặc gộp. Trình độ "Đại học"/"Khác" không vào dòng nào ở cả hai phạm vi.
4. **ANQP đối tượng 1, 2**: biểu có dòng 44, 45 (Loại hình "ANQP ĐT 1", "ANQP ĐT 2") nhưng danh mục Loại hình của Excel và Q3 của PLAN chỉ có ĐT 3, ĐT 4. Hai dòng này luôn bằng 0 nếu không thêm loại hình. Cần quyết định có thêm 2 loại hình không.
5. **Nhóm vị trí việc làm**: nhóm "dùng chung" ở Excel có mã `HC` (CSDL: CM / HC / HTPV); PLAN §3.1 viết `DC`. Chọn một mã, ghi trong cấu hình.
6. **"Cân đối" (EX-US8, `balance`)**: Excel **không** kiểm tra "dòng tổng = Σ dòng con" (và biểu Excel cũng không đảm bảo: dòng 38 đếm độc lập, lượt không xếp được nhóm thì nằm ở dòng 38 nhưng không nằm ở dòng con nào, không có cảnh báo). Excel chỉ kiểm hai đẳng thức theo dòng: C = D + ΣE..I và C = ΣJ..N (mục 7.2). Câu "luôn khớp" trong §1 #22/EX-US8 cần chỉnh: phần mềm có thể thêm kiểm "dòng cha = Σ con" như một chỉ báo mới, không phải sao chép Excel.
7. **Chặn trống từng ô**: Excel làm **trống từng ô** (và cả nhóm khi K1/K2), PLAN Q2 chặn **xuất** và hiện số kèm danh sách thiếu — khác về hành vi, chấp nhận được; nhưng điều kiện chặn cần đối chiếu với EX-US7: (a) K1: thiếu loại nhân viên của **bất kỳ** lượt nào (kể cả NLĐ) chặn **cả nhóm** — PLAN nói lượt NLĐ chỉ kiểm phạm vi + nhóm loại hình (không kiểm loại nhân viên vì NLĐ đã được xác định); (b) hạng chỉ chặn các ô cột E–I, không chặn C và D; tuổi chỉ chặn J–N; (c) Dân tộc chặn dòng "dân tộc thiểu số" (16, 27, 60) chứ không chặn dòng khác; giới tính chặn dòng "Nữ"; trình độ chặn dòng sau đại học; (d) nội dung/thời gian BD nước ngoài chặn các dòng 63–74 tương ứng. PLAN cần liệt kê lý do theo từng dòng nếu muốn bám sát.
8. **Dân tộc thiểu số**: PT 2.6 viết "chỉ nhận Hoa, Nùng là Có"; chính xác hơn: Hoa/Nùng → "Có", Kinh → "Không", **dân tộc khác (ví dụ Tày, Khmer) → "Chưa xác định" và chặn biểu**; rỗng/0/lỗi → coi là "Kinh". Q7 (khác "Kinh" = thiểu số) khác cả hai; ô dân tộc rỗng ở hồ sơ phần mềm: Excel coi là Kinh, EX-US7 hiện coi là thiếu → khác biệt cần Thuyen biết khi so EX-T01.
9. **Lãnh đạo, quản lý**: Excel xếp "Quản lý" khi cột chức vụ của tệp ngoài **có nội dung** và không bắt đầu bằng "Phụ trách"/"Xử lý" (kể cả "Quyền Trưởng khoa", "Phó Trưởng phòng", mọi chức danh có chữ); Q7 dùng "chức vụ **có cấp bậc** trong Quy hoạch". Cần so lại danh mục chức vụ (cả chữ "Phụ trách" nay phải map sang "không quản lý"). Hướng dẫn dòng 102 của Excel cũng ghi "cần rà lại".
10. **Hạng**: lấy từ bảng CSDL theo mã số CDNN (cột Hạng 1–5); chỉ cần khi không quản lý — đúng PLAN.
11. **Quy hoạch (VCQH, THONG KE)**: Excel dùng ô `W` = tra tệp quy hoạch ngoài, khác 0 = thuộc QH, **không** xét nhiệm kỳ; Q1 dùng "`term_end_year ≥ năm hiện tại`". Không phải sai nhưng số có thể khác.
12. **THONG KE (EX-US5)**: (a) Excel **không** đếm "vừa QL vừa QH" ở cả hai cột — VCQH chỉ đếm người **không** QL (V = 0); (b) cột VC là người **không QL, không QH** và Viên chức (PLAN mẫu cho `vc=2` với một Trưởng khoa + một Nhân viên + một NLĐ là sai so với Excel: Excel cho vcql = 1, vc = 1 hoặc 0 tùy QH, nld = 1); (c) cột NLĐ đếm mọi người không phải Viên chức **kể cả người có chức vụ/quy hoạch**, nên `Tổng` (= G+H+I+J) **cộng trùng** nếu NLĐ có chức vụ; (d) khóa lớp = Tên lớp + ngày bắt đầu, **không có Loại hình** (PLAN gộp theo Loại hình); (e) kinh phí = tổng NSNN của các dòng Viên chức của lớp. Cần chọn: bám Excel hay làm chặt chẽ hơn (cột loại trừ nhau); ghi rõ trong mô tả báo cáo.
13. **BC BD (EX-US6)**: Excel **không lọc năm** (tất cả dòng BD trong NHAP TT) và gồm cả NLĐ; tiêu đề năm gõ cứng; PLAN lọc theo năm báo cáo — là cải tiến chủ ý nhưng khác số liệu. Số bác sĩ/điều dưỡng đếm theo **họ tên** (không theo năm). Mẫu số `O1/O2` ("/154 Bác sĩ", "/451 Điều dưỡng") là **hằng số nhập tay**: PLAN chưa có nguồn mẫu số — cần quyết định (đếm từ hồ sơ nhân sự CDNN đánh dấu, hay bỏ phần "đạt x %"). Cột in: 9 cột (STT, HỌ VÀ TÊN, KHOA PHÒNG, CHỨC DANH/ CHỨC VỤ, TÊN LỚP, NGÀY BẮT ĐẦU, NGÀY KẾT THÚC, TÊN TRƯỜNG, KINH PHÍ); Loại hình và CDNN là cột phụ.
14. **BC CM (EX-US6)**: Excel nhập **tay**, ngày kết thúc thường chỉ có **năm**, tên lớp đặt vào cột theo trình độ do người gõ chọn; PLAN tự sinh từ lớp chuyên môn (trình độ theo Loại bằng GA4, ngày KT đầy đủ). Chấp nhận, nhưng khớp từng ô với Excel là không có cơ sở (EX-T01 chỉ so biểu BNV).
15. **Nhãn nội dung BD nước ngoài (PLAN §3.3 / PT 2.10)**: nhãn trong biểu khác PT: `Quản lý, điều hành chương trình KT - XH` (PT: "Quản lý điều hành KT-XH"); `Quản lý hành chính công`; `Quản lý nhà nước, chuyên ngành, lĩnh vực`; `Xây dựng và phát triển nguồn nhân lực`; `Quản lý ngân sách nhà nước`; `Phương pháp giảng dạy`; `Ngoại ngữ`; `Nội dung khác` — dùng đúng chuỗi này khi xuất biểu và làm từ đồng nghĩa khi nhập NHAP TT.
16. **Nhóm thời gian BD nước ngoài (Q5)**: nhãn Excel: `Trên 1 năm`, `Từ 1 tháng đến 12 tháng`, `Dưới 1 tháng`; Excel **không tự tính** (nhập tay chọn từ danh sách), Q5 tự tính là cải tiến. Biên "1 tháng"/"12 tháng" do Q5 tự định, không có sẵn trong Excel.
17. **Kinh phí (GA3)**: Excel không làm tròn trong công thức (chỉ định dạng 2 chữ số thập phân ở dòng 22–24, 54–57 và 3 chữ số ở dòng 33–36, 76–79). Kinh phí để trống ở K coi như 0 (đúng B2); chữ "-" ở K làm chặn dòng kinh phí.
18. **Năm báo cáo**: Excel `Q2 = YEAR(NOW())`, không có ô nhập; PLAN cho chọn năm — cải tiến. Lượt chưa có ngày bắt đầu bị Excel loại im lặng (PLAN GA1 cảnh báo — tốt hơn).
19. **Loại hình**: cột N của Excel là văn bản tự do (không có danh sách chọn); sai chính tả → "Chưa phân loại" (không vào biểu). Khi nhập NHAP TT cần đối chiếu với danh mục Loại hình của phần mềm (4 loại hình mới theo Q3 + ĐT 1, ĐT 2 nếu thêm).
20. **Importer NHAP TT (EX-B10)**: (a) tiêu đề lặp — đọc theo vị trí/lần xuất hiện đầu (mục 3); (b) hầu hết cột công thức nên bỏ qua; ô công thức đọc bằng `exceljs` trả về `{formula, result}`; (c) cột D có thể có hậu tố "-19xx" **kèm khoảng trắng** ("Tên - 1992") — regex `\s*-\s*(19|20)\d{2}\s*$` đủ; (d) cột AS = `=K` nên lấy K; (e) cột AO mặc định "Trong nước" khi trống? Excel để trống → chặn; Q4/GA5 xử lý; (f) cột AP/AQ/AR/AT như mục 3.

### 8.2 Hai điểm cần Thuyen xác nhận khi duyệt (liên quan GA7)
- Nhãn "6. Kinh phí (Triệu đồng)" (nhảy số) và hai khoảng trắng đôi ở dòng 46, 47, 78 là nguyên văn của mẫu hiện dùng; xuất biểu có giữ nguyên hay chỉnh cho đúng chính tả/số thứ tự (khuyến nghị: giữ nguyên số "6." như mẫu thông tư nếu đúng, và sửa khoảng trắng đôi).
- Mẫu Excel này có thể không khớp 100% mẫu 0208b gốc của Thông tư 18/2025/TT-BNV (đây là bản đơn vị tự dựng); cần đối chiếu với mẫu thông tư nếu có bản chính thức.

### 8.3 Điểm không chắc
1. **Công thức tuổi (dtb cột 4)** và tên các cột dtb: nằm trong tệp ngoài không có công thức, không có hàng tiêu đề trong bộ nhớ đệm (cache bắt đầu từ dòng 4). Ánh xạ cột dtb ở mục 3 (cột 2 = khoa phòng, 4 = tuổi, 5 = giới tính, 6 = chức vụ, 11 = mã CDNN, 12 = chức danh, 26 = loại nhân viên, 36 = dân tộc) suy ra từ công thức và giá trị đệm, không có tiêu đề xác nhận.
2. **Nghĩa của `O1`, `O2` (154, 451)**: suy đoán là tổng số bác sĩ và điều dưỡng của bệnh viện; không có chú thích.
3. **Nghĩa của W (Chức vụ QH)**: giá trị đệm là chuỗi mã (ví dụ viết tắt chức vụ quy hoạch); chỉ biết "khác 0 = có trong bảng quy hoạch của tệp ngoài".
4. Tiêu chí COUNTIFS `"<>"&"0"` với cột V (THONG KE cột G) và so sánh ngày bằng chuỗi `LEFT(E,10)` (cột H) phụ thuộc cách Excel đối chiếu ngày/chuỗi; chỉ mô tả ý đồ, chưa chạy lại công thức (không có LibreOffice trong lần này).
5. Chưa đối chiếu số trong ô Excel với dữ liệu thật ở mức từng ô (chỉ đọc công thức và bộ nhớ đệm); không đưa dữ liệu thật vào repo.
6. Dòng 41 cột D viết `"<>"&""` thay `"<>"` — giả định tương đương (Excel coi `<>` + rỗng là "khác rỗng").
7. Sheet "TRA CỨU" và "CSDL" chỉ đọc lướt (không thuộc phạm vi EX-B00); các cờ AB–AN chỉ để tra cứu.

## 9. Fixture `backend/tests/fixtures/nhap-tt-mau.xlsx`

- 1 sheet "NHAP TT", dòng 1 = tiêu đề A–BF **nguyên văn** (58 cột) + 27 dòng dữ liệu (dòng 2–28), toàn bộ **dữ liệu giả**. Chỉ điền cột nhập tay: C, D, G, H, I, J, K, L, M, N, AO, AQ, AR, AT. Các cột công thức (E, F, O…AN, AP, AS, AU…BF) **để trống** (vì phụ thuộc tệp ngoài); lưu ý tệp thật có ô công thức nên `exceljs` trả về `{formula, result}`.
- Tên người: dạng "<Họ> <đệm> Giả <số/chữ>", mã CBVC giả cho test dùng khi seed nhân sự (bảng dưới; không đưa vào tệp xlsx vì NHAP TT thật không có cột Mã CBVC).
- Có: tên mang hậu tố `-1985`, `-1981`, `-1970`, `-1978`, ` - 1992` (có khoảng trắng quanh "-"), `-1999`; **cặp trùng sau khi bỏ hậu tố**: `Phạm Văn Giả Ba-1981` và `Phạm Văn Giả Ba - 1992`; 1 tên VIẾT HOA (`TRẦN THỊ GIẢ BỐN`); 1 tên không có trong nhân sự (`Người Không Tồn Tại-1999`); 1 người học nhiều lớp (`Nguyễn Văn Giả Một`: 3 lớp) để thử đếm lượt/đếm người; 2 lớp có nhiều người cùng tên lớp + ngày bắt đầu (gom lớp).
- Loại hình: Bồi dưỡng, Chứng chỉ quản lý, Lý luận chính trị (cao cấp 2025, trung cấp 2026), Đào tạo chuyên môn (Thạc sĩ, CKII, Tiến sĩ, Cử nhân, và 1 lớp nước ngoài), ANQP ĐT 3, ANQP ĐT 4, CDNN, Bồi dưỡng nước ngoài (3 dòng: nội dung "Quản lý nhà nước, chuyên ngành, lĩnh vực" + "Từ 1 tháng đến 12 tháng"; "Ngoại ngữ" + "Dưới 1 tháng" cố ý **lệch** ngày (3 tháng); "Ngoại ngữ" **thiếu** nhóm thời gian).
- Biên dữ liệu: K trống (1 dòng), K = "-" (1 dòng), lớp năm 2025 (không vào biểu 2026), AT khác 0 (2 dòng), ngày làm hồ sơ trống (5 dòng), ghi chú có mô tả tình huống.

Bảng seed nhân sự giả (tên gốc sau khi bỏ hậu tố → mã CBVC giả). Hai người mang tên "Phạm Văn Giả Ba" **cùng họ tên** nên khi khớp theo họ tên phải báo trùng:

| Mã CBVC giả | Họ tên trong hồ sơ |
|---|---|
| GIA001 | Nguyễn Văn Giả Một |
| GIA002 | Lê Thị Giả Hai |
| GIA003 | Phạm Văn Giả Ba |
| GIA004 | Phạm Văn Giả Ba (người thứ hai, cùng họ tên) |
| GIA005 | Trần Thị Giả Bốn |
| GIA006 | Hoàng Văn Giả Năm |
| GIA007 | Đỗ Thị Giả Sáu |
| GIA008 | Vũ Văn Giả Bảy |
| GIA009 | Bùi Thị Giả Tám |
| GIA010 | Đặng Văn Giả Chín |
| GIA011 | Ngô Thị Giả Mười |
| GIA012 | Dương Văn Giả Mười Một |
| GIA013 | Lý Thị Giả Mười Hai |
| GIA014 | Trịnh Văn Giả Mười Ba |
| GIA015 | Mai Thị Giả Mười Bốn |
| GIA016 | Tô Văn Giả Mười Lăm |
| GIA017 | Cao Thị Giả Mười Sáu |
| GIA018 | Phan Văn Giả Mười Bảy |
| GIA019 | Võ Thị Giả Mười Tám |
| GIA020 | Châu Văn Giả Mười Chín |
| GIA021 | Hồ Thị Giả Hai Mươi |
| (không có) | Người Không Tồn Tại (dòng phải báo lỗi "không tìm thấy") |

## 10. Quyết định của Thuyen khi duyệt (2026-12-18) — có hiệu lực cho EX-B01..B11

1. **Mã số và đánh số:** sửa lỗi của Excel: đánh lại số thứ tự liên tục (mục "6. Kinh phí" thành "5."), điền cột "Mã số" theo thứ tự dòng (01, 02, … do ta đặt, khai báo trong `ROWS[].code`); khoảng trắng đôi ở nhãn dòng 46, 47, 78 sửa thành một khoảng trắng.
2. **Đào tạo nước ngoài:** theo kế hoạch (GA4): gộp "TS, CKII" và "ThS, CKI" cho cả trong nước và nước ngoài.
3. **ANQP:** dòng "ANQP đối tượng 1" luôn bằng 0 (giữ dòng trong biểu, không thêm loại hình). Các đối tượng còn lại có thống kê: thêm vào danh mục loại hình ANQP đối tượng 2, 3, 4 (tổng 5 loại hình mới cùng "Bồi dưỡng" và "Bồi dưỡng theo tiêu chuẩn CDNN" — Q3 mở rộng thêm đối tượng 2).
4. **Dân tộc thiểu số:** theo Q7 (mọi dân tộc khác "Kinh"; dân tộc rỗng là thiếu dữ liệu).
5. **THONG KE (VCQH):** theo tệp Excel: người đã tính ở cột Quản lý thì **không** tính lại ở cột Quy hoạch (quản lý ưu tiên hơn quy hoạch). Sửa EX-US5 theo đó; các chi tiết khác của THONG KE (cột VC, NLĐ, khóa lớp) theo mục 8.1(9) này, trừ khi coder phát hiện mâu thuẫn thì báo lại.
6. **BC BD, mẫu số "x/154 Bác sĩ", "y/451 Điều dưỡng":** là số **nhập tay** — thêm tham số cấu hình ADMIN (tổng số bác sĩ, tổng số điều dưỡng của đơn vị), không tính tự động.
Các điểm lệch còn lại ở mục 8.1 (ô trống cả nhóm, chặn theo hạng/tuổi, dòng tổng không kiểm chéo, nhóm thời gian tự tính Q5…): theo kế hoạch, ghi chú khác biệt vào ADMIN-GUIDE (EX-B11).

## 11. Khác biệt giữa biểu của phần mềm (EX-B06) và biểu Excel

Biểu phần mềm: `backend/src/modules/training-reports/bnv-0208b.ts` (68 dòng, 12 cột). Khác biệt có chủ ý:

1. **Mã số và nhãn** (quyết định 10.1): cột "Mã số" điền 01–68 theo thứ tự dòng (mọi dòng, kể cả dòng tiêu đề nhóm); "6. Kinh phí" thành "5. Kinh phí"; bỏ khoảng trắng đôi ở nhãn ANQP đối tượng 3, 4 và "Nguồn ngân sách nhà nước". Nhãn "- Chức danh nghề nghiệp chuyên\nngành" giữ nguyên ký tự xuống dòng như mẫu.
2. **Đào tạo nước ngoài** (10.2): dòng "- Tiến sĩ", "- Thạc sĩ" đổi nhãn thành "- Tiến sĩ, CKII", "- Thạc sĩ, CKI" và gộp CKII/CKI như trong nước (Excel không gộp).
3. **ANQP đối tượng 1** (10.3): giữ dòng nhưng luôn bằng 0 (không có loại hình tương ứng); đối tượng 2, 3, 4 có số.
4. **Ô trống khi thiếu dữ liệu**: Excel để trống từng ô (hoặc cả nhóm). Phần mềm luôn hiện số của các lượt đã đủ điều kiện vào ô, kèm số lượt thiếu (`blockingCount`) và danh sách ở "Kiểm tra dữ liệu"; xuất chính thức bị chặn (HTTP 409 `TRAINING_REPORT_INCOMPLETE`) khi còn lượt thiếu, xuất được "BẢN NHÁP" (`draft=1`, tên tệp có `-NHAP`, dòng đỏ đầu biểu khi còn lượt thiếu).
5. **Lượt thiếu tính vào ô nào**: lượt thiếu hạng vẫn nằm ở "Tổng số" và nhóm tuổi nhưng không ở cột hạng; lượt thiếu phạm vi hoặc loại hình chưa xếp nhóm không vào dòng nào (như Excel). Số lượt chặn đếm theo `check.ts` (cả người lao động thiếu phạm vi/nhóm loại hình), nên có thể lớn hơn số lượt thực sự làm sai một ô của biểu.
6. **Dòng cha**: "Lý luận chính trị", "Quốc phòng An ninh", "Theo yêu cầu vị trí việc làm" và dòng "Tổng số:" là tổng các dòng con (như Excel); "Bồi dưỡng trong nước" và "Bồi dưỡng ở nước ngoài" đếm độc lập (như dòng 38, 58 của Excel). Kiểm cân đối (`balance`): Tổng = lãnh đạo + Σ hạng; Tổng = Σ nhóm tuổi (như khối P25:S93 của Excel); thêm kiểm mới "Bồi dưỡng trong nước = Σ nhóm con", "Bồi dưỡng nước ngoài = Σ 8 nội dung", "= Σ 3 nhóm thời gian" (Excel không có). Khi còn lượt thiếu các phép kiểm có thể báo lệch.
7. **Kinh phí**: lấy từ đồng, chia 1.000.000, làm tròn 3 chữ số thập phân; "Tổng số:" là NSNN + nguồn khác tính trên số đồng rồi mới làm tròn (có thể lệch 0,001 so với tổng hai ô đã làm tròn). Kinh phí trống tính 0 (cảnh báo ở "Kiểm tra dữ liệu"), không chặn ô như Excel.
8. **Đầu và chân biểu**: tên đơn vị báo cáo / đơn vị nhận báo cáo, ngày nhận, tên người lập bảng và Giám đốc để trống (chưa có cấu hình); mỗi tệp thêm dòng chú thích hồ sơ nhân sự (GA8) dưới bảng và sheet "Điều kiện". Bản nháp thêm dòng đỏ ở dòng 1 (mọi dòng khác dịch xuống 1).
9. **Dân tộc, tuổi, quản lý**: theo Q7/Q1 (khác "Kinh" là thiểu số; tuổi = năm báo cáo − năm sinh; quản lý = chức vụ có cấp bậc), không theo công thức của Excel.
