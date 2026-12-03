import { getSqlite } from '../db/connection';

export interface TableFingerprint {
  count: number;
  maxId: number;
  /** Tổng `version` (chỉ bảng có cột này). */
  versionSum?: number;
}

export type Fingerprint = Record<string, TableFingerprint>;

interface TableSpec {
  table: string;
  hasVersion: boolean;
  /** Điều kiện loại dòng khỏi dấu vân tay. */
  where?: string;
}

/**
 * Dấu vân tay dữ liệu (PLAN 5.9.4): so trước/sau nhập để chứng minh ROLLBACK hoặc khôi phục vật lý
 * đưa dữ liệu về đúng trạng thái cũ. Audit `BACKUP` bị loại: nó được ghi NGOÀI transaction nhập
 * (nên không bị ROLLBACK) và không nằm trong chính bản sao lưu vừa chụp.
 */
const TABLES: TableSpec[] = [
  { table: 'employees', hasVersion: true },
  { table: 'function_records', hasVersion: true },
  { table: 'record_filter_values', hasVersion: false },
  { table: 'staff_code_history', hasVersion: false },
  { table: 'audit_logs', hasVersion: false, where: "action <> 'BACKUP'" },
];

/** Tính dấu vân tay bằng kết nối đồng bộ (không đi qua khóa kết nối của Kysely). */
export function computeFingerprint(sqlite: ReturnType<typeof getSqlite> = getSqlite()): Fingerprint {
  const result: Fingerprint = {};
  for (const { table, hasVersion, where } of TABLES) {
    const versionColumn = hasVersion ? ', TOTAL(version) AS v' : '';
    const filter = where ? ` WHERE ${where}` : '';
    const row = sqlite
      .prepare(`SELECT COUNT(*) AS c, COALESCE(MAX(id), 0) AS m${versionColumn} FROM ${table}${filter}`)
      .get() as { c: number; m: number; v?: number };
    result[table] = { count: row.c, maxId: row.m, ...(hasVersion ? { versionSum: row.v } : {}) };
  }
  return result;
}

export const fingerprintsEqual = (a: Fingerprint, b: Fingerprint): boolean => JSON.stringify(a) === JSON.stringify(b);

export const parseFingerprint = (json: string | null): Fingerprint | null =>
  json ? (JSON.parse(json) as Fingerprint) : null;
