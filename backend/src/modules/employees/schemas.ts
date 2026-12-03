import { z, ZodType } from 'zod';
import { normalizeStaffCode, STAFF_CODE_MAX_LENGTH } from '../../lib/staff-code';
import { isRealDate } from '../audit/service';
import { LOOKUP_EMPLOYEE_FIELDS } from '../lookups/columns';
import { LOOKUP_TYPES, LookupType } from '../lookups/types';

/** Giá trị một trường hồ sơ trên API: chuỗi, số (id danh mục) hoặc null (đã xóa trắng). */
export type EmployeeValue = string | number | null;
export type EmployeeValues = Record<string, EmployeeValue>;
export type EmployeeInput = Record<string, EmployeeValue | undefined>;

type FieldKind = 'text' | 'date' | 'gender' | 'status' | 'unit' | 'department' | 'lookup';

export interface EmployeeFieldDef {
  /** Khóa trên API (camelCase); cột DB là snake_case của khóa này. */
  key: string;
  column: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  max?: number;
  pattern?: { regex: RegExp; message: string };
  lookupType?: LookupType;
}

const toColumn = (key: string): string => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

const text = (
  key: string,
  label: string,
  max: number,
  extra: { required?: boolean; pattern?: EmployeeFieldDef['pattern'] } = {},
): EmployeeFieldDef => ({
  key, column: toColumn(key), label, kind: 'text', required: extra.required ?? false, max, pattern: extra.pattern,
});
const date = (key: string, label: string, required = false): EmployeeFieldDef => ({
  key, column: toColumn(key), label, kind: 'date', required,
});
const other = (key: string, label: string, kind: FieldKind, required: boolean): EmployeeFieldDef => ({
  key, column: toColumn(key), label, kind, required,
});

const lookupFields: EmployeeFieldDef[] = LOOKUP_TYPES.map(({ type, label }) => {
  const { field, column } = LOOKUP_EMPLOYEE_FIELDS[type];
  return { key: field, column, label, kind: 'lookup', required: type === 'EMPLOYEE_TYPE', lookupType: type };
});

/** Bảng mô tả MỘT chỗ cho mọi cột thông tin chung (trừ `staffCode` có quy tắc riêng — A7). */
export const EMPLOYEE_FIELDS: EmployeeFieldDef[] = [
  text('fullName', 'Họ tên', 200, { required: true }),
  text('code2', 'Mã 2', 50),
  text('alias', 'Bí danh', 100),
  other('gender', 'Giới tính', 'gender', true),
  date('dateOfBirth', 'Ngày sinh', true),
  other('unitId', 'Đơn vị', 'unit', true),
  other('departmentId', 'Khoa/phòng', 'department', true),
  date('officialDate', 'Ngày làm chính thức'),
  date('startDate', 'Ngày vào làm'),
  other('status', 'Trạng thái', 'status', false),
  date('leftDate', 'Ngày nghỉ việc'),
  text('email', 'Email', 150, { pattern: { regex: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Email không hợp lệ' } }),
  text('phone', 'Điện thoại', 30, { pattern: { regex: /^0\d{9}$/, message: 'Điện thoại phải gồm 10 số và bắt đầu bằng 0' } }),
  text('idNumber', 'Số CCCD/CMND', 30, { pattern: { regex: /^(\d{9}|\d{12})$/, message: 'Số CCCD/CMND phải gồm 9 hoặc 12 số' } }),
  date('idIssueDate', 'Ngày cấp giấy tờ'),
  text('socialInsuranceNo', 'Số sổ BHXH', 30),
  date('socialInsuranceDate', 'Ngày tham gia BHXH'),
  text('healthInsuranceNo', 'Số thẻ BHYT', 30),
  text('permanentAddress', 'Địa chỉ thường trú', 500),
  text('temporaryAddress', 'Địa chỉ tạm trú', 500),
  text('hometown', 'Quê quán', 500),
  text('birthPlace', 'Nơi sinh', 500),
  text('note', 'Ghi chú', 2000),
  text('evaluation', 'Nhận xét', 2000),
  ...lookupFields,
];

export const FIELD_BY_KEY: ReadonlyMap<string, EmployeeFieldDef> = new Map(EMPLOYEE_FIELDS.map((f) => [f.key, f]));

const staffCodeSchema = z
  .string({ error: 'Mã CBVC là bắt buộc' })
  .trim()
  .min(1, 'Mã CBVC là bắt buộc')
  .max(STAFF_CODE_MAX_LENGTH, `Mã CBVC tối đa ${STAFF_CODE_MAX_LENGTH} ký tự`)
  .transform(normalizeStaffCode);

const blankToNull = (v: string): string | null => (v === '' ? null : v);

function textSchema(def: EmployeeFieldDef): ZodType {
  const required = `${def.label} là bắt buộc`;
  const tooLong = `${def.label} tối đa ${def.max} ký tự`;
  if (def.required) return z.string({ error: required }).trim().min(1, required).max(def.max as number, tooLong);
  const { regex, message } = def.pattern ?? {};
  return z
    .string({ error: `${def.label} không hợp lệ` })
    .trim()
    .max(def.max as number, tooLong)
    .refine((v) => v === '' || !regex || regex.test(v), message ?? '')
    .transform(blankToNull)
    .nullable();
}

function dateSchema(def: EmployeeFieldDef): ZodType {
  const invalid = `${def.label} phải có dạng YYYY-MM-DD hợp lệ`;
  if (def.required) {
    const required = `${def.label} là bắt buộc`;
    return z.string({ error: required }).trim().min(1, required).refine(isRealDate, invalid);
  }
  return z
    .string({ error: invalid })
    .trim()
    .refine((v) => v === '' || isRealDate(v), invalid)
    .transform(blankToNull)
    .nullable();
}

function idSchema(def: EmployeeFieldDef): ZodType {
  const required = `${def.label} là bắt buộc`;
  const base = z.number({ error: required }).int(`${def.label} không hợp lệ`).positive(`${def.label} không hợp lệ`);
  return def.required ? base : base.nullable();
}

function fieldSchema(def: EmployeeFieldDef): ZodType {
  switch (def.kind) {
    case 'text': return textSchema(def);
    case 'date': return dateSchema(def);
    case 'gender': return z.enum(['MALE', 'FEMALE'], { error: 'Giới tính là bắt buộc (MALE hoặc FEMALE)' });
    case 'status': return z.enum(['WORKING', 'LEFT'], { error: 'Trạng thái phải là WORKING hoặc LEFT' });
    default: return idSchema(def);
  }
}

/** Tạo mới: trường bắt buộc phải có, còn lại tùy chọn. */
export const createEmployeeSchema = z.object({
  staffCode: staffCodeSchema,
  ...Object.fromEntries(
    EMPLOYEE_FIELDS.map((f) => [f.key, f.required ? fieldSchema(f) : fieldSchema(f).optional()]),
  ),
});

/** Sửa từng phần: mọi trường tùy chọn (gửi null để xóa trắng trường không bắt buộc), `version` bắt buộc. */
export const updateEmployeeSchema = z.object({
  version: z.number({ error: 'version là bắt buộc' }).int('version không hợp lệ').positive('version không hợp lệ'),
  staffCode: staffCodeSchema.optional(),
  ...Object.fromEntries(EMPLOYEE_FIELDS.map((f) => [f.key, fieldSchema(f).optional()])),
});

export const idParamSchema = z.object({
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});

export const staffCodeParamSchema = z.object({ staffCode: z.string().trim().min(1, 'Mã CBVC là bắt buộc') });
