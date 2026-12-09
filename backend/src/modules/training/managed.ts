import { sql, type Kysely } from 'kysely';
import { conflict } from '../../lib/errors';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { LINK_TYPE_CODES, LINK_TYPE_NAMES, resolveTarget, type LinkTypeCode } from './link-target';

/** Chức năng nhận dữ liệu từ Đào tạo, bồi dưỡng (DT-US5): bản ghi chỉ thêm/sửa qua lớp đào tạo. */
export interface ManagedBy {
  kind: 'TRAINING';
  typeCode: LinkTypeCode;
  typeName: string;
}

export const FUNCTION_MANAGED_BY_TRAINING = 'FUNCTION_MANAGED_BY_TRAINING';
export const RECORD_LINKED_TRAINING = 'RECORD_LINKED_TRAINING';

/** Chức năng đích hiện hành của 3 loại hình liên kết (loại chưa có đích không quản lý chức năng nào). */
export async function managedFunctions(tx: Tx): Promise<Map<number, ManagedBy>> {
  const managed = new Map<number, ManagedBy>();
  for (const typeCode of LINK_TYPE_CODES) {
    const { target } = await resolveTarget(tx, typeCode);
    if (target && !managed.has(target.functionId)) {
      managed.set(target.functionId, { kind: 'TRAINING', typeCode, typeName: LINK_TYPE_NAMES[typeCode] });
    }
  }
  return managed;
}

/** 409 `FUNCTION_MANAGED_BY_TRAINING` nếu chức năng đang là nơi nhận của một loại hình đào tạo. */
export async function assertFunctionNotManaged(tx: Tx, functionId: number): Promise<void> {
  const managedBy = (await managedFunctions(tx)).get(functionId);
  if (!managedBy) return;
  const { rows } = await sql<DbRow>`SELECT name FROM functions WHERE id = ${functionId}`.execute(tx);
  throw conflict(
    `${rows[0]?.name ?? 'Chức năng'} được nhập tại Đào tạo, bồi dưỡng (loại hình "${managedBy.typeName}")`,
    { functionId: 'Chức năng do Đào tạo, bồi dưỡng quản lý', typeCode: managedBy.typeCode },
    FUNCTION_MANAGED_BY_TRAINING,
  );
}

/** Lớp chưa xóa trỏ tới từng bản ghi (`recordId → trainingCourseId`); bản ghi không liên kết không có trong kết quả. */
export async function trainingCourseIdsOf(tx: Tx | Kysely<any>, recordIds: readonly number[]): Promise<Map<number, number>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const result = new Map<number, number>();
  if (recordIds.length === 0) return result;
  const { rows } = await sql<{ id: number; linked_record_id: number }>`
    SELECT id, linked_record_id FROM training_courses
    WHERE deleted_at IS NULL AND linked_record_id IN (${sql.join(recordIds)})`.execute(tx);
  for (const r of rows) result.set(r.linked_record_id, r.id);
  return result;
}

/** 409 `RECORD_LINKED_TRAINING` kèm `details.trainingCourseId` nếu bản ghi là bản ghi liên kết của một lớp. */
export async function assertRecordNotLinked(tx: Tx, recordId: number, action: string): Promise<void> {
  const courseId = (await trainingCourseIdsOf(tx, [recordId])).get(recordId);
  if (courseId === undefined) return;
  throw conflict(
    `Bản ghi lấy từ Đào tạo, bồi dưỡng nên không ${action} tại hồ sơ — hãy ${action} ở lớp đào tạo`,
    { trainingCourseId: courseId },
    RECORD_LINKED_TRAINING,
  );
}
