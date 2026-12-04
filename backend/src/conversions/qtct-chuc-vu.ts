import type { Kysely, Transaction } from 'kysely';
import { sql } from 'kysely';
import type { Logger } from 'pino';
import { getDb } from '../db/connection';
import type { ConversionStatus, Database } from '../db/schema';
import { audit } from '../lib/audit';
import { SYSTEM_POSITION_CODE } from '../lib/code-list';
import { normalize } from '../lib/normalize';
import type { DbRow, Tx } from '../lib/soft-delete';
import { untyped } from '../lib/untyped-db';
import { fieldAuditView } from '../modules/functions/fields-service';
import { uniqueSlug } from '../modules/functions/slug';
import type { RecordData } from '../modules/records/dynamic-validator';
import { buildRecordSearchText, rebuildFieldIndex } from '../modules/records/indexer';
import { loadRecordContext } from '../modules/records/service';

export const QTCT_CONVERSION_NAME = 'QTCT_CHUC_VU_V1';
const FUNCTION_CODE = 'qua_trinh_cong_tac';
const POSITION_KEY = 'chuc_vu';
const LEGACY_KEY = 'chuc_vu_ghi_cu';
const TITLE_KEY = 'chuc_danh';
const EXCLUDED_TYPE_CODE = 'NGHIVIEC';
const TOP_PENDING = 20;

/** Tên gọi phổ biến → mã chức vụ đích (G10); chỉ áp dụng khi mã đích tồn tại. Khóa đã chuẩn hóa. */
const COMMON_NAMES: Readonly<Record<string, string>> = {
  'pho khoa': 'PHOTRUONGKHOA',
  'pho phong': 'PHOTRUONGPHONG',
  ddt: 'DIEUDUONGTRUONG',
  'dieu duong truong khoa': 'DIEUDUONGTRUONG',
  'ktv truong': 'KYTHUATVIENTRUONG',
};

type Executor = Kysely<Database> | Transaction<Database>;

export interface ConversionStats {
  total: number;
  matched: number;
  assignedNone: number;
  pending: number;
}

export interface PendingText {
  text: string;
  count: number;
}

interface RecordUpdate {
  id: number;
  data: RecordData;
}

type Plan =
  | { kind: 'ALREADY'; status: ConversionStatus }
  | { kind: 'NOT_NEEDED' | 'SKIPPED'; reason: string }
  | {
      kind: 'CONVERT';
      functionId: number;
      field: DbRow;
      stats: ConversionStats;
      topPending: PendingText[];
      updates: RecordUpdate[];
      oldData: RecordData[];
    };

export interface ConversionReport {
  /** `PENDING` = chưa chuyển (dry-run hoặc đang chạy); còn lại là trạng thái đã/sẽ ghi vào `data_conversions`. */
  status: ConversionStatus | 'PENDING';
  reason?: string;
  stats?: ConversionStats;
  topPending?: PendingText[];
}

const parseData = (raw: string): RecordData => JSON.parse(raw || '{}') as RecordData;
const parseOptions = (row: DbRow): Record<string, unknown> => JSON.parse(row.options ?? '{}') as Record<string, unknown>;
const isBlank = (value: unknown): boolean => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

// ---------- bảng khớp chức vụ ----------

interface PositionMatcher {
  khongId: number | null;
  /** id chức vụ nếu khớp đúng 1; null nếu không khớp hoặc trùng. */
  match: (text: string) => number | null;
}

async function buildMatcher(db: Executor): Promise<PositionMatcher> {
  const positions = await db.selectFrom('lookup_items').select(['id', 'code', 'name']).where('type', '=', 'POSITION').where('deleted_at', 'is', null).execute();
  const idByCode = new Map(positions.map((p) => [p.code, p.id]));
  const keys = new Map<string, Set<number>>();
  const add = (key: string, id: number): void => {
    if (key === '') return;
    const ids = keys.get(key) ?? new Set<number>();
    ids.add(id);
    keys.set(key, ids);
  };
  for (const p of positions) {
    add(normalize(p.name), p.id);
    add(normalize(p.code), p.id);
  }
  for (const [name, code] of Object.entries(COMMON_NAMES)) {
    const id = idByCode.get(code);
    if (id !== undefined) add(name, id);
  }
  return {
    khongId: idByCode.get(SYSTEM_POSITION_CODE) ?? null,
    match: (text) => {
      const ids = keys.get(normalize(text));
      return ids?.size === 1 ? [...ids][0] : null;
    },
  };
}

