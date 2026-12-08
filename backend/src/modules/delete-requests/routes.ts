import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { consumeConfirmToken, issueConfirmToken } from '../../lib/confirm-token';
import { asyncHandler } from '../../lib/async-handler';
import {
  findByRoutePath,
  loadRow,
  requireEntity,
  softDeleteRow,
  SoftDeleteEntity,
} from '../../lib/soft-delete';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams } from '../../middleware/validate';
import { registerBuiltInEntities } from './entities';

const createRequestSchema = z.object({
  entity: z.string({ error: 'entity là bắt buộc' }).min(1, 'entity là bắt buộc'),
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});

export const deleteBodySchema = z.object({
  confirmToken: z.string({ error: 'confirmToken là bắt buộc' }).min(1, 'confirmToken là bắt buộc'),
  confirmText: z.string({ error: 'confirmText là bắt buộc' }),
});

const deleteParamsSchema = z.object({
  resource: z.string(),
  id: z.coerce.number().int().positive('id không hợp lệ'),
});

/** Bước 2 dùng chung: kiểm tra token + chuỗi xác nhận rồi xóa mềm trong một transaction. */
export async function executeConfirmedDelete(
  def: SoftDeleteEntity,
  id: number,
  actorId: number,
  body: { confirmToken: string; confirmText: string },
): Promise<void> {
  await getDb()
    .transaction()
    .execute(async (tx) => {
      const row = await loadRow(tx, def, id, false);
      await consumeConfirmToken(
        tx,
        body.confirmToken,
        { userId: actorId, entity: def.entity, entityId: id },
        body.confirmText,
      );
      await softDeleteRow(tx, def, row, actorId);
    });
}

/** Bước 1 của xóa an toàn: POST /api/delete-requests → token + chuỗi xác nhận + tác động. */
export function createDeleteRequestsRouter(): Router {
  registerBuiltInEntities();
  const router = Router();
  router.use(requireAuth(), requireAdmin);

  router.post(
    '/',
    validateBody(createRequestSchema),
    asyncHandler(async (req, res) => {
      const { entity, id } = req.body as z.infer<typeof createRequestSchema>;
      const def = requireEntity(entity);
      const result = await getDb()
        .transaction()
        .execute(async (tx) => {
          const row = await loadRow(tx, def, id, false);
          def.guardDelete?.(row);
          await def.assertDeletable?.(tx, row);
          const confirmText = def.confirmText(row);
          const token = await issueConfirmToken(tx, { userId: currentUser(req).id, entity, entityId: id }, confirmText);
          return { token, confirmText, impact: await def.impact(tx, row) };
        });
      res.json(result);
    }),
  );
  return router;
}

/**
 * Bước 2: DELETE /api/<routePath>/:id kèm { confirmToken, confirmText }. Mount ở gốc /api;
 * đường dẫn không thuộc đối tượng nào đã đăng ký thì chuyển tiếp (→ 404).
 */
export function createDeleteRouter(): Router {
  registerBuiltInEntities();
  const router = Router();
  router.delete(
    '/:resource/:id',
    (req, _res, next) => (findByRoutePath(req.params.resource) ? next() : next('router')),
    requireAuth(),
    requireAdmin,
    validateParams(deleteParamsSchema),
    validateBody(deleteBodySchema),
    asyncHandler(async (req, res) => {
      const def = findByRoutePath(req.params.resource);
      if (!def) return;
      const id = Number(req.params.id);
      await executeConfirmedDelete(def, id, currentUser(req).id, req.body as z.infer<typeof deleteBodySchema>);
      res.json({ id, deleted: true });
    }),
  );
  return router;
}
