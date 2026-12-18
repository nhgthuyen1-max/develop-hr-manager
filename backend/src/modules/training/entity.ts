import { sql } from 'kysely';
import { audit, type AuditData } from '../../lib/audit';
import { conflict } from '../../lib/errors';
import { newOutcome, purgeRecordsWhere } from '../../lib/purge-helpers';
import { type DbRow, registerSoftDeleteEntity, type Tx } from '../../lib/soft-delete';
import { recordAuditView } from '../records/service';

export const COURSE_CONFIRM_TEXT = 'XOA';

const nowIso = (): string => new Date().toISOString();
const auditView = (row: DbRow): AuditData => ({
  className: row.class_name, typeItemId: row.type_item_id, startDate: row.start_date, endDate: row.end_date, schoolName: row.school_name,
  cost: row.cost, dossierDate: row.dossier_date, completed: row.completed === 1, linkData: JSON.parse(row.link_data || '{}'),
  linkStatus: row.link_status, linkedRecordId: row.linked_record_id,
  scope: row.scope, foreignContent: row.foreign_content, costOther: row.cost_other, note: row.note,
});

async function linkedRecord(tx: Tx, row: DbRow): Promise<DbRow | undefined> {
  if (row.linked_record_id === null) return undefined;
  return (await sql<DbRow>`SELECT * FROM function_records WHERE id = ${row.linked_record_id}`.execute(tx)).rows[0];
}

/** Xóa mềm lớp kéo theo xóa mềm bản ghi liên kết (audit DELETE của cả hai). Lớp giữ `linked_record_id` để khôi phục. */
async function onDelete(tx: Tx, row: DbRow, actorId: number): Promise<void> {
  const record = await linkedRecord(tx, row);
  if (!record || record.deleted_at !== null) return;
  await sql`UPDATE function_records SET deleted_at = ${nowIso()}, deleted_by = ${actorId} WHERE id = ${record.id}`.execute(tx);
  await audit(tx, {
    userId: actorId, action: 'DELETE', entity: 'record', entityId: record.id, employeeId: row.employee_id,
    before: recordAuditView(record), after: { reason: 'xóa lớp đào tạo', trainingCourseId: row.id },
  });
}

/** Khôi phục lớp: nhân sự và chức năng đích phải còn; khôi phục cả bản ghi liên kết (audit RESTORE). */
async function canRestore(tx: Tx, row: DbRow, actorId: number): Promise<void> {
  const employee = (await sql<DbRow>`SELECT deleted_at FROM employees WHERE id = ${row.employee_id}`.execute(tx)).rows[0];
  if (employee?.deleted_at) throw conflict('Hồ sơ nhân sự đã bị xóa, hãy khôi phục hồ sơ trước');
  const record = await linkedRecord(tx, row);
  if (!record || record.deleted_at === null) return;
  const fn = (await sql<DbRow>`SELECT name, deleted_at FROM functions WHERE id = ${record.function_id}`.execute(tx)).rows[0];
  if (fn.deleted_at) throw conflict(`Hãy khôi phục chức năng "${fn.name}" trước khi khôi phục lớp đào tạo`);
  await sql`UPDATE function_records SET deleted_at = NULL, deleted_by = NULL WHERE id = ${record.id}`.execute(tx);
  await audit(tx, {
    userId: actorId, action: 'RESTORE', entity: 'record', entityId: record.id, employeeId: row.employee_id,
    after: { ...recordAuditView(record), trainingCourseId: row.id },
  });
}

/** Lớp đào tạo vào khung xóa an toàn: ADMIN xóa 2 bước (gõ `XOA`), Thùng rác, khôi phục, xóa vĩnh viễn kèm bản ghi liên kết. */
export function registerTrainingCourseEntity(): void {
  registerSoftDeleteEntity({
    entity: 'trainingCourse',
    table: 'training_courses',
    routePath: 'training-courses',
    trashSelect: '(SELECT staff_code FROM employees WHERE id = t.employee_id) AS staff_code',
    label: (row) => `Đào tạo: ${row.staff_code} — ${row.class_name}`,
    confirmText: () => COURSE_CONFIRM_TEXT,
    impact: async (tx, row) => {
      const info = (await sql<DbRow>`SELECT full_name, staff_code FROM employees WHERE id = ${row.employee_id}`.execute(tx)).rows[0];
      const record = await linkedRecord(tx, row);
      const extra = record && record.deleted_at === null ? '; bản ghi liên kết ở hồ sơ cũng bị ẩn' : '';
      return `Lớp "${row.class_name}" của ${info.full_name} (Mã CBVC ${info.staff_code}) sẽ bị ẩn khỏi danh sách và thống kê${extra}`;
    },
    onDelete,
    canRestore,
    purge: async (tx, row) => {
      const outcome = newOutcome();
      if (row.linked_record_id !== null) {
        await sql`UPDATE training_courses SET linked_record_id = NULL WHERE id = ${row.id}`.execute(tx);
        await purgeRecordsWhere(tx, outcome, sql`id = ${row.linked_record_id}`);
      }
      return outcome;
    },
    auditView,
    employeeId: (row) => row.employee_id,
  });
}
