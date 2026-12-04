import { FIELD_KEY_PATTERN } from '../../modules/functions/slug';
import type { LookupType } from '../../modules/lookups/types';
import { codeOf } from './lookups-data';

type Item = string | [code: string, name: string];

export interface FieldSpec {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'catalog' | 'checkbox' | 'file' | 'lookup';
  required?: boolean;
  filterable?: boolean;
  /** Mặc định: 4 trường đầu hiện ở bảng; đặt tường minh để ghi đè. */
  showInList?: boolean;
  /** Tên danh mục riêng (khớp `catalogs[].name`) cho trường kiểu danh mục. */
  catalog?: string;
  /** Loại danh mục chung cho trường kiểu `lookup`. */
  lookup?: LookupType;
  options?: Record<string, unknown>;
}

export interface FunctionSpec {
  code: string;
  name: string;
  description: string;
  catalogs: { name: string; items: Item[] }[];
  fields: FieldSpec[];
}

const cat = (key: string, label: string, catalog: string, extra: Partial<FieldSpec> = {}): FieldSpec => ({ key, label, type: 'catalog', catalog, ...extra });
const lookup = (key: string, label: string, lookupType: LookupType, extra: Partial<FieldSpec> = {}): FieldSpec => ({ key, label, type: 'lookup', lookup: lookupType, ...extra });
const text = (key: string, label: string, extra: Partial<FieldSpec> = {}): FieldSpec => ({ key, label, type: 'text', ...extra });
const date = (key: string, label: string, extra: Partial<FieldSpec> = {}): FieldSpec => ({ key, label, type: 'date', ...extra });
const int = (key: string, label: string, options: Record<string, unknown>, extra: Partial<FieldSpec> = {}): FieldSpec =>
  ({ key, label, type: 'number', options: { integer: true, ...options }, ...extra });

