import { z } from 'zod';

const MAX_LOWER_YEARS = 40;
const MAX_NOTE = 500;

const itemId = (label: string) => z.number({ error: `${label} không hợp lệ` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);

const certGroup = z.array(itemId('Chứng chỉ'), { error: 'Danh sách chứng chỉ không hợp lệ' }).default([]);

export const positionIdParamsSchema = z.object({ positionId: z.coerce.number().int().positive() });

/** `.strict()` để trường cũ `certMode`/`certItemIds` bị từ chối thay vì bị bỏ qua âm thầm. */
export const standardInputSchema = z.object({
  minProItemId: itemId('Trình độ chuyên môn').nullable(),
  minPoliticalItemId: itemId('Lý luận chính trị').nullable(),
  /** Nhóm 1 "có ít nhất 1 trong các chứng chỉ"; rỗng = nhóm tắt. */
  certAnyItemIds: certGroup,
  /** Nhóm 2 "phải có đủ các chứng chỉ"; rỗng = nhóm tắt. */
  certAllItemIds: certGroup,
  requireLowerExperience: z.boolean({ error: 'requireLowerExperience phải là true/false' }),
  minLowerYears: z.number({ error: 'Số năm không hợp lệ' }).min(0, `Số năm từ 0 đến ${MAX_LOWER_YEARS}`).max(MAX_LOWER_YEARS, `Số năm từ 0 đến ${MAX_LOWER_YEARS}`),
  note: z.string().trim().max(MAX_NOTE, `Ghi chú tối đa ${MAX_NOTE} ký tự`).nullish().transform((v) => (v ? v : null)),
  /** Phiên bản đang sửa (0 = chưa khai báo); bỏ qua để ghi đè. */
  version: z.number().int().min(0).optional(),
}).strict();

export type StandardInput = z.infer<typeof standardInputSchema>;
