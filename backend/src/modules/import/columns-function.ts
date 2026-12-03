import { conflict } from '../../lib/errors';
import { TEXT_MAX_MULTILINE, TEXT_MAX_SINGLE_LINE } from '../functions/schemas';
import type { FunctionDefinition } from '../functions/service';
import type { ImportColumn } from './columns';
import { Choice } from './columns';

const staffCodeColumn: ImportColumn = {
  key: 'staffCode', label: 'Mã CBVC', kind: 'text', required: true, textFormat: true, maxLength: 20,
};

/**
 * Cột biểu mẫu của một chức năng: Mã CBVC + mọi trường chưa xóa có kiểu khác `file`, theo `sort_order`.
 * 409 nếu có trường `file` bắt buộc hoặc không còn trường nhập được (bản ghi nhập sẽ luôn thiếu tệp/không có dữ liệu).
 */
export function buildFunctionColumns(definition: FunctionDefinition): ImportColumn[] {
  const requiredFile = definition.fields.find((f) => f.type === 'file' && f.required);
  if (requiredFile) {
    throw conflict(
      `Chức năng "${definition.name}" có trường tệp bắt buộc ("${requiredFile.label}") nên không nhập được từ Excel`,
      { functionId: `Trường tệp bắt buộc: ${requiredFile.label}` },
      'IMPORT_NOT_SUPPORTED',
    );
  }
  const importable = definition.fields.filter((f) => f.type !== 'file');
  if (importable.length === 0) {
    throw conflict(
      `Chức năng "${definition.name}" không có trường nào nhập được từ Excel`,
      { functionId: 'Không có trường nhập được' },
      'IMPORT_NOT_SUPPORTED',
    );
  }
  const columns = importable.map((field): ImportColumn => {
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
    return column;
  });
  return [staffCodeColumn, ...columns];
}
