import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { asyncHandler } from '../../lib/async-handler';
import { createLookupSchema, isSystemLookupRow, updateLookupSchema } from '../../lib/code-list';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { DbRow, loadRow, requireEntity } from '../../lib/soft-delete';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { deleteBodySchema, executeConfirmedDelete } from '../delete-requests/routes';
import { registerBuiltInEntities } from '../delete-requests/entities';
import { listCatalogTypes, requireCatalog } from '../catalogs/service';
import { createLookupItem, listLookupItems, lookupListQuerySchema, updateLookupItem } from '../catalogs/items-service';

const typeParamSchema = z.object({ type: z.string() });
const itemParamSchema = z.object({
  type: z.string(),
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});

/** Mã danh mục phải có trong DB và chưa bị xóa (danh mục ẩn vẫn được đọc/ghi biểu ghi); sai → 404. */
async function requireType(value: string): Promise<string> {
  return (await requireCatalog(value)).code;
}

/** Chặn đổi cấp bậc sai loại và thao tác bị cấm trên mục hệ thống (POSITION/KHONG). */
function guardUpdate(type: string, input: z.infer<typeof updateLookupSchema>): (before: DbRow) => void {
  if (input.rankLevel !== undefined && type !== 'POSITION') {
    throw badRequest('Chỉ chức vụ mới có cấp bậc', { rankLevel: 'Chỉ chức vụ mới có cấp bậc' });
  }
  return (before) => {
    if (!isSystemLookupRow(before)) return;
    if (typeof input.rankLevel === 'number') {
      throw badRequest('Mục "Không" không có cấp bậc', { rankLevel: 'Mục "Không" không có cấp bậc' });
    }
    if (input.isActive === false) throw conflict('Mục hệ thống, không ẩn được');
  };
}

/** Danh mục dùng chung phân loại theo `type`: đọc cho mọi người dùng đăng nhập, ghi và xóa chỉ ADMIN. */
export function createLookupsRouter(): Router {
  registerBuiltInEntities();
  const router = Router();

  router.get(
    '/types',
    requireAuth(),
    asyncHandler(async (_req, res) => {
      res.json({ data: await listCatalogTypes() });
    }),
  );

  router.get(
    '/:type',
    requireAuth(),
    validateParams(typeParamSchema),
    validateQuery(lookupListQuerySchema),
    asyncHandler(async (req, res) => {
      const catalog = await requireCatalog(req.params.type);
      const data = await listLookupItems(catalog, req.query as z.infer<typeof lookupListQuerySchema>);
      res.json({ data, total: data.length });
    }),
  );

  router.post(
    '/:type',
    requireAuth(),
    requireAdmin,
    validateParams(typeParamSchema),
    validateBody(createLookupSchema),
    asyncHandler(async (req, res) => {
      const catalog = await requireCatalog(req.params.type);
      res.status(201).json(await createLookupItem(currentUser(req).id, catalog, req.body));
    }),
  );

  router.patch(
    '/:type/:id',
    requireAuth(),
    requireAdmin,
    validateParams(itemParamSchema),
    validateBody(updateLookupSchema),
    asyncHandler(async (req, res) => {
      const catalog = await requireCatalog(req.params.type);
      res.json(await updateLookupItem(currentUser(req).id, catalog, Number(req.params.id), req.body, guardUpdate(catalog.code, req.body)));
    }),
  );

  router.delete(
    '/:type/:id',
    requireAuth(),
    requireAdmin,
    validateParams(itemParamSchema),
    validateBody(deleteBodySchema),
    asyncHandler(async (req, res) => {
      const type = await requireType(req.params.type);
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
