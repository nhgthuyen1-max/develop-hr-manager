import { sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { escapeLike } from '../../db/dialect';
import type { TrainingLinkStatus } from '../../db/schema';
import { normalize } from '../../lib/normalize';
import { todayVN } from '../../lib/age';
import { Page, PageParams, toPage } from '../../lib/pagination';
import { normalizeStaffCode } from '../../lib/staff-code';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { isValidDate } from '../records/dynamic-validator';
import { COURSE_SCOPES, type CourseScope } from '../training-reports/constants';
import { COST_MAX } from './validation';
import { LINK_TYPE_CODES, resolveTarget, type LinkTypeCode } from './link-target';

const YEAR_MIN = 2000;
const YEAR_MAX = 2100;

const positiveInt = z.coerce.number().int('Giá trị không hợp lệ').positive('Giá trị không hợp lệ');
const flagParam = z.enum(['1', '0', 'true', 'false'], { error: 'Giá trị phải là 1 hoặc 0' }).transform((v) => v === '1' || v === 'true');
const yearParam = z.coerce.number().int('Năm không hợp lệ').min(YEAR_MIN, `Năm từ ${YEAR_MIN} đến ${YEAR_MAX}`).max(YEAR_MAX, `Năm từ ${YEAR_MIN} đến ${YEAR_MAX}`);
const costMinParam = z.coerce.number().int('Kinh phí tối thiểu phải là số nguyên').min(0, 'Kinh phí tối thiểu không được âm').max(COST_MAX, `Kinh phí tối thiểu tối đa ${COST_MAX}`);
const dateParam = z.string().trim().refine(isValidDate, 'Ngày phải hợp lệ, dạng YYYY-MM-DD');

/** Thứ tự sắp xếp; ngày bắt đầu trống luôn xuống cuối, hòa thì theo id. */
const SORTS = {
  startDate: 'c.start_date IS NULL, c.start_date ASC',
  '-startDate': 'c.start_date IS NULL, c.start_date DESC',
  staffCode: 'e.staff_code ASC',
  className: 'c.class_name COLLATE NOCASE ASC',
} as const;
type SortKey = keyof typeof SORTS;

/** Tham số chung của danh sách và xuất Excel lớp đào tạo. */
export const courseListQuerySchema = z
  .object({
    q: z.string().trim().optional(),
    typeItemId: positiveInt.optional(),
    unitId: positiveInt.optional(),
    departmentId: positiveInt.optional(),
    employeeId: positiveInt.optional(),
    completed: flagParam.optional(),
    linkStatus: z.enum(['LINKED', 'NOT_COMPLETED', 'NO_LINK'], { error: 'linkStatus không hợp lệ' }).optional(),
    startFrom: dateParam.optional(),
    startTo: dateParam.optional(),
    includeLeft: flagParam.optional(),
    professionalTitleId: positiveInt.optional(),
    employeeTypeId: positiveInt.optional(),
    costMin: costMinParam.optional(),
    planned: flagParam.optional(),
    scope: z.enum(COURSE_SCOPES, { error: 'scope phải là DOMESTIC hoặc FOREIGN' }).optional(),
    year: yearParam.optional(),
    sort: z.enum(Object.keys(SORTS) as [SortKey, ...SortKey[]], { error: 'sort không hợp lệ' }).default('-startDate'),
    page: z.unknown().optional(),
    pageSize: z.unknown().optional(),
  })
  .refine((v) => v.startFrom === undefined || v.startTo === undefined || v.startFrom <= v.startTo, {
    message: 'Ngày bắt đầu từ không được sau ngày đến',
    path: ['startFrom'],
  });
export type CourseListQuery = z.infer<typeof courseListQuerySchema>;

type SqlCondition = ReturnType<typeof sql<boolean>>;

/** Thuộc quy hoạch (Q1): có mục quy hoạch chưa xóa với `term_end_year` ≥ năm hiện tại (giờ VN), tính theo hồ sơ hiện tại của nhân sự. */
function plannedCondition(planned: boolean): SqlCondition {
  const year = Number(todayVN().slice(0, 4));
  const exists = sql<boolean>`EXISTS (SELECT 1 FROM planning_entries pe WHERE pe.employee_id = c.employee_id AND pe.deleted_at IS NULL AND pe.term_end_year >= ${year})`;
  return planned ? exists : sql<boolean>`NOT ${exists}`;
}

/** Điều kiện lọc: lớp chưa xóa của nhân sự chưa xóa (mặc định chỉ đang làm việc). `q` khớp không dấu tên lớp, trường, loại hình, họ tên hoặc đúng Mã CBVC. */
function conditions(query: CourseListQuery): SqlCondition[] {
  const list: SqlCondition[] = [sql<boolean>`c.deleted_at IS NULL`, sql<boolean>`e.deleted_at IS NULL`];
  if (!query.includeLeft) list.push(sql<boolean>`e.status = 'WORKING'`);
  if (query.typeItemId !== undefined) list.push(sql<boolean>`c.type_item_id = ${query.typeItemId}`);
  if (query.unitId !== undefined) list.push(sql<boolean>`e.unit_id = ${query.unitId}`);
  if (query.departmentId !== undefined) list.push(sql<boolean>`e.department_id = ${query.departmentId}`);
  if (query.employeeId !== undefined) list.push(sql<boolean>`c.employee_id = ${query.employeeId}`);
  if (query.completed !== undefined) list.push(sql<boolean>`c.completed = ${query.completed ? 1 : 0}`);
  if (query.linkStatus !== undefined) list.push(sql<boolean>`c.link_status = ${query.linkStatus}`);
  if (query.startFrom !== undefined) list.push(sql<boolean>`c.start_date >= ${query.startFrom}`);
  if (query.startTo !== undefined) list.push(sql<boolean>`c.start_date <= ${query.startTo}`);
  if (query.professionalTitleId !== undefined) list.push(sql<boolean>`e.professional_title_id = ${query.professionalTitleId}`);
  if (query.employeeTypeId !== undefined) list.push(sql<boolean>`e.employee_type_id = ${query.employeeTypeId}`);
  if (query.costMin !== undefined) list.push(sql<boolean>`COALESCE(c.cost, 0) + COALESCE(c.cost_other, 0) >= ${query.costMin}`);
  if (query.scope !== undefined) list.push(sql<boolean>`c.scope = ${query.scope}`);
  if (query.year !== undefined) list.push(sql<boolean>`c.start_date >= ${`${query.year}-01-01`} AND c.start_date <= ${`${query.year}-12-31`}`);
  if (query.planned !== undefined) list.push(plannedCondition(query.planned));
  const keyword = query.q ? normalize(query.q) : '';
  if (keyword) {
    const likes = keyword.split(' ').map((t) => sql<boolean>`(c.search_text || ' ' || e.search_text) LIKE ${`%${escapeLike(t)}%`} ESCAPE '\\'`);
    list.push(sql<boolean>`(${sql.join(likes, sql` AND `)} OR e.staff_code = ${normalizeStaffCode(query.q as string)})`);
  }
  return list;
}

const FROM = sql`FROM training_courses c
  JOIN employees e ON e.id = c.employee_id
  JOIN units u ON u.id = e.unit_id
  JOIN departments d ON d.id = e.department_id
  JOIN lookup_items it ON it.id = c.type_item_id
  LEFT JOIN lookup_items pos ON pos.id = e.position_id
  LEFT JOIN lookup_items ttl ON ttl.id = e.professional_title_id
  LEFT JOIN lookup_items etp ON etp.id = e.employee_type_id`;

const SELECT = sql`SELECT c.id, c.employee_id, e.staff_code, e.full_name, e.status, e.unit_id, e.department_id,
  u.name AS unit_name, d.name AS department_name, c.type_item_id, it.code AS type_code, it.name AS type_name,
  c.class_name, c.start_date, c.end_date, c.school_name, c.cost, c.dossier_date, c.completed, c.link_status, c.link_data,
  c.scope, c.cost_other, c.note, pos.name AS position_name, ttl.name AS title_name, etp.name AS employee_type_name`;

const orderBy = (sort: SortKey) => sql`ORDER BY ${sql.raw(SORTS[sort])}, c.id`;

export interface CourseListRow {
  id: number;
  employeeId: number;
  staffCode: string;
  fullName: string;
  status: string;
  unit: { id: number; name: string };
  department: { id: number; name: string };
  type: { id: number; code: string; name: string };
  className: string;
  startDate: string | null;
  endDate: string | null;
  schoolName: string | null;
  cost: number | null;
  dossierDate: string | null;
  completed: boolean;
  linkStatus: TrainingLinkStatus;
  scope: CourseScope | null;
  costOther: number | null;
  note: string | null;
  /** Chức vụ, chức danh nghề nghiệp, loại nhân viên theo hồ sơ hiện tại (Q1). */
  positionName: string | null;
  professionalTitleName: string | null;
  employeeTypeName: string | null;
  /** Tên mục mức ở phần văn bằng (trường nguồn tiêu chí của chức năng đích); null khi loại hình không liên kết hoặc chưa nhập. */
  levelName: string | null;
}

/** Khóa trường mức của từng loại hình liên kết hiện đang có đích. */
async function levelKeysByType(): Promise<Map<string, string>> {
  const keys = new Map<string, string>();
  for (const code of LINK_TYPE_CODES) {
    const { target } = await resolveTarget(getDb() as unknown as Tx, code as LinkTypeCode);
    if (target) keys.set(code, target.levelFieldKey);
  }
  return keys;
}

function levelIdOf(row: DbRow, levelKeys: ReadonlyMap<string, string>): number | null {
  const key = levelKeys.get(row.type_code);
  if (!key) return null;
  const value = (JSON.parse(row.link_data || '{}') as Record<string, unknown>)[key];
  return typeof value === 'number' ? value : null;
}

async function loadItemNames(ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const { rows } = await sql<DbRow>`SELECT id, name FROM lookup_items WHERE id IN (${sql.join(ids)})`.execute(getDb());
  return new Map(rows.map((r) => [r.id as number, r.name as string]));
}

async function toRows(rows: DbRow[]): Promise<CourseListRow[]> {
  if (rows.length === 0) return [];
  const levelKeys = await levelKeysByType();
  const levelIds = rows.map((r) => levelIdOf(r, levelKeys));
  const names = await loadItemNames([...new Set(levelIds.filter((id): id is number => id !== null))]);
  return rows.map((r, i) => ({
    id: r.id, employeeId: r.employee_id, staffCode: r.staff_code, fullName: r.full_name, status: r.status,
    unit: { id: r.unit_id, name: r.unit_name }, department: { id: r.department_id, name: r.department_name },
    type: { id: r.type_item_id, code: r.type_code, name: r.type_name },
    className: r.class_name, startDate: r.start_date, endDate: r.end_date, schoolName: r.school_name, cost: r.cost,
    dossierDate: r.dossier_date, completed: r.completed === 1, linkStatus: r.link_status,
    scope: r.scope, costOther: r.cost_other, note: r.note,
    positionName: r.position_name, professionalTitleName: r.title_name, employeeTypeName: r.employee_type_name,
    levelName: levelIds[i] === null ? null : (names.get(levelIds[i] as number) ?? null),
  }));
}

/** Trang danh sách lớp kèm tổng kinh phí của toàn bộ lớp khớp bộ lọc (không chỉ trang hiện tại). */
export interface CourseListPage extends Page<CourseListRow> {
  totalCost: number;
}

/** Tổng kinh phí các lớp khớp bộ lọc; lớp không có kinh phí (NULL) bị bỏ qua, không có lớp nào → 0. */
export async function sumCourseCost(query: CourseListQuery): Promise<number> {
  const where = sql.join(conditions(query), sql` AND `);
  const { rows } = await sql<DbRow>`SELECT COALESCE(SUM(c.cost), 0) AS total_cost ${FROM} WHERE ${where}`.execute(getDb());
  return Number(rows[0].total_cost);
}

/** Danh sách lớp đào tạo, phân trang (tổng số lấy bằng hàm cửa sổ; trang vượt cuối đếm riêng) + tổng kinh phí theo bộ lọc. */
export async function listCourses(query: CourseListQuery, params: PageParams): Promise<CourseListPage> {
  const where = sql.join(conditions(query), sql` AND `);
  const { rows } = await sql<DbRow>`${SELECT}, COUNT(*) OVER () AS total_count ${FROM} WHERE ${where}
    ${orderBy(query.sort)} LIMIT ${params.pageSize} OFFSET ${params.offset}`.execute(getDb());
  let total = rows.length > 0 ? Number(rows[0].total_count) : 0;
  if (rows.length === 0 && params.offset > 0) total = await countCourses(query);
  return { ...toPage(await toRows(rows), total, params), totalCost: await sumCourseCost(query) };
}

export async function countCourses(query: CourseListQuery): Promise<number> {
  const where = sql.join(conditions(query), sql` AND `);
  return Number((await sql<DbRow>`SELECT COUNT(*) AS n ${FROM} WHERE ${where}`.execute(getDb())).rows[0].n);
}

/** Toàn bộ lớp khớp bộ lọc (cho xuất Excel); gọi sau khi đã kiểm tra giới hạn số dòng. */
export async function listAllCourses(query: CourseListQuery, maxRows: number): Promise<CourseListRow[]> {
  const where = sql.join(conditions(query), sql` AND `);
  const { rows } = await sql<DbRow>`${SELECT} ${FROM} WHERE ${where} ${orderBy(query.sort)} LIMIT ${maxRows}`.execute(getDb());
  return toRows(rows);
}
