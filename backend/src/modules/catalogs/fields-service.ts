import { sql } from 'kysely';
import type { z } from 'zod';
import { getDb } from '../../db/connection';
import { jsonExtract } from '../../db/dialect';
import type { CatalogFieldType } from '../../db/schema';
import { audit, AuditData } from '../../lib/audit';
import { isUniqueViolation } from '../../lib/db-errors';
import { badRequest, conflict, notFound } from '../../lib/errors';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { untyped } from '../../lib/untyped-db';
import { isReservedKey, slugify, uniqueSlug } from '../functions/slug';
import { collectOptionErrors, parseBasicOptions } from './field-options';
import {
  catalogFieldOrderSchema,
  createCatalogFieldSchema,
  lookupAttrOptionsSchema,
  lookupFieldOptionsSchema,
  MAX_CATALOG_FIELDS,
  updateCatalogFieldSchema,
} from './schemas';
import { CatalogFieldView, toCatalogFieldView } from './service';

type CreateInput = z.infer<typeof createCatalogFieldSchema>;
type UpdateInput = z.infer<typeof updateCatalogFieldSchema>;
type OrderInput = z.infer<typeof catalogFieldOrderSchema>;
type Options = Record<string, unknown>;

/** Khóa không được dùng làm khóa trường: trùng cột/thuộc tính cố định của biểu ghi. */
const RESERVED_FIELD_KEYS: ReadonlySet<string> = new Set(['id', 'code', 'name', 'sort_order', 'is_active', 'rank_level', 'data']);
const FIELD_TYPE_LOCKED = 'FIELD_TYPE_LOCKED';
/** Kiểu của trường danh mục đích có thể làm "trường hiển thị". */
const DISPLAYABLE_TYPES: ReadonlySet<string> = new Set(['text', 'number', 'date']);
/** Kiểu của trường danh mục đích mà `lookup_attr` đọc được (không gồm `lookup_attr`). */
const READABLE_TYPES: ReadonlySet<string> = new Set(['text', 'number', 'date', 'checkbox', 'lookup']);
const BUILT_IN_KEYS = ['code', 'name'];

const nowIso = (): string => new Date().toISOString();
const isKeyReserved = (key: string): boolean => RESERVED_FIELD_KEYS.has(key) || isReservedKey(key);
const parseOptions = (row: DbRow): Options => JSON.parse(row.options ?? '{}') as Options;

export const catalogFieldAuditView = (row: DbRow): AuditData => ({
  catalogId: row.catalog_id,
  key: row.key,
  label: row.label,
  type: row.type,
  sortOrder: row.sort_order,
  showInList: row.show_in_list === 1,
  options: parseOptions(row),
});

async function requireLiveCatalog(tx: Tx, catalogId: number): Promise<DbRow> {
  const { rows } = await sql<DbRow>`SELECT * FROM lookup_catalogs WHERE id = ${catalogId} AND deleted_at IS NULL`.execute(tx);
  if (rows.length === 0) throw notFound('Không tìm thấy danh mục hoặc đã bị xóa');
  return rows[0];
}

async function liveFields(tx: Tx, catalogId: number): Promise<DbRow[]> {
  const { rows } = await sql<DbRow>`
    SELECT * FROM lookup_catalog_fields WHERE catalog_id = ${catalogId} AND deleted_at IS NULL ORDER BY sort_order, id`.execute(tx);
  return rows;
}

function pickKey(requested: string | undefined, label: string, existing: DbRow[]): string {
  const taken = new Set(existing.map((f) => f.key as string));
  if (requested !== undefined) {
    if (isKeyReserved(requested)) throw badRequest('Khóa bị trùng tên dành riêng', { key: `Khóa "${requested}" là tên dành riêng` });
    if (taken.has(requested)) {
      const message = `Khóa "${requested}" đã tồn tại trong danh mục`;
      throw conflict(message, { key: message });
    }
    return requested;
  }
  const base = slugify(label);
  if (!base) throw badRequest('Không tạo được khóa từ nhãn', { key: 'Hãy nhập khóa' });
  const candidate = uniqueSlug(base, taken);
  return isKeyReserved(candidate) ? uniqueSlug(`${candidate}_1`, taken) : candidate;
}

