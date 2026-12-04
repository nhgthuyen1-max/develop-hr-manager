import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/async-handler';
import { parsePagination } from '../../lib/pagination';
import { requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateQuery } from '../../middleware/validate';
import { isRealDate, listAudit } from './service';

const dateParam = z.string().refine(isRealDate, 'Ngày phải có dạng YYYY-MM-DD hợp lệ');
const idParam = z.coerce.number().int().positive('id không hợp lệ');

const auditQuerySchema = z.object({
  entity: z.string().trim().min(1).optional(),
  action: z
    .enum(['CREATE', 'UPDATE', 'DELETE', 'RESTORE', 'LOGIN_FAILED', 'BACKUP', 'IMPORT', 'IMPORT_ROLLBACK', 'PURGE'])
    .optional(),
  userId: idParam.optional(),
  employeeId: idParam.optional(),
  staffCode: z.string().trim().min(1).optional(),
  from: dateParam.optional(),
  to: dateParam.optional(),
  page: z.unknown().optional(),
  pageSize: z.unknown().optional(),
});

/** Chỉ có GET: nhật ký không sửa/xóa được qua API. */
export function createAuditRouter(): Router {
  const router = Router();
  router.use(requireAuth(), requireAdmin);
  router.get(
    '/',
    validateQuery(auditQuerySchema),
    asyncHandler(async (req, res) => {
      const query = req.query as z.infer<typeof auditQuerySchema>;
      res.json(await listAudit(query, parsePagination(query)));
    }),
  );
  return router;
}
