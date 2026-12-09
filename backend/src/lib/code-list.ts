import { RawBuilder, sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../db/connection';
import { audit, AuditData } from './audit';
import { isUniqueViolation } from './db-errors';
import { conflict, notFound } from './errors';
import type { DbRow, Tx } from './soft-delete';
import { untyped } from './untyped-db';

/**
 * Các bảng "danh sách có mã" dùng chung một khuôn: đơn vị, khoa/phòng, mục danh mục chung
 * (code, name, sort_order, is_active + audit/xóa mềm).
 */
export type CodeListTable = 'units' | 'departments' | 'lookup_items';
export type ScopeValues = Record<string, string | number>;

export interface CodeListSpec {
  table: CodeListTable;
  /** `entity` ghi vào nhật ký và dùng ở khung xóa an toàn. */
  entity: 'unit' | 'department' | 'lookup';
  /** Cột (trong ScopeValues) cùng với `code` tạo thành khóa duy nhất; bảng chỉ UNIQUE(code) thì để trống. */
  uniqueScope: string[];
}

export interface CodeListItem {
  id: number;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  /** Đã xóa mềm — chỉ xuất hiện khi yêu cầu includeDeleted. */
  deleted: boolean;
  /** Cấp bậc 1–20 (chỉ mục danh mục POSITION; null = chưa xếp bậc). */
  rankLevel?: number | null;
  /** Mục hệ thống (vd POSITION/KHONG): không xóa, không ẩn, không gán cấp. */
  isSystem?: boolean;
}

export const SYSTEM_POSITION_CODE = 'KHONG';
export const TRAINING_TYPE_CATALOG = 'LOAI_HINH_DAO_TAO';
/** 4 mã cố định của danh mục "Loại hình đào tạo" (migration 010; đồng bộ với `TRAINING_TYPE_ITEMS` ở đó). */
export const SYSTEM_TRAINING_TYPE_CODES: readonly string[] = ['CHUYEN_MON', 'LY_LUAN_CHINH_TRI', 'CHUNG_CHI_QUAN_LY', 'CHUNG_CHI_KHAC'];
export const isSystemLookupRow = (row: DbRow): boolean => {
  const code = String(row.code).toUpperCase();
  if (row.type === 'POSITION') return code === SYSTEM_POSITION_CODE;
  return row.type === TRAINING_TYPE_CATALOG && SYSTEM_TRAINING_TYPE_CODES.includes(code);
};

export const codeSchema = z
  .string({ error: 'Mã là bắt buộc' })
  .trim()
  .min(1, 'Mã là bắt buộc')
  .max(50, 'Mã tối đa 50 ký tự');
export const nameSchema = z
  .string({ error: 'Tên là bắt buộc' })
  .trim()
  .min(1, 'Tên là bắt buộc')
  .max(200, 'Tên tối đa 200 ký tự');
const sortOrderSchema = z
  .number({ error: 'Thứ tự phải là số nguyên' })
  .int('Thứ tự phải là số nguyên')
  .min(0, 'Thứ tự phải ≥ 0')
  .max(1_000_000, 'Thứ tự quá lớn');
const isActiveSchema = z.boolean({ error: 'isActive phải là true/false' });
export const rankLevelSchema = z
  .number({ error: 'Cấp bậc phải là số nguyên từ 1 đến 20' })
  .int('Cấp bậc phải là số nguyên từ 1 đến 20')
  .min(1, 'Cấp bậc phải từ 1 đến 20')
  .max(20, 'Cấp bậc phải từ 1 đến 20')
  .nullable();

const itemDataSchema = z.record(z.string(), z.unknown(), { error: 'data phải là đối tượng' });
const versionSchema = z.number({ error: 'version phải là số nguyên' }).int('version phải là số nguyên').positive('version phải là số nguyên');

export const createItemSchema = z.object({
  code: codeSchema,
  name: nameSchema,
  sortOrder: sortOrderSchema.optional(),
  isActive: isActiveSchema.optional(),
});

const updateFields = { name: nameSchema.optional(), sortOrder: sortOrderSchema.optional(), isActive: isActiveSchema.optional() };
const updateError = { error: 'Chỉ được sửa tên, thứ tự, trạng thái (không đổi mã)' };
const needsOneField = (v: object): boolean => Object.keys(v).length > 0;

/** Mã không đổi sau khi tạo (A6: mã là khóa nhập liệu ổn định) nên strictObject từ chối `code`. */
export const updateItemSchema = z
  .strictObject(updateFields, updateError)
  .refine(needsOneField, 'Cần ít nhất một trường để cập nhật');

/** Như `updateItemSchema` nhưng thêm `rankLevel` (route danh mục chung kiểm tra loại POSITION). */
export const updateLookupSchema = z
  .strictObject({ ...updateFields, rankLevel: rankLevelSchema.optional(), data: itemDataSchema.optional(), version: versionSchema.optional() }, updateError)
  .refine(needsOneField, 'Cần ít nhất một trường để cập nhật');

/** Biểu ghi của danh mục động: thêm `data` (giá trị các trường, kiểm tra ở module catalogs/values). */
export const createLookupSchema = createItemSchema.extend({ data: itemDataSchema.optional() });

export const listFilterSchema = {
  active: z.enum(['true', 'false']).optional(),
  includeDeleted: z.enum(['true', 'false']).optional(),
};

export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema> & { rankLevel?: number | null };

/** Cột bổ sung (ngoài code/name/…) ghi cùng dòng + dữ liệu bổ sung cho nhật ký; do module danh mục động cung cấp. */
export interface RowExtras {
  columns: Record<string, string | number>;
  auditBefore?: AuditData;
  auditAfter?: AuditData;
}

export const toItem = (row: DbRow): CodeListItem => {
  const item: CodeListItem = {
    id: row.id,
    code: row.code,
    name: row.name,
    sortOrder: row.sort_order,
    isActive: row.is_active === 1,
    deleted: row.deleted_at !== null && row.deleted_at !== undefined,
  };
  if (row.rank_level !== undefined) {
    item.rankLevel = row.rank_level;
    item.isSystem = isSystemLookupRow(row);
  }
  return item;
};

const nowIso = (): string => new Date().toISOString();

function scopeCondition(scope: ScopeValues): RawBuilder<unknown> {
  const parts = Object.entries(scope).map(([column, value]) => sql`${sql.ref(column)} = ${value}`);
  return parts.length === 0 ? sql`1 = 1` : sql.join(parts, sql` AND `);
}

/** Dữ liệu ghi nhật ký của một dòng (kèm các cột phạm vi như `type`, `unitId`). */
export function auditViewOf(row: DbRow, extra: AuditData = {}): AuditData {
  const rank = row.type === 'POSITION' ? { rankLevel: row.rank_level ?? null } : {};
  return { code: row.code, name: row.name, sortOrder: row.sort_order, isActive: row.is_active === 1, ...rank, ...extra };
}

export interface ListOptions {
  scope?: ScopeValues;
  activeOnly?: boolean;
  includeDeleted?: boolean;
}

export async function listItems(spec: CodeListSpec, options: ListOptions): Promise<CodeListItem[]> {
  const conditions = [scopeCondition(options.scope ?? {})];
  if (!options.includeDeleted) conditions.push(sql`deleted_at IS NULL`);
  if (options.activeOnly) conditions.push(sql`is_active = 1`);
  const { rows } = await sql<DbRow>`
    SELECT * FROM ${sql.table(spec.table)} WHERE ${sql.join(conditions, sql` AND `)}
    ORDER BY sort_order, name, id`.execute(getDb());
  return rows.map(toItem);
}

async function assertCodeFree(tx: Tx, spec: CodeListSpec, scope: ScopeValues, code: string): Promise<void> {
  const unique: ScopeValues = {};
  for (const column of spec.uniqueScope) unique[column] = scope[column];
  const { rows } = await sql<DbRow>`
    SELECT deleted_at FROM ${sql.table(spec.table)}
    WHERE lower(code) = lower(${code}) AND ${scopeCondition(unique)} LIMIT 1`.execute(tx);
  if (rows.length === 0) return;
  const hint = rows[0].deleted_at ? ' (thuộc mục đã xóa, hãy khôi phục từ Thùng rác)' : '';
  throw conflict(`Mã "${code}" đã tồn tại${hint}`, { code: `Mã đã tồn tại${hint}` });
}

export interface CreateOptions {
  scope?: ScopeValues;
  /** Cột phạm vi bổ sung vào dữ liệu nhật ký (vd `type`, `unitId`). */
  auditExtra?: AuditData;
  /** Chạy trong transaction trước khi chèn: trả cột bổ sung (vd `data`, `search_text`) và dữ liệu nhật ký. */
  prepare?: (tx: Tx) => Promise<RowExtras>;
}

export async function createItem(
  spec: CodeListSpec,
  actorId: number,
  input: CreateItemInput,
  options: CreateOptions = {},
): Promise<CodeListItem> {
  return toItem(await createItemRow(spec, actorId, input, options));
}

export async function createItemRow(spec: CodeListSpec, actorId: number, input: CreateItemInput, options: CreateOptions = {}): Promise<DbRow> {
  const scope = options.scope ?? {};
  try {
    return await getDb()
      .transaction()
      .execute(async (tx) => {
        await assertCodeFree(tx, spec, scope, input.code);
        const extras = await options.prepare?.(tx);
        const row = await untyped(tx)
          .insertInto(spec.table)
          .values({
            ...scope,
            ...extras?.columns,
            code: input.code,
            name: input.name,
            sort_order: input.sortOrder ?? 0,
            is_active: input.isActive === false ? 0 : 1,
            created_by: actorId,
            updated_by: actorId,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        await audit(tx, {
          userId: actorId,
          action: 'CREATE',
          entity: spec.entity,
          entityId: row.id,
          after: auditViewOf(row, { ...options.auditExtra, ...extras?.auditAfter }),
        });
        return row;
      });
  } catch (err) {
    // Hai request đồng thời cùng mã: UNIQUE ở DB là chốt chặn cuối.
    if (isUniqueViolation(err)) throw conflict(`Mã "${input.code}" đã tồn tại`, { code: 'Mã đã tồn tại' });
    throw err;
  }
}

export interface UpdateOptions {
  scope?: ScopeValues;
  auditExtra?: AuditData;
  guard?: (before: DbRow) => void;
  /** Chạy trong transaction sau `guard`: kiểm tra phiên bản/giá trị và trả cột bổ sung + dữ liệu nhật ký. */
  prepare?: (tx: Tx, before: DbRow) => Promise<RowExtras>;
}

export async function updateItem(spec: CodeListSpec, actorId: number, id: number, input: UpdateItemInput, options: UpdateOptions = {}): Promise<CodeListItem> {
  return toItem(await updateItemRow(spec, actorId, id, input, options));
}

export async function updateItemRow(spec: CodeListSpec, actorId: number, id: number, input: UpdateItemInput, options: UpdateOptions = {}): Promise<DbRow> {
  return getDb()
    .transaction()
    .execute(async (tx) => {
      const { rows } = await sql<DbRow>`
        SELECT * FROM ${sql.table(spec.table)}
        WHERE id = ${id} AND deleted_at IS NULL AND ${scopeCondition(options.scope ?? {})}`.execute(tx);
      if (rows.length === 0) throw notFound('Không tìm thấy hoặc đã bị xóa');
      const before = rows[0];
      options.guard?.(before);
      const extras = await options.prepare?.(tx, before);
      const changes: Record<string, string | number | null> = { updated_at: nowIso(), updated_by: actorId, ...extras?.columns };
      if (input.name !== undefined) changes.name = input.name;
      if (input.sortOrder !== undefined) changes.sort_order = input.sortOrder;
      if (input.isActive !== undefined) changes.is_active = input.isActive ? 1 : 0;
      if (input.rankLevel !== undefined) changes.rank_level = input.rankLevel as number;
      const after = await untyped(tx)
        .updateTable(spec.table)
        .set(changes)
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow();
      await audit(tx, {
        userId: actorId,
        action: 'UPDATE',
        entity: spec.entity,
        entityId: id,
        before: auditViewOf(before, { ...options.auditExtra, ...extras?.auditBefore }),
        after: auditViewOf(after, { ...options.auditExtra, ...extras?.auditAfter }),
      });
      return after;
    });
}

/** Số hồ sơ (chưa xóa) có `column` = id — dùng cho mô tả tác động khi xóa. */
export async function countEmployeesUsing(tx: Tx, column: string, id: number): Promise<number> {
  const { rows } = await sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM employees WHERE ${sql.ref(column)} = ${id} AND deleted_at IS NULL`.execute(tx);
  return rows[0].n;
}

/** Số mục quy hoạch (chưa xóa) có `column` = id — dùng cho mô tả tác động khi xóa chức vụ/khoa, phòng. */
export async function countPlanningEntries(tx: Tx, column: 'position_id' | 'department_id', id: number): Promise<number> {
  const { rows } = await sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM planning_entries WHERE ${sql.ref(column)} = ${id} AND deleted_at IS NULL`.execute(tx);
  return rows[0].n;
}
