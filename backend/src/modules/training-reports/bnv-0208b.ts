import { FOREIGN_CONTENTS, type ForeignContent } from './constants';
import type { Fact } from './facts';

/**
 * Khai báo dạng dữ liệu của biểu 0208b.N.CBCCVC (TT 18/2025/TT-BNV): 12 cột số liệu và các dòng.
 * Nhãn chép từ `docs/MAU-BNV-0208b.md` mục 1–2, đã áp dụng quyết định mục 10: đánh số lại liên tục ("5. Kinh phí"),
 * khoảng trắng đôi ở nhãn ANQP đối tượng 3, 4 và nguồn ngân sách nhà nước đổi thành một, cột "Mã số" đánh 01.. theo thứ tự dòng,
 * đào tạo nước ngoài gộp "Tiến sĩ, CKII" và "Thạc sĩ, CKI" như trong nước. Muốn đổi mẫu chỉ sửa tệp này.
 */

export interface BnvColumn {
  /** Mã cột in ở dòng 11 của biểu (A, B, C, 1, 4, 6, 8, 9, 10, 11–15). */
  code: string;
  /** Tiêu đề cột (dòng 10; cột C là "Tổng số"). */
  label: string;
  /** Lượt có được tính vào cột này không (cột "Tổng số" nhận mọi lượt của dòng). */
  where: (f: Fact) => boolean;
}

/** Tiêu đề cột không phải số liệu: A "Nội dung", B "Mã số" và các nhóm gộp dòng 8–9. */
export const COLUMN_HEADERS = {
  content: 'Nội dung',
  codeColumn: 'Mã số',
  total: 'Tổng số',
  detail: 'Trong đó',
  leader: 'Viên chức giữ vị trí việc làm lãnh đạo, quản lý',
  nonLeader: 'Viên chức không giữ vị trí việc làm lãnh đạo, quản lý',
  ageGroup: 'Chia theo nhóm tuổi',
} as const;

const nonLeaderRank = (rank: number) => (f: Fact): boolean => !f.isManager && f.rank === rank;

/** 12 cột số liệu: Tổng số; lãnh đạo, quản lý; Hạng I–V (chỉ người không quản lý); 5 nhóm tuổi (tại 31/12 của năm báo cáo). */
export const COLUMNS: readonly BnvColumn[] = [
  { code: 'C', label: 'Tổng số', where: () => true },
  { code: '1', label: 'Viên chức giữ vị trí việc làm lãnh đạo, quản lý', where: (f) => f.isManager },
  { code: '4', label: 'Hạng I', where: nonLeaderRank(1) },
  { code: '6', label: 'Hạng II', where: nonLeaderRank(2) },
  { code: '8', label: 'Hạng III', where: nonLeaderRank(3) },
  { code: '9', label: 'Hạng IV', where: nonLeaderRank(4) },
  { code: '10', label: 'Hạng V', where: nonLeaderRank(5) },
  { code: '11', label: 'Từ 30 trở xuống', where: (f) => f.ageGroup === 'LE_30' },
  { code: '12', label: 'Từ 31 đến 40', where: (f) => f.ageGroup === 'FROM_31_TO_40' },
  { code: '13', label: 'Từ 41 đến 50', where: (f) => f.ageGroup === 'FROM_41_TO_50' },
  { code: '14', label: 'Từ 51 đến 60', where: (f) => f.ageGroup === 'FROM_51_TO_60' },
  { code: '15', label: 'Trên 60 tuổi', where: (f) => f.ageGroup === 'OVER_60' },
];

/** Cách tính một dòng: tiêu đề (không số), đếm lượt, cộng kinh phí (đồng, đổi ra triệu khi xuất) hoặc cộng các dòng khác. */
export type BnvMeasure = 'none' | 'count' | 'costNsnn' | 'costOther' | 'costTotal' | 'sum';

export interface BnvRowDef {
  /** Khóa nội bộ, ổn định (dùng cho `sumOf` và kiểm cân đối). */
  key: string;
  /** Mã số in ở cột B: 01, 02, … theo thứ tự dòng (quyết định 10.1). */
  code: string;
  label: string;
  /** 0 = nhóm A/B; 1 = I/II; 2 = mục 1., 2., 3.; 3 = dòng gạch đầu dòng. */
  indent: 0 | 1 | 2 | 3;
  measure: BnvMeasure;
  /** Lượt viên chức thuộc dòng (chỉ với `count` và `cost*`). */
  where?: (f: Fact) => boolean;
  /** Dòng `sum`: khóa các dòng con được cộng từng cột. */
  sumOf?: readonly string[];
}

type RowSpec = Omit<BnvRowDef, 'code'>;

const all = (...preds: ((f: Fact) => boolean)[]) => (f: Fact): boolean => preds.every((p) => p(f));
const civil = (f: Fact): boolean => f.isCivilServant;
const isTraining = (f: Fact): boolean => f.group === 'DT';
const isCourse = (f: Fact): boolean => f.group !== 'DT' && f.group !== 'NONE';
const domestic = (f: Fact): boolean => f.scope === 'DOMESTIC';
const foreign = (f: Fact): boolean => f.scope === 'FOREIGN';

