import { getDb } from '../../db/connection';
import { conflict } from '../../lib/errors';
import { TEXT_MAX_MULTILINE, TEXT_MAX_SINGLE_LINE } from '../functions/schemas';
import type { FunctionDefinition } from '../functions/service';
import type { ImportColumn } from './columns';
import { Choice } from './columns';
import { LOOKUP_TYPES } from '../lookups/types';

/** Mục danh mục chung đang hoạt động, chưa xóa — nguồn cho cột `lookup` (sheet "Danh mục" và tra mã). */
export interface LookupChoice {
  id: number;
  type: string;
  code: string;
  name: string;
}

const LOOKUP_LABELS = new Map<string, string>(LOOKUP_TYPES.map((t) => [t.type, t.label]));

/** Nạp mục dùng được của mọi loại mà trường `lookup` của chức năng trỏ tới. */
export async function loadLookupChoices(definition: FunctionDefinition): Promise<LookupChoice[]> {
  const types = [...new Set(definition.fields.filter((f) => f.type === 'lookup').map((f) => f.options.lookupType as string))];
  if (types.length === 0) return [];
  return getDb().selectFrom('lookup_items').select(['id', 'type', 'code', 'name'])
    .where('type', 'in', types).where('deleted_at', 'is', null).where('is_active', '=', 1)
    .orderBy('sort_order').orderBy('id').execute();
}

const staffCodeColumn: ImportColumn = {
  key: 'staffCode', label: 'Mã CBVC', kind: 'text', required: true, textFormat: true, maxLength: 20,
};

/** Cột biểu mẫu của một trường chức năng (không phải `file`/`lookup_attr`). */
export function columnOfField(
  definition: FunctionDefinition,
  field: FunctionDefinition['fields'][number],
  lookupChoices: readonly LookupChoice[],
): ImportColumn {
  const column: ImportColumn = { key: field.key, label: field.label, kind: field.type as ImportColumn['kind'], required: field.required };
  const { options } = field;
  if (field.type === 'text') {
    const hardLimit = options.multiline ? TEXT_MAX_MULTILINE : TEXT_MAX_SINGLE_LINE;
    column.maxLength = Math.min(options.maxLength ?? hardLimit, hardLimit);
    column.multiline = options.multiline === true;
  }
  if (field.type === 'number') {
    column.integer = options.integer === true;
    column.min = options.min;
    column.max = options.max;
  }
  if (field.type === 'catalog') {
    const catalog = definition.catalogs.find((c) => c.id === options.catalogId);
    column.catalogId = options.catalogId;
    column.catalogName = catalog?.name ?? field.label;
    column.choices = (catalog?.items ?? [])
      .filter((item) => item.isActive && !item.deleted)
      .map((item): Choice => ({ code: item.code, name: item.name }));
  }
  if (field.type === 'lookup') {
    const type = options.lookupType as string;
    column.lookupType = type;
    column.catalogName = LOOKUP_LABELS.get(type) ?? field.label;
    column.choices = lookupChoices.filter((item) => item.type === type).map((item): Choice => ({ code: item.code, name: item.name }));
  }
  return column;
}

/**
 * Cột biểu mẫu của một chức năng: Mã CBVC + mọi trường chưa xóa có kiểu khác `file` và `lookup_attr` (chỉ đọc), theo `sort_order`.
 * 409 nếu có trường `file` bắt buộc hoặc không còn trường nhập được (bản ghi nhập sẽ luôn thiếu tệp/không có dữ liệu).
 */
export function buildFunctionColumns(definition: FunctionDefinition, lookupChoices: readonly LookupChoice[] = []): ImportColumn[] {
  const requiredFile = definition.fields.find((f) => f.type === 'file' && f.required);
  if (requiredFile) {
    throw conflict(
      `Chức năng "${definition.name}" có trường tệp bắt buộc ("${requiredFile.label}") nên không nhập được từ Excel`,
      { functionId: `Trường tệp bắt buộc: ${requiredFile.label}` },
      'IMPORT_NOT_SUPPORTED',
    );
  }
  const importable = definition.fields.filter((f) => f.type !== 'file' && f.type !== 'lookup_attr');
  if (importable.length === 0) {
    throw conflict(
      `Chức năng "${definition.name}" không có trường nào nhập được từ Excel`,
      { functionId: 'Không có trường nhập được' },
      'IMPORT_NOT_SUPPORTED',
    );
  }
  const columns = importable.map((field) => columnOfField(definition, field, lookupChoices));
  return [staffCodeColumn, ...columns];
}
