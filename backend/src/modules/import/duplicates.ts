import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import type { RecordData } from '../records/dynamic-validator';

const CHUNK = 500;

/** Dạng chuẩn để so sánh bản ghi trên đúng các cột có trong tệp (vắng = null; checkbox vắng = false). */
export function canonicalRecord(data: RecordData, keys: readonly string[], checkboxKeys: ReadonlySet<string>): string {
  return JSON.stringify(
    keys.map((key) => {
      const value = data[key];
      if (value === undefined || value === null) return checkboxKeys.has(key) ? false : null;
      return typeof value === 'string' ? value.trim() : value;
    }),
  );
}

/** Bản ghi chưa xóa của chức năng theo nhân sự, đã đưa về dạng chuẩn trên các cột có trong tệp. */
export async function loadExistingCanonicals(
  functionId: number,
  employeeIds: readonly number[],
  keys: readonly string[],
  checkboxKeys: ReadonlySet<string>,
): Promise<Map<number, Set<string>>> {
  const byEmployee = new Map<number, Set<string>>();
  for (let start = 0; start < employeeIds.length; start += CHUNK) {
    const ids = employeeIds.slice(start, start + CHUNK);
    const { rows } = await sql<{ employee_id: number; data: string }>`
      SELECT employee_id, data FROM function_records
      WHERE function_id = ${functionId} AND deleted_at IS NULL AND employee_id IN (${sql.join(ids)})`.execute(getDb());
    for (const row of rows) {
      const set = byEmployee.get(row.employee_id) ?? new Set<string>();
      set.add(canonicalRecord(JSON.parse(row.data) as RecordData, keys, checkboxKeys));
      byEmployee.set(row.employee_id, set);
    }
  }
  return byEmployee;
}

/** Nhận biết dòng trùng với DB hoặc với dòng phía trên trong tệp. */
export class DuplicateDetector {
  private readonly seen = new Map<number, Set<string>>();

  constructor(existing: Map<number, Set<string>>) {
    for (const [employeeId, set] of existing) this.seen.set(employeeId, new Set(set));
  }

  /** true nếu đã gặp; luôn ghi nhận để dòng sau trùng với dòng này. */
  checkAndRemember(employeeId: number, canonical: string): boolean {
    const set = this.seen.get(employeeId) ?? new Set<string>();
    const duplicate = set.has(canonical);
    set.add(canonical);
    this.seen.set(employeeId, set);
    return duplicate;
  }
}
