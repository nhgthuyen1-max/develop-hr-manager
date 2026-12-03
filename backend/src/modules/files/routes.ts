import fs from 'node:fs';
import { Response, Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../../config';
import { getDb } from '../../db/connection';
import { asyncHandler } from '../../lib/async-handler';
import { notFound } from '../../lib/errors';
import {
  FileRecord,
  insertFileRow,
  removeStoredFile,
  singleFileUpload,
  storedPath,
  validateUpload,
  writeStoredFile,
} from '../../lib/files';
import { currentUser, requireAuth } from '../../middleware/auth';
import { validateParams } from '../../middleware/validate';

const idParamSchema = z.object({
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').positive('id không hợp lệ'),
});

/** Gửi tệp đã lưu. `attachment` ép tải xuống (tên gốc UTF-8 trong Content-Disposition); `inline` cho ảnh. */
export function sendStoredFile(
  res: Response,
  config: Pick<AppConfig, 'uploadsDir'>,
  file: FileRecord,
  disposition: 'attachment' | 'inline',
): void {
  const absolute = storedPath(config, file.kind, file.uuid);
  if (!fs.existsSync(absolute)) throw notFound('Tệp không còn trên máy chủ');
  if (disposition === 'attachment') res.attachment(file.original_name); // RFC 6266: filename + filename*=UTF-8''
  res.set({ 'Content-Type': file.mime, 'Cache-Control': 'private, no-cache' });
  res.sendFile(absolute);
}

/** Tải lên tệp đính kèm (trường `file` của bản ghi chức năng) và tải xuống theo id. */
export function createFilesRouter(config: AppConfig): Router {
  const router = Router();
  router.use(requireAuth());

  router.post(
    '/',
    singleFileUpload('ATTACHMENT'),
    asyncHandler(async (req, res) => {
      const upload = validateUpload(req.file, 'ATTACHMENT');
      const uuid = writeStoredFile(config, 'ATTACHMENT', (req.file as Express.Multer.File).buffer);
      try {
        const fileId = await insertFileRow(getDb(), upload, 'ATTACHMENT', uuid, currentUser(req).id);
        res.status(201).json({ fileId, originalName: upload.originalName, mime: upload.mime, size: upload.size });
      } catch (err) {
        removeStoredFile(config, 'ATTACHMENT', uuid);
        throw err;
      }
    }),
  );

  router.get(
    '/:id',
    validateParams(idParamSchema),
    asyncHandler(async (req, res) => {
      const file = await getDb()
        .selectFrom('files')
        .select(['id', 'uuid', 'original_name', 'mime', 'size', 'kind'])
        .where('id', '=', Number(req.params.id))
        .executeTakeFirst();
      if (!file) throw notFound('Không tìm thấy tệp');
      sendStoredFile(res, config, file, 'attachment');
    }),
  );
  return router;
}
