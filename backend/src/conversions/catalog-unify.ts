import { Kysely, sql } from 'kysely';
import type { ConversionStatus } from '../db/schema';
import { audit } from '../lib/audit';
import { normalize } from '../lib/normalize';
import type { Tx } from '../lib/soft-delete';
import { rebuildFieldIndex } from '../modules/records/indexer';

export const CATALOG_UNIFY_NAME = 'CATALOG_UNIFY_V1';

/** Mã danh mục: ^[A-Z][A-Z0-9_]{1,49}$ (PLAN-DANH-MUC K5). */
const CODE_MAX = 50;
const LIST_LIMIT = 200;
const RECORD_CHUNK = 500;

/** Bảng quy hoạch có cột lưu id mục danh mục riêng của chức năng; sao chép từ `<bảng>_old` qua `catalog_item_map`. */
const REMAPPED_TABLES: { table: string; columns: string; itemColumns: string[] }[] = [
  { table: 'criteria_item_ranks', columns: 'criterion, catalog_item_id, rank_value', itemColumns: ['catalog_item_id'] },
  {
    table: 'position_standard_groups',
    columns: 'id, position_id, is_default, name, sort_order, min_political_item_id, require_lower_experience, min_lower_years, note, version, updated_at, updated_by',
    itemColumns: ['min_political_item_id'],
  },
  { table: 'position_standard_pro_options', columns: 'group_id, slot, min_item_id', itemColumns: ['min_item_id'] },
  { table: 'position_standard_pro_majors', columns: 'group_id, slot, catalog_item_id', itemColumns: ['catalog_item_id'] },
  { table: 'position_standard_certs', columns: 'group_id, cert_group, catalog_item_id', itemColumns: ['catalog_item_id'] },
];

/** Bảng đã dựng lại/ghi trong chuyển đổi — chỉ kiểm tra `foreign_key_check` trên các bảng này. */
const CHECKED_TABLES = new Set([
  'lookup_items', 'lookup_catalogs', 'catalog_item_map', 'function_fields', ...REMAPPED_TABLES.map((t) => t.table),
]);

export interface RenamedCatalog { code: string; from: string; to: string }
export interface PlannedCatalog { code: string; name: string; functionCode: string; items: number }
export interface CaseDuplicate { catalog: string; codes: string[] }

export interface UnifyDetails {
  catalogs: number;
  items: number;
  fields: number;
  /** Số bản ghi chức năng có giá trị được đổi sang id mới. */
  records: number;
  /** Giá trị trỏ id mục không có trong danh mục của trường (giữ nguyên số cũ). */
  orphanValues: number;
  excludedTypeItemsMapped: number;
  renamedCatalogs: RenamedCatalog[];
  catalogList: PlannedCatalog[];
  caseDuplicateItemCodes: CaseDuplicate[];
}

export interface UnifyReport {
  /** `ALREADY`: đã chuyển trước đó; còn lại là trạng thái ghi vào `data_conversions`. */
  status: ConversionStatus | 'ALREADY';
  reason?: string;
  details?: UnifyDetails;
}

type Exec = Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const select = async <T = Row>(db: Exec, query: ReturnType<typeof sql>): Promise<T[]> => (await query.execute(db)).rows as T[];
const numberOf = async (db: Exec, query: ReturnType<typeof sql>): Promise<number> => Number((await select<{ n: number }>(db, query))[0].n);

// ---------- đặt mã và tên ----------

/** Mã từ "<mã chức năng> <tên danh mục>": bỏ dấu, in hoa, ký tự lạ → `_`, ≤ 50, đúng mẫu mã danh mục. */
export function slugCatalogCode(functionCode: string, catalogName: string): string {
  let slug = normalize(`${functionCode} ${catalogName}`).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, CODE_MAX);
  if (slug === '') slug = 'DM_MUC';
  if (/^[0-9]/.test(slug)) slug = `DM_${slug}`.slice(0, CODE_MAX);
  if (slug.length < 2) slug = `DM_${slug}`;
  return slug;
}

