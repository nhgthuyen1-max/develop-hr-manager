import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { audit, AuditData } from '../../lib/audit';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { untyped } from '../../lib/untyped-db';
import { VERSION_CONFLICT } from '../employees/service';
import { enrichData, Enrichment, Executor, filterRelationErrors, LinkedRef, ValueField } from '../catalogs/values';
import {
  assertValidRecordData,
  AttachedFileInfo,
  CatalogItemInfo,
  FieldDef,
  LookupItemInfo,
  RecordData,
  ValidatorContext,
} from './dynamic-validator';
import { assertFunctionNotManaged, assertRecordNotLinked, trainingCourseIdsOf } from '../training/managed';
import { buildFilterRows, buildRecordSearchText, replaceFilterValues } from './indexer';

export interface RecordDto {
  id: number;
  functionId: number;
  employeeId: number;
  staffCode: string;
  data: RecordData;
  /** Biểu ghi được liên kết (trường `lookup`), theo khóa trường. */
  refs: Record<string, LinkedRef>;
  /** Giá trị trường `lookup_attr` (tính khi đọc theo danh mục hiện hành, không lưu). */
  attrs: Record<string, unknown>;
  /** Lớp đào tạo sinh ra bản ghi này (chỉ đọc tại hồ sơ); null nếu không liên kết. */
  trainingCourseId: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

const nowIso = (): string => new Date().toISOString();
const parseData = (row: DbRow): RecordData => JSON.parse(row.data ?? '{}') as RecordData;

/** Nhật ký: trải phẳng `data` để UPDATE chỉ ghi các trường đổi (khóa trường là chữ thường nên không đụng `functionId`). */
export const recordAuditView = (row: DbRow): AuditData => ({ functionId: row.function_id, ...parseData(row) });

// ---------- nạp dữ liệu tham chiếu ----------

async function requireEmployee(tx: Tx, employeeId: number): Promise<{ id: number; staffCode: string }> {
  const { rows } = await sql<DbRow>`SELECT id, staff_code FROM employees WHERE id = ${employeeId} AND deleted_at IS NULL`.execute(tx);
  if (rows.length === 0) throw notFound('Không tìm thấy hồ sơ hoặc hồ sơ đã bị xóa');
  return { id: rows[0].id, staffCode: rows[0].staff_code };
}

async function requireFunction(tx: Tx, functionId: number, forWrite: boolean): Promise<void> {
  const { rows } = await sql<DbRow>`SELECT is_active FROM functions WHERE id = ${functionId} AND deleted_at IS NULL`.execute(tx);
  if (rows.length === 0) throw notFound('Không tìm thấy chức năng hoặc chức năng đã bị xóa');
  if (forWrite && rows[0].is_active !== 1) throw conflict('Chức năng đang bị tắt, không thêm/sửa bản ghi được');
}

async function loadFieldDefs(tx: Tx, functionId: number): Promise<FieldDef[]> {
  const { rows } = await sql<DbRow>`
    SELECT * FROM function_fields WHERE function_id = ${functionId} ORDER BY sort_order, id`.execute(tx);
  return rows.map((r) => ({
    id: r.id, key: r.key, label: r.label, type: r.type, required: r.required === 1,
    filterable: r.filterable === 1, options: JSON.parse(r.options ?? '{}'), deleted: r.deleted_at !== null,
  }));
}

async function loadItems(tx: Tx, fields: FieldDef[]): Promise<Map<number, CatalogItemInfo>> {
  const items = new Map<number, CatalogItemInfo>();
  const catalogIds = [...new Set(fields.filter((f) => f.type === 'catalog').map((f) => f.options.catalogId as number))];
  if (catalogIds.length === 0) return items;
  const { rows } = await sql<DbRow>`
    SELECT id, catalog_id, name, is_active, deleted_at FROM function_catalog_items
    WHERE catalog_id IN (${sql.join(catalogIds)})`.execute(tx);
  for (const r of rows) items.set(r.id, { catalogId: r.catalog_id, name: r.name, usable: r.is_active === 1 && r.deleted_at === null });
  return items;
}

/** Mục danh mục chung thuộc các loại mà trường `lookup` chưa xóa trỏ tới (gồm mục ẩn/xóa để giữ giá trị cũ). */
async function loadLookups(tx: Tx, fields: FieldDef[]): Promise<Map<number, LookupItemInfo>> {
  const lookups = new Map<number, LookupItemInfo>();
  const types = [...new Set(fields.filter((f) => f.type === 'lookup' && !f.deleted).map((f) => f.options.lookupType as string))];
  if (types.length === 0) return lookups;
  const { rows } = await sql<DbRow>`
    SELECT id, type, name, is_active, deleted_at FROM lookup_items WHERE type IN (${sql.join(types)})`.execute(tx);
  for (const r of rows) lookups.set(r.id, { type: r.type, name: r.name, usable: r.is_active === 1 && r.deleted_at === null });
  return lookups;
}

function fileIdsOf(fields: FieldDef[], ...sources: RecordData[]): number[] {
  const ids = new Set<number>();
  for (const f of fields) {
    if (f.type !== 'file' || f.deleted) continue;
    for (const source of sources) {
      const value = source[f.key];
      if (typeof value === 'number' && Number.isInteger(value)) ids.add(value);
    }
  }
  return [...ids];
}

const toValueFields = (fields: FieldDef[]): ValueField[] =>
  fields.filter((f) => !f.deleted).map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options as Record<string, unknown> }));

