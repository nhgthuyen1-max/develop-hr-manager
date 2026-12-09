import { getDb, getSqlite } from '../connection';
import { normalize } from '../../lib/normalize';
import { normalizeStaffCode } from '../../lib/staff-code';
import { EMPLOYEE_FIELDS, EmployeeValues } from '../../modules/employees/schemas';
import { buildSearchText } from '../../modules/employees/service';
import { listDefinitions } from '../../modules/functions/service';
import type { FunctionDefinition } from '../../modules/functions/service';
import type { CatalogItemInfo, FieldDef, LookupItemInfo, RecordData } from '../../modules/records/dynamic-validator';
import { buildFilterRows, buildRecordSearchText } from '../../modules/records/indexer';
import { LOOKUP_EMPLOYEE_FIELDS } from '../../modules/lookups/columns';
import { LOOKUP_TYPES } from '../../modules/lookups/types';
import { managedFunctions } from '../../modules/training/managed';
import { createRng, Rng } from './rng';

const FAMILY_NAMES = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
const MIDDLE_MALE = ['Văn', 'Đức', 'Minh', 'Quốc', 'Hữu', 'Thanh', 'Xuân'];
const MIDDLE_FEMALE = ['Thị', 'Ngọc', 'Thu', 'Kim', 'Phương', 'Hồng', 'Thùy'];
const GIVEN_MALE = ['Anh', 'Bình', 'Cường', 'Dũng', 'Hải', 'Hùng', 'Khánh', 'Long', 'Nam', 'Phong', 'Quân', 'Sơn', 'Thắng', 'Tuấn', 'Việt'];
const GIVEN_FEMALE = ['Anh', 'Châu', 'Dung', 'Hà', 'Hạnh', 'Hương', 'Lan', 'Linh', 'Mai', 'Ngân', 'Oanh', 'Phương', 'Thảo', 'Trang', 'Yến'];
const PHRASES = [
  'Nội tổng quát', 'Ngoại khoa', 'Sản phụ khoa', 'Nhi khoa', 'Chẩn đoán hình ảnh', 'Xét nghiệm y học', 'Điều dưỡng đa khoa', 'Dược lâm sàng',
  'Răng Hàm Mặt', 'Y học cổ truyền', 'Quản lý bệnh viện', 'Tim mạch', 'Hô hấp', 'Thần kinh', 'Hồi sức cấp cứu', 'Truyền nhiễm',
];
const PLACES = ['Đại học Y Hà Nội', 'Đại học Y Dược TP.HCM', 'Bệnh viện Bạch Mai', 'Bệnh viện Chợ Rẫy', 'Trường Cao đẳng Y tế', 'Sở Y tế', 'Trung tâm Y tế huyện'];
const STREETS = ['Lê Lợi', 'Trần Hưng Đạo', 'Nguyễn Huệ', 'Hai Bà Trưng', 'Lý Thường Kiệt', 'Phan Chu Trinh'];

const UNITS = [
  { code: 'BVDK', name: 'Bệnh viện Đa khoa', departments: ['Nội', 'Ngoại', 'Sản', 'Nhi', 'Cấp cứu', 'Xét nghiệm'] },
  { code: 'TTYT', name: 'Trung tâm Y tế', departments: ['Y tế dự phòng', 'Khám bệnh', 'Dược', 'Hành chính'] },
];

export interface SampleOptions {
  /** Số nhân sự mẫu cần có (mã `<prefix>00001`…); mã đã có được bỏ qua. */
  employees: number;
  /** Số bản ghi chức năng mỗi nhân sự (dao động ±30%). */
  recordsPerEmployee: number;
  /** Tiền tố Mã CBVC (chữ hoa, không dấu). */
  prefix: string;
  /** 3 chữ số đầu của số CCCD mẫu (khác nhau giữa các bộ mẫu để số CCCD không trùng). */
  idPrefix: string;
  seed: number;
}

export interface SampleResult {
  employeesAdded: number;
  recordsAdded: number;
}

