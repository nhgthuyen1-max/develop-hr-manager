import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

const post = (type: string, body: object) => admin.agent.post(`/api/lookups/${type}`).send(body);
const patch = (type: string, id: number, body: object) => admin.agent.patch(`/api/lookups/${type}/${id}`).send(body);
const list = async (type: string, query = '') => (await admin.agent.get(`/api/lookups/${type}${query}`)).body.data as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
const newCatalog = async (name: string): Promise<{ id: number; code: string }> => {
  const res = await admin.agent.post('/api/lookup-catalogs').send({ name });
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const newField = async (catalogId: number, body: object): Promise<void> => {
  const res = await admin.agent.post(`/api/lookup-catalogs/${catalogId}/fields`).send(body);
  expect(res.status, res.text).toBe(201);
};
const errorsOf = (res: { body: { error: { details: Record<string, string> } } }) => res.body.error.details;

let xepLoai: { id: number; code: string };
let bacLuong: { id: number; code: string };
let hoSoLuong: { id: number; code: string };
let a1: number;
let a21: number;
let a11: number;
let a12: number;
let a211: number;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');

  xepLoai = await newCatalog('Xếp loại lương');
  a1 = (await post(xepLoai.code, { code: 'A1', name: 'Viên chức loại A1' })).body.id;
  a21 = (await post(xepLoai.code, { code: 'A2.1', name: 'Viên chức loại A2, nhóm 1' })).body.id;

  bacLuong = await newCatalog('Bậc lương');
  await newField(bacLuong.id, { label: 'Xếp loại', type: 'lookup', options: { lookupType: xepLoai.code } });
  await newField(bacLuong.id, { label: 'Bậc', type: 'number', options: { integer: true, min: 1, max: 20 } });
  await newField(bacLuong.id, { label: 'Hệ số', type: 'number', options: { min: 0, max: 20 } });
  await newField(bacLuong.id, { label: 'Ghi chú', type: 'text', options: { maxLength: 20 } });
  await newField(bacLuong.id, { label: 'Ngày áp dụng', type: 'date' });
  await newField(bacLuong.id, { label: 'Đang áp dụng', type: 'checkbox' });
  await newField(bacLuong.id, { label: 'Bậc cha', type: 'lookup', options: { lookupType: bacLuong.code } });
  await newField(bacLuong.id, { label: 'Xếp loại (tên)', type: 'lookup_attr', options: { sourceFieldKey: 'xep_loai', targetFieldKey: 'name' } });

  a11 = (await post(bacLuong.code, { code: 'A1-1', name: 'A1 bậc 1', data: { xep_loai: a1, bac: 1, he_so: 2.34 } })).body.id;
  a12 = (await post(bacLuong.code, { code: 'A1-2', name: 'A1 bậc 2', data: { xep_loai: a1, bac: 2, he_so: 2.67 } })).body.id;
  a211 = (await post(bacLuong.code, { code: 'A2.1-1', name: 'A2.1 bậc 1', data: { xep_loai: a21, bac: 1, he_so: 4.4 } })).body.id;

  hoSoLuong = await newCatalog('Diễn biến lương danh mục');
  await newField(hoSoLuong.id, { label: 'Xếp loại', type: 'lookup', options: { lookupType: xepLoai.code } });
  await newField(hoSoLuong.id, { label: 'Bậc lương', type: 'lookup', options: { lookupType: bacLuong.code, filter: { sourceFieldKey: 'xep_loai', targetFieldKey: 'xep_loai' } } });
  await newField(hoSoLuong.id, { label: 'Hệ số', type: 'lookup_attr', options: { sourceFieldKey: 'bac_luong', targetFieldKey: 'he_so' } });
});
afterAll(async () => ctx.cleanup());

