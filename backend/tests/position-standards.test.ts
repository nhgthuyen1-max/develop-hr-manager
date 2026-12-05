import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

interface Setup { pro: number[]; pol: number[]; cert: number[]; certUnranked: number; unranked: number; ranked: number; noRank: number; khong: number }
let s: Setup;

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const putStandard = (agent: typeof admin.agent, positionId: number, over: Record<string, unknown> = {}) =>
  agent.put(`/api/position-standards/${positionId}`).send({
    proOptions: [{ minItemId: s.pro[0], majorItemIds: [] }], minPoliticalItemId: s.pol[0], certAnyItemIds: [s.cert[0], s.cert[1]], certAllItemIds: [],
    requireLowerExperience: true, minLowerYears: 2.5, note: 'Ghi chú', ...over,
  });

/** Nhóm mặc định trong phản hồi của PUT/GET chức vụ. */
const defaultOf = (body: { groups: { isDefault: boolean }[] }) => body.groups[0] as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Tạo chức năng có 1 trường catalog với `count` mục và đặt làm nguồn `criterion`; chỉ xếp bậc `count - 1` mục đầu. Chứng chỉ không có nguồn riêng: chỉ tạo chức năng "Chứng chỉ quản lý". */
async function setupSource(criterion: string, count: number): Promise<{ items: number[]; unranked: number }> {
  const isCert = criterion === 'MGMT_CERT';
  const fnId = (await post('/api/functions', { name: isCert ? 'Chứng chỉ quản lý' : `Nguồn ${criterion}` })).id;
  const catId = (await post(`/api/functions/${fnId}/catalogs`, { name: criterion })).id;
  const items: number[] = [];
  for (let i = 0; i < count; i += 1) items.push((await post(`/api/catalogs/${catId}/items`, { code: `${criterion}${i}`, name: `${criterion} ${i}` })).id);
  const fieldId = (await post(`/api/functions/${fnId}/fields`, { label: criterion, type: 'catalog', options: { catalogId: catId } })).id;
  const ranked = items.slice(0, count - 1);
  if (isCert) return { items: ranked, unranked: items[count - 1] };
  const res = await admin.agent.put(`/api/planning/criteria-sources/${criterion}`).send({ functionId: fnId, fieldId, ranks: ranked.map((catalogItemId, i) => ({ catalogItemId, rankValue: i + 1 })) });
  expect(res.status, res.text).toBe(200);
  return { items: ranked, unranked: items[count - 1] };
}

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const pro = await setupSource('PRO', 3);
  const pol = await setupSource('POLITICAL', 3);
  const cert = await setupSource('MGMT_CERT', 5);
  const db = getDb();
  const position = (code: string, rank: number | null) =>
    db.insertInto('lookup_items').values({ type: 'POSITION', code, name: `CV ${code}`, rank_level: rank }).returning('id').executeTakeFirstOrThrow().then((r) => r.id);
  s = { pro: pro.items, pol: pol.items, cert: cert.items, certUnranked: cert.unranked, unranked: pro.unranked, ranked: await position('PS_RANKED', 7), noRank: await position('PS_NORANK', null), khong: await position('KHONG', null) };
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('QH-US5 tiêu chuẩn chức vụ', () => {
  it('GET danh sách: mọi chức vụ có cấp, theo cấp, kèm cờ configured; không có chức vụ không cấp/Không', async () => {
    const res = await user.agent.get('/api/position-standards');
    expect(res.status).toBe(200);
    const data = res.body.data as { positionId: number; rankLevel: number; configured: boolean }[];
    const ids = data.map((d) => d.positionId);
    expect(ids).toContain(s.ranked);
    expect(ids).not.toContain(s.noRank);
    expect(ids).not.toContain(s.khong);
    expect(data.map((d) => d.rankLevel)).toEqual([...data.map((d) => d.rankLevel)].sort((a, b) => a - b));
    expect(data.find((d) => d.positionId === s.ranked)?.configured).toBe(false);
  });

  it('GET chức vụ trả nhóm mặc định đứng đầu (chưa lưu: id null, tên cố định)', async () => {
    const res = await user.agent.get(`/api/position-standards/${s.ranked}`);
    expect(res.body.groups).toHaveLength(1);
    expect(res.body.groups[0]).toMatchObject({ id: null, isDefault: true, name: 'Các khoa/phòng còn lại', departments: [], proOptions: [], configured: false, version: 0 });
    expect(res.body).not.toHaveProperty('minProItemId');
  });

  it('GET chức vụ chưa khai báo: mặc định, version 0; 404 và 409', async () => {
    const res = await user.agent.get(`/api/position-standards/${s.ranked}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ configured: false, positionId: s.ranked });
    expect(defaultOf(res.body)).toMatchObject({ certAnyItemIds: [], certAllItemIds: [], proOptions: [], requireLowerExperience: false, minLowerYears: 0, version: 0 });
    expect((await user.agent.get('/api/position-standards/999999')).status).toBe(404);
    expect((await user.agent.get(`/api/position-standards/${s.noRank}`)).status).toBe(409);
    expect((await user.agent.get('/api/position-standards/abc')).status).toBe(400);
  });

  it('PUT hợp lệ: 200, GET và danh sách phản ánh, version tăng, audit', async () => {
    const res = await putStandard(admin.agent, s.ranked);
    expect(res.status, res.text).toBe(200);
    expect(res.body.configured).toBe(true);
    expect(defaultOf(res.body)).toMatchObject({
      isDefault: true, configured: true, proOptions: [{ minItemId: s.pro[0], majorItemIds: [] }], minPoliticalItemId: s.pol[0],
      requireLowerExperience: true, minLowerYears: 2.5, note: 'Ghi chú', version: 1,
    });
    expect(defaultOf(res.body).id).toEqual(expect.any(Number));
    expect(defaultOf(res.body).certAnyItemIds).toEqual([s.cert[0], s.cert[1]]);
    expect(defaultOf(res.body).certAllItemIds).toEqual([]);
    expect(defaultOf(res.body)).not.toHaveProperty('certMode');
    const again = await putStandard(admin.agent, s.ranked, { certAnyItemIds: [s.cert[0]], certAllItemIds: [s.cert[2]], proOptions: [], version: 1 });
    expect(again.status, again.text).toBe(200);
    expect(defaultOf(again.body)).toMatchObject({ certAnyItemIds: [s.cert[0]], certAllItemIds: [s.cert[2]], proOptions: [], version: 2 });
    const list = (await user.agent.get('/api/position-standards')).body.data as { positionId: number; configured: boolean }[];
    expect(list.find((d) => d.positionId === s.ranked)?.configured).toBe(true);
    const logs = await getDb().selectFrom('audit_logs').select('action').where('entity', '=', 'positionStandard').where('entity_id', '=', s.ranked).orderBy('id').execute();
    expect(logs.map((l) => l.action)).toEqual(['CREATE', 'UPDATE']);
    const last = await getDb().selectFrom('audit_logs').select(['before', 'after']).where('entity', '=', 'positionStandard').where('entity_id', '=', s.ranked).orderBy('id', 'desc').executeTakeFirstOrThrow();
    expect(JSON.parse(last.after as string)).toMatchObject({ groupName: 'Các khoa/phòng còn lại', isDefault: true, certAnyItemIds: [s.cert[0]], certAllItemIds: [s.cert[2]] });
    expect(JSON.parse(last.before as string)).toMatchObject({ groupName: 'Các khoa/phòng còn lại', isDefault: true, certAnyItemIds: [s.cert[0], s.cert[1]], certAllItemIds: [] });
  });

  it('PUT 2 mảng rỗng xóa chứng chỉ cũ (không yêu cầu)', async () => {
    const res = await putStandard(admin.agent, s.ranked, { certAnyItemIds: [], certAllItemIds: [] });
    expect(res.status, res.text).toBe(200);
    expect(defaultOf(res.body)).toMatchObject({ certAnyItemIds: [], certAllItemIds: [] });
  });

  it('PUT chứng chỉ chưa xếp bậc vẫn lưu được, cả 2 nhóm cùng lúc', async () => {
    const res = await putStandard(admin.agent, s.ranked, { certAnyItemIds: [s.certUnranked, s.cert[0]], certAllItemIds: [s.cert[1], s.cert[2]] });
    expect(res.status, res.text).toBe(200);
    expect(defaultOf(res.body).certAnyItemIds.sort()).toEqual([s.cert[0], s.certUnranked].sort());
    expect(defaultOf(res.body).certAllItemIds).toEqual([s.cert[1], s.cert[2]]);
    const only2 = await putStandard(admin.agent, s.ranked, { certAnyItemIds: [], certAllItemIds: [s.certUnranked] });
    expect(defaultOf(only2.body)).toMatchObject({ certAnyItemIds: [], certAllItemIds: [s.certUnranked] });
  });

  it('PUT version cũ → 409', async () => {
    const res = await putStandard(admin.agent, s.ranked, { version: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('VERSION_CONFLICT');
  });

  it('PUT chức vụ không có cấp / Không → 409; không tồn tại → 404', async () => {
    expect((await putStandard(admin.agent, s.noRank)).status).toBe(409);
    expect((await putStandard(admin.agent, s.khong)).status).toBe(409);
    expect((await putStandard(admin.agent, 999999)).status).toBe(404);
  });

  it('PUT chứng chỉ sai → 400 theo trường', async () => {
    const fieldOf = async (over: Record<string, unknown>) => {
      const res = await putStandard(admin.agent, s.ranked, over);
      expect(res.status, res.text).toBe(400);
      return Object.keys(res.body.error.details ?? {});
    };
    const [a, b, c, d] = s.cert;
    expect(await fieldOf({ certAnyItemIds: [a, b, c, d] })).toEqual(['certAnyItemIds']);
    expect(await fieldOf({ certAllItemIds: [a, b, c, d] })).toEqual(['certAllItemIds']);
    expect(await fieldOf({ certAnyItemIds: [a, a] })).toEqual(['certAnyItemIds']);
    expect(await fieldOf({ certAllItemIds: [b, b] })).toEqual(['certAllItemIds']);
    expect(await fieldOf({ certAnyItemIds: [a], certAllItemIds: [a] })).toEqual(['certAllItemIds']);
    expect(await fieldOf({ certAnyItemIds: [s.pro[0]] })).toEqual(['certAnyItemIds']);
    expect(await fieldOf({ certAllItemIds: [999999] })).toEqual(['certAllItemIds']);
    expect(await fieldOf({ certAnyItemIds: ['x'] })).toEqual(['certAnyItemIds.0']);
  });

  it('PUT trường cũ minProItemId/certMode/certItemIds → 400', async () => {
    expect((await putStandard(admin.agent, s.ranked, { minProItemId: s.pro[0] })).status).toBe(400);
    expect((await putStandard(admin.agent, s.ranked, { certMode: 'ANY' })).status).toBe(400);
    expect((await putStandard(admin.agent, s.ranked, { certItemIds: [s.cert[0]] })).status).toBe(400);
  });

  it('PUT chứng chỉ đã xóa mềm → 400; mục ẩn chỉ giữ được nếu đã có trong tiêu chuẩn', async () => {
    const db = getDb();
    const [hidden, gone, keep] = [s.cert[3], s.certUnranked, s.cert[2]];
    await db.updateTable('function_catalog_items').set({ is_active: 0 }).where('id', '=', hidden).execute();
    expect((await putStandard(admin.agent, s.ranked, { certAnyItemIds: [hidden] })).status).toBe(400);
    expect((await putStandard(admin.agent, s.ranked, { certAnyItemIds: [keep] })).status).toBe(200);
    await db.updateTable('function_catalog_items').set({ is_active: 1 }).where('id', '=', hidden).execute();
    expect((await putStandard(admin.agent, s.ranked, { certAnyItemIds: [hidden] })).status).toBe(200);
    await db.updateTable('function_catalog_items').set({ is_active: 0 }).where('id', '=', hidden).execute();
    expect((await putStandard(admin.agent, s.ranked, { certAnyItemIds: [hidden, keep] })).status).toBe(200);
    await db.updateTable('function_catalog_items').set({ is_active: 1 }).where('id', '=', hidden).execute();
    await db.updateTable('function_catalog_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', gone).execute();
    expect((await putStandard(admin.agent, s.ranked, { certAllItemIds: [gone] })).status).toBe(400);
    await db.updateTable('function_catalog_items').set({ deleted_at: null }).where('id', '=', gone).execute();
  });

  it('PUT mục chưa xếp bậc / không tồn tại / sai nguồn → 400', async () => {
    const unranked = await putStandard(admin.agent, s.ranked, { proOptions: [{ minItemId: s.unranked, majorItemIds: [] }] });
    expect(unranked.status).toBe(400);
    expect(unranked.body.error.details).toHaveProperty(['proOptions.0.minItemId']);
    expect((await putStandard(admin.agent, s.ranked, { proOptions: [{ minItemId: 999999 }] })).status).toBe(400);
    expect((await putStandard(admin.agent, s.ranked, { minPoliticalItemId: s.pro[0] })).status).toBe(400);
    expect((await putStandard(admin.agent, s.ranked, { certAnyItemIds: [s.cert[0], s.pro[0]] })).status).toBe(400);
  });

  it('PUT minLowerYears ngoài 0–40 hoặc thiếu trường → 400; biên 0 và 40 hợp lệ', async () => {
    expect((await putStandard(admin.agent, s.ranked, { minLowerYears: -1 })).status).toBe(400);
    expect((await putStandard(admin.agent, s.ranked, { minLowerYears: 41 })).status).toBe(400);
    expect((await putStandard(admin.agent, s.ranked, { requireLowerExperience: undefined })).status).toBe(400);
    expect((await putStandard(admin.agent, s.ranked, { minLowerYears: 0 })).status).toBe(200);
    expect((await putStandard(admin.agent, s.ranked, { minLowerYears: 40 })).status).toBe(200);
  });

  it('USER ghi → 403; chưa đăng nhập → 401', async () => {
    expect((await putStandard(user.agent, s.ranked)).status).toBe(403);
    expect((await ctx.anonymous().get('/api/position-standards')).status).toBe(401);
  });
});
