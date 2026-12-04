import { sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { escapeLike } from '../../db/dialect';
import { todayVN } from '../../lib/age';
import { badRequest } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import { Page, PageParams, toPage } from '../../lib/pagination';
import { normalizeStaffCode } from '../../lib/staff-code';
import { isValidDate } from '../records/dynamic-validator';
import { loadRefs, toSummary } from './service';

const positiveInt = z.coerce.number().int('Giá trị không hợp lệ').positive('Giá trị không hợp lệ');
const ageValue = z.coerce.number().int('Tuổi không hợp lệ').min(0, 'Tuổi không hợp lệ').max(150, 'Tuổi không hợp lệ');

export const SORTS = {
  name: 'full_name COLLATE NOCASE ASC',
  '-name': 'full_name COLLATE NOCASE DESC',
  code: 'staff_code ASC',
  '-code': 'staff_code DESC',
  dob: 'date_of_birth ASC',
  '-dob': 'date_of_birth DESC',
} as const;

const flagParam = z.enum(['1', '0', 'true', 'false'], { error: 'Giá trị phải là 1 hoặc 0' }).transform((v) => v === '1' || v === 'true');

/** `looseObject` giữ lại các khóa `ff.<fieldId>[.from|.to]` (bộ lọc theo trường chức năng, kiểm tra ở `buildDynamicFilters`). */
export const listEmployeesQueryObject = z
  .looseObject({
    q: z.string().trim().optional(),
    /** Tìm `q` cả trong nội dung bản ghi chức năng. */
    inRecords: flagParam.optional(),
    unitId: positiveInt.optional(),
    departmentId: positiveInt.optional(),
    employeeTypeId: positiveInt.optional(),
    positionId: positiveInt.optional(),
    professionalTitleId: positiveInt.optional(),
    gender: z.enum(['MALE', 'FEMALE'], { error: 'Giới tính phải là MALE hoặc FEMALE' }).optional(),
    /** Mặc định chỉ WORKING; ALL = cả nghỉ việc. */
    status: z.enum(['WORKING', 'LEFT', 'ALL'], { error: 'Trạng thái không hợp lệ' }).default('WORKING'),
    ageFrom: ageValue.optional(),
    ageTo: ageValue.optional(),
    sort: z.enum(Object.keys(SORTS) as [keyof typeof SORTS, ...(keyof typeof SORTS)[]], { error: 'sort không hợp lệ' }).default('name'),
    page: z.unknown().optional(),
    pageSize: z.unknown().optional(),
  });

/** Thêm kiểm tra khoảng tuổi (dùng cho cả danh sách và xuất Excel, sau khi có thể `extend` thêm khóa). */
export const withAgeRangeCheck = <T extends z.ZodType<{ ageFrom?: number; ageTo?: number }>>(schema: T) =>
  schema.refine((v) => v.ageFrom === undefined || v.ageTo === undefined || v.ageFrom <= v.ageTo, {
    message: 'Tuổi từ không được lớn hơn tuổi đến',
    path: ['ageFrom'],
  });

export const listEmployeesQuerySchema = withAgeRangeCheck(listEmployeesQueryObject);

export type ListEmployeesQuery = z.infer<typeof listEmployeesQuerySchema>;

/** Dịch `years` năm về trước từ `ymd`; 29/02 không có ở năm đích thì lùi về 28/02. */
function shiftYears(ymd: string, years: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const target = y - years;
  const lastDay = new Date(Date.UTC(target, m, 0)).getUTCDate();
  return `${String(target).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

/** Tuổi ≥ n ⇔ ngày sinh ≤ hôm nay − n năm; tuổi ≤ n ⇔ ngày sinh > hôm nay − (n+1) năm. */
export const dobLatestForAgeAtLeast = (years: number, today = todayVN()): string => shiftYears(today, years);
export const dobEarliestExclusiveForAgeAtMost = (years: number, today = todayVN()): string => shiftYears(today, years + 1);

const likeAll = (tokens: string[]) =>
  sql.join(tokens.map((t) => sql`search_text LIKE ${`%${escapeLike(t)}%`} ESCAPE '\\'`), sql` AND `);

type SqlCondition = ReturnType<typeof sql<boolean>>;

const RECORD_ALIVE = sql`JOIN function_records r ON r.id = v.record_id AND r.deleted_at IS NULL
  JOIN functions f ON f.id = r.function_id AND f.deleted_at IS NULL`;

interface FieldFilterInput {
  fieldId: number;
  type: string;
  plain?: string;
  from?: string;
  to?: string;
}

const FF_KEY = /^ff\.(\d+)(?:\.(from|to))?$/;

function collectFieldFilters(query: Record<string, unknown>): Map<number, FieldFilterInput> {
  const byField = new Map<number, FieldFilterInput>();
  for (const [key, value] of Object.entries(query)) {
    if (!key.startsWith('ff.')) continue;
    const match = FF_KEY.exec(key);
    if (!match) throw badRequest('Bộ lọc không hợp lệ', { [key]: 'Khóa lọc phải dạng ff.<fieldId>, ff.<fieldId>.from hoặc ff.<fieldId>.to' });
    if (typeof value !== 'string') throw badRequest('Bộ lọc không hợp lệ', { [key]: 'Giá trị lọc không hợp lệ' });
    const fieldId = Number(match[1]);
    const entry = byField.get(fieldId) ?? { fieldId, type: '' };
    if (match[2] === 'from') entry.from = value;
    else if (match[2] === 'to') entry.to = value;
    else entry.plain = value;
    byField.set(fieldId, entry);
  }
  return byField;
}

/** Điều kiện trên `record_filter_values` của một trường; ném 400 theo `ff.<id>` nếu giá trị không hợp lệ. */
function fieldCondition(input: FieldFilterInput): SqlCondition {
  const key = `ff.${input.fieldId}`;
  const fail = (message: string): never => { throw badRequest('Bộ lọc không hợp lệ', { [key]: message }); };
  const parts: SqlCondition[] = [];
  const rangeAllowed = input.type === 'number' || input.type === 'date';
  if (!rangeAllowed && (input.from !== undefined || input.to !== undefined)) fail('Trường này không lọc theo khoảng');
  if (input.type === 'text' && input.plain !== undefined) {
    const text = normalize(input.plain);
    if (!text) fail('Giá trị lọc không được rỗng');
    parts.push(sql<boolean>`v.v_text LIKE ${`%${escapeLike(text)}%`} ESCAPE '\\'`);
  } else if ((input.type === 'catalog' || input.type === 'lookup') && input.plain !== undefined) {
    if (!/^\d+$/.test(input.plain)) fail('Mục danh mục không hợp lệ');
    parts.push(sql<boolean>`v.v_num = ${Number(input.plain)}`);
  } else if (input.type === 'checkbox' && input.plain !== undefined) {
    if (!['true', 'false', '1', '0'].includes(input.plain)) fail('Giá trị phải là true hoặc false');
    parts.push(sql<boolean>`v.v_num = ${input.plain === 'true' || input.plain === '1' ? 1 : 0}`);
  } else if (input.type === 'number') {
    const num = (raw: string): number => (raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : fail('Phải là số'));
    if (input.plain !== undefined) parts.push(sql<boolean>`v.v_num = ${num(input.plain)}`);
    if (input.from !== undefined) parts.push(sql<boolean>`v.v_num >= ${num(input.from)}`);
    if (input.to !== undefined) parts.push(sql<boolean>`v.v_num <= ${num(input.to)}`);
    if (input.from !== undefined && input.to !== undefined && num(input.from) > num(input.to)) fail('Giá trị "từ" không được lớn hơn "đến"');
  } else if (input.type === 'date') {
    const date = (raw: string): string => (isValidDate(raw) ? raw : fail('Ngày phải dạng YYYY-MM-DD hợp lệ'));
    if (input.plain !== undefined) parts.push(sql<boolean>`v.v_date = ${date(input.plain)}`);
    if (input.from !== undefined) parts.push(sql<boolean>`v.v_date >= ${date(input.from)}`);
    if (input.to !== undefined) parts.push(sql<boolean>`v.v_date <= ${date(input.to)}`);
    if (input.from !== undefined && input.to !== undefined && input.from > input.to) fail('Ngày "từ" không được sau ngày "đến"');
  }
  return sql<boolean>`EXISTS (SELECT 1 FROM record_filter_values v ${RECORD_ALIVE}
    WHERE v.employee_id = employees.id AND v.field_id = ${input.fieldId} AND ${sql.join(parts, sql` AND `)})`;
}

/**
 * Bộ lọc theo trường chức năng (US-11): mỗi trường là một điều kiện "có ít nhất 1 bản ghi thỏa";
 * nhiều trường = AND. Trường không tồn tại/đã xóa/không `filterable` (hoặc chức năng đã xóa) → 400.
 */
async function buildDynamicFilters(query: Record<string, unknown>): Promise<SqlCondition[]> {
  const inputs = collectFieldFilters(query);
  if (inputs.size === 0) return [];
  const { rows } = await sql<{ id: number; type: string; filterable: number }>`
    SELECT ff.id, ff.type, ff.filterable FROM function_fields ff
    JOIN functions f ON f.id = ff.function_id AND f.deleted_at IS NULL
    WHERE ff.deleted_at IS NULL AND ff.id IN (${sql.join([...inputs.keys()])})`.execute(getDb());
  const byId = new Map(rows.map((r) => [r.id, r]));
  return [...inputs.values()].map((input) => {
    const field = byId.get(input.fieldId);
    if (!field || field.filterable !== 1) {
      throw badRequest('Bộ lọc không hợp lệ', { [`ff.${input.fieldId}`]: 'Trường không tồn tại hoặc không cho phép lọc' });
    }
    return fieldCondition({ ...input, type: field.type });
  });
}

/** Nhân sự có ít nhất 1 bản ghi (chưa xóa, chức năng chưa xóa) chứa mọi từ khóa trong `search_text`. */
function recordKeywordCondition(tokens: string[]): SqlCondition {
  const likes = sql.join(tokens.map((t) => sql`r.search_text LIKE ${`%${escapeLike(t)}%`} ESCAPE '\\'`), sql` AND `);
  return sql<boolean>`EXISTS (SELECT 1 FROM function_records r JOIN functions f ON f.id = r.function_id AND f.deleted_at IS NULL
    WHERE r.employee_id = employees.id AND r.deleted_at IS NULL AND ${likes})`;
}

/**
 * Truy vấn nền (lọc cố định + từ khóa + lọc chức năng) dùng chung cho danh sách và xuất Excel.
 * Bọc trong `{ qb }` vì query builder của Kysely là thenable (không được trả thẳng từ hàm async).
 */
export async function buildEmployeeFilterQuery(query: ListEmployeesQuery) {
  let qb = getDb().selectFrom('employees').where('deleted_at', 'is', null);
  if (query.status !== 'ALL') qb = qb.where('status', '=', query.status);
  if (query.unitId !== undefined) qb = qb.where('unit_id', '=', query.unitId);
  if (query.departmentId !== undefined) qb = qb.where('department_id', '=', query.departmentId);
  if (query.employeeTypeId !== undefined) qb = qb.where('employee_type_id', '=', query.employeeTypeId);
  if (query.positionId !== undefined) qb = qb.where('position_id', '=', query.positionId);
  if (query.professionalTitleId !== undefined) qb = qb.where('professional_title_id', '=', query.professionalTitleId);
  if (query.gender) qb = qb.where('gender', '=', query.gender);
  if (query.ageFrom !== undefined) qb = qb.where('date_of_birth', '<=', dobLatestForAgeAtLeast(query.ageFrom));
  if (query.ageTo !== undefined) qb = qb.where('date_of_birth', '>', dobEarliestExclusiveForAgeAtMost(query.ageTo));
  const keyword = query.q ? normalize(query.q) : '';
  if (keyword) {
    const tokens = keyword.split(' ');
    const code = normalizeStaffCode(query.q as string);
    const inRecords = query.inRecords ? sql` OR ${recordKeywordCondition(tokens)}` : sql``;
    qb = qb.where(sql<boolean>`(${likeAll(tokens)} OR staff_code = ${code}${inRecords})`);
  }
  for (const condition of await buildDynamicFilters(query)) qb = qb.where(condition);
  return { qb };
}

/** Danh sách + tìm kiếm không dấu + lọc cố định (US-11). Mã CBVC khớp chính xác đứng đầu. */
/** Bộ lọc nặng (từ khóa hoặc lọc theo trường chức năng): mỗi lượt quét tốn kém nên tổng số được đếm cùng lượt quét. */
const isHeavyFilter = (query: ListEmployeesQuery): boolean =>
  Boolean(query.q) || Object.keys(query).some((key) => key.startsWith('ff.'));

export async function listEmployees(query: ListEmployeesQuery, params: PageParams): Promise<Page<ReturnType<typeof toSummary>>> {
  const { qb } = await buildEmployeeFilterQuery(query);
  const countTogether = isHeavyFilter(query);
  const countAll = async (): Promise<number> =>
    Number((await qb.select((eb) => eb.fn.countAll<number>().as('total')).executeTakeFirstOrThrow()).total);
  // Danh sách không lọc: đếm riêng nhanh hơn (quét chỉ mục). Có lọc nặng: window function tránh chạy bộ lọc lần thứ hai.
  let total = countTogether ? 0 : await countAll();
  let rowsQuery = qb.selectAll().select((eb) => (countTogether ? eb.fn.countAll<number>().over() : sql<number>`0`).as('total_count'));
  if (query.q) rowsQuery = rowsQuery.orderBy(sql`CASE WHEN staff_code = ${normalizeStaffCode(query.q)} THEN 0 ELSE 1 END`);
  const rows = await rowsQuery
    .orderBy(sql.raw(SORTS[query.sort]))
    .orderBy('id')
    .limit(params.pageSize)
    .offset(params.offset)
    .execute();
  if (countTogether) {
    // Trang vượt quá cuối danh sách không có dòng nào mang tổng số nên đếm riêng.
    total = rows.length > 0 ? Number(rows[0].total_count) : params.offset > 0 ? await countAll() : 0;
  }
  const refs = await loadRefs(rows);
  return toPage(rows.map((r) => toSummary(r, refs)), total, params);
}
