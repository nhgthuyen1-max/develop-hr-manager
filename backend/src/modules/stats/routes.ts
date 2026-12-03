import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/async-handler';
import { requireAuth } from '../../middleware/auth';
import { validateParams, validateQuery } from '../../middleware/validate';
import { getFunctionFieldStats, getSummary } from './service';

const positiveInt = (label: string) =>
  z.coerce.number({ error: `${label} không hợp lệ` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);
const unitQuery = z.object({ unitId: positiveInt('unitId').optional() });
const fieldParams = z.object({ fieldId: positiveInt('fieldId') });

/** Thống kê (US-14): mọi người dùng đăng nhập được xem. */
export function createStatsRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.get('/summary', validateQuery(unitQuery), asyncHandler(async (req, res) => {
    res.json(await getSummary((req.query as z.infer<typeof unitQuery>).unitId));
  }));

  router.get('/function-field/:fieldId', validateParams(fieldParams), validateQuery(unitQuery), asyncHandler(async (req, res) => {
    res.json(await getFunctionFieldStats(Number(req.params.fieldId), (req.query as z.infer<typeof unitQuery>).unitId));
  }));

  return router;
}
