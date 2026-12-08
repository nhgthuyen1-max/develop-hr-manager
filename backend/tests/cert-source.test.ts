import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { findCertSource } from '../src/modules/planning/cert-source';
import { createTestContext, TestContext } from './helpers';

/** Đợt 2b: nguồn chứng chỉ = chức năng "Chứng chỉ quản lý" (so khớp không dấu, không phân biệt hoa thường). */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let position = 0;

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const find = () => getDb().transaction().execute((tx) => findCertSource(tx));
const base = { proOptions: [], minPoliticalItemId: null, certAllItemIds: [], requireLowerExperience: false, minLowerYears: 0 };

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  position = (await getDb().insertInto('lookup_items').values({ type: 'POSITION', code: 'CS_P', name: 'CS P', rank_level: 3 }).returning('id').executeTakeFirstOrThrow()).id;
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('Đợt 2b: tìm nguồn chứng chỉ theo tên chức năng', () => {
  it('chưa có chức năng → null; PUT chọn chứng chỉ → 400 "Chưa có chức năng"', async () => {
    expect(await find()).toBeNull();
    const res = await admin.agent.put(`/api/position-standards/${position}`).send({ ...base, certAnyItemIds: [1] });
    expect(res.status).toBe(400);
    expect(res.body.error.details.certAnyItemIds).toBe('Chưa có chức năng "Chứng chỉ quản lý"');
  });

  it('chức năng không có trường danh mục → null', async () => {
    const fnId = (await post('/api/functions', { name: 'CHUNG CHI QUAN LY' })).id;
    await post(`/api/functions/${fnId}/fields`, { label: 'Ghi chú', type: 'text' });
    expect(await find()).toBeNull();
  });

  it('ưu tiên trường có tên chứa "chứng chỉ", nếu không có thì trường danh mục đầu tiên', async () => {
    const fn = await getDb().selectFrom('functions').select('id').where('name', '=', 'CHUNG CHI QUAN LY').executeTakeFirstOrThrow();
    const catalog = async (name: string) => post('/api/lookup-catalogs', { name });
    const first = await post(`/api/functions/${fn.id}/fields`, { label: 'Nơi cấp', type: 'lookup', options: { lookupType: (await catalog('Nơi cấp')).code } });
    expect(await find()).toMatchObject({ functionId: fn.id, fieldId: first.id });
    const certCatalog = await catalog('Loại');
    const cert = await post(`/api/functions/${fn.id}/fields`, { label: 'Loại CHỨNG CHỈ', type: 'lookup', options: { lookupType: certCatalog.code } });
    expect(await find()).toMatchObject({ functionId: fn.id, fieldId: cert.id, catalogId: certCatalog.id, fieldKey: cert.key });
  });

  it('mục thuộc danh mục của trường nguồn lưu được; mục của danh mục khác → 400', async () => {
    const source = (await find())!;
    const sourceCatalog = await getDb().selectFrom('lookup_catalogs').select('code').where('id', '=', source.catalogId).executeTakeFirstOrThrow();
    const item = await post(`/api/lookups/${sourceCatalog.code}`, { code: 'A', name: 'A' });
    const ok = await admin.agent.put(`/api/position-standards/${position}`).send({ ...base, certAnyItemIds: [item.id] });
    expect(ok.status, ok.text).toBe(200);
    const otherFn = (await post('/api/functions', { name: 'Khác' })).id;
    const otherCatalog = await post('/api/lookup-catalogs', { name: 'Khác' });
    const other = await post(`/api/lookups/${otherCatalog.code}`, { code: 'B', name: 'B' });
    const bad = await admin.agent.put(`/api/position-standards/${position}`).send({ ...base, certAnyItemIds: [other.id] });
    expect(bad.status).toBe(400);
  });

  it('chức năng bị xóa mềm không còn là nguồn', async () => {
    const fn = await getDb().selectFrom('functions').select('id').where('name', '=', 'CHUNG CHI QUAN LY').executeTakeFirstOrThrow();
    await getDb().updateTable('functions').set({ deleted_at: new Date().toISOString() }).where('id', '=', fn.id).execute();
    expect(await find()).toBeNull();
  });
});
