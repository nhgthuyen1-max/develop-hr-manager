import { z } from 'zod';

const MAX_LOWER_YEARS = 40;
const MAX_NOTE = 500;
export const MAX_GROUP_NAME = 100;
export const MAX_MAJORS_PER_OPTION = 50;
export const MAX_PRO_OPTIONS = 2;

const itemId = (label: string) => z.number({ error: `${label} không hợp lệ` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);

const certGroup = z.array(itemId('Chứng chỉ'), { error: 'Danh sách chứng chỉ không hợp lệ' }).default([]);

export const positionIdParamsSchema = z.object({ positionId: z.coerce.number().int().positive() });
export const groupParamsSchema = z.object({ positionId: z.coerce.number().int().positive(), groupId: z.coerce.number().int().positive() });

/** Một phương án trình độ chuyên môn: trình độ tối thiểu + tập chuyên ngành (rỗng = không yêu cầu). */
const proOptionSchema = z.object({
  minItemId: itemId('Trình độ chuyên môn'),
  majorItemIds: z.array(itemId('Chuyên ngành'), { error: 'Danh sách chuyên ngành không hợp lệ' })
    .max(MAX_MAJORS_PER_OPTION, `Tối đa ${MAX_MAJORS_PER_OPTION} chuyên ngành`).default([]),
}).strict();

/**
 * Tiêu chí của 1 nhóm. `.strict()` ở các schema ngoài để trường cũ (`minProItemId`, `certMode`, `certItemIds`) bị từ chối
 * thay vì bị bỏ qua âm thầm.
 */
const criteriaShape = {
  /** 0–2 phương án trình độ thay thế nhau (chỉ cần đạt 1). */
  proOptions: z.array(proOptionSchema, { error: 'proOptions phải là danh sách' }).max(MAX_PRO_OPTIONS, `Tối đa ${MAX_PRO_OPTIONS} phương án trình độ`),
  minPoliticalItemId: itemId('Lý luận chính trị').nullable(),
  /** Nhóm 1 "có ít nhất 1 trong các chứng chỉ"; rỗng = nhóm tắt. */
  certAnyItemIds: certGroup,
  /** Nhóm 2 "phải có đủ các chứng chỉ"; rỗng = nhóm tắt. */
  certAllItemIds: certGroup,
  requireLowerExperience: z.boolean({ error: 'requireLowerExperience phải là true/false' }),
  minLowerYears: z.number({ error: 'Số năm không hợp lệ' }).min(0, `Số năm từ 0 đến ${MAX_LOWER_YEARS}`).max(MAX_LOWER_YEARS, `Số năm từ 0 đến ${MAX_LOWER_YEARS}`),
  note: z.string().trim().max(MAX_NOTE, `Ghi chú tối đa ${MAX_NOTE} ký tự`).nullish().transform((v) => (v ? v : null)),
};

const versionField = z.number().int().min(0).optional();

const groupName = z.string({ error: 'Tên nhóm là bắt buộc' }).trim().min(1, 'Tên nhóm là bắt buộc').max(MAX_GROUP_NAME, `Tên nhóm tối đa ${MAX_GROUP_NAME} ký tự`);
const departmentIds = z.array(itemId('Khoa/phòng'), { error: 'Danh sách khoa/phòng không hợp lệ' }).min(1, 'Chọn ít nhất 1 khoa/phòng').max(500, 'Tối đa 500 khoa/phòng cho một nhóm');

/** Nhóm mặc định (PUT /groups/default và bí danh PUT /:positionId): tiêu chí + version (0 hoặc bỏ trống khi chưa có). */
export const defaultGroupInputSchema = z.object({ ...criteriaShape, version: versionField }).strict();
/** Tạo nhóm tự đặt. */
export const createGroupInputSchema = z.object({ name: groupName, departmentIds, ...criteriaShape }).strict();
/** Sửa nhóm tự đặt; `version` bỏ trống để ghi đè. */
export const updateGroupInputSchema = z.object({ name: groupName, departmentIds, ...criteriaShape, version: versionField }).strict();
/** Xóa nhóm tự đặt: bắt buộc kèm version. */
export const deleteGroupInputSchema = z.object({ version: z.number({ error: 'version là bắt buộc' }).int().min(0) }).strict();

export type DefaultGroupInput = z.infer<typeof defaultGroupInputSchema>;
export type CreateGroupInput = z.infer<typeof createGroupInputSchema>;
export type UpdateGroupInput = z.infer<typeof updateGroupInputSchema>;
export type DeleteGroupInput = z.infer<typeof deleteGroupInputSchema>;
export type ProOptionInput = z.infer<typeof proOptionSchema>;
