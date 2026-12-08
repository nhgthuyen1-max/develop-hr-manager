import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { normalize } from '../src/lib/normalize';
import { createTestContext, TestContext } from './helpers';

/** CS3-B02: nguồn chuyên ngành = trường Danh mục trong chức năng nguồn PRO; GET /api/position-standards/major-source. */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body as { id: number; key: string; code?: string };
};
let catalogSeq = 0;
/** Tên danh mục là duy nhất toàn hệ thống (so không dấu): đổi tên danh mục cũ trùng tên của các ca trước để tạo được danh mục mới. */
const freeCatalogName = async (name: string) => {
  const existing = await getDb().selectFrom('lookup_catalogs').select(['id', 'name']).execute();
  for (const row of existing.filter((c) => normalize(c.name) === normalize(name))) {
    await getDb().updateTable('lookup_catalogs').set({ name: `${row.name} (cũ ${row.id})` }).where('id', '=', row.id).execute();
  }
};
const catalogField = async (fnId: number, label: string, catalogName: string) => {
  await freeCatalogName(catalogName);
  const catalog = await post('/api/lookup-catalogs', { name: catalogName, code: `DM${(catalogSeq += 1)}` });
  const field = await post(`/api/functions/${fnId}/fields`, { label, type: 'lookup', options: { lookupType: catalog.code } });
  return { catalogId: catalog.id, catalogCode: catalog.code as string, fieldId: field.id };
};
const setProSource = async (functionId: number, fieldId: number) => {
  const res = await admin.agent.put('/api/planning/criteria-sources/PRO').send({ functionId, fieldId, ranks: [] });
  expect(res.status, res.text).toBe(200);
};
const read = async (as = user) => {
  const res = await as.agent.get('/api/position-standards/major-source');
  expect(res.status).toBe(200);
  return res.body;
};

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('CS3-B02 GET /api/position-standards/major-source', () => {
  it('chưa đặt nguồn Trình độ chuyên môn → NO_PRO_SOURCE; chưa đăng nhập → 401', async () => {
    expect(await read()).toEqual({ status: 'NO_PRO_SOURCE', functionId: null, functionName: null, fieldId: null, catalogId: null, items: [] });
    expect((await ctx.anonymous().get('/api/position-standards/major-source')).status).toBe(401);
  });

  it('chỉ có trường văn bản "Chuyên ngành" (như bản seed) hoặc danh mục khác tên → NO_MAJOR_FIELD, không lấy trường catalog đầu tiên', async () => {
    const fn = await post('/api/functions', { name: 'Bằng cấp' });
    const pro = await catalogField(fn.id, 'Loại bằng', 'Loại bằng');
    await post(`/api/functions/${fn.id}/fields`, { label: 'Chuyên ngành', type: 'text' });
    await setProSource(fn.id, pro.fieldId);
    expect(await read()).toMatchObject({ status: 'NO_MAJOR_FIELD', functionId: fn.id, functionName: 'Bằng cấp', fieldId: null, catalogId: null, items: [] });
    await catalogField(fn.id, 'Hệ đào tạo', 'Hệ');
    expect((await read()).status).toBe('NO_MAJOR_FIELD');
  });

  it('danh mục tên "Chuyên ngành" (khác dấu/hoa thường) → OK; mục ẩn có, mục xóa không, sắp theo tên; USER đọc được', async () => {
    const fn = (await getDb().selectFrom('functions').select('id').where('name', '=', 'Bằng cấp').executeTakeFirstOrThrow()).id;
    const major = await catalogField(fn, 'Ngành học', 'CHUYÊN NGÀNH');
    const b = await post(`/api/lookups/${major.catalogCode}`, { code: 'B', name: 'Bê' });
    const a = await post(`/api/lookups/${major.catalogCode}`, { code: 'A', name: 'Á' });
    const gone = await post(`/api/lookups/${major.catalogCode}`, { code: 'G', name: 'Gone' });
    await getDb().updateTable('lookup_items').set({ is_active: 0 }).where('id', '=', b.id).execute();
    await getDb().updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', gone.id).execute();
    const res = await read();
    expect(res).toMatchObject({ status: 'OK', fieldId: major.fieldId, catalogId: major.catalogId });
    expect(res.items).toEqual([{ id: a.id, code: 'A', name: 'Á', isActive: true }, { id: b.id, code: 'B', name: 'Bê', isActive: false }]);
  });

  it('tên danh mục viết không dấu thường cũng khớp; ưu tiên danh mục đúng tên hơn trường chỉ khớp nhãn', async () => {
    const fn = await post('/api/functions', { name: 'Bằng cấp 2' });
    const pro = await catalogField(fn.id, 'Loại bằng', 'Loại bằng');
    await setProSource(fn.id, pro.fieldId);
    const byLabel = await catalogField(fn.id, 'Chuyên ngành đào tạo', 'Danh sách ngành');
    expect(await read()).toMatchObject({ status: 'OK', fieldId: byLabel.fieldId, catalogId: byLabel.catalogId });
    const byName = await catalogField(fn.id, 'Ngành', 'chuyen nganh');
    expect(await read()).toMatchObject({ status: 'OK', fieldId: byName.fieldId, catalogId: byName.catalogId });
    // Trường đúng tên bị xóa mềm → quay về trường khớp theo nhãn.
    await getDb().updateTable('function_fields').set({ deleted_at: new Date().toISOString() }).where('id', '=', byName.fieldId).execute();
    expect(await read()).toMatchObject({ status: 'OK', fieldId: byLabel.fieldId });
  });

  it('không chọn nhầm chính trường PRO dù nhãn/danh mục chứa "chuyên ngành"', async () => {
    const fn = await post('/api/functions', { name: 'Bằng cấp 3' });
    const pro = await catalogField(fn.id, 'Trình độ chuyên ngành', 'Chuyên ngành');
    await setProSource(fn.id, pro.fieldId);
    expect(await read()).toMatchObject({ status: 'NO_MAJOR_FIELD', functionId: fn.id });
  });

  it('chức năng nguồn bị xóa mềm → NO_PRO_SOURCE', async () => {
    const source = await getDb().selectFrom('criteria_sources').select('function_id').where('criterion', '=', 'PRO').executeTakeFirstOrThrow();
    await getDb().updateTable('functions').set({ deleted_at: new Date().toISOString() }).where('id', '=', source.function_id).execute();
    expect((await read()).status).toBe('NO_PRO_SOURCE');
  });
});
