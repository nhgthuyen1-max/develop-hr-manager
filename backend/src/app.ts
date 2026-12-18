import fs from 'node:fs';
import path from 'node:path';
import express, { Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import type { AppConfig } from './config';
import { getSqlite } from './db/connection';
import { initWriteGate } from './lib/restore-marker';
import { getGate } from './lib/write-gate';
import { loadUser } from './middleware/auth';
import { requireCsrfHeader } from './middleware/csrf';
import { apiNotFound, createErrorHandler } from './middleware/errorHandler';
import { writeGate } from './middleware/write-gate';
import { createSessionMiddleware } from './middleware/session';
import { createAuditRouter } from './modules/audit/routes';
import { createDeleteRequestsRouter, createDeleteRouter } from './modules/delete-requests/routes';
import { createTrashRouter } from './modules/trash/routes';
import { createAppointmentRouter } from './modules/appointment/routes';
import { createLookupCatalogsRouter, createLookupFieldsRouter } from './modules/catalogs/routes';
import { createAuthRouter } from './modules/auth/routes';
import { createDepartmentsRouter } from './modules/departments/routes';
import { createEmployeesRouter } from './modules/employees/routes';
import { createFilesRouter } from './modules/files/routes';
import { createFunctionsRouter } from './modules/functions/routes';
import { createImportsRouter } from './modules/import/routes';
import type { ImportTestHooks } from './modules/import/types';
import { createLibraryRouter } from './modules/library/routes';
import { createMissingInfoRouter } from './modules/missing-info/routes';
import { createLookupsRouter } from './modules/lookups/routes';
import { createEmployeePlanningRouter, createPlanningEntriesRouter } from './modules/planning/entries-routes';
import { createPlanningRouter } from './modules/planning/routes';
import { createPositionStandardsRouter } from './modules/position-standards/routes';
import { createRecordsRouter } from './modules/records/routes';
import { createSystemRouter } from './modules/system/routes';
import { createStatsRouter } from './modules/stats/routes';
import { createEmployeeTrainingRouter, createTrainingCoursesRouter, createTrainingRouter } from './modules/training/routes';
import { createTrainingReportsRouter } from './modules/training-reports/routes';
import { createUnitsRouter } from './modules/units/routes';
import { createUsersRouter } from './modules/users/routes';

const APP_VERSION = '0.1.0';

/** `ok` nếu truy vấn thử chạy được; `error` khi DB đóng/hỏng (vd sau khôi phục thất bại). */
function databaseStatus(): 'ok' | 'error' {
  try {
    getSqlite().prepare('SELECT 1').get();
    return 'ok';
  } catch {
    return 'error';
  }
}

export interface AppDeps {
  config: AppConfig;
  logger: Logger;
  /** Móc kiểm thử cho phần nhập Excel (chỉ có hiệu lực khi `NODE_ENV=test`). */
  importTestHooks?: ImportTestHooks;
}

/** Tạo ứng dụng Express: /api/* + tệp tĩnh frontend (fallback index.html cho route SPA). */
export function createApp({ config, logger, importTestHooks }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false, hsts: false }));
  app.use(express.json({ limit: '1mb' }));

  initWriteGate(config); // có RESTORE_REQUIRED.json → RESTORE_FAILED ngay từ đầu

  const api = express.Router();
  api.use(writeGate); // trước session/CSRF: khi cổng đóng, request ghi bị chặn trước khi chạm DB
  api.use(requireCsrfHeader);
  api.use(createSessionMiddleware(config.sessionSecret));
  api.use(loadUser);
  api.get('/health', (_req, res) => {
    res.json({ status: 'ok', version: APP_VERSION, db: databaseStatus(), maintenance: getGate().state });
  });
  api.use('/auth', createAuthRouter());
  api.use('/users', createUsersRouter());
  api.use('/units', createUnitsRouter());
  api.use('/departments', createDepartmentsRouter());
  api.use('/lookup-catalogs', createLookupCatalogsRouter());
  api.use('/lookup-fields', createLookupFieldsRouter());
  api.use('/lookups', createLookupsRouter());
  api.use('/employees/:id/records', createRecordsRouter());
  api.use('/employees/:id/training-courses', createEmployeeTrainingRouter());
  api.use('/employees/:id/planning-entries', createEmployeePlanningRouter());
  api.use('/employees', createEmployeesRouter(config));
  api.use('/missing-info', createMissingInfoRouter());
  api.use('/files', createFilesRouter(config));
  api.use('/library', createLibraryRouter(config));
  api.use('/imports', createImportsRouter(config, { logger, testHooks: importTestHooks }));
  api.use(createFunctionsRouter());
  api.use('/stats', createStatsRouter());
  api.use('/system', createSystemRouter(config));
  api.use('/training', createTrainingRouter());
  api.use('/training-courses', createTrainingCoursesRouter());
  api.use('/training-reports', createTrainingReportsRouter());
  api.use('/planning', createPlanningRouter());
  api.use('/planning-entries', createPlanningEntriesRouter());
  api.use('/position-standards', createPositionStandardsRouter());
  api.use('/appointment', createAppointmentRouter());
  api.use('/audit', createAuditRouter());
  api.use('/delete-requests', createDeleteRequestsRouter());
  api.use('/trash', createTrashRouter(config, logger));
  api.use(createDeleteRouter());
  api.use(apiNotFound);
  app.use('/api', api);

  // Kiểm tra thư mục dist ở mỗi request để frontend build xong sau vẫn được phục vụ.
  const indexHtml = path.join(config.frontendDist, 'index.html');
  const staticFiles = express.static(config.frontendDist, { index: false });
  app.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || !fs.existsSync(indexHtml)) return next();
    staticFiles(req, res, (err) => {
      if (err) return next(err);
      res.sendFile(indexHtml);
    });
  });

  app.use(createErrorHandler(logger));
  return app;
}