interface Org {
  unitDepartments: { unitId: number; departmentIds: number[] }[];
  lookups: Map<string, number[]>;
}

/** Đơn vị/khoa/phòng mẫu (chỉ thêm mã còn thiếu) và id các mục danh mục chung đang hoạt động theo loại. */
async function ensureOrganization(): Promise<Org> {
  const db = getDb();
  const unitDepartments: Org['unitDepartments'] = [];
  for (const unit of UNITS) {
    const found = await db.selectFrom('units').select('id').where('code', '=', unit.code).executeTakeFirst();
    const unitId = found?.id ?? (await db.insertInto('units').values({ code: unit.code, name: unit.name }).returning('id').executeTakeFirstOrThrow()).id;
    const departmentIds: number[] = [];
    for (const name of unit.departments) {
      const code = `${unit.code}-${normalize(name).replace(/[^a-z0-9]+/g, '').toUpperCase()}`;
      const dept = await db.selectFrom('departments').select('id').where('code', '=', code).executeTakeFirst();
      departmentIds.push(dept?.id ?? (await db.insertInto('departments').values({ unit_id: unitId, code, name }).returning('id').executeTakeFirstOrThrow()).id);
    }
    unitDepartments.push({ unitId, departmentIds });
  }
  const rows = await db.selectFrom('lookup_items').select(['id', 'type']).where('deleted_at', 'is', null).where('is_active', '=', 1).orderBy('id').execute();
  const lookups = new Map<string, number[]>();
  for (const row of rows) lookups.set(row.type, [...(lookups.get(row.type) ?? []), row.id]);
  return { unitDepartments, lookups };
}

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');
const isoDate = (year: number, month: number, day: number): string => `${year}-${pad(month)}-${pad(day)}`;
const randomDate = (rng: Rng, fromYear: number, toYear: number): string => isoDate(rng.int(fromYear, toYear), rng.int(1, 12), rng.int(1, 28));

function employeeValues(rng: Rng, index: number, idPrefix: string, org: Org): EmployeeValues {
  const female = rng.chance(0.55);
  const family = rng.pick(FAMILY_NAMES);
  const middle = rng.pick(female ? MIDDLE_FEMALE : MIDDLE_MALE);
  const given = rng.pick(female ? GIVEN_FEMALE : GIVEN_MALE);
  const unit = rng.pick(org.unitDepartments);
  const birthYear = rng.int(1960, 2000);
  const startYear = Math.min(birthYear + rng.int(22, 30), 2024);
  const left = rng.chance(0.03);
  const values: EmployeeValues = {
    fullName: `${family} ${middle} ${given}`,
    gender: female ? 'FEMALE' : 'MALE',
    dateOfBirth: randomDate(rng, birthYear, birthYear),
    unitId: unit.unitId,
    departmentId: rng.pick(unit.departmentIds),
    startDate: randomDate(rng, startYear, startYear),
    officialDate: randomDate(rng, startYear + 1, Math.min(startYear + 2, 2025)),
    status: left ? 'LEFT' : 'WORKING',
    leftDate: left ? isoDate(2025, rng.int(1, 12), rng.int(1, 28)) : null,
    email: `${normalize(given)}.${normalize(family)}${index}@benhvien.example`,
    phone: `09${String(rng.int(0, 99999999)).padStart(8, '0')}`,
    idNumber: `${idPrefix}${String(index).padStart(9, '0')}`, // 12 số, duy nhất theo thứ tự
    idIssueDate: randomDate(rng, 2015, 2022),
    socialInsuranceNo: String(rng.int(1_000_000_000, 9_999_999_999)),
    permanentAddress: `${rng.int(1, 300)} ${rng.pick(STREETS)}`,
    hometown: rng.pick(['Hà Nội', 'Nam Định', 'Nghệ An', 'Thanh Hóa', 'Huế', 'Cần Thơ']),
    birthPlace: rng.pick(['Hà Nội', 'TP. Hồ Chí Minh', 'Hải Phòng', 'Đà Nẵng']),
  };
  for (const { type } of LOOKUP_TYPES) {
    const ids = org.lookups.get(type) ?? [];
    const required = type === 'EMPLOYEE_TYPE';
    if (ids.length > 0 && (required || rng.chance(0.6))) values[LOOKUP_EMPLOYEE_FIELDS[type].field] = rng.pick(ids);
  }
  return values;
}

