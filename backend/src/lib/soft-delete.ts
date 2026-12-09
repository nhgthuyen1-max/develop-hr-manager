import { sql, Transaction } from 'kysely';
import { getDb } from '../db/connection';
import type { Database } from '../db/schema';
import { audit, AuditData } from './audit';
import { badRequest, conflict, notFound } from './errors';
import type { StorageKind } from './files';

export type DbRow = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Tx = Transaction<Database>;

/** Mô tả một loại đối tượng xóa mềm được (PLAN 5.6: entity → {table, confirmText, impact, ...}). */
export interface SoftDeleteEntity {
  /** Tên `entity` trên API (vd `unit`, `employee`). */
  entity: string;
  /** Bảng có cột deleted_at/deleted_by (tên cố định trong mã, không lấy từ request). */
  table: string;
  /** Đoạn đường dẫn của DELETE /api/<routePath>/:id; bỏ trống nếu đối tượng tự khai báo route riêng. */
  routePath?: string;
  /**
   * Biểu thức SELECT cố định trong mã (có bí danh `t` cho bảng chính) thêm vào truy vấn Thùng rác để `label` dùng được
   * (vd tên danh mục cha), ví dụ `(SELECT name FROM lookup_catalogs WHERE id = t.catalog_id) AS catalog_name`.
   */
  trashSelect?: string;
  /** Nhãn hiển thị trong thùng rác. */
  label: (row: DbRow) => string;
  /** Chuỗi người dùng phải gõ lại ở bước 2. */
  confirmText: (row: DbRow) => string;
  /** Mô tả tác động ở bước 1. */
  impact: (tx: Tx, row: DbRow) => Promise<string>;
  /** Kiểm tra đồng bộ ở bước 1 và khi xóa; ném lỗi 409 nếu đối tượng không được xóa (vd mục hệ thống). */
  guardDelete?: (row: DbRow) => void;
  /**
   * Kiểm tra bất đồng bộ "đang được dùng" (ném 409 kèm `details.usages`); chạy ở bước 1 (`POST /delete-requests`) và lại
   * trong transaction xóa, nên bị chặn ngay từ bước 1.
   */
  assertDeletable?: (tx: Tx, row: DbRow) => Promise<void>;
  /** Chạy trong transaction xóa (kiểm tra ràng buộc → ném lỗi 409, hoặc xóa lan). */
  onDelete?: (tx: Tx, row: DbRow, actorId: number) => Promise<void>;
  /** Chạy trong transaction khôi phục; ném lỗi 409 nếu không khôi phục được (có thể khôi phục kèm dòng con, ghi nhật ký theo `actorId`). */
  canRestore?: (tx: Tx, row: DbRow, actorId: number) => Promise<void>;
  /**
   * Xóa vĩnh viễn (chỉ từ Thùng rác), chạy trong transaction TRƯỚC khi xóa dòng chính: ném lỗi 409 nếu còn dữ liệu
   * khác tham chiếu tới mục, ngược lại xóa các dòng con "sở hữu" và trả số lượng + tệp trên đĩa cần xóa.
   */
  purge?: (tx: Tx, row: DbRow) => Promise<PurgeOutcome>;
  /** Dữ liệu ghi vào nhật ký (trước khi xóa / sau khi khôi phục). */
  auditView: (row: DbRow) => AuditData;
  /** Nhân sự liên quan (để nhật ký lọc theo nhân sự). */
  employeeId?: (row: DbRow) => number | null;
}

/** Tệp trên đĩa phải xóa SAU KHI transaction xóa vĩnh viễn thành công. */
export interface StoredFileRef {
  kind: StorageKind;
  uuid: string;
}

/** Kết quả xóa vĩnh viễn: số dòng con đã xóa theo (khóa ổn định, xem PURGE_CHILD_LABEL) và các tệp cần xóa. */
export interface PurgeOutcome {
  children: Record<string, number>;
  files: StoredFileRef[];
}

const registry = new Map<string, SoftDeleteEntity>();

/** Đăng ký (hoặc thay) định nghĩa đối tượng; gọi lại cùng `entity` là ghi đè. */
export function registerSoftDeleteEntity(def: SoftDeleteEntity): void {
  registry.set(def.entity, def);
}

export function listSoftDeleteEntities(): SoftDeleteEntity[] {
  return [...registry.values()];
}

export function findByRoutePath(routePath: string): SoftDeleteEntity | undefined {
  return listSoftDeleteEntities().find((d) => d.routePath === routePath);
}

export function requireEntity(name: string): SoftDeleteEntity {
  const def = registry.get(name);
  if (!def) throw badRequest('Loại đối tượng không hợp lệ hoặc chưa hỗ trợ xóa', { entity: name });
  return def;
}

