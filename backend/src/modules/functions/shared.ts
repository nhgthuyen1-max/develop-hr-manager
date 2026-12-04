import { sql } from 'kysely';
import { jsonExtract } from '../../db/dialect';
import { conflict } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import type { DbRow, Tx } from '../../lib/soft-delete';

/** Dòng cùng tên (so sánh không dấu, không phân biệt hoa/thường, kể cả đã xóa mềm) trong `table`. */
export async function findSameName(
  tx: Tx,
  table: 'functions' | 'function_catalogs',
  name: string,
  scope: { column: string; value: number } | null,
  excludeId?: number,
): Promise<DbRow | undefined> {
  const where = scope ? sql`WHERE ${sql.ref(scope.column)} = ${scope.value}` : sql``;
  const { rows } = await sql<DbRow>`SELECT id, name, deleted_at FROM ${sql.table(table)} ${where}`.execute(tx);
  const wanted = normalize(name);
  return rows.find((r) => r.id !== excludeId && normalize(r.name) === wanted);
}

export function assertNameFree(existing: DbRow | undefined, label: string): void {
  if (!existing) return;
  const hint = existing.deleted_at ? ' (thuộc mục đã xóa, hãy khôi phục từ Thùng rác)' : '';
  const message = `${label} đã tồn tại${hint}`;
  throw conflict(message, { name: message });
}

/** Số bản ghi (chưa xóa, của nhân sự chưa xóa) có hoặc thiếu giá trị ở trường `key`. */
export async function countRecordsByValue(
  tx: Tx,
  functionId: number,
  key: string,
  mode: 'present' | 'missing',
): Promise<number> {
  const value = jsonExtract('r.data', key);
  const condition = mode === 'present' ? sql`${value} IS NOT NULL` : sql`(${value} IS NULL OR ${value} = '')`;
  const { rows } = await sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM function_records r
    JOIN employees e ON e.id = r.employee_id AND e.deleted_at IS NULL
    WHERE r.function_id = ${functionId} AND r.deleted_at IS NULL AND ${condition}`.execute(tx);
  return rows[0].n;
}

/** Số bản ghi có trường `key` = id mục danh mục. */
export async function countRecordsUsingItem(tx: Tx, functionId: number, key: string, itemId: number): Promise<number> {
  const { rows } = await sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM function_records r
    JOIN employees e ON e.id = r.employee_id AND e.deleted_at IS NULL
    WHERE r.function_id = ${functionId} AND r.deleted_at IS NULL AND ${jsonExtract('r.data', key)} = ${itemId}`.execute(tx);
  return rows[0].n;
}

/** Số bản ghi chức năng (qua mọi trường `lookup` chưa xóa cùng loại) đang dùng mục danh mục chung `itemId`. */
export async function countRecordsUsingLookupItem(tx: Tx, lookupType: string, itemId: number): Promise<number> {
  const { rows: fields } = await sql<{ function_id: number; key: string }>`
    SELECT ff.function_id, ff.key FROM function_fields ff
    JOIN functions f ON f.id = ff.function_id AND f.deleted_at IS NULL
    WHERE ff.deleted_at IS NULL AND ff.type = 'lookup' AND ${jsonExtract('ff.options', 'lookupType')} = ${lookupType}`.execute(tx);
  let total = 0;
  for (const field of fields) total += await countRecordsUsingItem(tx, field.function_id, field.key, itemId);
  return total;
}

/** 1250 → "1.250" (không phụ thuộc ICU của Node). */
export const formatCount = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
