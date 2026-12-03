import { getDb } from '../../db/connection';
import type { AuditAction } from '../../db/schema';
import { Page, PageParams, toPage } from '../../lib/pagination';
import { normalizeStaffCode } from '../../lib/staff-code';

export interface AuditFilter {
  entity?: string;
  action?: AuditAction;
  userId?: number;
  employeeId?: number;
  staffCode?: string;
  from?: string; // YYYY-MM-DD giờ VN, tính cả ngày đó
  to?: string; // YYYY-MM-DD giờ VN, tính cả ngày đó
}

export interface AuditRow {
  id: number;
  createdAt: string;
  userId: number | null;
  username: string | null;
  userFullName: string | null;
  action: AuditAction;
  entity: string;
  entityId: number | null;
  employeeId: number | null;
  staffCode: string | null;
  employeeName: string | null;
  before: unknown;
  after: unknown;
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** 00:00 giờ VN của ngày `ymd` (+ `plusDays`) dưới dạng ISO UTC để so với created_at. */
function vnDayStartIso(ymd: string, plusDays = 0): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + plusDays) - VN_OFFSET_MS).toISOString();
}

const parseJson = (text: string | null): unknown => (text === null ? null : JSON.parse(text));

export async function listAudit(filter: AuditFilter, params: PageParams): Promise<Page<AuditRow>> {
  let query = getDb()
    .selectFrom('audit_logs as a')
    .leftJoin('users as u', 'u.id', 'a.user_id')
    .leftJoin('employees as e', 'e.id', 'a.employee_id');

  if (filter.entity) query = query.where('a.entity', '=', filter.entity);
  if (filter.action) query = query.where('a.action', '=', filter.action);
  if (filter.userId !== undefined) query = query.where('a.user_id', '=', filter.userId);
  if (filter.employeeId !== undefined) query = query.where('a.employee_id', '=', filter.employeeId);
  if (filter.staffCode) query = query.where('e.staff_code', '=', normalizeStaffCode(filter.staffCode));
  if (filter.from) query = query.where('a.created_at', '>=', vnDayStartIso(filter.from));
  if (filter.to) query = query.where('a.created_at', '<', vnDayStartIso(filter.to, 1));

  const { total } = await query
    .select((eb) => eb.fn.countAll<number>().as('total'))
    .executeTakeFirstOrThrow();
  const rows = await query
    .select([
      'a.id',
      'a.created_at',
      'a.user_id',
      'u.username',
      'u.full_name as user_full_name',
      'a.action',
      'a.entity',
      'a.entity_id',
      'a.employee_id',
      'e.staff_code',
      'e.full_name as employee_name',
      'a.before',
      'a.after',
    ])
    .orderBy('a.id', 'desc')
    .limit(params.pageSize)
    .offset(params.offset)
    .execute();

  const data = rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    userId: r.user_id,
    username: r.username,
    userFullName: r.user_full_name,
    action: r.action,
    entity: r.entity,
    entityId: r.entity_id,
    employeeId: r.employee_id,
    staffCode: r.staff_code,
    employeeName: r.employee_name,
    before: parseJson(r.before),
    after: parseJson(r.after),
  }));
  return toPage(data, Number(total), params);
}

/** Kiểm tra chuỗi ngày hợp lệ YYYY-MM-DD (có thật trong lịch). */
export function isRealDate(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
