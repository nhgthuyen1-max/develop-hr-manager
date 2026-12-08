import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import type { CatalogOrigin } from '../../db/schema';
import { audit, AuditData } from '../../lib/audit';
import { isUniqueViolation } from '../../lib/db-errors';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { untyped } from '../../lib/untyped-db';
import { VERSION_CONFLICT } from '../employees/service';
import { CATALOG_CODE_PATTERN, MAX_CATALOGS } from './schemas';
import { capUsages, catalogUsageList, UsageEntry } from './usages';

export interface CatalogFieldView {
  id: number;
  key: string;
  label: string;
  type: string;
  sortOrder: number;
  showInList: boolean;
  options: Record<string, unknown>;
}

export interface CatalogView {
  id: number;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  isSystem: boolean;
  origin: CatalogOrigin;
  originFunction: { id: number; code: string; name: string } | null;
  version: number;
  deleted: boolean;
  itemCount: number;
  fieldCount: number;
}

export function toCatalogFieldView(f: DbRow): CatalogFieldView {
  return {
    id: f.id,
    key: f.key,
    label: f.label,
    type: f.type,
    sortOrder: f.sort_order,
    showInList: f.show_in_list === 1,
    options: JSON.parse(f.options ?? '{}') as Record<string, unknown>,
  };
}

const nowIso = (): string => new Date().toISOString();

/** Mã danh mục sinh từ tên: bỏ dấu, in hoa, ký tự lạ → `_`, cắt 50; bắt đầu bằng số thì thêm tiền tố `DM_`. */
export function slugifyCatalogCode(name: string): string {
  let code = normalize(name).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (/^[0-9]/.test(code)) code = `DM_${code}`;
  return code.slice(0, 50).replace(/_+$/, '');
}

const SELECT_VIEW = sql`
  c.*,
  f.code AS function_code, f.name AS function_name,
  (SELECT COUNT(*) FROM lookup_items i WHERE i.type = c.code AND i.deleted_at IS NULL) AS item_count,
  (SELECT COUNT(*) FROM lookup_catalog_fields lf WHERE lf.catalog_id = c.id AND lf.deleted_at IS NULL) AS field_count`;

function toView(row: DbRow): CatalogView {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? null,
    sortOrder: row.sort_order,
    isActive: row.is_active === 1,
    isSystem: row.is_system === 1,
    origin: row.origin,
    originFunction: row.origin_function_id ? { id: row.origin_function_id, code: row.function_code, name: row.function_name } : null,
    version: row.version,
    deleted: row.deleted_at !== null && row.deleted_at !== undefined,
    itemCount: row.item_count,
    fieldCount: row.field_count,
  };
}

export const catalogAuditView = (row: DbRow): AuditData => ({
  code: row.code,
  name: row.name,
  description: row.description ?? null,
  sortOrder: row.sort_order,
  isActive: row.is_active === 1,
  isSystem: row.is_system === 1,
  origin: row.origin,
});

async function selectViews(db: Tx | ReturnType<typeof getDb>, where: ReturnType<typeof sql>): Promise<DbRow[]> {
  const { rows } = await sql<DbRow>`
    SELECT ${SELECT_VIEW} FROM lookup_catalogs c LEFT JOIN functions f ON f.id = c.origin_function_id
    WHERE ${where} ORDER BY c.is_system DESC, c.sort_order, c.id`.execute(db);
  return rows;
}

export async function listCatalogs(options: { includeInactive: boolean; includeDeleted: boolean }): Promise<CatalogView[]> {
  const conditions = [sql`1 = 1`];
  if (!options.includeDeleted) conditions.push(sql`c.deleted_at IS NULL`);
  if (!options.includeInactive) conditions.push(sql`c.is_active = 1`);
  return (await selectViews(getDb(), sql.join(conditions, sql` AND `))).map(toView);
}

export async function getCatalog(id: number): Promise<CatalogView & { fields: CatalogFieldView[] }> {
  const rows = await selectViews(getDb(), sql`c.id = ${id} AND c.deleted_at IS NULL`);
  if (rows.length === 0) throw notFound('Không tìm thấy danh mục hoặc đã bị xóa');
  const { rows: fieldRows } = await sql<DbRow>`
    SELECT * FROM lookup_catalog_fields WHERE catalog_id = ${id} AND deleted_at IS NULL ORDER BY sort_order, id`.execute(getDb());
  const fields = fieldRows.map(toCatalogFieldView);
  return { ...toView(rows[0]), fields };
}

/** Nơi dùng hiện tại của danh mục chưa xóa (cùng dữ liệu với lỗi 409 `CATALOG_IN_USE`, tối đa 20 dòng + `more`). */
export async function getCatalogUsages(id: number): Promise<{ usages: UsageEntry[]; more: number }> {
  const { rows } = await sql<DbRow>`SELECT * FROM lookup_catalogs WHERE id = ${id} AND deleted_at IS NULL`.execute(getDb());
  if (rows.length === 0) throw notFound('Không tìm thấy danh mục hoặc đã bị xóa');
  return getDb().transaction().execute(async (tx) => capUsages(await catalogUsageList(tx, rows[0], 'live')));
}

/** Danh mục chưa xóa theo mã (kể cả đang ẩn); 404 nếu không có. Thay cho `isLookupType` với danh mục động. */
export async function requireCatalog(code: string, db: Tx | ReturnType<typeof getDb> = getDb()): Promise<DbRow> {
  const { rows } = await sql<DbRow>`SELECT * FROM lookup_catalogs WHERE code = ${code} AND deleted_at IS NULL`.execute(db);
  if (rows.length === 0) throw notFound('Loại danh mục không tồn tại', { type: code });
  return rows[0];
}

