import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/async-handler';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { registerBuiltInEntities } from '../delete-requests/entities';
import {
  catalogFieldOrderSchema,
  catalogIdParamSchema,
  catalogListQuerySchema,
  createCatalogFieldSchema,
  createCatalogSchema,
  updateCatalogFieldSchema,
  updateCatalogSchema,
} from './schemas';
import { createCatalogField, reorderCatalogFields, updateCatalogField } from './fields-service';
import { createCatalog, getCatalog, getCatalogUsages, listCatalogs, updateCatalog } from './service';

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

  router.get(
    '/:id/usages',
    requireAuth(),
    requireAdmin,
    validateParams(catalogIdParamSchema),
    asyncHandler(async (req, res) => {
      res.json(await getCatalogUsages(Number(req.params.id)));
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

  router.post(
    '/:id/fields',
    requireAuth(),
    requireAdmin,
    validateParams(catalogIdParamSchema),
    validateBody(createCatalogFieldSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(await createCatalogField(currentUser(req).id, Number(req.params.id), req.body));
    }),
  );

  router.put(
    '/:id/fields/order',
    requireAuth(),
    requireAdmin,
    validateParams(catalogIdParamSchema),
    validateBody(catalogFieldOrderSchema),
    asyncHandler(async (req, res) => {
      res.json({ data: await reorderCatalogFields(currentUser(req).id, Number(req.params.id), req.body) });
    }),
  );

  return router;
}

/** `/api/lookup-fields/:id`: sửa trường (ADMIN). Xóa trường (DELETE) đi qua khung xóa 2 bước, entity `lookupField`. */
export function createLookupFieldsRouter(): Router {
  registerBuiltInEntities();
  const router = Router();
  router.patch(
    '/:id',
    requireAuth(),
    requireAdmin,
    validateParams(catalogIdParamSchema),
    validateBody(updateCatalogFieldSchema),
    asyncHandler(async (req, res) => {
      res.json(await updateCatalogField(currentUser(req).id, Number(req.params.id), req.body));
    }),
  );
  return router;
}
