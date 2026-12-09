import { sql } from 'kysely';
import { audit } from '../../lib/audit';
import { AppError, badRequest, conflict } from '../../lib/errors';
import type { DbRow, Tx } from '../../lib/soft-delete';
import type { TrainingLinkStatus } from '../../db/schema';
import { validateRecordData, type RecordData, type ValidatorContext } from '../records/dynamic-validator';
import { createRecordInTx, loadRecordContext, recordAuditView, updateRecordInTx, type TrainingRecordOptions } from '../records/service';
import {
  effectiveFieldMap, isLinkTypeCode, LINK_TYPE_NAMES, MAP_KEYS, resolveTarget,
  type FieldMap, type LinkTarget, type LinkTypeCode, type MapKey, type TargetResolution,
} from './link-target';
import { COURSE_KEY_OF_MAP_KEY } from './validation';

/** Dữ liệu một lớp đủ để đồng bộ bản ghi liên kết (không cần đọc lại DB; dùng được cho lớp vừa sửa chưa ghi). */
export interface SyncInput {
  id: number;
  employeeId: number;
  typeCode: string;
  completed: boolean;
  className: string;
  startDate: string | null;
  endDate: string | null;
  schoolName: string | null;
  linkData: Record<string, unknown>;
  linkedRecordId: number | null;
}

export interface SyncOutcome {
  linkedRecordId: number | null;
  linkStatus: TrainingLinkStatus;
  /** Bản ghi liên kết được tạo/sửa/xóa mềm trong lần đồng bộ này. */
  changed: boolean;
}

const parseData = (row: DbRow): RecordData => JSON.parse(row.data ?? '{}') as RecordData;
const nowIso = (): string => new Date().toISOString();

/** Giá trị của lớp đổ sang trường đích theo `fieldMap`; chỉ khóa mà lớp có giá trị (END_YEAR = năm của ngày kết thúc). */
function mappedValues(input: SyncInput, fieldMap: FieldMap): RecordData {
  const source: Record<MapKey, string | number | null> = {
    SCHOOL: input.schoolName,
    END_DATE: input.endDate,
    END_YEAR: input.endDate ? Number(input.endDate.slice(0, 4)) : null,
    START_DATE: input.startDate,
    CLASS_NAME: input.className,
  };
  const values: RecordData = {};
  for (const key of MAP_KEYS) {
    const fieldKey = fieldMap[key];
    if (fieldKey !== undefined && source[key] !== null && source[key] !== '') values[fieldKey] = source[key];
  }
  return values;
}

/** Dữ liệu bản ghi mong muốn: `linkData` ghi đè bởi giá trị của lớp ở trường ánh xạ (G5: giá trị của lớp thắng). */
export const desiredData = (input: SyncInput, fieldMap: FieldMap): RecordData => ({ ...input.linkData, ...mappedValues(input, fieldMap) });

/** Khóa lỗi của trường đích → khóa trên API: trường ánh xạ về trường của lớp, còn lại `linkData.<key>`. */
export function remapErrors(errors: Record<string, string>, fieldMap: FieldMap): Record<string, string> {
  const courseKeyOf = new Map(MAP_KEYS.flatMap((k) => (fieldMap[k] === undefined ? [] : [[fieldMap[k] as string, COURSE_KEY_OF_MAP_KEY[k]] as const])));
  const out: Record<string, string> = {};
  for (const [key, message] of Object.entries(errors)) {
    const mapped = courseKeyOf.get(key) ?? `linkData.${key}`;
    if (!(mapped in out)) out[mapped] = message;
  }
  return out;
}

/** `linkData` chỉ nhận trường đích chưa xóa, không phải Tệp/`lookup_attr`; loại không liên kết thì phải rỗng. */
export function assertLinkDataShape(target: LinkTarget | null, linkable: boolean, linkData: Record<string, unknown>): void {
  const keys = Object.keys(linkData);
  if (!linkable) {
    if (keys.length > 0) throw badRequest('Dữ liệu không hợp lệ', { linkData: 'Loại hình này không liên kết sang hồ sơ' });
    return;
  }
  if (!target) return;
  const errors: Record<string, string> = {};
  for (const key of keys) {
    const field = target.fields.find((f) => f.key === key);
    if (!field) errors[`linkData.${key}`] = `Trường không có trong chức năng "${target.functionName}"`;
    else if (field.type === 'file') errors[`linkData.${key}`] = 'Trường Tệp đính kèm tại hồ sơ, không nhập ở lớp đào tạo';
    else if (field.type === 'lookup_attr') errors[`linkData.${key}`] = 'Trường chỉ đọc, không nhập được';
  }
  if (Object.keys(errors).length > 0) throw badRequest('Dữ liệu không hợp lệ', errors);
}

