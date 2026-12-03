import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/async-handler';
import { badRequest } from '../../lib/errors';
import { currentUser, requireAuth } from '../../middleware/auth';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { createRecord, functionIdOfRecord, getRecord, listRecords, updateRecord } from './service';

const positiveInt = (label: string) =>
  z.coerce.number({ error: `${label} không hợp lệ` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);
const dataSchema = z.record(z.string(), z.unknown(), { error: 'data phải là một đối tượng' });

const employeeParams = z.object({ id: positiveInt('id') });
const recordParams = z.object({ id: positiveInt('id'), recordId: positiveInt('recordId') });
const listQuery = z.object({ functionId: positiveInt('functionId') });
const createBody = z.object({
  functionId: z.number({ error: 'functionId không hợp lệ' }).int('functionId không hợp lệ').positive('functionId không hợp lệ'),
  data: dataSchema,
});
const updateBody = z.object({
  functionId: z.number({ error: 'functionId không hợp lệ' }).int().positive().optional(),
  data: dataSchema,
  version: z.number({ error: 'version là bắt buộc' }).int('version không hợp lệ').positive('version không hợp lệ'),
});

/** Bản ghi chức năng của một nhân sự; mount ở `/api/employees/:id/records`. Xóa qua khung xóa an toàn (entity `record`). */
export function createRecordsRouter(): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth());

  router.get('/', validateParams(employeeParams), validateQuery(listQuery), asyncHandler(async (req, res) => {
    const { functionId } = req.query as unknown as z.infer<typeof listQuery>;
    res.json(await listRecords(Number(req.params.id), functionId));
  }));

  router.post('/', validateParams(employeeParams), validateBody(createBody), asyncHandler(async (req, res) => {
    const { functionId, data } = req.body as z.infer<typeof createBody>;
    res.status(201).json(await createRecord(currentUser(req).id, Number(req.params.id), functionId, data));
  }));

  router.get('/:recordId', validateParams(recordParams), asyncHandler(async (req, res) => {
    res.json(await getRecord(Number(req.params.id), Number(req.params.recordId)));
  }));

  router.patch('/:recordId', validateParams(recordParams), validateBody(updateBody), asyncHandler(async (req, res) => {
    const employeeId = Number(req.params.id);
    const recordId = Number(req.params.recordId);
    const { functionId, data, version } = req.body as z.infer<typeof updateBody>;
    if (functionId !== undefined && functionId !== (await functionIdOfRecord(employeeId, recordId))) {
      throw badRequest('Không đổi được chức năng của bản ghi', { functionId: 'Không khớp chức năng của bản ghi' });
    }
    res.json(await updateRecord(currentUser(req).id, employeeId, recordId, data, version));
  }));

  return router;
}
