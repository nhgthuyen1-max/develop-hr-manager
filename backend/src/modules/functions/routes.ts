import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/async-handler';
import { CodeListSpec, createItem, createItemSchema, updateItem, updateItemSchema } from '../../lib/code-list';
import { forbidden } from '../../lib/errors';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { catalogIdOfItem, createCatalog, renameCatalog, requireLiveCatalog } from './catalogs-service';
import { createField, reorderFields, updateField } from './fields-service';
import {
  catalogNameSchema,
  createFieldSchema,
  createFunctionSchema,
  fieldOrderSchema,
  idParamSchema,
  updateFieldSchema,
  updateFunctionSchema,
} from './schemas';
import { createFunction, listDefinitions, updateFunction } from './service';
import { registerFunctionEntities } from './entity';

const CATALOG_ITEM_SPEC: CodeListSpec = { table: 'function_catalog_items', entity: 'catalogItem', uniqueScope: ['catalog_id'] };
const listQuerySchema = z.object({ includeInactive: z.enum(['true', 'false']).optional() });
const adminOnly = [requireAuth(), requireAdmin];

/**
 * Định nghĩa chức năng động. Mount ở gốc `/api` vì gồm nhiều tiền tố
 * (`/functions`, `/fields`, `/catalogs`, `/catalog-items`). Đọc: mọi người dùng đăng nhập; ghi: ADMIN.
 * Xóa đi qua khung xóa an toàn (B05).
 */
export function createFunctionsRouter(): Router {
  registerFunctionEntities();
  const router = Router();

  router.get(
    '/functions',
    requireAuth(),
    validateQuery(listQuerySchema),
    asyncHandler(async (req, res) => {
      const includeInactive = (req.query as z.infer<typeof listQuerySchema>).includeInactive === 'true';
      if (includeInactive && currentUser(req).role !== 'ADMIN') throw forbidden();
      // Express tự gắn ETag theo nội dung và trả 304 khi If-None-Match khớp.
      res.json({ data: await listDefinitions({ includeInactive }) });
    }),
  );

  router.post('/functions', ...adminOnly, validateBody(createFunctionSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await createFunction(currentUser(req).id, req.body));
  }));

  router.patch('/functions/:id', ...adminOnly, validateParams(idParamSchema), validateBody(updateFunctionSchema), asyncHandler(async (req, res) => {
    res.json(await updateFunction(currentUser(req).id, Number(req.params.id), req.body));
  }));

  router.post('/functions/:id/fields', ...adminOnly, validateParams(idParamSchema), validateBody(createFieldSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await createField(currentUser(req).id, Number(req.params.id), req.body));
  }));

  router.put('/functions/:id/fields/order', ...adminOnly, validateParams(idParamSchema), validateBody(fieldOrderSchema), asyncHandler(async (req, res) => {
    res.json({ data: await reorderFields(currentUser(req).id, Number(req.params.id), req.body.fieldIds) });
  }));

  router.patch('/fields/:id', ...adminOnly, validateParams(idParamSchema), validateBody(updateFieldSchema), asyncHandler(async (req, res) => {
    res.json(await updateField(currentUser(req).id, Number(req.params.id), req.body));
  }));

  router.post('/functions/:id/catalogs', ...adminOnly, validateParams(idParamSchema), validateBody(catalogNameSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await createCatalog(currentUser(req).id, Number(req.params.id), req.body.name));
  }));

  router.patch('/catalogs/:id', ...adminOnly, validateParams(idParamSchema), validateBody(catalogNameSchema), asyncHandler(async (req, res) => {
    res.json(await renameCatalog(currentUser(req).id, Number(req.params.id), req.body.name));
  }));

  router.post('/catalogs/:id/items', ...adminOnly, validateParams(idParamSchema), validateBody(createItemSchema), asyncHandler(async (req, res) => {
    const catalogId = Number(req.params.id);
    await requireLiveCatalog(catalogId);
    const item = await createItem(CATALOG_ITEM_SPEC, currentUser(req).id, req.body, {
      scope: { catalog_id: catalogId },
      auditExtra: { catalogId },
    });
    res.status(201).json(item);
  }));

  router.patch('/catalog-items/:id', ...adminOnly, validateParams(idParamSchema), validateBody(updateItemSchema), asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const catalogId = await catalogIdOfItem(id);
    res.json(await updateItem(CATALOG_ITEM_SPEC, currentUser(req).id, id, req.body, {
      scope: { catalog_id: catalogId },
      auditExtra: { catalogId },
    }));
  }));

  return router;
}
