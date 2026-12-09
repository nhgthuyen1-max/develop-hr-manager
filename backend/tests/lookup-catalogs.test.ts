import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { releaseImport, tryAcquireImport } from '../src/lib/write-gate';
import { LOOKUP_TYPES } from '../src/modules/lookups/types';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

const create = (body: object) => admin.agent.post('/api/lookup-catalogs').send(body);
const patch = (id: number, body: object) => admin.agent.patch(`/api/lookup-catalogs/${id}`).send(body);
const requestDelete = (id: number) => admin.agent.post('/api/delete-requests').send({ entity: 'lookupCatalog', id });

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
});
afterAll(async () => ctx.cleanup());

describe('DM-US1 tạo danh mục', () => {
  it('201: mã sinh từ tên (bỏ dấu, in hoa), CUSTOM, version 1', async () => {
    const res = await create({ name: 'Xếp loại lương' });
    expect(res.status, res.text).toBe(201);
    expect(res.body).toMatchObject({
      code: 'XEP_LOAI_LUONG', name: 'Xếp loại lương', isSystem: false, origin: 'CUSTOM', isActive: true, version: 1, itemCount: 0, fieldCount: 0,
    });
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'lookupCatalog').where('entity_id', '=', res.body.id).executeTakeFirstOrThrow();
    expect(log.action).toBe('CREATE');
  });

  it('mã nhập tay được in hoa; sai mẫu: 400 code', async () => {
    const ok = await create({ name: 'Danh mục viết tắt', code: 'xll' });
    expect(ok.status).toBe(201);
    expect(ok.body.code).toBe('XLL');
    for (const code of ['1abc', 'a', 'có dấu', 'a-b', 'A'.repeat(51)]) {
      const res = await create({ name: `Sai mã ${code.length}${code}`, code });
      expect(res.status, code).toBe(400);
      expect(res.body.error.details.code).toBeTruthy();
    }
  });

  it('tên bắt đầu bằng số: tiền tố DM_', async () => {
    const res = await create({ name: '2024 Chỉ tiêu' });
    expect(res.status).toBe(201);
    expect(res.body.code).toBe('DM_2024_CHI_TIEU');
  });

  it('thiếu tên/quá 100 ký tự: 400', async () => {
    expect((await create({})).status).toBe(400);
    expect((await create({ name: '   ' })).status).toBe(400);
    expect((await create({ name: 'x'.repeat(101) })).status).toBe(400);
  });

  it('trùng tên (không dấu, không phân biệt hoa/thường) hoặc trùng mã: 409', async () => {
    const byName = await create({ name: 'XEP LOAI LUONG', code: 'KHAC_MA' });
    expect(byName.status).toBe(409);
    expect(byName.body.error.details.name).toBeTruthy();
    const byCode = await create({ name: 'Tên khác hẳn', code: 'xep_loai_luong' });
    expect(byCode.status).toBe(409);
    expect(byCode.body.error.details.code).toBeTruthy();
    const system = await create({ name: 'Position', code: 'position' });
    expect(system.status).toBe(409);
  });

  it('tên/mã của danh mục đã xóa vẫn chặn, gợi ý Thùng rác', async () => {
    const made = (await create({ name: 'Sẽ xóa', code: 'SE_XOA' })).body;
    const step1 = await requestDelete(made.id);
    expect(step1.status, step1.text).toBe(200);
    const del = await admin.agent.delete(`/api/lookup-catalogs/${made.id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
    expect(del.status, del.text).toBe(200);
    const byCode = await create({ name: 'Tên mới', code: 'SE_XOA' });
    expect(byCode.status).toBe(409);
    expect(byCode.body.error.details.code).toContain('Thùng rác');
    const byName = await create({ name: 'Sẽ xóa', code: 'MA_MOI' });
    expect(byName.status).toBe(409);
    expect(byName.body.error.details.name).toContain('Thùng rác');
    expect((await admin.agent.get(`/api/lookup-catalogs/${made.id}`)).status).toBe(404);
    expect((await admin.agent.get('/api/lookups/SE_XOA')).status).toBe(404);
  });

  it('quá 200 danh mục: 409', async () => {
    const { n } = await getDb().selectFrom('lookup_catalogs').select((eb) => eb.fn.countAll<number>().as('n')).where('deleted_at', 'is', null).executeTakeFirstOrThrow();
    const rows = Array.from({ length: 200 - n }, (_v, i) => ({ code: `FILL_${i}`, name: `Lấp đầy ${i}` }));
    for (const row of rows) await getDb().insertInto('lookup_catalogs').values({ ...row, is_system: 0, origin: 'CUSTOM' }).execute();
    const res = await create({ name: 'Vượt giới hạn' });
    expect(res.status).toBe(409);
    await getDb().deleteFrom('lookup_catalogs').where('code', 'like', 'FILL_%').execute();
  });
});

describe('DM-US1 sửa, ẩn, version', () => {
  let id: number;
  beforeAll(async () => {
    id = (await create({ name: 'Danh mục sửa thử' })).body.id;
  });

  it('PATCH 200: đổi tên/mô tả/thứ tự, version tăng, audit UPDATE', async () => {
    const res = await patch(id, { name: 'Danh mục đã sửa', description: 'Mô tả', sortOrder: 5000, version: 1 });
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ name: 'Danh mục đã sửa', description: 'Mô tả', sortOrder: 5000, version: 2, code: 'DANH_MUC_SUA_THU' });
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'lookupCatalog').where('entity_id', '=', id).where('action', '=', 'UPDATE').executeTakeFirstOrThrow();
    expect(String(log.after)).toContain('Danh mục đã sửa');
  });

  it('version cũ: 409 VERSION_CONFLICT; không gửi version vẫn nhận', async () => {
    const stale = await patch(id, { name: 'Lỗi thời', version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    expect((await patch(id, { description: 'Không version' })).status).toBe(200);
  });

  it('gửi code: 400; khóa lạ: 400; body rỗng: 400; tên trùng danh mục khác: 409', async () => {
    const res = await patch(id, { code: 'MA_MOI' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.code).toBe('Không đổi được mã danh mục');
    expect((await patch(id, { isSystem: true })).status).toBe(400);
    expect((await patch(id, {})).status).toBe(400);
    expect((await patch(id, { name: 'xep loai luong' })).status).toBe(409);
  });

  it('ẩn danh mục: không có trong /lookups/types và includeInactive=false; biểu ghi vẫn dùng được', async () => {
    const hidden = await patch(id, { isActive: false });
    expect(hidden.status).toBe(200);
    expect(hidden.body.isActive).toBe(false);
    const types = (await user.agent.get('/api/lookups/types')).body.data as { type: string }[];
    expect(types.map((t) => t.type)).not.toContain('DANH_MUC_SUA_THU');
    const active = (await user.agent.get('/api/lookup-catalogs?includeInactive=false')).body.data as { code: string }[];
    expect(active.map((c) => c.code)).not.toContain('DANH_MUC_SUA_THU');
    const all = (await user.agent.get('/api/lookup-catalogs')).body.data as { code: string }[];
    expect(all.map((c) => c.code)).toContain('DANH_MUC_SUA_THU');
    const item = await admin.agent.post('/api/lookups/DANH_MUC_SUA_THU').send({ code: 'A', name: 'Biểu ghi trong danh mục ẩn' });
    expect(item.status).toBe(201);
    expect((await patch(id, { isActive: true })).status).toBe(200);
  });
});

describe('DM-US1 danh mục hệ thống', () => {
  let titleId: number;
  beforeAll(async () => {
    const list = (await admin.agent.get('/api/lookup-catalogs')).body.data as { id: number; code: string }[];
    titleId = list.find((c) => c.code === 'PROFESSIONAL_TITLE')!.id;
  });

  it('đổi tên 200; ẩn 409; xóa bước 1 409', async () => {
    const renamed = await patch(titleId, { name: 'Chức danh nghề nghiệp (CDNN)' });
    expect(renamed.status, renamed.text).toBe(200);
    expect(renamed.body).toMatchObject({ isSystem: true, origin: 'SYSTEM' });
    expect((await user.agent.get('/api/lookups/types')).body.data.find((t: { type: string }) => t.type === 'PROFESSIONAL_TITLE').label).toBe('Chức danh nghề nghiệp (CDNN)');
    const hide = await patch(titleId, { isActive: false });
    expect(hide.status).toBe(409);
    expect(hide.body.error.message).toContain('không ẩn được');
    const del = await requestDelete(titleId);
    expect(del.status).toBe(409);
    expect(del.body.error.message).toContain('không xóa được');
    await patch(titleId, { name: 'Chức danh nghề nghiệp' });
  });
});

describe('DM-US1 danh sách và phân quyền', () => {
  it('GET kèm itemCount/fieldCount/isSystem/origin; 16 danh mục hệ thống (15 cũ + Loại hình đào tạo)', async () => {
    const res = await user.agent.get('/api/lookup-catalogs');
    expect(res.status).toBe(200);
    const system = (res.body.data as { isSystem: boolean; origin: string; itemCount: number; fieldCount: number }[]).filter((c) => c.isSystem);
    expect(system).toHaveLength(LOOKUP_TYPES.length + 1);
    expect(system.every((c) => c.origin === 'SYSTEM' && typeof c.itemCount === 'number' && c.fieldCount === 0)).toBe(true);
  });

  it('GET /:id kèm fields[]; id không có: 404', async () => {
    const id = (await create({ name: 'Có chi tiết' })).body.id;
    const res = await user.agent.get(`/api/lookup-catalogs/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.fields).toEqual([]);
    expect((await user.agent.get('/api/lookup-catalogs/999999')).status).toBe(404);
  });

  it('originFunction có với danh mục chuyển từ chức năng', async () => {
    const fn = await getDb().insertInto('functions').values({ code: 'chuc_nang_thu', name: 'Chức năng thử' }).returning('id').executeTakeFirstOrThrow();
    await getDb().insertInto('lookup_catalogs').values({ code: 'TU_CHUC_NANG', name: 'Từ chức năng', is_system: 0, origin: 'FUNCTION', origin_function_id: fn.id }).execute();
    const list = (await user.agent.get('/api/lookup-catalogs')).body.data as { code: string; originFunction: { code: string } | null }[];
    expect(list.find((c) => c.code === 'TU_CHUC_NANG')?.originFunction?.code).toBe('chuc_nang_thu');
  });

  it('USER ghi: 403; GET: 200; chưa đăng nhập: 401; thiếu CSRF: 403', async () => {
    expect((await user.agent.post('/api/lookup-catalogs').send({ name: 'USER thử' })).status).toBe(403);
    expect((await user.agent.patch('/api/lookup-catalogs/1').send({ name: 'USER thử' })).status).toBe(403);
    expect((await user.agent.get('/api/lookup-catalogs')).status).toBe(200);
    expect((await ctx.anonymous().get('/api/lookup-catalogs')).status).toBe(401);
    expect((await ctx.anonymous().get('/api/lookups/types')).status).toBe(401);
    const noCsrf = await admin.agent.post('/api/lookup-catalogs').set('X-Requested-With', '').send({ name: 'Không CSRF' });
    expect(noCsrf.status).toBe(403);
  });

  it('đang nhập Excel: ghi 503 IMPORT_IN_PROGRESS, đọc vẫn 200', async () => {
    expect(tryAcquireImport({ userId: admin.userId, importedBy: 'test', importJobId: 'job' }).ok).toBe(true);
    try {
      const res = await create({ name: 'Trong lúc nhập' });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('IMPORT_IN_PROGRESS');
      expect((await admin.agent.get('/api/lookup-catalogs')).status).toBe(200);
    } finally {
      releaseImport();
    }
  });
});

