import { z } from 'zod';

const positiveInt = (label: string) =>
  z.number({ error: `${label} không hợp lệ` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);
const year = (label: string) =>
  z.number({ error: `${label} không hợp lệ` }).int(`${label} không hợp lệ`).min(2000, `${label} phải từ 2000`).max(2100, `${label} tối đa 2100`);

const decisionNo = z
  .string({ error: 'Số quyết định phải là chuỗi' })
  .trim()
  .max(100, 'Số quyết định quá dài (tối đa 100 ký tự)')
  .nullable()
  .transform((v) => (v === null || v === '' ? null : v));

const idParam = (label: string) =>
  z.coerce.number({ error: `${label} không hợp lệ` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);

export const employeeParamsSchema = z.object({ id: idParam('id') });
export const entryParamsSchema = z.object({ id: idParam('id'), entryId: idParam('entryId') });

export const createEntrySchema = z.object({
  positionId: positiveInt('Chức vụ quy hoạch'),
  departmentId: positiveInt('Khoa/phòng quy hoạch'),
  termStartYear: year('Năm bắt đầu'),
  termEndYear: year('Năm kết thúc'),
  decisionNo: decisionNo.optional().default(null),
  libraryFileId: positiveInt('Tệp đính kèm').nullable().optional().default(null),
});
export type CreateEntryInput = z.infer<typeof createEntrySchema>;

export const updateEntrySchema = z.object({
  positionId: positiveInt('Chức vụ quy hoạch').optional(),
  departmentId: positiveInt('Khoa/phòng quy hoạch').optional(),
  termStartYear: year('Năm bắt đầu').optional(),
  termEndYear: year('Năm kết thúc').optional(),
  decisionNo: decisionNo.optional(),
  libraryFileId: positiveInt('Tệp đính kèm').nullable().optional(),
  version: z.number({ error: 'version là bắt buộc' }).int('version không hợp lệ').positive('version không hợp lệ'),
});
export type UpdateEntryInput = z.infer<typeof updateEntrySchema>;

export const listEntriesQuerySchema = z.object({
  positionId: idParam('positionId').optional(),
  departmentId: idParam('departmentId').optional(),
  unitId: idParam('unitId').optional(),
  q: z.string().trim().max(200).optional(),
  activeOnly: z.enum(['true', 'false', '1', '0']).optional(),
  page: z.unknown().optional(),
  pageSize: z.unknown().optional(),
});
export type ListEntriesQuery = z.infer<typeof listEntriesQuerySchema>;
