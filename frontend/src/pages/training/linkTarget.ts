import { useFunctions, type FunctionDefinition, type FunctionField } from '../../api/functions';
import { useLinkConfig, type LinkConfigRow, type MapKey } from '../../api/training';
import { isoToDisplay, isValidDateIso } from '../../utils/date';
import { buildZod, type RecordFormValues } from '../../features/dynamic/buildZod';

/** Nơi nhận của một loại hình, đủ để dựng khối "Thông tin văn bằng/chứng chỉ" (UI-SPEC 22.4.2). */
export type LinkTargetState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; retry: () => void }
  /** Loại hình không liên kết sang hồ sơ (không có dòng cấu hình). */
  | { kind: 'none' }
  | { kind: 'no-target'; row: LinkConfigRow }
  | { kind: 'ready'; row: LinkConfigRow; definition: FunctionDefinition; fields: FunctionField[]; mapped: Map<string, MapKey> };

/** Thông tin lớp có thể tự điền sang trường văn bằng (ánh xạ G5). */
export interface CourseSources {
  className: string;
  startDate: string;
  endDate: string;
  schoolName: string;
}

export const MAP_SOURCE_LABEL: Record<MapKey, string> = {
  SCHOOL: 'Tên trường',
  END_DATE: 'Ngày kết thúc',
  END_YEAR: 'Ngày kết thúc',
  START_DATE: 'Ngày bắt đầu',
  CLASS_NAME: 'Tên lớp',
};

/** Giá trị nguồn của lớp (chuỗi rỗng = chưa có); `END_YEAR` lấy năm của ngày kết thúc. */
export function sourceText(key: MapKey, course: CourseSources): string {
  switch (key) {
    case 'SCHOOL':
      return course.schoolName.trim();
    case 'CLASS_NAME':
      return course.className.trim();
    case 'START_DATE':
      return isValidDateIso(course.startDate) ? course.startDate : '';
    case 'END_DATE':
      return isValidDateIso(course.endDate) ? course.endDate : '';
    case 'END_YEAR':
      return isValidDateIso(course.endDate) ? course.endDate.slice(0, 4) : '';
  }
}

/** Giá trị đang tự điền, dạng hiển thị (ngày dd/MM/yyyy). */
export function sourceDisplay(key: MapKey, course: CourseSources): string {
  const text = sourceText(key, course);
  return key === 'END_DATE' || key === 'START_DATE' ? isoToDisplay(text) : text;
}

/** Các trường đích hiện ở form lớp: trừ Tệp và `lookup_attr`, trường mức đứng đầu, còn lại theo thứ tự trong chức năng. */
export function linkFieldList(definition: FunctionDefinition, levelFieldKey: string): FunctionField[] {
  const shown = definition.fields.filter((field) => field.type !== 'file' && field.type !== 'lookup_attr');
  const ordered = [...shown].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  return [...ordered.filter((field) => field.key === levelFieldKey), ...ordered.filter((field) => field.key !== levelFieldKey)];
}

export const hasFileField = (definition: FunctionDefinition): boolean => definition.fields.some((field) => field.type === 'file');

/** Trường đích → khóa nguồn (đảo `fieldMap`). */
export function mappedFields(fieldMap: LinkConfigRow['fieldMap']): Map<string, MapKey> {
  return new Map((Object.entries(fieldMap) as [MapKey, string][]).map(([key, fieldKey]) => [fieldKey, key]));
}

/** Trường được lớp tự điền lúc này (nguồn đã có giá trị): hiện dòng chỉ đọc, không nhập, không gửi `linkData`. */
export function isAutoFilled(field: FunctionField, mapped: Map<string, MapKey>, course: CourseSources): boolean {
  const source = mapped.get(field.key);
  return source !== undefined && sourceText(source, course) !== '';
}

/** Khóa → lỗi của khối văn bằng. Lớp chưa hoàn thành: không trường nào bắt buộc; trường tự điền không kiểm tra ở client. */
export function validateLinkValues(
  fields: FunctionField[],
  mapped: Map<string, MapKey>,
  course: CourseSources,
  completed: boolean,
  values: RecordFormValues,
): Record<string, string> {
  const checked = fields
    .filter((field) => !isAutoFilled(field, mapped, course))
    .map((field) => ({ ...field, required: completed && field.required }));
  const result = buildZod(checked).safeParse(Object.fromEntries(checked.map((field) => [field.key, values[field.key]])));
  const errors: Record<string, string> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = String(issue.path[0]);
      if (!(key in errors)) errors[key] = issue.message;
    }
  }
  return errors;
}

/** Hook dựng `LinkTargetState` từ `GET /training/link-config` và `GET /functions`. */
export function useLinkTarget(typeCode: string | null): LinkTargetState {
  const config = useLinkConfig();
  const functions = useFunctions();
  if (typeCode === null) return { kind: 'idle' };
  if (config.isError) return { kind: 'error', retry: () => void config.refetch() };
  if (config.isPending) return { kind: 'loading' };
  const row = config.data.find((candidate) => candidate.typeCode === typeCode);
  if (!row) return { kind: 'none' };
  if (row.status !== 'OK' || !row.target) return { kind: 'no-target', row };
  if (functions.isError) return { kind: 'error', retry: () => void functions.refetch() };
  if (functions.isPending) return { kind: 'loading' };
  const definition = functions.data.find((candidate) => candidate.id === row.target?.functionId);
  if (!definition) return { kind: 'error', retry: () => void functions.refetch() };
  return { kind: 'ready', row, definition, fields: linkFieldList(definition, row.target.levelFieldKey), mapped: mappedFields(row.fieldMap) };
}