const header = (key: string, label: string, indent: RowSpec['indent']): RowSpec => ({ key, label, indent, measure: 'none' });
const count = (key: string, label: string, indent: RowSpec['indent'], where: RowSpec['where']): RowSpec => ({ key, label, indent, measure: 'count', where });
const sum = (key: string, label: string, indent: RowSpec['indent'], sumOf: readonly string[]): RowSpec => ({ key, label, indent, measure: 'sum', sumOf });
const cost = (key: string, label: string, measure: BnvMeasure, where: RowSpec['where']): RowSpec => ({ key, label, indent: 3, measure, where });

/** Nhãn 8 nội dung bồi dưỡng ở nước ngoài (cũng là danh sách chọn của Excel — dùng khi nhập tệp NHAP TT). */
export const FOREIGN_CONTENT_LABELS: Record<ForeignContent, string> = {
  QL_KTXH: 'Quản lý, điều hành chương trình KT - XH',
  QL_HCC: 'Quản lý hành chính công',
  QLNN_CHUYEN_NGANH: 'Quản lý nhà nước, chuyên ngành, lĩnh vực',
  PT_NGUON_NHAN_LUC: 'Xây dựng và phát triển nguồn nhân lực',
  QL_NSNN: 'Quản lý ngân sách nhà nước',
  PHUONG_PHAP_GIANG_DAY: 'Phương pháp giảng dạy',
  NGOAI_NGU: 'Ngoại ngữ',
  KHAC: 'Nội dung khác',
};

/** Phần "Đào tạo viên chức" của một phạm vi (trong nước hoặc nước ngoài): 12 dòng giống nhau về cấu trúc. */
function trainingRows(prefix: 'tn' | 'nn', scopeOk: (f: Fact) => boolean): RowSpec[] {
  const base = all(civil, isTraining, scopeOk);
  const key = (name: string): string => `dt_${prefix}_${name}`;
  const tail: RowSpec[] = [
    header(key('trong_do'), '1. Trong đó:', 2),
    count(key('dan_toc'), '- Người dân tộc thiểu số', 3, all(base, (f) => f.minority === true)),
    count(key('nu'), '- Nữ', 3, all(base, (f) => f.female)),
    header(key('sdh'), '2. Đào tạo sau đại học', 2),
    count(key('ts'), '- Tiến sĩ, CKII', 3, all(base, (f) => f.level === 'TS_CKII')),
    count(key('ths'), '- Thạc sĩ, CKI', 3, all(base, (f) => f.level === 'THS_CKI')),
    header(key('kinh_phi'), '3. Kinh phí (Triệu đồng)', 2),
    cost(key('kp_tong'), 'Tổng số:', 'costTotal', base),
    ...(prefix === 'nn' ? [header(key('kp_trong_do'), 'Trong đó:', 3)] : []),
    cost(key('kp_nsnn'), '- Nguồn NSNN', 'costNsnn', base),
    cost(key('kp_khac'), '- Nguồn khác', 'costOther', base),
  ];
  return prefix === 'tn'
    ? [count('dt_tn', 'I. Đào tạo trong nước', 1, base), sum('dt_tn_tong', 'Tổng số:', 3, ['dt_tn']), ...tail]
    : [count('dt_nn', 'II. Đào tạo ở nước ngoài', 1, base), ...tail];
}

/** Dòng kinh phí của phần bồi dưỡng (nhãn nguồn NSNN ở phần bồi dưỡng viết đầy đủ). */
function courseCostRows(prefix: 'tn' | 'nn', title: string, base: (f: Fact) => boolean, titleIndent: RowSpec['indent']): RowSpec[] {
  return [
    header(`bd_${prefix}_kinh_phi`, title, titleIndent),
    cost(`bd_${prefix}_kp_tong`, 'Tổng số:', 'costTotal', base),
    header(`bd_${prefix}_kp_trong_do`, 'Trong đó:', 3),
    cost(`bd_${prefix}_kp_nsnn`, '- Nguồn ngân sách nhà nước', 'costNsnn', base),
    cost(`bd_${prefix}_kp_khac`, '- Nguồn khác', 'costOther', base),
  ];
}