/** Kiểm tra kiểu từng trường rồi kiểm tra lọc phụ thuộc giữa các trường `lookup` (400 theo khóa trường). */
async function assertValidWithRelations(tx: Tx, ctx: ValidatorContext, input: unknown, existing: RecordData): Promise<RecordData> {
  const data = assertValidRecordData(ctx, input, existing);
  const errors = await filterRelationErrors(tx, toValueFields(ctx.fields), data, existing);
  if (Object.keys(errors).length > 0) throw badRequest('Dữ liệu không hợp lệ', errors);
  return data;
}

async function loadFiles(tx: Tx, ids: number[]): Promise<Map<number, AttachedFileInfo>> {
  const files = new Map<number, AttachedFileInfo>();
  if (ids.length === 0) return files;
  const { rows } = await sql<DbRow>`SELECT id, kind, record_id, original_name FROM files WHERE id IN (${sql.join(ids)})`.execute(tx);
  for (const r of rows) files.set(r.id, { kind: r.kind, recordId: r.record_id, originalName: r.original_name });
  return files;
}

async function buildContext(tx: Tx, functionId: number, recordId: number | null, input: unknown, existing: RecordData): Promise<ValidatorContext> {
  const fields = await loadFieldDefs(tx, functionId);
  const inputData = typeof input === 'object' && input !== null && !Array.isArray(input) ? (input as RecordData) : {};
  return { fields, items: await loadItems(tx, fields), lookups: await loadLookups(tx, fields), files: await loadFiles(tx, fileIdsOf(fields, inputData, existing)), recordId, };
}

/**
 * Nạp ngữ cảnh kiểm tra của một chức năng để dùng lại cho nhiều bản ghi (nhập Excel, chuyển đổi dữ liệu).
 * `existing` là dữ liệu các bản ghi sẽ dựng lại `search_text`, để nạp sẵn tên tệp đính kèm của chúng.
 */
export async function loadRecordContext(tx: Tx, functionId: number, existing: readonly RecordData[] = []): Promise<ValidatorContext> {
  const fields = await loadFieldDefs(tx, functionId);
  const fileIds = new Set<number>();
  for (const data of existing) for (const id of fileIdsOf(fields, data)) fileIds.add(id);
  return { fields, items: await loadItems(tx, fields), lookups: await loadLookups(tx, fields), files: await loadFiles(tx, [...fileIds]), recordId: null };
}

// ---------- ghi ----------

/** Gắn tệp của giá trị mới vào bản ghi; tệp bị thay/gỡ được nhả để job dọn tệp mồ côi xử lý. */
async function syncFiles(tx: Tx, ctx: ValidatorContext, recordId: number, before: RecordData, after: RecordData): Promise<void> {
  const oldIds = fileIdsOf(ctx.fields, before);
  const newIds = fileIdsOf(ctx.fields, after);
  for (const id of newIds) await sql`UPDATE files SET record_id = ${recordId} WHERE id = ${id}`.execute(tx);
  for (const id of oldIds.filter((x) => !newIds.includes(x))) {
    await sql`UPDATE files SET record_id = NULL WHERE id = ${id} AND record_id = ${recordId}`.execute(tx);
  }
}