/** 9 chức năng mặc định (PLAN 5.5). Mã mục danh mục là chữ in hoa không dấu. */
export const DEFAULT_FUNCTIONS: FunctionSpec[] = [
  {
    code: 'trinh_do_chuyen_mon', name: 'Trình độ chuyên môn', description: 'Bằng cấp, chứng chỉ chuyên môn',
    catalogs: [
      { name: 'Loại bằng', items: [['TS', 'Tiến sĩ'], ['CKII', 'Chuyên khoa II'], ['THS', 'Thạc sĩ'], ['CKI', 'Chuyên khoa I'], ['DAIHOC', 'Đại học'], ['CAODANG', 'Cao đẳng'], ['TRUNGCAP', 'Trung cấp'], ['CHUNGCHI', 'Chứng chỉ']] },
      { name: 'Hình thức đào tạo', items: ['Chính quy', 'Liên thông', 'Vừa làm vừa học', 'Từ xa', 'Đào tạo nước ngoài'] },
    ],
    fields: [
      cat('loai_bang', 'Loại bằng', 'Loại bằng', { required: true, filterable: true }),
      text('chuyen_nganh', 'Chuyên ngành', { required: true, filterable: true }),
      text('noi_dao_tao', 'Nơi đào tạo'),
      cat('hinh_thuc', 'Hình thức', 'Hình thức đào tạo'),
      int('nam_tot_nghiep', 'Năm tốt nghiệp', { min: 1950, max: 2100 }),
      text('xep_loai', 'Xếp loại'),
      text('so_van_bang', 'Số văn bằng'),
      date('ngay_cap', 'Ngày cấp'),
    ],
  },
  {
    code: 'qua_trinh_cong_tac', name: 'Quá trình công tác', description: 'Các giai đoạn công tác',
    catalogs: [{ name: 'Loại quá trình', items: ['Tuyển dụng', 'Điều động', 'Bổ nhiệm', 'Biệt phái', 'Luân chuyển', 'Nghỉ việc', 'Chuyển công tác'] }],
    fields: [
      cat('loai', 'Loại', 'Loại quá trình', { required: true, filterable: true }),
      date('tu_ngay', 'Từ ngày', { required: true }),
      date('den_ngay', 'Đến ngày'),
      text('noi_cong_tac', 'Nơi công tác', { required: true }),
      lookup('chuc_vu', 'Chức vụ', 'POSITION', { required: true, showInList: true }),
      lookup('chuc_danh', 'Chức danh', 'PROFESSIONAL_TITLE', { showInList: true }),
      text('so_qd', 'Số QĐ'),
      date('ngay_qd', 'Ngày QĐ'),
    ],
  },
  {
    code: 'khen_thuong', name: 'Khen thưởng', description: 'Hình thức khen thưởng',
    catalogs: [
      { name: 'Hình thức khen thưởng', items: ['Giấy khen', 'Bằng khen', 'Chiến sĩ thi đua cơ sở', 'Chiến sĩ thi đua cấp tỉnh', 'Lao động tiên tiến', 'Huân chương', 'Danh hiệu Thầy thuốc ưu tú'] },
      { name: 'Cấp khen', items: ['Cơ sở', 'Bộ/Ngành', 'Tỉnh/Thành phố', 'Nhà nước'] },
    ],
    fields: [
      cat('hinh_thuc', 'Hình thức', 'Hình thức khen thưởng', { required: true, filterable: true }),
      cat('cap', 'Cấp', 'Cấp khen'),
      date('ngay', 'Ngày', { required: true, filterable: true }),
      text('so_qd', 'Số QĐ'),
      text('noi_dung', 'Nội dung', { required: true, options: { multiline: true } }),
    ],
  },
  {
    code: 'ky_luat', name: 'Kỷ luật', description: 'Hình thức kỷ luật',
    catalogs: [{ name: 'Hình thức kỷ luật', items: ['Khiển trách', 'Cảnh cáo', 'Hạ bậc lương', 'Giáng chức', 'Cách chức', 'Buộc thôi việc'] }],
    fields: [
      cat('hinh_thuc', 'Hình thức', 'Hình thức kỷ luật', { required: true, filterable: true }),
      date('ngay', 'Ngày', { required: true, filterable: true }),
      text('so_qd', 'Số QĐ'),
      text('ly_do', 'Lý do', { required: true, options: { multiline: true } }),
      date('ngay_het_hieu_luc', 'Ngày hết hiệu lực'),
    ],
  },
  {
    code: 'tai_san', name: 'Tài sản', description: 'Kê khai tài sản',
    catalogs: [{ name: 'Loại tài sản', items: ['Nhà ở', 'Đất đai', 'Ô tô', 'Tài khoản ngân hàng', 'Chứng khoán', 'Vàng, kim loại quý', 'Khác'] }],
    fields: [
      cat('loai', 'Loại', 'Loại tài sản', { required: true, filterable: true }),
      text('mo_ta', 'Mô tả', { required: true, options: { multiline: true } }),
      int('gia_tri', 'Giá trị (VND)', { min: 0 }),
      date('ngay_ke_khai', 'Ngày kê khai'),
    ],
  },
  {
    code: 'thu_nhap', name: 'Thu nhập', description: 'Kê khai thu nhập hằng năm',
    catalogs: [{ name: 'Loại thu nhập', items: ['Lương', 'Phụ cấp', 'Thưởng', 'Thu nhập khác'] }],
    fields: [
      cat('loai', 'Loại', 'Loại thu nhập', { required: true }),
      int('nam', 'Năm', { min: 1990, max: 2100 }, { required: true, filterable: true }),
      int('so_tien', 'Số tiền (VND)', { min: 0 }, { required: true }),
      text('nguon', 'Nguồn'),
    ],
  },
  {
    code: 'gia_dinh', name: 'Gia đình', description: 'Quan hệ gia đình',
    catalogs: [{ name: 'Quan hệ', items: ['Cha', 'Mẹ', 'Vợ', 'Chồng', 'Con', 'Anh', 'Chị', 'Em', 'Khác'] }],
    fields: [
      cat('quan_he', 'Quan hệ', 'Quan hệ', { required: true, filterable: true }),
      text('ho_ten', 'Họ tên', { required: true }),
      int('nam_sinh', 'Năm sinh', { min: 1900, max: 2100 }),
      text('nghe_nghiep', 'Nghề nghiệp'),
      text('dia_chi', 'Địa chỉ'),
      { key: 'nguoi_phu_thuoc', label: 'Người phụ thuộc', type: 'checkbox', filterable: true },
    ],
  },
  {
    code: 'dang_doan', name: 'Đảng/Đoàn', description: 'Đảng, Đoàn, Công đoàn',
    catalogs: [{ name: 'Loại', items: ['Vào Đảng', 'Đảng chính thức', 'Đoàn viên', 'Công đoàn'] }],
    fields: [
      cat('loai', 'Loại', 'Loại', { required: true, filterable: true }),
      date('ngay', 'Ngày', { required: true }),
      text('noi', 'Nơi'),
      text('so_the', 'Số thẻ'),
      text('chuc_vu', 'Chức vụ'),
    ],
  },
  {
    code: 'tap_tin_dinh_kem', name: 'Tập tin đính kèm', description: 'Tài liệu scan, văn bản đính kèm hồ sơ',
    catalogs: [{ name: 'Loại tài liệu', items: ['Sơ yếu lý lịch', 'Bằng cấp', 'Quyết định', 'Hợp đồng', 'Giấy tờ khác'] }],
    fields: [
      cat('loai_tai_lieu', 'Loại tài liệu', 'Loại tài liệu', { required: true, filterable: true }),
      { key: 'tep', label: 'Tệp', type: 'file', required: true },
      text('mo_ta', 'Mô tả'),
    ],
  },
];

