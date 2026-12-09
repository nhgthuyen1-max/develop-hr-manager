import { RequestHandler, Router } from 'express';
import multer from 'multer';
import type { Logger } from 'pino';
import { z } from 'zod';
import type { AppConfig } from '../../config';
import { asyncHandler } from '../../lib/async-handler';
import { todayVN } from '../../lib/age';
import { XLSX_MIME } from '../../lib/excel';
import { badRequest, notFound } from '../../lib/errors';
import { parsePagination } from '../../lib/pagination';
import { currentUser, requireAuth } from '../../middleware/auth';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { isRealDate } from '../audit/service';
import { listDefinitions } from '../functions/service';
import { assertImportableFunction } from './function-importer';
import { requireAdmin } from '../../middleware/rbac';
import { requireCatalogById, CATALOG_COLUMNS } from './columns-catalog';
import { buildEmployeeColumns } from './columns-employee';
import { buildFunctionColumns, loadLookupChoices } from './columns-function';
import { loadTrainingDefinition } from './columns-training';
import {
  buildJobErrorFile, commitImport, getImportDetail, ImportDeps, listImports, requireVisibleJob, validateUpload,
} from './service';
import { buildTemplate } from './template';
import type { ImportTestHooks } from './types';
import { MB } from './xlsx-reader';

/** Ngày hiện tại theo giờ Việt Nam, dạng YYYYMMDD (hậu tố tên tệp biểu mẫu). */
const compactToday = (): string => todayVN().replaceAll('-', '');

const functionParams = z.object({
  functionId: z.coerce.number({ error: 'functionId không hợp lệ' }).int('functionId không hợp lệ').positive('functionId không hợp lệ'),
});

const catalogParams = z.object({
  catalogId: z.coerce.number({ error: 'catalogId không hợp lệ' }).int('catalogId không hợp lệ').positive('catalogId không hợp lệ'),
});

const trainingParams = z.object({
  typeCode: z.string().regex(/^[A-Za-z0-9_]{1,50}$/, 'Mã loại hình không hợp lệ'),
});

const jobParams = z.object({
  id: z.string().regex(/^[A-Za-z0-9-]{1,64}$/, 'Mã phiên nhập không hợp lệ'),
});

const validateBodySchema = z.object({
  target: z.enum(['employees', 'function', 'catalog', 'training'], { error: 'target phải là employees, function, catalog hoặc training' }),
  functionId: z.coerce.number({ error: 'functionId không hợp lệ' }).int('functionId không hợp lệ').positive('functionId không hợp lệ').optional(),
  catalogId: z.coerce.number({ error: 'catalogId không hợp lệ' }).int('catalogId không hợp lệ').positive('catalogId không hợp lệ').optional(),
  trainingType: z.string({ error: 'trainingType không hợp lệ' }).regex(/^[A-Za-z0-9_]{1,50}$/, 'trainingType không hợp lệ').optional(),
  mode: z.enum(['CREATE', 'UPDATE', 'UPSERT'], { error: 'mode phải là CREATE, UPDATE hoặc UPSERT' }).default('CREATE'),
  duplicatePolicy: z.enum(['SKIP', 'ALLOW'], { error: 'duplicatePolicy phải là SKIP hoặc ALLOW' }).default('SKIP'),
});

const dateParam = z.string().refine(isRealDate, 'Ngày phải có dạng YYYY-MM-DD hợp lệ');
const historyQuerySchema = z.object({
  userId: z.coerce.number().int().positive('userId không hợp lệ').optional(),
  target: z.enum(['employees', 'function', 'catalog', 'training']).optional(),
  status: z.enum(['VALIDATED', 'COMMITTING', 'COMMITTED', 'ROLLED_BACK', 'FAILED', 'RESTORE_FAILED', 'EXPIRED']).optional(),
  from: dateParam.optional(),
  to: dateParam.optional(),
  page: z.unknown().optional(),
  pageSize: z.unknown().optional(),
});

const detailQuerySchema = z.object({ page: z.unknown().optional(), pageSize: z.unknown().optional() });

/** Chỉ dùng ký tự an toàn cho tên tệp tải về. */
const safeFileName = (code: string): string => code.replace(/[^a-z0-9_-]/gi, '_');

/** Nhận tệp `.xlsx` (bộ nhớ, ≤ IMPORT_MAX_MB); lỗi multer → 400. */
function uploadMiddleware(config: Pick<AppConfig, 'importMaxMb'>): RequestHandler {
  const maxBytes = config.importMaxMb * MB;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 10 },
    defParamCharset: 'utf8', // tên tệp tiếng Việt
  }).single('file');
  return (req, res, next) => {
    upload(req, res, (err: unknown) => {
      if (!err) return next();
      const tooLarge = (err as { code?: string }).code === 'LIMIT_FILE_SIZE';
      const message = tooLarge ? `Tệp vượt quá ${config.importMaxMb} MB` : 'Tệp tải lên không hợp lệ';
      next(badRequest(message, { file: message }));
    });
  };
}

