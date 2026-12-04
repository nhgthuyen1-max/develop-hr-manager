import type { CertGroup } from '../../db/schema';
import { getDb } from '../../db/connection';
import { audit, type AuditData } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import type { Tx } from '../../lib/soft-delete';
import { CERT_FUNCTION_NAME, findCertSource } from '../planning/cert-source';
import type { StandardInput } from './schemas';

export interface PositionStandardDto {
  positionId: number;
  code: string;
  name: string;
  rankLevel: number;
  isActive: boolean;
  /** false = chưa khai báo tiêu chuẩn (các trường còn lại là giá trị mặc định, version 0). */
  configured: boolean;
  minProItemId: number | null;
  minPoliticalItemId: number | null;
  /** Nhóm 1: có ít nhất 1 trong các chứng chỉ (rỗng = nhóm tắt). */
  certAnyItemIds: number[];
  /** Nhóm 2: phải có đủ các chứng chỉ (rỗng = nhóm tắt). */
  certAllItemIds: number[];
  requireLowerExperience: boolean;
  minLowerYears: number;
  note: string | null;
  version: number;
  updatedAt: string | null;
}

interface PositionRow { id: number; code: string; name: string; rank_level: number | null; is_active: number }

const NO_RANK_MESSAGE = 'Chức vụ chưa có cấp bậc, hãy gán cấp bậc trước khi khai báo tiêu chuẩn';

async function loadStandards(tx: Tx, positions: PositionRow[]): Promise<PositionStandardDto[]> {
  const standards = await tx.selectFrom('position_standards').selectAll().execute();
  const certs = await tx.selectFrom('position_standard_certs').select(['position_id', 'cert_group', 'catalog_item_id']).orderBy('catalog_item_id').execute();
  const certIds = (positionId: number, group: CertGroup) => certs.filter((c) => c.position_id === positionId && c.cert_group === group).map((c) => c.catalog_item_id);
  const byPosition = new Map(standards.map((s) => [s.position_id, s]));
  return positions.map((p) => {
    const s = byPosition.get(p.id);
    return {
      positionId: p.id,
      code: p.code,
      name: p.name,
      rankLevel: p.rank_level as number,
      isActive: p.is_active === 1,
      configured: s !== undefined,
      minProItemId: s?.min_pro_item_id ?? null,
      minPoliticalItemId: s?.min_political_item_id ?? null,
      certAnyItemIds: certIds(p.id, 'ANY'),
      certAllItemIds: certIds(p.id, 'ALL'),
      requireLowerExperience: s ? s.require_lower_experience === 1 : false,
      minLowerYears: s?.min_lower_years ?? 0,
      note: s?.note ?? null,
      version: s?.version ?? 0,
      updatedAt: s?.updated_at ?? null,
    };
  });
}

const rankedPositions = (tx: Tx) =>
  tx.selectFrom('lookup_items').select(['id', 'code', 'name', 'rank_level', 'is_active'])
    .where('type', '=', 'POSITION').where('deleted_at', 'is', null).where('rank_level', 'is not', null);

/** Mọi chức vụ có cấp, theo cấp tăng dần rồi tên, kèm cờ `configured`. */
export async function listStandards(): Promise<PositionStandardDto[]> {
  return getDb().transaction().execute(async (tx) =>
    loadStandards(tx, await rankedPositions(tx).orderBy('rank_level').orderBy('name').orderBy('id').execute()));
}

async function loadOne(tx: Tx, positionId: number): Promise<PositionStandardDto> {
  const position = await tx.selectFrom('lookup_items').select(['id', 'code', 'name', 'rank_level', 'is_active'])
    .where('id', '=', positionId).where('type', '=', 'POSITION').where('deleted_at', 'is', null).executeTakeFirst();
  if (!position) throw notFound('Không tìm thấy chức vụ');
  if (position.rank_level === null) throw conflict(NO_RANK_MESSAGE, { positionId }, 'POSITION_NO_RANK');
  return (await loadStandards(tx, [position]))[0];
}

