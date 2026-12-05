import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { releaseImport, tryAcquireImport } from '../src/lib/write-gate';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

const createCatalog = async (name: string): Promise<{ id: number; code: string }> => {
  const res = await admin.agent.post('/api/lookup-catalogs').send({ name });
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const addField = (catalogId: number, body: object) => admin.agent.post(`/api/lookup-catalogs/${catalogId}/fields`).send(body);
const patchField = (id: number, body: object) => admin.agent.patch(`/api/lookup-fields/${id}`).send(body);
const fieldsOf = async (catalogId: number) => (await admin.agent.get(`/api/lookup-catalogs/${catalogId}`)).body.fields as { id: number; key: string; type: string }[];

let xepLoai: { id: number; code: string };
let bacLuong: { id: number; code: string };
let xepLoaiFieldId: number;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  xepLoai = await createCatalog('Xếp loại lương');
  bacLuong = await createCatalog('Bậc lương');
  const res = await addField(bacLuong.id, { label: 'Xếp loại', type: 'lookup', options: { lookupType: xepLoai.code } });
  expect(res.status, res.text).toBe(201);
  xepLoaiFieldId = res.body.id;
});
afterAll(async () => ctx.cleanup());

describe('DM-US2 tạo trường', () => {
  it('201: key sinh từ nhãn, lookup lưu options, audit lookupField', async () => {
    const fields = await fieldsOf(bacLuong.id);
    expect(fields[0]).toMatchObject({ key: 'xep_loai', type: 'lookup' });
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'lookupField').where('entity_id', '=', xepLoaiFieldId).executeTakeFirstOrThrow();
    expect(log.action).toBe('CREATE');
  });

  it('số nguyên có min/max → 201; min > max → 400', async () => {
    const ok = await addField(bacLuong.id, { label: 'Bậc', type: 'number', options: { integer: true, min: 1, max: 20 } });
    expect(ok.status, ok.text).toBe(201);
    expect(ok.body).toMatchObject({ key: 'bac', options: { integer: true, min: 1, max: 20 } });
    const bad = await addField(bacLuong.id, { label: 'Sai', type: 'number', options: { min: 5, max: 1 } });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details['options.min']).toBeTruthy();
  });

  it('danh mục hệ thống thêm được trường liên kết', async () => {
    const pt = await admin.agent.get('/api/lookup-catalogs?includeInactive=true');
    const title = pt.body.data.find((c: { code: string }) => c.code === 'PROFESSIONAL_TITLE');
    const res = await addField(title.id, { label: 'Xếp loại lương', type: 'lookup', options: { lookupType: xepLoai.code } });
    expect(res.status, res.text).toBe(201);
    expect(res.body.key).toBe('xep_loai_luong');
  });

  it('kiểu file/catalog/lạ → 400', async () => {
    for (const type of ['file', 'catalog', 'zzz']) {
      const res = await addField(bacLuong.id, { label: `Kiểu ${type}`, type });
      expect(res.status, type).toBe(400);
      expect(res.body.error.details.type).toBeTruthy();
    }
  });

  it('lookupType không tồn tại / đã xóa / đang ẩn → 400', async () => {
    const missing = await addField(bacLuong.id, { label: 'Ma', type: 'lookup', options: { lookupType: 'KHONG_CO' } });
    expect(missing.status).toBe(400);
    expect(missing.body.error.details['options.lookupType']).toBeTruthy();
    const hidden = await createCatalog('Danh mục ẩn thử');
    await admin.agent.patch(`/api/lookup-catalogs/${hidden.id}`).send({ isActive: false });
    const h = await addField(bacLuong.id, { label: 'An', type: 'lookup', options: { lookupType: hidden.code } });
    expect(h.status).toBe(400);
    const gone = await createCatalog('Danh mục xóa thử');
    const del = await admin.agent.post('/api/delete-requests').send({ entity: 'lookupCatalog', id: gone.id });
    expect(del.status, del.text).toBe(200);
    const done = await admin.agent.delete(`/api/lookup-catalogs/${gone.id}`).send({ confirmToken: del.body.token, confirmText: del.body.confirmText });
    expect(done.status, done.text).toBe(200);
    const d = await addField(bacLuong.id, { label: 'Xoa', type: 'lookup', options: { lookupType: gone.code } });
    expect(d.status).toBe(400);
  });

  it('thiếu lookupType / options lạ → 400', async () => {
    expect((await addField(bacLuong.id, { label: 'Thieu', type: 'lookup' })).status).toBe(400);
    expect((await addField(bacLuong.id, { label: 'La', type: 'lookup', options: { lookupType: xepLoai.code, abc: 1 } })).status).toBe(400);
  });

  it('khóa dành riêng → 400; khóa trùng → 409; nhãn không sinh được khóa → 400', async () => {
    for (const key of ['id', 'code', 'name', 'sort_order', 'is_active', 'rank_level', 'data']) {
      const res = await addField(bacLuong.id, { label: `Dành riêng ${key}`, key, type: 'text' });
      expect(res.status, key).toBe(400);
    }
    expect((await addField(bacLuong.id, { label: 'Nhãn là Name', type: 'text' })).status).toBe(201);
    const byLabel = await addField(bacLuong.id, { label: 'Name', type: 'text' });
    expect(byLabel.status).toBe(201);
    expect(byLabel.body.key).not.toBe('name');
    expect((await addField(bacLuong.id, { label: 'Trùng khóa', key: 'bac', type: 'text' })).status).toBe(409);
    expect((await addField(bacLuong.id, { label: '???', type: 'text' })).status).toBe(400);
  });

  it('quá 20 trường → 409', async () => {
    const full = await createCatalog('Đủ hai mươi trường');
    for (let i = 1; i <= 20; i += 1) expect((await addField(full.id, { label: `Trường số ${i}`, type: 'text' })).status).toBe(201);
    const res = await addField(full.id, { label: 'Trường thừa', type: 'text' });
    expect(res.status).toBe(409);
  });

  it('danh mục không tồn tại → 404', async () => {
    expect((await addField(999999, { label: 'X', type: 'text' })).status).toBe(404);
  });
});

