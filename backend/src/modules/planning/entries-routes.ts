import { Router } from 'express';
import type { z } from 'zod';
import { asyncHandler } from '../../lib/async-handler';
import { parsePagination } from '../../lib/pagination';
import { currentUser, requireAuth } from '../../middleware/auth';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { registerPlanningEntryEntity } from './entity';
import { createEntry, listEmployeeEntries, listEntries, updateEntry } from './entries-service';
import {
  createEntrySchema, employeeParamsSchema, entryParamsSchema, listEntriesQuerySchema, updateEntrySchema,
  type CreateEntryInput, type ListEntriesQuery, type UpdateEntryInput,
} from './schemas';

type EmployeeParams = z.infer<typeof employeeParamsSchema>;
type EntryParams = z.infer<typeof entryParamsSchema>;

/** `/api/employees/:id/planning-entries`: quy hoạch của một nhân sự (tối đa 3). Xóa qua khung xóa an toàn (entity `planningEntry`, ADMIN). */
export function createEmployeePlanningRouter(): Router {
  registerPlanningEntryEntity();
  const router = Router({ mergeParams: true });
  router.use(requireAuth());

  router.get('/', validateParams(employeeParamsSchema), asyncHandler(async (req, res) => {
    res.json(await listEmployeeEntries((req.params as unknown as EmployeeParams).id));
  }));

  router.post('/', validateParams(employeeParamsSchema), validateBody(createEntrySchema), asyncHandler(async (req, res) => {
    res.status(201).json(await createEntry(currentUser(req).id, (req.params as unknown as EmployeeParams).id, req.body as CreateEntryInput));
  }));

  router.patch('/:entryId', validateParams(entryParamsSchema), validateBody(updateEntrySchema), asyncHandler(async (req, res) => {
    const params = req.params as unknown as EntryParams;
    res.json(await updateEntry(currentUser(req).id, params.id, params.entryId, req.body as UpdateEntryInput));
  }));

  return router;
}

/** `/api/planning-entries`: danh sách quy hoạch toàn đơn vị (đọc mọi vai trò). */
export function createPlanningEntriesRouter(): Router {
  registerPlanningEntryEntity();
  const router = Router();
  router.use(requireAuth());

  router.get('/', validateQuery(listEntriesQuerySchema), asyncHandler(async (req, res) => {
    const query = req.query as unknown as ListEntriesQuery;
    res.json(await listEntries(query, parsePagination(query)));
  }));

  return router;
}
