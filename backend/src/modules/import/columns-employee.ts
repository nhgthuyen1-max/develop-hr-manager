import { getDb } from '../../db/connection';
import { LOOKUP_EMPLOYEE_FIELDS } from '../lookups/columns';
import { LOOKUP_TYPES } from '../lookups/types';
import { FIELD_BY_KEY } from '../employees/schemas';
import { Choice, GENDER_CHOICES, ImportColumn } from './columns';

type Spec = { key: string; required?: boolean; textFormat?: boolean };

const lookupCodeKey = (type: keyof typeof LOOKUP_EMPLOYEE_FIELDS): string =>
  LOOKUP_EMPLOYEE_FIELDS[type].field.replace(/Id$/, 'Code');

export const LOOKUP_BY_CODE_KEY = new Map(LOOKUP_TYPES.map((t) => [lookupCodeKey(t.type), t]));

/** Thứ tự cột biểu mẫu hồ sơ (PLAN 5.9.2); `required` = bắt buộc khi tạo mới. */
const COLUMN_SPECS: Spec[] = [
  { key: 'staffCode', required: true, textFormat: true },
  { key: 'fullName', required: true },
  { key: 'code2' },
  { key: 'alias' },
  { key: 'gender', required: true, textFormat: true },
  { key: 'dateOfBirth', required: true },
  { key: 'unitCode', required: true, textFormat: true },
  { key: 'departmentCode', required: true, textFormat: true },
  { key: 'positionCode', textFormat: true },
  { key: 'professionalTitleCode', textFormat: true },
  { key: 'employeeTypeCode', required: true, textFormat: true },
  { key: 'laborTypeCode', textFormat: true },
  { key: 'mainJobCode', textFormat: true },
  { key: 'officialDate' },
  { key: 'startDate' },
  { key: 'email' },
  { key: 'phone', textFormat: true },
  { key: 'ethnicityCode', textFormat: true },
  { key: 'nationalityCode', textFormat: true },
  { key: 'religionCode', textFormat: true },
  { key: 'idNumber', textFormat: true },
  { key: 'idIssueDate' },
  { key: 'idIssuePlaceCode', textFormat: true },
  { key: 'socialInsuranceNo', textFormat: true },
  { key: 'socialInsuranceDate' },
  { key: 'healthInsuranceNo', textFormat: true },
  { key: 'maritalStatusCode', textFormat: true },
  { key: 'educationLevelCode', textFormat: true },
  { key: 'permanentAddress' },
  { key: 'temporaryAddress' },
  { key: 'hometown' },
  { key: 'birthPlace' },
  { key: 'medicalSpecialtyTypeCode', textFormat: true },
  { key: 'specialtyGroupCode', textFormat: true },
  { key: 'stateMgmtGroupCode', textFormat: true },
  { key: 'leadershipGroupCode', textFormat: true },
  { key: 'note' },
  { key: 'evaluation' },
];

export const EMPLOYEE_IMPORT_KEYS: readonly string[] = COLUMN_SPECS.map((s) => s.key);

function describe(spec: Spec): ImportColumn {
  const base = { key: spec.key, required: spec.required ?? false, textFormat: spec.textFormat };
  if (spec.key === 'staffCode') return { ...base, label: 'Mã CBVC', kind: 'text', maxLength: 20 };
  if (spec.key === 'gender') return { ...base, label: 'Giới tính', kind: 'gender' };
  if (spec.key === 'unitCode') return { ...base, label: 'Mã đơn vị', kind: 'catalog', catalogName: 'Đơn vị' };
  if (spec.key === 'departmentCode') return { ...base, label: 'Mã khoa/phòng', kind: 'catalog', catalogName: 'Khoa/phòng' };
  const lookup = LOOKUP_BY_CODE_KEY.get(spec.key);
  if (lookup) return { ...base, label: `Mã ${lookup.label.toLowerCase()}`, kind: 'catalog', catalogName: lookup.label };
  const field = FIELD_BY_KEY.get(spec.key);
  if (!field) throw new Error(`Cột nhập không có trong EMPLOYEE_FIELDS: ${spec.key}`);
  return { ...base, label: field.label, kind: field.kind === 'date' ? 'date' : 'text', maxLength: field.max };
}

export const employeeColumnDefinitions = (): ImportColumn[] => COLUMN_SPECS.map(describe);

const choice = (row: { code: string; name: string }): Choice => ({ code: row.code, name: row.name });

/** Cột hồ sơ kèm các mục danh mục đang hoạt động, chưa xóa (theo `sort_order`). */
export async function buildEmployeeColumns(): Promise<ImportColumn[]> {
  const db = getDb();
  const units = await db
    .selectFrom('units').select(['code', 'name']).where('deleted_at', 'is', null).where('is_active', '=', 1)
    .orderBy('sort_order').orderBy('id').execute();
  const departments = await db
    .selectFrom('departments as d')
    .innerJoin('units as u', 'u.id', 'd.unit_id')
    .select(['d.code as code', 'd.name as name', 'u.code as unitCode'])
    .where('d.deleted_at', 'is', null).where('d.is_active', '=', 1).where('u.deleted_at', 'is', null)
    .orderBy('u.sort_order').orderBy('d.sort_order').orderBy('d.id').execute();
  const lookups = await db
    .selectFrom('lookup_items').select(['type', 'code', 'name'])
    .where('deleted_at', 'is', null).where('is_active', '=', 1)
    .orderBy('sort_order').orderBy('id').execute();

  return employeeColumnDefinitions().map((column) => {
    if (column.key === 'gender') return { ...column, choices: [...GENDER_CHOICES] };
    if (column.key === 'unitCode') return { ...column, choices: units.map(choice) };
    if (column.key === 'departmentCode') {
      return { ...column, choices: departments.map((d) => ({ code: d.code, name: `${d.name} (${d.unitCode})` })) };
    }
    const lookup = LOOKUP_BY_CODE_KEY.get(column.key);
    if (!lookup) return column;
    return { ...column, choices: lookups.filter((l) => l.type === lookup.type).map(choice) };
  });
}