/** Ngữ cảnh kiểm tra bản ghi đích: trường Tệp/`lookup_attr` không bắt buộc (không nhập ở lớp); `relaxRequired` bỏ cả "bắt buộc" (lớp chưa hoàn thành). */
export function relaxContext(ctx: ValidatorContext, relaxRequired: boolean): ValidatorContext {
  const fields = ctx.fields.map((f) => (relaxRequired || f.type === 'file' || f.type === 'lookup_attr' ? { ...f, required: false } : f));
  return { ...ctx, fields };
}

async function linkContext(tx: Tx, functionId: number, existing: DbRow | undefined, relaxRequired: boolean): Promise<ValidatorContext> {
  return relaxContext(await loadRecordContext(tx, functionId, existing ? [parseData(existing)] : []), relaxRequired);
}

async function liveLinkedRecord(tx: Tx, input: SyncInput): Promise<DbRow | undefined> {
  if (input.linkedRecordId === null) return undefined;
  const { rows } = await sql<DbRow>`SELECT * FROM function_records WHERE id = ${input.linkedRecordId} AND employee_id = ${input.employeeId} AND deleted_at IS NULL`.execute(tx);
  return rows[0];
}

/** Xóa mềm bản ghi liên kết (audit DELETE kèm lý do). */
async function dropRecord(tx: Tx, actorId: number, input: SyncInput, record: DbRow, reason: string): Promise<void> {
  await sql`UPDATE function_records SET deleted_at = ${nowIso()}, deleted_by = ${actorId} WHERE id = ${record.id}`.execute(tx);
  await audit(tx, {
    userId: actorId, action: 'DELETE', entity: 'record', entityId: record.id, employeeId: input.employeeId,
    before: recordAuditView(record), after: { reason, trainingCourseId: input.id },
  });
}

const recordOptions = (input: SyncInput, importJobId?: number): TrainingRecordOptions & { importJobId?: number } =>
  ({ bypassTrainingGuard: true, allowInactiveFunction: true, trainingCourseId: input.id, importJobId });

async function withRemappedErrors<T>(fieldMap: FieldMap, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof AppError && err.status === 400 && err.details) {
      throw badRequest(err.message, remapErrors(err.details as Record<string, string>, fieldMap));
    }
    throw err;
  }
}

/** Giữ giá trị trường Tệp đã đính kèm ở bản ghi hiện có khi ghi đè phần còn lại. */
function withAttachedFiles(target: LinkTarget, data: RecordData, current: DbRow): RecordData {
  const existing = parseData(current);
  const files: RecordData = {};
  for (const f of target.fields) if (f.type === 'file' && existing[f.key] !== undefined) files[f.key] = existing[f.key];
  return { ...data, ...files };
}

const unavailable = (typeCode: LinkTypeCode, reason: string): AppError =>
  conflict(`Chưa cấu hình nơi nhận cho loại hình '${LINK_TYPE_NAMES[typeCode]}' — báo quản trị viên (Quản trị › Nguồn dữ liệu tiêu chí). ${reason}`, undefined, 'TRAINING_LINK_UNAVAILABLE');

/** Lớp không có bản ghi liên kết: loại không liên kết hoặc chưa hoàn thành. Xóa mềm bản ghi cũ (nếu có). */
async function withoutRecord(tx: Tx, actorId: number, input: SyncInput, current: DbRow | undefined, reason: string, status: TrainingLinkStatus): Promise<SyncOutcome> {
  if (current) await dropRecord(tx, actorId, input, current, reason);
  return { linkedRecordId: null, linkStatus: status, changed: current !== undefined };
}

/** Đích, ánh xạ và ngữ cảnh kiểm tra nạp sẵn một lần cho cả lô lớp mới cùng loại hình (nhập Excel). */
export interface SyncPrepared {
  resolution: TargetResolution;
  fieldMap: FieldMap;
  /** Ngữ cảnh của chức năng đích (chưa nới "bắt buộc"). */
  context: ValidatorContext | null;
}

export async function prepareSync(tx: Tx, typeCode: LinkTypeCode): Promise<SyncPrepared> {
  const resolution = await resolveTarget(tx, typeCode);
  if (!resolution.target) return { resolution, fieldMap: {}, context: null };
  const fieldMap = (await effectiveFieldMap(tx, typeCode, resolution.target)).fieldMap;
  return { resolution, fieldMap, context: await loadRecordContext(tx, resolution.target.functionId) };
}

/**
 * Đồng bộ bản ghi liên kết của một lớp (PLAN-DAO-TAO 3.3), trong transaction của người gọi. Không ghi cột liên kết của lớp:
 * người gọi lưu `linkedRecordId`/`linkStatus` trả về. Lỗi kiểm tra → 400 theo khóa của lớp/`linkData.<key>`.
 */