// ---- kiểm tra options ----

export interface OptionsContext {
  tx: Tx;
  /** Danh mục chứa trường (null khi trường thuộc chức năng động). */
  ownerCatalogId: number | null;
  /** Khóa của chính trường đang tạo/sửa. */
  selfKey: string;
  /** Các trường chưa xóa của danh mục/chức năng chứa trường (kể cả chính nó khi sửa). */
  fields: DbRow[];
  /** Bắt buộc danh mục đích đang hoạt động (khi tạo hoặc khi đổi danh mục đích). */
  requireActiveTarget: boolean;
}

const fail = (errors: Record<string, string>): never => {
  throw badRequest('Dữ liệu không hợp lệ', errors);
};

async function targetCatalogFields(ctx: OptionsContext, target: DbRow): Promise<DbRow[]> {
  return target.id === ctx.ownerCatalogId ? ctx.fields : liveFields(ctx.tx, target.id);
}

function lookupSiblingOf(ctx: OptionsContext, key: string, path: string): DbRow {
  const source = ctx.fields.find((f) => f.key === key && f.key !== ctx.selfKey);
  if (!source || source.type !== 'lookup') fail({ [path]: 'Phải là một trường liên kết danh mục khác trong cùng danh mục' });
  return source as DbRow;
}

/** A lọc theo B mà B (trực tiếp hoặc gián tiếp) lọc theo A → vòng. */
function assertNoFilterCycle(ctx: OptionsContext, sourceKey: string): void {
  const filterSourceOf = new Map<string, string>();
  for (const f of ctx.fields) {
    const filter = f.type === 'lookup' ? (parseOptions(f).filter as { sourceFieldKey?: string } | undefined) : undefined;
    if (filter?.sourceFieldKey) filterSourceOf.set(f.key, filter.sourceFieldKey);
  }
  const seen = new Set<string>();
  for (let cur: string | undefined = sourceKey; cur && !seen.has(cur); cur = filterSourceOf.get(cur)) {
    if (cur === ctx.selfKey) fail({ 'options.filter.sourceFieldKey': 'Tạo vòng phụ thuộc (trường nguồn đang lọc theo chính trường này)' });
    seen.add(cur);
  }
}

export async function checkLookupOptions(ctx: OptionsContext, raw: Options): Promise<Options> {
  const parsed = lookupFieldOptionsSchema.safeParse(raw);
  if (!parsed.success) return fail(collectOptionErrors(parsed.error));
  const options = parsed.data;
  const { rows } = await sql<DbRow>`SELECT * FROM lookup_catalogs WHERE code = ${options.lookupType} AND deleted_at IS NULL`.execute(ctx.tx);
  const target = rows[0];
  if (!target) return fail({ 'options.lookupType': 'Danh mục đích không tồn tại hoặc đã bị xóa' });
  if (ctx.requireActiveTarget && target.is_active !== 1) return fail({ 'options.lookupType': 'Danh mục đích đang ẩn, không chọn được' });
  const targetFields = await targetCatalogFields(ctx, target);
  if (options.displayFieldKey !== undefined) {
    const allowed = [...BUILT_IN_KEYS, ...targetFields.filter((f) => DISPLAYABLE_TYPES.has(f.type)).map((f) => f.key as string)];
    if (!allowed.includes(options.displayFieldKey)) {
      fail({ 'options.displayFieldKey': 'Trường hiển thị phải là mã, tên hoặc trường văn bản/số/ngày của danh mục đích' });
    }
  }
  if (options.filter) {
    const source = lookupSiblingOf(ctx, options.filter.sourceFieldKey, 'options.filter.sourceFieldKey');
    const sourceType = parseOptions(source).lookupType;
    const targetField = targetFields.find((f) => f.key === options.filter?.targetFieldKey && f.type === 'lookup');
    if (!targetField || parseOptions(targetField).lookupType !== sourceType) {
      fail({ 'options.filter.targetFieldKey': 'Phải là trường liên kết của danh mục đích trỏ cùng danh mục với trường nguồn' });
    }
    assertNoFilterCycle(ctx, source.key);
  }
  return options;
}