// ---------- lập kế hoạch (chỉ đọc) ----------

function convertRows(rows: { id: number; data: string }[], matcher: PositionMatcher, legacyKey: string) {
  const stats: ConversionStats = { total: rows.length, matched: 0, assignedNone: 0, pending: 0 };
  const pendingTexts = new Map<string, PendingText>();
  const updates: RecordUpdate[] = [];
  const oldData: RecordData[] = [];
  for (const row of rows) {
    const old = parseData(row.data);
    const raw = typeof old[POSITION_KEY] === 'string' ? (old[POSITION_KEY] as string) : '';
    const data: RecordData = { ...old };
    if (raw.trim() !== '') data[legacyKey] = raw;
    const id = raw.trim() === '' ? matcher.khongId : matcher.match(raw);
    if (id !== null) {
      data[POSITION_KEY] = id;
      if (raw.trim() === '') stats.assignedNone += 1;
      else stats.matched += 1;
    } else {
      delete data[POSITION_KEY];
      stats.pending += 1;
      const key = normalize(raw);
      const entry = pendingTexts.get(key) ?? { text: raw.trim(), count: 0 };
      entry.count += 1;
      pendingTexts.set(key, entry);
    }
    updates.push({ id: row.id, data });
    oldData.push(old);
  }
  const topPending = [...pendingTexts.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'vi')).slice(0, TOP_PENDING);
  return { stats, topPending, updates, oldData };
}

async function takenFieldKeys(db: Executor, functionId: number): Promise<Set<string>> {
  const rows = await db.selectFrom('function_fields').select('key').where('function_id', '=', functionId).execute();
  return new Set(rows.map((r) => r.key));
}

async function plan(db: Executor): Promise<Plan> {
  const done = await db.selectFrom('data_conversions').select('status').where('name', '=', QTCT_CONVERSION_NAME).executeTakeFirst();
  if (done && done.status !== 'FAILED') return { kind: 'ALREADY', status: done.status };
  const fn = await db.selectFrom('functions').select('id').where('code', '=', FUNCTION_CODE).where('deleted_at', 'is', null).executeTakeFirst();
  if (!fn) return { kind: 'SKIPPED', reason: 'Không có chức năng "Quá trình công tác" (qua_trinh_cong_tac)' };
  const field = await untyped(db).selectFrom('function_fields').selectAll()
    .where('function_id', '=', fn.id).where('key', '=', POSITION_KEY).where('deleted_at', 'is', null).executeTakeFirst() as DbRow | undefined;
  if (!field) return { kind: 'SKIPPED', reason: 'Chức năng "Quá trình công tác" không có trường chuc_vu (đã bị xóa)' };
  if (field.type === 'lookup' && parseOptions(field).lookupType === 'POSITION') {
    return { kind: 'NOT_NEEDED', reason: 'Trường chuc_vu đã là danh mục hệ thống Chức vụ' };
  }
  if (field.type !== 'text') return { kind: 'SKIPPED', reason: `Trường chuc_vu có kiểu "${field.type}" (không phải văn bản), không tự chuyển đổi` };
  const rows = await db.selectFrom('function_records').select(['id', 'data']).where('function_id', '=', fn.id).execute();
  const taken = await takenFieldKeys(db, fn.id);
  const legacyKey = uniqueSlug(LEGACY_KEY, taken);
  const converted = convertRows(rows, await buildMatcher(db), legacyKey);
  return { kind: 'CONVERT', functionId: fn.id, field, ...converted };
}

const reportOf = (p: Plan): ConversionReport => {
  if (p.kind === 'ALREADY') return { status: p.status, reason: 'Đã xử lý trước đó, không chạy lại' };
  if (p.kind !== 'CONVERT') return { status: p.kind, reason: p.reason };
  return { status: 'PENDING', stats: p.stats, topPending: p.topPending };
};

