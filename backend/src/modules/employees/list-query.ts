import { sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { escapeLike } from '../../db/dialect';
import { todayVN } from '../../lib/age';
import { normalize } from '../../lib/normalize';
import { Page, PageParams, toPage } from '../../lib/pagination';
import { normalizeStaffCode } from '../../lib/staff-code';
import { loadRefs, toSummary } from './service';

const positiveInt = z.coerce.number().int('Giá trị không hợp lệ').positive('Giá trị không hợp lệ');
const ageValue = z.coerce.number().int('Tuổi không hợp lệ').min(0, 'Tuổi không hợp lệ').max(150, 'Tuổi không hợp lệ');

const SORTS = {
  name: 'full_name COLLATE NOCASE ASC',
  '-name': 'full_name COLLATE NOCASE DESC',
  code: 'staff_code ASC',
  '-code': 'staff_code DESC',
  dob: 'date_of_birth ASC',
  '-dob': 'date_of_birth DESC',
} as const;

export const listEmployeesQuerySchema = z
  .object({
    q: z.string().trim().optional(),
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
  })
  .refine((v) => v.ageFrom === undefined || v.ageTo === undefined || v.ageFrom <= v.ageTo, {
    message: 'Tuổi từ không được lớn hơn tuổi đến',
    path: ['ageFrom'],
  });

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

function baseQuery(query: ListEmployeesQuery) {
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
    qb = qb.where(sql<boolean>`(${likeAll(tokens)} OR staff_code = ${code})`);
  }
  return qb;
}

/** Danh sách + tìm kiếm không dấu + lọc cố định (US-11). Mã CBVC khớp chính xác đứng đầu. */
export async function listEmployees(query: ListEmployeesQuery, params: PageParams): Promise<Page<ReturnType<typeof toSummary>>> {
  const qb = baseQuery(query);
  const { total } = await qb.select((eb) => eb.fn.countAll<number>().as('total')).executeTakeFirstOrThrow();
  let rowsQuery = qb.selectAll();
  if (query.q) rowsQuery = rowsQuery.orderBy(sql`CASE WHEN staff_code = ${normalizeStaffCode(query.q)} THEN 0 ELSE 1 END`);
  const rows = await rowsQuery
    .orderBy(sql.raw(SORTS[query.sort]))
    .orderBy('id')
    .limit(params.pageSize)
    .offset(params.offset)
    .execute();
  const refs = await loadRefs(rows);
  return toPage(rows.map((r) => toSummary(r, refs)), Number(total), params);
}
