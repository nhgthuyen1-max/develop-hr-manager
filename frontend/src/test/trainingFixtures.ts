import type { LinkConfigRow, TrainingCourse, TrainingCoursePage, TrainingCourseRow } from '../api/training';
import type { FunctionDefinition } from '../api/functions';
import { jsonResponse } from './mockApi';

export const TYPES = {
  CHUYEN_MON: { id: 101, code: 'CHUYEN_MON', name: 'Đào tạo chuyên môn' },
  LY_LUAN_CHINH_TRI: { id: 102, code: 'LY_LUAN_CHINH_TRI', name: 'Lý luận chính trị' },
  CHUNG_CHI_QUAN_LY: { id: 103, code: 'CHUNG_CHI_QUAN_LY', name: 'Chứng chỉ quản lý' },
  CHUNG_CHI_KHAC: { id: 104, code: 'CHUNG_CHI_KHAC', name: 'Chứng chỉ khác' },
} as const;

const typeItem = (type: (typeof TYPES)[keyof typeof TYPES], extra: object = {}) => ({
  id: type.id, code: type.code, name: type.name, sortOrder: type.id, isActive: true, deleted: false, isSystem: true, data: {}, refs: {}, attrs: {}, version: 1, ...extra,
});

/** `GET /lookups/LOAI_HINH_DAO_TAO`: 4 mục hệ thống (kèm tùy chọn mục ẩn). */
export const typeLookup = (extra: object[] = []) => jsonResponse(200, { data: [...Object.values(TYPES).map((t) => typeItem(t)), ...extra], total: 4 + extra.length });

export const courseRow = (over: Partial<TrainingCourseRow> = {}): TrainingCourseRow => ({
  id: 5,
  employeeId: 7,
  staffCode: 'NV001',
  fullName: 'Lê Thị C',
  status: 'WORKING',
  unit: { id: 1, name: 'Bệnh viện A' },
  department: { id: 1, name: 'Khoa Nội' },
  type: TYPES.CHUYEN_MON,
  className: 'Cao học Quản lý bệnh viện',
  startDate: '2022-09-01',
  endDate: '2024-06-30',
  schoolName: 'ĐH Y tế công cộng',
  cost: 45000000,
  dossierDate: null,
  completed: true,
  linkStatus: 'LINKED',
  levelName: 'Thạc sĩ',
  scope: 'DOMESTIC',
  costOther: null,
  note: null,
  positionName: null,
  professionalTitleName: null,
  employeeTypeName: null,
  ...over,
});

export const coursePage = (rows: TrainingCourseRow[], over: Partial<TrainingCoursePage> = {}): TrainingCoursePage => ({
  data: rows, total: rows.length, page: 1, pageSize: 50, totalCost: rows.reduce((sum, r) => sum + (r.cost ?? 0), 0), ...over,
});

export const course = (over: Partial<TrainingCourse> = {}): TrainingCourse => ({
  id: 5, employeeId: 7, staffCode: 'NV001', fullName: 'Lê Thị C', type: TYPES.CHUYEN_MON, className: 'Cao học Quản lý bệnh viện',
  startDate: '2022-09-01', endDate: '2024-06-30', schoolName: 'ĐH Y tế công cộng', cost: 45000000, dossierDate: null, completed: true,
  linkData: {}, scope: 'DOMESTIC', foreignContent: null, costOther: null, note: null, linkStatus: 'LINKED', linkedRecord: { id: 90, functionId: 30, functionName: 'Trình độ chuyên môn' }, version: 1,
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', ...over,
});

const OK = { status: 'OK' as const, reason: null, warnings: [], isDefault: true, linkedCount: 0 };

const definitionOf = (functionId: number): FunctionDefinition => (targetFunctions() as FunctionDefinition[]).find((fn) => fn.id === functionId) as FunctionDefinition;

