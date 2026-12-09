import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { ConversionStatus } from '../db/schema';
import { audit } from '../lib/audit';
import { normalize } from '../lib/normalize';
import type { DbRow, Tx } from '../lib/soft-delete';
import {
  effectiveFieldMap, LINK_TYPE_CODES, LINK_TYPE_NAMES, resolveTarget,
  type FieldMap, type LinkTarget, type LinkTypeCode,
} from '../modules/training/link-target';

export const TRAINING_CONVERSION_NAME = 'TRAINING_FROM_RECORDS_V1';

const TYPE_CATALOG = 'LOAI_HINH_DAO_TAO';
const CLASS_NAME_MAX = 300;
const SAMPLE_SIZE = 10;
const INSERT_CHUNK = 200;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

type Exec = Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface TrainingTypeStat {
  typeCode: LinkTypeCode;
  typeName: string;
  functionId: number;
  functionName: string;
  levelFieldKey: string;
  /** Khóa trường ánh xạ đang dùng (nguồn của lớp → khóa trường đích). */
  fieldMap: FieldMap;
  courses: number;
  /** Số lớp sinh từ bản ghi đã xóa mềm (hoặc của nhân sự đã xóa mềm không tính: chỉ bản ghi có `deleted_at`). */
  softDeletedRecords: number;
  /** Số bản ghi không có giá trị trường mức → tên lớp "<loại hình> (dữ liệu cũ)". */
  emptyLevel: number;
  sampleNames: string[];
}

export interface TrainingConversionDetails {
  courses: number;
  types: TrainingTypeStat[];
  skipped: { typeCode: LinkTypeCode; reason: string }[];
  reason?: string;
}

export interface TrainingConversionReport {
  /** `ALREADY`: đã chuyển trước đó; còn lại là trạng thái ghi vào `data_conversions`. */
  status: ConversionStatus | 'ALREADY';
  reason?: string;
  details?: TrainingConversionDetails;
}

const asId = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) ? value : null);
const asText = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);

/** Tên mục theo id (kể cả mục đã xóa/ẩn) cho trường mức và trường "chuyên ngành" dạng danh mục. */
async function loadItemNames(tx: Exec): Promise<Map<number, string>> {
  const { rows } = await sql<{ id: number; name: string }>`SELECT id, name FROM lookup_items`.execute(tx);
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Trường văn bản/danh mục có nhãn chứa "chuyên ngành" (không phải trường mức) — trường đầu tiên theo thứ tự trường. */
function majorFieldOf(target: LinkTarget): { key: string; type: string } | null {
  const field = target.fields.find((f) => f.id !== target.levelFieldId && (f.type === 'text' || f.type === 'lookup') && normalize(f.label).includes('chuyen nganh'));
  return field ? { key: field.key, type: field.type } : null;
}

function displayValue(value: unknown, type: string, names: Map<number, string>): string | null {
  if (type === 'text') return asText(value)?.trim() ?? null;
  const id = asId(value);
  return id === null ? null : names.get(id) ?? null;
}

/** Tên lớp tự đặt (PLAN-DAO-TAO 3.4): `<mức>` + ` — <chuyên ngành>`; mức trống → `<loại hình> (dữ liệu cũ)`; cắt ≤ 300 ký tự. */
export function legacyClassName(typeName: string, level: string | null, major: string | null): string {
  const base = level === null ? `${typeName} (dữ liệu cũ)` : major === null ? level : `${level} — ${major}`;
  return base.slice(0, CLASS_NAME_MAX);
}

interface PlannedCourse {
  row: Record<string, unknown>;
  emptyLevel: boolean;
  softDeleted: boolean;
}

/** Dữ liệu bản ghi trừ Tệp; bỏ khóa không còn là trường nhập được của chức năng đích (xóa/`lookup_attr`) để lớp đồng bộ lại hợp lệ. */
function linkDataOf(data: Record<string, unknown>, target: LinkTarget): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    const field = target.fields.find((f) => f.key === key);
    if (field && field.type !== 'file' && field.type !== 'lookup_attr') out[key] = value;
  }
  return out;
}

