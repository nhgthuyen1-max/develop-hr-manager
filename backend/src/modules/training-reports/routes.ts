import { Router } from 'express';
import { asyncHandler } from '../../lib/async-handler';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { getReportConfig, putReportConfig, putReportConfigSchema } from './config';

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

  return router;
}
