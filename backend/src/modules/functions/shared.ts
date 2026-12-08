import { sql } from 'kysely';
import { jsonExtract } from '../../db/dialect';
import { conflict } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import type { DbRow, Tx } from '../../lib/soft-delete';

/** Chức năng cùng tên (so sánh không dấu, không phân biệt hoa/thường, kể cả đã xóa mềm). */
export async function findSameName(
  tx: Tx,
  name: string,
  excludeId?: number,
): Promise<DbRow | undefined> {
  const { rows } = await sql<DbRow>`SELECT id, name, deleted_at FROM functions`.execute(tx);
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

/** 1250 → "1.250" (không phụ thuộc ICU của Node). */
export const formatCount = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