function planCourse(record: DbRow, typeItemId: number, typeName: string, target: LinkTarget, fieldMap: FieldMap, names: Map<number, string>): PlannedCourse {
  const data = JSON.parse(record.data || '{}') as Record<string, unknown>;
  const levelId = asId(data[target.levelFieldKey]);
  const level = levelId === null ? null : names.get(levelId) ?? null;
  const majorField = majorFieldOf(target);
  const major = majorField ? displayValue(data[majorField.key], majorField.type, names) : null;
  const className = legacyClassName(typeName, level, major);
  const school = fieldMap.SCHOOL === undefined ? null : asText(data[fieldMap.SCHOOL]);
  const endRaw = fieldMap.END_DATE === undefined ? null : data[fieldMap.END_DATE];
  const endDate = typeof endRaw === 'string' && ISO_DATE.test(endRaw) ? endRaw : null;
  return {
    emptyLevel: level === null,
    softDeleted: record.deleted_at !== null,
    row: {
      employee_id: record.employee_id, type_item_id: typeItemId, class_name: className, start_date: null, end_date: endDate,
      school_name: school, cost: null, dossier_date: null, completed: 1, link_data: JSON.stringify(linkDataOf(data, target)),
      linked_record_id: record.id, link_status: 'LINKED', search_text: normalize([className, school, typeName].filter(Boolean).join(' ')), version: 1,
      created_at: record.created_at, created_by: record.created_by, updated_at: record.updated_at, updated_by: record.updated_by,
      deleted_at: record.deleted_at, deleted_by: record.deleted_by,
    },
  };
}

async function insertCourses(tx: Exec, rows: Record<string, unknown>[]): Promise<void> {
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    await tx.insertInto('training_courses').values(rows.slice(i, i + INSERT_CHUNK)).execute();
  }
}

/** Mọi bản ghi (kể cả đã xóa mềm, kể cả của nhân sự đã xóa mềm) của chức năng đích, theo id. */
async function loadRecords(tx: Exec, functionId: number): Promise<DbRow[]> {
  const { rows } = await sql<DbRow>`
    SELECT id, employee_id, data, created_at, created_by, updated_at, updated_by, deleted_at, deleted_by
    FROM function_records WHERE function_id = ${functionId} ORDER BY id`.execute(tx);
  return rows;
}

async function convertType(tx: Exec, typeCode: LinkTypeCode, target: LinkTarget, names: Map<number, string>): Promise<TrainingTypeStat> {
  const typeName = LINK_TYPE_NAMES[typeCode];
  const item = (await sql<{ id: number; name: string }>`SELECT id, name FROM lookup_items WHERE type = ${TYPE_CATALOG} AND code = ${typeCode}`.execute(tx)).rows[0];
  const { fieldMap } = await effectiveFieldMap(tx as unknown as Tx, typeCode, target);
  const planned = (await loadRecords(tx, target.functionId)).map((r) => planCourse(r, item.id, item.name, target, fieldMap, names));
  await insertCourses(tx, planned.map((p) => p.row));
  return {
    typeCode, typeName, functionId: target.functionId, functionName: target.functionName, levelFieldKey: target.levelFieldKey, fieldMap,
    courses: planned.length, softDeletedRecords: planned.filter((p) => p.softDeleted).length, emptyLevel: planned.filter((p) => p.emptyLevel).length,
    sampleNames: planned.slice(0, SAMPLE_SIZE).map((p) => String(p.row.class_name)),
  };
}

async function recordStatus(tx: Exec, status: ConversionStatus, details: object): Promise<void> {
  await sql`INSERT INTO data_conversions (name, status, details) VALUES (${TRAINING_CONVERSION_NAME}, ${status}, ${JSON.stringify(details)})`.execute(tx);
}

/** Cài mới = chưa có nhân sự lẫn bản ghi chức năng nào. */
async function isFreshInstall(tx: Exec): Promise<boolean> {
  const { rows } = await sql<{ n: number }>`SELECT (SELECT COUNT(*) FROM employees) + (SELECT COUNT(*) FROM function_records) AS n`.execute(tx);
  return Number(rows[0].n) === 0;
}

/** Hai loại hình cùng trỏ một chức năng thì chỉ loại đầu nhận bản ghi (mỗi bản ghi liên kết đúng 1 lớp). */
async function resolveTargets(tx: Exec): Promise<{ targets: [LinkTypeCode, LinkTarget][]; skipped: TrainingConversionDetails['skipped'] }> {
  const targets: [LinkTypeCode, LinkTarget][] = [];
  const skipped: TrainingConversionDetails['skipped'] = [];
  for (const typeCode of LINK_TYPE_CODES) {
    const resolution = await resolveTarget(tx as unknown as Tx, typeCode);
    if (!resolution.target) {
      skipped.push({ typeCode, reason: resolution.reason });
      continue;
    }
    const sameTarget = targets.find(([, t]) => t.functionId === resolution.target.functionId);
    if (sameTarget) skipped.push({ typeCode, reason: `Trùng chức năng đích "${resolution.target.functionName}" với loại hình ${sameTarget[0]}` });
    else targets.push([typeCode, resolution.target]);
  }
  return { targets, skipped };
}

