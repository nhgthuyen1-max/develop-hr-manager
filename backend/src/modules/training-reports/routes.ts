import { Router } from 'express';
import { asyncHandler } from '../../lib/async-handler';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateQuery } from '../../middleware/validate';
import { checkYear } from './check';
import { buildCheckExport, checkExportName } from './check-export';
import { classStatistics, classesQuerySchema, type ClassesQuery } from './classes';
import { buildClassesExport, classesExportName } from './classes-export';
import { getReportConfig, putReportConfig, putReportConfigSchema } from './config';
import { sendXlsx } from './export-common';
import { reportYearSchema } from './facts';

const yearOf = (req: { query: unknown }): number => (req.query as { year: number }).year;

/** `/api/training-reports/*`: báo cáo đào tạo (đọc mọi vai trò; cấu hình chỉ ADMIN ghi). */
export function createTrainingReportsRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.get('/config', asyncHandler(async (_req, res) => {
    res.json(await getReportConfig());
  }));

  router.put('/config', requireAdmin, validateBody(putReportConfigSchema), asyncHandler(async (req, res) => {
    res.json(await putReportConfig(currentUser(req).id, req.body));
  }));

  router.get('/check', validateQuery(reportYearSchema), asyncHandler(async (req, res) => {
    res.json(await checkYear(yearOf(req)));
  }));

  router.get('/check/export', validateQuery(reportYearSchema), asyncHandler(async (req, res) => {
    const result = await checkYear(yearOf(req));
    sendXlsx(res, checkExportName(result.year), await buildCheckExport(result, currentUser(req).fullName));
  }));

  router.get('/classes', validateQuery(classesQuerySchema), asyncHandler(async (req, res) => {
    res.json(await classStatistics(req.query as unknown as ClassesQuery));
  }));

  router.get('/classes/export', validateQuery(classesQuerySchema), asyncHandler(async (req, res) => {
    const result = await classStatistics(req.query as unknown as ClassesQuery);
    sendXlsx(res, classesExportName(result.year), await buildClassesExport(result, currentUser(req).fullName));
  }));

  return router;
}
