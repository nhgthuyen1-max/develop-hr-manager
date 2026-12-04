import type { CertMode } from '../../db/schema';
import { getDb } from '../../db/connection';
import { audit, type AuditData } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import type { Tx } from '../../lib/soft-delete';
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
  certMode: CertMode;
  certItemIds: number[];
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
  const certs = await tx.selectFrom('position_standard_certs').select(['position_id', 'catalog_item_id']).orderBy('catalog_item_id').execute();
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
      certMode: s?.cert_mode ?? 'NONE',
      certItemIds: certs.filter((c) => c.position_id === p.id).map((c) => c.catalog_item_id),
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
async function assertRankedItems(tx: Tx, criterion: 'PRO' | 'POLITICAL' | 'MGMT_CERT', label: string, key: string, itemIds: number[]): Promise<void> {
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

function assertCertRule(input: StandardInput): number[] {
  const certIds = [...new Set(input.certItemIds)];
  const fail = (message: string) => badRequest(message, { certItemIds: message });
  if (input.certMode === 'NONE' && certIds.length > 0) throw fail('Không yêu cầu chứng chỉ thì không chọn chứng chỉ');
  if (input.certMode === 'ANY' && certIds.length === 0) throw fail('Chọn ít nhất 1 chứng chỉ');
  if (input.certMode === 'SPECIFIC' && certIds.length !== 1) throw fail('Chọn đúng 1 chứng chỉ bắt buộc');
  return certIds;
}

const auditView = (d: PositionStandardDto): AuditData => ({
  minProItemId: d.minProItemId, minPoliticalItemId: d.minPoliticalItemId, certMode: d.certMode, certItemIds: d.certItemIds,
  requireLowerExperience: d.requireLowerExperience, minLowerYears: d.minLowerYears, note: d.note,
});

export async function saveStandard(actorId: number, positionId: number, input: StandardInput): Promise<PositionStandardDto> {
  return getDb().transaction().execute(async (tx) => {
    const before = await loadOne(tx, positionId);
    const certIds = assertCertRule(input);
    await assertRankedItems(tx, 'PRO', 'Trình độ chuyên môn', 'minProItemId', input.minProItemId === null ? [] : [input.minProItemId]);
    await assertRankedItems(tx, 'POLITICAL', 'Lý luận chính trị', 'minPoliticalItemId', input.minPoliticalItemId === null ? [] : [input.minPoliticalItemId]);
    await assertRankedItems(tx, 'MGMT_CERT', 'Chứng chỉ quản lý', 'certItemIds', certIds);
    if (input.version !== undefined && input.version !== before.version) {
      throw conflict('Tiêu chuẩn đã được người khác thay đổi, hãy tải lại', { version: before.version }, 'VERSION_CONFLICT');
    }
    const values = {
      min_pro_item_id: input.minProItemId,
      min_political_item_id: input.minPoliticalItemId,
      cert_mode: input.certMode,
      require_lower_experience: (input.requireLowerExperience ? 1 : 0) as 0 | 1,
      min_lower_years: input.minLowerYears,
      note: input.note,
      updated_at: new Date().toISOString(),
      updated_by: actorId,
    };
    if (before.configured) await tx.updateTable('position_standards').set({ ...values, version: before.version + 1 }).where('position_id', '=', positionId).execute();
    else await tx.insertInto('position_standards').values({ position_id: positionId, ...values }).execute();
    await tx.deleteFrom('position_standard_certs').where('position_id', '=', positionId).execute();
    if (certIds.length > 0) await tx.insertInto('position_standard_certs').values(certIds.map((c) => ({ position_id: positionId, catalog_item_id: c }))).execute();
    const after = await loadOne(tx, positionId);
    await audit(tx, { userId: actorId, action: before.configured ? 'UPDATE' : 'CREATE', entity: 'positionStandard', entityId: positionId, before: before.configured ? auditView(before) : null, after: auditView(after) });
    return after;
  });
}
