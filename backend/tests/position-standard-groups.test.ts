import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { releaseImport, tryAcquireImport } from '../src/lib/write-gate';
import { createTestContext, TestContext } from './helpers';

/** CS3-B03: nhóm khoa/phòng, 2 phương án trình độ, chuyên ngành, version, nhật ký, quyền. */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

interface Group { id: number | null; isDefault: boolean; name: string; version: number; departments: { id: number; name: string; isActive: boolean; deleted: boolean }[]; proOptions: { minItemId: number; majorItemIds: number[] }[] }
interface PositionBody { positionId: number; configured: boolean; groups: Group[]; groupId?: number }

let levels: { dh: number; ths: number; ckii: number; unranked: number };
const depts: number[] = [];
let hiddenDept = 0;
let deletedDept = 0;
let positionSeq = 0;
let majors: { qlbv: number; ytcc: number; noi: number; hidden: number; gone: number };

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body as { id: number; key: string };
};
const newPosition = async (rank: number | null = 3): Promise<number> => {
  positionSeq += 1;
  return (await getDb().insertInto('lookup_items').values({ type: 'POSITION', code: `GP${positionSeq}`, name: `CV nhóm ${positionSeq}`, rank_level: rank }).returning('id').executeTakeFirstOrThrow()).id;
};
const criteria = (over: Record<string, unknown> = {}) => ({
  proOptions: [{ minItemId: levels.dh, majorItemIds: [] }], minPoliticalItemId: null, certAnyItemIds: [], certAllItemIds: [],
  requireLowerExperience: false, minLowerYears: 0, note: null, ...over,
});
const createGroup = (position: number, over: Record<string, unknown> = {}, agent = admin.agent) =>
  agent.post(`/api/position-standards/${position}/groups`).send({ name: 'Nhóm A', departmentIds: [depts[0]], ...criteria(), ...over });
const updateGroup = (position: number, group: number, over: Record<string, unknown> = {}, agent = admin.agent) =>
  agent.put(`/api/position-standards/${position}/groups/${group}`).send({ name: 'Nhóm A', departmentIds: [depts[0]], ...criteria(), ...over });
const saveDefault = (position: number, over: Record<string, unknown> = {}, agent = admin.agent) =>
  agent.put(`/api/position-standards/${position}/groups/default`).send({ ...criteria(), ...over });
const auditOf = (position: number) =>
  getDb().selectFrom('audit_logs').select(['action', 'before', 'after']).where('entity', '=', 'positionStandard').where('entity_id', '=', position).orderBy('id').execute();
const detailsOf = (res: { body: { error: { details?: Record<string, string> } } }) => Object.keys(res.body.error.details ?? {});

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const fn = await post('/api/functions', { name: 'Bằng cấp' });
  const catalog = await post(`/api/functions/${fn.id}/catalogs`, { name: 'Loại bằng' });
  const items: Record<string, number> = {};
  for (const [code, name] of [['DH', 'Đại học'], ['THS', 'Thạc sĩ'], ['CKII', 'CKII'], ['CC', 'Chứng chỉ']]) items[code] = (await post(`/api/catalogs/${catalog.id}/items`, { code, name })).id;
  const field = await post(`/api/functions/${fn.id}/fields`, { label: 'Loại bằng', type: 'catalog', options: { catalogId: catalog.id } });
  const ranks = [['DH', 3], ['THS', 4], ['CKII', 5]].map(([c, r]) => ({ catalogItemId: items[c as string], rankValue: r }));
  const res = await admin.agent.put('/api/planning/criteria-sources/PRO').send({ functionId: fn.id, fieldId: field.id, ranks });
  expect(res.status, res.text).toBe(200);
  levels = { dh: items.DH, ths: items.THS, ckii: items.CKII, unranked: items.CC };
  const unit = await getDb().insertInto('units').values({ code: 'GU', name: 'Đơn vị G' }).returning('id').executeTakeFirstOrThrow();
  const dept = async (code: string, extra: Record<string, unknown> = {}) =>
    (await getDb().insertInto('departments').values({ unit_id: unit.id, code, name: `Khoa ${code}`, ...extra } as never).returning('id').executeTakeFirstOrThrow()).id;
  for (const code of ['K1', 'K2', 'K3', 'K4']) depts.push(await dept(code));
  hiddenDept = await dept('KH', { is_active: 0 });
  deletedDept = await dept('KX', { deleted_at: new Date().toISOString() });
});
afterAll(async () => {
  await ctx.cleanup();
});

