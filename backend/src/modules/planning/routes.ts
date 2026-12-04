import { Router } from 'express';
import { getDb } from '../../db/connection';
import { asyncHandler } from '../../lib/async-handler';
import { requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';

/** `/api/planning/*`: hiện có trạng thái chuyển đổi dữ liệu (chỉ ADMIN). */
export function createPlanningRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.get('/conversions', requireAdmin, asyncHandler(async (_req, res) => {
    const rows = await getDb().selectFrom('data_conversions').selectAll().orderBy('name').execute();
    res.json({
      data: rows.map((r) => ({ name: r.name, status: r.status, details: JSON.parse(r.details) as Record<string, unknown>, createdAt: r.created_at, updatedAt: r.updated_at })),
    });
  }));

  return router;
}
