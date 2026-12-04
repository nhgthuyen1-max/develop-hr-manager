import { normalize } from '../../lib/normalize';
import type { LookupType } from '../../modules/lookups/types';

/** Mã mục seed: chữ in hoa không dấu, chỉ chữ và số (dùng để nhập Excel). */
export function codeOf(name: string): string {
  return normalize(name).replace(/[^a-z0-9]+/g, '').toUpperCase().slice(0, 30);
}

const ETHNICITIES = [
  'Kinh', 'Tày', 'Thái', 'Hoa', 'Khmer', 'Mường', 'Nùng', 'Mông', 'Dao', 'Gia Rai', 'Ngái', 'Ê Đê', 'Ba Na', 'Xơ Đăng',
  'Sán Chay', 'Cơ Ho', 'Chăm', 'Sán Dìu', 'Hrê', 'Mnông', 'Ra Glai', 'Xtiêng', 'Bru - Vân Kiều', 'Thổ', 'Giáy', 'Cơ Tu',
  'Gié Triêng', 'Mạ', 'Khơ Mú', 'Co', 'Tà Ôi', 'Chơ Ro', 'Kháng', 'Xinh Mun', 'Hà Nhì', 'Chu Ru', 'Lào', 'La Chí', 'La Ha',
  'Phù Lá', 'La Hủ', 'Lự', 'Lô Lô', 'Chứt', 'Mảng', 'Pà Thẻn', 'Co Lao', 'Cống', 'Bố Y', 'Si La', 'Pu Péo', 'Brâu',
  'Ơ Đu', 'Rơ Măm',
];

const PROVINCES = [
  'Hà Nội', 'Hà Giang', 'Cao Bằng', 'Bắc Kạn', 'Tuyên Quang', 'Lào Cai', 'Điện Biên', 'Lai Châu', 'Sơn La', 'Yên Bái',
  'Hòa Bình', 'Thái Nguyên', 'Lạng Sơn', 'Quảng Ninh', 'Bắc Giang', 'Phú Thọ', 'Vĩnh Phúc', 'Bắc Ninh', 'Hải Dương',
  'Hải Phòng', 'Hưng Yên', 'Thái Bình', 'Hà Nam', 'Nam Định', 'Ninh Bình', 'Thanh Hóa', 'Nghệ An', 'Hà Tĩnh', 'Quảng Bình',
  'Quảng Trị', 'Thừa Thiên Huế', 'Đà Nẵng', 'Quảng Nam', 'Quảng Ngãi', 'Bình Định', 'Phú Yên', 'Khánh Hòa', 'Ninh Thuận',
  'Bình Thuận', 'Kon Tum', 'Gia Lai', 'Đắk Lắk', 'Đắk Nông', 'Lâm Đồng', 'Bình Phước', 'Tây Ninh', 'Bình Dương', 'Đồng Nai',
  'Bà Rịa - Vũng Tàu', 'TP. Hồ Chí Minh', 'Long An', 'Tiền Giang', 'Bến Tre', 'Trà Vinh', 'Vĩnh Long', 'Đồng Tháp', 'An Giang',
  'Kiên Giang', 'Cần Thơ', 'Hậu Giang', 'Sóc Trăng', 'Bạc Liêu', 'Cà Mau',
];

/** Cấp bậc mặc định của chức vụ seed (PLAN-QUY-HOACH Đ4; 1 = thấp nhất), theo mã mục POSITION. */
export const DEFAULT_POSITION_RANKS: Record<string, number> = {
  DIEUDUONGTRUONG: 1, KYTHUATVIENTRUONG: 1, PHOTRUONGKHOA: 2, PHOTRUONGPHONG: 2, TRUONGKHOA: 3, TRUONGPHONG: 3, PHOGIAMDOC: 4, GIAMDOC: 5,
};

/** Danh mục chung mặc định (PLAN A4) theo từng loại; ADMIN sửa/thêm được sau đó. */
export const LOOKUP_SEED: Record<LookupType, string[]> = {
  POSITION: ['Giám đốc', 'Phó giám đốc', 'Trưởng khoa', 'Phó trưởng khoa', 'Trưởng phòng', 'Phó trưởng phòng', 'Điều dưỡng trưởng', 'Kỹ thuật viên trưởng', 'Nhân viên', 'Không'],
  PROFESSIONAL_TITLE: [
    'Bác sĩ cao cấp', 'Bác sĩ chính', 'Bác sĩ', 'Dược sĩ cao cấp', 'Dược sĩ chính', 'Dược sĩ', 'Điều dưỡng hạng II', 'Điều dưỡng hạng III',
    'Điều dưỡng hạng IV', 'Kỹ thuật y hạng II', 'Kỹ thuật y hạng III', 'Kỹ thuật y hạng IV', 'Chuyên viên', 'Kế toán viên', 'Kỹ sư',
  ],
  EMPLOYEE_TYPE: ['Viên chức', 'Hợp đồng lao động', 'Hợp đồng 111', 'Thử việc', 'Cộng tác viên'],
  LABOR_TYPE: ['Biên chế', 'Hợp đồng không xác định thời hạn', 'Hợp đồng xác định thời hạn', 'Thời vụ'],
  MAIN_JOB: ['Khám chữa bệnh', 'Điều dưỡng', 'Kỹ thuật cận lâm sàng', 'Dược', 'Hành chính', 'Tài chính - Kế toán', 'Kỹ thuật - Hậu cần', 'Quản lý'],
  ETHNICITY: ETHNICITIES,
  NATIONALITY: [
    'Việt Nam', 'Lào', 'Campuchia', 'Trung Quốc', 'Thái Lan', 'Nhật Bản', 'Hàn Quốc', 'Singapore', 'Malaysia', 'Indonesia',
    'Philippines', 'Ấn Độ', 'Nga', 'Pháp', 'Đức', 'Anh', 'Mỹ', 'Canada', 'Úc', 'New Zealand',
  ],
  RELIGION: ['Không', 'Phật giáo', 'Công giáo', 'Tin lành', 'Cao Đài', 'Hòa Hảo', 'Hồi giáo', 'Bà La Môn', 'Tứ Ân Hiếu Nghĩa', 'Khác'],
  ISSUE_PLACE: PROVINCES.map((p) => `Công an ${p}`).concat('Cục Cảnh sát QLHC về TTXH'),
  MARITAL_STATUS: ['Độc thân', 'Đã kết hôn', 'Ly hôn', 'Góa'],
  EDUCATION_LEVEL: ['12/12', '10/10', '9/12', '7/10', 'Khác'],
  MEDICAL_SPECIALTY_TYPE: ['Lâm sàng', 'Cận lâm sàng', 'Y học dự phòng', 'Dược', 'Điều dưỡng - Hộ sinh', 'Quản lý - Hành chính'],
  SPECIALTY_GROUP: ['Nội', 'Ngoại', 'Sản', 'Nhi', 'Truyền nhiễm', 'Chẩn đoán hình ảnh', 'Xét nghiệm', 'Dược lâm sàng', 'Răng Hàm Mặt', 'Y học cổ truyền'],
  STATE_MGMT_GROUP: ['Chưa qua bồi dưỡng', 'Chuyên viên', 'Chuyên viên chính', 'Chuyên viên cao cấp'],
  LEADERSHIP_GROUP: ['Lãnh đạo cấp cao', 'Lãnh đạo cấp trung', 'Lãnh đạo cấp cơ sở', 'Không giữ chức vụ lãnh đạo'],
};
