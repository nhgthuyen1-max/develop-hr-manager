import { z } from 'zod';
import { badRequest } from '../../lib/errors';
import type { Tx } from '../../lib/soft-delete';
import { isValidDate } from '../records/dynamic-validator';
import type { MapKey } from './link-target';

export const LOOKUP_TYPE_TRAINING = 'LOAI_HINH_DAO_TAO';
export const CLASS_NAME_MAX = 300;
export const SCHOOL_NAME_MAX = 300;
export const COST_MAX = 1_000_000_000_000;
const YEAR_MIN = 1950;
const YEAR_MAX = 2100;

/** Khóa lỗi trên API của từng nguồn dữ liệu ánh xạ (trường của lớp đào tạo). */
export const COURSE_KEY_OF_MAP_KEY: Record<MapKey, string> = {
  SCHOOL: 'schoolName', END_DATE: 'endDate', END_YEAR: 'endDate', START_DATE: 'startDate', CLASS_NAME: 'className',
};

const emptyToNull = <T extends string | number | null | undefined>(value: T): Exclude<T, ''> | null | undefined =>
  (value === undefined ? undefined : value === null || value === '' ? null : value) as Exclude<T, ''> | null | undefined;

const positiveInt = (label: string) =>
  z.number({ error: `${label} là bắt buộc` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);

const optionalText = (label: string, max: number) =>
  z.string({ error: `${label} phải là văn bản` }).trim().max(max, `${label} tối đa ${max} ký tự`).nullish().transform(emptyToNull);

const optionalDate = (label: string) =>
  z.string({ error: `${label} phải là ngày dạng YYYY-MM-DD` }).trim()
    .refine((v) => v === '' || (isValidDate(v) && Number(v.slice(0, 4)) >= YEAR_MIN && Number(v.slice(0, 4)) <= YEAR_MAX),
      `${label} phải là ngày hợp lệ dạng YYYY-MM-DD (năm ${YEAR_MIN}–${YEAR_MAX})`)
    .nullish().transform(emptyToNull);

const optionalCost = z.number({ error: 'Chi phí phải là số' }).int('Chi phí phải là số nguyên').min(0, 'Chi phí không được âm')
  .max(COST_MAX, `Chi phí tối đa ${COST_MAX}`).nullish();

const className = z.string({ error: 'Tên lớp là bắt buộc' }).trim().min(1, 'Tên lớp là bắt buộc').max(CLASS_NAME_MAX, `Tên lớp tối đa ${CLASS_NAME_MAX} ký tự`);
const linkData = z.record(z.string(), z.unknown(), { error: 'linkData phải là một đối tượng' });

const courseShape = {
  startDate: optionalDate('Ngày bắt đầu'),
  endDate: optionalDate('Ngày kết thúc'),
  schoolName: optionalText('Tên trường/nơi đào tạo', SCHOOL_NAME_MAX),
  cost: optionalCost,
  dossierDate: optionalDate('Ngày làm hồ sơ cử đi học'),
  completed: z.boolean({ error: 'completed phải là true/false' }).optional(),
  linkData: linkData.optional(),
};

export const createCourseSchema = z.object({
  employeeId: positiveInt('employeeId'),
  typeItemId: positiveInt('typeItemId'),
  className,
  ...courseShape,
});

export const updateCourseSchema = z.object({
  employeeId: positiveInt('employeeId').optional(),
  typeItemId: positiveInt('typeItemId').optional(),
  className: className.optional(),
  ...courseShape,
  version: z.number({ error: 'version là bắt buộc' }).int('version không hợp lệ').positive('version không hợp lệ'),
});

export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;

/** Giá trị đầy đủ của một lớp (sau khi gộp PATCH vào dòng hiện có). */
export interface CourseValues {
  typeItemId: number;
  className: string;
  startDate: string | null;
  endDate: string | null;
  schoolName: string | null;
  cost: number | null;
  dossierDate: string | null;
  completed: boolean;
  linkData: Record<string, unknown>;
}

const isBlank = (value: unknown): boolean => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

/** Bỏ giá trị trống khỏi `linkData` (trống = không có), để so sánh "không đổi" ổn định. */
export function cleanLinkData(input: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input ?? {})) if (!isBlank(value)) out[key] = value;
  return out;
}

/** Ngày kết thúc phải sau hoặc bằng ngày bắt đầu (ISO so sánh chuỗi được). */
export function assertDateOrder(values: Pick<CourseValues, 'startDate' | 'endDate'>): void {
  if (values.startDate && values.endDate && values.endDate < values.startDate) {
    throw badRequest('Dữ liệu không hợp lệ', { endDate: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu' });
  }
}

export interface LookupTypeItem { id: number; code: string; name: string }

/** Loại hình phải là mục `LOAI_HINH_DAO_TAO` đang bật và chưa xóa. */
export async function requireTrainingType(tx: Tx, typeItemId: number): Promise<LookupTypeItem> {
  const row = await tx.selectFrom('lookup_items').select(['id', 'code', 'name'])
    .where('id', '=', typeItemId).where('type', '=', LOOKUP_TYPE_TRAINING).where('is_active', '=', 1).where('deleted_at', 'is', null).executeTakeFirst();
  if (!row) throw badRequest('Dữ liệu không hợp lệ', { typeItemId: 'Loại hình đào tạo không tồn tại, đang ẩn hoặc đã bị xóa' });
  return row;
}

/** Tên mục loại hình (kể cả mục đã ẩn) cho `search_text`/DTO của lớp cũ. */
export async function loadTrainingType(tx: Tx, typeItemId: number): Promise<LookupTypeItem> {
  return tx.selectFrom('lookup_items').select(['id', 'code', 'name']).where('id', '=', typeItemId).executeTakeFirstOrThrow();
}
