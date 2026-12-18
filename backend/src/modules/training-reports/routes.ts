import { Router } from 'express';
import { asyncHandler } from '../../lib/async-handler';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateQuery } from '../../middleware/validate';
import { bnvExportName, buildBnvExport } from './bnv-export';
import { assertExportable, bnvQuerySchema, effectiveDraft, bnvReport, type BnvQuery } from './bnv-service';
import { checkYear } from './check';
import { buildCheckExport, checkExportName } from './check-export';
import { classStatistics, classesQuerySchema, type ClassesQuery } from './classes';
import { buildClassesExport, classesExportName } from './classes-export';
import { getReportConfig, putReportConfig, putReportConfigSchema } from './config';
import { sendXlsx } from './export-common';
import { reportYearSchema } from './facts';
import { boiDuongList, chuyenMonList } from './lists';
import { boiDuongExportName, buildBoiDuongExport, buildChuyenMonExport, chuyenMonExportName } from './lists-export';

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

  router.get('/bnv', validateQuery(bnvQuerySchema), asyncHandler(async (req, res) => {
    res.json(await bnvReport(yearOf(req)));
  }));

  router.get('/bnv/export', validateQuery(bnvQuerySchema), asyncHandler(async (req, res) => {
    const result = await bnvReport(yearOf(req));
    const draft = effectiveDraft(result, (req.query as unknown as BnvQuery).draft === '1');
    assertExportable(result, draft);
    sendXlsx(res, bnvExportName(result.year, draft), await buildBnvExport(result, currentUser(req).fullName, draft));
  }));

  router.get('/classes', validateQuery(classesQuerySchema), asyncHandler(async (req, res) => {
    res.json(await classStatistics(req.query as unknown as ClassesQuery));
  }));

  router.get('/classes/export', validateQuery(classesQuerySchema), asyncHandler(async (req, res) => {
    const result = await classStatistics(req.query as unknown as ClassesQuery);
    sendXlsx(res, classesExportName(result.year), await buildClassesExport(result, currentUser(req).fullName));
  }));

  router.get('/lists/boi-duong', validateQuery(reportYearSchema), asyncHandler(async (req, res) => {
    res.json(await boiDuongList(yearOf(req)));
  }));

  router.get('/lists/boi-duong/export', validateQuery(reportYearSchema), asyncHandler(async (req, res) => {
    const list = await boiDuongList(yearOf(req));
    sendXlsx(res, boiDuongExportName(list.year), await buildBoiDuongExport(list, currentUser(req).fullName));
  }));

  router.get('/lists/chuyen-mon', validateQuery(reportYearSchema), asyncHandler(async (req, res) => {
    res.json(await chuyenMonList(yearOf(req)));
  }));

  router.get('/lists/chuyen-mon/export', validateQuery(reportYearSchema), asyncHandler(async (req, res) => {
    const list = await chuyenMonList(yearOf(req));
    sendXlsx(res, chuyenMonExportName(list.year), await buildChuyenMonExport(list, currentUser(req).fullName));
  }));

  return router;
}
