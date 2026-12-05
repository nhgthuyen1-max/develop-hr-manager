import type { Kysely, Transaction } from 'kysely';
import type { AuditAction, Database } from '../db/schema';

export type AuditExecutor = Kysely<Database> | Transaction<Database>;
export type AuditData = Record<string, unknown>;

export interface AuditEntry {
  /** Người thao tác; null khi không có phiên (vd đăng nhập thất bại). */
  userId: number | null;
  action: AuditAction;
  entity: string;
  entityId?: number | null;
  employeeId?: number | null;
  /** Phiên nhập Excel sinh ra thay đổi này (nếu có). */
  importJobId?: number | null;
  before?: AuditData | null;
  after?: AuditData | null;
  /** UPDATE: các khóa luôn được giữ trong before/after dù không đổi (để nhận diện đối tượng, vd nhóm tiêu chuẩn). */
  alwaysKeys?: string[];
}

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Chỉ giữ các khóa có giá trị khác nhau giữa `before` và `after`. */
export function changedFields(
  before: AuditData,
  after: AuditData,
): { before: AuditData; after: AuditData } {
  const changedBefore: AuditData = {};
  const changedAfter: AuditData = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (sameValue(before[key], after[key])) continue;
    changedBefore[key] = before[key] ?? null;
    changedAfter[key] = after[key] ?? null;
  }
  return { before: changedBefore, after: changedAfter };
}

/**
 * Ghi 1 dòng nhật ký. Gọi bằng chính `tx` của transaction nghiệp vụ để dòng nhật ký
 * cùng thành công/thất bại với thay đổi dữ liệu. UPDATE chỉ lưu trường thay đổi;
 * UPDATE không đổi gì thì không ghi và trả false.
 */
export async function audit(db: AuditExecutor, entry: AuditEntry): Promise<boolean> {
  let before = entry.before ?? null;
  let after = entry.after ?? null;
  if (entry.action === 'UPDATE' && before && after) {
    const diff = changedFields(before, after);
    if (Object.keys(diff.after).length === 0) return false;
    const keep = (changed: AuditData, source: AuditData): AuditData => ({
      ...Object.fromEntries((entry.alwaysKeys ?? []).map((k) => [k, source[k] ?? null])),
      ...changed,
    });
    before = keep(diff.before, entry.before as AuditData);
    after = keep(diff.after, entry.after as AuditData);
  }
  await db
    .insertInto('audit_logs')
    .values({
      user_id: entry.userId,
      action: entry.action,
      entity: entry.entity,
      entity_id: entry.entityId ?? null,
      employee_id: entry.employeeId ?? null,
      import_job_id: entry.importJobId ?? null,
      before: before ? JSON.stringify(before) : null,
      after: after ? JSON.stringify(after) : null,
    })
    .execute();
  return true;
}
