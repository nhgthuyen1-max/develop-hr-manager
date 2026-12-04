import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../../config';
import { asyncHandler } from '../../lib/async-handler';
import { singleFileUpload } from '../../lib/files';
import { parsePagination } from '../../lib/pagination';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { sendStoredFile } from '../files/routes';
import { registerLibraryEntity } from './entity';
import { addLibraryFile, downloadName, getLibraryFile, listLibraryFiles, renameLibraryFile } from './service';

const idParamSchema = z.object({
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});

const listQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  page: z.unknown().optional(),
  pageSize: z.unknown().optional(),
});

const renameBodySchema = z.object({
  displayName: z.string({ error: 'Tên hiển thị phải là chuỗi' }).max(255, 'Tên quá dài (tối đa 255 ký tự)').nullable(),
  version: z.number({ error: 'version là bắt buộc' }).int('version không hợp lệ').positive('version không hợp lệ'),
});

/** `/api/library`: thư viện tệp dùng chung (tệp lưu ở `uploads/library`, tên UUID; client chỉ dùng id). */
export function createLibraryRouter(config: AppConfig): Router {
  registerLibraryEntity();
  const router = Router();
  router.use(requireAuth());

  router.get(
    '/',
    validateQuery(listQuerySchema),
    asyncHandler(async (req, res) => {
      const query = req.query as z.infer<typeof listQuerySchema>;
      res.json(await listLibraryFiles(query.q, parsePagination(query)));
    }),
  );

  router.post(
    '/',
    singleFileUpload('LIBRARY'),
    asyncHandler(async (req, res) => {
      const result = await addLibraryFile(config, req.file, currentUser(req).id);
      res.status(result.duplicate ? 200 : 201).json(result);
    }),
  );

  router.get(
    '/:id/download',
    validateParams(idParamSchema),
    asyncHandler(async (req, res) => {
      const row = await getLibraryFile(Number(req.params.id));
      sendStoredFile(res, config, { ...row, original_name: downloadName(row), kind: 'LIBRARY' }, 'attachment');
    }),
  );

  router.patch(
    '/:id',
    requireAdmin,
    validateParams(idParamSchema),
    validateBody(renameBodySchema),
    asyncHandler(async (req, res) => {
      const body = req.body as z.infer<typeof renameBodySchema>;
      res.json(await renameLibraryFile(Number(req.params.id), body.displayName, body.version, currentUser(req).id));
    }),
  );

  return router;
}
