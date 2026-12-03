import { sql } from 'kysely';
import { conflict } from '../../lib/errors';
import type { Tx } from '../../lib/soft-delete';

export const STAFF_CODE_DUPLICATE = 'STAFF_CODE_DUPLICATE';

const duplicate = (message: string) => conflict(message, { staffCode: message }, STAFF_CODE_DUPLICATE);

/**
 * Mã CBVC (đã chuẩn hóa) phải chưa từng được dùng: không trùng hồ sơ nào (kể cả đã xóa mềm)
 * và không trùng mã cũ trong `staff_code_history` (mã cũ không cấp lại, A7).
 */
export async function assertStaffCodeAvailable(tx: Tx, code: string): Promise<void> {
  const { rows: owners } = await sql<{ deleted_at: string | null }>`
    SELECT deleted_at FROM employees WHERE staff_code = ${code}`.execute(tx);
  if (owners.length > 0) {
    throw duplicate(
      owners[0].deleted_at
        ? 'Mã CBVC đã tồn tại và thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác'
        : 'Mã CBVC đã tồn tại',
    );
  }
  const { rows: history } = await sql`SELECT 1 FROM staff_code_history WHERE old_code = ${code}`.execute(tx);
  if (history.length > 0) throw duplicate('Mã CBVC đã từng được sử dụng, không thể cấp lại');
}

/** Đổi mã trong transaction của người gọi: kiểm tra khả dụng + ghi dòng lịch sử. Việc cập nhật cột do người gọi làm. */
export async function recordStaffCodeChange(
  tx: Tx,
  employeeId: number,
  oldCode: string,
  newCode: string,
  actorId: number,
): Promise<void> {
  await assertStaffCodeAvailable(tx, newCode);
  await tx
    .insertInto('staff_code_history')
    .values({ employee_id: employeeId, old_code: oldCode, new_code: newCode, changed_by: actorId })
    .execute();
}
