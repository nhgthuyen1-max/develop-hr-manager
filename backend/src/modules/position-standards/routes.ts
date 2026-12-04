import { Router } from 'express';
import { asyncHandler } from '../../lib/async-handler';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams } from '../../middleware/validate';
import { positionIdParamsSchema, standardInputSchema, type StandardInput } from './schemas';
import { getCertSource, getStandard, listStandards, saveStandard } from './service';

const positionId = (params: unknown): number => (params as { positionId: number }).positionId;

/** `/api/position-standards`: đọc mọi vai trò, ghi ADMIN. */
export function createPositionStandardsRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.get('/', asyncHandler(async (_req, res) => {
    res.json({ data: await listStandards() });
  }));

  router.get('/cert-source', asyncHandler(async (_req, res) => {
    res.json(await getCertSource());
  }));

  router.get('/:positionId', validateParams(positionIdParamsSchema), asyncHandler(async (req, res) => {
    res.json(await getStandard(positionId(req.params)));
  }));

  router.put('/:positionId', requireAdmin, validateParams(positionIdParamsSchema), validateBody(standardInputSchema), asyncHandler(async (req, res) => {
    res.json(await saveStandard(currentUser(req).id, positionId(req.params), req.body as StandardInput));
  }));

  return router;
}
