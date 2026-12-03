import type { EmployeeDetail, EmployeeSummary, Ref } from '../api/employees';
import type { FunctionDefinition } from '../api/functions';
import { adminUser, healthOk, jsonResponse } from './mockApi';

export const ref = (id: number, name: string, code = `M${id}`): Ref => ({ id, code, name, deleted: false });

export const summary = (overrides: Partial<EmployeeSummary> = {}): EmployeeSummary => ({
  id: 1,
  staffCode: 'CB001',
  fullName: 'Nguyễn Thị Ánh',
  alias: null,
  gender: 'FEMALE',
  dateOfBirth: '1990-01-01',
  age: 36,
  status: 'WORKING',
  photoUrl: null,
  unit: ref(1, 'Bệnh viện A'),
  department: ref(1, 'Khoa Nội'),
  employeeType: ref(1, 'Viên chức'),
  position: ref(1, 'Điều dưỡng'),
  professionalTitle: null,
  ...overrides,
});

export const detail = (overrides: Partial<EmployeeDetail> = {}): EmployeeDetail =>
  ({
    id: 1,
    staffCode: 'CB001',
    fullName: 'Nguyễn Thị Ánh',
    code2: null,
    alias: null,
    gender: 'FEMALE',
    dateOfBirth: '1990-01-01',
    unitId: 1,
    departmentId: 1,
    officialDate: null,
    startDate: null,
    status: 'WORKING',
    leftDate: null,
    email: null,
    phone: null,
    idNumber: null,
    idIssueDate: null,
    socialInsuranceNo: null,
    socialInsuranceDate: null,
    healthInsuranceNo: null,
    permanentAddress: null,
    temporaryAddress: null,
    hometown: null,
    birthPlace: null,
    note: null,
    evaluation: null,
    positionId: null,
    professionalTitleId: null,
    employeeTypeId: 1,
    laborTypeId: null,
    mainJobId: null,
    ethnicityId: null,
    nationalityId: null,
    religionId: null,
    idIssuePlaceId: null,
    maritalStatusId: null,
    educationLevelId: null,
    medicalSpecialtyTypeId: null,
    specialtyGroupId: null,
    stateMgmtGroupId: null,
    leadershipGroupId: null,
    unit: ref(1, 'Bệnh viện A'),
    department: ref(1, 'Khoa Nội'),
    employeeType: ref(1, 'Viên chức'),
    position: null,
    professionalTitle: null,
    laborType: null,
    mainJob: null,
    ethnicity: null,
    nationality: null,
    religion: null,
    idIssuePlace: null,
    maritalStatus: null,
    educationLevel: null,
    medicalSpecialtyType: null,
    specialtyGroup: null,
    stateMgmtGroup: null,
    leadershipGroup: null,
    age: 36,
    photoFileId: null,
    photoUrl: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }) as EmployeeDetail;

const item = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id, code: `M${id}`, name, sortOrder: id, isActive: true, deleted: false, ...extra,
});

export const sampleFunctions: FunctionDefinition[] = [
  {
    id: 1,
    code: 'khen_thuong',
    name: 'Khen thưởng',
    description: null,
    sortOrder: 1,
    isActive: true,
    fields: [
      { id: 10, functionId: 1, key: 'hinh_thuc', label: 'Hình thức', type: 'catalog', required: true, sortOrder: 1, filterable: true, showInList: true, options: { catalogId: 5 } },
      { id: 11, functionId: 1, key: 'nam', label: 'Năm', type: 'number', required: false, sortOrder: 2, filterable: true, showInList: true, options: { integer: true, min: 1950, max: 2100 } },
    ],
    catalogs: [{ id: 5, name: 'Hình thức khen thưởng', items: [item(50, 'Bằng khen'), item(51, 'Giấy khen')] }],
  },
  {
    id: 2,
    code: 'ghi_chu',
    name: 'Ghi chú khác',
    description: null,
    sortOrder: 2,
    isActive: true,
    fields: [{ id: 20, functionId: 2, key: 'noi_dung', label: 'Nội dung', type: 'text', required: false, sortOrder: 1, filterable: false, showInList: true, options: {} }],
    catalogs: [],
  },
];

export const lookupItems = (names: string[]) => ({ data: names.map((name, index) => item(index + 1, name)), total: names.length });

/** Các route nền mà trang bất kỳ trong khung layout đều gọi. */
export const layoutHandlers = () => ({
  'GET /auth/me': jsonResponse(200, { user: adminUser }),
  'GET /health': jsonResponse(200, healthOk),
});

/** Route danh mục + định nghĩa chức năng dùng cho danh sách và form hồ sơ. */
export const referenceHandlers = () => ({
  'GET /units': jsonResponse(200, lookupItems(['Bệnh viện A', 'Bệnh viện B'])),
  'GET /departments': jsonResponse(200, { data: [{ ...item(1, 'Khoa Nội'), unitId: 1 }], total: 1 }),
  'GET /lookups/EMPLOYEE_TYPE': jsonResponse(200, lookupItems(['Viên chức', 'Hợp đồng'])),
  'GET /lookups/POSITION': jsonResponse(200, lookupItems(['Điều dưỡng'])),
  'GET /lookups/PROFESSIONAL_TITLE': jsonResponse(200, lookupItems(['Điều dưỡng hạng III'])),
  'GET /functions': jsonResponse(200, { data: sampleFunctions }),
});
