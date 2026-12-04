import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

interface Setup { fnId: number; from: number; to: number; position: number; text: number; catField: number; catId: number; items: number[]; otherFnId: number; otherDate: number }
let s: Setup;

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const field = (fnId: number, label: string, type: string, options?: object) => post(`/api/functions/${fnId}/fields`, { label, type, options });
const put = (agent: typeof admin.agent, criterion: string, body: object) => agent.put(`/api/planning/criteria-sources/${criterion}`).send(body);
const experience = (over: Record<string, unknown> = {}, map: Record<string, unknown> = {}) => ({
  functionId: s.fnId,
  fieldMap: { fromFieldId: s.from, toFieldId: s.to, positionFieldId: s.position, typeFieldId: s.catField, excludedTypeItemIds: [s.items[0]], ...map },
  ...over,
});
const remove = async (entity: 'field' | 'function', id: number) => {
  const step1 = await admin.agent.post('/api/delete-requests').send({ entity, id });
  expect(step1.status, step1.text).toBe(200);
  return admin.agent.delete(`/api/${entity === 'field' ? 'fields' : 'functions'}/${id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
};

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const fnId = (await post('/api/functions', { name: 'Công tác nguồn' })).id;
  const otherFnId = (await post('/api/functions', { name: 'Chức năng khác' })).id;
  const catId = (await post(`/api/functions/${fnId}/catalogs`, { name: 'Loại' })).id;
  const items = [] as number[];
  for (const code of ['NGHI', 'DI', 'VE']) items.push((await post(`/api/catalogs/${catId}/items`, { code, name: code })).id);
  s = {
    fnId, otherFnId, catId, items,
    from: (await field(fnId, 'Từ ngày', 'date')).id,
    to: (await field(fnId, 'Đến ngày', 'date')).id,
    position: (await field(fnId, 'Chức vụ', 'lookup', { lookupType: 'POSITION' })).id,
    text: (await field(fnId, 'Ghi chú', 'text')).id,
    catField: (await field(fnId, 'Loại', 'catalog', { catalogId: catId })).id,
    otherDate: (await field(otherFnId, 'Ngày', 'date')).id,
  };
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('QH-US5 nguồn tiêu chí: đọc', () => {
  it('mọi vai trò đọc được 4 nguồn; nguồn chưa đặt trả null', async () => {
    const res = await user.agent.get('/api/planning/criteria-sources');
    expect(res.status).toBe(200);
    const byCode = Object.fromEntries(res.body.data.map((c: { criterion: string }) => [c.criterion, c]));
    expect(Object.keys(byCode).sort()).toEqual(['EXPERIENCE', 'MGMT_CERT', 'POLITICAL', 'PRO']);
    expect(byCode.EXPERIENCE).toMatchObject({ functionId: null, fieldId: null, ranks: [] });
    expect(byCode.EXPERIENCE.fieldMap).toBeNull();
    expect((await user.agent.get('/api/planning/criteria-sources/PRO')).status).toBe(200);
    expect((await user.agent.get('/api/planning/criteria-sources/KHAC')).status).toBe(404);
  });
});

describe('QH-US5 nguồn danh mục (PRO/POLITICAL/MGMT_CERT)', () => {
  const body = (over: Record<string, unknown> = {}) => ({
    functionId: s.fnId, fieldId: s.catField, ranks: [{ catalogItemId: s.items[0], rankValue: 1 }, { catalogItemId: s.items[1], rankValue: 2 }], ...over,
  });

  it('hợp lệ → 200, thay toàn bộ bậc, audit', async () => {
    const res = await put(admin.agent, 'PRO', body());
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ criterion: 'PRO', functionId: s.fnId, fieldId: s.catField });
    expect(res.body.ranks).toEqual([{ catalogItemId: s.items[0], rankValue: 1 }, { catalogItemId: s.items[1], rankValue: 2 }]);
    const again = await put(admin.agent, 'PRO', body({ ranks: [{ catalogItemId: s.items[2], rankValue: 5 }] }));
    expect(again.body.ranks).toEqual([{ catalogItemId: s.items[2], rankValue: 5 }]);
    const logs = await getDb().selectFrom('audit_logs').select('action').where('entity', '=', 'criteriaSource').execute();
    expect(logs.length).toBeGreaterThanOrEqual(2);
  });

  it('trường không phải catalog / trường khác chức năng / trường không có → 400', async () => {
    expect((await put(admin.agent, 'PRO', body({ fieldId: s.text }))).status).toBe(400);
    expect((await put(admin.agent, 'PRO', body({ fieldId: s.otherDate }))).status).toBe(400);
    expect((await put(admin.agent, 'PRO', body({ fieldId: 999999 }))).status).toBe(400);
    expect((await put(admin.agent, 'PRO', body({ functionId: 999999 }))).status).toBe(400);
  });

  it('bậc sai: ngoài 1–20, mục trùng, mục không thuộc danh mục, thiếu trường → 400', async () => {
    expect((await put(admin.agent, 'PRO', body({ ranks: [{ catalogItemId: s.items[0], rankValue: 0 }] }))).status).toBe(400);
    expect((await put(admin.agent, 'PRO', body({ ranks: [{ catalogItemId: s.items[0], rankValue: 21 }] }))).status).toBe(400);
    expect((await put(admin.agent, 'PRO', body({ ranks: [{ catalogItemId: s.items[0], rankValue: 1 }, { catalogItemId: s.items[0], rankValue: 2 }] }))).status).toBe(400);
    expect((await put(admin.agent, 'PRO', body({ ranks: [{ catalogItemId: 999999, rankValue: 1 }] }))).status).toBe(400);
    expect((await put(admin.agent, 'PRO', { functionId: s.fnId })).status).toBe(400);
  });

  it('USER → 403; tiêu chí lạ → 404; EXPERIENCE dùng dạng khác → 400', async () => {
    expect((await put(user.agent, 'PRO', body())).status).toBe(403);
    expect((await put(admin.agent, 'KHAC', body())).status).toBe(404);
    expect((await put(admin.agent, 'EXPERIENCE', body())).status).toBe(400);
  });
});

describe('QH-US5 nguồn kinh nghiệm', () => {
  it('hợp lệ → 200 lưu fieldMap; typeFieldId tùy chọn; audit CREATE rồi UPDATE', async () => {
    const res = await put(admin.agent, 'EXPERIENCE', experience());
    expect(res.status, res.text).toBe(200);
    expect(res.body.fieldMap).toEqual({ fromFieldId: s.from, toFieldId: s.to, positionFieldId: s.position, typeFieldId: s.catField, excludedTypeItemIds: [s.items[0]] });
    const noType = await put(admin.agent, 'EXPERIENCE', experience({}, { typeFieldId: null, excludedTypeItemIds: [] }));
    expect(noType.status, noType.text).toBe(200);
    expect(noType.body.fieldMap.typeFieldId).toBeNull();
    const actions = (await getDb().selectFrom('audit_logs').select('action').where('entity', '=', 'criteriaSource').orderBy('id').execute()).map((l) => l.action);
    expect(actions.slice(-2)).toEqual(['CREATE', 'UPDATE']);
    expect((await user.agent.get('/api/planning/criteria-sources/EXPERIENCE')).body.fieldMap.typeFieldId).toBeNull();
  });

  it('from/to không phải date, position không phải lookup POSITION, type không phải catalog → 400', async () => {
    expect((await put(admin.agent, 'EXPERIENCE', experience({}, { fromFieldId: s.text }))).status).toBe(400);
    expect((await put(admin.agent, 'EXPERIENCE', experience({}, { toFieldId: s.text }))).status).toBe(400);
    expect((await put(admin.agent, 'EXPERIENCE', experience({}, { positionFieldId: s.text }))).status).toBe(400);
    const otherLookup = await field(s.fnId, 'Khoa', 'lookup', { lookupType: 'EMPLOYEE_TYPE' });
    const res = await put(admin.agent, 'EXPERIENCE', experience({}, { positionFieldId: otherLookup.id }));
    expect(res.status).toBe(400);
    expect(res.body.error.details['fieldMap.positionFieldId']).toBeTypeOf('string');
    expect((await put(admin.agent, 'EXPERIENCE', experience({}, { typeFieldId: s.text }))).status).toBe(400);
  });

  it('trường khác chức năng, trường không có, loại bị loại không thuộc danh mục, thiếu trường Loại → 400', async () => {
    expect((await put(admin.agent, 'EXPERIENCE', experience({}, { fromFieldId: s.otherDate }))).status).toBe(400);
    expect((await put(admin.agent, 'EXPERIENCE', experience({}, { toFieldId: 999999 }))).status).toBe(400);
    expect((await put(admin.agent, 'EXPERIENCE', experience({}, { excludedTypeItemIds: [999999] }))).status).toBe(400);
    expect((await put(admin.agent, 'EXPERIENCE', experience({}, { typeFieldId: null, excludedTypeItemIds: [s.items[0]] }))).status).toBe(400);
    expect((await put(admin.agent, 'EXPERIENCE', { functionId: s.fnId, fieldMap: { fromFieldId: s.from } })).status).toBe(400);
  });

  it('USER → 403', async () => {
    expect((await put(user.agent, 'EXPERIENCE', experience())).status).toBe(403);
  });
});

describe('CS-B03 nguồn MGMT_CERT không cần xếp bậc', () => {
  const certBody = (over: Record<string, unknown> = {}) => ({ functionId: s.fnId, fieldId: s.catField, ...over });
  let positionId: number;
  let otherField: number;

  beforeAll(async () => {
    positionId = (await getDb().insertInto('lookup_items').values({ type: 'POSITION', code: 'B03_POS', name: 'CV B03', rank_level: 2 }).returning('id').executeTakeFirstOrThrow()).id;
    const otherCatalog = (await post(`/api/functions/${s.otherFnId}/catalogs`, { name: 'Chứng chỉ khác' })).id;
    await post(`/api/catalogs/${otherCatalog}/items`, { code: 'OC', name: 'OC' });
    otherField = (await field(s.otherFnId, 'Chứng chỉ khác', 'catalog', { catalogId: otherCatalog })).id;
  });

  const saveStandard = (certAllItemIds: number[]) =>
    admin.agent.put(`/api/position-standards/${positionId}`).send({
      minProItemId: null, minPoliticalItemId: null, certAnyItemIds: [], certAllItemIds, requireLowerExperience: false, minLowerYears: 0,
    });

  it('PUT không có ranks → 200, không tạo bậc; có gửi ranks thì bỏ qua', async () => {
    const res = await put(admin.agent, 'MGMT_CERT', certBody());
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ criterion: 'MGMT_CERT', functionId: s.fnId, fieldId: s.catField, ranks: [] });
    const ignored = await put(admin.agent, 'MGMT_CERT', certBody({ ranks: [{ catalogItemId: s.items[0], rankValue: 3 }] }));
    expect(ignored.status, ignored.text).toBe(200);
    expect(ignored.body.ranks).toEqual([]);
    expect((await user.agent.get('/api/planning/criteria-sources/MGMT_CERT')).body.ranks).toEqual([]);
  });

  it('PRO/POLITICAL vẫn bắt buộc ranks', async () => {
    expect((await put(admin.agent, 'PRO', certBody())).status).toBe(400);
    expect((await put(admin.agent, 'POLITICAL', certBody())).status).toBe(400);
  });

  it('đổi sang trường của danh mục khác khi tiêu chuẩn đang chọn chứng chỉ → 409 SOURCE_IN_USE, không đổi gì', async () => {
    expect((await saveStandard([s.items[1]])).status).toBe(200);
    const res = await put(admin.agent, 'MGMT_CERT', { functionId: s.otherFnId, fieldId: otherField });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SOURCE_IN_USE');
    expect(res.body.error.message).toContain('1 chức vụ');
    expect(res.body.error.details).toMatchObject({ positions: 1 });
    expect((await user.agent.get('/api/planning/criteria-sources/MGMT_CERT')).body).toMatchObject({ functionId: s.fnId, fieldId: s.catField });
    expect((await put(admin.agent, 'MGMT_CERT', certBody())).status).toBe(200);
  });

  it('bỏ chứng chỉ khỏi tiêu chuẩn thì đổi nguồn được', async () => {
    expect((await saveStandard([])).status).toBe(200);
    const res = await put(admin.agent, 'MGMT_CERT', { functionId: s.otherFnId, fieldId: otherField });
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ functionId: s.otherFnId, fieldId: otherField });
    expect((await put(admin.agent, 'MGMT_CERT', certBody())).status).toBe(200);
  });
});

describe('QH-US5 chặn xóa nguồn', () => {
  it('xóa trường là nguồn PRO / trường trong fieldMap → 409; trường không dùng xóa được', async () => {
    expect((await put(admin.agent, 'MGMT_CERT', { functionId: s.fnId, fieldId: s.catField })).status).toBe(200);
    const blockedCat = await remove('field', s.catField);
    expect(blockedCat.status).toBe(409);
    expect(blockedCat.body.error.message).toContain('nguồn tiêu chí');
    expect((await put(admin.agent, 'EXPERIENCE', experience({}, { typeFieldId: null, excludedTypeItemIds: [] }))).status).toBe(200);
    expect((await remove('field', s.position)).status).toBe(409);
    expect((await remove('field', s.from)).status).toBe(409);
    expect((await remove('field', s.text)).status).toBe(200);
  });

  it('xóa chức năng là nguồn → 409; hết là nguồn thì xóa được', async () => {
    expect((await remove('function', s.fnId)).status).toBe(409);
    expect((await remove('function', s.otherFnId)).status).toBe(200);
    const fresh = (await post('/api/functions', { name: 'Chức năng rời' })).id;
    expect((await remove('function', fresh)).status).toBe(200);
  });

  it('giữ nguyên nguồn sau khi bị chặn', async () => {
    const res = await user.agent.get('/api/planning/criteria-sources/EXPERIENCE');
    expect(res.body.functionId).toBe(s.fnId);
  });
});
