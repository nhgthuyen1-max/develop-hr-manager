import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { audit, AuditData } from '../../lib/audit';
import { isUniqueViolation } from '../../lib/db-errors';
import { badRequest, conflict, notFound } from '../../lib/errors';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { untyped } from '../../lib/untyped-db';
import type { FieldDto } from './fields-service';
import { toFieldDto } from './fields-service';
import { assertNameFree, findSameName } from './shared';
import { slugify, uniqueSlug } from './slug';
import { assertCertFunctionRenameAllowed } from '../training/link-config';
import { managedFunctions, type ManagedBy } from '../training/managed';
import type { z } from 'zod';
import type { createFunctionSchema, updateFunctionSchema } from './schemas';

export interface FunctionDto {
  id: number;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
}

export const toFunctionDto = (row: DbRow): FunctionDto => ({
  id: row.id,
  code: row.code,
  name: row.name,
  description: row.description ?? null,
  sortOrder: row.sort_order,
  isActive: row.is_active === 1,
});

export const functionAuditView = (row: DbRow): AuditData => ({
  code: row.code, name: row.name, description: row.description ?? null, sortOrder: row.sort_order, isActive: row.is_active === 1,
});

const nowIso = (): string => new Date().toISOString();

async function pickCode(tx: Tx, name: string, requested: string | undefined): Promise<string> {
  const { rows } = await sql<{ code: string }>`SELECT code FROM functions`.execute(tx);
  const taken = new Set(rows.map((r) => r.code));
  if (requested !== undefined) {
    if (taken.has(requested)) {
      const message = `Mã chức năng "${requested}" đã tồn tại`;
      throw conflict(message, { code: message });
    }
    return requested;
  }
  const base = slugify(name);
  if (!base) throw badRequest('Không tạo được mã từ tên chức năng, hãy nhập mã', { code: 'Hãy nhập mã chức năng' });
  return uniqueSlug(base, taken);
}

export async function createFunction(actorId: number, input: z.infer<typeof createFunctionSchema>): Promise<FunctionDto> {
  try {
    return await getDb()
      .transaction()
      .execute(async (tx) => {
        assertNameFree(await findSameName(tx, input.name), 'Tên chức năng');
        const code = await pickCode(tx, input.name, input.code);
        const row = await untyped(tx)
          .insertInto('functions')
          .values({
            code,
            name: input.name,
            description: input.description ?? null,
            sort_order: input.sortOrder ?? 0,
            is_active: input.isActive === false ? 0 : 1,
            created_by: actorId,
            updated_by: actorId,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        await audit(tx, { userId: actorId, action: 'CREATE', entity: 'function', entityId: row.id, after: functionAuditView(row) });
        return toFunctionDto(row);
      });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Tên hoặc mã chức năng đã tồn tại', { name: 'Tên hoặc mã chức năng đã tồn tại' });
    throw err;
  }
}

export async function updateFunction(actorId: number, id: number, input: z.infer<typeof updateFunctionSchema>): Promise<FunctionDto> {
  try {
    return await getDb()
      .transaction()
      .execute(async (tx) => {
        const { rows } = await sql<DbRow>`SELECT * FROM functions WHERE id = ${id} AND deleted_at IS NULL`.execute(tx);
        if (rows.length === 0) throw notFound('Không tìm thấy chức năng hoặc chức năng đã bị xóa');
        const before = rows[0];
        if (input.name !== undefined) assertNameFree(await findSameName(tx, input.name, id), 'Tên chức năng');
        if (input.name !== undefined && input.name !== before.name) await assertCertFunctionRenameAllowed(tx, id);
        const changes: Record<string, string | number | null> = { updated_at: nowIso(), updated_by: actorId };
        if (input.name !== undefined) changes.name = input.name;
        if (input.description !== undefined) changes.description = input.description;
        if (input.sortOrder !== undefined) changes.sort_order = input.sortOrder;
        if (input.isActive !== undefined) changes.is_active = input.isActive ? 1 : 0;
        const after = await untyped(tx).updateTable('functions').set(changes).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
        await audit(tx, {
          userId: actorId, action: 'UPDATE', entity: 'function', entityId: id,
          before: functionAuditView(before), after: functionAuditView(after),
        });
        return toFunctionDto(after);
      });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Tên chức năng đã tồn tại', { name: 'Tên chức năng đã tồn tại' });
    throw err;
  }
}

// ---------- định nghĩa đầy đủ cho frontend ----------

export interface CatalogItemDto {
  id: number;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  /** Đã xóa mềm — vẫn trả để bản ghi cũ hiện tên kèm "(đã xóa)". */
  deleted: boolean;
}
export interface CatalogDto {
  id: number;
  name: string;
  items: CatalogItemDto[];
}
export interface FunctionDefinition extends FunctionDto {
  /** Chức năng nhận dữ liệu từ Đào tạo, bồi dưỡng (chỉ đọc tại hồ sơ); null nếu nhập trực tiếp. */
  managedBy: ManagedBy | null;
  fields: FieldDto[];
  catalogs: CatalogDto[];
}

function groupBy<T>(rows: T[], key: (row: T) => number): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const row of rows) map.set(key(row), [...(map.get(key(row)) ?? []), row]);
  return map;
}

