import { Router } from 'express';
import type { AppConfig } from '../../config';
import { getDb } from '../../db/connection';
import { audit } from '../../lib/audit';
import { asyncHandler } from '../../lib/async-handler';
import { notFound } from '../../lib/errors';
import { insertFileRow, removeStoredFile, singleFileUpload, validateUpload, writeStoredFile } from '../../lib/files';
import { currentUser } from '../../middleware/auth';
import { validateParams } from '../../middleware/validate';
import { sendStoredFile } from '../files/routes';
import { idParamSchema } from './schemas';

/** Ảnh đại diện: PUT thay ảnh (ảnh cũ bị xóa cả trên đĩa), GET trả ảnh. Không đổi `version` hồ sơ. */
export function registerPhotoRoutes(router: Router, config: AppConfig): void {
  router.put(
    '/:id/photo',
    validateParams(idParamSchema),
    singleFileUpload('PHOTO'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const actorId = currentUser(req).id;
      const upload = validateUpload(req.file, 'PHOTO');
      const exists = await getDb().selectFrom('employees').select('id').where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
      if (!exists) throw notFound('Không tìm thấy hồ sơ hoặc hồ sơ đã bị xóa');

      const uuid = writeStoredFile(config, 'PHOTO', (req.file as Express.Multer.File).buffer);
      let replaced: { uuid: string } | undefined;
      let fileId: number;
      try {
        ({ fileId, replaced } = await getDb()
          .transaction()
          .execute(async (tx) => {
            const employee = await tx.selectFrom('employees').select('photo_file_id').where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
            if (!employee) throw notFound('Không tìm thấy hồ sơ hoặc hồ sơ đã bị xóa');
            const newId = await insertFileRow(tx, upload, 'PHOTO', uuid, actorId);
            await tx.updateTable('employees').set({ photo_file_id: newId, updated_at: new Date().toISOString(), updated_by: actorId }).where('id', '=', id).execute();
            const old = employee.photo_file_id === null
              ? undefined
              : await tx.selectFrom('files').select('uuid').where('id', '=', employee.photo_file_id).executeTakeFirst();
            if (employee.photo_file_id !== null) await tx.deleteFrom('files').where('id', '=', employee.photo_file_id).execute();
            await audit(tx, {
              userId: actorId, action: 'UPDATE', entity: 'employee', entityId: id, employeeId: id,
              before: { photoFileId: employee.photo_file_id }, after: { photoFileId: newId },
            });
            return { fileId: newId, replaced: old };
          }));
      } catch (err) {
        removeStoredFile(config, 'PHOTO', uuid);
        throw err;
      }
      if (replaced) removeStoredFile(config, 'PHOTO', replaced.uuid);
      res.json({ photoFileId: fileId, photoUrl: `/api/employees/${id}/photo` });
    }),
  );

  router.get(
    '/:id/photo',
    validateParams(idParamSchema),
    asyncHandler(async (req, res) => {
      const photo = await getDb()
        .selectFrom('employees as e')
        .innerJoin('files as f', 'f.id', 'e.photo_file_id')
        .select(['f.id', 'f.uuid', 'f.original_name', 'f.mime', 'f.size', 'f.kind'])
        .where('e.id', '=', Number(req.params.id))
        .where('e.deleted_at', 'is', null)
        .executeTakeFirst();
      if (!photo) throw notFound('Hồ sơ chưa có ảnh đại diện');
      sendStoredFile(res, config, photo, 'inline');
    }),
  );
}