describe('DM-US2 trường hiển thị', () => {
  it('displayFieldKey hợp lệ (code, name, trường text/number/date) → 201; sai → 400', async () => {
    const target = await createCatalog('Đích hiển thị');
    await addField(target.id, { label: 'Ghi chú', type: 'text' });
    await addField(target.id, { label: 'Cờ', type: 'checkbox' });
    const source = await createCatalog('Nguồn hiển thị');
    for (const displayFieldKey of ['code', 'name', 'ghi_chu']) {
      const res = await addField(source.id, { label: `Hiển thị ${displayFieldKey}`, type: 'lookup', options: { lookupType: target.code, displayFieldKey } });
      expect(res.status, `${displayFieldKey} ${res.text}`).toBe(201);
    }
    for (const displayFieldKey of ['co', 'khong_co']) {
      const res = await addField(source.id, { label: `Sai ${displayFieldKey}`, type: 'lookup', options: { lookupType: target.code, displayFieldKey } });
      expect(res.status, displayFieldKey).toBe(400);
      expect(res.body.error.details['options.displayFieldKey']).toBeTruthy();
    }
  });
});

describe('DM-US2 lọc phụ thuộc', () => {
  let loai: { id: number; code: string };
  let bac: { id: number; code: string };
  let doiTuong: { id: number; code: string };

  beforeAll(async () => {
    loai = await createCatalog('Loại lọc');
    bac = await createCatalog('Bậc lọc');
    expect((await addField(bac.id, { label: 'Loại', type: 'lookup', options: { lookupType: loai.code } })).status).toBe(201);
    doiTuong = await createCatalog('Đối tượng lọc');
  });

  it('filter hợp lệ → 201', async () => {
    expect((await addField(doiTuong.id, { label: 'Loại', type: 'lookup', options: { lookupType: loai.code } })).status).toBe(201);
    const res = await addField(doiTuong.id, {
      label: 'Bậc', type: 'lookup', options: { lookupType: bac.code, filter: { sourceFieldKey: 'loai', targetFieldKey: 'loai' } },
    });
    expect(res.status, res.text).toBe(201);
    expect(res.body.options.filter).toEqual({ sourceFieldKey: 'loai', targetFieldKey: 'loai' });
  });

  it('filter sai → 400: nguồn không phải lookup, nguồn không tồn tại, đối chiếu không cùng danh mục', async () => {
    const other = await createCatalog('Đối tượng lọc sai');
    await addField(other.id, { label: 'Văn bản', type: 'text' });
    await addField(other.id, { label: 'Loại', type: 'lookup', options: { lookupType: loai.code } });
    const cases = [
      { sourceFieldKey: 'van_ban', targetFieldKey: 'loai' },
      { sourceFieldKey: 'khong_co', targetFieldKey: 'loai' },
      { sourceFieldKey: 'loai', targetFieldKey: 'khong_co' },
      { sourceFieldKey: 'loai', targetFieldKey: 'name' },
    ];
    for (const filter of cases) {
      const res = await addField(other.id, { label: `Sai ${filter.sourceFieldKey}${filter.targetFieldKey}`, type: 'lookup', options: { lookupType: bac.code, filter } });
      expect(res.status, JSON.stringify(filter)).toBe(400);
      expect(Object.keys(res.body.error.details).some((k) => k.startsWith('options.filter'))).toBe(true);
    }
  });

  it('đối chiếu trỏ danh mục khác với nguồn → 400', async () => {
    const khac = await createCatalog('Loại khác');
    const dich = await createCatalog('Đích lệch');
    await addField(dich.id, { label: 'Loại', type: 'lookup', options: { lookupType: khac.code } });
    const nguon = await createCatalog('Nguồn lệch');
    await addField(nguon.id, { label: 'Loại', type: 'lookup', options: { lookupType: loai.code } });
    const res = await addField(nguon.id, { label: 'Bậc', type: 'lookup', options: { lookupType: dich.code, filter: { sourceFieldKey: 'loai', targetFieldKey: 'loai' } } });
    expect(res.status).toBe(400);
  });

  it('vòng phụ thuộc → 400', async () => {
    const self = await createCatalog('Danh mục tự liên kết');
    const a = await addField(self.id, { label: 'Cha', type: 'lookup', options: { lookupType: self.code } });
    expect(a.status, a.text).toBe(201);
    const b = await addField(self.id, { label: 'Con', type: 'lookup', options: { lookupType: self.code, filter: { sourceFieldKey: 'cha', targetFieldKey: 'cha' } } });
    expect(b.status, b.text).toBe(201);
    const loop = await patchField(a.body.id, { options: { lookupType: self.code, filter: { sourceFieldKey: 'con', targetFieldKey: 'con' } } });
    expect(loop.status).toBe(400);
    expect(loop.body.error.details['options.filter.sourceFieldKey']).toBeTruthy();
    const selfFilter = await patchField(a.body.id, { options: { lookupType: self.code, filter: { sourceFieldKey: 'cha', targetFieldKey: 'cha' } } });
    expect(selfFilter.status).toBe(400);
  });
});

