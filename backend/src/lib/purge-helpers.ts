import { RawBuilder, sql } from 'kysely';
import { conflict } from './errors';
import type { PurgeOutcome, Tx } from './soft-delete';

/** Nhãn tiếng Việt cho các khóa trong `PurgeOutcome.children` (dùng ở hộp xác nhận). */
export const PURGE_CHILD_LABEL: Record<string, string> = {
  records: 'bản ghi chức năng',
  trainingCourses: 'lớp đào tạo',
  filterValues: 'giá trị lọc',
  attachments: 'tệp đính kèm',
  photos: 'ảnh đại diện',
  planningEntries: 'mục quy hoạch',
  staffCodeHistory: 'lịch sử mã CBVC',
  fields: 'trường',
  catalogs: 'danh mục',
  catalogItems: 'mục danh mục',
  ranks: 'dòng xếp bậc',
};

export const newOutcome = (): PurgeOutcome => ({ children: {}, files: [] });

/** Chạy câu lệnh ghi và trả số dòng bị tác động. */
export async function affected(tx: Tx, query: RawBuilder<unknown>): Promise<number> {
  return Number((await query.execute(tx)).numAffectedRows ?? 0);
}

export async function countOf(tx: Tx, query: RawBuilder<{ n: number }>): Promise<number> {
  return Number((await query.execute(tx)).rows[0].n);
}

/** Cộng số dòng đã xóa vào kết quả (bỏ qua 0). */
export function addChild(outcome: PurgeOutcome, key: string, count: number): void {
  if (count > 0) outcome.children[key] = (outcome.children[key] ?? 0) + count;
}

/** Ném 409 "<subject> đang được 12 bản ghi, 3 hồ sơ sử dụng" nếu có ít nhất một số đếm > 0. */
export function blockIfUsed(subject: string, usages: [count: number, noun: string][]): void {
  const used = usages.filter(([count]) => count > 0).map(([count, noun]) => `${count} ${noun}`);
  if (used.length > 0) throw conflict(`${subject} đang được ${used.join(', ')} sử dụng, không thể xóa vĩnh viễn`);
}

/**
 * Xóa giá trị lọc và tệp đính kèm của các bản ghi chức năng thỏa `where` (điều kiện trên cột của `function_records`),
 * chưa xóa chính bản ghi. Tệp trên đĩa chỉ được ghi vào `outcome.files`; việc xóa thật làm sau khi transaction thành công.
 */
export async function purgeRecordDependents(tx: Tx, outcome: PurgeOutcome, where: RawBuilder<unknown>): Promise<void> {
  const ownedBy = sql`record_id IN (SELECT id FROM function_records WHERE ${where})`;
  const files = await sql<{ uuid: string; kind: 'ATTACHMENT' | 'PHOTO' }>`SELECT uuid, kind FROM files WHERE ${ownedBy}`.execute(tx);
  outcome.files.push(...files.rows.map((f) => ({ kind: f.kind, uuid: f.uuid })));
  addChild(outcome, 'filterValues', await affected(tx, sql`DELETE FROM record_filter_values WHERE ${ownedBy}`));
  addChild(outcome, 'attachments', await affected(tx, sql`DELETE FROM files WHERE ${ownedBy}`));
}

/** Xóa các bản ghi chức năng thỏa `where` cùng giá trị lọc và tệp đính kèm. */
export async function purgeRecordsWhere(tx: Tx, outcome: PurgeOutcome, where: RawBuilder<unknown>): Promise<void> {
  await purgeRecordDependents(tx, outcome, where);
  addChild(outcome, 'records', await affected(tx, sql`DELETE FROM function_records WHERE ${where}`));
}

/** Xóa dòng xếp bậc (MGMT_CERT còn sót, không còn được đọc) của các biểu ghi thuộc `items` (tập id sau `IN`); gọi trước khi xóa biểu ghi. */
export async function deleteRanksOfItems(tx: Tx, outcome: PurgeOutcome, items: RawBuilder<unknown>): Promise<void> {
  addChild(outcome, 'ranks', await affected(tx, sql`DELETE FROM criteria_item_ranks WHERE catalog_item_id IN ${items}`));
}
