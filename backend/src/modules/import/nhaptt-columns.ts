import { AppError } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import { FOREIGN_CONTENT_LABELS } from '../training-reports/bnv-0208b';
import { FOREIGN_CONTENTS, type ForeignContent } from '../training-reports/constants';
import { CLASS_NAME_MAX, COST_MAX, NOTE_MAX, SCHOOL_NAME_MAX } from '../training/validation';
import { definitionHash } from './columns';
import type { ImportColumn } from './columns';

/** Mã "loại hình nhập" của tệp Excel thống kê cũ: đi vào `trainingType` của API và `import_jobs.training_type`. */
export const NHAP_TT_CODE = 'NHAP_TT';
/** Tên hiển thị (tên sheet nhập liệu của tệp Excel gốc). */
export const NHAP_TT_NAME = 'NHAP TT';
/** Dòng tiêu đề được tìm trong số dòng đầu này (tệp gốc có thể chèn dòng tiêu đề phía trên). */
export const HEADER_SCAN_ROWS = 10;
export const NAME_MAX = 200;

/** Khóa cột của tệp NHAP TT; trùng khóa API của lớp đào tạo (trừ `staffCode`, `fullName`, `typeName`, `degree`, `foreignDuration`). */
export const NT = {
  staffCode: 'staffCode', fullName: 'fullName', className: 'className', startDate: 'startDate', endDate: 'endDate',
  schoolName: 'schoolName', cost: 'cost', dossierDate: 'dossierDate', note: 'note', typeName: 'typeName',
  scope: 'scope', degree: 'degree', foreignContent: 'foreignContent', foreignDuration: 'foreignDuration', costOther: 'costOther',
} as const;

interface NhapTtColumn extends ImportColumn {
  /** Tiêu đề chấp nhận (đã chuẩn hóa: không dấu, chữ thường); tiêu đề của tệp Excel gốc luôn có mặt. */
  synonyms: string[];
}

/**
 * Cột nhập tay của sheet NHAP TT (xem `docs/MAU-BNV-0208b.md` mục 3). Nhận cột theo tiêu đề, không theo vị trí; tiêu đề lặp
 * (Giới tính ở O và T, TÊN LỚP ở G và AE…) lấy lần xuất hiện đầu tiên. Cột công thức (khoa phòng, tuổi…) không có trong danh sách nên bị bỏ qua.
 */
const COLUMNS: NhapTtColumn[] = [
  { key: NT.staffCode, label: 'Mã CBVC', kind: 'text', required: false, textFormat: true, maxLength: 20, synonyms: ['ma cbvc', 'ma so cbvc', 'ma can bo', 'ma nhan vien'] },
  { key: NT.fullName, label: 'Họ tên', kind: 'text', required: true, maxLength: NAME_MAX, synonyms: ['ho va ten', 'ho ten'] },
  { key: NT.className, label: 'Tên lớp', kind: 'text', required: true, maxLength: CLASS_NAME_MAX, synonyms: ['ten lop', 'ten lop dao tao', 'lop dao tao'] },
  { key: NT.startDate, label: 'Ngày bắt đầu', kind: 'date', required: false, synonyms: ['ngay bat dau', 'ngay bd'] },
  { key: NT.endDate, label: 'Ngày kết thúc', kind: 'date', required: false, synonyms: ['ngay ket thuc', 'ngay kt'] },
  { key: NT.schoolName, label: 'Tên trường', kind: 'text', required: false, maxLength: SCHOOL_NAME_MAX, synonyms: ['ten truong', 'don vi to chuc', 'noi dao tao'] },
  {
    key: NT.cost, label: 'Kinh phí', kind: 'number', required: false, integer: true, min: 0, max: COST_MAX,
    synonyms: ['kinh phi', 'kinh phi nsnn (dong)', 'kinh phi nsnn', 'kinh phi (vnd)'],
  },
  { key: NT.dossierDate, label: 'Ngày làm HS cử ĐT, BD', kind: 'date', required: false, synonyms: ['ngay lam hs cu dt, bd', 'ngay lam hs cu dt', 'ngay lam hs cu di hoc', 'ngay lam ho so cu di hoc'] },
  { key: NT.note, label: 'Ghi chú', kind: 'text', required: false, maxLength: NOTE_MAX, synonyms: ['ghi chu'] },
  { key: NT.typeName, label: 'Loại hình', kind: 'text', required: false, maxLength: 100, synonyms: ['loai hinh'] },
  { key: NT.scope, label: 'Phạm vi học', kind: 'text', required: false, maxLength: 50, synonyms: ['pham vi hoc', 'pham vi'] },
  { key: NT.degree, label: 'Trình độ đào tạo', kind: 'text', required: false, maxLength: 100, synonyms: ['trinh do dao tao', 'trinh do'] },
  { key: NT.foreignContent, label: 'Nội dung BD nước ngoài', kind: 'text', required: false, maxLength: 100, synonyms: ['noi dung bd nuoc ngoai', 'noi dung boi duong nuoc ngoai'] },
  {
    key: NT.foreignDuration, label: 'Nhóm thời gian BD nước ngoài', kind: 'text', required: false, maxLength: 100,
    synonyms: ['nhom thoi gian bd nuoc ngoai', 'nhom thoi gian boi duong nuoc ngoai'],
  },
  {
    key: NT.costOther, label: 'Kinh phí nguồn khác (đồng)', kind: 'number', required: false, integer: true, min: 0, max: COST_MAX,
    synonyms: ['kinh phi nguon khac (dong)', 'kinh phi nguon khac', 'kinh phi khac'],
  },
];

