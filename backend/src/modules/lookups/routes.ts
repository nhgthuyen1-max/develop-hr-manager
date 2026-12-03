import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { asyncHandler } from '../../lib/async-handler';
import { createItem, createItemSchema, listFilterSchema, listItems, updateItem, updateItemSchema } from '../../lib/code-list';
import { notFound } from '../../lib/errors';
import { loadRow, requireEntity } from '../../lib/soft-delete';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { deleteBodySchema, executeConfirmedDelete } from '../delete-requests/routes';
import { registerBuiltInEntities } from '../delete-requests/entities';
import { isLookupType, LOOKUP_TYPES, LookupType } from './types';
import { LOOKUP_SPEC } from './specs';

const listQuerySchema = z.object(listFilterSchema);
const typeParamSchema = z.object({ type: z.string() });
const itemParamSchema = z.object({
  type: z.string(),
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});

function requireType(value: string): LookupType {
  if (!isLookupType(value)) throw notFound('Loại danh mục không tồn tại', { type: value });
  return value;
}

/** Danh mục dùng chung phân loại theo `type`: đọc cho mọi người dùng đăng nhập, ghi và xóa chỉ ADMIN. */
export function createLookupsRouter(): Router {
  registerBuiltInEntities();
  const router = Router();

  router.get('/types', requireAuth(), (_req, res) => {
    res.json({ data: LOOKUP_TYPES });
  });

  router.get(
    '/:type',
    requireAuth(),
    validateParams(typeParamSchema),
    validateQuery(listQuerySchema),
    asyncHandler(async (req, res) => {
      const type = requireType(req.params.type);
      const query = req.query as z.infer<typeof listQuerySchema>;
      const data = await listItems(LOOKUP_SPEC, {
        scope: { type },
        activeOnly: query.active === 'true',
        includeDeleted: query.includeDeleted === 'true',
      });
      res.json({ data, total: data.length });
    }),
  );

  router.post(
    '/:type',
    requireAuth(),
    requireAdmin,
    validateParams(typeParamSchema),
    validateBody(createItemSchema),
    asyncHandler(async (req, res) => {
      const type = requireType(req.params.type);
      const item = await createItem(LOOKUP_SPEC, currentUser(req).id, req.body, {
        scope: { type },
        auditExtra: { type },
      });
      res.status(201).json(item);
    }),
  );

  router.patch(
    '/:type/:id',
    requireAuth(),
    requireAdmin,
    validateParams(itemParamSchema),
    validateBody(updateItemSchema),
    asyncHandler(async (req, res) => {
      const type = requireType(req.params.type);
      const item = await updateItem(LOOKUP_SPEC, currentUser(req).id, Number(req.params.id), req.body, {
        scope: { type },
        auditExtra: { type },
      });
      res.json(item);
    }),
  );

  router.delete(
    '/:type/:id',
    requireAuth(),
    requireAdmin,
    validateParams(itemParamSchema),
    validateBody(deleteBodySchema),
    asyncHandler(async (req, res) => {
      const type = requireType(req.params.type);
      const id = Number(req.params.id);
      const def = requireEntity('lookup');
      const row = await loadRow(getDb(), def, id, false);
      if (row.type !== type) throw notFound('Không tìm thấy hoặc đã bị xóa');
      await executeConfirmedDelete(def, id, currentUser(req).id, req.body);
      res.json({ id, deleted: true });
    }),
  );
  return router;
}
