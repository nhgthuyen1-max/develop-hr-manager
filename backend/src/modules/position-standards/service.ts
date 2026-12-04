import { getDb } from '../../db/connection';
import { audit, type AuditData } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { normalize } from '../../lib/normalize';
import type { Tx } from '../../lib/soft-delete';
import { findCertSource } from '../planning/cert-source';
import { findMajorSource } from '../planning/major-source';
import { DEFAULT_GROUP_NAME, loadGroup, loadGroupsByPosition, type GroupDto } from './groups-store';
import { assertCertGroups, assertCertItems, assertProOptions, assertRankedItems } from './validation';
import type { CreateGroupInput, DefaultGroupInput, DeleteGroupInput, UpdateGroupInput } from './schemas';

export type { GroupDto } from './groups-store';
export { findGroupFor } from './groups-store';

export interface PositionStandardDto {
  positionId: number;
  code: string;
  name: string;
  rankLevel: number;
  isActive: boolean;
  /** true ⇔ nhóm mặc định đã lưu. */
  configured: boolean;
  /** Nhóm mặc định đứng đầu (chưa lưu → `id = null`), sau đó các nhóm tự đặt theo thứ tự, tên. */
  groups: GroupDto[];
}

interface PositionRow { id: number; code: string; name: string; rank_level: number | null; is_active: number }

const NO_RANK_MESSAGE = 'Chức vụ chưa có cấp bậc, hãy gán cấp bậc trước khi khai báo tiêu chuẩn';
const MAX_CUSTOM_GROUPS = 30;

const toDto = (p: PositionRow, groups: GroupDto[]): PositionStandardDto => ({
  positionId: p.id, code: p.code, name: p.name, rankLevel: p.rank_level as number, isActive: p.is_active === 1,
  configured: groups.some((g) => g.isDefault && g.configured), groups,
});

const rankedPositions = (tx: Tx) =>
  tx.selectFrom('lookup_items').select(['id', 'code', 'name', 'rank_level', 'is_active'])
    .where('type', '=', 'POSITION').where('deleted_at', 'is', null).where('rank_level', 'is not', null);

/** Mọi chức vụ có cấp, theo cấp tăng dần rồi tên, kèm các nhóm tiêu chuẩn. */
export async function listStandards(): Promise<PositionStandardDto[]> {
  return getDb().transaction().execute(async (tx) => {
    const positions = await rankedPositions(tx).orderBy('rank_level').orderBy('name').orderBy('id').execute();
    const groups = await loadGroupsByPosition(tx, positions.map((p) => p.id));
    return positions.map((p) => toDto(p, groups.get(p.id) as GroupDto[]));
  });
}

async function requirePosition(tx: Tx, positionId: number): Promise<PositionRow> {
  const position = await tx.selectFrom('lookup_items').select(['id', 'code', 'name', 'rank_level', 'is_active'])
    .where('id', '=', positionId).where('type', '=', 'POSITION').where('deleted_at', 'is', null).executeTakeFirst();
  if (!position) throw notFound('Không tìm thấy chức vụ');
  if (position.rank_level === null) throw conflict(NO_RANK_MESSAGE, { positionId }, 'POSITION_NO_RANK');
  return position;
}

async function loadOne(tx: Tx, positionId: number): Promise<PositionStandardDto> {
  const position = await requirePosition(tx, positionId);
  return toDto(position, (await loadGroupsByPosition(tx, [positionId])).get(positionId) as GroupDto[]);
}

export const getStandard = (positionId: number): Promise<PositionStandardDto> => getDb().transaction().execute((tx) => loadOne(tx, positionId));

const versionConflict = (current: number) => conflict('Tiêu chuẩn đã được người khác thay đổi, hãy tải lại', { version: current }, 'VERSION_CONFLICT');

const auditView = (g: GroupDto): AuditData => ({
  groupId: g.id, groupName: g.name, isDefault: g.isDefault, departmentIds: g.departments.map((d) => d.id).sort((a, b) => a - b),
  proOptions: g.proOptions, minPoliticalItemId: g.minPoliticalItemId, certAnyItemIds: g.certAnyItemIds, certAllItemIds: g.certAllItemIds,
  requireLowerExperience: g.requireLowerExperience, minLowerYears: g.minLowerYears, note: g.note,
});
const AUDIT_IDENTITY_KEYS = ['groupId', 'groupName', 'isDefault'];

// ---------------------------------------------------------------- ghi tiêu chí

type Criteria = Omit<DefaultGroupInput, 'version'>;