/**
 * Chuyển đổi `TRAINING_FROM_RECORDS_V1` (PLAN-DAO-TAO 2.4, DT-US8) trong transaction của migration 010: mỗi bản ghi của chức năng đích
 * (Trình độ chuyên môn / Lý luận chính trị / Chứng chỉ quản lý) → đúng 1 lớp liên kết. Không đụng `function_records`.
 * Lỗi bất kỳ → ném lỗi để migration ROLLBACK toàn bộ. Cài mới hoặc không có chức năng đích nào → `NOT_NEEDED`.
 */
export async function runTrainingConversion(tx: Exec): Promise<TrainingConversionReport> {
  const done = (await sql`SELECT 1 FROM data_conversions WHERE name = ${TRAINING_CONVERSION_NAME}`.execute(tx)).rows;
  if (done.length > 0) return { status: 'ALREADY', reason: 'Đã xử lý trước đó, không chạy lại' };
  if (await isFreshInstall(tx)) {
    await recordStatus(tx, 'NOT_NEEDED', { reason: 'Cài mới: chưa có dữ liệu cần chuyển' });
    return { status: 'NOT_NEEDED', reason: 'Cài mới' };
  }
  const { targets, skipped } = await resolveTargets(tx);
  if (targets.length === 0) {
    const details: TrainingConversionDetails = { courses: 0, types: [], skipped, reason: 'Không có chức năng đích nào' };
    await recordStatus(tx, 'NOT_NEEDED', details);
    return { status: 'NOT_NEEDED', reason: details.reason, details };
  }
  const names = await loadItemNames(tx);
  const types: TrainingTypeStat[] = [];
  for (const [typeCode, target] of targets) types.push(await convertType(tx, typeCode, target, names));
  const details: TrainingConversionDetails = { courses: types.reduce((n, t) => n + t.courses, 0), types, skipped };
  await recordStatus(tx, 'DONE', details);
  await audit(tx as unknown as Tx, {
    userId: null, action: 'UPDATE', entity: 'dataConversion',
    after: {
      name: TRAINING_CONVERSION_NAME, status: 'DONE', courses: details.courses,
      byType: Object.fromEntries(types.map((t) => [t.typeCode, { courses: t.courses, softDeletedRecords: t.softDeletedRecords, emptyLevel: t.emptyLevel }])),
      skipped: skipped.map((s) => s.typeCode),
    },
  });
  return { status: 'DONE', details };
}

/** Các dòng báo cáo dry-run để in ra màn hình. */
export function formatTrainingReport(report: TrainingConversionReport): string[] {
  const d = report.details;
  if (!d || report.status === 'ALREADY' || (report.status === 'NOT_NEEDED' && d.types.length === 0 && d.skipped.length === 0)) {
    return [`Trạng thái: ${report.status}${report.reason ? ` — ${report.reason}` : ''}`];
  }
  const lines = [`Trạng thái: ${report.status}. Tổng số lớp sẽ tạo: ${d.courses}`];
  for (const t of d.types) {
    lines.push(`${t.typeName} (${t.typeCode}) <- chức năng "${t.functionName}" (trường mức: ${t.levelFieldKey})`);
    lines.push(`  Số lớp sẽ tạo: ${t.courses} (từ bản ghi đã xóa mềm: ${t.softDeletedRecords}); bản ghi trống mức: ${t.emptyLevel}`);
    const map = Object.entries(t.fieldMap).map(([from, to]) => `${from} -> ${to}`);
    lines.push(`  Ánh xạ trường: ${map.length > 0 ? map.join(', ') : '(không có)'}`);
    lines.push(`  Tên lớp mẫu: ${t.sampleNames.length > 0 ? t.sampleNames.map((n) => `"${n}"`).join('; ') : '(không có)'}`);
  }
  for (const s of d.skipped) lines.push(`Bỏ qua ${LINK_TYPE_NAMES[s.typeCode]} (${s.typeCode}): ${s.reason}`);
  return lines;
}
