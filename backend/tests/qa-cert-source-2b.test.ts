import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

/** QA đợt 2b: biên của nguồn chứng chỉ lấy từ chức năng "Chứng chỉ quản lý". */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const get = async () => (await admin.agent.get('/api/position-standards/cert-source')).body as { functionId: number | null; fieldId: number | null; items: { id: number; isActive: boolean }[] };

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('QA 2b: cert-source', () => {
  it('chưa đăng nhập → 401; MGMT_CERT cũ → 404 (GET và PUT)', async () => {
    expect((await ctx.anonymous().get('/api/position-standards/cert-source')).status).toBe(401);
    expect((await admin.agent.get('/api/planning/criteria-sources/MGMT_CERT')).status).toBe(404);
    expect((await admin.agent.put('/api/planning/criteria-sources/MGMT_CERT').send({ functionId: 1, fieldId: 1, ranks: [] })).status).toBe(404);
  });
  it('tên không dấu/hoa thường khớp; mục xóa mềm không hiện; xóa mềm chức năng → rỗng, khôi phục → có lại', async () => {
    const fnId = (await post('/api/functions', { name: 'CHUNG CHI quan LY' })).id;
    const cat = (await post(`/api/functions/${fnId}/catalogs`, { name: 'Loại' })).id;
    const a = await post(`/api/catalogs/${cat}/items`, { code: 'A', name: 'A' });
    const b = await post(`/api/catalogs/${cat}/items`, { code: 'B', name: 'B' });
    await post(`/api/functions/${fnId}/fields`, { label: 'Loại', type: 'catalog', options: { catalogId: cat } });
    const db = getDb();
    await db.updateTable('function_catalog_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', b.id).execute();
    const live = await get();
    expect(live.functionId).toBe(fnId);
    expect(live.items.map((i) => i.id)).toEqual([a.id]);
    await db.updateTable('functions').set({ deleted_at: new Date().toISOString() }).where('id', '=', fnId).execute();
    expect(await get()).toEqual({ functionId: null, fieldId: null, items: [] });
    await db.updateTable('functions').set({ deleted_at: null }).where('id', '=', fnId).execute();
    expect((await get()).items).toHaveLength(1);
  });
  it('chức năng có tên gần giống ("Chứng chỉ quản lý 2") không bị nhận nhầm', async () => {
    await getDb().updateTable('functions').set({ name: 'Chứng chỉ quản lý 2' }).execute();
    expect((await get()).functionId).toBeNull();
  });
});
