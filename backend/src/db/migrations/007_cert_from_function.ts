import { Kysely, Migration, sql } from 'kysely';
import { normalize } from '../../lib/normalize';

const CERT_FUNCTION_NAME = 'Chứng chỉ quản lý';
/** Mã chức năng seed của bản cài cũ (tên cũ "Chứng chỉ bồi dưỡng"). */
const SEED_CERT_FUNCTION_CODE = 'chung_chi_boi_duong';

/**
 * Nguồn "Chứng chỉ quản lý" (MGMT_CERT) không còn cấu hình riêng: chứng chỉ lấy từ chức năng tên "Chứng chỉ quản lý".
 * - Nếu nguồn cũ đang trỏ tới chức năng seed `chung_chi_boi_duong` (chưa đổi tên) và chưa có chức năng tên
 *   "Chứng chỉ quản lý" (kể cả đã xóa mềm, vì tên là duy nhất) → đổi tên chức năng đó để giữ nguyên dữ liệu và tiêu chuẩn.
 * - Xóa dòng nguồn và dòng xếp bậc MGMT_CERT (không còn được đọc). Tiêu chuẩn chức vụ, mục danh mục, bản ghi giữ nguyên.
 * Chạy lại không đổi gì thêm. Các bảng giữ nguyên CHECK cũ (không cần dựng lại).
 */
async function renameSeedCertFunction(tx: Kysely<unknown>, sourceFunctionId: number): Promise<void> {
  const fn = await sql<{ code: string; name: string }>`SELECT code, name FROM functions WHERE id = ${sourceFunctionId}`.execute(tx);
  if (fn.rows.length === 0 || fn.rows[0].code !== SEED_CERT_FUNCTION_CODE) return;
  const names = await sql<{ name: string }>`SELECT name FROM functions`.execute(tx);
  const wanted = normalize(CERT_FUNCTION_NAME);
  if (names.rows.some((row) => normalize(row.name) === wanted)) return;
  await sql`UPDATE functions SET name = ${CERT_FUNCTION_NAME}, updated_at = ${new Date().toISOString()} WHERE id = ${sourceFunctionId}`.execute(tx);
}

export const migration007CertFromFunction: Migration = {
  async up(db: Kysely<unknown>) {
    await db.transaction().execute(async (tx) => {
      const source = await sql<{ function_id: number }>`SELECT function_id FROM criteria_sources WHERE criterion = 'MGMT_CERT'`.execute(tx);
      if (source.rows.length > 0) await renameSeedCertFunction(tx, source.rows[0].function_id);
      await sql`DELETE FROM criteria_item_ranks WHERE criterion = 'MGMT_CERT'`.execute(tx);
      await sql`DELETE FROM criteria_sources WHERE criterion = 'MGMT_CERT'`.execute(tx);
    });
  },
};