describe('DM-US3 lưu và đọc giá trị', () => {
  it('GET: mỗi dòng có data, refs, attrs, version', async () => {
    const row = (await list(bacLuong.code)).find((r) => r.id === a12) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(row).toMatchObject({ code: 'A1-2', version: 1, data: { xep_loai: a1, bac: 2, he_so: 2.67 } });
    expect(row.refs.xep_loai).toEqual({ id: a1, code: 'A1', name: 'Viên chức loại A1', display: 'Viên chức loại A1', isActive: true, deleted: false });
    expect(row.attrs).toEqual({ xep_loai_ten: 'Viên chức loại A1' });
  });

  it('thiếu giá trị mọi trường → 201; data rỗng', async () => {
    const res = await post(bacLuong.code, { code: 'TRONG', name: 'Biểu ghi trống' });
    expect(res.status, res.text).toBe(201);
    expect(res.body).toMatchObject({ data: {}, refs: {}, version: 1 });
    expect(res.body.attrs).toEqual({ xep_loai_ten: null });
  });

  it('audit có data trước/sau', async () => {
    const res = await patch(bacLuong.code, a11, { data: { xep_loai: a1, bac: 1, he_so: 2.35 } });
    expect(res.status, res.text).toBe(200);
    const logs = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'lookup').where('entity_id', '=', a11).orderBy('id').execute();
    expect(JSON.parse(logs[0].after as string).data).toMatchObject({ he_so: 2.34 });
    expect(JSON.parse(logs[1].before as string).data).toMatchObject({ he_so: 2.34 });
    expect(JSON.parse(logs[1].after as string).data).toMatchObject({ he_so: 2.35 });
    await patch(bacLuong.code, a11, { data: { xep_loai: a1, bac: 1, he_so: 2.34 } });
  });

  it('tìm q không dấu trên mã, tên, văn bản, tên liên kết', async () => {
    const codes = async (q: string) => (await list(bacLuong.code, `?q=${encodeURIComponent(q)}`)).map((r) => r.code).sort();
    expect(await codes('a1 bac')).toEqual(['A1-1', 'A1-2']);
    expect(await codes('A2.1')).toEqual(['A2.1-1']);
    expect(await codes('vien chuc loai a2')).toEqual(['A2.1-1']);
    expect(await codes('khong co gi')).toEqual([]);
    const withText = await post(bacLuong.code, { code: 'VB', name: 'Có văn bản', data: { ghi_chu: 'Đặc thù miền núi' } });
    expect(withText.status).toBe(201);
    expect(await codes('dac thu mien nui')).toEqual(['VB']);
  });
});

describe('DM-US3 lỗi giá trị theo data.<key>', () => {
  const bad = async (data: object, key: string) => {
    const res = await post(bacLuong.code, { code: `L${Math.random().toString(36).slice(2, 8)}`, name: 'Lỗi', data });
    expect(res.status, JSON.stringify(data)).toBe(400);
    expect(errorsOf(res)[`data.${key}`], JSON.stringify(errorsOf(res))).toBeTruthy();
  };

  it('số: sai kiểu, ngoài min–max, không nguyên', async () => {
    await bad({ he_so: 'abc' }, 'he_so');
    await bad({ he_so: 21 }, 'he_so');
    await bad({ bac: 0 }, 'bac');
    await bad({ bac: 21 }, 'bac');
    await bad({ bac: 1.5 }, 'bac');
  });

  it('ngày, văn bản, checkbox', async () => {
    await bad({ ngay_ap_dung: '2026-02-30' }, 'ngay_ap_dung');
    await bad({ ngay_ap_dung: '30/01/2026' }, 'ngay_ap_dung');
    await bad({ ghi_chu: 'x'.repeat(21) }, 'ghi_chu');
    await bad({ ghi_chu: 5 }, 'ghi_chu');
    await bad({ dang_ap_dung: 'true' }, 'dang_ap_dung');
  });

  it('liên kết: không phải id, sai danh mục, đã ẩn/xóa (khi đổi), trỏ chính nó', async () => {
    await bad({ xep_loai: 'A1' }, 'xep_loai');
    await bad({ xep_loai: 1.5 }, 'xep_loai');
    await bad({ xep_loai: a12 }, 'xep_loai');
    await bad({ xep_loai: 999999 }, 'xep_loai');
    const hidden = (await post(xepLoai.code, { code: 'AN', name: 'Loại ẩn' })).body.id;
    await patch(xepLoai.code, hidden, { isActive: false });
    await bad({ xep_loai: hidden }, 'xep_loai');
    const self = await patch(bacLuong.code, a12, { data: { xep_loai: a1, bac: 2, he_so: 2.67, bac_cha: a12 } });
    expect(self.status).toBe(400);
    expect(errorsOf(self)['data.bac_cha']).toContain('chính nó');
    const ok = await patch(bacLuong.code, a12, { data: { xep_loai: a1, bac: 2, he_so: 2.67, bac_cha: a11 } });
    expect(ok.status, ok.text).toBe(200);
    await patch(bacLuong.code, a12, { data: { xep_loai: a1, bac: 2, he_so: 2.67 } });
  });

  it('khóa lạ và gửi giá trị cho lookup_attr → 400 (chỉ đọc)', async () => {
    await bad({ khong_co: 1 }, 'khong_co');
    await bad({ xep_loai_ten: 'x' }, 'xep_loai_ten');
    const res = await post(bacLuong.code, { code: 'RO', name: 'Chỉ đọc', data: { xep_loai_ten: 'x' } });
    expect(errorsOf(res)['data.xep_loai_ten']).toContain('chỉ đọc');
  });

  it('data không phải đối tượng → 400', async () => {
    expect((await post(bacLuong.code, { code: 'D1', name: 'D', data: [] })).status).toBe(400);
    expect((await post(bacLuong.code, { code: 'D2', name: 'D', data: 'x' })).status).toBe(400);
  });

  it('giữ nguyên giá trị liên kết đã ẩn khi sửa trường khác → 200', async () => {
    const temp = (await post(xepLoai.code, { code: 'TAM', name: 'Loại tạm' })).body.id;
    const item = (await post(bacLuong.code, { code: 'GIU', name: 'Giữ ẩn', data: { xep_loai: temp, bac: 3 } })).body;
    await patch(xepLoai.code, temp, { isActive: false });
    const keep = await patch(bacLuong.code, item.id, { data: { xep_loai: temp, bac: 4 } });
    expect(keep.status, keep.text).toBe(200);
    expect(keep.body.refs.xep_loai).toMatchObject({ id: temp, isActive: false });
    expect(keep.body.data.bac).toBe(4);
  });
});

