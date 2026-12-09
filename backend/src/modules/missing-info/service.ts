import { sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { escapeLike, jsonHasValue } from '../../db/dialect';
import { badRequest } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import { Page, PageParams, toPage } from '../../lib/pagination';
import { normalizeStaffCode } from '../../lib/staff-code';
import type { DbRow } from '../../lib/soft-delete';
import { LoadedMissingFields, loadMissingFields, MAX_MISSING_FIELDS, MissingFieldDef } from './fields';

const positiveInt = z.coerce.number().int('Giá trị không hợp lệ').positive('Giá trị không hợp lệ');
const flagParam = z
  .enum(['1', '0', 'true', 'false'], { error: 'Giá trị phải là 1 hoặc 0' })
  .transform((v) => v === '1' || v === 'true');

/** Tham số chung của danh sách và xuất Excel; `fields` là danh sách khóa cách nhau bởi dấu phẩy (kiểm tra ở `resolveFields`). */
export const missingInfoQuerySchema = z.object({
  fields: z.string({ error: 'Hãy chọn ít nhất 1 trường' }).trim().default(''),
  unitId: positiveInt.optional(),
  departmentId: positiveInt.optional(),
  employeeTypeId: positiveInt.optional(),
  includeLeft: flagParam.optional(),
  q: z.string().trim().optional(),
  page: z.unknown().optional(),
  pageSize: z.unknown().optional(),
});
export type MissingInfoQuery = z.infer<typeof missingInfoQuerySchema>;

type SqlCondition = ReturnType<typeof sql<boolean>>;

/** Biểu mẫu "người này thiếu trường" trên bảng `employees e` (mục 3.5 của kế hoạch). */
function missingCondition(def: MissingFieldDef): SqlCondition {
  switch (def.kind) {
    case 'photo':
      return sql<boolean>`e.photo_file_id IS NULL`;
    case 'emp': {
      const column = sql.ref(`e.${def.def.column}`);
      return def.def.kind === 'text' ? sql<boolean>`(${column} IS NULL OR trim(${column}) = '')` : sql<boolean>`${column} IS NULL`;
    }
    case 'fn':
      return sql<boolean>`NOT EXISTS (SELECT 1 FROM function_records r
        WHERE r.employee_id = e.id AND r.function_id = ${def.functionId} AND r.deleted_at IS NULL)`;
    case 'tr':
      return sql<boolean>`NOT EXISTS (SELECT 1 FROM training_courses c
        WHERE c.employee_id = e.id AND c.type_item_id = ${def.typeItemId} AND c.deleted_at IS NULL)`;
    case 'ff':
      return sql<boolean>`NOT EXISTS (SELECT 1 FROM function_records r
        WHERE r.employee_id = e.id AND r.function_id = ${def.functionId} AND r.deleted_at IS NULL
        AND ${jsonHasValue('r.data', def.fieldKey)})`;
  }
}

/** Đổi chuỗi `fields` thành danh sách định nghĩa (bỏ khóa lặp, giữ thứ tự); sai → 400 theo khóa `fields`. */
export function resolveFields(raw: string, loaded: LoadedMissingFields): MissingFieldDef[] {
  const keys = [...new Set(raw.split(',').map((k) => k.trim()).filter((k) => k !== ''))];
  if (keys.length === 0) throw badRequest('Hãy chọn ít nhất 1 trường', { fields: 'Hãy chọn ít nhất 1 trường' });
  if (keys.length > MAX_MISSING_FIELDS) {
    throw badRequest(`Chỉ chọn tối đa ${MAX_MISSING_FIELDS} trường`, { fields: `Chỉ chọn tối đa ${MAX_MISSING_FIELDS} trường` });
  }
  const unknown = keys.filter((k) => !loaded.byKey.has(k));
  if (unknown.length > 0) {
    throw badRequest('Trường rà soát không hợp lệ', { fields: `Khóa không hợp lệ hoặc không rà soát được: ${unknown.join(', ')}` });
  }
  return keys.map((k) => loaded.byKey.get(k) as MissingFieldDef);
}

/** Điều kiện chung: nhân sự chưa xóa, trạng thái, lọc đơn vị/khoa/loại NV, `q` (không dấu hoặc đúng Mã CBVC), và HỢP các trường thiếu. */
function filterConditions(query: MissingInfoQuery, defs: MissingFieldDef[]): SqlCondition[] {
  const conditions: SqlCondition[] = [sql<boolean>`e.deleted_at IS NULL`];
  if (!query.includeLeft) conditions.push(sql<boolean>`e.status = 'WORKING'`);
  if (query.unitId !== undefined) conditions.push(sql<boolean>`e.unit_id = ${query.unitId}`);
  if (query.departmentId !== undefined) conditions.push(sql<boolean>`e.department_id = ${query.departmentId}`);
  if (query.employeeTypeId !== undefined) conditions.push(sql<boolean>`e.employee_type_id = ${query.employeeTypeId}`);
  const keyword = query.q ? normalize(query.q) : '';
  if (keyword) {
    const likes = keyword.split(' ').map((t) => sql<boolean>`e.search_text LIKE ${`%${escapeLike(t)}%`} ESCAPE '\\'`);
    conditions.push(sql<boolean>`(${sql.join(likes, sql` AND `)} OR e.staff_code = ${normalizeStaffCode(query.q as string)})`);
  }
  conditions.push(sql<boolean>`(${sql.join(defs.map(missingCondition), sql` OR `)})`);
  return conditions;
}

const FROM_EMPLOYEES = sql`FROM employees e JOIN units u ON u.id = e.unit_id JOIN departments d ON d.id = e.department_id`;
/** Thứ tự khoa/phòng, họ tên không dấu (`search_text` bắt đầu bằng họ tên đã bỏ dấu), Mã CBVC. */
const ORDER = sql`ORDER BY d.sort_order, d.name COLLATE NOCASE, e.search_text, e.staff_code, e.id`;

export interface MissingInfoRow {
  id: number;
  staffCode: string;
  fullName: string;
  status: string;
  unit: { id: number; name: string };
  department: { id: number; name: string };
  /** Khóa các trường còn thiếu, theo thứ tự đã chọn. */
  missing: string[];
  missingCount: number;
}

/** Với các nhân sự của trang hiện tại, tính trường nào còn thiếu (mỗi khóa một cột CASE). */
async function loadMissingFlags(ids: number[], defs: MissingFieldDef[]): Promise<Map<number, string[]>> {
  const flags = sql.join(defs.map((def, i) => sql`CASE WHEN ${missingCondition(def)} THEN 1 ELSE 0 END AS ${sql.ref(`m${i}`)}`));
  const { rows } = await sql<DbRow>`SELECT e.id, ${flags} FROM employees e WHERE e.id IN (${sql.join(ids)})`.execute(getDb());
  return new Map(rows.map((r) => [r.id as number, defs.filter((_, i) => r[`m${i}`] === 1).map((d) => d.key)]));
}

function toRow(row: DbRow, missing: string[]): MissingInfoRow {
  return {
    id: row.id, staffCode: row.staff_code, fullName: row.full_name, status: row.status,
    unit: { id: row.unit_id, name: row.unit_name },
    department: { id: row.department_id, name: row.department_name },
    missing, missingCount: missing.length,
  };
}

const SELECT_PEOPLE = sql`SELECT e.id, e.staff_code, e.full_name, e.status, e.unit_id, e.department_id,
  u.name AS unit_name, d.name AS department_name`;

/** Danh sách người thiếu ít nhất 1 trường đã chọn (mỗi người 1 dòng), phân trang. */
export async function listMissingInfo(query: MissingInfoQuery, params: PageParams): Promise<Page<MissingInfoRow>> {
  const defs = resolveFields(query.fields, await loadMissingFields());
  const where = sql.join(filterConditions(query, defs), sql` AND `);
  const { rows } = await sql<DbRow>`${SELECT_PEOPLE}, COUNT(*) OVER () AS total_count
    ${FROM_EMPLOYEES} WHERE ${where} ${ORDER} LIMIT ${params.pageSize} OFFSET ${params.offset}`.execute(getDb());
  let total = rows.length > 0 ? Number(rows[0].total_count) : 0;
  if (rows.length === 0 && params.offset > 0) {
    // Trang vượt quá cuối danh sách không có dòng nào mang tổng số nên đếm riêng.
    total = Number((await sql<DbRow>`SELECT COUNT(*) AS n ${FROM_EMPLOYEES} WHERE ${where}`.execute(getDb())).rows[0].n);
  }
  const flags = rows.length > 0 ? await loadMissingFlags(rows.map((r) => r.id as number), defs) : new Map<number, string[]>();
  return toPage(rows.map((r) => toRow(r, flags.get(r.id as number) ?? [])), total, params);
}

/** Toàn bộ người thiếu (cho xuất Excel); vượt `maxRows` → 400 yêu cầu thu hẹp bộ lọc. */
export async function listAllMissingInfo(
  query: MissingInfoQuery,
  defs: MissingFieldDef[],
  maxRows: number,
): Promise<MissingInfoRow[]> {
  const where = sql.join(filterConditions(query, defs), sql` AND `);
  const { rows } = await sql<DbRow>`${SELECT_PEOPLE} ${FROM_EMPLOYEES} WHERE ${where} ${ORDER} LIMIT ${maxRows + 1}`.execute(getDb());
  if (rows.length > maxRows) {
    const total = Number((await sql<DbRow>`SELECT COUNT(*) AS n ${FROM_EMPLOYEES} WHERE ${where}`.execute(getDb())).rows[0].n);
    throw badRequest(`Có ${total} nhân sự, vượt giới hạn ${maxRows}. Vui lòng thu hẹp bộ lọc`);
  }
  const flags = new Map<number, string[]>();
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500).map((r) => r.id as number);
    for (const [id, keys] of await loadMissingFlags(chunk, defs)) flags.set(id, keys);
  }
  return rows.map((r) => toRow(r, flags.get(r.id as number) ?? []));
}