describe('DM-US2 lookup_attr', () => {
  let cat: { id: number; code: string };

  beforeAll(async () => {
    const heSo = await createCatalog('Hệ số nguồn');
    await addField(heSo.id, { label: 'Hệ số', type: 'number', options: { min: 0, max: 20 } });
    await addField(heSo.id, { label: 'Tổng hợp', type: 'lookup_attr', options: { sourceFieldKey: 'x', targetFieldKey: 'name' } });
    cat = await createCatalog('Chứa thông tin liên kết');
    await addField(cat.id, { label: 'Bậc', type: 'lookup', options: { lookupType: heSo.code } });
  });

  it('hợp lệ (đích là number/name) → 201', async () => {
    const res = await addField(cat.id, { label: 'Hệ số', type: 'lookup_attr', options: { sourceFieldKey: 'bac', targetFieldKey: 'he_so' } });
    expect(res.status, res.text).toBe(201);
    expect((await addField(cat.id, { label: 'Tên bậc', type: 'lookup_attr', options: { sourceFieldKey: 'bac', targetFieldKey: 'name' } })).status).toBe(201);
  });

  it('sai → 400: thiếu options, nguồn không phải lookup, đích không có, đích là lookup_attr, nguồn là lookup_attr', async () => {
    const cases: Record<string, unknown>[] = [
      {},
      { sourceFieldKey: 'he_so_khong_co', targetFieldKey: 'he_so' },
      { sourceFieldKey: 'bac', targetFieldKey: 'khong_co' },
      { sourceFieldKey: 'bac', targetFieldKey: 'tong_hop' },
      { sourceFieldKey: 'he_so', targetFieldKey: 'he_so' },
      { sourceFieldKey: 'bac', targetFieldKey: 'he_so', extra: 1 },
    ];
    for (const [i, options] of cases.entries()) {
      const res = await addField(cat.id, { label: `Sai attr ${i}`, type: 'lookup_attr', options });
      expect(res.status, JSON.stringify(options)).toBe(400);
    }
  });
});