/** Mã + tên của một mục (chuỗi trần → mã suy ra từ tên). */
/** 2 chức năng Quy hoạch (PLAN-QUY-HOACH mục 2): thêm cho DB cũ ở migration `005_planning`, cho cài mới ở seed cơ bản. */
export const PLANNING_FUNCTIONS: FunctionSpec[] = [
  {
    code: 'ly_luan_chinh_tri', name: 'Lý luận chính trị', description: 'Trình độ lý luận chính trị',
    catalogs: [{ name: 'Trình độ LLCT', items: [['SO_CAP', 'Sơ cấp'], ['TRUNG_CAP', 'Trung cấp'], ['CAO_CAP', 'Cao cấp'], ['CU_NHAN', 'Cử nhân']] }],
    fields: [
      cat('trinh_do', 'Trình độ', 'Trình độ LLCT', { required: true, filterable: true }),
      text('noi_dao_tao', 'Nơi đào tạo'),
      int('nam_tot_nghiep', 'Năm tốt nghiệp', { min: 1950, max: 2100 }),
      text('so_van_bang', 'Số văn bằng'),
      { key: 'tep', label: 'Tệp', type: 'file' },
    ],
  },
  {
    code: 'chung_chi_boi_duong', name: 'Chứng chỉ bồi dưỡng', description: 'Chứng chỉ quản lý, bồi dưỡng',
    catalogs: [{
      name: 'Loại chứng chỉ',
      items: [['QLNN_CV', 'QLNN ngạch chuyên viên'], ['QLNN_CVC', 'QLNN ngạch chuyên viên chính'], ['QL_BENHVIEN', 'Quản lý bệnh viện'], ['BDLD_PHONG', 'Bồi dưỡng lãnh đạo cấp phòng'], ['KHAC', 'Khác']],
    }],
    fields: [
      cat('loai_chung_chi', 'Loại chứng chỉ', 'Loại chứng chỉ', { required: true, filterable: true }),
      text('noi_cap', 'Nơi cấp'),
      date('ngay_cap', 'Ngày cấp'),
      text('so_chung_chi', 'Số chứng chỉ'),
      { key: 'tep', label: 'Tệp', type: 'file' },
    ],
  },
];

export const itemOf = (item: Item): { code: string; name: string } =>
  typeof item === 'string' ? { code: codeOf(item), name: item } : { code: item[0], name: item[1] };

// Kiểm tra định nghĩa lúc nạp module: lỗi gõ khóa/danh mục lộ ngay thay vì làm hỏng seed giữa chừng.
for (const spec of [...DEFAULT_FUNCTIONS, ...PLANNING_FUNCTIONS]) {
  const catalogNames = new Set(spec.catalogs.map((c) => c.name));
  for (const field of spec.fields) {
    if (!FIELD_KEY_PATTERN.test(field.key)) throw new Error(`Khóa trường seed không hợp lệ: ${spec.code}.${field.key}`);
    if (field.type === 'catalog' && !catalogNames.has(field.catalog ?? '')) throw new Error(`Danh mục seed không tồn tại: ${spec.code}.${field.key}`);
  }
}