describe('DM-US3 phiên bản', () => {
  it('version tăng mỗi lần sửa; lệch → 409; không gửi version vẫn nhận', async () => {
    const item = (await post(bacLuong.code, { code: 'VER', name: 'Phiên bản' })).body;
    expect(item.version).toBe(1);
    const first = await patch(bacLuong.code, item.id, { name: 'Phiên bản 2', version: 1 });
    expect(first.status, first.text).toBe(200);
    expect(first.body.version).toBe(2);
    const stale = await patch(bacLuong.code, item.id, { name: 'Cũ', version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    const noVersion = await patch(bacLuong.code, item.id, { name: 'Không version' });
    expect(noVersion.status).toBe(200);
    expect(noVersion.body.version).toBe(3);
  });
});

describe('DM-US3 danh mục hệ thống', () => {
  it('CDNN thêm trường xep_loai_luong, lưu giá trị; version hồ sơ không đổi', async () => {
    const catalogs = (await admin.agent.get('/api/lookup-catalogs')).body.data as { id: number; code: string }[];
    const cdnn = catalogs.find((c) => c.code === 'PROFESSIONAL_TITLE') as { id: number; code: string };
    await newField(cdnn.id, { label: 'Xếp loại lương', type: 'lookup', options: { lookupType: xepLoai.code } });
    const db = getDb();
    const unit = await db.insertInto('units').values({ code: 'DV1', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
    const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K1', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow();
    const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC1', name: 'Viên chức' }).returning('id').executeTakeFirstOrThrow();
    const title = (await post('PROFESSIONAL_TITLE', { code: 'BS1', name: 'Bác sĩ' })).body.id;
    const emp = await db.insertInto('employees').values({
      full_name: 'Nguyễn Văn A', staff_code: 'CB1', gender: 'MALE', date_of_birth: '1990-01-01', unit_id: unit.id, department_id: dept.id, employee_type_id: type.id, professional_title_id: title,
    } as never).returning(['id', 'version']).executeTakeFirstOrThrow();
    const res = await patch('PROFESSIONAL_TITLE', title, { data: { xep_loai_luong: a1 } });
    expect(res.status, res.text).toBe(200);
    expect(res.body.refs.xep_loai_luong.code).toBe('A1');
    const after = await db.selectFrom('employees').select('version').where('id', '=', emp.id).executeTakeFirstOrThrow();
    expect(after.version).toBe(emp.version);
  });

  it('danh mục không có trường: gửi data có khóa → 400', async () => {
    const res = await post('ETHNICITY', { code: 'XX', name: 'Khác', data: { a: 1 } });
    expect(res.status).toBe(400);
    expect(errorsOf(res)['data.a']).toBeTruthy();
  });
});

describe('DM-US4 lọc phụ thuộc và thông tin theo liên kết (danh mục)', () => {
  it('filterField/filterValue: đúng A1-1, A1-2', async () => {
    const rows = await list(bacLuong.code, `?active=true&filterField=xep_loai&filterValue=${a1}`);
    expect(rows.map((r) => r.code).sort()).toEqual(['A1-1', 'A1-2']);
  });

  it('filterField không phải trường lookup, thiếu cặp, filterValue sai → 400', async () => {
    expect((await admin.agent.get(`/api/lookups/${bacLuong.code}?filterField=bac&filterValue=1`)).status).toBe(400);
    expect((await admin.agent.get(`/api/lookups/${bacLuong.code}?filterField=khong_co&filterValue=1`)).status).toBe(400);
    expect((await admin.agent.get(`/api/lookups/${bacLuong.code}?filterField=xep_loai`)).status).toBe(400);
    expect((await admin.agent.get(`/api/lookups/${bacLuong.code}?filterValue=1`)).status).toBe(400);
    expect((await admin.agent.get(`/api/lookups/${bacLuong.code}?filterField=xep_loai&filterValue=abc`)).status).toBe(400);
  });

  it('lưu {xep_loai:A1, bac_luong:A1-2} → attrs.he_so = 2.67, không lưu he_so', async () => {
    const res = await post(hoSoLuong.code, { code: 'HS1', name: 'Hồ sơ 1', data: { xep_loai: a1, bac_luong: a12 } });
    expect(res.status, res.text).toBe(201);
    expect(res.body.data).toEqual({ xep_loai: a1, bac_luong: a12 });
    expect(res.body.attrs).toEqual({ he_so: 2.67 });
  });

  it('bậc không thuộc xếp loại → 400; thiếu xếp loại → 400; gửi he_so → 400', async () => {
    const wrong = await post(hoSoLuong.code, { code: 'HS2', name: 'Sai', data: { xep_loai: a1, bac_luong: a211 } });
    expect(wrong.status).toBe(400);
    expect(errorsOf(wrong)['data.bac_luong']).toBe('Bậc lương không thuộc Xếp loại đã chọn');
    const missing = await post(hoSoLuong.code, { code: 'HS3', name: 'Thiếu', data: { bac_luong: a12 } });
    expect(missing.status).toBe(400);
    expect(errorsOf(missing)['data.bac_luong']).toBe('Hãy chọn Xếp loại trước');
    const readOnly = await post(hoSoLuong.code, { code: 'HS4', name: 'RO', data: { xep_loai: a1, bac_luong: a12, he_so: 9 } });
    expect(readOnly.status).toBe(400);
    expect(errorsOf(readOnly)['data.he_so']).toContain('chỉ đọc');
  });

  it('chỉ kiểm tra lọc khi nguồn hoặc đích đổi: sửa tên khi dữ liệu cũ lệch vẫn 200', async () => {
    const hs = (await list(hoSoLuong.code)).find((r) => r.code === 'HS1') as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    await getDb().updateTable('lookup_items').set({ data: JSON.stringify({ xep_loai: a21, bac_luong: a12 }) }).where('id', '=', hs.id).execute();
    const rename = await patch(hoSoLuong.code, hs.id, { name: 'Hồ sơ 1 đổi tên', data: { xep_loai: a21, bac_luong: a12 } });
    expect(rename.status, rename.text).toBe(200);
    const changed = await patch(hoSoLuong.code, hs.id, { data: { xep_loai: a1, bac_luong: a211 } });
    expect(changed.status).toBe(400);
    await patch(hoSoLuong.code, hs.id, { data: { xep_loai: a1, bac_luong: a12 } });
  });

  it('hệ số hiện hành: sửa he_so của A1-2 → attrs đổi; bậc đã ẩn vẫn hiện hệ số', async () => {
    const patched = await patch(bacLuong.code, a12, { data: { xep_loai: a1, bac: 2, he_so: 2.7 } });
    expect(patched.status, patched.text).toBe(200);
    const row = () => list(hoSoLuong.code).then((rows) => rows.find((r) => r.code === 'HS1') as Record<string, any>); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect((await row()).attrs.he_so).toBe(2.7);
    await patch(bacLuong.code, a12, { isActive: false });
    const hidden = await row();
    expect(hidden.attrs.he_so).toBe(2.7);
    expect(hidden.refs.bac_luong).toMatchObject({ code: 'A1-2', isActive: false });
  });

  it('lookup_attr có đích là liên kết → tên biểu ghi được liên kết', async () => {
    const outer = await newCatalog('Tên xếp loại qua bậc');
    await newField(outer.id, { label: 'Bậc', type: 'lookup', options: { lookupType: bacLuong.code } });
    await newField(outer.id, { label: 'Xếp loại', type: 'lookup_attr', options: { sourceFieldKey: 'bac', targetFieldKey: 'xep_loai' } });
    const res = await post(outer.code, { code: 'O1', name: 'O1', data: { bac: a211 } });
    expect(res.status, res.text).toBe(201);
    expect(res.body.attrs).toEqual({ xep_loai: 'Viên chức loại A2, nhóm 1' });
  });
});

describe('phân quyền', () => {
  it('USER đọc được kèm data; ghi → 403', async () => {
    const res = await user.agent.get(`/api/lookups/${bacLuong.code}`);
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toHaveProperty('data');
    expect((await user.agent.post(`/api/lookups/${bacLuong.code}`).send({ code: 'U', name: 'U' })).status).toBe(403);
    expect((await user.agent.patch(`/api/lookups/${bacLuong.code}/${a11}`).send({ name: 'U' })).status).toBe(403);
  });
});