describe('DM-US2 sửa, đổi kiểu, đổi đích', () => {
  it('sửa nhãn/thứ tự/hiện ở bảng/trường hiển thị → 200, audit UPDATE', async () => {
    const target = await createCatalog('Sửa đích');
    await addField(target.id, { label: 'Ghi chú', type: 'text' });
    const src = await createCatalog('Sửa nguồn');
    const f = await addField(src.id, { label: 'Liên kết', type: 'lookup', options: { lookupType: target.code } });
    const res = await patchField(f.body.id, { label: 'Liên kết mới', sortOrder: 5, showInList: true, options: { lookupType: target.code, displayFieldKey: 'ghi_chu' } });
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ label: 'Liên kết mới', sortOrder: 5, showInList: true, key: 'lien_ket' });
    expect(res.body.options.displayFieldKey).toBe('ghi_chu');
    const logs = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'lookupField').where('entity_id', '=', f.body.id).execute();
    expect(logs.map((l) => l.action)).toEqual(['CREATE', 'UPDATE']);
  });

  it('đổi key → 400; đổi kiểu khi chưa có dữ liệu → 200', async () => {
    const cat = await createCatalog('Đổi kiểu trống');
    const f = await addField(cat.id, { label: 'Giá trị', type: 'text' });
    expect((await patchField(f.body.id, { key: 'khac' })).status).toBe(400);
    const res = await patchField(f.body.id, { type: 'number', options: { integer: true } });
    expect(res.status, res.text).toBe(200);
    expect(res.body.type).toBe('number');
  });

  it('đổi kiểu / đổi danh mục đích khi trường đã có giá trị → 409 "Hãy tạo trường mới"', async () => {
    const other = await createCatalog('Đích khác để đổi');
    const cat = await createCatalog('Có dữ liệu');
    const text = await addField(cat.id, { label: 'Văn bản', type: 'text' });
    const link = await addField(cat.id, { label: 'Liên kết', type: 'lookup', options: { lookupType: xepLoai.code } });
    await getDb().insertInto('lookup_items').values({ type: cat.code, code: 'M1', name: 'Mục 1', sort_order: 1, is_active: 1, data: JSON.stringify({ van_ban: 'abc', lien_ket: 1 }), search_text: 'm1 muc 1' } as never).execute();
    const retype = await patchField(text.body.id, { type: 'number' });
    expect(retype.status).toBe(409);
    expect(retype.body.error.details.type).toContain('tạo trường mới');
    const retarget = await patchField(link.body.id, { options: { lookupType: other.code } });
    expect(retarget.status).toBe(409);
    expect(retarget.body.error.details['options.lookupType']).toContain('tạo trường mới');
    const sameTarget = await patchField(link.body.id, { options: { lookupType: xepLoai.code, displayFieldKey: 'code' } });
    expect(sameTarget.status, sameTarget.text).toBe(200);
  });

  it('đổi kiểu trường đang bị trường khác tham chiếu → 409 kèm nơi dùng', async () => {
    const dich = await createCatalog('Bị tham chiếu');
    await addField(dich.id, { label: 'Ghi chú', type: 'text' });
    const nguon = await createCatalog('Tham chiếu tới');
    await addField(nguon.id, { label: 'Liên kết', type: 'lookup', options: { lookupType: dich.code, displayFieldKey: 'ghi_chu' } });
    const ghiChu = (await fieldsOf(dich.id)).find((f) => f.key === 'ghi_chu') as { id: number };
    const res = await patchField(ghiChu.id, { type: 'number' });
    expect(res.status).toBe(409);
    expect(res.body.error.details.usages[0]).toContain('Tham chiếu tới');
  });
});

