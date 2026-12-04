import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/async-handler';
import { requireAuth } from '../../middleware/auth';
import { validateQuery } from '../../middleware/validate';
import { reviewPlanning } from './loader';

const idQuery = (label: string) =>
  z.coerce.number({ error: `${label} là bắt buộc` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);
const flag = z.enum(['true', 'false', '1', '0']).optional().transform((v) => v === 'true' || v === '1');

export const reviewQuerySchema = z.object({
  positionId: idQuery('positionId'),
  departmentId: idQuery('departmentId'),
  includeExpired: flag,
  includeLeft: flag,
});
type ReviewQuery = z.infer<typeof reviewQuerySchema>;

/** `/api/appointment`: rà soát tiêu chuẩn quy hoạch (đọc mọi vai trò). */
export function createAppointmentRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.get('/review', validateQuery(reviewQuerySchema), asyncHandler(async (req, res) => {
    res.json(await reviewPlanning(req.query as unknown as ReviewQuery));
  }));

  return router;
}
