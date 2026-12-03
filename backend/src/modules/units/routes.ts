import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/async-handler';
import { createItem, createItemSchema, listFilterSchema, listItems, updateItem, updateItemSchema } from '../../lib/code-list';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { UNIT_SPEC } from './specs';

const listQuerySchema = z.object(listFilterSchema);
const idParamSchema = z.object({
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});

/** Đơn vị: đọc cho mọi người dùng đăng nhập, ghi chỉ ADMIN. Xóa đi qua khung xóa an toàn (B05). */
export function createUnitsRouter(): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth(),
    validateQuery(listQuerySchema),
    asyncHandler(async (req, res) => {
      const query = req.query as z.infer<typeof listQuerySchema>;
      const data = await listItems(UNIT_SPEC, {
        activeOnly: query.active === 'true',
        includeDeleted: query.includeDeleted === 'true',
      });
      res.json({ data, total: data.length });
    }),
  );

  router.post(
    '/',
    requireAuth(),
    requireAdmin,
    validateBody(createItemSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(await createItem(UNIT_SPEC, currentUser(req).id, req.body));
    }),
  );

  router.patch(
    '/:id',
    requireAuth(),
    requireAdmin,
    validateParams(idParamSchema),
    validateBody(updateItemSchema),
    asyncHandler(async (req, res) => {
      res.json(await updateItem(UNIT_SPEC, currentUser(req).id, Number(req.params.id), req.body));
    }),
  );
  return router;
}