// ---------------------------------------------------------------- bản ghi chức năng

interface FunctionPlan {
  definition: FunctionDefinition;
  fields: FieldDef[];
  items: Map<number, CatalogItemInfo>;
  itemIdsByCatalog: Map<number, number[]>;
  /** Mã mục danh mục chung dùng được theo loại, cho trường kiểu `lookup`. */
  lookupIds: Map<string, number[]>;
  /** Tên mục của danh mục riêng của chức năng (ngoài 15 loại hệ thống) để dựng `search_text`. */
  functionLookups: Map<number, LookupItemInfo>;
}

async function loadFunctionLookups(): Promise<Map<number, LookupItemInfo>> {
  const rows = await getDb().selectFrom('lookup_items').select(['id', 'type', 'name']).where('deleted_at', 'is', null).where('is_active', '=', 1)
    .where('type', 'not in', LOOKUP_TYPES.map((t) => t.type)).execute();
  return new Map(rows.map((r) => [r.id, { type: r.type, name: r.name, usable: true }]));
}

/** Chức năng dùng được cho dữ liệu mẫu: đang bật, không có trường tệp bắt buộc, không do Đào tạo, bồi dưỡng quản lý (các chức năng đó sinh qua lớp, xem `training-sample.ts`). */
async function loadFunctionPlans(lookupIds: Map<string, number[]>): Promise<FunctionPlan[]> {
  const plans: FunctionPlan[] = [];
  const managed = await getDb().transaction().execute((tx) => managedFunctions(tx));
  const functionLookups = await loadFunctionLookups();
  for (const definition of await listDefinitions({ includeInactive: false, legacyCatalogs: true })) {
    if (managed.has(definition.id)) continue;
    if (definition.fields.some((f) => f.type === 'file' && f.required)) continue;
    // Trường chỉ đọc/lọc phụ thuộc cần giá trị nhất quán giữa các ô; dữ liệu ngẫu nhiên sẽ vi phạm.
    if (definition.fields.some((f) => f.type === 'lookup_attr')) continue;
    const items = new Map<number, CatalogItemInfo>();
    const itemIdsByCatalog = new Map<number, number[]>();
    for (const catalog of definition.catalogs) {
      const usable = catalog.items.filter((i) => i.isActive && !i.deleted);
      itemIdsByCatalog.set(catalog.id, usable.map((i) => i.id));
      for (const item of usable) items.set(item.id, { catalogId: catalog.id, name: item.name, usable: true });
    }
    const fields: FieldDef[] = definition.fields.map((f) => ({
      id: f.id, key: f.key, label: f.label, type: f.type, required: f.required, filterable: f.filterable, options: f.options, deleted: false,
    }));
    plans.push({ definition, fields, items, itemIdsByCatalog, lookupIds, functionLookups });
  }
  return plans;
}

function fieldValue(rng: Rng, field: FieldDef, plan: FunctionPlan): unknown {
  switch (field.type) {
    case 'text': {
      const limit = Math.min(field.options.maxLength ?? 500, 500);
      return `${rng.pick(PHRASES)}${rng.chance(0.4) ? ` - ${rng.pick(PLACES)}` : ''}`.slice(0, limit);
    }
    case 'number': {
      const min = field.options.min ?? 0;
      const max = field.options.max ?? min + 100_000;
      return rng.int(min, max);
    }
    case 'date': return randomDate(rng, 2000, 2024);
    case 'checkbox': return rng.chance(0.3);
    case 'catalog': {
      const ids = plan.itemIdsByCatalog.get(field.options.catalogId as number) ?? [];
      return ids.length > 0 ? rng.pick(ids) : undefined;
    }
    case 'lookup': {
      const ids = plan.lookupIds.get(field.options.lookupType ?? "") ?? [];
      return ids.length > 0 ? rng.pick(ids) : undefined;
    }
    default: return undefined; // trường tệp không sinh dữ liệu mẫu
  }
}

