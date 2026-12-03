import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { age, todayVN } from '../../lib/age';
import { audit, AuditData } from '../../lib/audit';
import { isUniqueViolationOn } from '../../lib/db-errors';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { untyped } from '../../lib/untyped-db';
import type { AuthUser } from '../../middleware/auth';
import { assertStaffCodeAvailable, recordStaffCodeChange } from './staff-code-change';
import { EMPLOYEE_FIELDS, EmployeeFieldDef, EmployeeInput, EmployeeValue, EmployeeValues } from './schemas';

export const ID_NUMBER_DUPLICATE = 'ID_NUMBER_DUPLICATE';
export const VERSION_CONFLICT = 'VERSION_CONFLICT';

const nowIso = (): string => new Date().toISOString();

// ---------- ánh xạ dòng DB <-> giá trị API ----------

/** Giá trị mọi trường thông tin chung (camelCase) của một dòng `employees`, chưa gồm Mã CBVC. */
export function rowToValues(row: DbRow): EmployeeValues {
  const values: EmployeeValues = {};
  for (const f of EMPLOYEE_FIELDS) values[f.key] = row[f.column] ?? null;
  return values;
}

function valuesToColumns(values: EmployeeValues): Record<string, EmployeeValue> {
  const columns: Record<string, EmployeeValue> = {};
  for (const f of EMPLOYEE_FIELDS) if (f.key in values) columns[f.column] = values[f.key];
  return columns;
}

/** Dữ liệu ghi nhật ký (gồm Mã CBVC, không gồm version/search_text). */
export const auditViewOfEmployee = (row: DbRow): AuditData => ({ staffCode: row.staff_code, ...rowToValues(row) });

/** Văn bản tìm kiếm không dấu: họ tên + bí danh + mã + mã 2 + điện thoại + CCCD. */
export function buildSearchText(staffCode: string, v: EmployeeValues): string {
  const parts = [v.fullName, v.alias, staffCode, v.code2, v.phone, v.idNumber];
  return normalize(parts.filter((p) => p !== null && p !== undefined).join(' '));
}

// ---------- kiểm tra nghiệp vụ (US-04) ----------

type Errors = Record<string, string>;
const changedAny = (changed: ReadonlySet<string> | null, ...keys: string[]): boolean =>
  changed === null || keys.some((k) => changed.has(k));

function checkDates(next: EmployeeValues, changed: ReadonlySet<string> | null, errors: Errors): void {
  const dob = next.dateOfBirth as string;
  if (changedAny(changed, 'dateOfBirth')) {
    if (dob > todayVN()) errors.dateOfBirth = 'Ngày sinh không được ở tương lai';
    else if (age(dob) < 18) errors.dateOfBirth = 'Nhân sự phải đủ 18 tuổi';
  }
  const { officialDate, startDate, leftDate } = next as Record<string, string | null>;
  if (changedAny(changed, 'officialDate', 'startDate') && officialDate && startDate && officialDate < startDate) {
    errors.officialDate = 'Ngày làm chính thức không được trước ngày vào làm';
  }
  if (changedAny(changed, 'leftDate', 'startDate') && leftDate && startDate && leftDate < startDate) {
    errors.leftDate = 'Ngày nghỉ việc không được trước ngày vào làm';
  }
}

async function checkReference(tx: Tx, f: EmployeeFieldDef, id: number, errors: Errors): Promise<void> {
  const table = f.kind === 'unit' ? 'units' : f.kind === 'department' ? 'departments' : 'lookup_items';
  const { rows } = await sql<DbRow>`SELECT * FROM ${sql.table(table)} WHERE id = ${id}`.execute(tx);
  const row = rows[0];
  if (!row || row.deleted_at) errors[f.key] = `${f.label} không tồn tại hoặc đã bị xóa`;
  else if (f.kind === 'lookup' && row.type !== f.lookupType) errors[f.key] = `${f.label} không đúng loại danh mục`;
  else if (row.is_active !== 1) errors[f.key] = `${f.label} đã bị ẩn, hãy chọn mục khác`;
}