/** Dry-run: tính số dòng khớp / gán "Không" / chờ và 20 chuỗi chờ nhiều nhất; không ghi gì vào CSDL. */
export async function dryRunQtctConversion(): Promise<ConversionReport> {
  return reportOf(await plan(getDb()));
}

// ---------- thực thi ----------

async function insertField(
  tx: Tx,
  functionId: number,
  spec: { key: string; label: string; type: 'text' | 'lookup'; sortOrder: number; showInList: boolean; options: object },
): Promise<void> {
  const row = await untyped(tx).insertInto('function_fields').values({
    function_id: functionId, key: spec.key, label: spec.label, type: spec.type, required: 0, sort_order: spec.sortOrder,
    filterable: 0, show_in_list: spec.showInList ? 1 : 0, options: JSON.stringify(spec.options),
  }).returningAll().executeTakeFirstOrThrow();
  await audit(tx, { userId: null, action: 'UPDATE', entity: 'field', entityId: row.id, after: fieldAuditView(row) });
}

/** Bước 3, 6, 7: tạo trường ghi cũ, đổi `chuc_vu` thành lookup bắt buộc, tạo `chuc_danh`; chèn ngay sau `chuc_vu`. */
async function convertFields(tx: Tx, functionId: number, field: DbRow): Promise<{ legacyKey: string; titleKey: string; positionField: DbRow }> {
  await untyped(tx).updateTable('function_fields').set({ sort_order: sql`sort_order + 2` })
    .where('function_id', '=', functionId).where('sort_order', '>', field.sort_order).execute();
  const taken = await takenFieldKeys(tx, functionId);
  const legacyKey = uniqueSlug(LEGACY_KEY, taken);
  taken.add(legacyKey);
  const titleKey = uniqueSlug(TITLE_KEY, taken);
  await insertField(tx, functionId, { key: legacyKey, label: 'Chức vụ (ghi cũ)', type: 'text', sortOrder: field.sort_order + 1, showInList: true, options: {} });
  const positionField = await untyped(tx).updateTable('function_fields')
    .set({ type: 'lookup', options: JSON.stringify({ lookupType: 'POSITION' }), required: 1, show_in_list: 1 })
    .where('id', '=', field.id).returningAll().executeTakeFirstOrThrow() as DbRow;
  await audit(tx, { userId: null, action: 'UPDATE', entity: 'field', entityId: field.id, before: fieldAuditView(field), after: fieldAuditView(positionField) });
  await insertField(tx, functionId, { key: titleKey, label: 'Chức danh', type: 'lookup', sortOrder: field.sort_order + 2, showInList: true, options: { lookupType: 'PROFESSIONAL_TITLE' } });
  return { legacyKey, titleKey, positionField };
}

/** Bước 5 + 8: ghi dữ liệu mới và dựng lại `search_text` + chỉ mục lọc; không đổi `version`/`updated_by`. */
async function writeRecords(tx: Tx, functionId: number, p: Extract<Plan, { kind: 'CONVERT' }>): Promise<void> {
  const ctx = await loadRecordContext(tx, functionId, p.oldData);
  const update = untyped(tx);
  for (const { id, data } of p.updates) {
    await update.updateTable('function_records')
      .set({ data: JSON.stringify(data), search_text: buildRecordSearchText(ctx.fields, data, ctx.items, ctx.files, ctx.lookups) })
      .where('id', '=', id).execute();
  }
  await rebuildFieldIndex(tx, { id: p.field.id, function_id: functionId, key: POSITION_KEY, type: 'lookup' }, p.field.filterable === 1);
}