function recordData(rng: Rng, plan: FunctionPlan): RecordData {
  const data: RecordData = {};
  for (const field of plan.fields) {
    if (field.type === 'file' || (!field.required && !rng.chance(0.6))) continue;
    const value = fieldValue(rng, field, plan);
    if (value !== undefined) data[field.key] = value;
  }
  return data;
}

// ---------------------------------------------------------------- ghi

const employeeColumns = ['staff_code', 'search_text', ...EMPLOYEE_FIELDS.map((f) => f.column)];

/**
 * Sinh nhân sự + bản ghi chức năng mẫu bằng SQL trực tiếp (nhanh, 1 transaction); dữ liệu ngẫu nhiên có hạt giống
 * nên mỗi nhân sự luôn giống nhau ở mọi lần chạy. Mã CBVC đã có thì bỏ qua (chạy lại không trùng).
 */
export async function seedSampleEmployees(options: SampleOptions): Promise<SampleResult> {
  const org = await ensureOrganization();
  const plans = await loadFunctionPlans(org.lookups);
  const sqlite = getSqlite();
  const existing = new Set((sqlite.prepare('SELECT staff_code FROM employees').all() as { staff_code: string }[]).map((r) => r.staff_code));
  const usedIds = new Set((sqlite.prepare('SELECT id_number FROM employees WHERE id_number IS NOT NULL').all() as { id_number: string }[]).map((r) => r.id_number));

  const insertEmployee = sqlite.prepare(
    `INSERT INTO employees (${employeeColumns.join(', ')}) VALUES (${employeeColumns.map((c) => `@${c}`).join(', ')})`,
  );
  const insertRecord = sqlite.prepare('INSERT INTO function_records (function_id, employee_id, data, search_text) VALUES (?, ?, ?, ?)');
  const insertFilter = sqlite.prepare('INSERT INTO record_filter_values (record_id, field_id, employee_id, v_text, v_num, v_date) VALUES (?, ?, ?, ?, ?, ?)');

  const result: SampleResult = { employeesAdded: 0, recordsAdded: 0 };
  sqlite.transaction(() => {
    for (let index = 1; index <= options.employees; index += 1) {
      const staffCode = normalizeStaffCode(`${options.prefix}${String(index).padStart(5, '0')}`);
      if (existing.has(staffCode)) continue;
      const rng = createRng(options.seed * 1_000_003 + index);
      const values = employeeValues(rng, index, options.idPrefix, org);
      if (usedIds.has(values.idNumber as string)) values.idNumber = null;
      const row: Record<string, unknown> = { staff_code: staffCode, search_text: buildSearchText(staffCode, values) };
      for (const f of EMPLOYEE_FIELDS) row[f.column] = values[f.key] ?? null;
      const employeeId = Number(insertEmployee.run(row).lastInsertRowid);
      result.employeesAdded += 1;

      const count = plans.length === 0 ? 0 : Math.max(1, Math.round(options.recordsPerEmployee * (0.7 + rng.next() * 0.6)));
      for (let r = 0; r < count; r += 1) {
        const plan = rng.pick(plans);
        const data = recordData(rng, plan);
        const searchText = buildRecordSearchText(plan.fields, data, plan.items, new Map(), plan.functionLookups);
        const recordId = Number(insertRecord.run(plan.definition.id, employeeId, JSON.stringify(data), searchText).lastInsertRowid);
        for (const filter of buildFilterRows(plan.fields, data)) {
          insertFilter.run(recordId, filter.field_id, employeeId, filter.v_text, filter.v_num, filter.v_date);
        }
        result.recordsAdded += 1;
      }
    }
  })();
  return result;
}
