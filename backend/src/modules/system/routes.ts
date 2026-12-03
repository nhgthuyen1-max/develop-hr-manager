import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../../config';
import { asyncHandler } from '../../lib/async-handler';
import { badRequest, notFound } from '../../lib/errors';
import { findBackupPath, isValidBackupName } from '../../lib/backup';
import { requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateQuery } from '../../middleware/validate';
import { createManualBackup, listBackupsView } from './backup-service';
import { getSystemStatus } from './status';

const listQuery = z.object({
  kind: z.enum(['DAILY', 'MANUAL', 'PRE_IMPORT'], { error: 'kind phải là DAILY, MANUAL hoặc PRE_IMPORT' }).optional(),
});

/** `/api/system/*`: trạng thái cổng ghi (mọi người dùng đăng nhập) và sao lưu (chỉ ADMIN). */
export function createSystemRouter(config: AppConfig): Router {
  const router = Router();
  router.use(requireAuth());

  router.get('/status', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(getSystemStatus((req.user as NonNullable<typeof req.user>).role));
  });

  router.use(requireAdmin);

  router.get('/backups', validateQuery(listQuery), asyncHandler(async (req, res) => {
    const { kind } = req.query as z.infer<typeof listQuery>;
    res.json({ data: listBackupsView(config, kind) });
  }));

  router.post('/backups', asyncHandler(async (req, res) => {
    res.status(201).json(await createManualBackup(config, (req.user as NonNullable<typeof req.user>).id));
  }));

  router.get('/backups/:name/download', asyncHandler(async (req, res) => {
    const name = String(req.params.name);
    if (!isValidBackupName(name)) throw badRequest('Tên tệp sao lưu không hợp lệ', { name: 'Tên tệp sao lưu không hợp lệ' });
    const file = findBackupPath(config, name);
    if (!file) throw notFound('Không tìm thấy bản sao lưu');
    res.set('Cache-Control', 'no-store');
    res.download(file, name);
  }));

  return router;
}