export const getStandard = (positionId: number): Promise<PositionStandardDto> => getDb().transaction().execute((tx) => loadOne(tx, positionId));

/** Mục phải thuộc danh mục của trường nguồn và đã được xếp bậc; trả về lỗi theo trường nếu sai. */
async function assertRankedItems(tx: Tx, criterion: 'PRO' | 'POLITICAL', label: string, key: string, itemIds: number[]): Promise<void> {
  if (itemIds.length === 0) return;
  const source = await tx.selectFrom('criteria_sources').select('criterion').where('criterion', '=', criterion).executeTakeFirst();
  if (!source) throw badRequest(`Chưa đặt nguồn tiêu chí "${label}"`, { [key]: `Chưa đặt nguồn tiêu chí "${label}"` });
  const ranked = await tx.selectFrom('criteria_item_ranks as r')
    .innerJoin('function_catalog_items as i', 'i.id', 'r.catalog_item_id')
    .select('r.catalog_item_id').where('r.criterion', '=', criterion).where('i.deleted_at', 'is', null).where('r.catalog_item_id', 'in', itemIds).execute();
  if (ranked.length !== new Set(itemIds).size) {
    throw badRequest(`Có mục chưa được xếp bậc trong "${label}"`, { [key]: 'Chỉ chọn mục đã được xếp bậc' });
  }
}

const MAX_CERTS_PER_GROUP = 3;

/** Kiểm tra từng nhóm (≤ 3, không trùng) và giữa 2 nhóm (không trùng); lỗi trả theo tên trường. */
function assertCertGroups(input: StandardInput): { any: number[]; all: number[] } {
  const groups = [['certAnyItemIds', input.certAnyItemIds], ['certAllItemIds', input.certAllItemIds]] as const;
  for (const [key, ids] of groups) {
    const fail = (message: string) => badRequest(message, { [key]: message });
    if (ids.length > MAX_CERTS_PER_GROUP) throw fail(`Tối đa ${MAX_CERTS_PER_GROUP} chứng chỉ`);
    if (new Set(ids).size !== ids.length) throw fail('Chứng chỉ bị trùng trong nhóm');
  }
  const inAny = new Set(input.certAnyItemIds);
  if (input.certAllItemIds.some((id) => inAny.has(id))) {
    const message = 'Chứng chỉ không được nằm ở cả 2 nhóm';
    throw badRequest(message, { certAllItemIds: message });
  }
  return { any: input.certAnyItemIds, all: input.certAllItemIds };
}

/**
 * Chứng chỉ không cần xếp bậc: chỉ cần thuộc danh mục của chức năng "Chứng chỉ quản lý" (xem `findCertSource`) và chưa xóa.
 * Mục đang ẩn chỉ được giữ nếu tiêu chuẩn đã có sẵn mục đó.
 */
async function assertCertItems(tx: Tx, key: string, itemIds: number[], alreadyChosen: ReadonlySet<number>): Promise<void> {
  if (itemIds.length === 0) return;
  const fail = (message: string) => badRequest(message, { [key]: message });
  const source = await findCertSource(tx);
  if (!source) throw fail(`Chưa có chức năng "${CERT_FUNCTION_NAME}"`);
  const rows = await tx.selectFrom('function_catalog_items').select(['id', 'is_active'])
    .where('catalog_id', '=', source.catalogId).where('deleted_at', 'is', null).where('id', 'in', itemIds).execute();
  if (rows.length !== itemIds.length) throw fail('Chứng chỉ phải thuộc danh mục nguồn và chưa bị xóa');
  if (rows.some((r) => r.is_active !== 1 && !alreadyChosen.has(r.id))) throw fail('Chứng chỉ đang ẩn, không thể chọn thêm');
}