export function uniqueCatalogCode(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const suffix = `_${n}`;
    const candidate = `${base.slice(0, CODE_MAX - suffix.length).replace(/_+$/, '')}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Tên giữ nguyên nếu chưa trùng; trùng → "<tên> (<chức năng>)"; vẫn trùng → thêm " 2", " 3"… (P5). */
export function uniqueCatalogName(name: string, functionName: string, takenNames: ReadonlySet<string>): string {
  if (!takenNames.has(normalize(name))) return name;
  const base = `${name} (${functionName})`;
  if (!takenNames.has(normalize(base))) return base;
  for (let n = 2; ; n += 1) if (!takenNames.has(normalize(`${base} ${n}`))) return `${base} ${n}`;
}

// ---------- các bước ----------

interface OldCatalog {
  id: number; function_id: number; name: string; created_at: string; created_by: number | null;
  updated_at: string; updated_by: number | null; deleted_at: string | null; deleted_by: number | null;
  function_code: string; function_name: string;
}

/** Bước 4: mỗi danh mục riêng (kể cả đã xóa) → 1 danh mục `FUNCTION`; trả map `old catalog id → mã mới`. */
async function createCatalogs(tx: Exec, details: UnifyDetails): Promise<Map<number, string>> {
  const olds = await select<OldCatalog>(tx, sql`
    SELECT c.*, f.code AS function_code, f.name AS function_name
    FROM function_catalogs c JOIN functions f ON f.id = c.function_id ORDER BY c.id`);
  const existing = await select<{ code: string; name: string; sort_order: number }>(tx, sql`SELECT code, name, sort_order FROM lookup_catalogs`);
  const codes = new Set(existing.map((c) => c.code));
  const names = new Set(existing.map((c) => normalize(c.name)));
  let order = existing.reduce((max, c) => Math.max(max, c.sort_order), 0);
  const newCodes = new Map<number, string>();
  for (const old of olds) {
    const code = uniqueCatalogCode(slugCatalogCode(old.function_code, old.name), codes);
    const name = uniqueCatalogName(old.name, old.function_name, names);
    codes.add(code);
    names.add(normalize(name));
    order += 10;
    if (name !== old.name) details.renamedCatalogs.push({ code, from: old.name, to: name });
    await sql`
      INSERT INTO lookup_catalogs (code, name, sort_order, is_active, is_system, origin, origin_function_id, version,
        created_at, created_by, updated_at, updated_by, deleted_at, deleted_by)
      VALUES (${code}, ${name}, ${order}, 1, 0, 'FUNCTION', ${old.function_id}, 1,
        ${old.created_at}, ${old.created_by}, ${old.updated_at}, ${old.updated_by}, ${old.deleted_at}, ${old.deleted_by})`.execute(tx);
    newCodes.set(old.id, code);
    details.catalogs += 1;
    details.catalogList.push({ code, name, functionCode: old.function_code, items: 0 });
  }
  return newCodes;
}

/** Bước 5: chép mục → `lookup_items` (giữ mã/tên/thứ tự/ẩn-hiện/audit/xóa mềm) + `catalog_item_map`. */
async function copyItems(tx: Exec, newCodes: Map<number, string>, details: UnifyDetails): Promise<void> {
  const newCatalogIds = new Map((await select<{ id: number; code: string }>(tx, sql`SELECT id, code FROM lookup_catalogs`)).map((c) => [c.code, c.id]));
  const items = await select(tx, sql`SELECT * FROM function_catalog_items ORDER BY id`);
  const perCatalog = new Map<string, Map<string, string[]>>();
  for (const item of items) {
    const code = newCodes.get(item.catalog_id) as string;
    const inserted = await sql<{ id: number }>`
      INSERT INTO lookup_items (type, code, name, sort_order, is_active, search_text, data, version,
        created_at, created_by, updated_at, updated_by, deleted_at, deleted_by)
      VALUES (${code}, ${item.code}, ${item.name}, ${item.sort_order}, ${item.is_active}, ${normalize(`${item.code} ${item.name}`)}, '{}', 1,
        ${item.created_at}, ${item.created_by}, ${item.updated_at}, ${item.updated_by}, ${item.deleted_at}, ${item.deleted_by})
      RETURNING id`.execute(tx);
    await sql`
      INSERT INTO catalog_item_map (old_item_id, new_item_id, old_catalog_id, new_catalog_id)
      VALUES (${item.id}, ${inserted.rows[0].id}, ${item.catalog_id}, ${newCatalogIds.get(code) as number})`.execute(tx);
    details.items += 1;
    const byLower = perCatalog.get(code) ?? new Map<string, string[]>();
    byLower.set(String(item.code).toLowerCase(), [...(byLower.get(String(item.code).toLowerCase()) ?? []), item.code]);
    perCatalog.set(code, byLower);
    const planned = details.catalogList.find((c) => c.code === code);
    if (planned) planned.items += 1;
  }
  for (const [code, byLower] of perCatalog) {
    const codes = [...byLower.values()].filter((list) => list.length > 1).flat();
    if (codes.length > 0) details.caseDuplicateItemCodes.push({ catalog: code, codes });
  }
}

/** Bước 6: trường `catalog` (kể cả đã xóa) → `lookup`; trả các trường đã đổi kèm mã danh mục đích. */
async function convertFields(tx: Exec, newCodes: Map<number, string>, details: UnifyDetails): Promise<{ id: number; functionId: number; key: string; filterable: boolean; oldCatalogId: number }[]> {
  const fields = await select(tx, sql`SELECT * FROM function_fields WHERE type = 'catalog' ORDER BY id`);
  const converted = [];
  for (const field of fields) {
    const options = JSON.parse(field.options || '{}') as Record<string, unknown>;
    const oldCatalogId = options.catalogId as number;
    const code = newCodes.get(oldCatalogId);
    if (code === undefined) throw new Error(`Trường ${field.function_id}.${field.key} trỏ danh mục riêng không tồn tại (id ${String(oldCatalogId)})`);
    delete options.catalogId;
    await sql`UPDATE function_fields SET type = 'lookup', options = ${JSON.stringify({ ...options, lookupType: code })} WHERE id = ${field.id}`.execute(tx);
    converted.push({ id: field.id, functionId: field.function_id, key: field.key, filterable: field.filterable === 1, oldCatalogId });
    details.fields += 1;
  }
  return converted;
}

/** Bước 7: đổi id trong `function_records.data` (không đổi version/updated_*) và dựng lại chỉ mục lọc của trường. */
async function convertRecords(tx: Exec, fields: Awaited<ReturnType<typeof convertFields>>, details: UnifyDetails): Promise<void> {
  const map = new Map((await select<{ old_item_id: number; new_item_id: number; old_catalog_id: number }>(tx, sql`SELECT old_item_id, new_item_id, old_catalog_id FROM catalog_item_map`))
    .map((m) => [m.old_item_id, m]));
  const byFunction = new Map<number, typeof fields>();
  for (const f of fields) byFunction.set(f.functionId, [...(byFunction.get(f.functionId) ?? []), f]);
  for (const [functionId, functionFields] of byFunction) {
    const records = await select<{ id: number; data: string }>(tx, sql`SELECT id, data FROM function_records WHERE function_id = ${functionId} ORDER BY id`);
    for (let start = 0; start < records.length; start += RECORD_CHUNK) {
      for (const record of records.slice(start, start + RECORD_CHUNK)) {
        const data = JSON.parse(record.data || '{}') as Record<string, unknown>;
        let changed = false;
        for (const f of functionFields) {
          const value = data[f.key];
          if (typeof value !== 'number') continue;
          const mapped = map.get(value);
          if (mapped && mapped.old_catalog_id === f.oldCatalogId) {
            data[f.key] = mapped.new_item_id;
            changed = true;
          } else {
            details.orphanValues += 1;
          }
        }
        if (!changed) continue;
        await sql`UPDATE function_records SET data = ${JSON.stringify(data)} WHERE id = ${record.id}`.execute(tx);
        details.records += 1;
      }
    }
  }
  for (const f of fields) await rebuildFieldIndex(tx as unknown as Tx, { id: f.id, function_id: f.functionId, key: f.key, type: 'lookup' }, f.filterable);
}

/** Bước 8a: `criteria_sources.field_map.excludedTypeItemIds` (EXPERIENCE) đổi sang id mới. */
async function convertExcludedTypeItems(tx: Exec, details: UnifyDetails): Promise<void> {
  const sources = await select<{ criterion: string; field_map: string | null }>(tx, sql`SELECT criterion, field_map FROM criteria_sources WHERE field_map IS NOT NULL`);
  for (const source of sources) {
    const fieldMap = JSON.parse(source.field_map as string) as { excludedTypeItemIds?: number[] };
    if (!fieldMap.excludedTypeItemIds || fieldMap.excludedTypeItemIds.length === 0) continue;
    const rows = await select<{ old_item_id: number; new_item_id: number }>(tx, sql`
      SELECT old_item_id, new_item_id FROM catalog_item_map WHERE old_item_id IN (${sql.join(fieldMap.excludedTypeItemIds)})`);
    const map = new Map(rows.map((r) => [r.old_item_id, r.new_item_id]));
    fieldMap.excludedTypeItemIds = fieldMap.excludedTypeItemIds.map((id) => map.get(id) ?? id);
    details.excludedTypeItemsMapped += rows.length;
    await sql`UPDATE criteria_sources SET field_map = ${JSON.stringify(fieldMap)} WHERE criterion = ${source.criterion}`.execute(tx);
  }
}

/**
 * Bước 8b: chép dữ liệu `<bảng>_old` vào 5 bảng quy hoạch đã dựng lại (FK → `lookup_items`), đổi id mục qua `catalog_item_map`,
 * rồi xóa bảng tạm. Gọi cả khi không chuyển đổi (map rỗng → chép nguyên).
 */
export async function remapPlanningTables(tx: Exec): Promise<void> {
  for (const { table, columns, itemColumns } of REMAPPED_TABLES) {
    const select_ = columns.split(', ').map((c) => (itemColumns.includes(c) ? `COALESCE((SELECT new_item_id FROM catalog_item_map WHERE old_item_id = o.${c}), o.${c}) AS ${c}` : `o.${c}`)).join(', ');
    await sql.raw(`INSERT INTO ${table} (${columns}) SELECT ${select_} FROM ${table}_old o`).execute(tx);
    await sql.raw(`DROP TABLE ${table}_old`).execute(tx);
  }
}

/** Cột id mục của 5 bảng quy hoạch chưa có FK → lookup_items (xem migration 009): sau chuyển đổi mọi giá trị phải là id `lookup_items`. */
async function assertMappedItemColumns(tx: Exec): Promise<void> {
  for (const { table, itemColumns } of REMAPPED_TABLES) {
    for (const column of itemColumns) {
      const bad = await numberOf(tx, sql`SELECT COUNT(*) AS n FROM ${sql.table(table)} WHERE ${sql.ref(column)} IS NOT NULL AND ${sql.ref(column)} NOT IN (SELECT id FROM lookup_items)`);
      if (bad > 0) throw new Error(`${table}.${column} còn ${bad} giá trị không phải id mục danh mục mới`);
    }
  }
}

async function assertForeignKeys(tx: Exec): Promise<void> {
  const violations = (await select<{ table: string }>(tx, sql`SELECT * FROM pragma_foreign_key_check`)).filter((v) => CHECKED_TABLES.has(v.table));
  if (violations.length > 0) throw new Error(`foreign_key_check còn ${violations.length} vi phạm (bảng ${[...new Set(violations.map((v) => v.table))].join(', ')})`);
}

async function recordStatus(tx: Exec, status: ConversionStatus, details: object): Promise<void> {
  await sql`INSERT INTO data_conversions (name, status, details) VALUES (${CATALOG_UNIFY_NAME}, ${status}, ${JSON.stringify(details)})`.execute(tx);
}

const emptyDetails = (): UnifyDetails => ({
  catalogs: 0, items: 0, fields: 0, records: 0, orphanValues: 0, excludedTypeItemsMapped: 0, renamedCatalogs: [], catalogList: [], caseDuplicateItemCodes: [],
});

/**
 * Chuyển đổi `CATALOG_UNIFY_V1` (PLAN-DANH-MUC 2.2) trong transaction của migration 009: danh mục riêng của chức năng →
 * `lookup_catalogs`/`lookup_items`, trường `catalog` → `lookup`, bản ghi + chỉ mục + 5 bảng quy hoạch đổi sang id mới.
 * Lỗi bất kỳ → ném lỗi để migration ROLLBACK toàn bộ. Cài mới (chưa có mục danh mục lẫn chức năng) → `NOT_NEEDED`.
 */
export async function runCatalogUnify(tx: Exec): Promise<UnifyReport> {
  const done = await select<{ status: ConversionStatus }>(tx, sql`SELECT status FROM data_conversions WHERE name = ${CATALOG_UNIFY_NAME}`);
  if (done.length > 0) return { status: 'ALREADY', reason: 'Đã xử lý trước đó, không chạy lại' };
  const hasData = (await numberOf(tx, sql`SELECT (SELECT COUNT(*) FROM lookup_items) + (SELECT COUNT(*) FROM functions) AS n`)) > 0;
  if (!hasData) {
    await remapPlanningTables(tx);
    await recordStatus(tx, 'NOT_NEEDED', { reason: 'Cài mới: danh mục tạo thẳng ở hệ thống mới' });
    return { status: 'NOT_NEEDED', reason: 'Cài mới' };
  }
  const details = emptyDetails();
  const newCodes = await createCatalogs(tx, details);
  await copyItems(tx, newCodes, details);
  const fields = await convertFields(tx, newCodes, details);
  await convertRecords(tx, fields, details);
  await convertExcludedTypeItems(tx, details);
  await remapPlanningTables(tx);
  await assertMappedItemColumns(tx);
  await assertForeignKeys(tx);
  await recordStatus(tx, 'DONE', details);
  await audit(tx as unknown as Tx, {
    userId: null, action: 'UPDATE', entity: 'dataConversion',
    after: { name: CATALOG_UNIFY_NAME, status: 'DONE', catalogs: details.catalogs, items: details.items, fields: details.fields, records: details.records, orphanValues: details.orphanValues },
  });
  return { status: 'DONE', details };
}

const cap = <T>(list: T[]): T[] => list.slice(0, LIST_LIMIT);

/** Các dòng báo cáo dry-run để in ra màn hình. */
export function formatUnifyReport(report: UnifyReport): string[] {
  const d = report.details;
  if (report.status === 'NOT_NEEDED' || !d || !('catalogList' in d)) return [`Trạng thái: ${report.status}${report.reason ? ` — ${report.reason}` : ''}`];
  const lines = [
    `Danh mục sẽ tạo: ${d.catalogs} (${d.items} mục); trường đổi sang kiểu Danh mục: ${d.fields}; bản ghi sẽ đổi giá trị: ${d.records}; giá trị mồ côi: ${d.orphanValues}`,
    ...cap(d.catalogList).map((c) => `  ${c.code}\t${c.name}\t${c.items} mục\t(chức năng ${c.functionCode})`),
  ];
  if (d.renamedCatalogs.length > 0) {
    lines.push('Tên bị đổi do trùng:');
    for (const r of cap(d.renamedCatalogs)) lines.push(`  ${r.code}: "${r.from}" -> "${r.to}"`);
  }
  if (d.caseDuplicateItemCodes.length > 0) {
    lines.push('Mã mục trùng khác hoa/thường (cùng danh mục):');
    for (const c of cap(d.caseDuplicateItemCodes)) lines.push(`  ${c.catalog}: ${c.codes.join(', ')}`);
  }
  return lines;
}
