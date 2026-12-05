import { sql } from 'kysely';
import type { z } from 'zod';
import { getDb } from '../../db/connection';
import type { FieldType } from '../../db/schema';
import { audit, AuditData } from '../../lib/audit';
import { isUniqueViolation } from '../../lib/db-errors';
import { badRequest, conflict, notFound } from '../../lib/errors';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { untyped } from '../../lib/untyped-db';
import {
  CATALOG_TYPE_MOVED,
  FieldOptions,
  FILTERABLE_TYPES,
  MAX_FIELDS_PER_FUNCTION,
  MAX_FILTERABLE_FIELDS,
  parseFieldOptions,
} from './schemas';
import type { createFieldSchema, updateFieldSchema } from './schemas';
import { checkLookupAttrOptions, checkLookupOptions } from '../catalogs/fields-service';
import { rebuildFieldIndex } from '../records/indexer';
import { countRecordsByValue } from './shared';
import { isReservedKey, slugify, uniqueSlug } from './slug';

export interface FieldDto {
  id: number;
  functionId: number;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  sortOrder: number;
  filterable: boolean;
  showInList: boolean;
  options: FieldOptions;
}

export const toFieldDto = (row: DbRow): FieldDto => ({
  id: row.id,
  functionId: row.function_id,
  key: row.key,
  label: row.label,
  type: row.type,
  required: row.required === 1,
  sortOrder: row.sort_order,
  filterable: row.filterable === 1,
  showInList: row.show_in_list === 1,
  options: JSON.parse(row.options ?? '{}'),
});

export const fieldAuditView = (row: DbRow): AuditData => ({
  functionId: row.function_id, key: row.key, label: row.label, type: row.type, required: row.required === 1,
  sortOrder: row.sort_order, filterable: row.filterable === 1, showInList: row.show_in_list === 1, options: JSON.parse(row.options ?? '{}'),
});

const nowIso = (): string => new Date().toISOString();
const FIELD_TYPE_LOCKED = 'FIELD_TYPE_LOCKED';

async function requireFunction(tx: Tx, functionId: number): Promise<void> {
  const { rows } = await sql`SELECT 1 FROM functions WHERE id = ${functionId} AND deleted_at IS NULL`.execute(tx);
  if (rows.length === 0) throw notFound('Không tìm thấy chức năng hoặc chức năng đã bị xóa');
}

async function liveFields(tx: Tx, functionId: number): Promise<DbRow[]> {
  const { rows } = await sql<DbRow>`SELECT * FROM function_fields WHERE function_id = ${functionId} AND deleted_at IS NULL`.execute(tx);
  return rows;
}

async function validatedOptions(tx: Tx, functionId: number, selfKey: string, type: string, raw: Record<string, unknown>, requireActiveTarget: boolean): Promise<FieldOptions> {
  if (type === 'catalog') throw badRequest(CATALOG_TYPE_MOVED, { type: CATALOG_TYPE_MOVED });
  const parsed = parseFieldOptions(type, raw);
  if ('errors' in parsed) throw badRequest('Dữ liệu không hợp lệ', parsed.errors);
  if (type !== 'lookup' && type !== 'lookup_attr') return parsed.options;
  const ctx = { tx, ownerCatalogId: null, selfKey, fields: await liveFields(tx, functionId), requireActiveTarget };
  const checked = type === 'lookup' ? await checkLookupOptions(ctx, parsed.options as Record<string, unknown>) : await checkLookupAttrOptions(ctx, parsed.options as Record<string, unknown>);
  return checked as FieldOptions;
}

/** Trường khác cùng chức năng đang lọc/đọc thông tin theo trường `key` (chặn đổi kiểu/đích). */
export async function siblingsUsing(tx: Tx, functionId: number, key: string): Promise<string[]> {
  return (await liveFields(tx, functionId))
    .filter((f) => f.key !== key)
    .filter((f) => {
      const options = JSON.parse(f.options ?? '{}') as FieldOptions;
      return (f.type === 'lookup' && options.filter?.sourceFieldKey === key) || (f.type === 'lookup_attr' && options.sourceFieldKey === key);
    })
    .map((f) => f.label as string);
}

function assertAttrFlags(type: string, required: boolean): void {
  if (type === 'lookup_attr' && required) throw badRequest('Trường thông tin theo liên kết không bắt buộc được', { required: 'Trường chỉ đọc không đặt bắt buộc được' });
}

