import { sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { audit } from '../../lib/audit';
import { badRequest, conflict } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import { parsePagination, toPage, type Page, type PageParams } from '../../lib/pagination';
import type { Tx } from '../../lib/soft-delete';
import { untyped } from '../../lib/untyped-db';
import type { RecordData } from '../records/dynamic-validator';
import { buildFilterRows, buildRecordSearchText, replaceFilterValues } from '../records/indexer';
import { loadRecordContext, recordAuditView } from '../records/service';

const CONVERSION_NAME = 'QTCT_CHUC_VU_V1';
const POSITION_KEY = 'chuc_vu';
const FROM_KEY = 'tu_ngay';
const TO_KEY = 'den_ngay';
const SAMPLE_SIZE = 3;
const PENDING_COUNT_MISMATCH = 'PENDING_COUNT_MISMATCH';

export interface PendingGroup {
  /** Văn bản ghi cũ đại diện (rỗng = nhóm "không có ghi cũ"). */
  text: string;
  /** Tối đa 3 biến thể viết khác nhau của cùng chuỗi chuẩn hóa. */
  sample: string[];
  rowCount: number;
  employeeCount: number;
}

export interface PendingRow {
  recordId: number;
  employeeId: number;
  staffCode: string;
  fullName: string;
  departmentId: number;
  legacyText: string;
  fromDate: string | null;
  toDate: string | null;
}

interface PendingSource {
  functionId: number;
  legacyKey: string;
}

interface RawPendingRow {
  id: number;
  employee_id: number;
  data: string;
  version: number;
  staff_code: string;
  full_name: string;
  department_id: number;
}

export const pendingQuerySchema = z.object({
  view: z.enum(['text', 'row']).default('text'),
  text: z.string().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  q: z.string().trim().optional(),
  page: z.unknown().optional(),
  pageSize: z.unknown().optional(),
});
export type PendingQuery = z.infer<typeof pendingQuerySchema>;

export const bulkAssignSchema = z.object({
  text: z.string({ error: 'text là bắt buộc (chuỗi rỗng = nhóm không có ghi cũ)' }),
  positionId: z.number({ error: 'positionId không hợp lệ' }).int('positionId không hợp lệ').positive('positionId không hợp lệ'),
  expectedCount: z.number({ error: 'expectedCount không hợp lệ' }).int('expectedCount không hợp lệ').positive('expectedCount không hợp lệ'),
});
export type BulkAssignInput = z.infer<typeof bulkAssignSchema>;

const parseData = (raw: string): RecordData => JSON.parse(raw || '{}') as RecordData;
const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const asDate = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);

/** Cần chuyển đổi QTCT đã `DONE` và có trường "Chức vụ (ghi cũ)"; nếu không → 409. */
async function resolveSource(tx: Tx): Promise<PendingSource> {
  const row = await tx.selectFrom('data_conversions').select(['status', 'details']).where('name', '=', CONVERSION_NAME).executeTakeFirst();
  const legacyKey = row?.status === 'DONE' ? (JSON.parse(row.details) as { legacyFieldKey?: unknown }).legacyFieldKey : undefined;
  if (typeof legacyKey !== 'string') throw conflict('Chưa có trường "Chức vụ (ghi cũ)": dữ liệu Quá trình công tác chưa được chuyển đổi');
  const fn = await tx.selectFrom('functions').select('id').where('code', '=', 'qua_trinh_cong_tac').where('deleted_at', 'is', null).executeTakeFirst();
  if (!fn) throw conflict('Không còn chức năng "Quá trình công tác"');
  return { functionId: fn.id, legacyKey };
}

/** Dòng chờ = bản ghi chưa xóa của nhân sự chưa xóa mà `chuc_vu` trống. */
async function loadPendingRows(tx: Tx, functionId: number, departmentId?: number): Promise<RawPendingRow[]> {
  const { rows } = await sql<RawPendingRow>`
    SELECT r.id, r.employee_id, r.data, r.version, e.staff_code, e.full_name, e.department_id
    FROM function_records r
    JOIN employees e ON e.id = r.employee_id AND e.deleted_at IS NULL
    WHERE r.function_id = ${functionId} AND r.deleted_at IS NULL
      AND (json_extract(r.data, ${`$.${POSITION_KEY}`}) IS NULL OR trim(json_extract(r.data, ${`$.${POSITION_KEY}`})) = '')
      ${departmentId === undefined ? sql`` : sql`AND e.department_id = ${departmentId}`}
    ORDER BY r.id`.execute(tx);
  return rows;
}

const legacyKeyOf = (row: RawPendingRow, source: PendingSource): string => normalize(asText(parseData(row.data)[source.legacyKey]));

