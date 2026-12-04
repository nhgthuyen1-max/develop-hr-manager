import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { audit, changedFields } from '../../lib/audit';
import { isUniqueViolationOn } from '../../lib/db-errors';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { todayVN } from '../../lib/age';
import { normalize } from '../../lib/normalize';
import { toPage, type PageParams } from '../../lib/pagination';
import type { Tx } from '../../lib/soft-delete';
import { libraryDisplayName } from '../library/entity';
import { PLANNING_MAX_ENTRIES, planningAuditView } from './entity';
import type { CreateEntryInput, ListEntriesQuery, UpdateEntryInput } from './schemas';

export interface PlanningEntryDto {
  id: number;
  employeeId: number;
  staffCode: string;
  employeeName: string;
  employeeStatus: 'WORKING' | 'LEFT';
  slot: number;
  positionId: number;
  positionCode: string;
  positionName: string;
  rankLevel: number | null;
  departmentId: number;
  departmentName: string;
  unitId: number;
  termStartYear: number;
  termEndYear: number;
  decisionNo: string | null;
  libraryFile: { id: number; name: string } | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

interface EntryJoinRow {
  id: number; employee_id: number; staff_code: string; full_name: string; status: 'WORKING' | 'LEFT'; slot: number;
  position_id: number; position_code: string; position_name: string; rank_level: number | null;
  department_id: number; department_name: string; unit_id: number;
  term_start_year: number; term_end_year: number; decision_no: string | null;
  library_file_id: number | null; file_display_name: string | null; file_original_name: string | null;
  version: number; created_at: string; updated_at: string;
}

const toDto = (r: EntryJoinRow): PlanningEntryDto => ({
  id: r.id, employeeId: r.employee_id, staffCode: r.staff_code, employeeName: r.full_name, employeeStatus: r.status, slot: r.slot,
  positionId: r.position_id, positionCode: r.position_code, positionName: r.position_name, rankLevel: r.rank_level,
  departmentId: r.department_id, departmentName: r.department_name, unitId: r.unit_id,
  termStartYear: r.term_start_year, termEndYear: r.term_end_year, decisionNo: r.decision_no,
  libraryFile: r.library_file_id === null ? null : { id: r.library_file_id, name: libraryDisplayName({ display_name: r.file_display_name, original_name: r.file_original_name ?? '' }) },
  version: r.version, createdAt: r.created_at, updatedAt: r.updated_at,
});

const SELECT_ENTRIES = sql`
  SELECT x.id, x.employee_id, e.staff_code, e.full_name, e.status, x.slot,
    x.position_id, p.code AS position_code, p.name AS position_name, p.rank_level,
    x.department_id, d.name AS department_name, d.unit_id,
    x.term_start_year, x.term_end_year, x.decision_no,
    x.library_file_id, f.display_name AS file_display_name, f.original_name AS file_original_name,
    x.version, x.created_at, x.updated_at
  FROM planning_entries x
  JOIN employees e ON e.id = x.employee_id
  JOIN lookup_items p ON p.id = x.position_id
  JOIN departments d ON d.id = x.department_id
  LEFT JOIN library_files f ON f.id = x.library_file_id`;

async function loadDto(tx: Tx, entryId: number): Promise<PlanningEntryDto> {
  const { rows } = await sql<EntryJoinRow>`${SELECT_ENTRIES} WHERE x.id = ${entryId}`.execute(tx);
  return toDto(rows[0]);
}

async function requireWorkingEmployee(tx: Tx, employeeId: number) {
  const employee = await tx.selectFrom('employees').select(['id', 'status']).where('id', '=', employeeId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!employee) throw notFound('Không tìm thấy hồ sơ nhân sự');
  return employee;
}

function assertWorking(status: string): void {
  if (status === 'LEFT') throw badRequest('Nhân sự đã nghỉ việc, không thể quy hoạch', { employeeId: 'Nhân sự đã nghỉ việc' });
}

async function assertPosition(tx: Tx, positionId: number): Promise<void> {
  const p = await tx.selectFrom('lookup_items').select(['rank_level', 'is_active']).where('id', '=', positionId).where('type', '=', 'POSITION').where('deleted_at', 'is', null).executeTakeFirst();
  const fail = (m: string) => badRequest(m, { positionId: m });
  if (!p) throw fail('Chức vụ không tồn tại');
  if (p.rank_level === null) throw fail('Chức vụ chưa có cấp bậc, không dùng để quy hoạch');
  if (p.is_active !== 1) throw fail('Chức vụ đang bị ẩn');
}

async function assertDepartment(tx: Tx, departmentId: number): Promise<void> {
  const d = await tx.selectFrom('departments').select('is_active').where('id', '=', departmentId).where('deleted_at', 'is', null).executeTakeFirst();
  const fail = (m: string) => badRequest(m, { departmentId: m });
  if (!d) throw fail('Khoa/phòng không tồn tại');
  if (d.is_active !== 1) throw fail('Khoa/phòng đang bị ẩn');
}

async function assertLibraryFile(tx: Tx, fileId: number): Promise<void> {
  const f = await tx.selectFrom('library_files').select('id').where('id', '=', fileId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!f) throw badRequest('Tệp không có trong thư viện', { libraryFileId: 'Tệp không có trong thư viện' });
}

const MAX_TERM_YEARS = 10;

function assertTerm(start: number, end: number): void {
  if (end - start > MAX_TERM_YEARS) throw badRequest(`Nhiệm kỳ quy hoạch tối đa ${MAX_TERM_YEARS} năm`, { termEndYear: `Nhiệm kỳ quy hoạch tối đa ${MAX_TERM_YEARS} năm` });
  if (end < start) throw badRequest('Năm kết thúc phải từ năm bắt đầu trở đi', { termEndYear: 'Năm kết thúc phải từ năm bắt đầu trở đi' });
}

const duplicateError = () => conflict('Nhân sự đã có quy hoạch cùng chức vụ và khoa/phòng này', undefined, 'PLANNING_DUPLICATE');
const limitError = () => conflict(`Nhân sự đã đủ ${PLANNING_MAX_ENTRIES} chức vụ quy hoạch`, undefined, 'PLANNING_LIMIT');

async function hasDuplicate(tx: Tx, employeeId: number, positionId: number, departmentId: number, exceptId: number): Promise<boolean> {
  const row = await tx.selectFrom('planning_entries').select('id').where('employee_id', '=', employeeId).where('position_id', '=', positionId)
    .where('department_id', '=', departmentId).where('deleted_at', 'is', null).where('id', '<>', exceptId).executeTakeFirst();
  return row !== undefined;
}

/** Chuyển lỗi UNIQUE của chỉ mục (do request đồng thời) thành lỗi nghiệp vụ tương ứng. */
function mapUniqueViolation(err: unknown): unknown {
  if (isUniqueViolationOn(err, 'planning_entries.slot')) return limitError();
  if (isUniqueViolationOn(err, 'planning_entries.department_id')) return duplicateError();
  return err;
}

export async function listEmployeeEntries(employeeId: number): Promise<{ data: PlanningEntryDto[] }> {
  return getDb().transaction().execute(async (tx) => {
    await requireWorkingEmployee(tx, employeeId);
    const { rows } = await sql<EntryJoinRow>`${SELECT_ENTRIES} WHERE x.employee_id = ${employeeId} AND x.deleted_at IS NULL ORDER BY x.slot`.execute(tx);
    return { data: rows.map(toDto) };
  });
}

export async function createEntry(actorId: number, employeeId: number, input: CreateEntryInput): Promise<PlanningEntryDto> {
  try {
    return await getDb().transaction().execute(async (tx) => {
      const employee = await requireWorkingEmployee(tx, employeeId);
      assertWorking(employee.status);
      await assertPosition(tx, input.positionId);
      await assertDepartment(tx, input.departmentId);
      assertTerm(input.termStartYear, input.termEndYear);
      if (input.libraryFileId !== null) await assertLibraryFile(tx, input.libraryFileId);
      const used = (await tx.selectFrom('planning_entries').select('slot').where('employee_id', '=', employeeId).where('deleted_at', 'is', null).execute()).map((r) => r.slot);
      const slot = [1, 2, 3].find((s) => !used.includes(s));
      if (slot === undefined) throw limitError();
      if (await hasDuplicate(tx, employeeId, input.positionId, input.departmentId, 0)) throw duplicateError();
      const row = await tx.insertInto('planning_entries').values({
        employee_id: employeeId, slot, position_id: input.positionId, department_id: input.departmentId,
        term_start_year: input.termStartYear, term_end_year: input.termEndYear,
        decision_no: input.decisionNo, library_file_id: input.libraryFileId, created_by: actorId,
      }).returning('id').executeTakeFirstOrThrow();
      const dto = await loadDto(tx, row.id);
      await audit(tx, { userId: actorId, action: 'CREATE', entity: 'planningEntry', entityId: row.id, employeeId, after: auditOf(dto) });
      return dto;
    });
  } catch (err) {
    throw mapUniqueViolation(err);
  }
}

const auditOf = (d: PlanningEntryDto) => planningAuditView({
  slot: d.slot, position_id: d.positionId, department_id: d.departmentId, term_start_year: d.termStartYear,
  term_end_year: d.termEndYear, decision_no: d.decisionNo, library_file_id: d.libraryFile?.id ?? null,
});

export async function updateEntry(actorId: number, employeeId: number, entryId: number, input: UpdateEntryInput): Promise<PlanningEntryDto> {
  try {
    return await getDb().transaction().execute(async (tx) => {
      const employee = await requireWorkingEmployee(tx, employeeId);
      const current = await tx.selectFrom('planning_entries').selectAll().where('id', '=', entryId).where('employee_id', '=', employeeId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!current) throw notFound('Không tìm thấy mục quy hoạch');
      assertWorking(employee.status);
      if (current.version !== input.version) throw conflict('Mục quy hoạch đã được người khác thay đổi, hãy tải lại', { version: current.version }, 'VERSION_CONFLICT');
      const positionId = input.positionId ?? current.position_id;
      const departmentId = input.departmentId ?? current.department_id;
      const termStart = input.termStartYear ?? current.term_start_year;
      const termEnd = input.termEndYear ?? current.term_end_year;
      const decisionNo = input.decisionNo === undefined ? current.decision_no : input.decisionNo;
      const libraryFileId = input.libraryFileId === undefined ? current.library_file_id : input.libraryFileId;
      if (positionId !== current.position_id) await assertPosition(tx, positionId);
      if (departmentId !== current.department_id) await assertDepartment(tx, departmentId);
      if (libraryFileId !== null && libraryFileId !== current.library_file_id) await assertLibraryFile(tx, libraryFileId);
      assertTerm(termStart, termEnd);
      if (await hasDuplicate(tx, employeeId, positionId, departmentId, entryId)) throw duplicateError();
      const next = { slot: current.slot, position_id: positionId, department_id: departmentId, term_start_year: termStart, term_end_year: termEnd, decision_no: decisionNo, library_file_id: libraryFileId };
      const diff = changedFields(planningAuditView(current), planningAuditView(next));
      if (Object.keys(diff.after).length === 0) return loadDto(tx, entryId);
      await tx.updateTable('planning_entries').set({
        position_id: positionId, department_id: departmentId, term_start_year: termStart, term_end_year: termEnd,
        decision_no: decisionNo, library_file_id: libraryFileId,
        version: current.version + 1, updated_at: new Date().toISOString(), updated_by: actorId,
      }).where('id', '=', entryId).execute();
      await audit(tx, { userId: actorId, action: 'UPDATE', entity: 'planningEntry', entityId: entryId, employeeId, before: planningAuditView(current), after: planningAuditView(next) });
      return loadDto(tx, entryId);
    });
  } catch (err) {
    throw mapUniqueViolation(err);
  }
}

const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Danh sách quy hoạch toàn đơn vị (mục và nhân sự chưa xóa); `activeOnly` = đang làm việc và chưa hết nhiệm kỳ. */
export async function listEntries(query: ListEntriesQuery, params: PageParams) {
  const conditions = [sql`x.deleted_at IS NULL`, sql`e.deleted_at IS NULL`];
  if (query.positionId) conditions.push(sql`x.position_id = ${query.positionId}`);
  if (query.departmentId) conditions.push(sql`x.department_id = ${query.departmentId}`);
  if (query.unitId) conditions.push(sql`d.unit_id = ${query.unitId}`);
  if (query.q) {
    const needle = `%${escapeLike(normalize(query.q))}%`;
    conditions.push(sql`(e.search_text LIKE ${needle} ESCAPE '\\' OR LOWER(e.staff_code) LIKE ${`%${escapeLike(query.q.toLowerCase())}%`} ESCAPE '\\')`);
  }
  if (query.activeOnly === 'true' || query.activeOnly === '1') {
    conditions.push(sql`e.status = 'WORKING' AND x.term_end_year >= ${Number(todayVN().slice(0, 4))}`);
  }
  const where = sql.join(conditions, sql` AND `);
  const db = getDb();
  const total = await sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM planning_entries x JOIN employees e ON e.id = x.employee_id JOIN departments d ON d.id = x.department_id WHERE ${where}`.execute(db);
  const { rows } = await sql<EntryJoinRow>`${SELECT_ENTRIES} WHERE ${where}
    ORDER BY e.staff_code, x.slot LIMIT ${params.pageSize} OFFSET ${params.offset}`.execute(db);
  return toPage(rows.map(toDto), total.rows[0].n, params);
}