export async function syncCourseRecord(tx: Tx, actorId: number, input: SyncInput, importJobId?: number, prepared?: SyncPrepared): Promise<SyncOutcome> {
  const current = await liveLinkedRecord(tx, input);
  if (!isLinkTypeCode(input.typeCode)) {
    assertLinkDataShape(null, false, input.linkData);
    return withoutRecord(tx, actorId, input, current, 'đổi loại hình lớp đào tạo', 'NO_LINK');
  }
  const resolution = prepared?.resolution ?? await resolveTarget(tx, input.typeCode);
  if (!resolution.target) {
    if (input.completed) throw unavailable(input.typeCode, resolution.reason);
    return withoutRecord(tx, actorId, input, current, 'lớp đào tạo chưa hoàn thành', 'NOT_COMPLETED');
  }
  const target = resolution.target;
  assertLinkDataShape(target, true, input.linkData);
  const fieldMap = prepared?.fieldMap ?? (await effectiveFieldMap(tx, input.typeCode, target)).fieldMap;
  const data = desiredData(input, fieldMap);

  if (!input.completed) {
    const { errors } = validateRecordData(prepared?.context ? relaxContext(prepared.context, true) : await linkContext(tx, target.functionId, undefined, true), data);
    if (Object.keys(errors).length > 0) throw badRequest('Dữ liệu không hợp lệ', remapErrors(errors, fieldMap));
    return withoutRecord(tx, actorId, input, current, 'lớp đào tạo chuyển sang chưa hoàn thành', 'NOT_COMPLETED');
  }

  return withRemappedErrors(fieldMap, async () => {
    if (current && current.function_id === target.functionId) {
      const context = await linkContext(tx, target.functionId, current, false);
      const updated = await updateRecordInTx(tx, actorId, input.employeeId, current.id, withAttachedFiles(target, data, current), current.version,
        { ...recordOptions(input, importJobId), context });
      return { linkedRecordId: current.id, linkStatus: 'LINKED' as const, changed: updated !== null };
    }
    if (current) await dropRecord(tx, actorId, input, current, 'đổi loại hình lớp đào tạo');
    const context = prepared?.context ? relaxContext(prepared.context, false) : await linkContext(tx, target.functionId, undefined, false);
    const created = await createRecordInTx(tx, actorId, input.employeeId, target.functionId, data, { ...recordOptions(input, importJobId), context });
    return { linkedRecordId: created.id as number, linkStatus: 'LINKED' as const, changed: true };
  });
}

export interface ResyncResult { resynced: number; unchanged: number }

/**
 * Đồng bộ lại mọi lớp đã hoàn thành của một loại hình sau khi đổi ánh xạ (PUT link-config). Một lớp lỗi → 409
 * `TRAINING_RESYNC_FAILED` (nêu lớp và lỗi) để người gọi ROLLBACK, không đổi gì.
 */
export async function resyncType(tx: Tx, actorId: number, typeCode: LinkTypeCode): Promise<ResyncResult> {
  const { rows } = await sql<DbRow>`
    SELECT c.id, c.employee_id, c.completed, c.class_name, c.start_date, c.end_date, c.school_name, c.link_data, c.linked_record_id, e.staff_code
    FROM training_courses c
    JOIN lookup_items it ON it.id = c.type_item_id AND it.type = 'LOAI_HINH_DAO_TAO' AND it.code = ${typeCode}
    JOIN employees e ON e.id = c.employee_id AND e.deleted_at IS NULL
    WHERE c.deleted_at IS NULL AND c.completed = 1 ORDER BY c.id`.execute(tx);
  const result: ResyncResult = { resynced: 0, unchanged: 0 };
  for (const row of rows) {
    const input: SyncInput = {
      id: row.id, employeeId: row.employee_id, typeCode, completed: true, className: row.class_name, startDate: row.start_date,
      endDate: row.end_date, schoolName: row.school_name, linkData: JSON.parse(row.link_data || '{}'), linkedRecordId: row.linked_record_id,
    };
    try {
      const outcome = await syncCourseRecord(tx, actorId, input);
      await tx.updateTable('training_courses').set({ linked_record_id: outcome.linkedRecordId, link_status: outcome.linkStatus }).where('id', '=', row.id).execute();
      if (outcome.changed) result.resynced += 1; else result.unchanged += 1;
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      throw conflict(`Không đồng bộ lại được lớp "${row.class_name}" của Mã CBVC ${row.staff_code}: ${err.message}. Cấu hình chưa được lưu.`,
        { courseId: row.id, staffCode: row.staff_code, className: row.class_name, errors: err.details }, 'TRAINING_RESYNC_FAILED');
    }
  }
  return result;
}
