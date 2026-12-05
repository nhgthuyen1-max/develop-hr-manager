import type { Selectable } from 'kysely';
import type { CertGroup, PositionStandardGroupsTable } from '../../db/schema';
import type { Tx } from '../../lib/soft-delete';
import { DEFAULT_GROUP_NAME } from '../../db/migrations/008_standard_groups';

export { DEFAULT_GROUP_NAME };

export interface GroupDepartmentDto {
  id: number;
  name: string;
  unitName: string;
  isActive: boolean;
  deleted: boolean;
}

export interface ProOptionDto {
  minItemId: number;
  majorItemIds: number[];
}

/** Một nhóm tiêu chuẩn; `id = null` là nhóm mặc định chưa lưu (các tiêu chí là giá trị mặc định, version 0). */
export interface GroupDto {
  id: number | null;
  isDefault: boolean;
  name: string;
  /** Rỗng với nhóm mặc định (nhóm mặc định áp dụng cho mọi khoa/phòng không thuộc nhóm tự đặt). */
  departments: GroupDepartmentDto[];
  proOptions: ProOptionDto[];
  minPoliticalItemId: number | null;
  /** Nhóm 1: có ít nhất 1 trong các chứng chỉ (rỗng = nhóm tắt). */
  certAnyItemIds: number[];
  /** Nhóm 2: phải có đủ các chứng chỉ (rỗng = nhóm tắt). */
  certAllItemIds: number[];
  requireLowerExperience: boolean;
  minLowerYears: number;
  note: string | null;
  configured: boolean;
  version: number;
  updatedAt: string | null;
}

type GroupRow = Selectable<PositionStandardGroupsTable>;

export const emptyDefaultGroup = (): GroupDto => ({
  id: null, isDefault: true, name: DEFAULT_GROUP_NAME, departments: [], proOptions: [], minPoliticalItemId: null, certAnyItemIds: [], certAllItemIds: [],
  requireLowerExperience: false, minLowerYears: 0, note: null, configured: false, version: 0, updatedAt: null,
});

const bucket = <T>(rows: T[], key: (row: T) => number): Map<number, T[]> => {
  const map = new Map<number, T[]>();
  for (const row of rows) map.set(key(row), [...(map.get(key(row)) ?? []), row]);
  return map;
};

/** Nạp chi tiết (khoa/phòng, phương án, chuyên ngành, chứng chỉ) cho các nhóm; 5 truy vấn bất kể số nhóm. */
async function hydrate(tx: Tx, rows: GroupRow[]): Promise<GroupDto[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const departments = await tx.selectFrom('position_standard_group_departments as g')
    .innerJoin('departments as d', 'd.id', 'g.department_id').innerJoin('units as u', 'u.id', 'd.unit_id')
    .select(['g.group_id', 'd.id', 'd.name', 'u.name as unit_name', 'd.is_active', 'd.deleted_at'])
    .where('g.group_id', 'in', ids).orderBy('u.name').orderBy('d.name').orderBy('d.id').execute();
  const options = await tx.selectFrom('position_standard_pro_options').selectAll().where('group_id', 'in', ids).orderBy('slot').execute();
  const majors = await tx.selectFrom('position_standard_pro_majors').selectAll().where('group_id', 'in', ids).orderBy('catalog_item_id').execute();
  const certs = await tx.selectFrom('position_standard_certs').selectAll().where('group_id', 'in', ids).orderBy('catalog_item_id').execute();
  const deptBy = bucket(departments, (d) => d.group_id);
  const optionBy = bucket(options, (o) => o.group_id);
  const majorBy = bucket(majors, (m) => m.group_id);
  const certBy = bucket(certs, (c) => c.group_id);
  const certIds = (groupId: number, group: CertGroup) => (certBy.get(groupId) ?? []).filter((c) => c.cert_group === group).map((c) => c.catalog_item_id);
  return rows.map((r) => ({
    id: r.id,
    isDefault: r.is_default === 1,
    name: r.name,
    departments: (deptBy.get(r.id) ?? []).map((d) => ({ id: d.id, name: d.name, unitName: d.unit_name, isActive: d.is_active === 1, deleted: d.deleted_at !== null })),
    proOptions: (optionBy.get(r.id) ?? []).map((o) => ({
      minItemId: o.min_item_id,
      majorItemIds: (majorBy.get(r.id) ?? []).filter((m) => m.slot === o.slot).map((m) => m.catalog_item_id),
    })),
    minPoliticalItemId: r.min_political_item_id,
    certAnyItemIds: certIds(r.id, 'ANY'),
    certAllItemIds: certIds(r.id, 'ALL'),
    requireLowerExperience: r.require_lower_experience === 1,
    minLowerYears: r.min_lower_years,
    note: r.note,
    configured: true,
    version: r.version,
    updatedAt: r.updated_at,
  }));
}

/** Nhóm của các chức vụ (hoặc mọi chức vụ nếu `positionIds` bỏ trống): nhóm mặc định đứng đầu (chưa lưu → bản rỗng), sau đó theo sort_order, tên. */
export async function loadGroupsByPosition(tx: Tx, positionIds: number[]): Promise<Map<number, GroupDto[]>> {
  const query = tx.selectFrom('position_standard_groups').selectAll();
  const rows = await (positionIds.length === 1 ? query.where('position_id', '=', positionIds[0]) : query)
    .orderBy('position_id').orderBy('is_default', 'desc').orderBy('sort_order').orderBy('name').orderBy('id').execute();
  const dtos = await hydrate(tx, rows);
  const byPosition = new Map<number, GroupDto[]>();
  rows.forEach((row, i) => byPosition.set(row.position_id, [...(byPosition.get(row.position_id) ?? []), dtos[i]]));
  for (const positionId of positionIds) {
    const groups = byPosition.get(positionId) ?? [];
    byPosition.set(positionId, groups.some((g) => g.isDefault) ? groups : [emptyDefaultGroup(), ...groups]);
  }
  return byPosition;
}

export async function loadGroup(tx: Tx, groupId: number): Promise<GroupDto | null> {
  const row = await tx.selectFrom('position_standard_groups').selectAll().where('id', '=', groupId).executeTakeFirst();
  return row ? (await hydrate(tx, [row]))[0] : null;
}

/** Nhóm áp dụng cho (chức vụ, khoa/phòng): nhóm tự đặt chứa khoa/phòng, nếu không có thì nhóm mặc định (có thể chưa lưu). */
export async function findGroupFor(tx: Tx, positionId: number, departmentId: number): Promise<GroupDto> {
  const own = await tx.selectFrom('position_standard_group_departments').select('group_id')
    .where('position_id', '=', positionId).where('department_id', '=', departmentId).executeTakeFirst();
  const row = await tx.selectFrom('position_standard_groups').selectAll()
    .where((eb) => (own ? eb('id', '=', own.group_id) : eb.and([eb('position_id', '=', positionId), eb('is_default', '=', 1)]))).executeTakeFirst();
  return row ? (await hydrate(tx, [row]))[0] : emptyDefaultGroup();
}