describe('DM-US1 /lookups/types và /lookups/:type theo DB', () => {
  it('15 loại hệ thống đứng đầu theo thứ tự cũ, danh mục tùy biến theo sau', async () => {
    await create({ name: 'Danh mục cuối' });
    const types = (await user.agent.get('/api/lookups/types')).body.data as { type: string; label: string }[];
    expect(types.slice(0, LOOKUP_TYPES.length).map((t) => t.type)).toEqual(LOOKUP_TYPES.map((t) => t.type));
    expect(types.slice(LOOKUP_TYPES.length).length).toBeGreaterThan(0);
    expect(types[types.length - 1].type).toBe('DANH_MUC_CUOI');
  });

  it('CRUD mã/tên với danh mục mới; mã trùng trong danh mục 409; trùng ở danh mục khác được', async () => {
    const created = await admin.agent.post('/api/lookups/XEP_LOAI_LUONG').send({ code: 'A1', name: 'Viên chức loại A1' });
    expect(created.status, created.text).toBe(201);
    expect((await admin.agent.post('/api/lookups/XEP_LOAI_LUONG').send({ code: 'a1', name: 'Trùng' })).status).toBe(409);
    expect((await admin.agent.post('/api/lookups/XLL').send({ code: 'A1', name: 'Danh mục khác' })).status).toBe(201);
    const renamed = await admin.agent.patch(`/api/lookups/XEP_LOAI_LUONG/${created.body.id}`).send({ name: 'Loại A1 (sửa)' });
    expect(renamed.status).toBe(200);
    const list = await user.agent.get('/api/lookups/XEP_LOAI_LUONG');
    expect(list.status).toBe(200);
    expect(list.body.data.map((i: { name: string }) => i.name)).toEqual(['Loại A1 (sửa)']);
    const count = (await admin.agent.get('/api/lookup-catalogs')).body.data.find((c: { code: string }) => c.code === 'XEP_LOAI_LUONG').itemCount;
    expect(count).toBe(1);
  });

  it('xóa biểu ghi 2 bước trong danh mục mới; sai danh mục: 404', async () => {
    const item = (await admin.agent.post('/api/lookups/XEP_LOAI_LUONG').send({ code: 'B1', name: 'Bỏ đi' })).body;
    const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: item.id });
    expect(step1.status, step1.text).toBe(200);
    const wrong = await admin.agent.delete(`/api/lookups/XLL/${item.id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
    expect(wrong.status).toBe(404);
    const ok = await admin.agent.delete(`/api/lookups/XEP_LOAI_LUONG/${item.id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
    expect(ok.status, ok.text).toBe(200);
  });

  it('mã không tồn tại: 404 (GET, POST, PATCH); USER ghi: 403', async () => {
    expect((await user.agent.get('/api/lookups/KHONG_CO')).status).toBe(404);
    expect((await admin.agent.post('/api/lookups/KHONG_CO').send({ code: 'A', name: 'A' })).status).toBe(404);
    expect((await admin.agent.patch('/api/lookups/KHONG_CO/1').send({ name: 'A' })).status).toBe(404);
    expect((await user.agent.post('/api/lookups/XEP_LOAI_LUONG').send({ code: 'U1', name: 'U' })).status).toBe(403);
  });
});