/** Cột (không kèm đồng nghĩa) dùng cho tệp lỗi và băm định nghĩa. */
export const NHAP_TT_COLUMNS: ImportColumn[] = COLUMNS.map((c) => {
  const column: ImportColumn & { synonyms?: string[] } = { ...c };
  delete column.synonyms;
  return column;
});
export const NHAP_TT_DEFINITION_HASH = definitionHash(NHAP_TT_COLUMNS);

const KEY_OF_TITLE = new Map<string, string>(COLUMNS.flatMap((c) => [...c.synonyms, normalize(c.label)].map((title) => [title, c.key] as const)));

/** Khóa cột ứng với một tiêu đề (bỏ dấu " *" cuối, không phân biệt hoa/thường, dấu, xuống dòng); không nhận ra → null. */
export function keyOfTitle(title: string): string | null {
  return KEY_OF_TITLE.get(normalize(title.replace(/\s*\*\s*$/, ''))) ?? null;
}

/** Loại hình của Excel gốc không trùng tên với mục danh mục: tên viết tắt → mã mục. */
export const TYPE_ALIASES: Record<string, string> = {
  'anqp dt 2': 'ANQP_DT2', 'anqp dt 3': 'ANQP_DT3', 'anqp dt 4': 'ANQP_DT4', cdnn: 'BD_CDNN',
};

/** Phạm vi học: "Trong nước" / "Nước ngoài"; "Chưa xác định" (lựa chọn của Excel) và ô trống = chưa có. */
export const SCOPE_BY_TEXT: Record<string, 'DOMESTIC' | 'FOREIGN' | null> = {
  'trong nuoc': 'DOMESTIC', 'nuoc ngoai': 'FOREIGN', 'chua xac dinh': null,
};

/** Nội dung bồi dưỡng nước ngoài: nhãn của biểu (cũng là danh sách chọn của Excel) hoặc mã. */
export const FOREIGN_CONTENT_BY_TEXT: Map<string, ForeignContent> = new Map(
  FOREIGN_CONTENTS.flatMap((code) => [[normalize(FOREIGN_CONTENT_LABELS[code]), code], [normalize(code), code]] as const),
);

/** Nhóm thời gian nước ngoài trong tệp (không dùng để tính; chỉ so với giá trị tự tính — Q5). */
export const DURATION_BY_TEXT: Record<string, 'UNDER_1_MONTH' | 'FROM_1_TO_12_MONTHS' | 'OVER_1_YEAR'> = {
  'duoi 1 thang': 'UNDER_1_MONTH', 'tu 1 thang den 12 thang': 'FROM_1_TO_12_MONTHS', 'tren 1 nam': 'OVER_1_YEAR',
};
export const DURATION_LABEL = { UNDER_1_MONTH: 'Dưới 1 tháng', FROM_1_TO_12_MONTHS: 'Từ 1 tháng đến 12 tháng', OVER_1_YEAR: 'Trên 1 năm' } as const;

/** Trình độ đào tạo: nhóm tên gọi tương đương (đã chuẩn hóa) để khớp với tên/mã mục Loại bằng; thứ tự = thứ tự tìm của Excel. */
export const DEGREE_GROUPS: { keys: string[]; inClassName: RegExp }[] = [
  { keys: ['tien si', 'ts'], inClassName: /tien si/ },
  { keys: ['ckii', 'chuyen khoa ii', 'chuyen khoa 2', 'ck ii', 'ck2'], inClassName: /\bckii\b|chuyen khoa ii\b/ },
  { keys: ['thac si', 'ths'], inClassName: /thac si/ },
  { keys: ['cki', 'chuyen khoa i', 'chuyen khoa 1', 'ck i', 'ck1'], inClassName: /\bcki\b|chuyen khoa i\b/ },
  { keys: ['dai hoc', 'cu nhan', 'dh'], inClassName: /cu nhan/ },
];

/** Thiếu cột bắt buộc ("Họ tên", "Tên lớp") → 400 `TEMPLATE_MISMATCH` nêu cột thiếu. */
export function assertNhapTtColumns(presentKeys: Iterable<string>): void {
  const present = new Set(presentKeys);
  const missing = NHAP_TT_COLUMNS.filter((c) => c.required && !present.has(c.key)).map((c) => c.label);
  if (missing.length > 0) {
    throw new AppError(400, 'TEMPLATE_MISMATCH', `Tệp không đúng biểu NHAP TT: thiếu cột ${missing.map((m) => `"${m}"`).join(', ')}`, { columns: missing });
  }
}
