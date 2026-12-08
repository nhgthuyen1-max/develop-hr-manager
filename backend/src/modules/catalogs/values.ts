import { sql } from 'kysely';
import { badRequest } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import type { Kysely } from 'kysely';
import type { Database } from '../../db/schema';
import type { DbRow, Tx } from '../../lib/soft-delete';
import type { FieldType } from '../../db/schema';
import { FieldDef, LookupItemInfo, validateRecordData } from '../records/dynamic-validator';
import type { FieldOptions } from '../functions/schemas';

export type ItemData = Record<string, unknown>;
/** Giao dịch hoặc kết nối thường: các hàm đọc dùng được ở cả hai. */
export type Executor = Tx | Kysely<Database>;

/** Định nghĩa trường như module giá trị cần: dùng chung cho trường danh mục và trường chức năng. */
export interface ValueField {
  key: string;
  label: string;
  type: string;
  options: Record<string, unknown>;
}

export interface LinkedRef {
  id: number;
  code: string;
  name: string;
  display: string;
  isActive: boolean;
  deleted: boolean;
}

const CHUNK = 500;
const asNumber = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) ? value : null);
const optionsOf = (field: ValueField) => field.options as { lookupType?: string; displayFieldKey?: string; filter?: { sourceFieldKey: string; targetFieldKey: string }; sourceFieldKey?: string; targetFieldKey?: string };

export const parseItemData = (row: DbRow): ItemData => JSON.parse(row.data ?? '{}') as ItemData;

export function toValueField(row: DbRow): ValueField {
  return { key: row.key, label: row.label, type: row.type, options: JSON.parse(row.options ?? '{}') as Record<string, unknown> };
}

/** Trường chưa xóa của danh mục (mặc định) hoặc cả trường đã xóa. */
export async function loadValueFields(tx: Executor, catalogId: number, includeDeleted = false): Promise<(ValueField & { deleted: boolean })[]> {
  const { rows } = await sql<DbRow>`
    SELECT * FROM lookup_catalog_fields WHERE catalog_id = ${catalogId} ${includeDeleted ? sql`` : sql`AND deleted_at IS NULL`}
    ORDER BY sort_order, id`.execute(tx);
  return rows.map((r) => ({ ...toValueField(r), deleted: r.deleted_at !== null }));
}

/** Nạp biểu ghi theo id, theo lô (kể cả đã ẩn/xóa). */
export async function loadItemsByIds(tx: Executor, ids: Iterable<number>): Promise<Map<number, DbRow>> {
  const unique = [...new Set(ids)];
  const found = new Map<number, DbRow>();
  for (let i = 0; i < unique.length; i += CHUNK) {
    const chunk = unique.slice(i, i + CHUNK);
    const { rows } = await sql<DbRow>`SELECT * FROM lookup_items WHERE id IN (${sql.join(chunk)})`.execute(tx);
    for (const row of rows) found.set(row.id, row);
  }
  return found;
}

/** Giá trị hiển thị của biểu ghi theo `displayFieldKey` (mặc định tên; trường trống → tên). */
export function displayOf(row: DbRow, displayFieldKey?: string): string {
  if (!displayFieldKey || displayFieldKey === 'name') return row.name;
  if (displayFieldKey === 'code') return row.code;
  const value = parseItemData(row)[displayFieldKey];
  return value === undefined || value === null || value === '' ? row.name : String(value);
}

const toRef = (row: DbRow, displayFieldKey?: string): LinkedRef => ({
  id: row.id,
  code: row.code,
  name: row.name,
  display: displayOf(row, displayFieldKey),
  isActive: row.is_active === 1,
  deleted: row.deleted_at !== null && row.deleted_at !== undefined,
});

// ---- đọc: refs và attrs ----

export interface Enrichment {
  refs: Record<string, LinkedRef>;
  attrs: Record<string, unknown>;
}

interface PendingAttr {
  key: string;
  /** Giá trị đã có (đích không phải liên kết) hoặc id biểu ghi cần đổi thành tên (đích là liên kết). */
  value: unknown;
  linkId: number | null;
}

async function fieldsOfCatalogCode(tx: Executor, code: string, cache: Map<string, ValueField[]>): Promise<ValueField[]> {
  const cached = cache.get(code);
  if (cached) return cached;
  const { rows } = await sql<DbRow>`
    SELECT f.* FROM lookup_catalog_fields f JOIN lookup_catalogs c ON c.id = f.catalog_id
    WHERE c.code = ${code} AND c.deleted_at IS NULL AND f.deleted_at IS NULL`.execute(tx);
  const fields = rows.map(toValueField);
  cache.set(code, fields);
  return fields;
}

