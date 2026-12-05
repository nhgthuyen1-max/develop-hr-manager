import { sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { todayVN } from '../../lib/age';
import { badRequest } from '../../lib/errors';
import { addTableSheet, CellValue, createWorkbook, formatDateVN, uniqueSheetName, workbookToBuffer } from '../../lib/excel';
import { normalizeStaffCode } from '../../lib/staff-code';
import type { DbRow } from '../../lib/soft-delete';
import { enrichData, Enrichment, ValueField } from '../catalogs/values';
import { buildEmployeeFilterQuery, ListEmployeesQuery, listEmployeesQueryObject, SORTS, withAgeRangeCheck } from './list-query';
import { loadRefs, RefObject } from './service';
import { EMPLOYEE_FIELDS, EmployeeFieldDef } from './schemas';

export const EXPORT_MAX_EMPLOYEES = 5000;
export const EXPORT_MAX_FUNCTIONS = 5;
const EMPLOYEE_SHEET = 'Nhân sự';

const functionIdList = z
  .string()
  .trim()
  .transform((v) => (v === '' ? [] : v.split(',')))
  .pipe(
    z
      .array(z.string().regex(/^[1-9]\d*$/, 'Mã chức năng không hợp lệ').transform(Number))
      .max(EXPORT_MAX_FUNCTIONS, `Chỉ xuất tối đa ${EXPORT_MAX_FUNCTIONS} chức năng`)
      .refine((ids) => new Set(ids).size === ids.length, 'Mã chức năng bị lặp'),
  );

/** Cùng bộ lọc như danh sách + `functions=1,3` (tối đa 5 chức năng). Phân trang bị bỏ qua. */
export const exportQuerySchema = withAgeRangeCheck(listEmployeesQueryObject.extend({ functions: functionIdList.optional() }));
export type ExportQuery = z.infer<typeof exportQuerySchema>;

export const exportFileName = (today = todayVN()): string => `danh-sach-nhan-su-${today.replace(/-/g, '')}.xlsx`;

const GENDER_LABEL: Record<string, string> = { MALE: 'Nam', FEMALE: 'Nữ' };
const STATUS_LABEL: Record<string, string> = { WORKING: 'Đang làm việc', LEFT: 'Đã nghỉ việc' };

function employeeCell(def: EmployeeFieldDef, row: DbRow, refs: Map<string, RefObject>): CellValue {
  const value = row[def.column];
  if (value === null || value === undefined) return null;
  switch (def.kind) {
    case 'date': return formatDateVN(value);
    case 'gender': return GENDER_LABEL[value] ?? value;
    case 'status': return STATUS_LABEL[value] ?? value;
    case 'unit': return refs.get(`units:${value}`)?.name ?? null;
    case 'department': return refs.get(`departments:${value}`)?.name ?? null;
    case 'lookup': return refs.get(`lookup_items:${value}`)?.name ?? null;
    default: return value;
  }
}

async function loadEmployees(query: ListEmployeesQuery): Promise<DbRow[]> {
  const { qb } = await buildEmployeeFilterQuery(query);
  const { total } = await qb.select((eb) => eb.fn.countAll<number>().as('total')).executeTakeFirstOrThrow();
  if (Number(total) > EXPORT_MAX_EMPLOYEES) {
    throw badRequest(`Có ${total} nhân sự, vượt giới hạn ${EXPORT_MAX_EMPLOYEES}. Vui lòng thu hẹp bộ lọc`);
  }
  let rowsQuery = qb.selectAll();
  if (query.q) rowsQuery = rowsQuery.orderBy(sql`CASE WHEN staff_code = ${normalizeStaffCode(query.q)} THEN 0 ELSE 1 END`);
  return rowsQuery.orderBy(sql.raw(SORTS[query.sort])).orderBy('id').execute() as Promise<DbRow[]>;
}

function addEmployeeSheet(workbook: ReturnType<typeof createWorkbook>, rows: DbRow[], refs: Map<string, RefObject>): void {
  const headers = ['Mã CBVC', ...EMPLOYEE_FIELDS.map((f) => f.label)];
  addTableSheet(workbook, EMPLOYEE_SHEET, headers, rows.map((row) => [row.staff_code, ...EMPLOYEE_FIELDS.map((f) => employeeCell(f, row, refs))]));
}

interface FunctionSheetData {
  name: string;
  fields: DbRow[];
}

async function loadFunctionSheets(functionIds: number[]): Promise<FunctionSheetData[]> {
  const sheets: FunctionSheetData[] = [];
  for (const id of functionIds) {
    const { rows } = await sql<DbRow>`SELECT id, name FROM functions WHERE id = ${id} AND deleted_at IS NULL`.execute(getDb());
    if (rows.length === 0) throw badRequest('Chức năng không tồn tại hoặc đã bị xóa', { functions: `Chức năng ${id} không tồn tại hoặc đã bị xóa` });
    const { rows: fields } = await sql<DbRow>`
      SELECT * FROM function_fields WHERE function_id = ${id} AND deleted_at IS NULL ORDER BY sort_order, id`.execute(getDb());
    sheets.push({ name: rows[0].name, fields: fields.map((f) => ({ ...f, options: JSON.parse(f.options ?? '{}') })) });
  }
  return sheets;
}

async function loadCatalogNames(fields: DbRow[]): Promise<Map<number, string>> {
  const catalogIds = [...new Set(fields.filter((f) => f.type === 'catalog').map((f) => f.options.catalogId as number))];
  const names = new Map<number, string>();
  if (catalogIds.length === 0) return names;
  const { rows } = await sql<DbRow>`SELECT id, name FROM function_catalog_items WHERE catalog_id IN (${sql.join(catalogIds)})`.execute(getDb());
  for (const r of rows) names.set(r.id, r.name);
  return names;
}

async function loadFileNames(ids: number[]): Promise<Map<number, string>> {
  const names = new Map<number, string>();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const { rows } = await sql<DbRow>`SELECT id, original_name FROM files WHERE id IN (${sql.join(chunk)})`.execute(getDb());
    for (const r of rows) names.set(r.id, r.original_name);
  }
  return names;
}

