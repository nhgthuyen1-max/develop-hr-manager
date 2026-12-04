import { Router } from 'express';
import { getDb } from '../../db/connection';
import { asyncHandler } from '../../lib/async-handler';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import {
  catalogSourceSchema,
  experienceSourceSchema,
  getCriterionSource,
  listCriteriaSources,
  parseCriterion,
  setCatalogSource,
  setExperienceSource,
} from './criteria';

/** `/api/planning/*`: trạng thái chuyển đổi dữ liệu (ADMIN), nguồn tiêu chí (đọc mọi vai trò, ghi ADMIN). */
export function createPlanningRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.get('/conversions', requireAdmin, asyncHandler(async (_req, res) => {
    const rows = await getDb().selectFrom('data_conversions').selectAll().orderBy('name').execute();
    res.json({
      data: rows.map((r) => ({ name: r.name, status: r.status, details: JSON.parse(r.details) as Record<string, unknown>, createdAt: r.created_at, updatedAt: r.updated_at })),
    });
  }));

  router.get('/criteria-sources', asyncHandler(async (_req, res) => {
    res.json({ data: await listCriteriaSources() });
  }));

  router.get('/criteria-sources/:criterion', asyncHandler(async (req, res) => {
    res.json(await getCriterionSource(parseCriterion(String(req.params.criterion))));
  }));

  router.put(
    '/criteria-sources/:criterion',
    requireAdmin,
    (req, res, next) => {
      try {
        const criterion = parseCriterion(String(req.params.criterion));
        validateBody(criterion === 'EXPERIENCE' ? experienceSourceSchema : catalogSourceSchema)(req, res, next);
      } catch (err) {
        next(err);
      }
    },
    asyncHandler(async (req, res) => {
      const criterion = parseCriterion(String(req.params.criterion));
      const actorId = currentUser(req).id;
      res.json(criterion === 'EXPERIENCE' ? await setExperienceSource(actorId, req.body) : await setCatalogSource(actorId, criterion, req.body));
    }),
  );

  return router;
}