function attrFromTarget(target: DbRow | undefined, targetKey: string): unknown {
  if (!target) return null;
  if (targetKey === 'code') return target.code;
  if (targetKey === 'name') return target.name;
  return parseItemData(target)[targetKey] ?? null;
}

/**
 * Tính `refs` (biểu ghi được liên kết) và `attrs` (giá trị `lookup_attr`, tính khi đọc, không lưu) cho nhiều dòng dữ liệu;
 * nạp biểu ghi liên kết theo lô (1 truy vấn mỗi 500 id) nên 5.000 biểu ghi không phát sinh N+1.
 */
export async function enrichData(tx: Executor, fields: ValueField[], datas: ItemData[]): Promise<Enrichment[]> {
  const lookupFields = fields.filter((f) => f.type === 'lookup');
  const attrFields = fields.filter((f) => f.type === 'lookup_attr');
  const ids = new Set<number>();
  for (const data of datas) for (const f of lookupFields) { const id = asNumber(data[f.key]); if (id !== null) ids.add(id); }
  const linked = await loadItemsByIds(tx, ids);
  const catalogFieldCache = new Map<string, ValueField[]>();

  const pendingPerRow: PendingAttr[][] = [];
  const secondLevel = new Set<number>();
  for (const data of datas) {
    const pending: PendingAttr[] = [];
    for (const attr of attrFields) {
      const { sourceFieldKey = '', targetFieldKey = '' } = optionsOf(attr);
      const source = lookupFields.find((f) => f.key === sourceFieldKey);
      const sourceId = source ? asNumber(data[sourceFieldKey]) : null;
      const target = sourceId === null ? undefined : linked.get(sourceId);
      const targetFields = target && source ? await fieldsOfCatalogCode(tx, optionsOf(source).lookupType ?? '', catalogFieldCache) : [];
      const isLink = targetFields.find((f) => f.key === targetFieldKey)?.type === 'lookup';
      const value = attrFromTarget(target, targetFieldKey);
      const linkId = isLink ? asNumber(value) : null;
      if (linkId !== null) secondLevel.add(linkId);
      pending.push({ key: attr.key, value: isLink ? null : value, linkId });
    }
    pendingPerRow.push(pending);
  }
  const secondRows = await loadItemsByIds(tx, secondLevel);

  return datas.map((data, index) => {
    const refs: Record<string, LinkedRef> = {};
    for (const f of lookupFields) {
      const row = linked.get(asNumber(data[f.key]) ?? -1);
      if (row) refs[f.key] = toRef(row, optionsOf(f).displayFieldKey);
    }
    const attrs: Record<string, unknown> = {};
    for (const p of pendingPerRow[index]) attrs[p.key] = p.linkId !== null ? (secondRows.get(p.linkId)?.name ?? null) : p.value;
    return { refs, attrs };
  });
}

/** Văn bản tìm kiếm: mã, tên, giá trị văn bản và tên hiển thị của biểu ghi liên kết (đã bỏ dấu). */
export function buildSearchText(row: { code: string; name: string }, fields: ValueField[], data: ItemData, refs: Record<string, LinkedRef>): string {
  const parts = [row.code, row.name];
  for (const f of fields) {
    if (f.type === 'text' && typeof data[f.key] === 'string') parts.push(data[f.key] as string);
    if (f.type === 'lookup' && refs[f.key]) parts.push(refs[f.key].display, refs[f.key].name);
  }
  return normalize(parts.join(' '));
}

// ---- ghi: kiểm tra giá trị ----

const READONLY_NOTE = 'Trường chỉ đọc';

function toFieldDef(field: ValueField, index: number): FieldDef {
  return {
    id: index,
    key: field.key,
    label: field.label,
    type: field.type as FieldType,
    required: false,
    filterable: false,
    options: field.options as FieldOptions,
    deleted: false,
  };
}

