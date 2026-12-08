import { getDb } from '../../db/connection';
import { notFound } from '../../lib/errors';
import type { DbRow } from '../../lib/soft-delete';
import { CATALOG_CODE_MAX, CATALOG_NAME_MAX } from './columns';
import type { ImportColumn } from './columns';
import { CATALOG_CODE_KEY } from './xlsx-reader';

export const CATALOG_NAME_KEY = 'name';

/** Hai cột duy nhất của biểu mẫu nhập biểu ghi danh mục; các trường khác để trống. */
export const CATALOG_COLUMNS: ImportColumn[] = [
  { key: CATALOG_CODE_KEY, label: 'Mã', kind: 'text', required: true, textFormat: true, maxLength: CATALOG_CODE_MAX },
  { key: CATALOG_NAME_KEY, label: 'Tên', kind: 'text', required: true, maxLength: CATALOG_NAME_MAX },
];

/** Danh mục chưa xóa theo id (danh mục ẩn vẫn nhập được); không có → 404. */
export async function requireCatalogById(catalogId: number): Promise<DbRow> {
  const row = await getDb().selectFrom('lookup_catalogs').selectAll().where('id', '=', catalogId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!row) throw notFound('Không tìm thấy danh mục');
  return row as unknown as DbRow;
}
