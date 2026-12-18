# Hướng dẫn sử dụng dành cho quản trị viên (ADMIN)

Tài liệu này dành cho người giữ vai trò **ADMIN** của hệ thống quản lý nhân sự. Cách cài đặt trên máy chủ Windows nằm ở tài liệu của cán bộ IT (`docs/INSTALL-WINDOWS.md`).

Menu bên trái chia thành 4 phân hệ (bấm tên phân hệ để thu gọn/bung):
1. **QUẢN LÝ THÔNG TIN NHÂN SỰ**: Danh sách nhân sự, Nhập nhân sự từ Excel, Rà soát thông tin còn thiếu, Thống kê.
2. **ĐÀO TẠO, BỒI DƯỠNG**: Thông tin đào tạo, bồi dưỡng (mục 14).
3. **QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ**: Thêm chức vụ quy hoạch, Tiêu chuẩn chức vụ (chỉ ADMIN), Rà soát tiêu chuẩn, Chuẩn hóa chức vụ cũ (chỉ hiện khi còn dòng chờ).
4. **QUẢN TRỊ PHẦN MỀM** (chỉ ADMIN thấy): Chức năng, Danh mục, Nguồn dữ liệu tiêu chí, Liên kết đào tạo, Thư viện tệp, Tài khoản, Nhật ký, Thùng rác, Hệ thống.

Người dùng thường (USER) thấy phân hệ 1, 2 và 3 (không có Tiêu chuẩn chức vụ). Mục Thư viện tệp nằm ở phân hệ 3 nên USER không thấy trong menu; USER vẫn chọn tệp từ thư viện khi nhập quyết định quy hoạch.

| Thao tác | ADMIN | USER |
|----------|:-----:|:----:|
| Xem danh sách, hồ sơ, thống kê, xuất Excel, tải tệp | có | có |
| Thêm/sửa hồ sơ, ảnh, bản ghi chức năng, tải tệp lên | có | có |
| Đổi Mã CBVC của hồ sơ đã có | có | không |
| Nhập Excel: bản ghi chức năng; hồ sơ chế độ "Chỉ thêm mới"; xem lịch sử nhập của mình | có | có |
| Nhập hồ sơ chế độ "Chỉ cập nhật" / "Thêm mới hoặc cập nhật"; xem lịch sử nhập của mọi người | có | không |
| Mọi thao tác xóa, thùng rác, khôi phục | có | không |
| Chức năng, trường, danh mục, tài khoản, nhật ký, sao lưu | có | không |

---

## 1. Đăng nhập lần đầu và quản lý tài khoản

- Tài khoản `admin` được tạo khi cài đặt, **mật khẩu ngẫu nhiên chỉ in ra một lần** trong màn hình cài đặt. Hãy ghi lại. Ở lần đăng nhập đầu hệ thống bắt đổi mật khẩu.
- Mật khẩu hợp lệ: từ 8 đến 128 ký tự, có cả chữ và số.
- Vào **Tài khoản** để:
  - **Thêm tài khoản**: tên đăng nhập (3–50 ký tự: chữ, số, dấu chấm, gạch dưới, gạch ngang), họ tên, mật khẩu ban đầu, vai trò (ADMIN hoặc USER). Người dùng mới phải đổi mật khẩu ở lần đăng nhập đầu.
  - **Sửa**: đổi họ tên, vai trò. Không thể tự hạ quyền của chính mình.
  - **Khóa / Mở khóa**: tài khoản bị khóa không đăng nhập được. Không thể tự khóa chính mình.
  - **Đặt lại mật khẩu**: đặt mật khẩu mới khi người dùng quên; họ sẽ phải đổi lại khi đăng nhập.
- Nhập sai mật khẩu nhiều lần sẽ bị khóa tạm thời (hệ thống báo thời gian chờ). Mọi lần đăng nhập sai được ghi vào Nhật ký.
- Nên có ít nhất hai tài khoản ADMIN để phòng khi một người vắng mặt.

## 2. Danh mục: hệ thống và tùy biến

Vào **Danh mục**. Cột bên trái liệt kê 3 nhóm: **Đơn vị / Khoa phòng**, **Danh mục hệ thống** và **Danh mục tùy biến** (có ô tìm không dấu và công tắc hiện danh mục đã ẩn). Chọn một danh mục để xem phần bên phải với các tab **Biểu ghi**, **Trường thông tin** và **Nhập Excel**. Nút **Tạo danh mục** ở đầu trang.

### 2.1 Danh mục hệ thống và danh mục tùy biến

- **Danh mục hệ thống** (Chức vụ, Chức danh nghề nghiệp, Loại nhân viên, Loại lao động, Công việc chính, Dân tộc, Quốc tịch, Tôn giáo, Nơi cấp giấy tờ, Tình trạng hôn nhân, Trình độ văn hóa, Loại chuyên khoa, Nhóm chuyên khoa, Nhóm quản lý nhà nước, Nhóm lãnh đạo, Loại hình đào tạo…) gắn với cột trong hồ sơ nhân sự nên **không xóa và không ẩn được**. Bạn vẫn đổi được tên, mô tả, thứ tự và **thêm trường thông tin** cho chúng.
- **Danh mục tùy biến** do bạn tạo (ví dụ Xếp loại lương, Bậc lương, Loại chứng chỉ). Bấm **Tạo danh mục**, nhập **Tên danh mục** (mã tự sinh từ tên, ví dụ `XEP_LOAI_LUONG`, sửa được trước khi lưu và **không đổi được** sau đó). Tên và mã không được trùng với danh mục nào khác, kể cả danh mục chuyển từ chức năng cũ.
- **Đơn vị** và **Khoa/phòng** quản lý như trước: khoa/phòng luôn thuộc một đơn vị; nhân viên chỉ chọn được khoa/phòng của đơn vị mình.
- Mỗi **biểu ghi** có **Mã** (không đổi được sau khi tạo), **Tên**, thứ tự, công tắc **Hiển thị** và các **trường thông tin** của danh mục. Mã là khóa nhập liệu: biểu mẫu Excel dùng mã này, nên không đổi mã đang dùng (hệ thống cũng không cho đổi).
- **Chức vụ** có thêm cột **Cấp bậc** (mục 13.2); mục **Không** là mục hệ thống, không ẩn, không xóa.

### 2.2 Trường thông tin của danh mục

Mở tab **Trường thông tin** rồi **Thêm trường** (tối đa 20 trường mỗi danh mục). Các kiểu: Văn bản, Số, Ngày, Có/không, **Danh mục** (liên kết) và **Thông tin theo liên kết**. **Khóa (key)** sinh từ nhãn và không đổi được. Dùng nút **↑/↓** để đổi thứ tự trường; công tắc **Hiện ở bảng** chọn trường nào thành cột của bảng biểu ghi (bảng hiện tối đa 4 trường). Hộp thoại có panel **Xem trước ô nhập** ở bên cạnh (hoặc bên dưới trên màn hình nhỏ) cho thấy đúng ô mà người dùng sẽ gặp; dữ liệu nhập ở đó không được lưu.

### 2.3 Liên kết giữa danh mục

Trường kiểu **Danh mục** cho chọn một biểu ghi của danh mục khác (kể cả danh mục hệ thống, thậm chí chính danh mục này). Ví dụ trường **Xếp loại** của Bậc lương trỏ tới Xếp loại lương.

- **Danh mục nguồn**: chỉ liệt kê danh mục đang hoạt động.
- **Trường hiển thị**: nội dung hiện trong ô chọn và trong bảng. Mặc định là **Tên**; có thể chọn **Mã** hoặc một trường văn bản/số/ngày của danh mục nguồn (ví dụ hiện Hệ số).
- Đổi **danh mục nguồn** của trường đã có dữ liệu bị từ chối (409); hãy tạo trường mới.

### 2.4 Lọc phụ thuộc: chọn Bậc theo Xếp loại

Khi một danh mục (hoặc chức năng) có hai trường liên kết, trường thứ hai có thể chỉ hiện lựa chọn thuộc giá trị của trường thứ nhất. Bật công tắc **Chỉ hiện lựa chọn thuộc giá trị của trường khác**, chọn **Trường nguồn** (trường liên kết khác cùng nơi) và **Trường đối chiếu** (trường của danh mục nguồn cùng trỏ tới một danh mục với trường nguồn). Hệ thống chỉ liệt kê lựa chọn hợp lệ và không cho lọc vòng (hai trường lọc theo nhau). Lời diễn giải ngay dưới cho biết kết quả, ví dụ "Ô này chỉ hiện biểu ghi Bậc lương có Xếp loại trùng với giá trị đã chọn ở ô Xếp loại".

Trong biểu mẫu nhập: ô phụ thuộc **bị khóa khi ô nguồn còn trống** (kèm hướng dẫn "Chọn Xếp loại trước"); đổi ô nguồn thì giá trị không còn khớp **tự bị bỏ chọn** kèm chú thích "Đã bỏ chọn Bậc vì không thuộc Xếp loại mới." Nhập Excel chức năng và API cũng từ chối giá trị lệch, báo đúng dòng/cột.

### 2.5 Thông tin theo liên kết (chỉ đọc) và hệ số hiện hành

Kiểu **Thông tin theo liên kết** tự hiện một thông tin của biểu ghi đã chọn ở trường liên kết, ví dụ **Hệ số** theo **Bậc**. Ô này **chỉ đọc**, **không lưu** trong bản ghi, không bắt buộc, không dùng để lọc và **không có trong biểu mẫu nhập Excel**.

> **Cần biết:** giá trị lấy theo danh mục **tại thời điểm xem**. Nếu bạn sửa hệ số của một bậc trong danh mục, **mọi bản ghi cũ hiện hệ số mới** (không giữ lịch sử). Cần giữ hệ số tại thời điểm nhập: thêm riêng một trường **Số** (ví dụ "Hệ số đã chốt") và nhập tay.

### 2.6 Nhập Excel danh mục

Tab **Nhập Excel** (chỉ ADMIN; mỗi tệp một danh mục) dùng lại các bước của trang Nhập từ Excel:

1. **Tải biểu mẫu**: tệp có 2 cột **Mã** (bắt buộc, tối đa 50 ký tự) và **Tên** (bắt buộc, tối đa 200 ký tự), điền từ hàng 3. Chỉ nhận `.xlsx`, tối đa 10.000 dòng và 10 MB.
2. **Tải tệp & kiểm tra**: xem 4 số liệu Tổng số dòng, Dòng sẽ thêm, **Bỏ qua do trùng**, Dòng lỗi. Mã trùng với biểu ghi đã có (không phân biệt hoa/thường), trùng biểu ghi đã xóa (khôi phục từ Thùng rác) hoặc lặp trong tệp thì **bị bỏ qua**, không chặn việc nhập. **Còn dòng lỗi thì không dòng nào được nhập.**
3. **Xác nhận nhập N dòng**: hệ thống sao lưu toàn bộ dữ liệu rồi ghi, lỗi giữa chừng thì tự hoàn tác. Biểu ghi mới ở trạng thái hiển thị, đặt cuối danh sách, các trường thông tin khác để trống: nhập tay ở tab **Biểu ghi**.
4. Kết quả kèm mã bản sao lưu, liên kết **Xem biểu ghi** và **Xem lịch sử nhập** (lịch sử lọc được theo đối tượng **Danh mục**).

Trường hợp lỗi thường gặp: tệp của danh mục khác hoặc có cột lạ ("Tệp này không phải biểu mẫu của danh mục…"), đang có phiên nhập khác (thử lại sau ít phút), hệ thống đang bảo trì.

### 2.7 Quy tắc chặn xóa và ẩn