/** Dòng cấu hình liên kết của 3 loại hình có đích ("Trình độ chuyên môn" đích CHUYEN_MON). */
export const linkConfig = (over: Partial<Record<LinkConfigRow['typeCode'], Partial<LinkConfigRow>>> = {}): LinkConfigRow[] => [
  {
    ...OK, typeCode: 'CHUYEN_MON', typeName: 'Đào tạo chuyên môn',
    target: { functionId: 30, functionName: 'Trình độ chuyên môn', levelFieldKey: 'loai_bang', levelFieldLabel: 'Loại bằng' },
    fieldMap: { SCHOOL: 'noi_dao_tao', END_YEAR: 'nam_tot_nghiep' }, formFields: [], targetDefinition: definitionOf(30), ...over.CHUYEN_MON,
  },
  {
    ...OK, typeCode: 'LY_LUAN_CHINH_TRI', typeName: 'Lý luận chính trị',
    target: { functionId: 31, functionName: 'Lý luận chính trị', levelFieldKey: 'trinh_do', levelFieldLabel: 'Trình độ' },
    fieldMap: {}, formFields: [], targetDefinition: definitionOf(31), ...over.LY_LUAN_CHINH_TRI,
  },
  {
    ...OK, typeCode: 'CHUNG_CHI_QUAN_LY', typeName: 'Chứng chỉ quản lý',
    target: { functionId: 32, functionName: 'Chứng chỉ quản lý', levelFieldKey: 'loai_chung_chi', levelFieldLabel: 'Loại chứng chỉ' },
    fieldMap: {}, formFields: [], targetDefinition: definitionOf(32), ...over.CHUNG_CHI_QUAN_LY,
  },
];

const targetField = (id: number, functionId: number, key: string, label: string, type: string, extra: object = {}, options: object = {}) => ({
  id, functionId, key, label, type, required: false, sortOrder: id, filterable: false, showInList: true, options, ...extra,
});

/** Ba chức năng đích (đang là nơi nhận của 3 loại hình liên kết) cho `GET /functions`. */
export const targetFunctions = (): object[] => [
  {
    id: 30, code: 'trinh_do_chuyen_mon', name: 'Trình độ chuyên môn', description: null, sortOrder: 30, isActive: true,
    managedBy: { kind: 'TRAINING', typeCode: 'CHUYEN_MON', typeName: 'Đào tạo chuyên môn' },
    fields: [
      targetField(301, 30, 'chuyen_nganh', 'Chuyên ngành', 'text', { required: true }),
      targetField(302, 30, 'noi_dao_tao', 'Nơi đào tạo', 'text'),
      targetField(303, 30, 'loai_bang', 'Loại bằng', 'catalog', { required: true }, { catalogId: 60 }),
      targetField(304, 30, 'nam_tot_nghiep', 'Năm tốt nghiệp', 'number', {}, { integer: true, min: 1950, max: 2100 }),
      targetField(305, 30, 'file_bang', 'Tệp văn bằng', 'file'),
    ],
    catalogs: [{ id: 60, name: 'Loại bằng', items: [
      { id: 601, code: 'THS', name: 'Thạc sĩ', sortOrder: 1, isActive: true, deleted: false },
      { id: 602, code: 'DH', name: 'Đại học', sortOrder: 2, isActive: true, deleted: false },
    ] }],
  },
  {
    id: 31, code: 'ly_luan_chinh_tri', name: 'Lý luận chính trị', description: null, sortOrder: 31, isActive: true,
    managedBy: { kind: 'TRAINING', typeCode: 'LY_LUAN_CHINH_TRI', typeName: 'Lý luận chính trị' },
    fields: [targetField(311, 31, 'trinh_do', 'Trình độ', 'catalog', { required: true }, { catalogId: 61 })],
    catalogs: [{ id: 61, name: 'Trình độ LLCT', items: [{ id: 611, code: 'TC', name: 'Trung cấp', sortOrder: 1, isActive: true, deleted: false }] }],
  },
  {
    id: 32, code: 'chung_chi_quan_ly', name: 'Chứng chỉ quản lý', description: null, sortOrder: 32, isActive: true,
    managedBy: { kind: 'TRAINING', typeCode: 'CHUNG_CHI_QUAN_LY', typeName: 'Chứng chỉ quản lý' },
    fields: [targetField(321, 32, 'loai_chung_chi', 'Loại chứng chỉ', 'catalog', { required: true }, { catalogId: 62 })],
    catalogs: [{ id: 62, name: 'Loại chứng chỉ', items: [{ id: 621, code: 'QLNN', name: 'QLNN chuyên viên', sortOrder: 1, isActive: true, deleted: false }] }],
  },
];
