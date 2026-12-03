import { Router } from 'express';
import { asyncHandler } from '../../lib/async-handler';
import { parsePagination } from '../../lib/pagination';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import {
  createUserSchema,
  idParamSchema,
  listUsersQuerySchema,
  resetPasswordSchema,
  updateUserSchema,
} from './schemas';
import { createUser, listUsers, resetPassword, updateUser } from './service';

export function createUsersRouter(): Router {
  const router = Router();
  router.use(requireAuth(), requireAdmin);

  router.get(
    '/',
    validateQuery(listUsersQuerySchema),
    asyncHandler(async (req, res) => {
      const { q } = req.query as { q?: string };
      res.json(await listUsers(parsePagination(req.query as Record<string, unknown>), q));
    }),
  );

  router.post(
    '/',
    validateBody(createUserSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(await createUser(currentUser(req).id, req.body));
    }),
  );

  router.patch(
    '/:id',
    validateParams(idParamSchema),
    validateBody(updateUserSchema),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      res.json(await updateUser(currentUser(req).id, id, req.body));
    }),
  );

  router.post(
    '/:id/reset-password',
    validateParams(idParamSchema),
    validateBody(resetPasswordSchema),
    asyncHandler(async (req, res) => {
      res.json(await resetPassword(currentUser(req).id, Number(req.params.id), req.body.newPassword));
    }),
  );

  return router;
}