/** Kiểm tra mọi tiêu chí (400 theo trường); `before` là nhóm hiện có (null khi tạo) để giữ mục đang ẩn đã chọn. */
async function validateCriteria(tx: Tx, input: Criteria, before: GroupDto | null): Promise<void> {
  const certs = assertCertGroups(input);
  await assertProOptions(tx, input.proOptions, before);
  await assertRankedItems(tx, 'POLITICAL', 'Lý luận chính trị', 'minPoliticalItemId', input.minPoliticalItemId === null ? [] : [input.minPoliticalItemId]);
  const alreadyChosen = new Set([...(before?.certAnyItemIds ?? []), ...(before?.certAllItemIds ?? [])]);
  await assertCertItems(tx, 'certAnyItemIds', certs.any, alreadyChosen);
  await assertCertItems(tx, 'certAllItemIds', certs.all, alreadyChosen);
}

/** Thay toàn bộ phương án, chuyên ngành, chứng chỉ của nhóm bằng dữ liệu mới. */
async function replaceCriteriaRows(tx: Tx, groupId: number, input: Criteria): Promise<void> {
  await tx.deleteFrom('position_standard_pro_majors').where('group_id', '=', groupId).execute();
  await tx.deleteFrom('position_standard_pro_options').where('group_id', '=', groupId).execute();
  await tx.deleteFrom('position_standard_certs').where('group_id', '=', groupId).execute();
  for (const [index, option] of input.proOptions.entries()) {
    const slot = index + 1;
    await tx.insertInto('position_standard_pro_options').values({ group_id: groupId, slot, min_item_id: option.minItemId }).execute();
    if (option.majorItemIds.length > 0) {
      await tx.insertInto('position_standard_pro_majors').values(option.majorItemIds.map((id) => ({ group_id: groupId, slot, catalog_item_id: id }))).execute();
    }
  }
  const certRows = [
    ...input.certAnyItemIds.map((c) => ({ group_id: groupId, cert_group: 'ANY' as const, catalog_item_id: c })),
    ...input.certAllItemIds.map((c) => ({ group_id: groupId, cert_group: 'ALL' as const, catalog_item_id: c })),
  ];
  if (certRows.length > 0) await tx.insertInto('position_standard_certs').values(certRows).execute();
}

const criteriaColumns = (input: Criteria, actorId: number) => ({
  min_political_item_id: input.minPoliticalItemId,
  require_lower_experience: (input.requireLowerExperience ? 1 : 0) as 0 | 1,
  min_lower_years: input.minLowerYears,
  note: input.note,
  updated_at: new Date().toISOString(),
  updated_by: actorId,
});

// ---------------------------------------------------------------- nhóm tự đặt: tên, khoa/phòng

const fieldError = (key: string, message: string) => badRequest(message, { [key]: message });

/** Tên 1–100 ký tự (đã kiểm ở schema), không trùng tên nhóm khác của chức vụ (so không dấu) và không trùng tên nhóm mặc định. */
async function assertGroupName(tx: Tx, positionId: number, name: string, exceptGroupId: number | null): Promise<void> {
  const rows = await tx.selectFrom('position_standard_groups').select(['id', 'name']).where('position_id', '=', positionId).execute();
  const wanted = normalize(name);
  const taken = normalize(DEFAULT_GROUP_NAME) === wanted || rows.some((r) => r.id !== exceptGroupId && normalize(r.name) === wanted);
  if (taken) throw fieldError('name', 'Tên nhóm đã tồn tại trong chức vụ này');
}

/** Khoa/phòng phải tồn tại, không trùng; khoa MỚI thêm (chưa có trong nhóm) phải đang hiện và chưa xóa. */
async function assertDepartments(tx: Tx, ids: number[], current: ReadonlySet<number>): Promise<void> {
  if (new Set(ids).size !== ids.length) throw fieldError('departmentIds', 'Khoa/phòng bị trùng trong danh sách');
  const rows = await tx.selectFrom('departments').select(['id', 'is_active', 'deleted_at']).where('id', 'in', ids).execute();
  if (rows.length !== ids.length) throw fieldError('departmentIds', 'Có khoa/phòng không tồn tại');
  if (rows.some((r) => !current.has(r.id) && (r.is_active !== 1 || r.deleted_at !== null))) {
    throw fieldError('departmentIds', 'Không thể thêm khoa/phòng đang ẩn hoặc đã xóa');
  }
}

/** 409 nếu có khoa/phòng đã thuộc nhóm tự đặt KHÁC của cùng chức vụ. */
async function assertDepartmentsFree(tx: Tx, positionId: number, ids: number[], groupId: number | null): Promise<void> {
  const taken = await tx.selectFrom('position_standard_group_departments as g')
    .innerJoin('position_standard_groups as s', 's.id', 'g.group_id').innerJoin('departments as d', 'd.id', 'g.department_id')
    .select(['d.id as departmentId', 'd.name as departmentName', 's.id as groupId', 's.name as groupName'])
    .where('g.position_id', '=', positionId).where('g.department_id', 'in', ids).orderBy('d.id').execute();
  const other = taken.find((t) => t.groupId !== groupId);
  if (!other) return;
  const message = `Khoa/phòng "${other.departmentName}" đã thuộc nhóm "${other.groupName}" của chức vụ này`;
  throw conflict(message, { departmentIds: message, departmentId: other.departmentId, departmentName: other.departmentName, groupId: other.groupId, groupName: other.groupName }, 'DEPARTMENT_IN_OTHER_GROUP');
}