- **Xóa danh mục hoặc biểu ghi đang được dùng bị chặn** (409). Hộp **Nơi đang dùng** liệt kê chỗ dùng: trường của danh mục khác, trường của chức năng, nguồn tiêu chí, hồ sơ nhân sự, quy hoạch, tiêu chuẩn… Có nút **Ẩn thay vì xóa**: danh mục/biểu ghi ẩn không chọn được cho dữ liệu mới, dữ liệu cũ vẫn hiện tên kèm "(đã ẩn)".
- Danh mục hoặc biểu ghi **hệ thống** không xóa, không ẩn được (lý do hiện ngay trên nút bị khóa).
- Chưa dùng ở đâu thì xóa qua 2 bước (mục 7) và vào Thùng rác; khôi phục hoặc xóa vĩnh viễn ở đó. Menu **⋯ › Xem nơi dùng** cho biết trước.
- Xóa trường đang là nguồn lọc hoặc nguồn thông tin theo liên kết của trường khác cũng bị chặn kèm danh sách trường đang phụ thuộc.
- Hai người cùng sửa một danh mục/biểu ghi: người lưu sau nhận hộp **Dữ liệu đã thay đổi**, chọn tải lại rồi sửa lại.

### 2.8 Chuyển đổi khi nâng cấp (danh mục riêng của chức năng gộp vào Danh mục)

Từ bản này, **danh mục riêng của chức năng đã gộp vào Danh mục**; không còn tab Danh mục trong trang thiết kế chức năng. Khi nâng cấp, hệ thống tự chuyển đổi **một lần** (`CATALOG_UNIFY_V1`): mỗi danh mục riêng thành một danh mục tùy biến (ghi "chuyển từ chức năng …"), các trường kiểu Danh mục riêng thành kiểu **Danh mục**, bản ghi, quy hoạch và tiêu chuẩn đổi sang mã mục mới. Tên trùng với danh mục khác được thêm tên chức năng vào để phân biệt.

