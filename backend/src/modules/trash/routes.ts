import { Router } from 'express';
import type { Logger } from 'pino';
import { sql } from 'kysely';
import { z } from 'zod';
import type { AppConfig } from '../../config';
import { getDb } from '../../db/connection';
import { asyncHandler } from '../../lib/async-handler';
import { consumeConfirmToken, issueConfirmToken } from '../../lib/confirm-token';
import { removeStoredFile } from '../../lib/files';
import { PageParams, parsePagination, toPage } from '../../lib/pagination';
import { PURGE_CHILD_LABEL } from '../../lib/purge-helpers';
import {
  listSoftDeleteEntities,
  loadRow,
  previewPurge,
  PurgeOutcome,
  purgeRow,
  purgeScopeOf,
  requireEntity,
  restoreRow,
  SoftDeleteEntity,
} from '../../lib/soft-delete';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { deleteBodySchema } from '../delete-requests/routes';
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
  const extra = def.trashSelect ? sql`, ${sql.raw(def.trashSelect)}` : sql``;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- hàng thùng rác có cột thay đổi theo thực thể
  const { rows } = await sql<Record<string, any>>`
    SELECT t.*, u.full_name AS deleted_by_name ${extra} FROM ${sql.table(def.table)} t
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

const describeOutcome = (outcome: PurgeOutcome): string => {
  const parts = Object.entries(outcome.children).map(([key, count]) => `${count} ${PURGE_CHILD_LABEL[key] ?? key}`);
  if (outcome.files.length > 0) parts.push(`${outcome.files.length} tệp trên đĩa`);
  return parts.length === 0 ? 'Không có dữ liệu con đi kèm' : `Sẽ xóa kèm: ${parts.join(', ')}`;
};

/** Xóa tệp trên đĩa sau khi transaction thành công; lỗi chỉ ghi log vì dữ liệu đã được xóa. */
function removeFilesQuietly(config: Pick<AppConfig, 'uploadsDir'>, logger: Logger, outcome: PurgeOutcome): void {
  for (const file of outcome.files) {
    try {
      removeStoredFile(config, file.kind, file.uuid);
    } catch (err) {
      logger.warn({ err, kind: file.kind, uuid: file.uuid }, 'Không xóa được tệp sau khi xóa vĩnh viễn');
    }
  }
}

/** Thùng rác (ADMIN): liệt kê mục đã xóa mềm, khôi phục, và xóa vĩnh viễn 2 bước (token riêng `purge:<entity>`). */
export function createTrashRouter(config: Pick<AppConfig, 'uploadsDir'>, logger: Logger): Router {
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

  router.post(
    '/:entity/:id/purge-request',
    validateParams(restoreParamsSchema),
    asyncHandler(async (req, res) => {
      const def = requireEntity(req.params.entity);
      const id = Number(req.params.id);
      const actorId = currentUser(req).id;
      const { row, outcome } = await previewPurge(def, id, actorId);
      const confirmText = def.confirmText(row);
      const token = await issueConfirmToken(getDb(), { userId: actorId, entity: purgeScopeOf(def.entity), entityId: id }, confirmText);
      res.json({ token, confirmText, impact: describeOutcome(outcome), counts: outcome.children, files: outcome.files.length });
    }),
  );

  router.delete(
    '/:entity/:id',
    validateParams(restoreParamsSchema),
    validateBody(deleteBodySchema),
    asyncHandler(async (req, res) => {
      const def = requireEntity(req.params.entity);
      const id = Number(req.params.id);
      const actorId = currentUser(req).id;
      const body = req.body as z.infer<typeof deleteBodySchema>;
      const outcome = await getDb()
        .transaction()
        .execute(async (tx) => {
          const row = await loadRow(tx, def, id, true);
          await consumeConfirmToken(tx, body.confirmToken, { userId: actorId, entity: purgeScopeOf(def.entity), entityId: id }, body.confirmText);
          return purgeRow(tx, def, row, actorId);
        });
      removeFilesQuietly(config, logger, outcome);
      res.json({ id, purged: true });
    }),
  );
  return router;
}
