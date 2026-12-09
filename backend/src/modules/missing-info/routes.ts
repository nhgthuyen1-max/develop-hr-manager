import { Router } from 'express';
import { XLSX_MIME } from '../../lib/excel';
import { asyncHandler } from '../../lib/async-handler';
import { parsePagination } from '../../lib/pagination';
import { currentUser, requireAuth } from '../../middleware/auth';
import { validateQuery } from '../../middleware/validate';
import { buildMissingInfoExport, missingInfoExportName } from './export';
import { loadMissingFields } from './fields';
import { listMissingInfo, MissingInfoQuery, missingInfoQuerySchema } from './service';

/** Rà soát thông tin còn thiếu (DT-US1): chỉ đọc, mọi người dùng đăng nhập dùng được. */
export function createMissingInfoRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.get(
    '/fields',
    asyncHandler(async (_req, res) => {
      res.json((await loadMissingFields()).catalog);
    }),
  );

  router.get(
    '/',
    validateQuery(missingInfoQuerySchema),
    asyncHandler(async (req, res) => {
      const query = req.query as unknown as MissingInfoQuery;
      res.json(await listMissingInfo(query, parsePagination(query)));
    }),
  );

  router.get(
    '/export',
    validateQuery(missingInfoQuerySchema),
    asyncHandler(async (req, res) => {
      const buffer = await buildMissingInfoExport(req.query as unknown as MissingInfoQuery, currentUser(req).fullName);
      res.attachment(missingInfoExportName());
      res.set({ 'Content-Type': XLSX_MIME, 'Cache-Control': 'no-store' });
      res.send(buffer);
    }),
  );

  return router;
}
