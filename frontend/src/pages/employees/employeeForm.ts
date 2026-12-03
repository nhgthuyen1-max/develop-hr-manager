import { z } from 'zod';
import type { EmployeeDetail, EmployeeInput } from '../../api/employees';
import { isApiError } from '../../api/client';
import type { LookupType } from '../../api/lookups';

export const STAFF_CODE_MAX = 20;
export type FormValue = string | number | null;
export type EmployeeFormValues = Record<string, FormValue>;

export type FieldKind = 'text' | 'multiline' | 'date' | 'gender' | 'status' | 'unit' | 'department' | 'lookup';

export interface EmployeeFieldSpec {
  key: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  max?: number;
  lookupType?: LookupType;
  pattern?: { regex: RegExp; message: string };
}

const text = (key: string, label: string, max: number, extra: Partial<EmployeeFieldSpec> = {}): EmployeeFieldSpec => ({ key, label, kind: 'text', max, ...extra });
const date = (key: string, label: string, required = false): EmployeeFieldSpec => ({ key, label, kind: 'date', required });
const lookup = (key: string, label: string, lookupType: LookupType, required = false): EmployeeFieldSpec => ({ key, label, kind: 'lookup', lookupType, required });

/** Nhóm trường theo UI-SPEC 8.4 (đề xuất chia nhóm); khớp `EMPLOYEE_FIELDS` của backend. */
export interface FieldGroup {
  title: string;
  fields: EmployeeFieldSpec[];
}
export interface InfoTab {
  key: 'info1' | 'info2';
  label: string;
  groups: FieldGroup[];
}