/** Danh mục riêng cũ chưa xóa (kèm mọi mục) theo chức năng — chỉ đọc. */
async function loadLegacyCatalogs(functionIds: ReturnType<typeof sql.join>): Promise<Map<number, CatalogDto[]>> {
  const db = getDb();
  const { rows: catalogs } = await sql<DbRow>`
    SELECT * FROM function_catalogs WHERE deleted_at IS NULL AND function_id IN (${functionIds}) ORDER BY id`.execute(db);
  const items = catalogs.length === 0
    ? []
    : (await sql<DbRow>`
        SELECT * FROM function_catalog_items WHERE catalog_id IN (${sql.join(catalogs.map((c) => c.id))})
        ORDER BY sort_order, name, id`.execute(db)).rows;
  const itemsByCatalog = groupBy(items, (i) => i.catalog_id);
  const byFunction = new Map<number, CatalogDto[]>();
  for (const c of catalogs) {
    const dto: CatalogDto = {
      id: c.id,
      name: c.name,
      items: (itemsByCatalog.get(c.id) ?? []).map((i) => ({
        id: i.id, code: i.code, name: i.name, sortOrder: i.sort_order, isActive: i.is_active === 1, deleted: i.deleted_at !== null,
      })),
    };
    byFunction.set(c.function_id, [...(byFunction.get(c.function_id) ?? []), dto]);
  }
  return byFunction;
}

/**
 * Chức năng chưa xóa + trường chưa xóa (+ danh mục riêng cũ nếu `legacyCatalogs`). Danh mục riêng đã gộp vào Danh mục (DM-B06) nên
 * `catalogs` mặc định rỗng; `legacyCatalogs` chỉ dành cho seed kiểu LEGACY / DB chưa chuyển đổi (bảng cũ chỉ đọc).
 */
export async function listDefinitions(options: { includeInactive: boolean; functionId?: number; legacyCatalogs?: boolean }): Promise<FunctionDefinition[]> {
  const db = getDb();
  const active = options.includeInactive ? sql`1 = 1` : sql`is_active = 1`;
  const onlyFunction = options.functionId === undefined ? sql`1 = 1` : sql`id = ${options.functionId}`;
  const { rows: functions } = await sql<DbRow>`
    SELECT * FROM functions WHERE deleted_at IS NULL AND ${active} AND ${onlyFunction} ORDER BY sort_order, id`.execute(db);
  if (functions.length === 0) return [];
  const ids = sql.join(functions.map((f) => f.id));
  const { rows: fields } = await sql<DbRow>`
    SELECT * FROM function_fields WHERE deleted_at IS NULL AND function_id IN (${ids}) ORDER BY sort_order, id`.execute(db);
  const catalogs = options.legacyCatalogs ? await loadLegacyCatalogs(ids) : new Map<number, CatalogDto[]>();
  const fieldsByFunction = groupBy(fields, (f) => f.function_id);
  const managed = await managedFunctions(db as unknown as Tx);
  return functions.map((f) => ({
    ...toFunctionDto(f),
    managedBy: managed.get(f.id) ?? null,
    fields: (fieldsByFunction.get(f.id) ?? []).map(toFieldDto),
    catalogs: catalogs.get(f.id) ?? [],
  }));
}