/** Danh sách chọn nguồn/loại danh mục: mọi danh mục hoạt động, hệ thống đứng đầu theo thứ tự cũ. */
export async function listCatalogTypes(): Promise<{ type: string; label: string }[]> {
  const { rows } = await sql<{ code: string; name: string }>`
    SELECT code, name FROM lookup_catalogs WHERE deleted_at IS NULL AND is_active = 1
    ORDER BY is_system DESC, sort_order, id`.execute(getDb());
  return rows.map((r) => ({ type: r.code, label: r.name }));
}

/** Tên trùng (không dấu, không phân biệt hoa/thường) với danh mục khác, kể cả đã xóa. */
async function assertNameFree(tx: Tx, name: string, exceptId: number | null): Promise<void> {
  const target = normalize(name);
  const { rows } = await sql<DbRow>`SELECT id, name, deleted_at FROM lookup_catalogs`.execute(tx);
  const clash = rows.find((r) => r.id !== exceptId && normalize(r.name) === target);
  if (!clash) return;
  const hint = clash.deleted_at ? ' (thuộc danh mục đã xóa, hãy khôi phục từ Thùng rác)' : '';
  throw conflict(`Tên danh mục "${name}" đã tồn tại${hint}`, { name: `Tên đã tồn tại${hint}` });
}

async function assertCodeFree(tx: Tx, code: string): Promise<void> {
  const { rows } = await sql<DbRow>`SELECT deleted_at FROM lookup_catalogs WHERE code = ${code}`.execute(tx);
  if (rows.length === 0) return;
  const hint = rows[0].deleted_at ? ' (thuộc danh mục đã xóa, hãy khôi phục từ Thùng rác)' : '';
  throw conflict(`Mã danh mục "${code}" đã tồn tại${hint}`, { code: `Mã đã tồn tại${hint}` });
}

export interface CreateCatalogInput {
  name: string;
  code?: string;
  description?: string | null;
  sortOrder?: number;
}

export async function createCatalog(actorId: number, input: CreateCatalogInput): Promise<CatalogView> {
  const code = input.code ?? slugifyCatalogCode(input.name);
  if (!CATALOG_CODE_PATTERN.test(code)) {
    throw badRequest('Không sinh được mã từ tên, hãy nhập mã', { code: 'Hãy nhập mã gồm chữ in hoa, số, gạch dưới (2–50 ký tự)' });
  }
  try {
    const id = await getDb()
      .transaction()
      .execute(async (tx) => {
        const { rows } = await sql<{ n: number; maxOrder: number }>`
          SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), 0) AS maxOrder FROM lookup_catalogs WHERE deleted_at IS NULL`.execute(tx);
        if (rows[0].n >= MAX_CATALOGS) throw conflict(`Tối đa ${MAX_CATALOGS} danh mục`);
        await assertNameFree(tx, input.name, null);
        await assertCodeFree(tx, code);
        const row = await untyped(tx)
          .insertInto('lookup_catalogs')
          .values({
            code,
            name: input.name,
            description: input.description ?? null,
            sort_order: input.sortOrder ?? rows[0].maxOrder + 10,
            is_active: 1,
            is_system: 0,
            origin: 'CUSTOM',
            created_by: actorId,
            updated_by: actorId,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        await audit(tx, { userId: actorId, action: 'CREATE', entity: 'lookupCatalog', entityId: row.id, after: catalogAuditView(row) });
        return row.id as number;
      });
    return (await getCatalog(id)) as CatalogView;
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict(`Mã danh mục "${code}" đã tồn tại`, { code: 'Mã đã tồn tại' });
    throw err;
  }
}

export interface UpdateCatalogInput {
  name?: string;
  description?: string | null;
  sortOrder?: number;
  isActive?: boolean;
  version?: number;
}

export async function updateCatalog(actorId: number, id: number, input: UpdateCatalogInput): Promise<CatalogView> {
  await getDb()
    .transaction()
    .execute(async (tx) => {
      const { rows } = await sql<DbRow>`SELECT * FROM lookup_catalogs WHERE id = ${id} AND deleted_at IS NULL`.execute(tx);
      if (rows.length === 0) throw notFound('Không tìm thấy danh mục hoặc đã bị xóa');
      const before = rows[0];
      if (input.version !== undefined && input.version !== before.version) {
        throw conflict('Danh mục đã được người khác thay đổi, hãy tải lại', { version: before.version }, VERSION_CONFLICT);
      }
      if (before.is_system === 1 && input.isActive === false) throw conflict('Danh mục hệ thống, không ẩn được');
      if (input.name !== undefined) await assertNameFree(tx, input.name, id);
      const changes: Record<string, string | number | null> = { updated_at: nowIso(), updated_by: actorId, version: before.version + 1 };
      if (input.name !== undefined) changes.name = input.name;
      if (input.description !== undefined) changes.description = input.description;
      if (input.sortOrder !== undefined) changes.sort_order = input.sortOrder;
      if (input.isActive !== undefined) changes.is_active = input.isActive ? 1 : 0;
      const after = await untyped(tx).updateTable('lookup_catalogs').set(changes).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
      await audit(tx, { userId: actorId, action: 'UPDATE', entity: 'lookupCatalog', entityId: id, before: catalogAuditView(before), after: catalogAuditView(after) });
    });
  return (await getCatalog(id)) as CatalogView;
}
