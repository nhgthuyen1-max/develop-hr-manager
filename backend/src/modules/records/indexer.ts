import { sql } from 'kysely';
import { normalize } from '../../lib/normalize';
import type { Tx } from '../../lib/soft-delete';
import { untyped } from '../../lib/untyped-db';
import type { AttachedFileInfo, CatalogItemInfo, FieldDef, LookupItemInfo, RecordData } from './dynamic-validator';

export interface FilterRow {
  field_id: number;
  v_text: string | null;
  v_num: number | null;
  v_date: string | null;
}

const INSERT_CHUNK = 500;

/** Văn bản tìm kiếm không dấu: giá trị text + tên mục danh mục (riêng và chung) + tên tệp của các trường chưa xóa. */
export function buildRecordSearchText(
  fields: readonly FieldDef[],
  data: RecordData,
  items: ReadonlyMap<number, CatalogItemInfo>,
  files: ReadonlyMap<number, AttachedFileInfo>,
  lookups: ReadonlyMap<number, LookupItemInfo> = new Map(),
): string {
  const parts: string[] = [];
  for (const f of fields) {
    if (f.deleted) continue;
    const value = data[f.key];
    if (f.type === 'text' && typeof value === 'string') parts.push(value);
    else if (f.type === 'catalog' && typeof value === 'number') parts.push(items.get(value)?.name ?? '');
    else if (f.type === 'lookup' && typeof value === 'number') parts.push(lookups.get(value)?.name ?? '');
    else if (f.type === 'file' && typeof value === 'number') parts.push(files.get(value)?.originalName ?? '');
  }
  return normalize(parts.join(' '));
}

/** Dòng chỉ mục lọc của một giá trị; null nếu thiếu hoặc sai kiểu (dữ liệu cũ). */
export function toFilterRow(field: Pick<FieldDef, 'id' | 'type'>, value: unknown): FilterRow | null {
  const row = { field_id: field.id, v_text: null as string | null, v_num: null as number | null, v_date: null as string | null };
  if (field.type === 'text' && typeof value === 'string' && value !== '') row.v_text = normalize(value);
  else if ((field.type === 'number' || field.type === 'catalog' || field.type === 'lookup') && typeof value === 'number') row.v_num = value;
  else if (field.type === 'date' && typeof value === 'string') row.v_date = value;
  else if (field.type === 'checkbox' && typeof value === 'boolean') row.v_num = value ? 1 : 0;
  else return null;
  return row;
}

/** Dòng chỉ mục lọc của một bản ghi: chỉ trường chưa xóa và `filterable`. */
export function buildFilterRows(fields: readonly FieldDef[], data: RecordData): FilterRow[] {
  const rows: FilterRow[] = [];
  for (const f of fields) {
    if (f.deleted || !f.filterable) continue;
    const row = toFilterRow(f, data[f.key]);
    if (row) rows.push(row);
  }
  return rows;
}

/** Ghi lại toàn bộ chỉ mục lọc của một bản ghi (trong transaction của người gọi). */
export async function replaceFilterValues(tx: Tx, record: { id: number; employee_id: number }, rows: FilterRow[]): Promise<void> {
  await sql`DELETE FROM record_filter_values WHERE record_id = ${record.id}`.execute(tx);
  if (rows.length === 0) return;
  await untyped(tx)
    .insertInto('record_filter_values')
    .values(rows.map((r) => ({ ...r, record_id: record.id, employee_id: record.employee_id })))
    .execute();
}

/**
 * Dựng lại chỉ mục của một trường cho mọi bản ghi chưa xóa của chức năng (khi bật/tắt `filterable`
 * hoặc khôi phục trường). `enabled=false` chỉ xóa chỉ mục. Ghi theo lô để đủ nhanh với 30.000 bản ghi.
 */
export async function rebuildFieldIndex(
  tx: Tx,
  field: { id: number; function_id: number; key: string; type: FieldDef['type'] },
  enabled: boolean,
): Promise<void> {
  await sql`DELETE FROM record_filter_values WHERE field_id = ${field.id}`.execute(tx);
  if (!enabled) return;
  const { rows: records } = await sql<{ id: number; employee_id: number; data: string }>`
    SELECT id, employee_id, data FROM function_records
    WHERE function_id = ${field.function_id} AND deleted_at IS NULL`.execute(tx);
  const pending: Record<string, unknown>[] = [];
  const flush = async (): Promise<void> => {
    if (pending.length === 0) return;
    await untyped(tx).insertInto('record_filter_values').values(pending.splice(0)).execute();
  };
  for (const record of records) {
    const row = toFilterRow(field, (JSON.parse(record.data) as RecordData)[field.key]);
    if (!row) continue;
    pending.push({ ...row, record_id: record.id, employee_id: record.employee_id });
    if (pending.length >= INSERT_CHUNK) await flush();
  }
  await flush();
}
