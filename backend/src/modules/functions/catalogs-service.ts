import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { audit } from '../../lib/audit';
import { isUniqueViolation } from '../../lib/db-errors';
import { conflict, notFound } from '../../lib/errors';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { untyped } from '../../lib/untyped-db';
import { assertNameFree, findSameName } from './shared';

export interface CatalogRow {
  id: number;
  functionId: number;
  name: string;
}

const toCatalog = (row: DbRow): CatalogRow => ({ id: row.id, functionId: row.function_id, name: row.name });
export const catalogAuditView = (row: DbRow) => ({ functionId: row.function_id, name: row.name });

async function requireFunction(tx: Tx, functionId: number): Promise<void> {
  const { rows } = await sql`SELECT 1 FROM functions WHERE id = ${functionId} AND deleted_at IS NULL`.execute(tx);
  if (rows.length === 0) throw notFound('Không tìm thấy chức năng hoặc chức năng đã bị xóa');
}

export async function createCatalog(actorId: number, functionId: number, name: string): Promise<CatalogRow> {
  try {
    return await getDb()
      .transaction()
      .execute(async (tx) => {
        await requireFunction(tx, functionId);
        assertNameFree(await findSameName(tx, 'function_catalogs', name, { column: 'function_id', value: functionId }), 'Tên danh mục');
        const row = await untyped(tx)
          .insertInto('function_catalogs')
          .values({ function_id: functionId, name, created_by: actorId, updated_by: actorId })
          .returningAll()
          .executeTakeFirstOrThrow();
        await audit(tx, { userId: actorId, action: 'CREATE', entity: 'catalog', entityId: row.id, after: catalogAuditView(row) });
        return toCatalog(row);
      });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Tên danh mục đã tồn tại', { name: 'Tên danh mục đã tồn tại' });
    throw err;
  }
}

export async function renameCatalog(actorId: number, id: number, name: string): Promise<CatalogRow> {
  try {
    return await getDb()
      .transaction()
      .execute(async (tx) => {
        const { rows } = await sql<DbRow>`SELECT * FROM function_catalogs WHERE id = ${id} AND deleted_at IS NULL`.execute(tx);
        if (rows.length === 0) throw notFound('Không tìm thấy danh mục hoặc danh mục đã bị xóa');
        const before = rows[0];
        assertNameFree(await findSameName(tx, 'function_catalogs', name, { column: 'function_id', value: before.function_id }, id), 'Tên danh mục');
        const after = await untyped(tx)
          .updateTable('function_catalogs')
          .set({ name, updated_at: new Date().toISOString(), updated_by: actorId })
          .where('id', '=', id)
          .returningAll()
          .executeTakeFirstOrThrow();
        await audit(tx, { userId: actorId, action: 'UPDATE', entity: 'catalog', entityId: id, before: catalogAuditView(before), after: catalogAuditView(after) });
        return toCatalog(after);
      });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Tên danh mục đã tồn tại', { name: 'Tên danh mục đã tồn tại' });
    throw err;
  }
}

/** Danh mục chưa xóa của chức năng chưa xóa; 404 nếu không. */
export async function requireLiveCatalog(catalogId: number): Promise<void> {
  const { rows } = await sql`
    SELECT 1 FROM function_catalogs c JOIN functions f ON f.id = c.function_id AND f.deleted_at IS NULL
    WHERE c.id = ${catalogId} AND c.deleted_at IS NULL`.execute(getDb());
  if (rows.length === 0) throw notFound('Không tìm thấy danh mục hoặc danh mục đã bị xóa');
}

/** `catalog_id` của mục chưa xóa; 404 nếu không có. */
export async function catalogIdOfItem(itemId: number): Promise<number> {
  const { rows } = await sql<{ catalog_id: number }>`
    SELECT i.catalog_id FROM function_catalog_items i
    JOIN function_catalogs c ON c.id = i.catalog_id AND c.deleted_at IS NULL
    WHERE i.id = ${itemId} AND i.deleted_at IS NULL`.execute(getDb());
  if (rows.length === 0) throw notFound('Không tìm thấy mục hoặc mục đã bị xóa');
  return rows[0].catalog_id;
}