type NameLookup = { items: Map<number, string>; files: Map<number, string> };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Giá trị hiện hành của trường `lookup_attr` (đích có thể là văn bản, số, ngày, có/không). */
function attrCell(value: unknown): CellValue {
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  if (typeof value === 'string' && ISO_DATE.test(value)) return formatDateVN(value);
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

function functionCell(field: DbRow, value: unknown, lookup: NameLookup, enrichment: Enrichment): CellValue {
  if (field.type === 'lookup_attr') return attrCell(enrichment.attrs[field.key]);
  if (field.type === 'lookup') return enrichment.refs[field.key]?.display ?? null;
  if (value === null || value === undefined) return null;
  switch (field.type) {
    case 'date': return typeof value === 'string' ? formatDateVN(value) : null;
    case 'checkbox': return typeof value === 'boolean' ? (value ? 'Có' : 'Không') : null;
    case 'catalog': return typeof value === 'number' ? (lookup.items.get(value) ?? null) : null;
    case 'file': return typeof value === 'number' ? (lookup.files.get(value) ?? null) : null;
    case 'number': return typeof value === 'number' ? value : null;
    default: return typeof value === 'string' ? value : null;
  }
}

async function addFunctionSheet(
  workbook: ReturnType<typeof createWorkbook>,
  usedNames: Set<string>,
  functionId: number,
  sheet: FunctionSheetData,
  employeeQuery: Awaited<ReturnType<typeof buildEmployeeFilterQuery>>['qb'],
  employees: Map<number, { order: number; row: DbRow }>,
): Promise<void> {
  const records = (await getDb()
    .selectFrom('function_records')
    .select(['id', 'employee_id', 'data', 'created_at'])
    .where('function_id', '=', functionId)
    .where('deleted_at', 'is', null)
    .where('employee_id', 'in', employeeQuery.select('employees.id'))
    .execute()) as DbRow[];
  records.sort((a, b) => employees.get(a.employee_id)!.order - employees.get(b.employee_id)!.order || a.created_at.localeCompare(b.created_at) || a.id - b.id);
  const parsed = records.map((r) => JSON.parse(r.data) as Record<string, unknown>);
  const fileIds = new Set<number>();
  for (const data of parsed) for (const f of sheet.fields) if (f.type === 'file' && typeof data[f.key] === 'number') fileIds.add(data[f.key] as number);
  const lookup: NameLookup = { items: await loadCatalogNames(sheet.fields), files: await loadFileNames([...fileIds]) };
  const enrichments = await enrichData(getDb(), sheet.fields as ValueField[], parsed);
  const headers = ['Mã CBVC', 'Họ tên', ...sheet.fields.map((f) => f.label)];
  const rows = records.map((record, i) => {
    const employee = employees.get(record.employee_id)!.row;
    return [employee.staff_code, employee.full_name, ...sheet.fields.map((f) => functionCell(f, parsed[i][f.key], lookup, enrichments[i]))];
  });
  const name = uniqueSheetName(sheet.name, usedNames);
  usedNames.add(name);
  addTableSheet(workbook, name, headers, rows);
}

/** Xuất `.xlsx` theo bộ lọc danh sách (US-13): sheet "Nhân sự" + tối đa 5 sheet chức năng. */
export async function buildEmployeeExport(query: ExportQuery): Promise<Buffer> {
  const functionIds = query.functions ?? [];
  const functionSheets = await loadFunctionSheets(functionIds);
  const rows = await loadEmployees(query);
  const refs = await loadRefs(rows);
  const workbook = createWorkbook();
  addEmployeeSheet(workbook, rows, refs);
  if (functionSheets.length > 0) {
    const { qb } = await buildEmployeeFilterQuery(query);
    const employees = new Map(rows.map((row, order) => [row.id as number, { order, row }]));
    const usedNames = new Set([EMPLOYEE_SHEET]);
    for (const [index, sheet] of functionSheets.entries()) {
      await addFunctionSheet(workbook, usedNames, functionIds[index], sheet, qb, employees);
    }
  }
  return workbookToBuffer(workbook);
}
