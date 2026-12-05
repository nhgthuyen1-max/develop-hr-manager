import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/async-handler';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { registerBuiltInEntities } from '../delete-requests/entities';
import { catalogIdParamSchema, catalogListQuerySchema, createCatalogSchema, updateCatalogSchema } from './schemas';
import { createCatalog, getCatalog, listCatalogs, updateCatalog } from './service';

/** `/api/lookup-catalogs`: đọc cho mọi người dùng đăng nhập, ghi chỉ ADMIN; DELETE đi qua khung xóa 2 bước (routePath). */
export function createLookupCatalogsRouter(): Router {
  registerBuiltInEntities();
  const router = Router();

  router.get(
    '/',
    requireAuth(),
    validateQuery(catalogListQuerySchema),
    asyncHandler(async (req, res) => {
      const query = req.query as z.infer<typeof catalogListQuerySchema>;
      const data = await listCatalogs({ includeInactive: query.includeInactive !== 'false', includeDeleted: query.includeDeleted === 'true' });
      res.json({ data, total: data.length });
    }),
  );

  router.get(
    '/:id',
    requireAuth(),
    validateParams(catalogIdParamSchema),
    asyncHandler(async (req, res) => {
      res.json(await getCatalog(Number(req.params.id)));
    }),
  );

  router.post(
    '/',
    requireAuth(),
    requireAdmin,
    validateBody(createCatalogSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(await createCatalog(currentUser(req).id, req.body));
    }),
  );

  router.patch(
    '/:id',
    requireAuth(),
    requireAdmin,
    validateParams(catalogIdParamSchema),
    validateBody(updateCatalogSchema),
    asyncHandler(async (req, res) => {
      res.json(await updateCatalog(currentUser(req).id, Number(req.params.id), req.body));
    }),
  );

  return router;
}