async function reindex(tx: Tx, ctx: ValidatorContext, row: DbRow, data: RecordData): Promise<void> {
  await replaceFilterValues(tx, { id: row.id, employee_id: row.employee_id }, buildFilterRows(ctx.fields, data));
}

const searchTextOf = (ctx: ValidatorContext, data: RecordData): string =>
  buildRecordSearchText(ctx.fields, data, ctx.items, ctx.files, ctx.lookups);

/** Tùy chọn nội bộ cho bản ghi do Đào tạo, bồi dưỡng sinh ra/đồng bộ (không lộ ra API). */
export interface TrainingRecordOptions {
  /** Bỏ qua chặn "chức năng/bản ghi do Đào tạo quản lý" (DT-B06); chỉ module training truyền cờ này. */
  bypassTrainingGuard?: boolean;
  /** Chức năng đích đang tắt vẫn nhận bản ghi liên kết. */
  allowInactiveFunction?: boolean;
  /** Lớp đào tạo sinh ra bản ghi (ghi vào nhật ký `after.trainingCourseId`). */
  trainingCourseId?: number;
}

export interface CreateRecordOptions extends TrainingRecordOptions {
  /** Phiên nhập Excel sinh ra bản ghi (ghi vào nhật ký). */
  importJobId?: number;
  /** Ngữ cảnh đã nạp sẵn (`loadRecordContext`) để khỏi nạp lại cho từng dòng. */
  context?: ValidatorContext;
}

export interface UpdateRecordOptions extends TrainingRecordOptions {
  /** Ngữ cảnh đã nạp sẵn (`loadRecordContext`); `recordId` được đặt theo bản ghi đang sửa. */
  context?: ValidatorContext;
}

const trainingAuditExtra = (options: TrainingRecordOptions): AuditData =>
  options.trainingCourseId === undefined ? {} : { trainingCourseId: options.trainingCourseId };