/** Thêm danh mục "Chuyên ngành" (trường Danh mục) vào chức năng nguồn PRO. */
async function addMajorCatalog(): Promise<void> {
  const source = await getDb().selectFrom('criteria_sources').select('function_id').where('criterion', '=', 'PRO').executeTakeFirstOrThrow();
  const catalog = await post(`/api/functions/${source.function_id}/catalogs`, { name: 'Chuyên ngành' });
  await post(`/api/functions/${source.function_id}/fields`, { label: 'Chuyên ngành', type: 'catalog', options: { catalogId: catalog.id } });
  const make = async (code: string, name: string) => (await post(`/api/catalogs/${catalog.id}/items`, { code, name })).id;
  majors = { qlbv: await make('QLBV', 'Quản lý bệnh viện'), ytcc: await make('YTCC', 'Y tế công cộng'), noi: await make('NOI', 'Nội khoa'), hidden: await make('AN', 'Ẩn'), gone: await make('DEL', 'Đã xóa') };
  await getDb().updateTable('function_catalog_items').set({ is_active: 0 }).where('id', '=', majors.hidden).execute();
  await getDb().updateTable('function_catalog_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', majors.gone).execute();
}

describe('CS3-US3 nhóm khoa/phòng', () => {
  it('tạo nhóm 201, danh sách có nhóm mặc định đứng đầu rồi nhóm tự đặt, nhật ký CREATE đủ trường', async () => {
    const position = await newPosition();
    const res = await createGroup(position, { name: '  Cận lâm sàng ', departmentIds: [depts[1], depts[0]], note: 'ghi chú' });
    expect(res.status, res.text).toBe(201);
    const body = res.body as PositionBody;
    expect(body.configured).toBe(false);
    expect(body.groups.map((g) => [g.isDefault, g.name])).toEqual([[true, 'Các khoa/phòng còn lại'], [false, 'Cận lâm sàng']]);
    expect(body.groups[0].id).toBeNull();
    expect(body.groups[1].id).toBe(body.groupId);
    expect(body.groups[1].departments.map((d) => d.id).sort()).toEqual([depts[0], depts[1]].sort());
    expect(body.groups[1]).toMatchObject({ version: 1, configured: true, note: 'ghi chú' });
    const list = (await user.agent.get('/api/position-standards')).body.data as PositionBody[];
    expect(list.find((p) => p.positionId === position)?.groups).toHaveLength(2);
    const [log] = await auditOf(position);
    expect(log.action).toBe('CREATE');
    expect(log.before).toBeNull();
    expect(JSON.parse(log.after as string)).toMatchObject({ groupId: body.groupId, groupName: 'Cận lâm sàng', isDefault: false, departmentIds: [depts[0], depts[1]].sort((a, b) => a - b), proOptions: [{ minItemId: levels.dh, majorItemIds: [] }] });
  });

  it('tên: trống/quá dài/trùng (không dấu, hoa thường)/trùng tên nhóm mặc định → 400 theo trường name', async () => {
    const position = await newPosition();
    expect((await createGroup(position, { name: 'Khối Lâm Sàng' })).status).toBe(201);
    for (const name of ['', '   ', 'x'.repeat(101), 'khoi lam sang', 'KHỐI LÂM SÀNG', 'các khoa/phòng còn lại', 'Cac khoa/phong con lai']) {
      const res = await createGroup(position, { name, departmentIds: [depts[2]] });
      expect(res.status, name).toBe(400);
      expect(detailsOf(res)).toEqual(['name']);
    }
    expect((await createGroup(position, { name: 'x'.repeat(100), departmentIds: [depts[2]] })).status).toBe(201);
  });

  it('khoa/phòng: rỗng/trùng/không tồn tại → 400; ẩn hoặc đã xóa thêm mới → 400', async () => {
    const position = await newPosition();
    for (const departmentIds of [[], [depts[0], depts[0]], [999999], [hiddenDept], [deletedDept], [depts[0], hiddenDept]]) {
      const res = await createGroup(position, { departmentIds });
      expect(res.status, JSON.stringify(departmentIds)).toBe(400);
      expect(detailsOf(res)).toEqual(['departmentIds']);
    }
  });

  it('khoa đã thuộc nhóm khác → 409 DEPARTMENT_IN_OTHER_GROUP nêu khoa và nhóm, không ghi gì; chức vụ khác dùng lại được', async () => {
    const position = await newPosition();
    const first = (await createGroup(position, { name: 'Nhóm 1', departmentIds: [depts[0], depts[1]] })).body as PositionBody;
    const before = await getDb().selectFrom('audit_logs').select('id').execute();
    const res = await createGroup(position, { name: 'Nhóm 2', departmentIds: [depts[2], depts[1]] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DEPARTMENT_IN_OTHER_GROUP');
    expect(res.body.error.message).toContain('Khoa K2');
    expect(res.body.error.message).toContain('Nhóm 1');
    expect(res.body.error.details).toMatchObject({ departmentId: depts[1], groupId: first.groupId, groupName: 'Nhóm 1' });
    const after = (await admin.agent.get(`/api/position-standards/${position}`)).body as PositionBody;
    expect(after.groups.map((g) => g.name)).toEqual(['Các khoa/phòng còn lại', 'Nhóm 1']);
    expect(await getDb().selectFrom('audit_logs').select('id').execute()).toHaveLength(before.length);
    const other = await newPosition();
    expect((await createGroup(other, { name: 'Nhóm 1', departmentIds: [depts[0], depts[1]] })).status).toBe(201);
    const second = (await createGroup(position, { name: 'Nhóm 2', departmentIds: [depts[2]] })).body as PositionBody;
    const move = await updateGroup(position, second.groupId as number, { name: 'Nhóm 2', departmentIds: [depts[2], depts[0]] });
    expect(move.status).toBe(409);
    expect(move.body.error.code).toBe('DEPARTMENT_IN_OTHER_GROUP');
  });

  it('sửa nhóm: đổi tên/khoa/tiêu chí, version tăng; khoa đã ẩn hoặc xóa mềm đang có vẫn giữ được; nhật ký UPDATE giữ groupId/groupName', async () => {
    const position = await newPosition();
    const created = (await createGroup(position, { name: 'Nhóm S', departmentIds: [depts[0], depts[1]] })).body as PositionBody;
    const groupId = created.groupId as number;
    await getDb().updateTable('departments').set({ is_active: 0 }).where('id', '=', depts[1]).execute();
    const kept = await updateGroup(position, groupId, { name: 'Nhóm S2', departmentIds: [depts[0], depts[1], depts[2]], version: 1, minLowerYears: 3, requireLowerExperience: true });
    expect(kept.status, kept.text).toBe(200);
    const group = (kept.body as PositionBody).groups.find((g) => g.id === groupId) as Group;
    expect(group).toMatchObject({ name: 'Nhóm S2', version: 2 });
    expect(group.departments.find((d) => d.id === depts[1])).toMatchObject({ isActive: false, deleted: false });
    await getDb().updateTable('departments').set({ is_active: 1 }).where('id', '=', depts[1]).execute();
    const logs = await auditOf(position);
    expect(logs.map((l) => l.action)).toEqual(['CREATE', 'UPDATE']);
    expect(JSON.parse(logs[1].before as string)).toMatchObject({ groupId, groupName: 'Nhóm S', isDefault: false, minLowerYears: 0 });
    expect(JSON.parse(logs[1].after as string)).toMatchObject({ groupId, groupName: 'Nhóm S2', isDefault: false, minLowerYears: 3 });
    expect((await updateGroup(position, groupId, { name: 'Nhóm S2', departmentIds: [depts[0], hiddenDept] })).status).toBe(400);
    const own = await updateGroup(position, groupId, { name: 'Nhóm S2', departmentIds: [depts[0]] });
    expect(own.status).toBe(200);
    expect((await updateGroup(position, groupId, { name: 'Nhóm S3', departmentIds: [depts[0]], version: 1 })).body.error.code).toBe('VERSION_CONFLICT');
  });

  it('tối đa 30 nhóm tự đặt mỗi chức vụ', async () => {
    const position = await newPosition();
    const unit = (await getDb().selectFrom('units').select('id').executeTakeFirstOrThrow()).id;
    const extra: number[] = [];
    for (let i = 0; i < 31; i += 1) {
      extra.push((await getDb().insertInto('departments').values({ unit_id: unit, code: `BULK${position}_${i}`, name: `Bulk ${position} ${i}` }).returning('id').executeTakeFirstOrThrow()).id);
    }
    for (let i = 0; i < 30; i += 1) expect((await createGroup(position, { name: `N${i}`, departmentIds: [extra[i]] })).status, `nhóm ${i}`).toBe(201);
    const res = await createGroup(position, { name: 'N30', departmentIds: [extra[30]] });
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toEqual(['name']);
  });

  it('nhóm mặc định: tạo/sửa qua /groups/default và bí danh PUT /:positionId; không xóa, không sửa qua /groups/:id', async () => {
    const position = await newPosition();
    const first = await saveDefault(position);
    expect(first.status, first.text).toBe(200);
    expect((first.body as PositionBody).configured).toBe(true);
    const defaultGroup = (first.body as PositionBody).groups[0];
    expect(defaultGroup).toMatchObject({ isDefault: true, name: 'Các khoa/phòng còn lại', version: 1, configured: true });
    const alias = await admin.agent.put(`/api/position-standards/${position}`).send({ ...criteria({ minLowerYears: 1, requireLowerExperience: true }), version: 1 });
    expect(alias.status, alias.text).toBe(200);
    expect((alias.body as PositionBody).groups[0]).toMatchObject({ version: 2, minLowerYears: 1 });
    expect((await saveDefault(position, { version: 1 })).body.error.code).toBe('VERSION_CONFLICT');
    expect((await saveDefault(position, { name: 'Đổi tên' })).status).toBe(400);
    expect((await saveDefault(position, { departmentIds: [depts[0]] })).status).toBe(400);
    const del = await admin.agent.delete(`/api/position-standards/${position}/groups/${defaultGroup.id}`).send({ version: 2 });
    expect(del.status).toBe(400);
    expect(detailsOf(del)).toEqual(['groupId']);
    const edit = await updateGroup(position, defaultGroup.id as number, { name: 'Đổi tên', version: 2 });
    expect(edit.status).toBe(400);
    expect((await auditOf(position)).map((l) => l.action)).toEqual(['CREATE', 'UPDATE']);
  });

  it('xóa nhóm: cần version đúng, 200 {id, deleted}, khoa về nhóm mặc định (dùng lại được), nhật ký DELETE; nhóm của chức vụ khác → 404', async () => {
    const position = await newPosition();
    const other = await newPosition();
    const group = ((await createGroup(position, { departmentIds: [depts[3]] })).body as PositionBody).groupId as number;
    const foreign = ((await createGroup(other, { name: 'Nhóm Khác', departmentIds: [depts[3]] })).body as PositionBody).groupId as number;
    expect((await admin.agent.delete(`/api/position-standards/${position}/groups/${foreign}`).send({ version: 1 })).status).toBe(404);
    expect((await updateGroup(position, foreign)).status).toBe(404);
    expect((await admin.agent.delete(`/api/position-standards/${position}/groups/${group}`).send({})).status).toBe(400);
    const stale = await admin.agent.delete(`/api/position-standards/${position}/groups/${group}`).send({ version: 7 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    const ok = await admin.agent.delete(`/api/position-standards/${position}/groups/${group}`).send({ version: 1 });
    expect(ok.status, ok.text).toBe(200);
    expect(ok.body).toEqual({ id: group, deleted: true });
    expect(await getDb().selectFrom('position_standard_group_departments').select('group_id').where('group_id', '=', group).execute()).toEqual([]);
    expect(((await admin.agent.get(`/api/position-standards/${position}`)).body as PositionBody).groups).toHaveLength(1);
    expect((await createGroup(position, { departmentIds: [depts[3]] })).status).toBe(201);
    const logs = await auditOf(position);
    expect(logs.map((l) => l.action)).toEqual(['CREATE', 'DELETE', 'CREATE']);
    expect(logs[1].after).toBeNull();
    expect(JSON.parse(logs[1].before as string)).toMatchObject({ groupId: group, groupName: 'Nhóm A', isDefault: false });
    expect((await admin.agent.delete(`/api/position-standards/${position}/groups/${group}`).send({ version: 1 })).status).toBe(404);
  });

  it('quyền: USER 403 mọi thao tác ghi; chưa đăng nhập 401; thiếu CSRF 403; cổng ghi đóng 503; chức vụ không có cấp 409, không tồn tại 404', async () => {
    const position = await newPosition();
    const group = ((await createGroup(position)).body as PositionBody).groupId as number;
    expect((await createGroup(position, {}, user.agent)).status).toBe(403);
    expect((await updateGroup(position, group, {}, user.agent)).status).toBe(403);
    expect((await saveDefault(position, {}, user.agent)).status).toBe(403);
    expect((await user.agent.delete(`/api/position-standards/${position}/groups/${group}`).send({ version: 1 })).status).toBe(403);
    expect((await ctx.anonymous().post(`/api/position-standards/${position}/groups`).send({})).status).toBe(401);
    expect((await admin.agent.post(`/api/position-standards/${position}/groups`).set('X-Requested-With', '').send({ name: 'Z', departmentIds: [depts[1]], ...criteria() })).status).toBe(403);
    expect(tryAcquireImport({ userId: 1, importedBy: 'X', importJobId: 'j' }).ok).toBe(true);
    try {
      expect((await createGroup(position, { name: 'Cổng', departmentIds: [depts[1]] })).status).toBe(503);
      expect((await user.agent.get(`/api/position-standards/${position}`)).status).toBe(200);
    } finally {
      releaseImport();
    }
    const noRank = await newPosition(null);
    expect((await createGroup(noRank)).status).toBe(409);
    expect((await createGroup(999999)).status).toBe(404);
    expect((await user.agent.get(`/api/position-standards/${position}`)).body.groups).toHaveLength(2);
  });
});

describe('CS3-US1/US2 phương án trình độ và chuyên ngành', () => {
  it('proOptions: 0–2 phần tử; >2 → 400; PA2 trùng PA1 → proOptions.1; trình độ chưa xếp bậc → proOptions.<i>.minItemId', async () => {
    const position = await newPosition();
    expect((await saveDefault(position, { proOptions: [] })).status).toBe(200);
    const two = await saveDefault(position, { proOptions: [{ minItemId: levels.ths, majorItemIds: [] }, { minItemId: levels.ckii, majorItemIds: [] }] });
    expect(two.status, two.text).toBe(200);
    expect((two.body as PositionBody).groups[0].proOptions).toEqual([{ minItemId: levels.ths, majorItemIds: [] }, { minItemId: levels.ckii, majorItemIds: [] }]);
    const three = await saveDefault(position, { proOptions: [levels.dh, levels.ths, levels.ckii].map((minItemId) => ({ minItemId, majorItemIds: [] })) });
    expect(three.status).toBe(400);
    expect(detailsOf(three)).toEqual(['proOptions']);
    const same = await saveDefault(position, { proOptions: [{ minItemId: levels.ths, majorItemIds: [] }, { minItemId: levels.ths }] });
    expect(same.status).toBe(400);
    expect(detailsOf(same)).toEqual(['proOptions.1']);
    const unranked = await saveDefault(position, { proOptions: [{ minItemId: levels.ths }, { minItemId: levels.unranked }] });
    expect(unranked.status).toBe(400);
    expect(detailsOf(unranked)).toEqual(['proOptions.1.minItemId']);
    expect(detailsOf(await saveDefault(position, { proOptions: [{ minItemId: levels.unranked }] }))).toEqual(['proOptions.0.minItemId']);
    expect((await saveDefault(position, { proOptions: [{}] })).status).toBe(400);
    expect((await saveDefault(position, { proOptions: [{ minItemId: levels.dh, extra: 1 }] })).status).toBe(400);
    expect((await saveDefault(position, { proOptions: undefined })).status).toBe(400);
  });

  it('chuyên ngành khi chưa có danh mục "Chuyên ngành" → 400; không yêu cầu chuyên ngành vẫn lưu được', async () => {
    const position = await newPosition();
    const res = await saveDefault(position, { proOptions: [{ minItemId: levels.dh, majorItemIds: [12345] }] });
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toEqual(['proOptions.0.majorItemIds']);
    expect((await saveDefault(position)).status).toBe(200);
  });

  it('chuyên ngành: lưu nhiều mục cho từng PA; trùng, quá 50, không thuộc danh mục, đã xóa → 400 theo proOptions.<i>.majorItemIds', async () => {
    await addMajorCatalog();
    const position = await newPosition();
    const ok = await saveDefault(position, { proOptions: [
      { minItemId: levels.ths, majorItemIds: [majors.ytcc, majors.qlbv] }, { minItemId: levels.ckii, majorItemIds: [majors.noi] },
    ] });
    expect(ok.status, ok.text).toBe(200);
    expect((ok.body as PositionBody).groups[0].proOptions.map((o) => [o.minItemId, [...o.majorItemIds].sort()])).toEqual([
      [levels.ths, [majors.qlbv, majors.ytcc].sort()], [levels.ckii, [majors.noi]],
    ]);
    const fail = async (proOptions: unknown, key: string) => {
      const res = await saveDefault(position, { proOptions });
      expect(res.status, key).toBe(400);
      expect(detailsOf(res)).toEqual([key]);
    };
    await fail([{ minItemId: levels.ths, majorItemIds: [majors.qlbv, majors.qlbv] }], 'proOptions.0.majorItemIds');
    await fail([{ minItemId: levels.ths }, { minItemId: levels.ckii, majorItemIds: [levels.dh] }], 'proOptions.1.majorItemIds');
    await fail([{ minItemId: levels.ths, majorItemIds: [majors.gone] }], 'proOptions.0.majorItemIds');
    await fail([{ minItemId: levels.ths, majorItemIds: [999999] }], 'proOptions.0.majorItemIds');
    await fail([{ minItemId: levels.ths, majorItemIds: Array.from({ length: 51 }, (_, i) => i + 1) }], 'proOptions.0.majorItemIds');
    await fail([{ minItemId: levels.ths, majorItemIds: ['x'] }], 'proOptions.0.majorItemIds.0');
  });

  it('PA2 chỉ khác tập chuyên ngành với PA1 thì hợp lệ; mục ẩn chỉ giữ được nếu PA đã có sẵn', async () => {
    const position = await newPosition();
    const differ = await saveDefault(position, { proOptions: [{ minItemId: levels.ths, majorItemIds: [majors.qlbv] }, { minItemId: levels.ths, majorItemIds: [majors.noi] }] });
    expect(differ.status, differ.text).toBe(200);
    const reorder = await saveDefault(position, { proOptions: [{ minItemId: levels.ths, majorItemIds: [majors.qlbv, majors.noi] }, { minItemId: levels.ths, majorItemIds: [majors.noi, majors.qlbv] }] });
    expect(reorder.status).toBe(400);
    expect(detailsOf(reorder)).toEqual(['proOptions.1']);
    const hiddenNew = await saveDefault(position, { proOptions: [{ minItemId: levels.ths, majorItemIds: [majors.hidden] }] });
    expect(hiddenNew.status).toBe(400);
    expect(detailsOf(hiddenNew)).toEqual(['proOptions.0.majorItemIds']);
    await getDb().updateTable('function_catalog_items').set({ is_active: 1 }).where('id', '=', majors.hidden).execute();
    expect((await saveDefault(position, { proOptions: [{ minItemId: levels.ths, majorItemIds: [majors.hidden] }] })).status).toBe(200);
    await getDb().updateTable('function_catalog_items').set({ is_active: 0 }).where('id', '=', majors.hidden).execute();
    const kept = await saveDefault(position, { proOptions: [{ minItemId: levels.ths, majorItemIds: [majors.hidden, majors.qlbv] }] });
    expect(kept.status, kept.text).toBe(200);
  });

  it('nhóm tự đặt có PA/chuyên ngành riêng, độc lập với nhóm mặc định; nhật ký có proOptions', async () => {
    const position = await newPosition();
    await saveDefault(position);
    const proOptions = [{ minItemId: levels.ths, majorItemIds: [majors.qlbv] }, { minItemId: levels.ckii, majorItemIds: [majors.noi] }];
    const res = await createGroup(position, { name: 'Có chuyên ngành', proOptions });
    expect(res.status, res.text).toBe(201);
    const groups = (res.body as PositionBody).groups;
    expect(groups[0].proOptions).toEqual([{ minItemId: levels.dh, majorItemIds: [] }]);
    expect(groups[1].proOptions).toEqual(proOptions);
    const logs = await auditOf(position);
    expect(JSON.parse(logs[1].after as string).proOptions).toEqual(proOptions);
  });
});