1. **Trước khi nâng cấp**: chạy báo cáo thử, không ghi gì vào dữ liệu: `node dist/cli.js convert-catalogs --dry-run`. Đọc số danh mục, biểu ghi, trường và bản ghi sẽ đổi, danh mục sẽ bị đổi tên và số **giá trị mồ côi** (giá trị không rõ nguồn; giữ nguyên số cũ, hiện "(không rõ)").
2. **Nâng cấp**: lấy mã mới từ git (`git pull`), cài lại gói, build rồi chạy lại dịch vụ. Hệ thống tự sao lưu trước khi chuyển đổi (tệp có nhãn `premigrate`); lỗi giữa chừng thì hoàn tác toàn bộ và dịch vụ không khởi động kèm thông báo rõ.
3. **Đọc trạng thái**: vào **Hệ thống › Chuyển đổi dữ liệu › Chuyển đổi danh mục (CATALOG_UNIFY_V1)**: *Đã chuyển* kèm 4 số liệu, cảnh báo giá trị mồ côi và danh sách danh mục bị đổi tên (mỗi dòng có liên kết **Mở**); *Không cần chuyển (cài mới)*; *Chưa chạy*; *Lỗi*.
4. **Khôi phục nếu cần** (cán bộ IT): dừng dịch vụ, chạy `restore.cmd` với bản sao lưu `premigrate` mới nhất ở thư mục `data\backups\` (mục 10), kiểm tra lại rồi chạy bản cũ cho đến khi xử lý xong nguyên nhân. Khôi phục đưa dữ liệu về đúng thời điểm sao lưu.
5. Sau chuyển đổi, kiểm tra **Nguồn dữ liệu tiêu chí** (mục 13.4): cấu hình cũ vẫn chọn sẵn đúng, ô Trường chỉ liệt kê trường kiểu Danh mục (không gồm Chức vụ) kèm dòng "Danh mục: …".

## 3. Mã CBVC

Mã CBVC là **định danh nghiệp vụ chính** của mỗi nhân sự.

- **Bắt buộc**, tối đa 20 ký tự. Hệ thống tự cắt khoảng trắng hai đầu và đổi thành **IN HOA** (nhập `nv001` thì lưu `NV001`).
- **Duy nhất, không phân biệt hoa/thường**: `NV001` và `nv001` là một mã. Nhập trùng sẽ báo "Mã CBVC đã tồn tại".
- **Duy nhất kể cả hồ sơ đã xóa**: mã của hồ sơ nằm trong Thùng rác vẫn bị giữ. Nếu cần dùng lại, hãy khôi phục hồ sơ đó từ Thùng rác.
- **Không cấp lại**: mã cũ sau khi đổi mã cũng không được gán cho người khác.
- **Đổi mã** (chỉ ADMIN): mở hồ sơ ở chế độ sửa, bấm **Đổi mã** cạnh ô Mã CBVC, nhập mã mới, xác nhận. Hệ quả:
  - Toàn bộ bản ghi chức năng, ảnh, tệp, lịch sử vẫn gắn với đúng người (hệ thống liên kết bằng mã số nội bộ, không bằng Mã CBVC).
  - Mỗi lần đổi được ghi vào lịch sử hồ sơ và Nhật ký.
  - Tìm kiếm và nhập Excel từ nay dùng mã mới; mã cũ không dùng lại được. Các tệp Excel đã chuẩn bị sẵn với mã cũ sẽ báo lỗi, cần cập nhật mã.
  - Nhập Excel chế độ cập nhật **không** đổi được Mã CBVC.
- **Dùng mã để làm gì**: ô "Mở theo Mã CBVC" trên thanh trên cùng (phím `/` để nhảy tới ô này) mở thẳng hồ sơ; địa chỉ `/employees/code/<mã>` cũng vậy. Ô tìm kiếm ở danh sách đưa người có đúng mã lên đầu. Nhập Excel xác định người theo cột Mã CBVC; xuất Excel có cột Mã CBVC đầu tiên.

## 4. Tạo chức năng và trường

"Chức năng" là một nhóm dữ liệu gắn với nhân sự, ví dụ Khen thưởng, Kỷ luật, Chứng chỉ hành nghề. Mỗi chức năng hiện thành một tab trong hồ sơ. Bạn tạo thêm chức năng và trường **mà không cần sửa code**.

Vào **Chức năng** rồi **Thêm chức năng**: nhập tên, (tùy chọn) mã chức năng, thứ tự tab và mô tả. Mã dùng trong tên tệp biểu mẫu nhập và **không đổi được** sau khi tạo; nếu để trống, hệ thống tự sinh từ tên. Sau khi tạo, bạn vào trang thiết kế gồm 2 tab: **Trường** và **Xem trước**. Danh mục dùng cho các trường được quản lý riêng ở trang **Danh mục** (mục 2); đầu tab Trường có liên kết **Mở trang Danh mục** và, nếu chức năng từng có danh mục riêng, danh sách danh mục chuyển từ chức năng đó. Công tắc **Đang dùng** ẩn/hiện chức năng với người dùng.

### 4.1 Các kiểu trường

| Kiểu | Dùng cho | Tùy chọn |
|------|----------|----------|
| Văn bản | Số quyết định, nơi cấp, ghi chú | Nhiều dòng, độ dài tối đa (500 ký tự một dòng; 4.000 nhiều dòng) |
| Số | Số tiền, số năm | Số nguyên, nhỏ nhất, lớn nhất |
| Ngày | Ngày cấp, ngày hết hạn | Nhập và hiển thị `dd/MM/yyyy` |
| Danh mục | Chọn một biểu ghi của bất kỳ danh mục nào (hệ thống hoặc tùy biến) | Danh mục nguồn, trường hiển thị, lọc theo trường khác (mục 2.3, 2.4) |
| Thông tin theo liên kết | Hiện chỉ đọc một thông tin của biểu ghi đã chọn ở trường Danh mục (ví dụ Hệ số theo Bậc) | Trường liên kết, thông tin cần hiện (mục 2.5) |
| Có/không | Có/không | |
| Tệp đính kèm | Bản scan văn bằng, quyết định | PDF, DOC, DOCX, XLS, XLSX, JPG, PNG, tối đa 10 MB |

### 4.2 Các tùy chọn chung của trường

- **Nhãn**: tên hiển thị. **Khóa (key)** được sinh từ nhãn và **không đổi** sau khi tạo (dùng làm mã kỹ thuật cho biểu mẫu Excel và dữ liệu).
- **Bắt buộc**: khi lưu bản ghi phải có giá trị. Nếu bật "bắt buộc" cho trường đã có dữ liệu, hệ thống cảnh báo **số bản ghi cũ đang thiếu giá trị** (các bản ghi đó vẫn giữ nguyên, nhưng lần sửa sau sẽ bị yêu cầu điền).
- **Cho phép lọc**: trường được đưa vào bộ lọc "Lọc theo chức năng" ở danh sách nhân sự và (với trường Danh mục) vào thống kê. **Mỗi chức năng tối đa 8 trường cho phép lọc**, tổng tối đa 40 trường; trang thiết kế hiển thị "n/40 trường, n/8 trường lọc". Bật/tắt lọc trên trường đã có dữ liệu sẽ dựng lại chỉ mục lọc, có thể mất vài giây.
- **Hiện ở bảng**: trường xuất hiện thành cột trong bảng bản ghi của tab. Nên chỉ chọn 3–5 trường quan trọng nhất.
- **Thứ tự**: dùng nút **Chuyển lên / Chuyển xuống** để sắp xếp; thứ tự này quyết định thứ tự trên form, bảng và cột trong biểu mẫu Excel.

### 4.3 Vì sao không đổi được kiểu trường

Dữ liệu của mọi bản ghi được lưu theo từng kiểu (ví dụ danh mục lưu mã mục, ngày lưu theo chuẩn năm-tháng-ngày, tệp lưu mã tệp). Đổi kiểu sau khi đã có dữ liệu sẽ làm giá trị cũ vô nghĩa, nên hệ thống từ chối (lỗi 409). Nếu nhầm kiểu: tạo trường mới đúng kiểu, nhập lại hoặc chuyển dữ liệu, rồi xóa trường cũ.

### 4.4 Xem trước

Tab **Xem trước** hiển thị form đúng như người dùng sẽ thấy, kể cả ô bị khóa theo lọc phụ thuộc và ô chỉ đọc. Hộp thoại thêm/sửa trường cũng có panel **Xem trước ô nhập**. Hãy kiểm tra trước khi thông báo cho người dùng.

## 5. Danh mục cho trường của chức năng

Kiểu "Danh mục riêng của chức năng" **đã gộp vào Danh mục** (mục 2). Muốn có danh sách lựa chọn cho một trường:

1. Vào **Danh mục › Tạo danh mục** (ví dụ "Loại chứng chỉ") rồi thêm biểu ghi: **Thêm biểu ghi**, nhập **Mã** (không đổi được, nên đặt ngắn, không dấu, ví dụ `CCHN`) và **Tên**; hoặc nhập hàng loạt ở tab **Nhập Excel** (mục 2.6).
2. Trong trang thiết kế chức năng, tab **Trường**, thêm trường kiểu **Danh mục** và chọn danh mục vừa tạo ở ô **Danh mục nguồn**.

Biểu ghi đang được dùng không xóa được mà chỉ ẩn (mục 2.7); dữ liệu cũ vẫn hiện tên kèm "(đã ẩn)". Không đổi mã biểu ghi đang dùng trong biểu mẫu Excel đã phát cho người khác. Danh mục dùng chung được cho nhiều chức năng.

## 6. Tìm kiếm và thống kê trên dữ liệu chức năng: những giới hạn cần biết

Dữ liệu chức năng lưu dạng linh hoạt, nên có giới hạn so với thông tin chung:

- **Lọc** chỉ dùng được với các trường đã bật **Cho phép lọc** (tối đa 8 trường mỗi chức năng).
- **Thống kê theo chức năng** chỉ áp dụng cho trường kiểu **Danh mục** có bật "Cho phép lọc". Bốn nhóm thống kê cố định (khoa/phòng, loại nhân viên, giới tính, nhóm tuổi) chỉ tính nhân sự đang làm việc.
- **Sắp xếp** danh sách nhân sự chỉ theo các cột thông tin chung, không theo trường chức năng.
- **Tìm kiếm văn bản trong bản ghi**: ô Tìm kiếm của danh sách chỉ quét nội dung các bản ghi khi bạn bật **Tìm cả trong dữ liệu chức năng**. Việc này chậm hơn tìm theo tên/mã, nên bật khi cần.
- **Xuất Excel**: tối đa 5.000 nhân sự một lần và tối đa 5 chức năng đính kèm (mỗi chức năng thành một sheet). Hãy lọc nhỏ lại nếu vượt giới hạn.
- Tìm theo văn bản không phân biệt hoa/thường và dấu tiếng Việt.

## 7. Xóa 2 bước, Thùng rác và hậu quả khi xóa

Mọi thao tác xóa (hồ sơ, bản ghi, chức năng, trường, danh mục, mục danh mục, đơn vị, khoa/phòng, mục danh mục chung) **chỉ ADMIN** làm được và luôn qua hai bước:

1. **Bước 1**: hộp thoại nêu **tác động** (ví dụ "sẽ ẩn 120 bản ghi"). Đọc kỹ rồi bấm **Tiếp tục**. Nếu có ràng buộc (ví dụ đơn vị còn khoa/phòng) hệ thống báo lý do và không cho tiếp tục.
2. **Bước 2**: gõ lại đúng chuỗi xác nhận hiển thị trên hộp thoại (mã hoặc khóa của mục cần xóa; riêng bản ghi là `XOA`), rồi bấm **Xóa khỏi danh sách**. Phiên xác nhận hết hạn sau **5 phút**; hết hạn thì bấm **Làm lại từ đầu**.

Xóa ở đây là **xóa mềm**: dữ liệu vẫn nằm trong hệ thống và khôi phục được. Muốn xóa hẳn, dùng **Xóa vĩnh viễn** trong Thùng rác (mục 7.1).

### 7.1 Thùng rác

Vào **Thùng rác**: lọc theo loại, bấm **Khôi phục** ở dòng cần lấy lại. Hồ sơ hiện kèm Mã CBVC. Khôi phục có thể bị từ chối (409) nếu xung đột, ví dụ khôi phục trường khi đã có trường khác cùng khóa đang hoạt động.

**Xóa vĩnh viễn** (chỉ ADMIN, chỉ với mục đang nằm trong Thùng rác; không có xóa hàng loạt):
1. Bấm nút đỏ **Xóa vĩnh viễn** ở dòng cần xóa. Hộp 1 nêu **tác động** (số bản ghi, tệp bị xóa theo) và cảnh báo **không thể hoàn tác**; dữ liệu chỉ còn trong các bản sao lưu cũ. Bấm **Tiếp tục**.
2. Hộp 2: gõ lại đúng chuỗi xác nhận (phân biệt hoa/thường) rồi bấm **Xóa vĩnh viễn**. Phiên xác nhận hết hạn sau 5 phút; hết hạn thì bấm **Làm lại từ đầu**.
3. Nếu còn dữ liệu khác tham chiếu tới mục (kể cả dữ liệu trong Thùng rác), hệ thống từ chối kèm lý do (ví dụ "Mục danh mục đang được 12 bản ghi dùng") và không xóa gì. Xử lý dữ liệu tham chiếu trước rồi thử lại.
4. Nhật ký ghi hành động **Xóa vĩnh viễn** (lọc được ở trang Nhật ký).

### 7.2 Hậu quả khi xóa

| Xóa | Hậu quả | Khôi phục |
|-----|---------|-----------|
| Hồ sơ | Hồ sơ và mọi bản ghi của nó biến mất khỏi danh sách, thống kê, xuất. **Mã CBVC vẫn bị giữ**, không cấp lại | Thùng rác |
| Bản ghi chức năng | Biến mất khỏi tab, lọc, xuất | Thùng rác |
| Chức năng | Tab biến mất khỏi mọi hồ sơ, kèm toàn bộ bản ghi của chức năng | Thùng rác |
| **Trường đã có dữ liệu** | Trường biến mất khỏi form, bảng, bộ lọc, xuất Excel và biểu mẫu nhập. **Giá trị đã nhập vẫn được giữ trong cơ sở dữ liệu** (không hiển thị, không kiểm tra) để khôi phục được | Thùng rác (chỉ khi chưa có trường khác cùng khóa) |
| Danh mục / biểu ghi danh mục | **Đang được dùng thì không xóa được** (409, hộp "Nơi đang dùng", gợi ý Ẩn — mục 2.7). Chưa dùng thì vào Thùng rác | Thùng rác |

Lưu ý: sau khi xóa trường, các biểu mẫu Excel đã tải trước đó có thể còn cột của trường này; cột không còn tồn tại sẽ không được nhập (xem mục 8.9).

## 8. Nhập dữ liệu từ Excel (`.xlsx`)

Menu **Nhập từ Excel** (cả ADMIN và USER dùng được, với quyền khác nhau như bảng đầu tài liệu). Quy trình luôn gồm: **tải biểu mẫu → điền → kiểm tra → xác nhận**. Nhập biểu ghi cho một danh mục (Mã, Tên) làm ở tab **Nhập Excel** của trang Danh mục, chỉ ADMIN (mục 2.6).

### 8.1 Chỉ nhận tệp `.xlsx`

Hệ thống **chỉ nhận `.xlsx`**. Tệp `.xls` (Excel cũ), `.csv` hay định dạng khác bị từ chối ngay khi chọn tệp (không gửi lên máy chủ), kèm hướng dẫn. Cách chuyển:

1. Mở tệp `.xls` hoặc `.csv` bằng Excel.
2. Chọn **Tệp (File) → Lưu thành (Save As)**.
3. Ở ô loại tệp chọn **Excel Workbook (*.xlsx)** rồi lưu.
4. Tải tệp `.xlsx` mới lên.

Giới hạn: **tối đa 10.000 dòng và 10 MB** mỗi tệp. Tệp vượt giới hạn cần chia nhỏ.

### 8.2 Chọn đối tượng và tải biểu mẫu

Bước ① chọn **Hồ sơ nhân sự (thông tin chung)** hoặc một **Chức năng**, rồi bấm **Tải biểu mẫu**. Chức năng không nhập được hiển thị mờ kèm lý do. Chức năng có **trường tệp bắt buộc** không hỗ trợ nhập từ Excel. Trường tệp **không** có cột trong biểu mẫu (tệp phải tải lên từng bản ghi trên giao diện).

Biểu mẫu có các sheet:

- **Dữ liệu**: nơi bạn điền. **Hàng 1** là tên cột (cột bắt buộc có dấu `*`); **hàng 2** là mã kỹ thuật; **dữ liệu bắt đầu từ hàng 3**. **Không sửa, không xóa, không chèn thêm hai hàng tiêu đề và không đổi thứ tự/xóa cột.**
- **Hướng dẫn**: quy tắc chung và mô tả từng cột.
- **Danh mục**: bảng **Mã** và **Tên** của mọi danh mục dùng trong biểu mẫu (đơn vị, khoa/phòng, chức vụ… hoặc danh mục tùy biến mà trường của chức năng trỏ tới).
- `_meta` (ẩn): thông tin để hệ thống nhận biết biểu mẫu thuộc đối tượng nào và phiên bản định nghĩa nào. Đừng xóa.

### 8.3 Cách điền

- **Mã CBVC** (cột đầu) là bắt buộc ở mọi dòng; hệ thống chuẩn hóa như ở mục 3.
- Cột danh mục: nhập **MÃ** (không phải tên) lấy từ sheet **Danh mục**, ví dụ `CCHN`, không phải "Chứng chỉ hành nghề khám bệnh". Mã không phân biệt hoa/thường nhưng phải tồn tại.
- Cột ngày: nhập `dd/MM/yyyy` (ví dụ `15/05/1990`) hoặc ô kiểu ngày của Excel.
- Giới tính, đơn vị, khoa/phòng, loại nhân viên… theo sheet Danh mục. Khoa/phòng phải thuộc đúng đơn vị đã nhập.
- Hộp chọn: điền giá trị có/không theo mô tả trong sheet Hướng dẫn.
- Công thức trong ô không được chấp nhận (chỉ nhập giá trị).

### 8.4 Ba chế độ nhập hồ sơ nhân sự

| Chế độ | Ý nghĩa | Ai dùng |
|--------|---------|---------|
| **Chỉ thêm mới** (mặc định) | Mã CBVC chưa có thì tạo hồ sơ; đã có (kể cả khác hoa/thường, kể cả hồ sơ đã xóa hoặc mã cũ đã đổi) thì báo lỗi dòng | ADMIN, USER |
| **Chỉ cập nhật** | Mã CBVC phải đã có; ghi đè những ô có giá trị | Chỉ ADMIN |
| **Thêm mới hoặc cập nhật** | Có mã thì cập nhật, chưa có thì thêm mới | Chỉ ADMIN |

Nhập **bản ghi chức năng** chỉ **thêm mới**: không sửa hay xóa bản ghi đã có.

### 8.5 Ô trống khi cập nhật

Khi cập nhật hồ sơ (chế độ cập nhật hoặc thêm-hoặc-cập-nhật), **ô trống hoặc cột để trống = giữ nguyên** giá trị cũ. Nhập Excel **không thể xóa** giá trị; muốn xóa hãy sửa trên form hồ sơ. Chế độ cập nhật cũng không đổi được Mã CBVC. Vì vậy với biểu mẫu cập nhật, chỉ cần điền Mã CBVC và các cột muốn đổi.

### 8.6 Toàn bộ hoặc không, và xử lý trùng

- Bước **Kiểm tra tệp** không ghi gì vào dữ liệu. Còn **bất kỳ dòng lỗi nào** thì nút **Xác nhận nhập** bị khóa. Hệ thống nhập **toàn bộ hoặc không dòng nào**, không nhập một phần.
- Màn hình kết quả có các thẻ số liệu: tổng dòng, hợp lệ, lỗi, trùng, thêm mới, cập nhật, không đổi; bảng lỗi (Dòng, Cột, Giá trị, Lỗi) có phân trang và lọc theo cột; xem trước 20 dòng.
- **Trùng** (bản ghi chức năng): dòng trùng hoàn toàn với bản ghi đã có của nhân sự đó, hoặc trùng một dòng khác trong tệp, được đánh dấu "Trùng" và **mặc định bị bỏ qua** (không phải lỗi). Tick **Vẫn nhập dòng trùng** nếu bạn thực sự muốn thêm.
- Phiên kiểm tra hết hạn sau **30 phút**; hết hạn phải tải tệp lên lại.

### 8.7 Đọc và dùng tệp lỗi

Bấm **Tải tệp lỗi** để nhận tệp Excel chứa các dòng lỗi kèm cột "Lỗi" giải thích. Cách dùng: sửa trực tiếp theo thông báo (thường là mã danh mục sai, ngày sai định dạng, thiếu Mã CBVC, khoa/phòng không thuộc đơn vị), **giữ nguyên hàng 1–2**, rồi bấm **Kiểm tra lại với tệp khác** và tải tệp đã sửa. Lặp lại tới khi 0 lỗi.

### 8.8 Sao lưu tự động, tạm khóa ghi, tự khôi phục

Khi bấm **Xác nhận nhập** (rồi **Nhập dữ liệu**), hệ thống:

1. **Tạm dừng thao tác lưu của mọi người** (cổng ghi đóng). Người khác vẫn xem được; nếu bấm lưu sẽ thấy thông báo hệ thống đang nhập, form giữ nguyên dữ liệu đã gõ và có nút **Thử lại**. Với tệp 10.000 dòng, thời gian khóa **tối đa khoảng 20 giây**; tệp nhỏ chỉ vài giây.
2. Kiểm tra lại dữ liệu lần cuối.
3. **Sao lưu toàn bộ cơ sở dữ liệu** (bản "Trước khi nhập").
4. Ghi dữ liệu. Nếu **bất kỳ dòng nào lỗi**, hệ thống dừng ngay và **tự đưa dữ liệu về trạng thái trước khi nhập**; không dòng nào được giữ lại.
5. Mở lại cổng ghi.

Chỉ **một** lượt nhập chạy tại một thời điểm; người thứ hai nhận thông báo "đang có người nhập" và thử lại sau. Màn hình **Hệ thống** có ô **Trạng thái ghi** cho biết ai đang nhập.

**Nên nhập tệp lớn (hàng nghìn dòng) ngoài giờ cao điểm** để tránh làm người khác chờ.

### 8.9 Các trạng thái của một phiên nhập và việc cần làm

Xem ở **Nhập từ Excel → Lịch sử nhập**.

| Trạng thái | Ý nghĩa | Việc cần làm |
|------------|---------|--------------|
| Chờ xác nhận | Đã kiểm tra, chưa ghi | Xác nhận hoặc bỏ |
| Đang nhập | Đang ghi | Chờ |
| Thành công | Đã ghi; có mã bản sao lưu trước khi nhập | Kiểm tra dữ liệu ở danh sách/hồ sơ |
| **Đã khôi phục** | Gặp lỗi khi ghi; **không dòng nào được ghi, dữ liệu đã trở về trước khi nhập** | Mở phiên, đọc dòng/cột gây lỗi, **Tải tệp lỗi**, sửa tệp rồi **Kiểm tra lại**. Không cần khôi phục thủ công |
| **Thất bại** | Không tạo được bản sao lưu trước khi nhập, **chưa ghi gì** | Thử lại; nếu vẫn lỗi, kiểm tra dung lượng ổ đĩa của máy chủ hoặc báo IT |
| **Khôi phục thất bại** | **Lỗi nghiêm trọng**: nhập lỗi và hệ thống không tự đưa dữ liệu về được. Hệ thống chuyển **chế độ bảo trì** (không ai lưu được) và giữ nguyên bản sao lưu | **Báo IT ngay.** IT dùng lệnh `restore.cmd "<đường dẫn bản sao lưu>"` (màn hình **Hệ thống** và màn hình kết quả hiển thị đường dẫn và lệnh, có nút sao chép). Đừng thử nhập lại cho đến khi IT xác nhận đã khôi phục |
| Hết hạn | Quá 30 phút chưa xác nhận | Tải tệp lên lại |

Các lỗi khác khi xác nhận: **409** dữ liệu thay đổi giữa lúc kiểm tra và xác nhận (xem danh sách lỗi mới và kiểm tra lại); **410** phiên đã hết hạn; **429** thao tác quá nhanh (đợi rồi thử lại); lỗi mạng giữa chừng (hệ thống tự kiểm tra kết quả, vào Lịch sử nhập để xác nhận).

### 8.10 Biểu mẫu cũ sau khi đổi trường

Biểu mẫu mang "dấu vân tay" của định nghĩa lúc tải. Nếu sau đó bạn thêm/xóa/đổi trường, khi tải tệp cũ hệ thống cảnh báo **"Biểu mẫu cũ, định nghĩa đã thay đổi"**. Cột vẫn được ghép theo **mã kỹ thuật ở hàng 2**: cột còn tồn tại vẫn nhập được, cột của trường đã xóa bị bỏ qua, trường mới bắt buộc sẽ báo thiếu. Cách an toàn nhất: **tải lại biểu mẫu mới** sau mỗi lần đổi trường và chuyển dữ liệu sang. Biểu mẫu của chức năng khác (hoặc của hồ sơ nhân sự) bị từ chối: "Biểu mẫu không đúng đối tượng/chức năng".

### 8.11 Tra lịch sử nhập và Nhật ký

- **Lịch sử nhập** (`/import/history`): USER thấy phiên của mình; ADMIN thấy của mọi người và lọc theo người, theo trạng thái. Mở một phiên để xem số liệu, lỗi, tải tệp lỗi.
- **Nhật ký** ghi mỗi lần nhập thành công là hành động **Nhập Excel** (`IMPORT`, kèm tên tệp, số dòng thêm/cập nhật) và mỗi lần tự khôi phục là **Hoàn tác nhập Excel** (`IMPORT_ROLLBACK`, kèm lý do). Lọc theo hành động này ở trang Nhật ký để rà soát.

## 9. Nhật ký

Vào **Nhật ký**: mọi thay đổi quan trọng (tạo, sửa, xóa, khôi phục, nhập Excel, hoàn tác nhập, đăng nhập sai, sao lưu) kèm người thực hiện và thời gian. Có thể:

- Lọc theo **người**, **hành động**, **đối tượng**, khoảng thời gian và theo **Mã CBVC**.
- Mở một dòng để xem **giá trị trước/sau** từng trường. Các lần **đổi Mã CBVC** hiển thị mã cũ → mã mới.
- Lịch sử thay đổi của từng hồ sơ cũng nằm ở trang xem hồ sơ (ADMIN).

Nhật ký chỉ đọc, không sửa hay xóa được.

## 10. Sao lưu và khôi phục

Vào **Hệ thống**.

- **Sao lưu tự động hằng ngày** lúc 23:00 (đổi bằng `BACKUP_TIME` trong `.env`). Bản chụp được lấy khi hệ thống vẫn chạy bình thường, kèm các tệp đính kèm mới. Giữ 30 bản gần nhất (`BACKUP_KEEP`).
- **Sao lưu ngay**: bấm nút để tạo bản **Thủ công**. Khi hệ thống đang nhập Excel, nút báo "đang nhập dữ liệu, thử lại sau".
- Danh sách bản sao lưu có cột **Loại** và bộ lọc:
  - **Hằng ngày**, **Thủ công**.
  - **Trước khi nhập**: do hệ thống tự tạo ngay trước mỗi lần nhập Excel, có liên kết tới phiên nhập tương ứng. Giữ **10 bản** gần nhất (`IMPORT_BACKUP_KEEP`), xoay vòng riêng, không làm mất các bản hằng ngày. Trang có thể mở sẵn bộ lọc này bằng địa chỉ `/admin/system?kind=PRE_IMPORT` (liên kết "Xem bản sao lưu" trên màn hình kết quả nhập).
- Mỗi bản có nút **tải xuống**. Nên định kỳ chép các bản sao lưu ra ổ ngoài hoặc máy khác.
- **Trạng thái ghi**: `OPEN` (bình thường), đang nhập, đang khôi phục, hoặc **bảo trì: khôi phục thất bại** (xem mục 8.9).

**Khôi phục dữ liệu** (do cán bộ IT, trên máy chủ): chạy `restore.cmd <tệp-sao-lưu.db>` (nhận cả bản trong thư mục `backups\pre-import\`). Lệnh dừng dịch vụ, giữ lại cơ sở dữ liệu hiện tại dưới tên `hr.db.before-restore`, chép bản sao lưu vào, kiểm tra tính toàn vẹn rồi khởi động lại dịch vụ. Khôi phục đưa dữ liệu về đúng thời điểm của bản sao lưu: mọi thay đổi sau đó sẽ mất, nên hãy báo mọi người trước.

## 11. Ví dụ từng bước: chức năng "Chứng chỉ hành nghề" và nhập dữ liệu từ Excel

Mục tiêu: theo dõi chứng chỉ hành nghề của nhân viên với 3 thông tin: **Loại chứng chỉ** (chọn từ danh sách), **Số chứng chỉ** (bắt buộc) và **Bản scan** (không bắt buộc).

### Bước 1. Tạo chức năng

1. Menu **Chức năng → Thêm chức năng**.
2. Tên chức năng: `Chứng chỉ hành nghề`. Để trống mã (hệ thống tự sinh). Bấm **Lưu**. Hệ thống mở trang thiết kế của chức năng.

### Bước 2. Tạo danh mục "Loại chứng chỉ"

1. Menu **Danh mục → Tạo danh mục**, tên `Loại chứng chỉ`, **Lưu**. (Nếu hệ thống báo tên đã tồn tại, đặt tên khác, ví dụ `Loại chứng chỉ hành nghề`.)
2. Ở tab **Biểu ghi**, **Thêm biểu ghi**: mã `CCHN`, tên `Chứng chỉ hành nghề khám bệnh`.
3. **Thêm biểu ghi** lần nữa: mã `CCDUOC`, tên `Chứng chỉ hành nghề dược`.
4. Quay lại **Chức năng → Chứng chỉ hành nghề**.

### Bước 3. Thêm 3 trường

Tab **Trường → Thêm trường**:

1. Nhãn `Loại chứng chỉ`, kiểu **Danh mục**, ở ô **Danh mục nguồn** chọn danh mục vừa tạo, tick **Bắt buộc** và **Cho phép lọc** (để lọc nhân sự theo loại chứng chỉ và thống kê). **Lưu**.
2. Nhãn `Số chứng chỉ`, kiểu **Văn bản**, tick **Bắt buộc**. **Lưu**.
3. Nhãn `Bản scan`, kiểu **Tệp đính kèm**, **không** tick Bắt buộc. **Lưu**. (Nếu để bắt buộc, chức năng sẽ không nhập được bằng Excel.)

Tab **Xem trước** hiển thị form để kiểm tra. Tiêu đề tab chuyển thành "Trường (3)".

### Bước 4. Nhập tay thử một bản ghi

Mở một hồ sơ nhân sự, chọn tab **Chứng chỉ hành nghề**, **Thêm bản ghi**, chọn loại, nhập số, (tùy chọn) đính kèm bản scan. Nhân viên của bạn làm tương tự.

### Bước 5. Nhập hàng loạt từ Excel

1. Menu **Nhập từ Excel**. Ở bước ①, chọn **Chức năng: Chứng chỉ hành nghề**, bấm **Tải biểu mẫu**. Biểu mẫu có các cột Mã CBVC, Loại chứng chỉ, Số chứng chỉ (không có cột Bản scan vì là trường tệp).
2. Mở biểu mẫu bằng Excel. Từ **hàng 3** điền mỗi dòng một chứng chỉ, ví dụ:

   | Mã CBVC | Loại chứng chỉ | Số chứng chỉ |
   |---------|----------------|--------------|
   | NV001 | CCHN | CCHN-0001 |
   | NV002 | CCDUOC | CCD-0002 |
   | NV002 | CCHN | CCHN-0003 |

   Cột Loại chứng chỉ nhập **mã** (`CCHN`, `CCDUOC`) theo sheet **Danh mục** của biểu mẫu. Lưu tệp ở dạng `.xlsx`.
3. Bước ②: kéo thả tệp vào vùng tải lên (hoặc **Chọn tệp**). Nếu chọn nhầm `.csv`, hệ thống chặn và nhắc "Lưu thành .xlsx". Bấm **Kiểm tra tệp**.
4. Nếu có lỗi (ví dụ một dòng ghi mã `SAI`), bảng lỗi chỉ rõ **dòng** và **cột**, nút **Xác nhận nhập** bị khóa. Sửa tệp (bấm **Tải tệp lỗi** nếu cần), chọn **Kiểm tra lại với tệp khác**, tải tệp đã sửa và kiểm tra cho tới khi 0 lỗi.
5. Bấm **Xác nhận nhập 3 dòng**. Hộp thoại nêu số dòng sẽ thêm, thông báo hệ thống **sao lưu toàn bộ dữ liệu và tạm dừng lưu của mọi người tối đa khoảng 20 giây**. Bấm **Nhập dữ liệu**.
6. Kết quả "Đã nhập xong: thêm mới 3…" kèm mã bản sao lưu trước khi nhập.
7. Kiểm tra: mở hồ sơ NV001, tab Chứng chỉ hành nghề thấy bản ghi; ở danh sách nhân sự dùng **Lọc theo chức năng → Chứng chỉ hành nghề → Loại chứng chỉ → Chứng chỉ hành nghề dược** sẽ ra đúng những người có loại này; ở **Hệ thống** lọc loại **Trước khi nhập** thấy bản sao lưu vừa tạo; ở **Nhật ký** lọc hành động **Nhập Excel** thấy phiên vừa rồi.

Nếu việc nhập gặp sự cố giữa chừng, hãy xem bảng trạng thái ở mục 8.9.

## 12. Danh sách kiểm tra định kỳ cho ADMIN

- Hằng tuần: xem **Hệ thống** để bảo đảm bản sao lưu hằng ngày vẫn được tạo; chép một bản ra nơi an toàn.
- Khi có người nghỉ việc: **Khóa** tài khoản (không xóa) để giữ lịch sử.
- Trước khi đổi/xóa trường hoặc danh mục: xem phần tác động ở hộp xóa, tải lại biểu mẫu Excel mới sau khi đổi.
- Trước khi nhập tệp lớn: báo mọi người, chọn ngoài giờ cao điểm, và chắc chắn bản sao lưu gần nhất ở mục **Hệ thống** hợp lệ.
- Sau mỗi lần nhập: rà phần **Lịch sử nhập** và **Nhật ký** (hành động Nhập Excel / Hoàn tác nhập Excel).
- Sau khi thay đổi cấp bậc, nguồn dữ liệu tiêu chí hoặc tiêu chuẩn: chạy lại **Rà soát** một chức vụ mẫu để kiểm tra kết quả (mục 13).

## 13. Quy hoạch – Bổ nhiệm (bản 1.1)

### 13.1 Trường Danh mục trỏ tới danh mục hệ thống
- Khi thêm trường, chọn kiểu **Danh mục** rồi chọn **Danh mục nguồn** là danh mục hệ thống (ví dụ **Chức vụ**). Giá trị lưu là biểu ghi của danh mục đó, nên đổi tên chức vụ ở Danh mục thì mọi bản ghi tự hiện tên mới.
- Biểu ghi đã ẩn/xóa đang được dùng vẫn hiện kèm "(đã ẩn)" / "(đã xóa)" để không mất dữ liệu cũ. Kiểu trường không đổi được sau khi tạo (như mục 4.3).
- Nhập Excel: ở cột kiểu này **điền MÃ của biểu ghi** (ví dụ `TRUONGKHOA`), không điền tên. Xem mã ở trang Danh mục. Mã không có trong danh mục sẽ bị báo lỗi đúng dòng/cột.

### 13.2 Cấp bậc chức vụ và mục "Không"
- Vào **Danh mục › Chức vụ**: mỗi chức vụ có cột **Cấp bậc** (1–20; **1 là thấp nhất**, ví dụ Điều dưỡng trưởng = 1, Phó trưởng khoa = 2, Trưởng khoa = 3). Chức vụ chưa có cấp bậc **không dùng được** để quy hoạch, đặt tiêu chuẩn hoặc rà soát; trang hiện dòng "N chức vụ chưa có cấp bậc".
- Gỡ cấp bậc hoặc xóa một chức vụ đang có mục quy hoạch **không bị chặn**: các mục quy hoạch cũ vẫn được giữ, nhưng người đó sẽ **biến mất khỏi Rà soát** của chức vụ ấy (chức vụ không còn cấp bậc/đã xóa không được rà soát). Trước khi gỡ hoặc xóa, hãy kiểm tra ở trang **Thêm chức vụ quy hoạch** xem còn ai quy hoạch chức vụ đó.
- Mục **Không** là mục hệ thống: không có cấp bậc, **không ẩn, không xóa** được. Dùng khi một dòng Quá trình công tác không giữ chức vụ nào.

### 13.3 Chuyển đổi dữ liệu Quá trình công tác (một lần khi nâng cấp)
1. **Trước khi nâng cấp**, chạy báo cáo thử, không ghi gì vào dữ liệu: `node dist/cli.js convert-qtct --dry-run`. Đọc số dòng sẽ khớp được chức vụ và số dòng sẽ phải chuẩn hóa tay.
2. Nâng cấp bản cài (hệ thống tự sao lưu trước khi chuyển đổi).
3. Vào **Hệ thống › Chuyển đổi dữ liệu** để đọc trạng thái: *Đã chuyển đổi*, *Bỏ qua*, *Không cần*, *Lỗi*; bấm xem chi tiết để biết số dòng.
4. Vào **Chuẩn hóa chức vụ cũ** (phân hệ Quy hoạch – Tiêu chuẩn chức vụ; có số chuỗi còn chờ): chế độ **Theo ghi cũ** gom các dòng cùng văn bản gốc; bấm **Gán chức vụ…**, chọn chức vụ, xác nhận "Gán cho N dòng". Thao tác ghi thẳng vào hồ sơ và có Nhật ký. Nếu số dòng đã đổi trong lúc bạn thao tác, hệ thống tải lại danh sách và báo số dòng còn lại — kiểm tra rồi gán lại. Chế độ **Theo dòng** để mở từng dòng sửa tay (mở ở thẻ mới). Người dùng thường chỉ xem và sửa từng dòng, không gán hàng loạt.
5. Cột **Chức vụ** và **Chức danh** của bảng Quá trình công tác mặc định **hiện ở bảng** (cài mới và DB chuyển đổi bằng bản này). Với DB đã chuyển đổi bằng bản cũ, cột này đang ẩn: vào **Chức năng › Quá trình công tác › Trường**, sửa trường **Chức vụ** (và **Chức danh**) rồi bật **Hiện ở bảng**; nếu không, dòng chờ không hiện nhãn "Chưa chọn chức vụ" kèm "Ghi cũ" và người xem hồ sơ không thấy chức vụ từng giai đoạn.
6. Khi hiện **"Đã chuẩn hóa xong"**, bạn có thể xóa trường **Chức vụ (ghi cũ)** ở Chức năng › Quá trình công tác (xóa 2 bước, khôi phục được từ Thùng rác).

### 13.4 Nguồn dữ liệu tiêu chí và Tiêu chuẩn chức vụ
1. **Nguồn dữ liệu tiêu chí** (phân hệ Quản trị phần mềm; làm trước, một lần): với *Trình độ chuyên môn* và *Lý luận chính trị* chọn chức năng + trường kiểu **Danh mục** (không gồm Chức vụ; ô Trường có dòng phụ "Danh mục: <tên>") rồi **xếp bậc** các biểu ghi của danh mục đó (bậc cao hơn = trình độ cao hơn; cho phép bằng nhau; để trống = mục không dùng được làm tiêu chuẩn). Với *Kinh nghiệm giữ chức vụ* chọn chức năng Quá trình công tác và các trường Từ ngày, Đến ngày, Chức vụ, (tùy chọn) Loại và các loại bị loại. Đổi nguồn đã cấu hình sẽ hỏi xác nhận. Không xóa được chức năng/trường đang là nguồn. **Chứng chỉ quản lý không cần cấu hình nguồn**: xem bên dưới.
2. **Tiêu chuẩn chức vụ** (phân hệ Quy hoạch – Tiêu chuẩn chức vụ, chỉ ADMIN): chọn chức vụ ở danh sách, khai báo 4 tiêu chí (trình độ tối thiểu, lý luận chính trị tối thiểu, chứng chỉ (2 nhóm, xem bên dưới), kinh nghiệm ở cấp liền kề thấp hơn) rồi **Lưu tiêu chuẩn**. Chức vụ chưa khai báo thì mọi tiêu chí là "Không yêu cầu".

**Chứng chỉ quản lý lấy từ chức năng cùng tên:** danh sách chứng chỉ ở form tiêu chuẩn và dữ liệu rà soát đều lấy từ chức năng có tên **Chứng chỉ quản lý** (không phân biệt hoa/thường và dấu). Chức năng này cần có một trường kiểu Danh mục; nếu có nhiều trường như vậy, hệ thống dùng trường có tên chứa "chứng chỉ", nếu không có thì trường danh mục đứng đầu. Các mục chưa xóa của danh mục đó là danh sách chứng chỉ để chọn; không cần xếp bậc. Bản cài mới đã có sẵn chức năng này. Bản cài cũ: chức năng "Chứng chỉ bồi dưỡng" của bản chuẩn được tự đổi tên thành "Chứng chỉ quản lý" khi nâng cấp (dữ liệu và tiêu chuẩn đã khai báo giữ nguyên); nếu bạn đã dùng chức năng khác làm nguồn, hãy tạo chức năng "Chứng chỉ quản lý" hoặc đổi tên chức năng đang dùng.

**Chứng chỉ quản lý có 2 nhóm độc lập, bật cùng lúc được:**
- Tick **Có 1 trong các chứng chỉ sau**: chọn 1–3 chứng chỉ; người được rà soát cần có ít nhất 1.
- Tick **Phải có đủ các chứng chỉ sau**: chọn 1–3 chứng chỉ; người được rà soát cần có đủ mọi chứng chỉ.
- Một chứng chỉ chỉ chọn một lần, không chọn ở cả hai nhóm. Không tick nhóm nào = không yêu cầu chứng chỉ. Đạt khi thỏa **cả hai** nhóm đã bật.
- Nếu các ô chọn bị khóa kèm thông báo, nghĩa là chưa có chức năng "Chứng chỉ quản lý" (bấm **Tạo ở Chức năng**) hoặc danh mục chứng chỉ của chức năng đó chưa có mục nào (bấm **Mở chức năng**).
- Tiêu chuẩn cũ được chuyển tự động: "1 trong các chứng chỉ" thành nhóm 1, "Phải có chứng chỉ" thành nhóm 2. Tiêu chuẩn cũ có hơn 3 chứng chỉ được giữ đủ nhưng form báo "Tối đa 3 chứng chỉ" cho đến khi bạn bớt còn 3.

### 13.4a Tiêu chuẩn chức vụ: 2 trình độ, chuyên ngành, nhóm khoa/phòng
**Danh mục và trường "Chuyên ngành" (làm một lần, để chọn chuyên ngành trong tiêu chuẩn):**
1. Vào **Danh mục › Tạo danh mục** tên **Chuyên ngành** (nếu chưa có) và nhập các chuyên ngành (vd Quản lý bệnh viện, Y tế công cộng, Nội khoa); sau chuyển đổi, danh mục này có thể đã được tạo sẵn từ chức năng Trình độ chuyên môn.
2. Thêm 1 trường kiểu **Danh mục** dùng danh mục đó (vd nhãn "Chuyên ngành (DM)"), rồi nhập chuyên ngành cho từng văn bằng (tay hoặc Excel).
3. Lưu ý: trường **Chuyên ngành** dạng văn bản đã có dữ liệu **không đổi kiểu được** sang danh mục (hệ thống báo `FIELD_TYPE_LOCKED`) và không được tự chuyển. Hãy tạo trường mới như bước 2 và nhập lại. Trình độ và chuyên ngành được ghép trên **cùng một bản ghi văn bằng**.
4. Chưa có danh mục thì ô Chuyên ngành bị khóa kèm thông báo và link (**Cấu hình nguồn**, **Tạo ở Chức năng**, **Mở chức năng**); các tiêu chí khác vẫn lưu được. Để trống chuyên ngành = không yêu cầu chuyên ngành.

**Hai trình độ thay thế nhau:** chọn *Trình độ chuyên môn tối thiểu*, tùy chọn chọn nhiều *Chuyên ngành*; tick **Thêm trình độ thay thế (chỉ cần đạt 1 trong 2)** để đặt phương án thứ hai (bỏ tick sẽ xóa phương án thứ hai). Quy tắc ghép (rút gọn):

| Hồ sơ nhân sự | Kết quả |
|---|---|
| Đạt ít nhất 1 phương án (bậc ≥ tối thiểu **và** đúng chuyên ngành, trên cùng một văn bằng; bậc cao hơn vẫn đạt) | Đạt |
| Không đạt phương án nào dù có dữ liệu | Không đạt (kèm lý do từng phương án) |
| Có bằng đủ bậc nhưng chưa nhập chuyên ngành, và không phương án nào đạt | Chưa đủ dữ liệu, hoặc Không đạt nếu phương án còn lại trượt (kèm lưu ý) |
| Không có dữ liệu trình độ | Chưa đủ dữ liệu |

**Nhóm khoa/phòng:** mỗi chức vụ luôn có nhóm **Các khoa/phòng còn lại** (không xóa, không đổi tên). Bấm **+ Thêm nhóm khoa/phòng** để đặt tiêu chuẩn riêng (tên, chọn nhiều khoa/phòng, 4 tiêu chí sao chép từ nhóm mặc định rồi sửa). Mỗi khoa/phòng chỉ thuộc tối đa 1 nhóm tự đặt của cùng chức vụ (khoa đã thuộc nhóm khác bị khóa; muốn chuyển, bỏ khỏi nhóm cũ trước); tối đa 30 nhóm. Xóa nhóm thì các khoa/phòng của nhóm quay về nhóm mặc định. Khi rà soát, khoa/phòng nằm trong nhóm nào dùng tiêu chuẩn nhóm đó, còn lại dùng nhóm mặc định; trang Rà soát hiện "Nhóm tiêu chuẩn" và link **Sửa tiêu chuẩn**. Nhóm mặc định chưa khai báo thì các khoa/phòng ngoài nhóm tự đặt chưa được xét tiêu chuẩn.

### 13.5 Thư viện tệp
**Thư viện tệp** (phân hệ Quản trị phần mềm) lưu mỗi tệp một lần (trùng nội dung thì dùng lại bản có sẵn). Mọi người chọn tệp từ thư viện cho quyết định quy hoạch. ADMIN đổi tên hiển thị và xóa (2 bước); tệp đang được mục quy hoạch dùng thì không xóa được.

### 13.6 Quy hoạch và Rà soát
- **Quy hoạch**: mỗi người tối đa **3** chức vụ quy hoạch (không trùng chức vụ + khoa/phòng), nhiệm kỳ tối đa 10 năm. Thêm/sửa ở tab **Quy hoạch** của hồ sơ hoặc ở trang **Thêm chức vụ quy hoạch** (thêm theo Mã CBVC). Chỉ ADMIN xóa mục quy hoạch (ở tab hồ sơ). Nhân sự đã nghỉ việc không thêm/sửa được.
- **Rà soát tiêu chuẩn quy hoạch**: chọn chức vụ + khoa/phòng, bấm **Rà soát**. Tab **Đạt tiêu chuẩn** gồm người quy hoạch tại chính khoa/phòng và người quy hoạch cấp tương đương ở nơi khác; tab **Chưa đạt tiêu chuẩn** nêu lý do từng tiêu chí (Đạt / Không đạt / Thiếu dữ liệu / Không yêu cầu). **Xuất Excel** lưu đúng kết quả đang xem. Cảnh báo "dòng chưa chọn chức vụ" nghĩa là chưa chuẩn hóa xong (13.3).

---

## 14. Đào tạo, bồi dưỡng và Rà soát thông tin còn thiếu (bản 1.2)

### 14.1 Rà soát thông tin còn thiếu
Vào **Rà soát thông tin còn thiếu** (phân hệ Quản lý thông tin nhân sự; ADMIN và USER dùng như nhau). Chọn một hoặc nhiều trường (tối đa 30; gồm trường thông tin chung, Ảnh, "chưa có bản ghi" của từng chức năng và "chưa có lớp" của từng loại hình đào tạo), có thể lọc theo đơn vị, khoa/phòng, loại nhân viên, tìm theo Mã CBVC/họ tên, "Gồm cả người đã nghỉ việc", rồi bấm **Rà soát**. Một người được liệt kê nếu thiếu **ít nhất một** trường đã chọn. Bấm Mã CBVC để mở hồ sơ đúng tab chứa trường thiếu đầu tiên; bổ sung xong quay lại trang, danh sách tự rà soát lại. **Xuất Excel** lưu đúng điều kiện đang xem (tối đa 5.000 người; nhiều hơn thì thu hẹp bộ lọc).

### 14.2 Danh mục "Loại hình đào tạo"
Vào **Danh mục › Loại hình đào tạo**. Có **4 mục cố định**: Đào tạo chuyên môn, Lý luận chính trị, Chứng chỉ quản lý, Chứng chỉ khác (từ bản 1.3 có thêm 5 loại hình phục vụ báo cáo năm, xem mục 15.2). Mục cố định không xóa, không ẩn, không đổi mã. Muốn thêm loại mới (ví dụ "Tập huấn ngắn hạn") thì thêm biểu ghi vào danh mục này; **loại thêm mới không liên kết** với hồ sơ: lớp chỉ nằm trong Đào tạo, bồi dưỡng. Loại đang có lớp thì không xóa được (hộp "Nơi đang dùng" nêu số lớp).

### 14.3 Liên kết lớp đào tạo với hồ sơ
- Ba loại hình đầu **liên kết** với ba chức năng bằng cấp: Đào tạo chuyên môn → "Trình độ chuyên môn", Lý luận chính trị → "Lý luận chính trị", Chứng chỉ quản lý → "Chứng chỉ quản lý". **Chức năng nhận** được xác định theo **Nguồn dữ liệu tiêu chí** (mục 13.4): trình độ chuyên môn và lý luận chính trị theo nguồn đã chọn, chứng chỉ quản lý tìm theo **tên** chức năng "Chứng chỉ quản lý". Vì vậy **không đổi tên** chức năng "Chứng chỉ quản lý" khi đang có bản ghi lấy từ đào tạo (hệ thống chặn). Chưa có nơi nhận thì trang Liên kết đào tạo báo "Chưa có nơi nhận" và hệ thống không lưu được lớp thuộc loại đó (báo "Chưa cấu hình nơi nhận"); hãy cấu hình ở Nguồn dữ liệu tiêu chí.
- Lớp **Đã hoàn thành** tự ghi một bản ghi vào chức năng nhận; lớp chưa hoàn thành ("Chờ hoàn thành") chưa ghi. Sửa hoặc xóa lớp thì bản ghi đổi theo (xóa lớp = bản ghi vào Thùng rác cùng lớp; khôi phục lớp thì bản ghi trở lại).
- Ba tab bằng cấp trong hồ sơ **chỉ để xem** (có dòng nhắc "Mục này chỉ để xem. Muốn thêm hoặc sửa, vào Đào tạo, bồi dưỡng."). Bản ghi lấy từ lớp không sửa/xóa được ở tab; vẫn **đính kèm tệp** được. Bản ghi nhập tay cũ (nhãn "Nhập tay (dữ liệu cũ)") vẫn sửa/xóa như trước.
- **Quản trị › Liên kết đào tạo** (chỉ ADMIN): mỗi loại hình có thẻ gồm nơi nhận (chỉ đọc; đổi ở Nguồn dữ liệu tiêu chí) và bảng chọn **trường đích** cho 5 thông tin của lớp: Tên lớp, Ngày bắt đầu, Ngày kết thúc, Năm của Ngày kết thúc, Tên trường. Mỗi trường đích nhận một nguồn, không chọn trường mức. Bấm **Lưu ánh xạ**: nếu đã có bản ghi liên kết, hệ thống hỏi và **đồng bộ lại toàn bộ** các bản ghi đó theo ánh xạ mới trong một lần; nếu có một lớp không hợp lệ thì **không gì bị đổi** và trang nêu lớp lỗi kèm liên kết **Mở lớp** để sửa.
- Xóa trường đang được ánh xạ, hoặc đổi chức năng nguồn khi còn bản ghi lấy từ đào tạo, bị hệ thống chặn kèm lý do.

### 14.4 Nhập Excel danh sách lớp
Vào **Nhập nhân sự từ Excel**, nhóm **Đào tạo, bồi dưỡng**, chọn "Đào tạo, bồi dưỡng — <loại hình>" rồi **Tải biểu mẫu** (mỗi loại hình một biểu mẫu, một tệp một loại). Cột bắt buộc: Mã CBVC, Tên lớp; cột "Đã hoàn thành (C/K)" để trống nghĩa là C; loại có liên kết có thêm cột văn bằng (nhập danh mục bằng **Mã**). Chỉ **thêm mới**; dòng trùng (cùng Mã CBVC, loại hình, Tên lớp, Ngày bắt đầu) bị bỏ qua; còn dòng lỗi thì không dòng nào được nhập; hệ thống sao lưu trước khi ghi như mục 8.8. Ba chức năng bằng cấp **không còn nhập trực tiếp** từ Excel (mục chọn bị khóa, ghi "Nhập tại Đào tạo, bồi dưỡng"). Lịch sử lọc được theo "Đào tạo, bồi dưỡng".

### 14.5 Chuyển dữ liệu bằng cấp cũ sang lớp đào tạo (một lần khi nâng cấp)
Khi nâng cấp, hệ thống tự tạo **một lớp tương ứng cho mỗi bản ghi cũ** của ba chức năng bằng cấp (`TRAINING_FROM_RECORDS_V1`); dữ liệu bản ghi không đổi.
1. **Trước khi nâng cấp**, chạy báo cáo thử, không ghi gì vào dữ liệu (trong thư mục `backend`): `node dist/cli.js convert-training --dry-run`. Đọc số lớp sẽ tạo theo loại hình, số bản ghi đã xóa mềm, số bản ghi trống mức và loại hình bị bỏ qua (kèm lý do, ví dụ chưa có chức năng nhận).
2. **Nâng cấp**: `git pull`, cài lại gói, build rồi chạy lại dịch vụ. Hệ thống tự sao lưu trước (tệp nhãn `premigrate` ở `data\backups\`); lỗi giữa chừng thì hoàn tác toàn bộ.
3. **Đọc trạng thái**: **Hệ thống › Chuyển đổi dữ liệu › Chuyển dữ liệu bằng cấp sang Đào tạo, bồi dưỡng**: *Đã chuyển* (số lớp theo loại hình), *Không cần chuyển* (cài mới hoặc chưa có chức năng nhận), *Chưa chạy*, *Lỗi*. Loại hình bị bỏ qua hiện thành cảnh báo kèm lý do.
4. **Khôi phục nếu cần** (cán bộ IT): dừng dịch vụ, chạy `restore.cmd` với bản `premigrate` mới nhất (mục 10) rồi chạy lại bản cũ cho đến khi xử lý xong nguyên nhân. Khôi phục đưa dữ liệu về đúng thời điểm sao lưu.

---

## 15. Báo cáo đào tạo (bản 1.3): biểu BNV 0208b, danh sách, kiểm tra thiếu dữ liệu

Phần này giải thích cách phần mềm tính các báo cáo đào tạo, bồi dưỡng thay cho tệp Excel "Thống kê đào tạo" cũ (biểu 0208b.N.CBCCVC theo Thông tư 18/2025/TT-BNV, danh sách bồi dưỡng, danh sách đào tạo chuyên môn, thống kê theo lớp). Bạn nhập lớp một lần trong phần mềm (hoặc nhập lại tệp Excel cũ, mục 15.7); các báo cáo tự ra từ cùng một tập dữ liệu nên các con số luôn khớp nhau. Phần xử lý và API đã sẵn sàng; các màn hình **Báo cáo năm**, **Thống kê theo lớp**, **Cấu hình báo cáo đào tạo** được bổ sung ở giai đoạn giao diện.

> **Quan trọng: số liệu theo hồ sơ hiện tại, nên lưu tệp đã gửi Sở.** Tuổi, giới tính, dân tộc, chức vụ, chức danh nghề nghiệp, loại nhân viên và quy hoạch được đọc từ hồ sơ nhân sự **lúc bạn xem hoặc xuất báo cáo**, không được chụp lại vào lớp. Vì vậy biểu của một năm cũ có thể đổi số nếu sau đó hồ sơ được sửa. Hãy **lưu tệp Excel đã gửi Sở** làm bản chính thức; đừng xuất lại biểu năm cũ để thay thế.

### 15.1 Cách một lượt học được tính (quy tắc chung)
Mọi báo cáo dùng chung một danh sách "lượt" (một người học một lớp) nên không báo cáo nào lệch với báo cáo khác. Mỗi quy tắc dưới đây một câu:
- **Lượt**: một dòng "người × lớp"; biểu đếm số lượt chứ không đếm người duy nhất (một người học 3 lớp là 3 lượt); riêng số bác sĩ/điều dưỡng đã cử ở danh sách bồi dưỡng đếm người duy nhất.
- **Năm báo cáo**: lớp thuộc năm của **ngày bắt đầu**; lớp chưa có ngày bắt đầu không thuộc năm nào nên không vào biểu, chỉ hiện cảnh báo "lớp tạo trong năm chưa có ngày bắt đầu"; mặc định là năm hiện tại, chọn được từ 2000 đến 2100.
- **Phạm vi người**: gồm cả người đã nghỉ việc (họ vẫn học trong năm đó); không gồm lớp đã xóa và nhân sự đã xóa (đang ở Thùng rác).
- **Viên chức**: chỉ lượt của người có loại nhân viên được tính là viên chức mới vào biểu BNV; người lao động hợp đồng vẫn có mặt trong danh sách bồi dưỡng và thống kê theo lớp nhưng không vào biểu BNV.
- **Lãnh đạo, quản lý**: người có chức vụ hiện tại **có cấp bậc** (cấu hình ở danh mục Chức vụ, mục 13.2) được tính ở cột lãnh đạo, quản lý và không tính vào cột Hạng.
- **Hạng chức danh nghề nghiệp**: người không quản lý được xếp Hạng I–V theo chức danh nghề nghiệp hiện tại của họ, theo bảng hạng ở Cấu hình báo cáo; chức danh chưa có hạng thì lượt đó bị báo thiếu.
- **Tuổi**: bằng **năm báo cáo trừ năm sinh** (tức tuổi tại 31/12 của năm báo cáo), không phụ thuộc ngày bạn xuất biểu, nên xuất biểu 2026 vào năm 2027 vẫn ra đúng nhóm tuổi cũ; năm sinh không hợp lệ thì lượt bị báo thiếu.
- **Nhóm tuổi**: từ 30 trở xuống, 31–40, 41–50, 51–60, trên 60.
- **Nữ, dân tộc thiểu số**: lấy từ hồ sơ hiện tại; người chưa có dân tộc trong hồ sơ bị báo thiếu (khác với Excel cũ, xem 15.8).
- **Phạm vi học**: mỗi lớp phải ghi "Trong nước" hoặc "Nước ngoài"; lớp mới mặc định "Trong nước", lớp cũ để trống thì chỉ bị báo thiếu khi thuộc năm đang báo cáo.
- **Nhóm của loại hình**: mỗi loại hình đào tạo được xếp vào một dòng của biểu (Đào tạo, Lý luận chính trị, ANQP đối tượng 2–4 (đối tượng 1 không có loại hình nên không chọn được), theo tiêu chuẩn chức danh nghề nghiệp, theo vị trí việc làm); loại hình chưa xếp nhóm bị báo thiếu và không vào dòng nào.
- **Trình độ đào tạo** (lớp Đào tạo chuyên môn): lấy từ **Loại bằng** của lớp theo bậc ở Nguồn dữ liệu tiêu chí (mục 13.4): bậc 5 là "Tiến sĩ, CKII", bậc 4 là "Thạc sĩ, CKI", bậc 3 là "Đại học", thấp hơn là "Khác"; thiếu loại bằng hoặc loại bằng chưa có bậc thì báo thiếu.
- **Cấp lý luận chính trị**: theo bậc của Trình độ lý luận chính trị ở Nguồn dữ liệu tiêu chí: bậc 3 là cao cấp, bậc 2 là trung cấp, bậc 1 là sơ cấp; thiếu hoặc chưa có bậc 1–3 thì báo thiếu.
- **Nhóm vị trí việc làm** (lớp bồi dưỡng theo vị trí việc làm trong nước): theo chức danh nghề nghiệp của người học: chuyên ngành, dùng chung hoặc hỗ trợ phục vụ; chức danh chưa có nhóm thì báo thiếu.
- **Bồi dưỡng ở nước ngoài**: phải có Nội dung (một trong 8 nội dung của biểu) và Ngày kết thúc, vì nhóm thời gian được phần mềm tự tính.
- **Nhóm thời gian bồi dưỡng nước ngoài**: dưới 1 tháng nếu ngày kết thúc trước ngày bắt đầu cộng 1 tháng; trên 1 năm nếu sau ngày bắt đầu cộng 12 tháng; còn lại là từ 1 tháng đến 12 tháng.
- **Kinh phí**: "Kinh phí" là nguồn ngân sách nhà nước, "Kinh phí nguồn khác" nhập riêng, đều tính bằng đồng; biểu BNV ra **triệu đồng**, làm tròn 3 chữ số thập phân; để trống cả hai thì tính 0 và chỉ cảnh báo, không chặn.
- **Thuộc quy hoạch**: người có mục quy hoạch chưa xóa với năm kết thúc nhiệm kỳ từ **năm hiện tại** trở đi (giờ Việt Nam), dùng cho thống kê theo lớp.
- **Bác sĩ, điều dưỡng**: chức danh nghề nghiệp được đánh dấu "bác sĩ" hoặc "điều dưỡng" ở Cấu hình báo cáo (mặc định theo tên bắt đầu bằng "Bác sĩ"/"Điều dưỡng") dùng để đếm số người đã cử bồi dưỡng.
- **Người lao động**: lượt của người không phải viên chức chỉ bị kiểm tra phạm vi học và nhóm loại hình, không kiểm hạng, tuổi, dân tộc.

### 15.2 Cấu hình báo cáo (chỉ ADMIN sửa)
Cấu hình tạo sẵn khi nâng cấp hoặc cài mới (chưa lưu lần nào thì tự cập nhật theo danh mục hiện có); ADMIN chỉnh lại khi cần, mọi người xem được.
- **Loại hình → nhóm của biểu.** Mặc định: Đào tạo chuyên môn → Đào tạo; Lý luận chính trị → Lý luận chính trị; ANQP đối tượng 2, 3, 4 → dòng ANQP tương ứng; Bồi dưỡng theo tiêu chuẩn CDNN → dòng theo tiêu chuẩn chức danh nghề nghiệp; **Bồi dưỡng, Chứng chỉ quản lý, Chứng chỉ khác → Theo vị trí việc làm** (Chứng chỉ quản lý gộp chung dòng với Bồi dưỡng). Nâng cấp thêm 5 loại hình: Bồi dưỡng, ANQP đối tượng 2, ANQP đối tượng 3, ANQP đối tượng 4, Bồi dưỡng theo tiêu chuẩn CDNN (loại mới không liên kết hồ sơ; đã có mục cùng tên thì dùng mục đó). Không có loại "ANQP đối tượng 1" (dòng này của biểu luôn bằng 0, mục 15.4) và không xếp được loại hình vào nhóm "ANQP đối tượng 1": lưu cấu hình như vậy bị từ chối, còn cấu hình cũ đã lưu nhóm này được coi là loại hình chưa xếp nhóm (bị chặn ở Kiểm tra dữ liệu).
- **Chức danh nghề nghiệp → hạng (1–5), nhóm vị trí việc làm (chuyên ngành / dùng chung / hỗ trợ phục vụ), đánh dấu bác sĩ / điều dưỡng.** Điền sẵn theo tên ("… cao cấp" là hạng I, "… chính" là hạng II, "… hạng III" là hạng III, "Bác sĩ"/"Dược sĩ" là hạng III); chức danh không suy ra được thì để trống và bạn bổ sung. Trang sẽ liệt kê các chức danh chưa cấu hình.
- **Loại nhân viên tính là viên chức**: mặc định là "Viên chức"; loại khác (hợp đồng lao động…) là người lao động. Để trống thì biểu BNV được coi là chưa đủ cấu hình (không xuất chính thức được, mục 15.4).
- **Dân tộc đa số**: mặc định "Kinh"; mọi dân tộc khác là dân tộc thiểu số. Để trống cũng bị coi là chưa đủ cấu hình.
- **Tổng số bác sĩ, tổng số điều dưỡng của đơn vị**: bạn **nhập tay** (ví dụ 154 và 451) để in dòng "đã cử x/154 bác sĩ, đạt y%" ở danh sách bồi dưỡng; chưa nhập thì dòng này chỉ in số đã cử, không in tỷ lệ.
- Lưu cấu hình bị từ chối nếu người khác đã lưu trước (tải lại rồi sửa); USER không sửa được; khi cổng ghi đang đóng (đang sao lưu/nhập) thì thử lại sau. Mỗi lần lưu có ghi Nhật ký.

### 15.3 Kiểm tra thiếu dữ liệu
**Kiểm tra thiếu dữ liệu** cho từng năm liệt kê mọi lượt còn thiếu thông tin, nhóm theo lý do và có Mã CBVC để mở đúng hồ sơ/lớp sửa. Lý do **chặn** xuất biểu chính thức: thiếu phạm vi học; loại hình chưa xếp nhóm; viên chức không quản lý mà chức danh chưa có hạng; thiếu dân tộc hoặc ngày sinh không hợp lệ; lớp Đào tạo thiếu loại bằng hoặc loại bằng chưa có bậc; lớp Lý luận chính trị thiếu trình độ hoặc chưa có bậc 1–3; bồi dưỡng theo vị trí việc làm mà chức danh chưa có nhóm; bồi dưỡng nước ngoài thiếu nội dung hoặc ngày kết thúc. **Cảnh báo** (không chặn): chưa nhập kinh phí; lớp chưa có ngày bắt đầu. Sửa hồ sơ (ví dụ thêm dân tộc) thì lần kiểm tra sau lý do đó biến mất vì phần mềm đọc hồ sơ hiện tại.

### 15.4 Biểu BNV 0208b: xem trước, bản nháp, xuất chính thức
- **Xem trước luôn có số** kèm số lượt còn thiếu; **xuất chính thức bị chặn** khi còn lượt thiếu (báo "Còn N lượt thiếu thông tin — xem Kiểm tra dữ liệu"); bạn được xuất **"BẢN NHÁP"** (dòng đỏ ở đầu biểu, tên tệp có `-NHAP`) để xem thử, không gửi đi. Khi biểu đã đủ dữ liệu và đủ cấu hình thì chọn bản nháp vẫn ra tệp chính thức (không có `-NHAP`, sheet "Điều kiện" ghi "Chính thức").
- **Chưa đủ cấu hình** (chưa chọn loại nhân viên Viên chức hoặc dân tộc đa số ở mục 15.2): biểu có trạng thái chưa đủ, xuất chính thức báo "Chưa cấu hình loại nhân viên Viên chức / dân tộc đa số — vào Cấu hình báo cáo", Kiểm tra dữ liệu cũng nêu điều này; xem trước và bản nháp vẫn dùng được.
- Biểu có 12 cột (Tổng số, lãnh đạo quản lý, Hạng I–V, 5 nhóm tuổi) và 68 dòng; cột "Mã số" đánh 01 đến 68 theo thứ tự dòng. Mẫu khai báo dạng dữ liệu ở một tệp mã nguồn nên đổi mẫu của Bộ Nội vụ chỉ cần sửa một nơi.
- Phần mềm tự kiểm cân đối: Tổng số bằng lãnh đạo cộng các hạng, bằng tổng các nhóm tuổi; "Bồi dưỡng trong nước" bằng tổng các nhóm con; "Bồi dưỡng nước ngoài" bằng tổng 8 nội dung và bằng tổng 3 nhóm thời gian. Đủ dữ liệu và đủ cấu hình thì khớp; còn lượt thiếu (kể cả loại hình chưa xếp nhóm) có thể báo lệch, sửa dữ liệu rồi xem lại.
- Mỗi tệp xuất có dòng ghi chú "Thông tin nhân sự theo hồ sơ tại ngày xuất …; tuổi tính đến 31/12/năm" và sheet "Điều kiện" (năm, người xuất, ngày xuất). Tên đơn vị báo cáo, người lập bảng và Giám đốc để trống để bạn điền tay sau khi xuất.
- **Danh sách bồi dưỡng**, **danh sách đào tạo chuyên môn**, **thống kê theo lớp** xuất cùng cách, cùng chú thích; danh sách bồi dưỡng gồm cả người lao động và loại hình chưa xếp nhóm (như tệp Excel cũ), nhưng biểu BNV thì không.

### 15.5 Thêm lớp cho nhiều người và các trường mới của lớp
Mỗi lớp có thêm **Phạm vi học**, **Nội dung bồi dưỡng nước ngoài** (chỉ nhập khi học ở nước ngoài), **Kinh phí nguồn khác** và **Ghi chú**. Có thể thêm **một lớp cho tối đa 200 người** trong một lần; nếu một người bị lỗi thì **không tạo lớp nào** (tránh tạo dở dang).

### 15.6 Thống kê theo lớp
Mỗi dòng là một lớp (cùng tên lớp, không phân biệt hoa/thường và khoảng trắng thừa, cùng ngày bắt đầu); các cột đếm lượt theo nhóm người (xem 15.4 và quyết định 5 ở 15.9). Người vừa là lãnh đạo, quản lý vừa thuộc quy hoạch chỉ tính ở cột Quản lý; người lao động có chức vụ vẫn tính cả ở cột Người lao động nên "Tổng" của dòng có thể lớn hơn số lượt thật (cột "Số lượt" cho số thật, có cả trong tệp xuất; cột kinh phí viên chức chỉ gồm nguồn NSNN).

### 15.7 Nhập lại tệp Excel cũ (sheet NHAP TT)
Vào **Nhập Excel**, nhóm Đào tạo, bồi dưỡng, chọn "Đào tạo — tệp NHAP TT (Excel thống kê cũ)" rồi tải tệp lên (không cần biểu mẫu). Phần mềm:
- Đọc sheet "NHAP TT" (không có thì sheet đầu), tìm dòng tiêu đề trong 10 dòng đầu và nhận cột **theo tiêu đề** (tiêu đề lặp thì lấy lần xuất hiện đầu); bỏ qua các cột công thức như khoa phòng, tuổi; thiếu cột "Họ tên" hoặc "Tên lớp" thì từ chối và nêu cột thiếu.
- **Khớp người**: có cột "Mã CBVC" thì dùng mã (mã không tồn tại là lỗi); không có thì **bỏ hậu tố năm** cuối họ tên ("Họ Tên-1980", "Họ Tên - 1980") rồi so họ tên, bỏ phân biệt hoa/thường và khoảng trắng thừa, giữ dấu. Hậu tố **không** dùng làm năm sinh. Hai người trùng họ tên thì dòng đó **lỗi**, kèm danh sách Mã CBVC, và bạn thêm cột "Mã CBVC" để phân biệt; phần mềm không tự đoán.
- Loại hình khớp theo tên (kể cả "ANQP ĐT 2/3/4" và "CDNN"); "ANQP ĐT 1" không có trong danh mục nên là lỗi. Phạm vi để trống hoặc "Chưa xác định" thì để chưa có phạm vi (báo thiếu ở Kiểm tra dữ liệu). Cột nhóm thời gian nước ngoài bị bỏ qua (phần mềm tự tính), lệch với ngày thì có cảnh báo. Trình độ lớp Đào tạo chuyên môn khớp tên mục Loại bằng; để trống thì **gợi ý từ tên lớp** (nhãn "suy từ tên lớp" ở xem trước).
- Lớp thuộc 3 loại có liên kết hồ sơ (Đào tạo chuyên môn, Lý luận chính trị, Chứng chỉ quản lý) được nhập với **"Đã hoàn thành = Không"** vì tệp cũ thiếu Chuyên ngành/Loại bằng bắt buộc; kết quả kiểm tra nêu "N lớp cần xác nhận hoàn thành" và người dùng xác nhận sau ở form lớp.
- Như mọi lần nhập: còn dòng lỗi thì không dòng nào được ghi; dòng trùng (cùng người, loại hình, tên lớp, ngày bắt đầu) bị bỏ qua; sao lưu trước khi ghi và **tự hoàn tác** nếu lỗi giữa chừng (mục 8.8); tối đa 10.000 dòng; lịch sử nhập hiện "NHAP TT"; tệp lỗi tải lên lại được.

### 15.8 Khác biệt so với tệp Excel cũ
- Excel để **trống từng ô** khi thiếu dữ liệu; phần mềm luôn hiện số, kèm danh sách lượt thiếu, và chặn **xuất chính thức** (cho xuất bản nháp).
- Excel chỉ nhận dân tộc Hoa, Nùng là thiểu số, dân tộc khác báo "chưa xác định" và chặn biểu, ô dân tộc trống coi là Kinh; phần mềm coi **mọi dân tộc khác Kinh là thiểu số** và dân tộc trống là thiếu dữ liệu.
- Excel nhận là lãnh đạo, quản lý mọi chức vụ có chữ (trừ "Phụ trách", "Xử lý"); phần mềm chỉ tính chức vụ **có cấp bậc**.
- Excel tính nhóm thời gian bồi dưỡng nước ngoài **nhập tay**; phần mềm **tự tính** từ ngày bắt đầu/kết thúc.
- Excel chỉ tính quy hoạch theo bảng quy hoạch ngoài, không xét nhiệm kỳ; phần mềm chỉ tính nhiệm kỳ còn hiệu lực.
- Excel lấy năm báo cáo từ ngày mở tệp; phần mềm cho **chọn năm** và cho cùng kết quả dù xuất ngày nào.
- Danh sách bồi dưỡng của Excel không lọc năm và tiêu đề năm gõ cứng; phần mềm lọc theo năm báo cáo. Danh sách đào tạo chuyên môn của Excel nhập tay hoàn toàn; phần mềm tự sinh từ lớp.
- Excel không kiểm "dòng tổng bằng tổng dòng con"; phần mềm có thêm kiểm này (mục 15.4).
- Chi tiết từng dòng/cột của biểu: `docs/MAU-BNV-0208b.md` mục 11.

### 15.9 Quyết định đã chốt khi duyệt mẫu biểu (mỗi quyết định một câu)
1. **Mã số và đánh số**: sửa lỗi của Excel, đánh số thứ tự mục liên tục ("5. Kinh phí" thay cho "6."), điền cột "Mã số" 01, 02, … theo thứ tự dòng và bỏ khoảng trắng đôi ở nhãn.
2. **Đào tạo nước ngoài**: gộp "Tiến sĩ, CKII" và "Thạc sĩ, CKI" như đào tạo trong nước (Excel không gộp).
3. **ANQP**: dòng "ANQP đối tượng 1" vẫn có trong biểu nhưng luôn bằng 0; thêm loại hình ANQP đối tượng 2, 3, 4 để các dòng này có số.
4. **Dân tộc thiểu số**: mọi dân tộc khác "Kinh" là thiểu số; dân tộc trống là thiếu dữ liệu.
5. **Thống kê theo lớp (cột Quy hoạch)**: người đã tính ở cột Quản lý thì không tính lại ở cột Quy hoạch (quản lý ưu tiên hơn quy hoạch).
6. **Mẫu số "x/154 bác sĩ", "y/451 điều dưỡng"** ở danh sách bồi dưỡng là số **nhập tay** ở Cấu hình báo cáo, không tính tự động.

### 15.10 Bảy câu hỏi đã chốt khi lập kế hoạch (mỗi câu một câu giải thích)
- **Q1 – Thông tin người học lấy lúc nào?** Theo hồ sơ hiện tại tại lúc tạo báo cáo (tuổi tính đến 31/12 của năm báo cáo), không chụp lại vào lớp; vì thế nên lưu tệp đã gửi Sở.
- **Q2 – Biểu BNV khi còn lượt thiếu?** Xem trước luôn có số kèm danh sách thiếu, xuất chính thức bị chặn, xuất được bản nháp có dòng đỏ; kinh phí trống chỉ cảnh báo và tính 0.
- **Q3 – Xếp loại hình vào dòng biểu?** Có thêm các loại hình Bồi dưỡng, ANQP đối tượng 2/3/4 và Bồi dưỡng theo tiêu chuẩn CDNN; mỗi loại được xếp mặc định vào một dòng và ADMIN đổi được.
- **Q4 – Nhập NHAP TT khớp người thế nào?** Dùng cột Mã CBVC nếu có, nếu không thì họ tên sau khi bỏ hậu tố năm; trùng tên là lỗi liệt kê Mã CBVC, không tự đoán (mục 15.7).
- **Q5 – Nhóm thời gian bồi dưỡng nước ngoài?** Phần mềm tự tính từ ngày bắt đầu và kết thúc (dưới 1 tháng / từ 1 đến 12 tháng / trên 1 năm), thiếu ngày kết thúc thì báo thiếu.
- **Q6 – Thêm một lớp cho nhiều người?** Chọn tới 200 người, tạo mỗi người một lớp trong một lần; một người lỗi thì không tạo ai.
- **Q7 – Định nghĩa các nhóm người?** Viên chức, dân tộc đa số, bác sĩ/điều dưỡng cấu hình được ở Cấu hình báo cáo; "lãnh đạo, quản lý" là chức vụ có cấp bậc; dân tộc thiểu số là mọi dân tộc khác Kinh.