function courseDomesticRows(): RowSpec[] {
  const base = all(civil, isCourse, domestic);
  const group = (name: Fact['group']) => all(base, (f) => f.group === name);
  const vtvl = (job: 'CM' | 'HC' | 'HTPV') => all(base, (f) => f.group === 'VTVL' && f.jobGroup === job);
  return [
    count('bd_tn', 'I. Bồi dưỡng trong nước', 1, base),
    sum('bd_llct', '1. Lý luận chính trị', 2, ['bd_llct_cao', 'bd_llct_trung', 'bd_llct_so']),
    count('bd_llct_cao', '- Cao cấp', 3, all(group('LLCT'), (f) => f.politicalLevel === 'CAO_CAP')),
    count('bd_llct_trung', '- Trung cấp', 3, all(group('LLCT'), (f) => f.politicalLevel === 'TRUNG_CAP')),
    count('bd_llct_so', '- Sơ cấp', 3, all(group('LLCT'), (f) => f.politicalLevel === 'SO_CAP')),
    sum('bd_anqp', '2. Quốc phòng An ninh', 2, ['bd_anqp_1', 'bd_anqp_2', 'bd_anqp_3', 'bd_anqp_4']),
    // Quyết định 10.3: không có loại hình ANQP đối tượng 1 nên dòng này luôn bằng 0.
    count('bd_anqp_1', '- Đối tượng 1', 3, () => false),
    count('bd_anqp_2', '- Đối tượng 2', 3, group('ANQP_2')),
    count('bd_anqp_3', '- Đối tượng 3 và tương đương đối tượng 3', 3, group('ANQP_3')),
    count('bd_anqp_4', '- Đối tượng 4 và tương đương đối tượng 4', 3, group('ANQP_4')),
    count('bd_cdnn', '3. Theo tiêu chuẩn chức danh nghề nghiệp viên chức chuyên ngành', 2, group('CDNN')),
    sum('bd_vtvl', '4. Theo yêu cầu vị trí việc làm viên chức', 2, ['bd_vtvl_cm', 'bd_vtvl_hc', 'bd_vtvl_htpv']),
    count('bd_vtvl_cm', '- Chức danh nghề nghiệp chuyên\nngành', 3, vtvl('CM')),
    count('bd_vtvl_hc', '- Chức danh nghề nghiệp chuyên môn dùng chung', 3, vtvl('HC')),
    count('bd_vtvl_htpv', '- Hỗ trợ, phục vụ', 3, vtvl('HTPV')),
    ...courseCostRows('tn', '5. Kinh phí (Triệu đồng)', base, 2),
  ];
}

const DURATION_ROWS = [
  ['OVER_1_YEAR', 'Trên 1 năm'], ['FROM_1_TO_12_MONTHS', 'Từ 1 tháng đến 12 tháng'], ['UNDER_1_MONTH', 'Dưới 1 tháng'],
] as const;

function courseForeignRows(): RowSpec[] {
  const base = all(civil, isCourse, foreign);
  return [
    count('bd_nn', 'II. Bồi dưỡng ở nước ngoài', 1, base),
    header('bd_nn_trong_do', '1. Trong đó:', 2),
    count('bd_nn_dan_toc', '- Người dân tộc thiểu số', 3, all(base, (f) => f.minority === true)),
    count('bd_nn_nu', '- Nữ', 3, all(base, (f) => f.female)),
    header('bd_nn_noi_dung', '2. Nội dung bồi dưỡng', 2),
    ...FOREIGN_CONTENTS.map((content) => count(`bd_nn_nd_${content}`, FOREIGN_CONTENT_LABELS[content], 3, all(base, (f) => f.foreignContent === content))),
    header('bd_nn_thoi_gian', '3. Theo thời gian bồi dưỡng', 2),
    ...DURATION_ROWS.map(([duration, label]) => count(`bd_nn_tg_${duration}`, label, 3, all(base, (f) => f.foreignDuration === duration))),
    ...courseCostRows('nn', '4. Kinh phí bồi dưỡng (Triệu đồng)', base, 2),
  ];
}

const SPECS: RowSpec[] = [
  header('a', 'A. Đào tạo viên chức', 0),
  ...trainingRows('tn', domestic),
  ...trainingRows('nn', foreign),
  header('b', 'B. Bồi dưỡng viên chức', 0),
  ...courseDomesticRows(),
  ...courseForeignRows(),
];

/** Các dòng của biểu theo đúng thứ tự in; `code` = 01, 02, … theo thứ tự dòng. */
export const ROWS: readonly BnvRowDef[] = SPECS.map((spec, index) => ({ ...spec, code: String(index + 1).padStart(2, '0') }));

/**
 * Phép kiểm "dòng cha = tổng các dòng con" (cột Tổng số), ngoài hai đẳng thức theo dòng của Excel (Tổng = lãnh đạo + Σ hạng; Tổng = Σ nhóm tuổi).
 * Dòng "Bồi dưỡng trong nước" được đếm độc lập như Excel (dòng 38) nên cần kiểm với các nhóm con.
 */
export const PARENT_CHECKS: readonly { parent: string; children: readonly string[] }[] = [
  { parent: 'bd_tn', children: ['bd_llct', 'bd_anqp', 'bd_cdnn', 'bd_vtvl'] },
  { parent: 'bd_nn', children: FOREIGN_CONTENTS.map((c) => `bd_nn_nd_${c}`) },
  { parent: 'bd_nn', children: DURATION_ROWS.map(([d]) => `bd_nn_tg_${d}`) },
];
