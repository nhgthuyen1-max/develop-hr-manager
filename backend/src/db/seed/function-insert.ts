import type { Kysely } from 'kysely';
import type { Database } from '../schema';
import { FunctionSpec, itemOf } from './functions';

/**
 * Tạo một chức năng (danh mục riêng + trường) từ định nghĩa mẫu trong `tx` đang mở.
 * Dùng chung cho seed cơ bản và migration `005_planning`.
 */
export async function insertFunctionSpec(tx: Kysely<Database>, spec: FunctionSpec, sortOrder: number): Promise<number> {
  const fn = await tx.insertInto('functions')
    .values({ code: spec.code, name: spec.name, description: spec.description, sort_order: sortOrder })
    .returning('id').executeTakeFirstOrThrow();
  const catalogIds = new Map<string, number>();
  for (const catalog of spec.catalogs) {
    const row = await tx.insertInto('function_catalogs').values({ function_id: fn.id, name: catalog.name }).returning('id').executeTakeFirstOrThrow();
    catalogIds.set(catalog.name, row.id);
    await tx.insertInto('function_catalog_items')
      .values(catalog.items.map((item, index) => ({ catalog_id: row.id, sort_order: index + 1, ...itemOf(item) })))
      .execute();
  }
  for (const [index, field] of spec.fields.entries()) {
    await tx.insertInto('function_fields')
      .values({
        function_id: fn.id,
        key: field.key,
        label: field.label,
        type: field.type,
        required: field.required ? 1 : 0,
        sort_order: index + 1,
        filterable: field.filterable ? 1 : 0,
        show_in_list: (field.showInList ?? index < 4) ? 1 : 0,
        options: JSON.stringify({
          ...field.options,
          ...(field.catalog ? { catalogId: catalogIds.get(field.catalog) } : {}),
          ...(field.lookup ? { lookupType: field.lookup } : {}),
        }),
      })
      .execute();
  }
  return fn.id;
}