/** Tạo bản ghi trong transaction của người gọi (dùng chung cho API và nhập Excel). */
export async function createRecordInTx(
  tx: Tx,
  actorId: number,
  employeeId: number,
  functionId: number,
  input: unknown,
  options: CreateRecordOptions = {},
): Promise<DbRow> {
  await requireEmployee(tx, employeeId);
  await requireFunction(tx, functionId, !options.allowInactiveFunction);
  if (!options.bypassTrainingGuard) await assertFunctionNotManaged(tx, functionId);
  const ctx = options.context ?? (await buildContext(tx, functionId, null, input, {}));
  const data = await assertValidWithRelations(tx, ctx, input, {});
  const row = await untyped(tx)
    .insertInto('function_records')
    .values({
      function_id: functionId,
      employee_id: employeeId,
      data: JSON.stringify(data),
      search_text: searchTextOf(ctx, data),
      created_by: actorId,
      updated_by: actorId,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  await syncFiles(tx, ctx, row.id, {}, data);
  await reindex(tx, ctx, row, data);
  await audit(tx, {
    userId: actorId, action: 'CREATE', entity: 'record', entityId: row.id, employeeId,
    importJobId: options.importJobId, after: { ...recordAuditView(row), ...trainingAuditExtra(options) },
    alwaysKeys: Object.keys(trainingAuditExtra(options)),
  });
  return row as DbRow;
}

async function loadLiveRecord(tx: Tx, employeeId: number, recordId: number): Promise<DbRow> {
  const { rows } = await sql<DbRow>`
    SELECT r.* FROM function_records r
    JOIN functions f ON f.id = r.function_id AND f.deleted_at IS NULL
    WHERE r.id = ${recordId} AND r.employee_id = ${employeeId} AND r.deleted_at IS NULL`.execute(tx);
  if (rows.length === 0) throw notFound('Không tìm thấy bản ghi');
  return rows[0];
}

/** Dạng chuẩn để so sánh dữ liệu không phụ thuộc thứ tự khóa. */
const canonical = (data: RecordData): string => JSON.stringify(Object.keys(data).sort().map((k) => [k, data[k]]));

/** Bản ghi liên kết với lớp đào tạo chỉ được đổi trường Tệp; đổi trường khác → 409 `RECORD_LINKED_TRAINING`. */
async function assertOnlyFilesChangedIfLinked(tx: Tx, ctx: ValidatorContext, recordId: number, before: RecordData, after: RecordData): Promise<void> {
  const fileKeys = new Set(ctx.fields.filter((f) => f.type === 'file').map((f) => f.key));
  const withoutFiles = (data: RecordData): RecordData => Object.fromEntries(Object.entries(data).filter(([key]) => !fileKeys.has(key)));
  if (canonical(withoutFiles(before)) === canonical(withoutFiles(after))) return;
  await assertRecordNotLinked(tx, recordId, 'sửa');
}

/**
 * Sửa bản ghi trong transaction: 404 → 409 version → 400 dữ liệu → ghi.
 * Trả `null` khi không có gì đổi (không tăng version, không audit).
 */
export async function updateRecordInTx(
  tx: Tx,
  actorId: number,
  employeeId: number,
  recordId: number,
  input: unknown,
  version: number,
  options: UpdateRecordOptions = {},
): Promise<DbRow | null> {
  await requireEmployee(tx, employeeId);
  const row = await loadLiveRecord(tx, employeeId, recordId);
  await requireFunction(tx, row.function_id, !options.allowInactiveFunction);
  if (version !== row.version) throw conflict('Bản ghi đã được người khác cập nhật, vui lòng tải lại', undefined, VERSION_CONFLICT);
  const existing = parseData(row);
  const ctx = options.context ? { ...options.context, recordId } : await buildContext(tx, row.function_id, recordId, input, existing);
  let data: RecordData;
  try {
    data = await assertValidWithRelations(tx, ctx, input, existing);
  } catch (error) {
    // Bản ghi liên kết với lớp: báo 409 "sửa ở lớp đào tạo" trước 400 dữ liệu (người dùng không thể sửa tại đây dù nhập đúng).
    if (error instanceof AppError && error.status === 400 && !options.bypassTrainingGuard) await assertRecordNotLinked(tx, recordId, 'sửa');
    throw error;
  }
  if (canonical(data) === canonical(existing)) return null;
  if (!options.bypassTrainingGuard) await assertOnlyFilesChangedIfLinked(tx, ctx, recordId, existing, data);
  const updated = await untyped(tx)
    .updateTable('function_records')
    .set({
      data: JSON.stringify(data),
      search_text: searchTextOf(ctx, data),
      version: row.version + 1,
      updated_at: nowIso(),
      updated_by: actorId,
    })
    .where('id', '=', recordId)
    .where('version', '=', row.version)
    .returningAll()
    .executeTakeFirst();
  if (!updated) throw conflict('Bản ghi đã được người khác cập nhật, vui lòng tải lại', undefined, VERSION_CONFLICT);
  await syncFiles(tx, ctx, recordId, existing, data);
  await reindex(tx, ctx, updated, data);
  await audit(tx, {
    userId: actorId, action: 'UPDATE', entity: 'record', entityId: recordId, employeeId,
    before: { ...recordAuditView(row), ...trainingAuditExtra(options) }, after: { ...recordAuditView(updated), ...trainingAuditExtra(options) },
    alwaysKeys: Object.keys(trainingAuditExtra(options)),
  });
  return updated as DbRow;
}

// ---------- đọc / API ----------

/** Chỉ trả giá trị của trường chưa xóa; giá trị của trường đã xóa nằm lại trong DB. */
function toDto(row: DbRow, staffCode: string, liveKeys: ReadonlySet<string>, enrichment: Enrichment, trainingCourseId: number | null): RecordDto {
  const data: RecordData = {};
  for (const [key, value] of Object.entries(parseData(row))) if (liveKeys.has(key)) data[key] = value;
  return {
    id: row.id, functionId: row.function_id, employeeId: row.employee_id, staffCode, data,
    refs: enrichment.refs, attrs: enrichment.attrs, trainingCourseId,
    version: row.version, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

const liveKeysOf = (fields: FieldDef[]): Set<string> => new Set(fields.filter((f) => !f.deleted).map((f) => f.key));

/** `refs`/`attrs` của nhiều bản ghi cùng chức năng: nạp biểu ghi liên kết theo lô (không N+1). */
async function enrichRows(tx: Executor, fields: FieldDef[], rows: DbRow[]): Promise<Enrichment[]> {
  const live = new Set(liveKeysOf(fields));
  const datas = rows.map((r) => Object.fromEntries(Object.entries(parseData(r)).filter(([key]) => live.has(key))));
  return enrichData(tx, toValueFields(fields), datas);
}

async function dtoFor(tx: Tx, employeeId: number, row: DbRow): Promise<RecordDto> {
  const employee = await requireEmployee(tx, employeeId);
  const fields = await loadFieldDefs(tx, row.function_id);
  const [enrichment] = await enrichRows(tx, fields, [row]);
  const courseIds = await trainingCourseIdsOf(tx, [row.id]);
  return toDto(row, employee.staffCode, liveKeysOf(fields), enrichment, courseIds.get(row.id) ?? null);
}

/** Sắp xếp: trường ngày (chưa xóa) đầu tiên giảm dần; không có thì theo ngày tạo giảm dần. */
function sortRecords(rows: DbRow[], fields: FieldDef[]): DbRow[] {
  const dateField = fields.find((f) => !f.deleted && f.type === 'date');
  const dateOf = (r: DbRow): string => {
    const v = dateField ? parseData(r)[dateField.key] : undefined;
    return typeof v === 'string' ? v : '';
  };
  return [...rows].sort((a, b) =>
    (dateField ? dateOf(b).localeCompare(dateOf(a)) : 0) || b.created_at.localeCompare(a.created_at) || b.id - a.id);
}

export async function listRecords(employeeId: number, functionId: number): Promise<{ data: RecordDto[] }> {
  const db = getDb();
  const employee = await requireEmployee(db as unknown as Tx, employeeId);
  await requireFunction(db as unknown as Tx, functionId, false);
  const fields = await loadFieldDefs(db as unknown as Tx, functionId);
  const { rows } = await sql<DbRow>`
    SELECT * FROM function_records
    WHERE employee_id = ${employeeId} AND function_id = ${functionId} AND deleted_at IS NULL`.execute(db);
  const live = liveKeysOf(fields);
  const sorted = sortRecords(rows, fields);
  const enrichments = await enrichRows(db, fields, sorted);
  const courseIds = await trainingCourseIdsOf(db, sorted.map((r) => r.id));
  return { data: sorted.map((r, i) => toDto(r, employee.staffCode, live, enrichments[i], courseIds.get(r.id) ?? null)) };
}

export async function getRecord(employeeId: number, recordId: number): Promise<RecordDto> {
  return getDb().transaction().execute(async (tx) => {
    await requireEmployee(tx, employeeId);
    return dtoFor(tx, employeeId, await loadLiveRecord(tx, employeeId, recordId));
  });
}

export async function createRecord(actorId: number, employeeId: number, functionId: number, data: unknown): Promise<RecordDto> {
  return getDb().transaction().execute(async (tx) => dtoFor(tx, employeeId, await createRecordInTx(tx, actorId, employeeId, functionId, data)));
}

export async function updateRecord(actorId: number, employeeId: number, recordId: number, data: unknown, version: number): Promise<RecordDto> {
  return getDb().transaction().execute(async (tx) => {
    const updated = await updateRecordInTx(tx, actorId, employeeId, recordId, data, version);
    return dtoFor(tx, employeeId, updated ?? (await loadLiveRecord(tx, employeeId, recordId)));
  });
}

/** Chức năng của bản ghi (để route kiểm tra `functionId` gửi kèm khi PATCH). */
export async function functionIdOfRecord(employeeId: number, recordId: number): Promise<number> {
  return (await loadLiveRecord(getDb() as unknown as Tx, employeeId, recordId)).function_id;
}