/** Bước 9: đặt nguồn kinh nghiệm nếu đang trống và đủ trường cần thiết; trả true nếu đã đặt. */
async function setExperienceSource(tx: Tx, functionId: number, positionFieldId: number): Promise<boolean> {
  const existing = await tx.selectFrom('criteria_sources').select('criterion').where('criterion', '=', 'EXPERIENCE').executeTakeFirst();
  if (existing) return false;
  const fields = await untyped(tx).selectFrom('function_fields').selectAll().where('function_id', '=', functionId).where('deleted_at', 'is', null).execute() as DbRow[];
  const byKey = new Map(fields.map((f) => [f.key as string, f]));
  const from = byKey.get('tu_ngay');
  const to = byKey.get('den_ngay');
  if (from?.type !== 'date' || to?.type !== 'date') return false;
  const type = byKey.get('loai');
  let excluded: number[] = [];
  if (type?.type === 'catalog') {
    const items = await tx.selectFrom('function_catalog_items').select('id')
      .where('catalog_id', '=', parseOptions(type).catalogId as number).where('code', '=', EXCLUDED_TYPE_CODE).where('deleted_at', 'is', null).execute();
    excluded = items.map((i) => i.id);
  }
  const fieldMap = { fromFieldId: from.id, toFieldId: to.id, positionFieldId, ...(type?.type === 'catalog' ? { typeFieldId: type.id } : {}), excludedTypeItemIds: excluded };
  await tx.insertInto('criteria_sources').values({ criterion: 'EXPERIENCE', function_id: functionId, field_id: null, field_map: JSON.stringify(fieldMap), updated_by: null }).execute();
  return true;
}

async function recordStatus(db: Executor, status: ConversionStatus, details: object): Promise<void> {
  const json = JSON.stringify(details);
  await db.insertInto('data_conversions').values({ name: QTCT_CONVERSION_NAME, status, details: json })
    .onConflict((oc) => oc.column('name').doUpdateSet({ status, details: json, updated_at: new Date().toISOString() })).execute();
}

async function apply(tx: Tx): Promise<ConversionReport> {
  const p = await plan(tx);
  if (p.kind === 'ALREADY') return reportOf(p);
  if (p.kind !== 'CONVERT') {
    await recordStatus(tx, p.kind, { reason: p.reason });
    return reportOf(p);
  }
  const { legacyKey, titleKey, positionField } = await convertFields(tx, p.functionId, p.field);
  await writeRecords(tx, p.functionId, p);
  const experienceSource = await setExperienceSource(tx, p.functionId, positionField.id);
  const details = { ...p.stats, legacyFieldKey: legacyKey, titleFieldKey: titleKey, experienceSource };
  await recordStatus(tx, 'DONE', details);
  await audit(tx, { userId: null, action: 'UPDATE', entity: 'dataConversion', after: { name: QTCT_CONVERSION_NAME, status: 'DONE', ...details } });
  return { status: 'DONE', stats: p.stats, topPending: p.topPending };
}

/**
 * Chạy chuyển đổi trong 1 transaction (idempotent theo `data_conversions`). Lỗi → ROLLBACK, ghi `FAILED`
 * ở transaction riêng, log và trả báo cáo `FAILED`; không ném lỗi để dịch vụ vẫn khởi động với dữ liệu cũ.
 */
export async function runQtctConversion(logger?: Logger): Promise<ConversionReport> {
  const db = getDb();
  try {
    const report = await db.transaction().execute(apply);
    if (report.status === 'DONE') logger?.info({ stats: report.stats }, 'Đã chuyển đổi Quá trình công tác');
    return report;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    logger?.error({ err }, 'Chuyển đổi Quá trình công tác thất bại, dữ liệu giữ nguyên');
    try {
      await db.transaction().execute((tx) => recordStatus(tx, 'FAILED', { reason }));
    } catch (recordErr) {
      logger?.error({ err: recordErr }, 'Không ghi được trạng thái FAILED của chuyển đổi');
    }
    return { status: 'FAILED', reason };
  }
}

/** Các dòng báo cáo dry-run để in ra màn hình. */
export function formatConversionReport(report: ConversionReport): string[] {
  if (!report.stats) return [`Trạng thái: ${report.status}${report.reason ? ` — ${report.reason}` : ''}`];
  const { total, matched, assignedNone, pending } = report.stats;
  const lines = [`Tổng số dòng: ${total}`, `Khớp chức vụ: ${matched}`, `Gán "Không" (chức vụ trống): ${assignedNone}`, `Chờ chuẩn hóa: ${pending}`];
  if (report.topPending && report.topPending.length > 0) {
    lines.push(`${report.topPending.length} chuỗi chờ nhiều nhất:`);
    for (const t of report.topPending) lines.push(`  ${t.count}\t${t.text === '' ? '(trống)' : t.text}`);
  }
  return lines;
}