export async function checkLookupAttrOptions(ctx: OptionsContext, raw: Options): Promise<Options> {
  const parsed = lookupAttrOptionsSchema.safeParse(raw);
  if (!parsed.success) return fail(collectOptionErrors(parsed.error));
  const options = parsed.data;
  const source = lookupSiblingOf(ctx, options.sourceFieldKey, 'options.sourceFieldKey');
  const { rows } = await sql<DbRow>`
    SELECT * FROM lookup_catalogs WHERE code = ${parseOptions(source).lookupType as string} AND deleted_at IS NULL`.execute(ctx.tx);
  if (rows.length === 0) return fail({ 'options.sourceFieldKey': 'Danh mục đích của trường liên kết không tồn tại hoặc đã bị xóa' });
  const targetFields = await targetCatalogFields(ctx, rows[0]);
  const readable = [...BUILT_IN_KEYS, ...targetFields.filter((f) => READABLE_TYPES.has(f.type)).map((f) => f.key as string)];
  if (!readable.includes(options.targetFieldKey)) {
    fail({ 'options.targetFieldKey': 'Phải là mã, tên hoặc trường (không phải thông tin theo liên kết) của danh mục đích' });
  }
  return options;
}

async function validatedOptions(ctx: OptionsContext, type: CatalogFieldType, raw: Options): Promise<Options> {
  if (type === 'lookup') return checkLookupOptions(ctx, raw);
  if (type === 'lookup_attr') return checkLookupAttrOptions(ctx, raw);
  const basic = parseBasicOptions(type, raw);
  if ('errors' in basic) return fail(basic.errors);
  return basic.options as Options;
}

// ---- tham chiếu & dữ liệu ----

/** Mô tả những trường khác đang tham chiếu tới trường `key` của danh mục `catalog` (nguồn lọc/thông tin, trường hiển thị, đối chiếu lọc). */
export async function findFieldReferences(tx: Tx, catalog: DbRow, key: string): Promise<string[]> {
  const { rows: all } = await sql<DbRow>`
    SELECT f.*, c.name AS catalog_name FROM lookup_catalog_fields f JOIN lookup_catalogs c ON c.id = f.catalog_id
    WHERE f.deleted_at IS NULL AND c.deleted_at IS NULL`.execute(tx);
  const typeOfField = (catalogId: number, fieldKey: string): unknown =>
    parseOptions(all.find((f) => f.catalog_id === catalogId && f.key === fieldKey) ?? { options: '{}' } as DbRow).lookupType;
  const refs: string[] = [];
  for (const f of all) {
    const options = parseOptions(f);
    const where = `${f.catalog_name} › ${f.label}`;
    const sameCatalog = f.catalog_id === catalog.id;
    const points = options.lookupType === catalog.code;
    const filter = options.filter as { sourceFieldKey?: string; targetFieldKey?: string } | undefined;
    if (sameCatalog && f.key !== key) {
      if (f.type === 'lookup' && filter?.sourceFieldKey === key) refs.push(`${where} (lọc theo trường này)`);
      if (f.type === 'lookup_attr' && options.sourceFieldKey === key) refs.push(`${where} (thông tin theo liên kết)`);
    }
    if (f.type === 'lookup' && points) {
      if (options.displayFieldKey === key) refs.push(`${where} (trường hiển thị)`);
      if (filter?.targetFieldKey === key) refs.push(`${where} (đối chiếu lọc)`);
    }
    if (f.type === 'lookup_attr' && options.targetFieldKey === key && typeOfField(f.catalog_id, options.sourceFieldKey as string) === catalog.code) {
      refs.push(`${where} (thông tin theo liên kết)`);
    }
  }
  const { rows: fnFields } = await sql<DbRow>`
    SELECT ff.function_id, ff.key, ff.type, ff.label, fn.name AS function_name, ff.options FROM function_fields ff
    JOIN functions fn ON fn.id = ff.function_id AND fn.deleted_at IS NULL
    WHERE ff.type IN ('lookup', 'lookup_attr') AND ff.deleted_at IS NULL`.execute(tx);
  for (const f of fnFields) {
    const options = parseOptions(f);
    const filter = options.filter as { targetFieldKey?: string } | undefined;
    const where = `Chức năng ${f.function_name} › ${f.label}`;
    if (f.type === 'lookup' && options.lookupType === catalog.code && (options.displayFieldKey === key || filter?.targetFieldKey === key)) refs.push(where);
    if (f.type === 'lookup_attr' && options.targetFieldKey === key) {
      const source = fnFields.find((s) => s.function_id === f.function_id && s.key === options.sourceFieldKey);
      if (source && parseOptions(source).lookupType === catalog.code) refs.push(`${where} (thông tin theo liên kết)`);
    }
  }
  return refs;
}