async function replaceDepartments(tx: Tx, positionId: number, groupId: number, ids: number[]): Promise<void> {
  await tx.deleteFrom('position_standard_group_departments').where('group_id', '=', groupId).execute();
  await tx.insertInto('position_standard_group_departments').values(ids.map((id) => ({ group_id: groupId, position_id: positionId, department_id: id }))).execute();
}

async function requireGroup(tx: Tx, positionId: number, groupId: number): Promise<GroupDto> {
  const owner = await tx.selectFrom('position_standard_groups').select('position_id').where('id', '=', groupId).executeTakeFirst();
  const group = owner?.position_id === positionId ? await loadGroup(tx, groupId) : null;
  if (!group) throw notFound('Không tìm thấy nhóm tiêu chuẩn');
  return group;
}

// ---------------------------------------------------------------- thao tác

/** Tạo hoặc sửa nhóm mặc định (`version` 0/bỏ trống khi chưa có). */
export async function saveDefaultGroup(actorId: number, positionId: number, input: DefaultGroupInput): Promise<PositionStandardDto> {
  return getDb().transaction().execute(async (tx) => {
    const position = await requirePosition(tx, positionId);
    const groups = (await loadGroupsByPosition(tx, [positionId])).get(positionId) as GroupDto[];
    const before = groups.find((g) => g.isDefault) as GroupDto;
    await validateCriteria(tx, input, before.configured ? before : null);
    if (input.version !== undefined && input.version !== before.version) throw versionConflict(before.version);
    let groupId = before.id;
    if (groupId === null) {
      const inserted = await tx.insertInto('position_standard_groups')
        .values({ position_id: position.id, is_default: 1, name: DEFAULT_GROUP_NAME, sort_order: 0, ...criteriaColumns(input, actorId) })
        .returning('id').executeTakeFirstOrThrow();
      groupId = inserted.id;
    } else {
      await tx.updateTable('position_standard_groups').set({ ...criteriaColumns(input, actorId), version: before.version + 1 }).where('id', '=', groupId).execute();
    }
    await replaceCriteriaRows(tx, groupId, input);
    const after = (await loadGroup(tx, groupId)) as GroupDto;
    await audit(tx, {
      userId: actorId, action: before.configured ? 'UPDATE' : 'CREATE', entity: 'positionStandard', entityId: positionId,
      before: before.configured ? auditView(before) : null, after: auditView(after), alwaysKeys: AUDIT_IDENTITY_KEYS,
    });
    return loadOne(tx, positionId);
  });
}

export async function createGroup(actorId: number, positionId: number, input: CreateGroupInput): Promise<PositionStandardDto & { groupId: number }> {
  return getDb().transaction().execute(async (tx) => {
    await requirePosition(tx, positionId);
    const existing = await tx.selectFrom('position_standard_groups').select(['id', 'sort_order']).where('position_id', '=', positionId).where('is_default', '=', 0).execute();
    if (existing.length >= MAX_CUSTOM_GROUPS) throw fieldError('name', `Mỗi chức vụ có tối đa ${MAX_CUSTOM_GROUPS} nhóm khoa/phòng`);
    await assertGroupName(tx, positionId, input.name, null);
    await assertDepartments(tx, input.departmentIds, new Set());
    await validateCriteria(tx, input, null);
    await assertDepartmentsFree(tx, positionId, input.departmentIds, null);
    const sortOrder = existing.reduce((max, g) => Math.max(max, g.sort_order), 0) + 1;
    const inserted = await tx.insertInto('position_standard_groups')
      .values({ position_id: positionId, is_default: 0, name: input.name, sort_order: sortOrder, ...criteriaColumns(input, actorId) })
      .returning('id').executeTakeFirstOrThrow();
    await replaceDepartments(tx, positionId, inserted.id, input.departmentIds);
    await replaceCriteriaRows(tx, inserted.id, input);
    const after = (await loadGroup(tx, inserted.id)) as GroupDto;
    await audit(tx, { userId: actorId, action: 'CREATE', entity: 'positionStandard', entityId: positionId, before: null, after: auditView(after) });
    return { ...(await loadOne(tx, positionId)), groupId: inserted.id };
  });
}