async function checkReferences(
  tx: Tx,
  next: EmployeeValues,
  changed: ReadonlySet<string> | null,
  errors: Errors,
): Promise<void> {
  for (const f of EMPLOYEE_FIELDS) {
    const id = next[f.key];
    if (f.kind === 'unit' || f.kind === 'department' || f.kind === 'lookup') {
      if (typeof id === 'number' && changedAny(changed, f.key)) await checkReference(tx, f, id, errors);
    }
  }
  if (errors.unitId || errors.departmentId || !changedAny(changed, 'unitId', 'departmentId')) return;
  const { rows } = await sql<{ unit_id: number }>`
    SELECT unit_id FROM departments WHERE id = ${next.departmentId as number}`.execute(tx);
  if (rows.length > 0 && rows[0].unit_id !== next.unitId) errors.departmentId = 'Khoa/phòng không thuộc đơn vị đã chọn';
}

/**
 * Kiểm tra bản ghi sau khi gộp. `changed` = các khóa vừa đổi (null = tạo mới, kiểm tra tất cả):
 * quy tắc chỉ chạy khi trường liên quan đổi nên sửa một trường không bị chặn bởi dữ liệu cũ.
 */
export async function validateEmployeeRules(
  tx: Tx,
  next: EmployeeValues,
  changed: ReadonlySet<string> | null,
): Promise<void> {
  const errors: Errors = {};
  checkDates(next, changed, errors);
  await checkReferences(tx, next, changed, errors);
  if (Object.keys(errors).length > 0) throw badRequest('Dữ liệu không hợp lệ', errors);
}

async function assertIdNumberFree(tx: Tx, idNumber: EmployeeValue, selfId: number | null): Promise<void> {
  if (typeof idNumber !== 'string') return;
  const { rows } = await sql`
    SELECT 1 FROM employees WHERE id_number = ${idNumber} AND deleted_at IS NULL AND id <> ${selfId ?? 0}`.execute(tx);
  if (rows.length > 0) {
    const message = 'Số CCCD/CMND đã thuộc hồ sơ khác';
    throw conflict(message, { idNumber: message }, ID_NUMBER_DUPLICATE);
  }
}

/** Vi phạm UNIQUE do 2 request đồng thời → 409 giống kiểm tra ở ứng dụng. */
function mapUniqueViolation(err: unknown): unknown {
  if (isUniqueViolationOn(err, 'employees.staff_code')) {
    const message = 'Mã CBVC đã tồn tại';
    return conflict(message, { staffCode: message }, 'STAFF_CODE_DUPLICATE');
  }
  if (isUniqueViolationOn(err, 'employees.id_number')) {
    const message = 'Số CCCD/CMND đã thuộc hồ sơ khác';
    return conflict(message, { idNumber: message }, ID_NUMBER_DUPLICATE);
  }
  return err;
}

// ---------- tạo / sửa ----------

export function withDefaults(input: EmployeeInput): EmployeeValues {
  const values: EmployeeValues = {};
  for (const f of EMPLOYEE_FIELDS) values[f.key] = input[f.key] ?? null;
  values.status = input.status ?? 'WORKING';
  return values;
}

export interface EmployeeWriteOptions {
  /** Phiên nhập Excel sinh ra thay đổi (ghi vào nhật ký). */
  importJobId?: number;
}

