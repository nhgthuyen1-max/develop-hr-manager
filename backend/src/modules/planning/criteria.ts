import { z } from 'zod';
import { getDb } from '../../db/connection';
import type { CriterionCode } from '../../db/schema';
import { audit, AuditData } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import type { Tx } from '../../lib/soft-delete';

export const CATALOG_CRITERIA = ['PRO', 'POLITICAL', 'MGMT_CERT'] as const;
export const CRITERION_CODES: readonly CriterionCode[] = [...CATALOG_CRITERIA, 'EXPERIENCE'];
const MAX_RANK = 20;

const id = (label: string) => z.number({ error: `${label} là bắt buộc` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);

export const catalogSourceSchema = z.object({
  functionId: id('functionId'),
  fieldId: id('fieldId'),
  /** Bắt buộc với PRO/POLITICAL; MGMT_CERT không xếp bậc nên bỏ qua nếu có gửi. */
  ranks: z.array(z.object({ catalogItemId: id('catalogItemId'), rankValue: z.number({ error: 'rankValue là bắt buộc' }).int('Bậc phải là số nguyên').min(1, `Bậc từ 1 đến ${MAX_RANK}`).max(MAX_RANK, `Bậc từ 1 đến ${MAX_RANK}`) }), { error: 'ranks phải là danh sách' }).optional(),
});

export const experienceSourceSchema = z.object({
  functionId: id('functionId'),
  fieldMap: z.object({
    fromFieldId: id('fromFieldId'),
    toFieldId: id('toFieldId'),
    positionFieldId: id('positionFieldId'),
    typeFieldId: id('typeFieldId').nullish(),
    excludedTypeItemIds: z.array(id('excludedTypeItemIds')).default([]),
  }),
});

export interface ExperienceFieldMap {
  fromFieldId: number;
  toFieldId: number;
  positionFieldId: number;
  typeFieldId: number | null;
  excludedTypeItemIds: number[];
}

export interface CriterionSourceDto {
  criterion: CriterionCode;
  functionId: number | null;
  fieldId: number | null;
  ranks: { catalogItemId: number; rankValue: number }[];
  fieldMap: ExperienceFieldMap | null;
  updatedAt: string | null;
}

interface FieldRow { id: number; function_id: number; type: string; options: string | null; deleted_at: string | null }

async function liveFunction(tx: Tx, functionId: number): Promise<void> {
  const row = await tx.selectFrom('functions').select('id').where('id', '=', functionId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!row) throw badRequest('Chức năng không tồn tại hoặc đã bị xóa', { functionId: 'Chức năng không tồn tại hoặc đã bị xóa' });
}

/** Trường phải còn, thuộc `functionId` và đúng kiểu; trả về `options` đã parse. */
async function checkedField(tx: Tx, functionId: number, fieldId: number, name: string, type: string, typeLabel: string, lookupType?: string): Promise<Record<string, unknown>> {
  const row = await tx.selectFrom('function_fields').select(['id', 'function_id', 'type', 'options', 'deleted_at']).where('id', '=', fieldId).executeTakeFirst() as FieldRow | undefined;
  if (!row || row.deleted_at) throw badRequest('Trường không tồn tại hoặc đã bị xóa', { [name]: 'Trường không tồn tại hoặc đã bị xóa' });
  if (row.function_id !== functionId) throw badRequest('Trường không thuộc chức năng đã chọn', { [name]: 'Trường phải thuộc chức năng đã chọn' });
  const options = JSON.parse(row.options ?? '{}') as Record<string, unknown>;
  const typeOk = row.type === type && (lookupType === undefined || options.lookupType === lookupType);
  if (!typeOk) throw badRequest(`Trường phải là ${typeLabel}`, { [name]: `Trường phải là ${typeLabel}` });
  return options;
}

async function assertItemsInCatalog(tx: Tx, catalogId: number, itemIds: number[], name: string): Promise<void> {
  if (itemIds.length === 0) return;
  const rows = await tx.selectFrom('function_catalog_items').select('id')
    .where('catalog_id', '=', catalogId).where('deleted_at', 'is', null).where('id', 'in', itemIds).execute();
  if (rows.length !== new Set(itemIds).size) throw badRequest('Có mục không thuộc danh mục của trường', { [name]: 'Mục phải thuộc danh mục của trường đã chọn' });
}

async function loadSource(tx: Tx, criterion: CriterionCode): Promise<CriterionSourceDto> {
  const row = await tx.selectFrom('criteria_sources').selectAll().where('criterion', '=', criterion).executeTakeFirst();
  const ranks = criterion === 'EXPERIENCE' ? [] : (await tx.selectFrom('criteria_item_ranks').select(['catalog_item_id', 'rank_value'])
    .where('criterion', '=', criterion).orderBy('catalog_item_id').execute()).map((r) => ({ catalogItemId: r.catalog_item_id, rankValue: r.rank_value }));
  return {
    criterion,
    functionId: row?.function_id ?? null,
    fieldId: row?.field_id ?? null,
    ranks,
    fieldMap: row?.field_map ? (JSON.parse(row.field_map) as ExperienceFieldMap) : null,
    updatedAt: row?.updated_at ?? null,
  };
}

const auditView = (s: CriterionSourceDto): AuditData => ({ functionId: s.functionId, fieldId: s.fieldId, ranks: s.ranks, fieldMap: s.fieldMap });

export const listCriteriaSources = (): Promise<CriterionSourceDto[]> =>
  getDb().transaction().execute(async (tx) => Promise.all(CRITERION_CODES.map((c) => loadSource(tx, c))));

export async function getCriterionSource(criterion: CriterionCode): Promise<CriterionSourceDto> {
  return getDb().transaction().execute((tx) => loadSource(tx, criterion));
}

async function saveSource(tx: Tx, actorId: number, criterion: CriterionCode, values: { functionId: number; fieldId: number | null; fieldMap: string | null }): Promise<CriterionSourceDto> {
  const before = await loadSource(tx, criterion);
  const row = { function_id: values.functionId, field_id: values.fieldId, field_map: values.fieldMap, updated_at: new Date().toISOString(), updated_by: actorId };
  if (before.functionId === null) await tx.insertInto('criteria_sources').values({ criterion, ...row }).execute();
  else await tx.updateTable('criteria_sources').set(row).where('criterion', '=', criterion).execute();
  return before;
}

/** Số chức vụ có tiêu chuẩn chọn chứng chỉ không thuộc danh mục `catalogId`. */
async function positionsUsingOtherCatalog(tx: Tx, catalogId: number): Promise<number> {
  const rows = await tx.selectFrom('position_standard_certs as c').innerJoin('function_catalog_items as i', 'i.id', 'c.catalog_item_id')
    .select('c.position_id').where('i.catalog_id', '!=', catalogId).distinct().execute();
  return rows.length;
}

/** Đổi nguồn chứng chỉ khi tiêu chuẩn đang chọn chứng chỉ của danh mục khác → 409 `SOURCE_IN_USE`. */
async function assertCertSourceNotInUse(tx: Tx, newCatalogId: number): Promise<void> {
  const affected = await positionsUsingOtherCatalog(tx, newCatalogId);
  if (affected > 0) {
    throw conflict(`Không đổi được nguồn: ${affected} chức vụ đang chọn chứng chỉ của danh mục hiện tại, hãy bỏ chứng chỉ trong tiêu chuẩn trước`,
      { criterion: 'MGMT_CERT', positions: affected }, 'SOURCE_IN_USE');
  }
}

async function replaceRanks(tx: Tx, criterion: CriterionCode, ranks: { catalogItemId: number; rankValue: number }[]): Promise<void> {
  await tx.deleteFrom('criteria_item_ranks').where('criterion', '=', criterion).execute();
  if (ranks.length > 0) {
    await tx.insertInto('criteria_item_ranks').values(ranks.map((r) => ({ criterion, catalog_item_id: r.catalogItemId, rank_value: r.rankValue }))).execute();
  }
}

export async function setCatalogSource(actorId: number, criterion: CriterionCode, input: z.infer<typeof catalogSourceSchema>): Promise<CriterionSourceDto> {
  const ranked = criterion !== 'MGMT_CERT';
  if (ranked && input.ranks === undefined) throw badRequest('ranks phải là danh sách', { ranks: 'ranks phải là danh sách' });
  return getDb().transaction().execute(async (tx) => {
    await liveFunction(tx, input.functionId);
    const options = await checkedField(tx, input.functionId, input.fieldId, 'fieldId', 'catalog', 'trường danh mục riêng (catalog)');
    const ranks = ranked ? input.ranks ?? [] : [];
    const itemIds = ranks.map((r) => r.catalogItemId);
    if (new Set(itemIds).size !== itemIds.length) throw badRequest('Một mục chỉ được xếp bậc một lần', { ranks: 'Mục bị trùng trong danh sách bậc' });
    await assertItemsInCatalog(tx, options.catalogId as number, itemIds, 'ranks');
    if (!ranked) await assertCertSourceNotInUse(tx, options.catalogId as number);
    const before = await saveSource(tx, actorId, criterion, { functionId: input.functionId, fieldId: input.fieldId, fieldMap: null });
    if (ranked) await replaceRanks(tx, criterion, ranks);
    const after = await loadSource(tx, criterion);
    await audit(tx, { userId: actorId, action: before.functionId === null ? 'CREATE' : 'UPDATE', entity: 'criteriaSource', entityId: null, before: before.functionId === null ? null : auditView(before), after: auditView(after) });
    return after;
  });
}

export async function setExperienceSource(actorId: number, input: z.infer<typeof experienceSourceSchema>): Promise<CriterionSourceDto> {
  return getDb().transaction().execute(async (tx) => {
    const { functionId } = input;
    const map = input.fieldMap;
    await liveFunction(tx, functionId);
    await checkedField(tx, functionId, map.fromFieldId, 'fieldMap.fromFieldId', 'date', 'trường ngày (date)');
    await checkedField(tx, functionId, map.toFieldId, 'fieldMap.toFieldId', 'date', 'trường ngày (date)');
    await checkedField(tx, functionId, map.positionFieldId, 'fieldMap.positionFieldId', 'lookup', 'trường danh mục hệ thống Chức vụ (lookup POSITION)', 'POSITION');
    const typeFieldId = map.typeFieldId ?? null;
    const excluded = [...new Set(map.excludedTypeItemIds)];
    if (typeFieldId === null && excluded.length > 0) throw badRequest('Cần chọn trường Loại để loại trừ', { 'fieldMap.typeFieldId': 'Chọn trường Loại khi có loại bị loại' });
    if (typeFieldId !== null) {
      const options = await checkedField(tx, functionId, typeFieldId, 'fieldMap.typeFieldId', 'catalog', 'trường danh mục riêng (catalog)');
      await assertItemsInCatalog(tx, options.catalogId as number, excluded, 'fieldMap.excludedTypeItemIds');
    }
    const fieldMap: ExperienceFieldMap = { fromFieldId: map.fromFieldId, toFieldId: map.toFieldId, positionFieldId: map.positionFieldId, typeFieldId, excludedTypeItemIds: excluded };
    const before = await saveSource(tx, actorId, 'EXPERIENCE', { functionId, fieldId: null, fieldMap: JSON.stringify(fieldMap) });
    const after = await loadSource(tx, 'EXPERIENCE');
    await audit(tx, { userId: actorId, action: before.functionId === null ? 'CREATE' : 'UPDATE', entity: 'criteriaSource', entityId: null, before: before.functionId === null ? null : auditView(before), after: auditView(after) });
    return after;
  });
}

/** Chặn xóa chức năng/trường đang là nguồn tiêu chí (409). */
export async function assertNotCriteriaSource(tx: Tx, target: { functionId: number; fieldId?: number }): Promise<void> {
  const sources = await tx.selectFrom('criteria_sources').selectAll().execute();
  for (const s of sources) {
    const used = target.fieldId === undefined
      ? s.function_id === target.functionId
      : s.field_id === target.fieldId || mappedFieldIds(s.field_map).includes(target.fieldId);
    if (used) throw conflict(`Đang là nguồn tiêu chí "${CRITERION_LABELS[s.criterion]}", hãy đổi nguồn trước khi xóa`, { criterion: s.criterion });
  }
}

function mappedFieldIds(fieldMap: string | null): number[] {
  if (!fieldMap) return [];
  const map = JSON.parse(fieldMap) as ExperienceFieldMap;
  return [map.fromFieldId, map.toFieldId, map.positionFieldId, ...(map.typeFieldId ? [map.typeFieldId] : [])];
}

const CRITERION_LABELS: Record<CriterionCode, string> = { PRO: 'Trình độ chuyên môn', POLITICAL: 'Lý luận chính trị', MGMT_CERT: 'Chứng chỉ quản lý', EXPERIENCE: 'Kinh nghiệm' };

export function parseCriterion(raw: string): CriterionCode {
  if (!(CRITERION_CODES as readonly string[]).includes(raw)) throw notFound('Không có tiêu chí này');
  return raw as CriterionCode;
}