export interface ImportsRouterDeps {
  logger: Logger;
  /** Chỉ có hiệu lực khi `NODE_ENV=test`. */
  testHooks?: ImportTestHooks;
}

/** Nhập dữ liệu từ Excel (`/api/imports`): biểu mẫu, kiểm tra, xác nhận an toàn, tệp lỗi, lịch sử. */
export function createImportsRouter(config: AppConfig, routerDeps: ImportsRouterDeps): Router {
  const router = Router();
  router.use(requireAuth());
  const deps: ImportDeps = { config, logger: routerDeps.logger, testHooks: routerDeps.testHooks };

  const sendTemplate = (res: import('express').Response, fileName: string, buffer: Buffer): void => {
    res.attachment(fileName);
    res.set({ 'Content-Type': XLSX_MIME, 'Cache-Control': 'no-store' });
    res.send(buffer);
  };

  router.get('/templates/employees', asyncHandler(async (_req, res) => {
    const columns = await buildEmployeeColumns();
    sendTemplate(res, `mau-nhap-ho-so-${compactToday()}.xlsx`, await buildTemplate({ target: 'employees', columns, maxRows: config.importMaxRows }));
  }));

  router.get('/templates/functions/:functionId', validateParams(functionParams), asyncHandler(async (req, res) => {
    const { functionId } = req.params as unknown as z.infer<typeof functionParams>;
    const [definition] = await listDefinitions({ includeInactive: true, functionId });
    if (!definition) throw notFound('Không tìm thấy chức năng');
    assertImportableFunction(definition);
    const columns = buildFunctionColumns(definition, await loadLookupChoices(definition));
    const buffer = await buildTemplate({ target: 'function', functionCode: definition.code, columns, maxRows: config.importMaxRows });
    sendTemplate(res, `mau-nhap-${safeFileName(definition.code)}-${compactToday()}.xlsx`, buffer);
  }));

  router.get('/templates/catalogs/:catalogId', requireAdmin, validateParams(catalogParams), asyncHandler(async (req, res) => {
    const { catalogId } = req.params as unknown as z.infer<typeof catalogParams>;
    const catalog = await requireCatalogById(catalogId);
    const buffer = await buildTemplate({ target: 'catalog', catalogCode: catalog.code, columns: CATALOG_COLUMNS, maxRows: config.importMaxRows });
    sendTemplate(res, `mau-nhap-danh-muc-${safeFileName(catalog.code.toLowerCase())}-${compactToday()}.xlsx`, buffer);
  }));

  router.get('/templates/training/:typeCode', validateParams(trainingParams), asyncHandler(async (req, res) => {
    const { typeCode } = req.params as unknown as z.infer<typeof trainingParams>;
    const definition = await loadTrainingDefinition(typeCode);
    const buffer = await buildTemplate({
      target: 'training', trainingType: definition.type.code, definitionHash: definition.definitionHash, columns: definition.columns, maxRows: config.importMaxRows,
    });
    sendTemplate(res, `mau-nhap-dao-tao-${safeFileName(definition.type.code.toLowerCase())}-${compactToday()}.xlsx`, buffer);
  }));

  router.post(
    '/validate',
    uploadMiddleware(config),
    validateBody(validateBodySchema),
    asyncHandler(async (req, res) => {
      const user = currentUser(req);
      const params = req.body as z.infer<typeof validateBodySchema>;
      if (!req.file) throw badRequest('Thiếu tệp tải lên', { file: 'Hãy chọn tệp .xlsx' });
      res.json(await validateUpload({ actor: user, file: req.file, params }, deps));
    }),
  );

  router.get(
    '/',
    validateQuery(historyQuerySchema),
    asyncHandler(async (req, res) => {
      const query = req.query as z.infer<typeof historyQuerySchema>;
      res.json(await listImports(currentUser(req), query, parsePagination(query)));
    }),
  );

  router.get(
    '/:id',
    validateParams(jobParams),
    validateQuery(detailQuerySchema),
    asyncHandler(async (req, res) => {
      const viewer = currentUser(req);
      const job = await requireVisibleJob((req.params as z.infer<typeof jobParams>).id, viewer);
      res.json(await getImportDetail(config, job, viewer, parsePagination(req.query as z.infer<typeof detailQuerySchema>)));
    }),
  );

  router.get(
    '/:id/error-file',
    validateParams(jobParams),
    asyncHandler(async (req, res) => {
      const job = await requireVisibleJob((req.params as z.infer<typeof jobParams>).id, currentUser(req));
      sendTemplate(res, `loi-nhap-${job.uuid.slice(0, 8)}.xlsx`, await buildJobErrorFile(config, job));
    }),
  );

  router.post(
    '/:id/commit',
    validateParams(jobParams),
    asyncHandler(async (req, res) => {
      const user = currentUser(req);
      const outcome = await commitImport(
        (req.params as z.infer<typeof jobParams>).id,
        { id: user.id, fullName: user.fullName, role: user.role },
        deps,
      );
      res.json(outcome);
    }),
  );

  return router;
}