/** Tạo hồ sơ trong transaction của người gọi (dùng chung cho API và nhập Excel). */
export async function createEmployeeInTx(
  tx: Tx,
  actorId: number,
  staffCode: string,
  values: EmployeeValues,
  options: EmployeeWriteOptions = {},
) {
  await validateEmployeeRules(tx, values, null);
  await assertStaffCodeAvailable(tx, staffCode);
  await assertIdNumberFree(tx, values.idNumber, null);
  const row = await untyped(tx)
    .insertInto('employees')
    .values({
      ...valuesToColumns(values),
      staff_code: staffCode,
      search_text: buildSearchText(staffCode, values),
      created_by: actorId,
      updated_by: actorId,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  await audit(tx, {
    userId: actorId,
    action: 'CREATE',
    entity: 'employee',
    entityId: row.id,
    employeeId: row.id,
    importJobId: options.importJobId,
    after: auditViewOfEmployee(row),
  });
  return row as DbRow;
}

export async function createEmployee(actorId: number, input: EmployeeInput & { staffCode: string }) {
  try {
    const id = await getDb()
      .transaction()
      .execute(async (tx) => (await createEmployeeInTx(tx, actorId, input.staffCode, withDefaults(input))).id as number);
    return await getEmployeeDetail(id);
  } catch (err) {
    throw mapUniqueViolation(err);
  }
}

function diffValues(current: EmployeeValues, input: EmployeeInput): EmployeeValues {
  const changes: EmployeeValues = {};
  for (const f of EMPLOYEE_FIELDS) {
    const value = input[f.key];
    if (value !== undefined && value !== current[f.key]) changes[f.key] = value;
  }
  return changes;
}

/**
 * Sửa hồ sơ trong transaction: 404 → 403 (đổi mã không phải ADMIN) → 409 version → kiểm tra → ghi.
 * Trả `null` khi không có gì thay đổi (không tăng version, không audit).
 */
export async function updateEmployeeInTx(
  tx: Tx,
  actor: Pick<AuthUser, 'id' | 'role'>,
  id: number,
  input: EmployeeInput & { version: number; staffCode?: string },
  options: EmployeeWriteOptions = {},
): Promise<DbRow | null> {
  const { rows } = await sql<DbRow>`SELECT * FROM employees WHERE id = ${id} AND deleted_at IS NULL`.execute(tx);
  const row = rows[0];
  if (!row) throw notFound('Không tìm thấy hồ sơ hoặc hồ sơ đã bị xóa');

  const codeChanged = input.staffCode !== undefined && input.staffCode !== row.staff_code;
  if (codeChanged && actor.role !== 'ADMIN') throw forbidden('Chỉ ADMIN được đổi Mã CBVC');
  if (input.version !== row.version) {
    throw conflict('Hồ sơ đã được người khác cập nhật, vui lòng tải lại', undefined, VERSION_CONFLICT);
  }

  const current = rowToValues(row);
  const changes = diffValues(current, input);
  if (!codeChanged && Object.keys(changes).length === 0) return null;

  const next = { ...current, ...changes };
  await validateEmployeeRules(tx, next, new Set(Object.keys(changes)));
  if ('idNumber' in changes) await assertIdNumberFree(tx, next.idNumber, id);
  const staffCode = codeChanged ? (input.staffCode as string) : (row.staff_code as string);
  if (codeChanged) await recordStaffCodeChange(tx, id, row.staff_code, staffCode, actor.id);

  const updated = await untyped(tx)
    .updateTable('employees')
    .set({
      ...valuesToColumns(changes),
      staff_code: staffCode,
      search_text: buildSearchText(staffCode, next),
      version: row.version + 1,
      updated_at: nowIso(),
      updated_by: actor.id,
    })
    .where('id', '=', id)
    .where('version', '=', row.version)
    .returningAll()
    .executeTakeFirst();
  if (!updated) throw conflict('Hồ sơ đã được người khác cập nhật, vui lòng tải lại', undefined, VERSION_CONFLICT);
  await audit(tx, {
    userId: actor.id,
    action: 'UPDATE',
    entity: 'employee',
    entityId: id,
    employeeId: id,
    importJobId: options.importJobId,
    before: auditViewOfEmployee(row),
    after: auditViewOfEmployee(updated),
  });
  return updated as DbRow;
}

export async function updateEmployee(
  actor: Pick<AuthUser, 'id' | 'role'>,
  id: number,
  input: EmployeeInput & { version: number; staffCode?: string },
) {
  try {
    await getDb().transaction().execute((tx) => updateEmployeeInTx(tx, actor, id, input));
  } catch (err) {
    throw mapUniqueViolation(err);
  }
  return getEmployeeDetail(id);
}

// ---------- đọc ----------

export interface RefObject {
  id: number;
  code: string;
  name: string;
  /** Đã xóa mềm — giao diện hiển thị tên kèm "(đã xóa)". */
  deleted: boolean;
}
type RefMap = Map<string, RefObject>;

const refKey = (kind: 'units' | 'departments' | 'lookup_items', id: number): string => `${kind}:${id}`;
const refName = (f: EmployeeFieldDef): string => f.key.replace(/Id$/, '');
const refTable = (f: EmployeeFieldDef) =>
  f.kind === 'unit' ? 'units' : f.kind === 'department' ? 'departments' : 'lookup_items';

/** Nạp tên đơn vị/khoa/danh mục cho nhiều dòng bằng 3 truy vấn (kể cả mục đã xóa mềm). */
export async function loadRefs(rows: DbRow[]): Promise<RefMap> {
  const ids = { units: new Set<number>(), departments: new Set<number>(), lookup_items: new Set<number>() };
  for (const row of rows) {
    for (const f of EMPLOYEE_FIELDS) {
      if (f.kind !== 'unit' && f.kind !== 'department' && f.kind !== 'lookup') continue;
      if (row[f.column] !== null) ids[refTable(f)].add(row[f.column]);
    }
  }
  const map: RefMap = new Map();
  for (const [table, set] of Object.entries(ids) as ['units' | 'departments' | 'lookup_items', Set<number>][]) {
    if (set.size === 0) continue;
    const { rows: found } = await sql<DbRow>`
      SELECT id, code, name, deleted_at FROM ${sql.table(table)} WHERE id IN (${sql.join([...set])})`.execute(getDb());
    for (const r of found) map.set(refKey(table, r.id), { id: r.id, code: r.code, name: r.name, deleted: r.deleted_at !== null });
  }
  return map;
}

function refsOf(row: DbRow, refs: RefMap, keys: ReadonlySet<string> | null): Record<string, RefObject | null> {
  const out: Record<string, RefObject | null> = {};
  for (const f of EMPLOYEE_FIELDS) {
    if (f.kind !== 'unit' && f.kind !== 'department' && f.kind !== 'lookup') continue;
    if (keys && !keys.has(f.key)) continue;
    out[refName(f)] = row[f.column] === null ? null : (refs.get(refKey(refTable(f), row[f.column])) ?? null);
  }
  return out;
}

const photoUrlOf = (row: DbRow): string | null => (row.photo_file_id === null ? null : `/api/employees/${row.id}/photo`);

const SUMMARY_REFS: ReadonlySet<string> = new Set(['unitId', 'departmentId', 'employeeTypeId', 'positionId', 'professionalTitleId']);

/** Dòng trong danh sách: thông tin chính + tên đơn vị/khoa/loại/chức vụ/chức danh. */
export function toSummary(row: DbRow, refs: RefMap) {
  return {
    id: row.id as number,
    staffCode: row.staff_code as string,
    fullName: row.full_name as string,
    alias: row.alias as string | null,
    gender: row.gender as string,
    dateOfBirth: row.date_of_birth as string,
    age: age(row.date_of_birth),
    status: row.status as string,
    photoUrl: photoUrlOf(row),
    ...refsOf(row, refs, SUMMARY_REFS),
  };
}

/** Hồ sơ đầy đủ: mọi cột (camelCase, id danh mục) + đối tượng tên danh mục + version. */
export function toDetail(row: DbRow, refs: RefMap) {
  return {
    id: row.id as number,
    staffCode: row.staff_code as string,
    ...rowToValues(row),
    age: age(row.date_of_birth),
    photoFileId: row.photo_file_id as number | null,
    photoUrl: photoUrlOf(row),
    version: row.version as number,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    ...refsOf(row, refs, null),
  };
}

async function detailOf(row: DbRow) {
  return toDetail(row, await loadRefs([row]));
}

export async function getEmployeeDetail(id: number) {
  const row = await getDb()
    .selectFrom('employees')
    .selectAll()
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  if (!row) throw notFound('Không tìm thấy hồ sơ hoặc hồ sơ đã bị xóa');
  return detailOf(row);
}

export async function getEmployeeByCode(staffCode: string) {
  const row = await getDb()
    .selectFrom('employees')
    .selectAll()
    .where('staff_code', '=', staffCode)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  if (!row) throw notFound('Không có hồ sơ nào mang Mã CBVC này');
  return detailOf(row);
}
