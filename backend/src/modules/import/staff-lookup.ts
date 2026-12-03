import { sql } from 'kysely';
import { getDb } from '../../db/connection';

export interface StaffRef {
  id: number;
  deleted: boolean;
}

const CHUNK = 500;

/** Tra hồ sơ theo Mã CBVC đã chuẩn hóa (kể cả hồ sơ đã xóa mềm). */
export async function loadStaffByCode(codes: readonly string[]): Promise<Map<string, StaffRef>> {
  const found = new Map<string, StaffRef>();
  const unique = [...new Set(codes)];
  for (let start = 0; start < unique.length; start += CHUNK) {
    const chunk = unique.slice(start, start + CHUNK);
    const { rows } = await sql<{ id: number; staff_code: string; deleted_at: string | null }>`
      SELECT id, staff_code, deleted_at FROM employees WHERE staff_code IN (${sql.join(chunk)})`.execute(getDb());
    for (const row of rows) found.set(row.staff_code, { id: row.id, deleted: row.deleted_at !== null });
  }
  return found;
}
