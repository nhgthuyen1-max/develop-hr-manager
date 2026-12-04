import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, TestContext } from './helpers';

/** QA đợt 2: biên của 2 nhóm chứng chỉ (3+3, null, bỏ trường) bổ sung cho position-standards.test.ts. */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let certs: number[] = [];
let position = 0;

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const base = { minProItemId: null, minPoliticalItemId: null, requireLowerExperience: false, minLowerYears: 0 };

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  const fnId = (await post('/api/functions', { name: 'Nguồn CC' })).id;
  const catId = (await post(`/api/functions/${fnId}/catalogs`, { name: 'Chứng chỉ' })).id;
  for (let i = 0; i < 7; i += 1) certs.push((await post(`/api/catalogs/${catId}/items`, { code: `C${i}`, name: `CC ${i}` })).id);
  const fieldId = (await post(`/api/functions/${fnId}/fields`, { label: 'CC', type: 'catalog', options: { catalogId: catId } })).id;
  const src = await admin.agent.put('/api/planning/criteria-sources/MGMT_CERT').send({ functionId: fnId, fieldId });
  expect(src.status, src.text).toBe(200);
  const { getDb } = await import('../src/db/connection');
  position = (await getDb().insertInto('lookup_items').values({ type: 'POSITION', code: 'QA_P', name: 'QA P', rank_level: 3 }).returning('id').executeTakeFirstOrThrow()).id;
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('QA CS: biên 2 nhóm chứng chỉ', () => {
  it('3 + 3 khác nhau (đúng giới hạn) lưu được', async () => {
    const res = await admin.agent.put(`/api/position-standards/${position}`).send({ ...base, certAnyItemIds: certs.slice(0, 3), certAllItemIds: certs.slice(3, 6) });
    expect(res.status, res.text).toBe(200);
    expect(res.body.certAnyItemIds).toHaveLength(3);
    expect(res.body.certAllItemIds).toHaveLength(3);
  });
  it('null / kiểu sai cho nhóm → 400', async () => {
    for (const bad of [null, 'a', 5, {}]) {
      const res = await admin.agent.put(`/api/position-standards/${position}`).send({ ...base, certAnyItemIds: bad, certAllItemIds: [] });
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
  });
  it('số thực, âm, 0 trong nhóm → 400', async () => {
    for (const bad of [1.5, -1, 0]) {
      const res = await admin.agent.put(`/api/position-standards/${position}`).send({ ...base, certAnyItemIds: [bad], certAllItemIds: [] });
      expect(res.status, String(bad)).toBe(400);
    }
  });
});