async function assertNotReferenced(tx: Tx, catalog: DbRow, key: string, what: string): Promise<void> {
  const usages = await findFieldReferences(tx, catalog, key);
  if (usages.length === 0) return;
  throw conflict(`Trường đang được ${usages.length} nơi tham chiếu, không ${what} được: ${usages.slice(0, 5).join('; ')}`, { usages }, 'FIELD_IN_USE');
}

async function hasStoredValues(tx: Tx, catalog: DbRow, key: string): Promise<boolean> {
  const { rows } = await sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM lookup_items WHERE type = ${catalog.code} AND ${jsonExtract('data', key)} IS NOT NULL`.execute(tx);
  return rows[0].n > 0;
}

// ---- thao tác ----

export async function createCatalogField(actorId: number, catalogId: number, input: CreateInput): Promise<CatalogFieldView> {
  try {
    return await getDb()
      .transaction()
      .execute(async (tx) => {
        const catalog = await requireLiveCatalog(tx, catalogId);
        const existing = await liveFields(tx, catalogId);
        if (existing.length >= MAX_CATALOG_FIELDS) throw conflict(`Tối đa ${MAX_CATALOG_FIELDS} trường mỗi danh mục`, { label: `Tối đa ${MAX_CATALOG_FIELDS} trường mỗi danh mục` });
        const key = pickKey(input.key, input.label, existing);
        const options = await validatedOptions({ tx, ownerCatalogId: catalog.id, selfKey: key, fields: existing, requireActiveTarget: true }, input.type, input.options ?? {});
        const nextOrder = existing.reduce((max, f) => Math.max(max, f.sort_order), -1) + 1;
        const row = await untyped(tx)
          .insertInto('lookup_catalog_fields')
          .values({
            catalog_id: catalogId,
            key,
            label: input.label,
            type: input.type,
            sort_order: input.sortOrder ?? nextOrder,
            show_in_list: input.showInList ? 1 : 0,
            options: JSON.stringify(options),
            created_by: actorId,
            updated_by: actorId,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        await audit(tx, { userId: actorId, action: 'CREATE', entity: 'lookupField', entityId: row.id, after: catalogFieldAuditView(row) });
        return toCatalogFieldView(row);
      });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Khóa trường đã tồn tại trong danh mục', { key: 'Khóa trường đã tồn tại trong danh mục' });
    throw err;
  }
}

/** Kiểm tra đổi kiểu/đổi danh mục đích: bị chặn khi đã có giá trị (409) hoặc đang bị trường khác tham chiếu (409). */
async function assertRetypeAllowed(tx: Tx, catalog: DbRow, before: DbRow, typeChanged: boolean, lookupTypeChanged: boolean): Promise<void> {
  if (!typeChanged && !lookupTypeChanged) return;
  if (await hasStoredValues(tx, catalog, before.key)) {
    const what = typeChanged ? 'kiểu' : 'danh mục đích';
    throw conflict(`Trường đã có dữ liệu, không đổi ${what} được. Hãy tạo trường mới`, { [typeChanged ? 'type' : 'options.lookupType']: 'Hãy tạo trường mới' }, FIELD_TYPE_LOCKED);
  }
  await assertNotReferenced(tx, catalog, before.key, typeChanged ? 'đổi kiểu' : 'đổi danh mục đích');
}

export async function updateCatalogField(actorId: number, id: number, input: UpdateInput): Promise<CatalogFieldView> {
  return getDb()
    .transaction()
    .execute(async (tx) => {
      const { rows } = await sql<DbRow>`SELECT * FROM lookup_catalog_fields WHERE id = ${id} AND deleted_at IS NULL`.execute(tx);
      if (rows.length === 0) throw notFound('Không tìm thấy trường hoặc trường đã bị xóa');
      const before = rows[0];
      const catalog = await requireLiveCatalog(tx, before.catalog_id);
      const type = (input.type ?? before.type) as CatalogFieldType;
      const typeChanged = type !== before.type;
      const current = parseOptions(before);
      let options = current;
      if (typeChanged || input.options !== undefined) {
        const raw = input.options ?? (typeChanged ? {} : current);
        const lookupTypeChanged = !typeChanged && type === 'lookup' && input.options !== undefined && input.options.lookupType !== current.lookupType;
        await assertRetypeAllowed(tx, catalog, before, typeChanged, lookupTypeChanged);
        const fields = await liveFields(tx, catalog.id);
        options = await validatedOptions({ tx, ownerCatalogId: catalog.id, selfKey: before.key, fields, requireActiveTarget: typeChanged || lookupTypeChanged }, type, raw);
      }
      const after = await untyped(tx)
        .updateTable('lookup_catalog_fields')
        .set({
          label: input.label ?? before.label,
          type,
          sort_order: input.sortOrder ?? before.sort_order,
          show_in_list: input.showInList === undefined ? before.show_in_list : input.showInList ? 1 : 0,
          options: JSON.stringify(options),
          updated_at: nowIso(),
          updated_by: actorId,
        })
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow();
      await audit(tx, { userId: actorId, action: 'UPDATE', entity: 'lookupField', entityId: id, before: catalogFieldAuditView(before), after: catalogFieldAuditView(after) });
      return toCatalogFieldView(after);
    });
}

/** Đặt lại thứ tự: `fieldIds` phải đúng tập trường chưa xóa của danh mục; sort_order = vị trí (0, 1, 2…). */
export async function reorderCatalogFields(actorId: number, catalogId: number, input: OrderInput): Promise<CatalogFieldView[]> {
  const { fieldIds } = input;
  return getDb()
    .transaction()
    .execute(async (tx) => {
      await requireLiveCatalog(tx, catalogId);
      const existing = await liveFields(tx, catalogId);
      const sameSet = new Set(fieldIds).size === fieldIds.length && fieldIds.length === existing.length && existing.every((f) => fieldIds.includes(f.id));
      if (!sameSet) throw badRequest('Danh sách trường không khớp với các trường hiện có của danh mục', { fieldIds: 'Phải liệt kê đủ và không trùng mọi trường của danh mục' });
      const byId = new Map(existing.map((f) => [f.id as number, f]));
      const result: DbRow[] = [];
      for (const [position, fieldId] of fieldIds.entries()) {
        const before = byId.get(fieldId) as DbRow;
        if (before.sort_order === position) {
          result.push(before);
          continue;
        }
        const after = await untyped(tx).updateTable('lookup_catalog_fields')
          .set({ sort_order: position, updated_at: nowIso(), updated_by: actorId })
          .where('id', '=', fieldId).returningAll().executeTakeFirstOrThrow();
        await audit(tx, { userId: actorId, action: 'UPDATE', entity: 'lookupField', entityId: fieldId, before: catalogFieldAuditView(before), after: catalogFieldAuditView(after) });
        result.push(after);
      }
      return result.map(toCatalogFieldView);
    });
}
