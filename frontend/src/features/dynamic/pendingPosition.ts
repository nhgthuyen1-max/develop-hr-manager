import type { FunctionDefinition, FunctionField } from '../../api/functions';
import type { RecordDto } from '../../api/records';

const QTCT_CODE = 'qua_trinh_cong_tac';
const POSITION_KEY = 'chuc_vu';
const LEGACY_PREFIX = 'chuc_vu_ghi_cu';

/** Trường "Chức vụ" kiểu lookup POSITION của chức năng Quá trình công tác (sau chuyển đổi); `undefined` với chức năng khác. */
export const positionFieldOf = (definition: FunctionDefinition): FunctionField | undefined =>
  definition.code === QTCT_CODE ? definition.fields.find((field) => field.key === POSITION_KEY && field.type === 'lookup' && field.options.lookupType === 'POSITION') : undefined;

/** Trường "Chức vụ (ghi cũ)" (`chuc_vu_ghi_cu`, có thể có hậu tố `_2`…); chỉ có sau khi chuyển đổi. */
export const legacyFieldOf = (definition: FunctionDefinition): FunctionField | undefined =>
  definition.fields.find((field) => field.key.startsWith(LEGACY_PREFIX) && field.type === 'text');

/** Dòng chờ chuẩn hóa: chức năng có trường Chức vụ lookup và bản ghi chưa chọn chức vụ. */
export function isPendingPositionRecord(definition: FunctionDefinition, record: Pick<RecordDto, 'data'>): boolean {
  const field = positionFieldOf(definition);
  if (!field) return false;
  const value = record.data[field.key];
  return value === undefined || value === null || value === '';
}

export function legacyText(definition: FunctionDefinition, data: Record<string, unknown>): string {
  const field = legacyFieldOf(definition);
  const value = field ? data[field.key] : undefined;
  return typeof value === 'string' ? value.trim() : '';
}

export const countPendingPosition = (definition: FunctionDefinition, records: RecordDto[]): number =>
  records.filter((record) => isPendingPositionRecord(definition, record)).length;
