import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('Đợt 2b: GET /api/position-standards/cert-source', () => {
  it('mọi vai trò đọc được: chưa có chức năng → rỗng; có → liệt kê mục chưa xóa theo tên, kể cả mục ẩn', async () => {
    const user = await ctx.loginAs('USER');
    const empty = await user.agent.get('/api/position-standards/cert-source');
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ functionId: null, fieldId: null, items: [] });
    const fnId = (await post('/api/functions', { name: 'Chứng chỉ quản lý' })).id;
    const catalog = (await post(`/api/functions/${fnId}/catalogs`, { name: 'Loại' })).id;
    const b = await post(`/api/catalogs/${catalog}/items`, { code: 'B', name: 'Bê' });
    const a = await post(`/api/catalogs/${catalog}/items`, { code: 'A', name: 'Á' });
    await post(`/api/functions/${fnId}/fields`, { label: 'Loại', type: 'catalog', options: { catalogId: catalog } });
    await getDb().updateTable('function_catalog_items').set({ is_active: 0 }).where('id', '=', b.id).execute();
    const res = await user.agent.get('/api/position-standards/cert-source');
    expect(res.body.functionId).toBe(fnId);
    expect(res.body.items).toEqual([{ id: a.id, code: 'A', name: 'Á', isActive: true }, { id: b.id, code: 'B', name: 'Bê', isActive: false }]);
  });
});
