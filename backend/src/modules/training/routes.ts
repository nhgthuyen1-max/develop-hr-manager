import { Router } from 'express';
import { XLSX_MIME } from '../../lib/excel';
import { parsePagination } from '../../lib/pagination';
import { asyncHandler } from '../../lib/async-handler';
import { currentUser, requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { z } from 'zod';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { buildTrainingExport, trainingExportName } from './export';
import { CourseListQuery, courseListQuerySchema, listCourses } from './list-query';
import { getLinkConfig, putLinkConfig, putLinkConfigSchema } from './link-config';
import { createCourse, createCoursesBulk, getCourse, listEmployeeCourses, updateCourse } from './service';
import { bulkCourseSchema, createCourseSchema, updateCourseSchema } from './validation';

const idParams = z.object({
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});

/** `/api/training/*`: cấu hình liên kết Đào tạo → hồ sơ (đọc mọi vai trò, ghi ADMIN). */
export function createTrainingRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.get('/link-config', asyncHandler(async (_req, res) => {
    res.json({ data: await getLinkConfig() });
  }));

  router.put('/link-config/:typeCode', requireAdmin, validateBody(putLinkConfigSchema), asyncHandler(async (req, res) => {
    res.json(await putLinkConfig(currentUser(req).id, String(req.params.typeCode), req.body));
  }));

  return router;
}

/** `/api/training-courses`: thêm/sửa/xem lớp đào tạo (mọi vai trò; cổng ghi/CSRF do middleware chung). Xóa: xem `/api/delete-requests` (DT-B06). */
export function createTrainingCoursesRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.get('/', validateQuery(courseListQuerySchema), asyncHandler(async (req, res) => {
    const query = req.query as unknown as CourseListQuery;
    res.json(await listCourses(query, parsePagination(query)));
  }));

  router.get('/export', validateQuery(courseListQuerySchema), asyncHandler(async (req, res) => {
    const buffer = await buildTrainingExport(req.query as unknown as CourseListQuery);
    res.attachment(trainingExportName());
    res.set({ 'Content-Type': XLSX_MIME, 'Cache-Control': 'no-store' });
    res.send(buffer);
  }));

  router.post('/', validateBody(createCourseSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await createCourse(currentUser(req).id, req.body));
  }));

  router.post('/bulk', validateBody(bulkCourseSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await createCoursesBulk(currentUser(req).id, req.body));
  }));

  router.get('/:id', validateParams(idParams), asyncHandler(async (req, res) => {
    res.json(await getCourse(Number(req.params.id)));
  }));

  router.patch('/:id', validateParams(idParams), validateBody(updateCourseSchema), asyncHandler(async (req, res) => {
    res.json(await updateCourse(currentUser(req).id, Number(req.params.id), req.body));
  }));

  return router;
}

/** `/api/employees/:id/training-courses`: lớp đào tạo của một nhân sự. */
export function createEmployeeTrainingRouter(): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth());

  router.get('/', validateParams(idParams), asyncHandler(async (req, res) => {
    res.json(await listEmployeeCourses(Number(req.params.id)));
  }));

  return router;
}