function assertFilterAllowed(type: string, filterable: boolean, others: DbRow[]): void {
  if (!filterable) return;
  if (!FILTERABLE_TYPES.has(type)) throw badRequest('Kiểu trường này không cho phép lọc', { filterable: 'Trường tệp đính kèm không lọc được' });
  if (others.filter((f) => f.filterable === 1).length >= MAX_FILTERABLE_FIELDS) {
    throw badRequest(`Tối đa ${MAX_FILTERABLE_FIELDS} trường cho phép lọc mỗi chức năng`, { filterable: `Tối đa ${MAX_FILTERABLE_FIELDS} trường cho phép lọc` });
  }
}

function pickKey(requested: string | undefined, label: string, existing: DbRow[]): string {
  const taken = new Set(existing.map((f) => f.key as string));
  if (requested !== undefined) {
    if (isReservedKey(requested)) throw badRequest('Khóa bị trùng tên dành riêng', { key: `Khóa "${requested}" là tên dành riêng` });
    if (taken.has(requested)) {
      const message = `Khóa "${requested}" đã tồn tại trong chức năng`;
      throw conflict(message, { key: message });
    }
    return requested;
  }
  const base = slugify(label);
  if (!base) throw badRequest('Không tạo được khóa từ nhãn', { key: 'Hãy nhập khóa' });
  const candidate = uniqueSlug(base, taken);
  return isReservedKey(candidate) ? uniqueSlug(`${candidate}_1`, taken) : candidate;
}

