import { createHash } from 'node:crypto';
import { getDb } from '../../db/connection';
import { AppError, conflict, notFound } from '../../lib/errors';
import type { Tx } from '../../lib/soft-delete';
import { listDefinitions } from '../functions/service';
import type { FunctionDefinition } from '../functions/service';
import { isLinkTypeCode, LINK_TYPE_NAMES, resolveTarget, effectiveFieldMap } from '../training/link-target';
import type { FieldMap, LinkTarget, LinkTypeCode } from '../training/link-target';
import { CLASS_NAME_MAX, COST_MAX, LOOKUP_TYPE_TRAINING, SCHOOL_NAME_MAX } from '../training/validation';
import { definitionHash } from './columns';
import type { ImportColumn } from './columns';
import { columnOfField, loadLookupChoices } from './columns-function';
import type { LookupChoice } from './columns-function';

/** Khóa cột cố định của biểu mẫu nhập lớp đào tạo (trùng khóa API của lớp). */
export const COURSE_KEYS = {
  staffCode: 'staffCode', className: 'className', startDate: 'startDate', endDate: 'endDate', schoolName: 'schoolName',
  cost: 'cost', dossierDate: 'dossierDate', completed: 'completed',
} as const;

export const COMPLETED_LABEL = 'Đã hoàn thành (C/K)';

const COURSE_COLUMNS: ImportColumn[] = [
  { key: COURSE_KEYS.staffCode, label: 'Mã CBVC', kind: 'text', required: true, textFormat: true, maxLength: 20 },
  { key: COURSE_KEYS.className, label: 'Tên lớp', kind: 'text', required: true, maxLength: CLASS_NAME_MAX },
  { key: COURSE_KEYS.startDate, label: 'Ngày bắt đầu', kind: 'date', required: false },
  { key: COURSE_KEYS.endDate, label: 'Ngày kết thúc', kind: 'date', required: false },
  { key: COURSE_KEYS.schoolName, label: 'Tên trường', kind: 'text', required: false, maxLength: SCHOOL_NAME_MAX },
  { key: COURSE_KEYS.cost, label: 'Kinh phí (VND)', kind: 'number', required: false, integer: true, min: 0, max: COST_MAX },
  { key: COURSE_KEYS.dossierDate, label: 'Ngày làm HS cử đi học', kind: 'date', required: false },
  { key: COURSE_KEYS.completed, label: COMPLETED_LABEL, kind: 'text', required: false, maxLength: 20 },
];

const FIXED_KEYS = new Set<string>(Object.values(COURSE_KEYS));

export interface TrainingTypeItem {
  id: number;
  code: string;
  name: string;
}

/** Một cột văn bằng: cột biểu mẫu + khóa trường đích tương ứng (khác nhau khi trùng khóa cột cố định). */
export interface FormColumn {
  column: ImportColumn;
  fieldKey: string;
}

/** Định nghĩa biểu mẫu nhập lớp của một loại hình tại thời điểm gọi. */
export interface TrainingDefinition {
  type: TrainingTypeItem;
  /** Mã loại hình có liên kết sang hồ sơ; null với loại không liên kết. */
  linkType: LinkTypeCode | null;
  target: LinkTarget | null;
  fieldMap: FieldMap;
  definition: FunctionDefinition | null;
  lookupChoices: LookupChoice[];
  formColumns: FormColumn[];
  columns: ImportColumn[];
  definitionHash: string;
}

/** Mục loại hình theo mã: 404 không có/đã xóa; 400 đang ẩn. */
export async function requireTrainingTypeByCode(code: string): Promise<TrainingTypeItem> {
  const row = await getDb().selectFrom('lookup_items').select(['id', 'code', 'name', 'is_active'])
    .where('type', '=', LOOKUP_TYPE_TRAINING).where('code', '=', code).where('deleted_at', 'is', null).executeTakeFirst();
  if (!row) throw notFound('Không tìm thấy loại hình đào tạo');
  if (row.is_active !== 1) throw new AppError(400, 'TRAINING_TYPE_INACTIVE', 'Loại hình đào tạo đang ẩn', { trainingType: `Loại hình "${row.name}" đang ẩn nên không nhập được` });
  return { id: row.id, code: row.code, name: row.name };
}

/** Cột văn bằng: mọi trường đích chưa xóa trừ Tệp/`lookup_attr` (gồm cả trường đang ánh xạ), trường mức đứng đầu. */
function buildFormColumns(definition: FunctionDefinition, target: LinkTarget, lookupChoices: readonly LookupChoice[]): FormColumn[] {
  const fields = definition.fields.filter((f) => f.type !== 'file' && f.type !== 'lookup_attr');
  const ordered = [...fields.filter((f) => f.id === target.levelFieldId), ...fields.filter((f) => f.id !== target.levelFieldId)];
  return ordered.map((field) => {
    const column = columnOfField(definition, field, lookupChoices);
    return { column: FIXED_KEYS.has(field.key) ? { ...column, key: `linkData.${field.key}` } : column, fieldKey: field.key };
  });
}

/** Băm: cột (cố định + văn bằng) và ánh xạ trường — đổi cấu hình thì biểu mẫu cũ bị từ chối. */
function hashOf(columns: readonly ImportColumn[], fieldMap: FieldMap, functionId: number | null): string {
  const map = Object.entries(fieldMap).sort(([a], [b]) => a.localeCompare(b));
  return createHash('sha256').update(JSON.stringify([definitionHash(columns), map, functionId])).digest('hex');
}

/** Nạp định nghĩa biểu mẫu: loại liên kết cần có nơi nhận (409 `TRAINING_LINK_UNAVAILABLE` nếu chưa cấu hình). */
export async function loadTrainingDefinition(typeCode: string): Promise<TrainingDefinition> {
  const type = await requireTrainingTypeByCode(typeCode);
  const base = { type, target: null, fieldMap: {}, definition: null, lookupChoices: [], formColumns: [] };
  if (!isLinkTypeCode(type.code)) {
    return { ...base, linkType: null, columns: COURSE_COLUMNS, definitionHash: hashOf(COURSE_COLUMNS, {}, null) };
  }
  const db = getDb() as unknown as Tx;
  const resolution = await resolveTarget(db, type.code);
  if (!resolution.target) {
    throw conflict(
      `Chưa cấu hình nơi nhận cho loại hình '${LINK_TYPE_NAMES[type.code]}' — báo quản trị viên (Quản trị › Nguồn dữ liệu tiêu chí). ${resolution.reason}`,
      undefined, 'TRAINING_LINK_UNAVAILABLE',
    );
  }
  const { target } = resolution;
  const fieldMap = (await effectiveFieldMap(db, type.code, target)).fieldMap;
  const [definition] = await listDefinitions({ includeInactive: true, functionId: target.functionId });
  if (!definition) throw notFound('Không tìm thấy chức năng đích của loại hình');
  const lookupChoices = await loadLookupChoices(definition);
  const formColumns = buildFormColumns(definition, target, lookupChoices);
  const columns = [...COURSE_COLUMNS, ...formColumns.map((f) => f.column)];
  return { type, linkType: type.code, target, fieldMap, definition, lookupChoices, formColumns, columns, definitionHash: hashOf(columns, fieldMap, target.functionId) };
}