export const INFO_TABS: InfoTab[] = [
  {
    key: 'info1',
    label: 'Thông tin 1',
    groups: [
      {
        title: 'Định danh & công tác',
        fields: [
          text('code2', 'Mã 2', 50),
          text('alias', 'Bí danh', 100),
          { key: 'fullName', label: 'Họ tên', kind: 'text', required: true, max: 200 },
          { key: 'gender', label: 'Giới tính', kind: 'gender', required: true },
          date('dateOfBirth', 'Ngày sinh', true),
          { key: 'unitId', label: 'Đơn vị', kind: 'unit', required: true },
          { key: 'departmentId', label: 'Khoa/phòng', kind: 'department', required: true },
          lookup('employeeTypeId', 'Loại nhân viên', 'EMPLOYEE_TYPE', true),
          lookup('positionId', 'Chức vụ', 'POSITION'),
          lookup('professionalTitleId', 'Chức danh nghề nghiệp', 'PROFESSIONAL_TITLE'),
          lookup('laborTypeId', 'Loại lao động', 'LABOR_TYPE'),
          lookup('mainJobId', 'Công việc chính', 'MAIN_JOB'),
          date('officialDate', 'Ngày làm chính thức'),
          date('startDate', 'Ngày vào làm'),
          { key: 'status', label: 'Trạng thái', kind: 'status' },
          date('leftDate', 'Ngày nghỉ việc'),
        ],
      },
    ],
  },
  {
    key: 'info2',
    label: 'Thông tin 2',
    groups: [
      {
        title: 'Liên hệ & giấy tờ',
        fields: [
          text('email', 'Email', 150, { pattern: { regex: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Email không hợp lệ' } }),
          text('phone', 'Điện thoại', 30, { pattern: { regex: /^0\d{9}$/, message: 'Điện thoại phải gồm 10 số và bắt đầu bằng 0' } }),
          lookup('ethnicityId', 'Dân tộc', 'ETHNICITY'),
          lookup('nationalityId', 'Quốc tịch', 'NATIONALITY'),
          lookup('religionId', 'Tôn giáo', 'RELIGION'),
          text('idNumber', 'Số CCCD/CMND', 30, { pattern: { regex: /^(\d{9}|\d{12})$/, message: 'Số CCCD/CMND phải gồm 9 hoặc 12 số' } }),
          date('idIssueDate', 'Ngày cấp giấy tờ'),
          lookup('idIssuePlaceId', 'Nơi cấp giấy tờ', 'ISSUE_PLACE'),
          text('socialInsuranceNo', 'Số sổ BHXH', 30),
          date('socialInsuranceDate', 'Ngày tham gia BHXH'),
          text('healthInsuranceNo', 'Số thẻ BHYT', 30),
          lookup('maritalStatusId', 'Tình trạng hôn nhân', 'MARITAL_STATUS'),
          lookup('educationLevelId', 'Trình độ văn hóa', 'EDUCATION_LEVEL'),
        ],
      },
      {
        title: 'Địa chỉ & phân nhóm',
        fields: [
          text('permanentAddress', 'Địa chỉ thường trú', 500),
          text('temporaryAddress', 'Địa chỉ tạm trú', 500),
          text('hometown', 'Quê quán', 500),
          text('birthPlace', 'Nơi sinh', 500),
          lookup('medicalSpecialtyTypeId', 'Loại chuyên khoa', 'MEDICAL_SPECIALTY_TYPE'),
          lookup('specialtyGroupId', 'Nhóm chuyên khoa', 'SPECIALTY_GROUP'),
          lookup('stateMgmtGroupId', 'Nhóm quản lý nhà nước', 'STATE_MGMT_GROUP'),
          lookup('leadershipGroupId', 'Nhóm lãnh đạo', 'LEADERSHIP_GROUP'),
          { key: 'note', label: 'Ghi chú', kind: 'multiline', max: 2000 },
          { key: 'evaluation', label: 'Nhận xét', kind: 'multiline', max: 2000 },
        ],
      },
    ],
  },
];

/** Mọi trường thông tin chung (trừ Mã CBVC), theo thứ tự hiển thị. */
export const ALL_FIELDS: EmployeeFieldSpec[] = INFO_TABS.flatMap((tab) => tab.groups.flatMap((group) => group.fields));

/** Mã CBVC chuẩn hóa như backend: trim + IN HOA. */
export const cleanStaffCode = (value: string): string => value.trim().toUpperCase();

/** Tab (`info1`/`info2`) chứa trường `key`; Mã CBVC thuộc tab 1. */
export function tabOfField(key: string): InfoTab['key'] {
  if (key === 'staffCode') return 'info1';
  return INFO_TABS.find((tab) => tab.groups.some((group) => group.fields.some((field) => field.key === key)))?.key ?? 'info1';
}

const requiredMessage = (label: string): string => `${label} là bắt buộc`;

function fieldSchema(spec: EmployeeFieldSpec): z.ZodType {
  switch (spec.kind) {
    case 'text':
    case 'multiline': {
      const base = z.string().trim().max(spec.max ?? 500, `${spec.label} tối đa ${spec.max} ký tự`);
      if (spec.required) return base.min(1, requiredMessage(spec.label));
      const { regex, message } = spec.pattern ?? {};
      return base.refine((value) => value === '' || !regex || regex.test(value), message ?? '');
    }
    case 'date':
      return spec.required ? z.string().min(1, requiredMessage(spec.label)) : z.string();
    case 'gender':
      return z.string().refine((value) => value === 'MALE' || value === 'FEMALE', requiredMessage(spec.label));
    case 'status':
      return z.enum(['WORKING', 'LEFT']);
    default:
      return spec.required ? z.number({ error: requiredMessage(spec.label) }) : z.number().nullable();
  }
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Tuổi tròn tại `today` (cả hai `YYYY-MM-DD`). */
export function ageAt(dateOfBirth: string, today: string): number {
  const [by, bm, bd] = dateOfBirth.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/**
 * Zod phía client khớp quy tắc backend (US-04). Khi sửa, Mã CBVC không kiểm tra vì không gửi nếu không đổi
 * (đổi mã đi qua hộp thoại riêng).
 */
export function buildEmployeeSchema(mode: 'create' | 'edit') {
  const shape: Record<string, z.ZodType> = Object.fromEntries(ALL_FIELDS.map((spec) => [spec.key, fieldSchema(spec)]));
  shape.staffCode =
    mode === 'create'
      ? z.string().trim().min(1, 'Mã CBVC là bắt buộc').max(STAFF_CODE_MAX, `Mã CBVC tối đa ${STAFF_CODE_MAX} ký tự`)
      : z.string();
  return z.object(shape).superRefine((values, ctx) => {
    const v = values as EmployeeFormValues;
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    const dob = v.dateOfBirth as string;
    if (dob) {
      const today = todayIso();
      if (dob > today) issue('dateOfBirth', 'Ngày sinh không được ở tương lai');
      else if (ageAt(dob, today) < 18) issue('dateOfBirth', 'Nhân sự phải đủ 18 tuổi');
    }
    const { officialDate, startDate, leftDate } = v as Record<string, string>;
    if (officialDate && startDate && officialDate < startDate) issue('officialDate', 'Ngày làm chính thức không được trước ngày vào làm');
    if (v.status === 'LEFT' && leftDate && startDate && leftDate < startDate) issue('leftDate', 'Ngày nghỉ việc không được trước ngày vào làm');
  });
}

/** Giá trị ban đầu của form: hồ sơ trống (tạo mới) hoặc từ `GET /api/employees/:id`. */
export function toFormValues(employee?: EmployeeDetail): EmployeeFormValues {
  const values: EmployeeFormValues = { staffCode: employee?.staffCode ?? '' };
  for (const spec of ALL_FIELDS) {
    const stored = employee ? (employee as unknown as Record<string, FormValue | undefined>)[spec.key] : undefined;
    if (spec.kind === 'unit' || spec.kind === 'department' || spec.kind === 'lookup') values[spec.key] = typeof stored === 'number' ? stored : null;
    else if (spec.kind === 'gender') values[spec.key] = (stored as string | undefined) ?? '';
    else if (spec.kind === 'status') values[spec.key] = (stored as string | undefined) ?? 'WORKING';
    else values[spec.key] = (stored as string | null | undefined) ?? '';
  }
  return values;
}

const isBlankValue = (value: FormValue | undefined): boolean => value === '' || value === null || value === undefined;

/** Chỉ giữ trường đã đổi so với `baseline`; chuỗi trống → `null` để xóa trắng. Khi tạo mới gửi mọi trường có giá trị. */
export function toPayload(values: EmployeeFormValues, baseline: EmployeeFormValues | null): EmployeeInput {
  const payload: EmployeeInput = {};
  for (const spec of ALL_FIELDS) {
    const value = values[spec.key];
    const blank = isBlankValue(value);
    if (baseline) {
      if ((blank && isBlankValue(baseline[spec.key])) || value === baseline[spec.key]) continue;
      payload[spec.key] = blank ? null : (typeof value === 'string' ? value.trim() : value);
    } else if (!blank) {
      payload[spec.key] = typeof value === 'string' ? value.trim() : value;
    }
  }
  // Ngày nghỉ việc chỉ có nghĩa khi trạng thái "Nghỉ việc".
  if (values.status !== 'LEFT' && 'leftDate' in payload && payload.leftDate !== null) delete payload.leftDate;
  return payload;
}

/** Lỗi 400/409 của backend → map theo tên trường; phần còn lại là thông điệp chung. */
export function splitServerErrors(error: unknown, knownKeys: ReadonlySet<string>): { fields: Record<string, string>; general: string | null } {
  if (!isApiError(error)) return { fields: {}, general: null };
  const fields: Record<string, string> = {};
  const leftover: string[] = [];
  for (const [key, message] of Object.entries(error.details)) {
    if (knownKeys.has(key)) fields[key] = message;
    else leftover.push(message);
  }
  const hasFieldErrors = Object.keys(fields).length > 0;
  return { fields, general: leftover.length > 0 ? leftover.join('. ') : hasFieldErrors ? null : error.message };
}

export const VERSION_CONFLICT_CODE = 'VERSION_CONFLICT';
export const isVersionConflict = (error: unknown): boolean => isApiError(error) && error.status === 409 && error.code === VERSION_CONFLICT_CODE;