describe('DM-US2 sắp xếp', () => {
  it('PUT order đặt lại sort_order; thiếu/trùng/thừa → 400', async () => {
    const cat = await createCatalog('Sắp xếp trường');
    const ids: number[] = [];
    for (const label of ['Một', 'Hai', 'Ba']) ids.push((await addField(cat.id, { label, type: 'text' })).body.id);
    const reversed = [...ids].reverse();
    const res = await admin.agent.put(`/api/lookup-catalogs/${cat.id}/fields/order`).send({ fieldIds: reversed });
    expect(res.status, res.text).toBe(200);
    expect(res.body.data.map((f: { id: number }) => f.id)).toEqual(reversed);
    expect((await fieldsOf(cat.id)).map((f) => f.id)).toEqual(reversed);
    for (const fieldIds of [[ids[0]], [ids[0], ids[0], ids[1]], [...ids, 999999]]) {
      expect((await admin.agent.put(`/api/lookup-catalogs/${cat.id}/fields/order`).send({ fieldIds })).status).toBe(400);
    }
  });
});

describe('phân quyền và cổng ghi', () => {
  it('USER ghi → 403; chưa đăng nhập → 401; thiếu CSRF → 403; đang nhập Excel → 503', async () => {
    expect((await user.agent.post(`/api/lookup-catalogs/${bacLuong.id}/fields`).send({ label: 'U', type: 'text' })).status).toBe(403);
    expect((await user.agent.patch(`/api/lookup-fields/${xepLoaiFieldId}`).send({ label: 'U' })).status).toBe(403);
    expect((await user.agent.put(`/api/lookup-catalogs/${bacLuong.id}/fields/order`).send({ fieldIds: [1] })).status).toBe(403);
    expect((await ctx.anonymous().post(`/api/lookup-catalogs/${bacLuong.id}/fields`).send({ label: 'A', type: 'text' })).status).toBe(401);
    const noCsrf = await admin.agent.post(`/api/lookup-catalogs/${bacLuong.id}/fields`).set('X-Requested-With', '').send({ label: 'C', type: 'text' });
    expect(noCsrf.status).toBe(403);
    expect(tryAcquireImport({ userId: admin.userId, importedBy: 'test', importJobId: 'job' }).ok).toBe(true);
    try {
      const res = await addField(bacLuong.id, { label: 'Bận', type: 'text' });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('IMPORT_IN_PROGRESS');
    } finally {
      releaseImport();
    }
  });
});
