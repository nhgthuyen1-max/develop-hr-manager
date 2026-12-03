import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../../config';
import { XLSX_MIME } from '../../lib/excel';
import { asyncHandler } from '../../lib/async-handler';
import { parsePagination } from '../../lib/pagination';
import { normalizeStaffCode } from '../../lib/staff-code';
import { currentUser, requireAuth } from '../../middleware/auth';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { buildEmployeeExport, exportFileName, ExportQuery, exportQuerySchema } from './export';
import { listEmployees, listEmployeesQuerySchema } from './list-query';
import { registerPhotoRoutes } from './photo';
import { createEmployeeSchema, idParamSchema, staffCodeParamSchema, updateEmployeeSchema } from './schemas';
import { createEmployee, getEmployeeByCode, getEmployeeDetail, updateEmployee } from './service';

/**
 * Hồ sơ thông tin chung. Mọi người dùng đăng nhập được xem/thêm/sửa; đổi Mã CBVC chỉ ADMIN
 * (kiểm tra trong service); xóa đi qua khung xóa an toàn của ADMIN (B05).
 */
export function createEmployeesRouter(config: AppConfig): Router {
  const router = Router();
  router.use(requireAuth());

  router.get(
    '/',
    validateQuery(listEmployeesQuerySchema),
    asyncHandler(async (req, res) => {
      const query = req.query as unknown as z.infer<typeof listEmployeesQuerySchema>;
      res.json(await listEmployees(query, parsePagination(query)));
    }),
  );

  router.get(
    '/export',
    validateQuery(exportQuerySchema),
    asyncHandler(async (req, res) => {
      const buffer = await buildEmployeeExport(req.query as unknown as ExportQuery);
      res.attachment(exportFileName());
      res.set({ 'Content-Type': XLSX_MIME, 'Cache-Control': 'no-store' });
      res.send(buffer);
    }),
  );

  router.get(
    '/by-code/:staffCode',
    validateParams(staffCodeParamSchema),
    asyncHandler(async (req, res) => {
      res.json(await getEmployeeByCode(normalizeStaffCode(req.params.staffCode)));
    }),
  );

  router.post(
    '/',
    validateBody(createEmployeeSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(await createEmployee(currentUser(req).id, req.body));
    }),
  );

  router.get(
    '/:id',
    validateParams(idParamSchema),
    asyncHandler(async (req, res) => {
      res.json(await getEmployeeDetail(Number(req.params.id)));
    }),
  );

  router.patch(
    '/:id',
    validateParams(idParamSchema),
    validateBody(updateEmployeeSchema),
    asyncHandler(async (req, res) => {
      res.json(await updateEmployee(currentUser(req), Number(req.params.id), req.body));
    }),
  );
  registerPhotoRoutes(router, config);
  return router;
}
