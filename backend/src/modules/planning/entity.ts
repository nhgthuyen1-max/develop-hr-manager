import { sql } from 'kysely';
import { conflict } from '../../lib/errors';
import { newOutcome } from '../../lib/purge-helpers';
import { registerSoftDeleteEntity, type Tx } from '../../lib/soft-delete';

export const PLANNING_MAX_ENTRIES = 3;

const REFERENCE_ERROR = 'Không khôi phục được: chức vụ, khoa/phòng, tệp đính kèm hoặc hồ sơ nhân sự đã bị xóa';

export const planningAuditView = (row: Record<string, any>): Record<string, unknown> => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
  slot: row.slot,
  positionId: row.position_id,
  departmentId: row.department_id,
  termStartYear: row.term_start_year,
  termEndYear: row.term_end_year,
  decisionNo: row.decision_no ?? null,
  libraryFileId: row.library_file_id ?? null,
});

async function count(tx: Tx, query: ReturnType<typeof sql>): Promise<number> {
  return ((await query.execute(tx)).rows[0] as { n: number }).n;
}

/** Khôi phục: tham chiếu còn sống, không trùng chức vụ+khoa/phòng, còn chỗ (giữ slot cũ nếu trống, nếu không lấy slot trống nhỏ nhất). */
async function assertRestorable(tx: Tx, row: Record<string, any>): Promise<void> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const alive = await count(tx, sql`
    SELECT COUNT(*) AS n FROM employees e, lookup_items p, departments d
    WHERE e.id = ${row.employee_id} AND e.deleted_at IS NULL
      AND p.id = ${row.position_id} AND p.deleted_at IS NULL
      AND d.id = ${row.department_id} AND d.deleted_at IS NULL
      AND (${row.library_file_id} IS NULL OR 1 = (SELECT COUNT(*) FROM library_files WHERE id = ${row.library_file_id} AND deleted_at IS NULL))`);
  if (alive === 0) throw conflict(REFERENCE_ERROR);
  const duplicate = await count(tx, sql`
    SELECT COUNT(*) AS n FROM planning_entries
    WHERE employee_id = ${row.employee_id} AND position_id = ${row.position_id} AND department_id = ${row.department_id}
      AND deleted_at IS NULL AND id <> ${row.id}`);
  if (duplicate > 0) throw conflict('Nhân sự đã có quy hoạch cùng chức vụ và khoa/phòng này', undefined, 'PLANNING_DUPLICATE');
  const used = (await sql<{ slot: number }>`
    SELECT slot FROM planning_entries WHERE employee_id = ${row.employee_id} AND deleted_at IS NULL`.execute(tx)).rows.map((r) => r.slot);
  if (used.length >= PLANNING_MAX_ENTRIES) throw conflict(`Nhân sự đã đủ ${PLANNING_MAX_ENTRIES} chức vụ quy hoạch`, undefined, 'PLANNING_LIMIT');
  if (used.includes(row.slot)) {
    const free = [1, 2, 3].find((s) => !used.includes(s)) as number;
    await sql`UPDATE planning_entries SET slot = ${free} WHERE id = ${row.id}`.execute(tx);
  }
}

export function registerPlanningEntryEntity(): void {
  registerSoftDeleteEntity({
    entity: 'planningEntry',
    table: 'planning_entries',
    routePath: 'planning-entries',
    label: (row) => `Quy hoạch #${row.id}`,
    confirmText: (row) => String(row.id),
    impact: async (tx, row) => {
      const { rows } = await sql<{ full_name: string; staff_code: string; position: string; department: string }>`
        SELECT e.full_name, e.staff_code, p.name AS position, d.name AS department FROM planning_entries x
        JOIN employees e ON e.id = x.employee_id JOIN lookup_items p ON p.id = x.position_id JOIN departments d ON d.id = x.department_id
        WHERE x.id = ${row.id}`.execute(tx);
      const info = rows[0];
      return `Mục quy hoạch "${info.position}" tại "${info.department}" của ${info.full_name} (Mã CBVC ${info.staff_code}) sẽ bị ẩn; tệp đính kèm trong thư viện được giữ nguyên`;
    },
    purge: async () => newOutcome(), // chỉ xóa chính dòng này; tệp thư viện được giữ lại
    canRestore: assertRestorable,
    auditView: planningAuditView,
    employeeId: (row) => row.employee_id,
  });
}
