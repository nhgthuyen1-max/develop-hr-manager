import type { FunctionField } from '../../../api/functions';
import type { MapKey } from '../../../api/training';
import type { SelectOption } from '../../../components/ui/Select';

/** Một hàng ánh xạ: trường của lớp (khóa API) và loại trường đích chấp nhận (UI-SPEC 23.2). */
export const MAP_ROWS: ReadonlyArray<{ key: MapKey; label: string; type: 'text' | 'date' | 'number' }> = [
  { key: 'CLASS_NAME', label: 'Tên lớp', type: 'text' },
  { key: 'START_DATE', label: 'Ngày bắt đầu', type: 'date' },
  { key: 'END_DATE', label: 'Ngày kết thúc', type: 'date' },
  { key: 'END_YEAR', label: 'Năm của Ngày kết thúc', type: 'number' },
  { key: 'SCHOOL', label: 'Tên trường', type: 'text' },
];

/** Giá trị đang chọn theo từng khóa; chuỗi rỗng = không ánh xạ. */
export type MapDraft = Record<MapKey, string>;

export const NO_MAPPING_LABEL = 'Không ánh xạ';
const TAKEN_SUFFIX = ' (đã chọn ở dòng khác)';
const UNUSABLE_SUFFIX = ' (không còn dùng được)';

export const toDraft = (saved: Partial<Record<MapKey, string>>): MapDraft => ({
  CLASS_NAME: saved.CLASS_NAME ?? '',
  START_DATE: saved.START_DATE ?? '',
  END_DATE: saved.END_DATE ?? '',
  END_YEAR: saved.END_YEAR ?? '',
  SCHOOL: saved.SCHOOL ?? '',
});

export const isDraftChanged = (draft: MapDraft, saved: MapDraft): boolean => MAP_ROWS.some((row) => draft[row.key] !== saved[row.key]);

/** Thân PUT: đủ 5 khóa, `null` = bỏ ánh xạ. */
export const toPutBody = (draft: MapDraft): Record<MapKey, string | null> =>
  Object.fromEntries(MAP_ROWS.map((row) => [row.key, draft[row.key] === '' ? null : draft[row.key]])) as Record<MapKey, string | null>;

const fits = (field: FunctionField, type: 'text' | 'date' | 'number'): boolean =>
  field.type === type && (type !== 'number' || field.options.integer === true);

/**
 * Lựa chọn của ô "Trường đích" cho một hàng: "Không ánh xạ" + trường đích đúng kiểu (trừ trường mức);
 * trường đã chọn ở hàng khác bị `disabled`; giá trị đang chọn mà không còn hợp lệ vẫn hiện kèm chú thích.
 */
export function optionsFor(rowKey: MapKey, fields: readonly FunctionField[], levelFieldKey: string | null, draft: MapDraft): SelectOption[] {
  const row = MAP_ROWS.find((item) => item.key === rowKey);
  const takenElsewhere = new Set(MAP_ROWS.filter((item) => item.key !== rowKey).map((item) => draft[item.key]).filter(Boolean));
  const usable = fields.filter((field) => field.key !== levelFieldKey && row !== undefined && fits(field, row.type));
  const options: SelectOption[] = [{ value: '', label: NO_MAPPING_LABEL }];
  for (const field of usable) {
    const taken = takenElsewhere.has(field.key);
    options.push({ value: field.key, label: taken ? `${field.label}${TAKEN_SUFFIX}` : field.label, disabled: taken });
  }
  const current = draft[rowKey];
  if (current !== '' && !usable.some((field) => field.key === current)) options.push({ value: current, label: `${current}${UNUSABLE_SUFFIX}` });
  return options;
}