/** Đọc 1 dòng theo id. `deleted` chọn dòng đã xóa mềm hay còn hoạt động. */
export async function loadRow(
  db: Tx | ReturnType<typeof getDb>,
  def: SoftDeleteEntity,
  id: number,
  deleted: boolean,
): Promise<DbRow> {
  const condition = deleted ? sql`deleted_at IS NOT NULL` : sql`deleted_at IS NULL`;
  const { rows } = await sql<DbRow>`SELECT * FROM ${sql.table(def.table)} WHERE id = ${id} AND ${condition}`.execute(db);
  if (rows.length === 0) throw notFound(deleted ? 'Mục này không có trong thùng rác' : 'Không tìm thấy hoặc đã bị xóa');
  return rows[0];
}

const nowIso = (): string => new Date().toISOString();

/** Xóa mềm trong transaction của người gọi: onDelete → đặt deleted_at/by → audit DELETE. */
export async function softDeleteRow(tx: Tx, def: SoftDeleteEntity, row: DbRow, actorId: number): Promise<void> {
  def.guardDelete?.(row);
  await def.assertDeletable?.(tx, row);
  await def.onDelete?.(tx, row, actorId);
  await sql`UPDATE ${sql.table(def.table)} SET deleted_at = ${nowIso()}, deleted_by = ${actorId}
            WHERE id = ${row.id}`.execute(tx);
  await audit(tx, {
    userId: actorId,
    action: 'DELETE',
    entity: def.entity,
    entityId: row.id,
    employeeId: def.employeeId?.(row) ?? null,
    before: def.auditView(row),
  });
}

/** Khôi phục trong transaction: canRestore → xóa dấu xóa mềm → audit RESTORE. */
export async function restoreRow(tx: Tx, def: SoftDeleteEntity, row: DbRow, actorId: number): Promise<void> {
  await def.canRestore?.(tx, row, actorId);
  await sql`UPDATE ${sql.table(def.table)} SET deleted_at = NULL, deleted_by = NULL, updated_at = ${nowIso()}
            WHERE id = ${row.id}`.execute(tx);
  await audit(tx, {
    userId: actorId,
    action: 'RESTORE',
    entity: def.entity,
    entityId: row.id,
    employeeId: def.employeeId?.(row) ?? null,
    after: def.auditView(row),
  });
}

/** Phạm vi token xóa vĩnh viễn, tách khỏi token xóa mềm (cùng `entity` sẽ không dùng lẫn được). */
export const purgeScopeOf = (entity: string): string => `purge:${entity}`;

const isForeignKeyViolation = (err: unknown): boolean => (err as { code?: unknown } | null)?.code === 'SQLITE_CONSTRAINT_FOREIGNKEY';

/**
 * Xóa vĩnh viễn trong transaction của người gọi: purge (kiểm tra tham chiếu → xóa dòng con) → xóa dòng chính → audit PURGE.
 * Còn tham chiếu mà hook chưa bắt được thì ràng buộc FK của DB báo lỗi và được đổi thành 409.
 */
export async function purgeRow(tx: Tx, def: SoftDeleteEntity, row: DbRow, actorId: number): Promise<PurgeOutcome> {
  if (!def.purge) throw conflict('Loại này chưa hỗ trợ xóa vĩnh viễn');
  def.guardDelete?.(row);
  let outcome: PurgeOutcome;
  try {
    outcome = await def.purge(tx, row);
    await sql`DELETE FROM ${sql.table(def.table)} WHERE id = ${row.id}`.execute(tx);
  } catch (err) {
    if (isForeignKeyViolation(err)) throw conflict('Mục vẫn đang được dữ liệu khác tham chiếu, không thể xóa vĩnh viễn');
    throw err;
  }
  await audit(tx, {
    userId: actorId,
    action: 'PURGE',
    entity: def.entity,
    entityId: row.id,
    employeeId: def.employeeId?.(row) ?? null,
    before: def.auditView(row),
    after: { children: outcome.children, files: outcome.files.length },
  });
  return outcome;
}

class PurgePreview extends Error {
  constructor(readonly row: DbRow, readonly outcome: PurgeOutcome) {
    super('purge-preview');
  }
}

/** Chạy thử xóa vĩnh viễn rồi ROLLBACK để biết tác động (và lỗi 409) mà không đổi dữ liệu. */
export async function previewPurge(def: SoftDeleteEntity, id: number, actorId: number): Promise<{ row: DbRow; outcome: PurgeOutcome }> {
  try {
    await getDb().transaction().execute(async (tx) => {
      const row = await loadRow(tx, def, id, true);
      throw new PurgePreview(row, await purgeRow(tx, def, row, actorId));
    });
  } catch (err) {
    if (err instanceof PurgePreview) return { row: err.row, outcome: err.outcome };
    throw err;
  }
  throw new Error('Không thể xảy ra: chạy thử xóa vĩnh viễn luôn ném PurgePreview');
}
