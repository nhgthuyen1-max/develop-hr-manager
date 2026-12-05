import { Router } from 'express';
import { asyncHandler } from '../../lib/async-handler';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams } from '../../middleware/validate';
import {
  createGroupInputSchema, defaultGroupInputSchema, deleteGroupInputSchema, groupParamsSchema, positionIdParamsSchema, updateGroupInputSchema,
  type CreateGroupInput, type DefaultGroupInput, type DeleteGroupInput, type UpdateGroupInput,
} from './schemas';
import { createGroup, deleteGroup, getCertSource, getMajorSource, getStandard, listStandards, saveDefaultGroup, updateGroup } from './service';

const positionId = (params: unknown): number => (params as { positionId: number }).positionId;
const groupId = (params: unknown): number => (params as { groupId: number }).groupId;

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

  router.get('/major-source', asyncHandler(async (_req, res) => {
    res.json(await getMajorSource());
  }));

  router.get('/:positionId', validateParams(positionIdParamsSchema), asyncHandler(async (req, res) => {
    res.json(await getStandard(positionId(req.params)));
  }));

  const saveDefault = asyncHandler(async (req, res) => {
    res.json(await saveDefaultGroup(currentUser(req).id, positionId(req.params), req.body as DefaultGroupInput));
  });
  router.put('/:positionId/groups/default', requireAdmin, validateParams(positionIdParamsSchema), validateBody(defaultGroupInputSchema), saveDefault);
  /** Bí danh của `/groups/default` (giữ cho client cũ, body mới). */
  router.put('/:positionId', requireAdmin, validateParams(positionIdParamsSchema), validateBody(defaultGroupInputSchema), saveDefault);

  router.post('/:positionId/groups', requireAdmin, validateParams(positionIdParamsSchema), validateBody(createGroupInputSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await createGroup(currentUser(req).id, positionId(req.params), req.body as CreateGroupInput));
  }));

  router.put('/:positionId/groups/:groupId', requireAdmin, validateParams(groupParamsSchema), validateBody(updateGroupInputSchema), asyncHandler(async (req, res) => {
    res.json(await updateGroup(currentUser(req).id, positionId(req.params), groupId(req.params), req.body as UpdateGroupInput));
  }));

  router.delete('/:positionId/groups/:groupId', requireAdmin, validateParams(groupParamsSchema), validateBody(deleteGroupInputSchema), asyncHandler(async (req, res) => {
    res.json(await deleteGroup(currentUser(req).id, positionId(req.params), groupId(req.params), req.body as DeleteGroupInput));
  }));

  return router;
}