export async function updateGroup(actorId: number, positionId: number, groupId: number, input: UpdateGroupInput): Promise<PositionStandardDto> {
  return getDb().transaction().execute(async (tx) => {
    await requirePosition(tx, positionId);
    const before = await requireGroup(tx, positionId, groupId);
    if (before.isDefault) throw fieldError('groupId', 'Nhóm mặc định chỉ sửa qua /groups/default');
    await assertGroupName(tx, positionId, input.name, groupId);
    await assertDepartments(tx, input.departmentIds, new Set(before.departments.map((d) => d.id)));
    await validateCriteria(tx, input, before);
    if (input.version !== undefined && input.version !== before.version) throw versionConflict(before.version);
    await assertDepartmentsFree(tx, positionId, input.departmentIds, groupId);
    await tx.updateTable('position_standard_groups').set({ ...criteriaColumns(input, actorId), name: input.name, version: before.version + 1 }).where('id', '=', groupId).execute();
    await replaceDepartments(tx, positionId, groupId, input.departmentIds);
    await replaceCriteriaRows(tx, groupId, input);
    const after = (await loadGroup(tx, groupId)) as GroupDto;
    await audit(tx, { userId: actorId, action: 'UPDATE', entity: 'positionStandard', entityId: positionId, before: auditView(before), after: auditView(after), alwaysKeys: AUDIT_IDENTITY_KEYS });
    return loadOne(tx, positionId);
  });
}

/** Xóa nhóm tự đặt; các khoa/phòng của nhóm quay về nhóm mặc định. Nhóm mặc định → 400. */
export async function deleteGroup(actorId: number, positionId: number, groupId: number, input: DeleteGroupInput): Promise<{ id: number; deleted: true }> {
  return getDb().transaction().execute(async (tx) => {
    await requirePosition(tx, positionId);
    const before = await requireGroup(tx, positionId, groupId);
    if (before.isDefault) throw fieldError('groupId', 'Không thể xóa nhóm mặc định');
    if (input.version !== before.version) throw versionConflict(before.version);
    await tx.deleteFrom('position_standard_pro_majors').where('group_id', '=', groupId).execute();
    await tx.deleteFrom('position_standard_pro_options').where('group_id', '=', groupId).execute();
    await tx.deleteFrom('position_standard_certs').where('group_id', '=', groupId).execute();
    await tx.deleteFrom('position_standard_group_departments').where('group_id', '=', groupId).execute();
    await tx.deleteFrom('position_standard_groups').where('id', '=', groupId).execute();
    await audit(tx, { userId: actorId, action: 'DELETE', entity: 'positionStandard', entityId: positionId, before: auditView(before), after: null });
    return { id: groupId, deleted: true };
  });
}

// ---------------------------------------------------------------- nguồn chứng chỉ, chuyên ngành

export interface CertSourceDto {
  /** `null` = chưa có chức năng "Chứng chỉ quản lý" (hoặc chức năng không có trường danh mục). */
  functionId: number | null;
  fieldId: number | null;
  /** Mọi mục chưa xóa của danh mục nguồn (kể cả đang ẩn), sắp theo tên. */
  items: { id: number; code: string; name: string; isActive: boolean }[];
}

type SourceItem = CertSourceDto['items'][number];

async function catalogItems(tx: Tx, catalogId: number): Promise<SourceItem[]> {
  const rows = await tx.selectFrom('function_catalog_items').select(['id', 'code', 'name', 'is_active'])
    .where('catalog_id', '=', catalogId).where('deleted_at', 'is', null).execute();
  return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, isActive: r.is_active === 1 })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

/** Danh sách chứng chỉ để chọn trong tiêu chuẩn: lấy từ chức năng "Chứng chỉ quản lý" (xem `findCertSource`). */
export async function getCertSource(): Promise<CertSourceDto> {
  return getDb().transaction().execute(async (tx) => {
    const source = await findCertSource(tx);
    if (!source) return { functionId: null, fieldId: null, items: [] };
    return { functionId: source.functionId, fieldId: source.fieldId, items: await catalogItems(tx, source.catalogId) };
  });
}

export interface MajorSourceDto {
  status: 'OK' | 'NO_PRO_SOURCE' | 'NO_MAJOR_FIELD';
  functionId: number | null;
  functionName: string | null;
  fieldId: number | null;
  catalogId: number | null;
  /** Mọi mục chưa xóa của danh mục "Chuyên ngành" (kể cả đang ẩn), sắp theo tên; rỗng khi `status` khác `OK`. */
  items: SourceItem[];
}

/** Danh mục "Chuyên ngành" để chọn trong tiêu chuẩn (xem `findMajorSource`). */
export async function getMajorSource(): Promise<MajorSourceDto> {
  return getDb().transaction().execute(async (tx) => {
    const source = await findMajorSource(tx);
    const items = source.catalogId === null ? [] : await catalogItems(tx, source.catalogId);
    return { status: source.status, functionId: source.functionId, functionName: source.functionName, fieldId: source.fieldId, catalogId: source.catalogId, items };
  });
}
