import { Router } from 'express';
import { sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { asyncHandler } from '../../lib/async-handler';
import {
  CodeListItem,
  createItem,
  createItemSchema,
  listFilterSchema,
  listItems,
  toItem,
  updateItem,
  updateItemSchema,
} from '../../lib/code-list';
import { badRequest } from '../../lib/errors';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { DEPARTMENT_SPEC } from './specs';

const unitIdSchema = z.coerce.number({ error: 'unitId không hợp lệ' }).int('unitId không hợp lệ').positive('unitId không hợp lệ');
const listQuerySchema = z.object({ ...listFilterSchema, unitId: unitIdSchema.optional() });
const createSchema = createItemSchema.extend({ unitId: z.number({ error: 'Đơn vị là bắt buộc' }).int('Đơn vị không hợp lệ').positive('Đơn vị không hợp lệ') });
const idParamSchema = z.object({
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});

type DepartmentItem = CodeListItem & { unitId: number };

async function withUnitIds(items: CodeListItem[]): Promise<DepartmentItem[]> {
  if (items.length === 0) return [];
  const { rows } = await sql<{ id: number; unit_id: number }>`
    SELECT id, unit_id FROM departments WHERE id IN (${sql.join(items.map((i) => i.id))})`.execute(getDb());
  const unitOf = new Map(rows.map((r) => [r.id, r.unit_id]));
  return items.map((item) => ({ ...item, unitId: unitOf.get(item.id) as number }));
}

async function assertUnitExists(unitId: number): Promise<void> {
  const unit = await getDb()
    .selectFrom('units')
    .select('id')
    .where('id', '=', unitId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  if (!unit) throw badRequest('Đơn vị không tồn tại hoặc đã bị xóa', { unitId: 'Đơn vị không tồn tại hoặc đã bị xóa' });
}

/** Khoa/phòng (thuộc đơn vị): đọc cho mọi người dùng đăng nhập, ghi chỉ ADMIN. */
export function createDepartmentsRouter(): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth(),
    validateQuery(listQuerySchema),
    asyncHandler(async (req, res) => {
      const query = req.query as z.infer<typeof listQuerySchema>;
      const rows = await listItems(DEPARTMENT_SPEC, {
        scope: query.unitId === undefined ? undefined : { unit_id: query.unitId },
        activeOnly: query.active === 'true',
        includeDeleted: query.includeDeleted === 'true',
      });
      const data = await withUnitIds(rows);
      res.json({ data, total: data.length });
    }),
  );

  router.post(
    '/',
    requireAuth(),
    requireAdmin,
    validateBody(createSchema),
    asyncHandler(async (req, res) => {
      const { unitId, ...input } = req.body as z.infer<typeof createSchema>;
      await assertUnitExists(unitId);
      const item = await createItem(DEPARTMENT_SPEC, currentUser(req).id, input, {
        scope: { unit_id: unitId },
        auditExtra: { unitId },
      });
      res.status(201).json({ ...item, unitId });
    }),
  );

  router.patch(
    '/:id',
    requireAuth(),
    requireAdmin,
    validateParams(idParamSchema),
    validateBody(updateItemSchema),
    asyncHandler(async (req, res) => {
      const item = await updateItem(DEPARTMENT_SPEC, currentUser(req).id, Number(req.params.id), req.body);
      res.json((await withUnitIds([item]))[0]);
    }),
  );
  return router;
}
