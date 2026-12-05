import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/async-handler';
import { AppError, forbidden } from '../../lib/errors';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { createField, reorderFields, updateField } from './fields-service';
import {
  createFieldSchema,
  createFunctionSchema,
  fieldOrderSchema,
  idParamSchema,
  updateFieldSchema,
  updateFunctionSchema,
} from './schemas';
import { createFunction, listDefinitions, updateFunction } from './service';
import { registerFunctionEntities } from './entity';

const listQuerySchema = z.object({ includeInactive: z.enum(['true', 'false']).optional() });
const adminOnly = [requireAuth(), requireAdmin];

/** Danh mục riêng của chức năng đã gộp vào Danh mục (DM-B06): các thao tác ghi trả 410, danh sách luôn rỗng. */
const catalogsMoved = (): never => {
  throw new AppError(410, 'CATALOGS_MOVED', 'Danh mục đã chuyển sang Quản trị › Danh mục');
};

/**
 * Định nghĩa chức năng động. Mount ở gốc `/api` vì gồm nhiều tiền tố
 * (`/functions`, `/fields`, và các đường dẫn danh mục riêng cũ trả 410). Đọc: mọi người dùng đăng nhập; ghi: ADMIN.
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

  router.get('/functions/:id/catalogs', requireAuth(), validateParams(idParamSchema), (_req, res) => {
    res.json([]);
  });
  for (const [method, path] of [
    ['post', '/functions/:id/catalogs'], ['patch', '/catalogs/:id'], ['delete', '/catalogs/:id'],
    ['post', '/catalogs/:id/items'], ['patch', '/catalog-items/:id'], ['delete', '/catalog-items/:id'],
  ] as const) {
    router[method](path, ...adminOnly, asyncHandler(async () => catalogsMoved()));
  }

  return router;
}