const auditView = (d: PositionStandardDto): AuditData => ({
  minProItemId: d.minProItemId, minPoliticalItemId: d.minPoliticalItemId, certAnyItemIds: d.certAnyItemIds, certAllItemIds: d.certAllItemIds,
  requireLowerExperience: d.requireLowerExperience, minLowerYears: d.minLowerYears, note: d.note,
});

export async function saveStandard(actorId: number, positionId: number, input: StandardInput): Promise<PositionStandardDto> {
  return getDb().transaction().execute(async (tx) => {
    const before = await loadOne(tx, positionId);
    const certs = assertCertGroups(input);
    await assertRankedItems(tx, 'PRO', 'Trình độ chuyên môn', 'minProItemId', input.minProItemId === null ? [] : [input.minProItemId]);
    await assertRankedItems(tx, 'POLITICAL', 'Lý luận chính trị', 'minPoliticalItemId', input.minPoliticalItemId === null ? [] : [input.minPoliticalItemId]);
    const alreadyChosen = new Set([...before.certAnyItemIds, ...before.certAllItemIds]);
    await assertCertItems(tx, 'certAnyItemIds', certs.any, alreadyChosen);
    await assertCertItems(tx, 'certAllItemIds', certs.all, alreadyChosen);
    if (input.version !== undefined && input.version !== before.version) {
      throw conflict('Tiêu chuẩn đã được người khác thay đổi, hãy tải lại', { version: before.version }, 'VERSION_CONFLICT');
    }
    const values = {
      min_pro_item_id: input.minProItemId,
      min_political_item_id: input.minPoliticalItemId,
      require_lower_experience: (input.requireLowerExperience ? 1 : 0) as 0 | 1,
      min_lower_years: input.minLowerYears,
      note: input.note,
      updated_at: new Date().toISOString(),
      updated_by: actorId,
    };
    if (before.configured) await tx.updateTable('position_standards').set({ ...values, version: before.version + 1 }).where('position_id', '=', positionId).execute();
    else await tx.insertInto('position_standards').values({ position_id: positionId, ...values }).execute();
    await tx.deleteFrom('position_standard_certs').where('position_id', '=', positionId).execute();
    const certRows = [...certs.any.map((c) => ({ cert_group: 'ANY' as const, catalog_item_id: c })), ...certs.all.map((c) => ({ cert_group: 'ALL' as const, catalog_item_id: c }))];
    if (certRows.length > 0) await tx.insertInto('position_standard_certs').values(certRows.map((r) => ({ position_id: positionId, ...r }))).execute();
    const after = await loadOne(tx, positionId);
    await audit(tx, { userId: actorId, action: before.configured ? 'UPDATE' : 'CREATE', entity: 'positionStandard', entityId: positionId, before: before.configured ? auditView(before) : null, after: auditView(after) });
    return after;
  });
}

export interface CertSourceDto {
  /** `null` = chưa có chức năng "Chứng chỉ quản lý" (hoặc chức năng không có trường danh mục). */
  functionId: number | null;
  fieldId: number | null;
  /** Mọi mục chưa xóa của danh mục nguồn (kể cả đang ẩn), sắp theo tên. */
  items: { id: number; code: string; name: string; isActive: boolean }[];
}

/** Danh sách chứng chỉ để chọn trong tiêu chuẩn: lấy từ chức năng "Chứng chỉ quản lý" (xem `findCertSource`). */
export async function getCertSource(): Promise<CertSourceDto> {
  return getDb().transaction().execute(async (tx) => {
    const source = await findCertSource(tx);
    if (!source) return { functionId: null, fieldId: null, items: [] };
    const rows = await tx.selectFrom('function_catalog_items').select(['id', 'code', 'name', 'is_active'])
      .where('catalog_id', '=', source.catalogId).where('deleted_at', 'is', null).execute();
    const items = rows.map((r) => ({ id: r.id, code: r.code, name: r.name, isActive: r.is_active === 1 }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    return { functionId: source.functionId, fieldId: source.fieldId, items };
  });
}
