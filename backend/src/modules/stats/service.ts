import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { todayVN } from '../../lib/age';
import { badRequest, notFound } from '../../lib/errors';
import type { DbRow } from '../../lib/soft-delete';
import { dobLatestForAgeAtLeast } from '../employees/list-query';

export interface CountItem {
  id: number;
  code: string;
  name: string;
  count: number;
}

export const AGE_GROUPS = [
  { key: 'lt30', label: '<30' },
  { key: '30-39', label: '30–39' },
  { key: '40-49', label: '40–49' },
  { key: '50-59', label: '50–59' },
  { key: 'gte60', label: '≥60' },
] as const;

const GENDERS = [
  { gender: 'MALE', label: 'Nam' },
  { gender: 'FEMALE', label: 'Nữ' },
] as const;

/** Chỉ nhân sự đang làm việc, chưa xóa, theo đơn vị (nếu có). `alias` là bí danh bảng employees. */
const workingEmployees = (unitId: number | undefined, alias = 'e') => sql`
  ${sql.ref(`${alias}.deleted_at`)} IS NULL AND ${sql.ref(`${alias}.status`)} = 'WORKING'
  ${unitId === undefined ? sql`` : sql`AND ${sql.ref(`${alias}.unit_id`)} = ${unitId}`}`;

async function countBy(table: 'departments' | 'lookup_items', column: string, unitId: number | undefined): Promise<CountItem[]> {
  const { rows } = await sql<DbRow>`
    SELECT t.id, t.code, t.name, COUNT(*) AS n FROM employees e
    JOIN ${sql.table(table)} t ON t.id = e.${sql.ref(column)}
    WHERE ${workingEmployees(unitId)}
    GROUP BY t.id ORDER BY t.name COLLATE NOCASE, t.id`.execute(getDb());
  return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, count: r.n }));
}

async function countByGender(unitId: number | undefined) {
  const { rows } = await sql<DbRow>`
    SELECT gender, COUNT(*) AS n FROM employees e WHERE ${workingEmployees(unitId)} GROUP BY gender`.execute(getDb());
  const counts = new Map(rows.map((r) => [r.gender as string, r.n as number]));
  return GENDERS.map((g) => ({ ...g, count: counts.get(g.gender) ?? 0 }));
}

/** Tuổi ≥ n ⇔ ngày sinh ≤ hôm nay − n năm (cùng quy tắc với bộ lọc tuổi của danh sách). */
async function countByAgeGroup(unitId: number | undefined, today: string) {
  const [d30, d40, d50, d60] = [30, 40, 50, 60].map((n) => dobLatestForAgeAtLeast(n, today));
  const { rows } = await sql<DbRow>`
    SELECT CASE
      WHEN date_of_birth <= ${d60} THEN 'gte60'
      WHEN date_of_birth <= ${d50} THEN '50-59'
      WHEN date_of_birth <= ${d40} THEN '40-49'
      WHEN date_of_birth <= ${d30} THEN '30-39'
      ELSE 'lt30' END AS grp, COUNT(*) AS n
    FROM employees e WHERE ${workingEmployees(unitId)} GROUP BY grp`.execute(getDb());
  const counts = new Map(rows.map((r) => [r.grp as string, r.n as number]));
  return AGE_GROUPS.map((g) => ({ ...g, count: counts.get(g.key) ?? 0 }));
}

/** Thống kê nhân sự đang làm việc (US-14); mỗi bảng có tổng bằng `total`. `today` truyền vào để test cố định ngày. */
export async function getSummary(unitId: number | undefined, today = todayVN()) {
  const { rows } = await sql<{ n: number }>`SELECT COUNT(*) AS n FROM employees e WHERE ${workingEmployees(unitId)}`.execute(getDb());
  return {
    total: rows[0].n,
    byDepartment: await countBy('departments', 'department_id', unitId),
    byEmployeeType: await countBy('lookup_items', 'employee_type_id', unitId),
    byGender: await countByGender(unitId),
    byAgeGroup: await countByAgeGroup(unitId, today),
  };
}

/**
 * Số nhân sự đang làm việc có ≥ 1 bản ghi (chưa xóa, chức năng chưa xóa) theo từng mục của một
 * trường danh mục "cho phép lọc". Trường không tồn tại/đã xóa → 404; không phải catalog lọc được → 400.
 */
export async function getFunctionFieldStats(fieldId: number, unitId: number | undefined) {
  const { rows: found } = await sql<DbRow>`
    SELECT ff.id, ff.key, ff.label, ff.type, ff.filterable, ff.options, f.id AS function_id, f.name AS function_name
    FROM function_fields ff JOIN functions f ON f.id = ff.function_id AND f.deleted_at IS NULL
    WHERE ff.id = ${fieldId} AND ff.deleted_at IS NULL`.execute(getDb());
  const field = found[0];
  if (!field) throw notFound('Không tìm thấy trường hoặc trường đã bị xóa');
  if ((field.type !== 'catalog' && field.type !== 'lookup') || field.filterable !== 1) {
    throw badRequest('Chỉ thống kê theo trường danh mục cho phép lọc', { fieldId: 'Trường không phải danh mục cho phép lọc' });
  }
  const options = JSON.parse(field.options ?? '{}');
  const { rows: counted } = await sql<DbRow>`
    SELECT v.v_num AS item_id, COUNT(DISTINCT v.employee_id) AS n FROM record_filter_values v
    JOIN function_records r ON r.id = v.record_id AND r.deleted_at IS NULL
    JOIN functions f ON f.id = r.function_id AND f.deleted_at IS NULL
    JOIN employees e ON e.id = v.employee_id
    WHERE v.field_id = ${fieldId} AND ${workingEmployees(unitId)}
    GROUP BY v.v_num`.execute(getDb());
  const counts = new Map(counted.map((r) => [r.item_id as number, r.n as number]));
  const { rows: items } = field.type === 'lookup'
    ? await sql<DbRow>`SELECT id, code, name, deleted_at FROM lookup_items WHERE type = ${options.lookupType as string} ORDER BY sort_order, id`.execute(getDb())
    : await sql<DbRow>`SELECT id, code, name, deleted_at FROM function_catalog_items WHERE catalog_id = ${options.catalogId as number} ORDER BY sort_order, id`.execute(getDb());
  const { rows: total } = await sql<{ n: number }>`SELECT COUNT(*) AS n FROM employees e WHERE ${workingEmployees(unitId)}`.execute(getDb());
  return {
    field: { id: field.id as number, key: field.key as string, label: field.label as string, functionId: field.function_id as number, functionName: field.function_name as string },
    totalEmployees: total[0].n,
    // Mục đã xóa chỉ hiện khi còn bản ghi dùng, để số liệu không bị mất.
    items: items
      .filter((i) => i.deleted_at === null || (counts.get(i.id) ?? 0) > 0)
      .map((i): CountItem => ({ id: i.id, code: i.code, name: i.name, count: counts.get(i.id) ?? 0 })),
  };
}