function groupRows(rows: RawPendingRow[], source: PendingSource): PendingGroup[] {
  const groups = new Map<string, { variants: string[]; rowCount: number; employees: Set<number> }>();
  for (const row of rows) {
    const text = asText(parseData(row.data)[source.legacyKey]);
    const key = normalize(text);
    const group = groups.get(key) ?? { variants: [], rowCount: 0, employees: new Set<number>() };
    if (text !== '' && !group.variants.includes(text) && group.variants.length < SAMPLE_SIZE) group.variants.push(text);
    group.rowCount += 1;
    group.employees.add(row.employee_id);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((g) => ({ text: g.variants[0] ?? '', sample: g.variants, rowCount: g.rowCount, employeeCount: g.employees.size }))
    .sort((a, b) => b.rowCount - a.rowCount || a.text.localeCompare(b.text, 'vi'));
}

function toPendingRow(row: RawPendingRow, source: PendingSource, fromKey: string, toKey: string): PendingRow {
  const data = parseData(row.data);
  return {
    recordId: row.id, employeeId: row.employee_id, staffCode: row.staff_code, fullName: row.full_name, departmentId: row.department_id,
    legacyText: asText(data[source.legacyKey]), fromDate: asDate(data[fromKey]), toDate: asDate(data[toKey]),
  };
}

const paginate = <T>(items: T[], params: PageParams): Page<T> => toPage(items.slice(params.offset, params.offset + params.pageSize), items.length, params);

/** `view=text`: nhóm theo chuỗi ghi cũ (lọc `q` theo chuỗi); `view=row`: từng dòng của một nhóm (`text` bắt buộc, lọc `departmentId`, `q`). */
export async function listPending(query: PendingQuery): Promise<Page<PendingGroup | PendingRow>> {
  const params = parsePagination(query);
  return getDb().transaction().execute(async (tx) => {
    const source = await resolveSource(tx);
    const q = normalize(query.q ?? '');
    if (query.view === 'text') {
      const groups = groupRows(await loadPendingRows(tx, source.functionId), source);
      return paginate(q === '' ? groups : groups.filter((g) => normalize(g.text).includes(q)), params);
    }
    if (query.text === undefined) throw badRequest('Thiếu text của nhóm cần xem', { text: 'text là bắt buộc' });
    const key = normalize(query.text);
    const matching = (await loadPendingRows(tx, source.functionId, query.departmentId)).filter((r) => legacyKeyOf(r, source) === key);
    const rows = matching.map((r) => toPendingRow(r, source, FROM_KEY, TO_KEY))
      .filter((r) => q === '' || normalize(`${r.staffCode} ${r.fullName}`).includes(q));
    return paginate(rows, params);
  });
}

async function assertAssignablePosition(tx: Tx, positionId: number): Promise<void> {
  const item = await tx.selectFrom('lookup_items').select(['is_active']).where('id', '=', positionId).where('type', '=', 'POSITION').where('deleted_at', 'is', null).executeTakeFirst();
  if (!item || item.is_active !== 1) throw badRequest('Chức vụ không tồn tại hoặc đã bị ẩn/xóa', { positionId: 'Chọn một chức vụ đang hoạt động' });
}

/** Gán `chuc_vu` cho mọi dòng chờ cùng chuỗi ghi cũ (đã chuẩn hóa) trong 1 transaction; lệch `expectedCount` → 409. */
export async function bulkAssign(actorId: number, input: BulkAssignInput): Promise<{ updated: number }> {
  return getDb().transaction().execute(async (tx) => {
    const source = await resolveSource(tx);
    await assertAssignablePosition(tx, input.positionId);
    const key = normalize(input.text);
    const rows = (await loadPendingRows(tx, source.functionId)).filter((r) => legacyKeyOf(r, source) === key);
    if (rows.length !== input.expectedCount) {
      throw conflict('Dữ liệu đã thay đổi, vui lòng tải lại danh sách', { expectedCount: input.expectedCount, actualCount: rows.length }, PENDING_COUNT_MISMATCH);
    }
    const ctx = await loadRecordContext(tx, source.functionId, rows.map((r) => parseData(r.data)));
    for (const row of rows) {
      const before = parseData(row.data);
      const data: RecordData = { ...before, [POSITION_KEY]: input.positionId };
      const updated = await untyped(tx).updateTable('function_records')
        .set({
          data: JSON.stringify(data),
          search_text: buildRecordSearchText(ctx.fields, data, ctx.items, ctx.files, ctx.lookups),
          version: row.version + 1, updated_at: new Date().toISOString(), updated_by: actorId,
        })
        .where('id', '=', row.id).where('version', '=', row.version).returningAll().executeTakeFirst();
      if (!updated) throw conflict('Dữ liệu đã thay đổi, vui lòng tải lại danh sách', undefined, PENDING_COUNT_MISMATCH);
      await replaceFilterValues(tx, { id: row.id, employee_id: row.employee_id }, buildFilterRows(ctx.fields, data));
      await audit(tx, {
        userId: actorId, action: 'UPDATE', entity: 'record', entityId: row.id, employeeId: row.employee_id,
        before: recordAuditView({ function_id: source.functionId, data: row.data }), after: recordAuditView(updated),
      });
    }
    return { updated: rows.length };
  });
}