function lookupInfo(row: DbRow): LookupItemInfo {
  return { type: row.type, name: row.name, usable: row.is_active === 1 && (row.deleted_at === null || row.deleted_at === undefined) };
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function fail(errors: Record<string, string>): never {
  const prefixed: Record<string, string> = {};
  for (const [key, message] of Object.entries(errors)) prefixed[`data.${key}`] = message;
  throw badRequest('Dữ liệu không hợp lệ', prefixed);
}

/** Lỗi về quan hệ giữa các trường: trỏ chính nó, lọc phụ thuộc. Chỉ xét trường có giá trị đổi so với `existing`. */
function relationErrors(
  fields: ValueField[], data: ItemData, existing: ItemData, linked: Map<number, DbRow>, selfId: number | null, selfCode: string | null, errors: Record<string, string>,
): void {
  const labelOf = new Map(fields.map((f) => [f.key, f.label]));
  for (const f of fields.filter((x) => x.type === 'lookup')) {
    const value = asNumber(data[f.key]);
    if (value === null || errors[f.key]) continue;
    const { lookupType, filter } = optionsOf(f);
    if (selfId !== null && value === selfId && lookupType === selfCode) {
      errors[f.key] = `${f.label}: biểu ghi không được liên kết tới chính nó`;
      continue;
    }
    if (!filter) continue;
    const sourceValue = data[filter.sourceFieldKey];
    const changed = !sameJson(data[f.key], existing[f.key]) || !sameJson(sourceValue, existing[filter.sourceFieldKey]);
    if (!changed) continue;
    const sourceLabel = labelOf.get(filter.sourceFieldKey) ?? filter.sourceFieldKey;
    const sourceId = asNumber(sourceValue);
    if (sourceId === null) {
      errors[f.key] = `Hãy chọn ${sourceLabel} trước`;
    } else if (parseItemData(linked.get(value) as DbRow)[filter.targetFieldKey] !== sourceId) {
      errors[f.key] = `${f.label} không thuộc ${sourceLabel} đã chọn`;
    }
  }
}

/** Lỗi lọc phụ thuộc cho dữ liệu đã qua kiểm tra kiểu (dùng cho bản ghi chức năng): theo khóa trường, rỗng nếu hợp lệ. */
export async function filterRelationErrors(tx: Executor, fields: ValueField[], data: ItemData, existing: ItemData): Promise<Record<string, string>> {
  const filtered = fields.filter((f) => f.type === 'lookup' && optionsOf(f).filter);
  if (filtered.length === 0) return {};
  const ids = fields.filter((f) => f.type === 'lookup').map((f) => asNumber(data[f.key])).filter((id): id is number => id !== null);
  const errors: Record<string, string> = {};
  relationErrors(fields, data, existing, await loadItemsByIds(tx, ids), null, null, errors);
  return errors;
}

/**
 * Kiểm tra `input` theo trường chưa xóa của danh mục (mục 2.1 kế hoạch): khóa lạ, kiểu, liên kết thuộc danh mục đích và còn dùng được,
 * `lookup_attr` chỉ đọc, trỏ chính nó, lọc phụ thuộc. Trả `data` mới (giữ giá trị cũ của trường đã xóa). Lỗi → 400 theo `data.<key>`.
 */
export async function validateItemData(
  tx: Tx,
  catalog: { code: string },
  fields: (ValueField & { deleted: boolean })[],
  input: unknown,
  existing: ItemData = {},
  selfId: number | null = null,
): Promise<ItemData> {
  const live = fields.filter((f) => !f.deleted);
  const deletedKeys = new Set(fields.filter((f) => f.deleted && !live.some((l) => l.key === f.key)).map((f) => f.key));
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw badRequest('Dữ liệu không hợp lệ', { data: 'Dữ liệu phải là một đối tượng' });
  const source = input as ItemData;
  const errors: Record<string, string> = {};
  const accepted: ItemData = {};
  for (const key of Object.keys(source)) {
    if (live.some((f) => f.key === key)) accepted[key] = source[key];
    else if (!deletedKeys.has(key)) errors[key] = 'Trường không có trong danh mục';
  }
  const ids = live.filter((f) => f.type === 'lookup').map((f) => asNumber(accepted[f.key])).filter((id): id is number => id !== null);
  const linked = await loadItemsByIds(tx, ids);
  const ctx = {
    fields: live.map(toFieldDef),
    items: new Map(),
    lookups: new Map([...linked].map(([id, row]) => [id, lookupInfo(row)])),
    files: new Map(),
    recordId: null,
  };
  const result = validateRecordData(ctx, accepted, existing);
  for (const [key, message] of Object.entries(result.errors)) {
    const field = live.find((f) => f.key === key);
    errors[key] = field?.type === 'lookup_attr' ? `${field.label}: ${READONLY_NOTE}` : message;
  }
  const data = { ...result.data };
  relationErrors(live, data, existing, linked, selfId, selfId === null ? null : catalog.code, errors);
  if (Object.keys(errors).length > 0) fail(errors);
  return data;
}