export async function createField(actorId: number, functionId: number, input: z.infer<typeof createFieldSchema>): Promise<FieldDto> {
  try {
    return await getDb()
      .transaction()
      .execute(async (tx) => {
        await requireFunction(tx, functionId);
        const existing = await liveFields(tx, functionId);
        if (existing.length >= MAX_FIELDS_PER_FUNCTION) {
          throw badRequest(`Tối đa ${MAX_FIELDS_PER_FUNCTION} trường mỗi chức năng`, { label: `Tối đa ${MAX_FIELDS_PER_FUNCTION} trường mỗi chức năng` });
        }
        const key = pickKey(input.key, input.label, existing);
        const options = await validatedOptions(tx, functionId, key, input.type, input.options ?? {}, true);
        assertAttrFlags(input.type, input.required === true);
        assertFilterAllowed(input.type, input.filterable === true, existing);
        const nextOrder = existing.reduce((max, f) => Math.max(max, f.sort_order), -1) + 1;
        const row = await untyped(tx)
          .insertInto('function_fields')
          .values({
            function_id: functionId,
            key,
            label: input.label,
            type: input.type,
            required: input.required ? 1 : 0,
            sort_order: input.sortOrder ?? nextOrder,
            filterable: input.filterable ? 1 : 0,
            show_in_list: input.showInList ? 1 : 0,
            options: JSON.stringify(options),
            created_by: actorId,
            updated_by: actorId,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        await audit(tx, { userId: actorId, action: 'CREATE', entity: 'field', entityId: row.id, after: fieldAuditView(row) });
        return toFieldDto(row);
      });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Khóa trường đã tồn tại trong chức năng', { key: 'Khóa trường đã tồn tại trong chức năng' });
    throw err;
  }
}

interface FieldPlan {
  type: string;
  options: FieldOptions;
  filterable: boolean;
  required: boolean;
}

/** Tính trạng thái mới của trường; kiểm tra đổi kiểu/danh mục khi đã có dữ liệu (409) và giới hạn lọc (400). */
async function planUpdate(tx: Tx, row: DbRow, input: z.infer<typeof updateFieldSchema>): Promise<FieldPlan> {
  const type = input.type ?? row.type;
  const typeChanged = type !== row.type;
  const current: FieldOptions = JSON.parse(row.options ?? '{}');
  const hasData = typeChanged || input.options !== undefined ? (await countRecordsByValue(tx, row.function_id, row.key, 'present')) > 0 : false;
  if (typeChanged && hasData) {
    throw conflict('Trường đã có dữ liệu, không đổi kiểu được. Hãy tạo trường mới', { type: 'Hãy tạo trường mới' }, FIELD_TYPE_LOCKED);
  }
  let options = current;
  if (typeChanged || input.options !== undefined) {
    const raw = input.options ?? (typeChanged ? {} : (current as Record<string, unknown>));
    const retargeted = !typeChanged && type === 'lookup' && input.options !== undefined && input.options.lookupType !== current.lookupType;
    if (typeChanged || retargeted) {
      const users = await siblingsUsing(tx, row.function_id, row.key);
      if (users.length > 0) {
        throw conflict(`Trường đang được ${users.length} trường khác tham chiếu, không đổi ${typeChanged ? 'kiểu' : 'danh mục đích'} được: ${users.join('; ')}`, { usages: users }, 'FIELD_IN_USE');
      }
    }
    options = await validatedOptions(tx, row.function_id, row.key, type, raw, typeChanged || retargeted);
    if (retargeted && hasData) {
      throw conflict('Trường đã có dữ liệu, không đổi loại danh mục được. Hãy tạo trường mới', { 'options.lookupType': 'Hãy tạo trường mới' }, FIELD_TYPE_LOCKED);
    }
  }
  assertAttrFlags(type, input.required ?? row.required === 1);
  const filterable = input.filterable ?? row.filterable === 1;
  if (filterable && (input.filterable !== undefined || typeChanged)) {
    const others = (await liveFields(tx, row.function_id)).filter((f) => f.id !== row.id);
    assertFilterAllowed(type, filterable, others);
  }
  return { type, options, filterable, required: input.required ?? row.required === 1 };
}

export interface FieldUpdateResult extends FieldDto {
  warnings: string[];
}

export async function updateField(actorId: number, id: number, input: z.infer<typeof updateFieldSchema>): Promise<FieldUpdateResult> {
  return getDb()
    .transaction()
    .execute(async (tx) => {
      const { rows } = await sql<DbRow>`SELECT * FROM function_fields WHERE id = ${id} AND deleted_at IS NULL`.execute(tx);
      if (rows.length === 0) throw notFound('Không tìm thấy trường hoặc trường đã bị xóa');
      const before = rows[0];
      const plan = await planUpdate(tx, before, input);
      const warnings: string[] = [];
      if (plan.required && before.required !== 1) {
        const missing = await countRecordsByValue(tx, before.function_id, before.key, 'missing');
        if (missing > 0) warnings.push(`${missing} bản ghi đang thiếu giá trị`);
      }
      const after = await untyped(tx)
        .updateTable('function_fields')
        .set({
          label: input.label ?? before.label,
          type: plan.type,
          required: plan.required ? 1 : 0,
          sort_order: input.sortOrder ?? before.sort_order,
          filterable: plan.filterable ? 1 : 0,
          show_in_list: input.showInList === undefined ? before.show_in_list : input.showInList ? 1 : 0,
          options: JSON.stringify(plan.options),
          updated_at: nowIso(),
          updated_by: actorId,
        })
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow();
      if (after.filterable !== before.filterable) await rebuildFieldIndex(tx, after as Parameters<typeof rebuildFieldIndex>[1], after.filterable === 1);
      await audit(tx, {
        userId: actorId, action: 'UPDATE', entity: 'field', entityId: id,
        before: fieldAuditView(before), after: fieldAuditView(after),
      });
      return { ...toFieldDto(after), warnings };
    });
}

/** Đặt lại thứ tự: `fieldIds` phải đúng tập trường chưa xóa của chức năng; sort_order = vị trí (0, 1, 2…). */
export async function reorderFields(actorId: number, functionId: number, fieldIds: number[]): Promise<FieldDto[]> {
  return getDb()
    .transaction()
    .execute(async (tx) => {
      await requireFunction(tx, functionId);
      const existing = await liveFields(tx, functionId);
      const sameSet = new Set(fieldIds).size === fieldIds.length && fieldIds.length === existing.length && existing.every((f) => fieldIds.includes(f.id));
      if (!sameSet) throw badRequest('Danh sách trường không khớp với các trường hiện có của chức năng', { fieldIds: 'Phải liệt kê đủ và không trùng mọi trường của chức năng' });
      const byId = new Map(existing.map((f) => [f.id as number, f]));
      const result: DbRow[] = [];
      for (const [position, fieldId] of fieldIds.entries()) {
        const before = byId.get(fieldId) as DbRow;
        if (before.sort_order === position) {
          result.push(before);
          continue;
        }
        const after = await untyped(tx).updateTable('function_fields')
          .set({ sort_order: position, updated_at: nowIso(), updated_by: actorId })
          .where('id', '=', fieldId).returningAll().executeTakeFirstOrThrow();
        await audit(tx, { userId: actorId, action: 'UPDATE', entity: 'field', entityId: fieldId, before: fieldAuditView(before), after: fieldAuditView(after) });
        result.push(after);
      }
      return result.map(toFieldDto);
    });
}
