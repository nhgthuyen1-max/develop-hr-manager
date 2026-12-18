import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import type { TrainingLinkStatus } from '../../db/schema';
import { audit, type AuditData } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { VERSION_CONFLICT } from '../employees/service';
import type { CourseScope, ForeignContent } from '../training-reports/constants';
import { syncCourseRecord, type SyncInput, type SyncPrepared } from './sync';
import {
  assertDateOrder, assertForeignContent, cleanLinkData, loadTrainingType, requireTrainingType,
  type BulkCourseInput, type CourseValues, type CreateCourseInput, type LookupTypeItem, type UpdateCourseInput,
} from './validation';

export interface CourseDto {
  id: number;
  employeeId: number;
  staffCode: string;
  fullName: string;
  type: LookupTypeItem;
  className: string;
  startDate: string | null;
  endDate: string | null;
  schoolName: string | null;
  cost: number | null;
  dossierDate: string | null;
  completed: boolean;
  linkData: Record<string, unknown>;
  linkStatus: TrainingLinkStatus;
  scope: CourseScope | null;
  foreignContent: ForeignContent | null;
  costOther: number | null;
  note: string | null;
  linkedRecord: { id: number; functionId: number; functionName: string } | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

const nowIso = (): string => new Date().toISOString();

// ---------- đọc ----------

const SELECT_COURSE = sql`
  SELECT c.*, e.staff_code, e.full_name, it.code AS type_code, it.name AS type_name,
         r.function_id AS record_function_id, f.name AS record_function_name
  FROM training_courses c
  JOIN employees e ON e.id = c.employee_id
  JOIN lookup_items it ON it.id = c.type_item_id
  LEFT JOIN function_records r ON r.id = c.linked_record_id AND r.deleted_at IS NULL
  LEFT JOIN functions f ON f.id = r.function_id`;

function toDto(row: DbRow): CourseDto {
  return {
    id: row.id, employeeId: row.employee_id, staffCode: row.staff_code, fullName: row.full_name,
    type: { id: row.type_item_id, code: row.type_code, name: row.type_name },
    className: row.class_name, startDate: row.start_date, endDate: row.end_date, schoolName: row.school_name, cost: row.cost,
    dossierDate: row.dossier_date, completed: row.completed === 1, linkData: JSON.parse(row.link_data || '{}'),
    linkStatus: row.link_status,
    scope: row.scope, foreignContent: row.foreign_content, costOther: row.cost_other, note: row.note,
    linkedRecord: row.linked_record_id !== null && row.record_function_id !== null
      ? { id: row.linked_record_id, functionId: row.record_function_id, functionName: row.record_function_name } : null,
    version: row.version, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

async function requireEmployee(tx: Tx | ReturnType<typeof getDb>, employeeId: number): Promise<void> {
  const { rows } = await sql<DbRow>`SELECT id FROM employees WHERE id = ${employeeId} AND deleted_at IS NULL`.execute(tx);
  if (rows.length === 0) throw notFound('Không tìm thấy hồ sơ hoặc hồ sơ đã bị xóa');
}

async function dtoOf(tx: Tx, id: number): Promise<CourseDto> {
  const { rows } = await sql<DbRow>`${SELECT_COURSE} WHERE c.id = ${id}`.execute(tx);
  return toDto(rows[0]);
}

async function loadLiveCourse(tx: Tx, id: number): Promise<DbRow> {
  const { rows } = await sql<DbRow>`SELECT * FROM training_courses WHERE id = ${id} AND deleted_at IS NULL`.execute(tx);
  if (rows.length === 0) throw notFound('Không tìm thấy lớp đào tạo hoặc lớp đã bị xóa');
  return rows[0];
}

export async function getCourse(id: number): Promise<CourseDto> {
  const { rows } = await sql<DbRow>`${SELECT_COURSE} WHERE c.id = ${id} AND c.deleted_at IS NULL`.execute(getDb());
  if (rows.length === 0) throw notFound('Không tìm thấy lớp đào tạo hoặc lớp đã bị xóa');
  return toDto(rows[0]);
}

/** Lớp chưa xóa của một nhân sự: ngày bắt đầu giảm dần (trống xuống cuối), rồi id. */
export async function listEmployeeCourses(employeeId: number): Promise<{ data: CourseDto[] }> {
  const db = getDb();
  await requireEmployee(db, employeeId);
  const { rows } = await sql<DbRow>`${SELECT_COURSE}
    WHERE c.employee_id = ${employeeId} AND c.deleted_at IS NULL
    ORDER BY c.start_date IS NULL, c.start_date DESC, c.id`.execute(db);
  return { data: rows.map(toDto) };
}

// ---------- ghi ----------

const valuesOf = (row: DbRow): CourseValues => ({
  typeItemId: row.type_item_id, className: row.class_name, startDate: row.start_date, endDate: row.end_date, schoolName: row.school_name,
  cost: row.cost, dossierDate: row.dossier_date, completed: row.completed === 1, linkData: JSON.parse(row.link_data || '{}'),
  scope: row.scope, foreignContent: row.foreign_content, costOther: row.cost_other, note: row.note,
});

const sortedJson = (values: CourseValues): string =>
  JSON.stringify({ ...values, linkData: Object.fromEntries(Object.entries(values.linkData).sort(([a], [b]) => a.localeCompare(b))) });

const searchTextOf = (values: CourseValues, type: LookupTypeItem): string =>
  normalize([values.className, values.schoolName, values.note, type.name].filter(Boolean).join(' '));

const auditView = (values: CourseValues, linkStatus: TrainingLinkStatus, linkedRecordId: number | null): AuditData =>
  ({ ...values, linkData: values.linkData, linkStatus, linkedRecordId });

/** Đồng bộ bản ghi liên kết rồi lưu `linkedRecordId`/`linkStatus` của lớp. */
async function syncAndStore(
  tx: Tx, actorId: number, id: number, employeeId: number, type: LookupTypeItem, values: CourseValues, linkedRecordId: number | null,
  options: Pick<CreateCourseOptions, 'importJobId' | 'prepared'> = {},
) {
  const input: SyncInput = {
    id, employeeId, typeCode: type.code, completed: values.completed, className: values.className, startDate: values.startDate,
    endDate: values.endDate, schoolName: values.schoolName, linkData: values.linkData, linkedRecordId,
  };
  const outcome = await syncCourseRecord(tx, actorId, input, options.importJobId, options.prepared);
  await tx.updateTable('training_courses').set({ linked_record_id: outcome.linkedRecordId, link_status: outcome.linkStatus }).where('id', '=', id).execute();
  return outcome;
}

export interface CreateCourseOptions {
  /** Phiên nhập Excel sinh ra lớp (ghi vào nhật ký lớp và bản ghi liên kết). */
  importJobId?: number;
  /** Nơi nhận nạp sẵn (nhập hàng loạt) để khỏi tra lại từng dòng. */
  prepared?: SyncPrepared;
  /** Mục loại hình đã kiểm tra sẵn. */
  type?: LookupTypeItem;
}

/** Tạo lớp + đồng bộ bản ghi liên kết + audit trong transaction của người gọi (API và nhập Excel dùng chung). */
export async function createCourseInTx(tx: Tx, actorId: number, input: CreateCourseInput, options: CreateCourseOptions = {}): Promise<number> {
  await requireEmployee(tx, input.employeeId);
  const type = options.type ?? await requireTrainingType(tx, input.typeItemId);
  const values: CourseValues = {
    typeItemId: input.typeItemId, className: input.className, startDate: input.startDate ?? null, endDate: input.endDate ?? null,
    schoolName: input.schoolName ?? null, cost: input.cost ?? null, dossierDate: input.dossierDate ?? null,
    completed: input.completed ?? true, linkData: cleanLinkData(input.linkData),
    scope: input.scope ?? null, foreignContent: input.foreignContent ?? null, costOther: input.costOther ?? null, note: input.note ?? null,
  };
  assertDateOrder(values);
  assertForeignContent(values);
  const row = await tx.insertInto('training_courses').values({
    employee_id: input.employeeId, type_item_id: values.typeItemId, class_name: values.className, start_date: values.startDate,
    end_date: values.endDate, school_name: values.schoolName, cost: values.cost, dossier_date: values.dossierDate,
    completed: values.completed ? 1 : 0, link_data: JSON.stringify(values.linkData), search_text: searchTextOf(values, type),
    scope: values.scope, foreign_content: values.foreignContent, cost_other: values.costOther, note: values.note,
    created_by: actorId, updated_by: actorId,
  }).returning('id').executeTakeFirstOrThrow();
  const outcome = await syncAndStore(tx, actorId, row.id, input.employeeId, type, values, null, options);
  await audit(tx, {
    userId: actorId, action: 'CREATE', entity: 'trainingCourse', entityId: row.id, employeeId: input.employeeId,
    importJobId: options.importJobId, after: auditView(values, outcome.linkStatus, outcome.linkedRecordId),
  });
  return row.id;
}

export async function createCourse(actorId: number, input: CreateCourseInput): Promise<CourseDto> {
  return getDb().transaction().execute(async (tx) => dtoOf(tx, await createCourseInTx(tx, actorId, input)));
}

/** Gộp các trường gửi lên (PATCH) vào giá trị hiện có; `linkData` gửi lên thay toàn bộ phần văn bằng. */
function mergeValues(current: CourseValues, input: UpdateCourseInput): CourseValues {
  const pick = <K extends keyof CourseValues>(key: K, value: CourseValues[K] | undefined): CourseValues[K] => (value === undefined ? current[key] : value);
  return {
    typeItemId: pick('typeItemId', input.typeItemId),
    className: pick('className', input.className),
    startDate: pick('startDate', input.startDate),
    endDate: pick('endDate', input.endDate),
    schoolName: pick('schoolName', input.schoolName),
    cost: pick('cost', input.cost),
    dossierDate: pick('dossierDate', input.dossierDate),
    completed: pick('completed', input.completed),
    linkData: input.linkData === undefined ? current.linkData : cleanLinkData(input.linkData),
    scope: pick('scope', input.scope),
    foreignContent: pick('foreignContent', input.foreignContent),
    costOther: pick('costOther', input.costOther),
    note: pick('note', input.note),
  };
}

/** Sửa lớp: 404 → 409 version → 400 → ghi + đồng bộ. Không có thay đổi → 200, không tăng version, không audit. */
export async function updateCourse(actorId: number, id: number, input: UpdateCourseInput): Promise<CourseDto> {
  return getDb().transaction().execute(async (tx) => {
    const row = await loadLiveCourse(tx, id);
    if (input.employeeId !== undefined && input.employeeId !== row.employee_id) {
      throw badRequest('Dữ liệu không hợp lệ', { employeeId: 'Không đổi được nhân sự của lớp đào tạo' });
    }
    await requireEmployee(tx, row.employee_id);
    if (input.version !== row.version) throw conflict('Lớp đào tạo đã được người khác cập nhật, vui lòng tải lại', undefined, VERSION_CONFLICT);
    const before = valuesOf(row);
    const next = mergeValues(before, input);
    const type = next.typeItemId === before.typeItemId ? await loadTrainingType(tx, next.typeItemId) : await requireTrainingType(tx, next.typeItemId);
    assertDateOrder(next);
    assertForeignContent(next);
    if (sortedJson(next) === sortedJson(before)) return dtoOf(tx, id);

    const updated = await tx.updateTable('training_courses').set({
      type_item_id: next.typeItemId, class_name: next.className, start_date: next.startDate, end_date: next.endDate, school_name: next.schoolName,
      cost: next.cost, dossier_date: next.dossierDate, completed: next.completed ? 1 : 0, link_data: JSON.stringify(next.linkData),
      scope: next.scope, foreign_content: next.foreignContent, cost_other: next.costOther, note: next.note,
      search_text: searchTextOf(next, type), version: row.version + 1, updated_at: nowIso(), updated_by: actorId,
    }).where('id', '=', id).where('version', '=', row.version).returning('id').executeTakeFirst();
    if (!updated) throw conflict('Lớp đào tạo đã được người khác cập nhật, vui lòng tải lại', undefined, VERSION_CONFLICT);
    const outcome = await syncAndStore(tx, actorId, id, row.employee_id, type, next, row.linked_record_id);
    await audit(tx, {
      userId: actorId, action: 'UPDATE', entity: 'trainingCourse', entityId: id, employeeId: row.employee_id,
      before: auditView(before, row.link_status, row.linked_record_id), after: auditView(next, outcome.linkStatus, outcome.linkedRecordId),
    });
    return dtoOf(tx, id);
  });
}

/** Mã lỗi theo vị trí khi người thứ `index` trong danh sách không dùng được. */
async function assertBulkEmployees(tx: Tx, employeeIds: number[]): Promise<void> {
  const unique = new Set(employeeIds);
  if (unique.size !== employeeIds.length) {
    const errors: Record<string, string> = {};
    const seen = new Set<number>();
    employeeIds.forEach((id, index) => {
      if (seen.has(id)) errors[`employeeIds.${index}`] = 'Nhân sự bị trùng trong danh sách';
      seen.add(id);
    });
    throw badRequest('Dữ liệu không hợp lệ', errors);
  }
  const { rows } = await sql<DbRow>`SELECT id FROM employees WHERE deleted_at IS NULL AND id IN (${sql.join(employeeIds)})`.execute(tx);
  const live = new Set(rows.map((r) => r.id as number));
  const errors: Record<string, string> = {};
  employeeIds.forEach((id, index) => {
    if (!live.has(id)) errors[`employeeIds.${index}`] = 'Không tìm thấy hồ sơ hoặc hồ sơ đã bị xóa';
  });
  if (Object.keys(errors).length > 0) throw badRequest('Dữ liệu không hợp lệ', errors);
}

/** Thêm 1 lớp cho nhiều người (Q6): mỗi người một lớp + audit riêng, cùng một transaction — 1 người lỗi thì không tạo lớp nào. */
export async function createCoursesBulk(actorId: number, input: BulkCourseInput): Promise<{ created: number[] }> {
  const { employeeIds, ...shared } = input;
  return getDb().transaction().execute(async (tx) => {
    await assertBulkEmployees(tx, employeeIds);
    const type = await requireTrainingType(tx, input.typeItemId);
    const created: number[] = [];
    for (const employeeId of employeeIds) created.push(await createCourseInTx(tx, actorId, { ...shared, employeeId }, { type }));
    return { created };
  });
}
