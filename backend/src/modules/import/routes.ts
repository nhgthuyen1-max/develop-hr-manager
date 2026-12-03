import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../../config';
import { asyncHandler } from '../../lib/async-handler';
import { XLSX_MIME } from '../../lib/excel';
import { conflict, notFound } from '../../lib/errors';
import { requireAuth } from '../../middleware/auth';
import { validateParams } from '../../middleware/validate';
import { listDefinitions } from '../functions/service';
import { buildEmployeeColumns } from './columns-employee';
import { buildFunctionColumns } from './columns-function';
import { buildTemplate } from './template';

const functionParams = z.object({
  functionId: z.coerce.number({ error: 'functionId không hợp lệ' }).int('functionId không hợp lệ').positive('functionId không hợp lệ'),
});

/** Chỉ dùng ký tự an toàn cho tên tệp tải về. */
const safeFileName = (code: string): string => code.replace(/[^a-z0-9_-]/gi, '_');

/** Nhập dữ liệu từ Excel (`/api/imports`): hiện có biểu mẫu; kiểm tra/xác nhận thêm ở B16. */
export function createImportsRouter(config: Pick<AppConfig, 'importMaxRows'>): Router {
  const router = Router();
  router.use(requireAuth());

  const sendTemplate = (res: import('express').Response, fileName: string, buffer: Buffer): void => {
    res.attachment(fileName);
    res.set({ 'Content-Type': XLSX_MIME, 'Cache-Control': 'no-store' });
    res.send(buffer);
  };

  router.get('/templates/employees', asyncHandler(async (_req, res) => {
    const columns = await buildEmployeeColumns();
    sendTemplate(res, 'mau-nhap-nhan-su.xlsx', await buildTemplate({ target: 'employees', columns, maxRows: config.importMaxRows }));
  }));

  router.get('/templates/functions/:functionId', validateParams(functionParams), asyncHandler(async (req, res) => {
    const { functionId } = req.params as unknown as z.infer<typeof functionParams>;
    const [definition] = await listDefinitions({ includeInactive: true, functionId });
    if (!definition) throw notFound('Không tìm thấy chức năng');
    if (!definition.isActive) {
      throw conflict(`Chức năng "${definition.name}" đang tắt nên không nhập được`, { functionId: 'Chức năng đang tắt' }, 'IMPORT_NOT_SUPPORTED');
    }
    const columns = buildFunctionColumns(definition);
    const buffer = await buildTemplate({ target: 'function', functionCode: definition.code, columns, maxRows: config.importMaxRows });
    sendTemplate(res, `mau-nhap-${safeFileName(definition.code)}.xlsx`, buffer);
  }));

  return router;
}
