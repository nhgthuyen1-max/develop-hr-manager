import { Router } from 'express';
import { sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { asyncHandler } from '../../lib/async-handler';
import { PageParams, parsePagination, toPage } from '../../lib/pagination';
import {
  listSoftDeleteEntities,
  loadRow,
  requireEntity,
  restoreRow,
  SoftDeleteEntity,
} from '../../lib/soft-delete';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateParams, validateQuery } from '../../middleware/validate';
import { registerBuiltInEntities } from '../delete-requests/entities';

interface TrashItem {
  entity: string;
  id: number;
  label: string;
  deletedAt: string;
  deletedBy: number | null;
  deletedByName: string | null;
}

const trashQuerySchema = z.object({
  entity: z.string().trim().min(1).optional(),
  page: z.unknown().optional(),
  pageSize: z.unknown().optional(),
});

const restoreParamsSchema = z.object({
  entity: z.string(),
  id: z.coerce.number().int().positive('id không hợp lệ'),
});

async function listDeleted(def: SoftDeleteEntity): Promise<TrashItem[]> {
  const { rows } = await sql<Record<string, any>>`
    SELECT t.*, u.full_name AS deleted_by_name FROM ${sql.table(def.table)} t
    LEFT JOIN users u ON u.id = t.deleted_by
    WHERE t.deleted_at IS NOT NULL`.execute(getDb());
  return rows.map((row) => ({
    entity: def.entity,
    id: row.id,
    label: def.label(row),
    deletedAt: row.deleted_at,
    deletedBy: row.deleted_by ?? null,
    deletedByName: row.deleted_by_name ?? null,
  }));
}

async function listTrash(entity: string | undefined, params: PageParams) {
  const defs = entity ? [requireEntity(entity)] : listSoftDeleteEntities();
  const items = (await Promise.all(defs.map(listDeleted))).flat();
  items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt) || b.id - a.id);
  return toPage(items.slice(params.offset, params.offset + params.pageSize), items.length, params);
}

/** Thùng rác (ADMIN): liệt kê mục đã xóa mềm và khôi phục. Không có xóa cứng. */
export function createTrashRouter(): Router {
  registerBuiltInEntities();
  const router = Router();
  router.use(requireAuth(), requireAdmin);

  router.get(
    '/',
    validateQuery(trashQuerySchema),
    asyncHandler(async (req, res) => {
      const query = req.query as z.infer<typeof trashQuerySchema>;
      res.json(await listTrash(query.entity, parsePagination(query)));
    }),
  );

  router.post(
    '/:entity/:id/restore',
    validateParams(restoreParamsSchema),
    asyncHandler(async (req, res) => {
      const def = requireEntity(req.params.entity);
      const id = Number(req.params.id);
      await getDb()
        .transaction()
        .execute(async (tx) => {
          const row = await loadRow(tx, def, id, true);
          await restoreRow(tx, def, row, currentUser(req).id);
        });
      res.json({ id, restored: true });
    }),
  );
  return router;
}
