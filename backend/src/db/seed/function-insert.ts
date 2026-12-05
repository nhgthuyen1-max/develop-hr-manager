import type { Kysely } from 'kysely';
import { slugCatalogCode, uniqueCatalogCode, uniqueCatalogName } from '../../conversions/catalog-unify';
import { normalize } from '../../lib/normalize';
import type { Database } from '../schema';
import { FunctionSpec, itemOf } from './functions';

/**
 * `LEGACY`: danh mục riêng lưu ở `function_catalogs` (dùng trong migration `005_planning`, khi chưa có bảng danh mục thống nhất).
 * `UNIFIED`: danh mục tạo thẳng ở `lookup_catalogs`/`lookup_items` (`origin='FUNCTION'`), trường kiểu `lookup` — cài mới và seed.
 */
export type CatalogMode = 'LEGACY' | 'UNIFIED';

/** Tạo danh mục thống nhất cho một danh mục riêng của chức năng; trả mã danh mục. */
async function insertUnifiedCatalog(
  tx: Kysely<Database>, functionId: number, spec: FunctionSpec, catalog: FunctionSpec['catalogs'][number],
): Promise<string> {
  const existing = await tx.selectFrom('lookup_catalogs').select(['code', 'name', 'sort_order']).execute();
  const code = uniqueCatalogCode(slugCatalogCode(spec.code, catalog.name), new Set(existing.map((c) => c.code)));
  const name = uniqueCatalogName(catalog.name, spec.name, new Set(existing.map((c) => normalize(c.name))));
  const sortOrder = existing.reduce((max, c) => Math.max(max, c.sort_order), 0) + 10;
  await tx.insertInto('lookup_catalogs').values({
    code, name, sort_order: sortOrder, is_active: 1, is_system: 0, employee_column: null, description: null, origin: 'FUNCTION', origin_function_id: functionId,
  }).execute();
  await tx.insertInto('lookup_items')
    .values(catalog.items.map((item, index) => {
      const { code: itemCode, name: itemName } = itemOf(item);
      return { type: code, code: itemCode, name: itemName, sort_order: index + 1, search_text: normalize(`${itemCode} ${itemName}`) };
    }))
    .execute();
  return code;
}

/**
 * Tạo một chức năng (danh mục riêng + trường) từ định nghĩa mẫu trong `tx` đang mở.
 * Dùng chung cho seed cơ bản và migration `005_planning`.
 */
export async function insertFunctionSpec(tx: Kysely<Database>, spec: FunctionSpec, sortOrder: number, mode: CatalogMode = 'LEGACY'): Promise<number> {
  const fn = await tx.insertInto('functions')
    .values({ code: spec.code, name: spec.name, description: spec.description, sort_order: sortOrder })
    .returning('id').executeTakeFirstOrThrow();
  const catalogIds = new Map<string, number>();
  const lookupCodes = new Map<string, string>();
  for (const catalog of spec.catalogs) {
    if (mode === 'UNIFIED') {
      lookupCodes.set(catalog.name, await insertUnifiedCatalog(tx, fn.id, spec, catalog));
      continue;
    }
    const row = await tx.insertInto('function_catalogs').values({ function_id: fn.id, name: catalog.name }).returning('id').executeTakeFirstOrThrow();
    catalogIds.set(catalog.name, row.id);
    await tx.insertInto('function_catalog_items')
      .values(catalog.items.map((item, index) => ({ catalog_id: row.id, sort_order: index + 1, ...itemOf(item) })))
      .execute();
  }
  for (const [index, field] of spec.fields.entries()) {
    const unifiedCatalog = mode === 'UNIFIED' && field.catalog !== undefined;
    await tx.insertInto('function_fields')
      .values({
        function_id: fn.id,
        key: field.key,
        label: field.label,
        type: unifiedCatalog ? 'lookup' : field.type,
        required: field.required ? 1 : 0,
        sort_order: index + 1,
        filterable: field.filterable ? 1 : 0,
        show_in_list: (field.showInList ?? index < 4) ? 1 : 0,
        options: JSON.stringify({
          ...field.options,
          ...(field.catalog && !unifiedCatalog ? { catalogId: catalogIds.get(field.catalog) } : {}),
          ...(unifiedCatalog ? { lookupType: lookupCodes.get(field.catalog as string) } : {}),
          ...(field.lookup ? { lookupType: field.lookup } : {}),
        }),
      })
      .execute();
  }
  return fn.id;
}
