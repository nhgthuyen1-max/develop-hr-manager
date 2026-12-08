import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

/**
 * DM-B06: trường `lookup` chọn mọi danh mục (trường hiển thị, lọc phụ thuộc), kiểu `lookup_attr` (chỉ đọc), cấm `catalog`,
 * nguồn tiêu chí nhận `lookup`. Ví dụ lương: Xếp loại → Bậc (lọc theo Xếp loại) → Hệ số (chỉ đọc).
 */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let employeeId: number;
let fn: { id: number };
let xepLoai: { id: number; code: string };
let bacLuong: { id: number; code: string };
let fields: { xepLoai: { id: number; key: string }; bac: { id: number; key: string }; heSo: { id: number; key: string } };
let a1: number;
let a21: number;
let a11: number;
let a12: number;
let a211: number;

type Body = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const created = async (promise: PromiseLike<{ status: number; text: string; body: Body }>): Promise<Body> => {
  const res = await promise;
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const newCatalog = (name: string) => created(admin.agent.post('/api/lookup-catalogs').send({ name })) as Promise<{ id: number; code: string }>;
const newCatalogField = (catalogId: number, body: object) => created(admin.agent.post(`/api/lookup-catalogs/${catalogId}/fields`).send(body));
const newItem = async (type: string, body: object): Promise<number> => (await created(admin.agent.post(`/api/lookups/${type}`).send(body))).id;
const postField = (functionId: number, body: object) => admin.agent.post(`/api/functions/${functionId}/fields`).send({ label: 'Trường', type: 'text', ...body });
const field = (functionId: number, body: object) => created(postField(functionId, body)) as Promise<{ id: number; key: string }>;
const recordsUrl = (id = employeeId, extra = '') => `/api/employees/${id}/records${extra}`;
const addRecord = (data: object, agent = user.agent) => agent.post(recordsUrl()).send({ functionId: fn.id, data });
const detailsOf = (res: { body: Body }) => res.body.error.details as Record<string, string>;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'A' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'K' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  employeeId = (await db.insertInto('employees').values({
    full_name: 'Nguyễn Văn A', staff_code: 'LUONG1', gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
  }).returning('id').executeTakeFirstOrThrow()).id;

  xepLoai = await newCatalog('Xếp loại lương');
  a1 = await newItem(xepLoai.code, { code: 'A1', name: 'Viên chức loại A1' });
  a21 = await newItem(xepLoai.code, { code: 'A2.1', name: 'Viên chức loại A2, nhóm 1' });
  bacLuong = await newCatalog('Bậc lương');
  await newCatalogField(bacLuong.id, { label: 'Xếp loại', type: 'lookup', options: { lookupType: xepLoai.code } });
  await newCatalogField(bacLuong.id, { label: 'Bậc', type: 'number', options: { integer: true, min: 1, max: 20 } });
  await newCatalogField(bacLuong.id, { label: 'Hệ số', type: 'number', options: { min: 0, max: 20 } });
  a11 = await newItem(bacLuong.code, { code: 'A1-1', name: 'A1 bậc 1', data: { xep_loai: a1, bac: 1, he_so: 2.34 } });
  a12 = await newItem(bacLuong.code, { code: 'A1-2', name: 'A1 bậc 2', data: { xep_loai: a1, bac: 2, he_so: 2.67 } });
  a211 = await newItem(bacLuong.code, { code: 'A2.1-1', name: 'A2.1 bậc 1', data: { xep_loai: a21, bac: 1, he_so: 4.4 } });

  fn = await created(admin.agent.post('/api/functions').send({ name: 'Diễn biến lương' })) as { id: number };
  fields = {
    xepLoai: await field(fn.id, { label: 'Xếp loại lương', type: 'lookup', options: { lookupType: xepLoai.code } }),
    bac: await field(fn.id, { label: 'Bậc lương', type: 'lookup', options: { lookupType: bacLuong.code, filter: { sourceFieldKey: 'xep_loai_luong', targetFieldKey: 'xep_loai' } }, showInList: true }),
    heSo: await field(fn.id, { label: 'Hệ số', type: 'lookup_attr', options: { sourceFieldKey: 'bac_luong', targetFieldKey: 'he_so' }, showInList: true }),
  };
}, 30000);
afterAll(async () => ctx.cleanup());

describe('DM-US5 trường lookup / lookup_attr của chức năng: tạo và kiểm tra options', () => {
  it('ví dụ lương tạo được; options được lưu nguyên và key sinh từ nhãn', () => {
    expect(fields.xepLoai.key).toBe('xep_loai_luong');
    expect(fields.bac.key).toBe('bac_luong');
    expect(fields.heSo.key).toBe('he_so');
  });

  it('lookup chọn được danh mục do ADMIN tạo và danh mục hệ thống; ẩn/không tồn tại → 400; displayFieldKey sai → 400', async () => {
    const other = await created(admin.agent.post('/api/functions').send({ name: 'Chức năng thử lookup' })) as { id: number };
    expect((await postField(other.id, { type: 'lookup', options: { lookupType: 'POSITION' } })).status).toBe(201);
    expect((await postField(other.id, { type: 'lookup', options: { lookupType: bacLuong.code, displayFieldKey: 'name' } })).status).toBe(201);
    expect((await postField(other.id, { type: 'lookup', options: { lookupType: bacLuong.code, displayFieldKey: 'bac' } })).status).toBe(201);
    const badDisplay = await postField(other.id, { type: 'lookup', options: { lookupType: bacLuong.code, displayFieldKey: 'xep_loai' } });
    expect(badDisplay.status).toBe(400);
    expect(detailsOf(badDisplay)['options.displayFieldKey']).toBeTypeOf('string');
    expect((await postField(other.id, { type: 'lookup', options: { lookupType: 'KHONG_CO' } })).status).toBe(400);
    expect((await postField(other.id, { type: 'lookup', options: { lookupType: bacLuong.code, thua: 1 } })).status).toBe(400);
    const hidden = await newCatalog('Danh mục ẩn thử');
    await admin.agent.patch(`/api/lookup-catalogs/${hidden.id}`).send({ isActive: false });
    expect((await postField(other.id, { type: 'lookup', options: { lookupType: hidden.code } })).status).toBe(400);
  });

  it('kiểu catalog bị cấm khi tạo và khi đổi kiểu (400, gợi ý chọn kiểu Danh mục)', async () => {
    const res = await postField(fn.id, { type: 'catalog', options: { catalogId: 1 } });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('Kiểu Danh mục riêng đã gộp vào Danh mục');
    const text = await field(fn.id, { label: 'Ghi chú lương', type: 'text' });
    expect((await admin.agent.patch(`/api/fields/${text.id}`).send({ type: 'catalog', options: { catalogId: 1 } })).status).toBe(400);
  });

  it('filter: nguồn phải là trường lookup khác cùng chức năng; đối chiếu phải là trường lookup của danh mục đích trỏ cùng danh mục; không có vòng', async () => {
    const other = await created(admin.agent.post('/api/functions').send({ name: 'Chức năng thử filter' })) as { id: number };
    const xl = await field(other.id, { label: 'XL', type: 'lookup', options: { lookupType: xepLoai.code } });
    const text = await field(other.id, { label: 'Văn bản', type: 'text' });
    const build = (filter: object) => postField(other.id, { label: 'Bậc', type: 'lookup', options: { lookupType: bacLuong.code, filter } });
    expect((await build({ sourceFieldKey: text.key, targetFieldKey: 'xep_loai' })).status).toBe(400);
    expect((await build({ sourceFieldKey: 'khong_co', targetFieldKey: 'xep_loai' })).status).toBe(400);
    expect((await build({ sourceFieldKey: xl.key, targetFieldKey: 'bac' })).status).toBe(400);
    expect((await build({ sourceFieldKey: xl.key, targetFieldKey: 'xep_loai' })).status).toBe(201);
    // vòng: XL lọc theo Bậc vừa tạo trong khi Bậc lọc theo XL (cả hai trỏ cùng danh mục đối chiếu sẽ bị chặn bởi kiểm tra đích; vòng trực tiếp qua chính nó)
    const self = await postField(other.id, { label: 'Tự lọc', key: 'tu_loc', type: 'lookup', options: { lookupType: bacLuong.code, filter: { sourceFieldKey: 'tu_loc', targetFieldKey: 'xep_loai' } } });
    expect(self.status).toBe(400);
  });

  it('lookup_attr: nguồn là trường lookup cùng chức năng, đích là mã/tên/trường của danh mục đích; không required/filterable', async () => {
    const other = await created(admin.agent.post('/api/functions').send({ name: 'Chức năng thử attr' })) as { id: number };
    const bac = await field(other.id, { label: 'Bậc', type: 'lookup', options: { lookupType: bacLuong.code } });
    const text = await field(other.id, { label: 'Văn bản', type: 'text' });
    const attr = (options: object, extra: object = {}) => postField(other.id, { label: 'Thông tin', type: 'lookup_attr', options, ...extra });
    expect((await attr({ sourceFieldKey: text.key, targetFieldKey: 'he_so' })).status).toBe(400);
    expect((await attr({ sourceFieldKey: bac.key, targetFieldKey: 'khong_co' })).status).toBe(400);
    expect((await attr({ sourceFieldKey: bac.key, targetFieldKey: 'he_so' }, { required: true })).status).toBe(400);
    expect((await attr({ sourceFieldKey: bac.key, targetFieldKey: 'he_so' }, { filterable: true })).status).toBe(400);
    expect((await attr({ sourceFieldKey: bac.key, targetFieldKey: 'name' })).status).toBe(201);
    expect((await attr({ sourceFieldKey: bac.key, targetFieldKey: 'xep_loai' })).status).toBe(201);
  });

  it('đổi kiểu/danh mục đích của trường đang là nguồn của trường khác → 409 FIELD_IN_USE', async () => {
    const res = await admin.agent.patch(`/api/fields/${fields.xepLoai.id}`).send({ type: 'text', options: {} });
    expect(res.status, res.text).toBe(409);
    expect(res.body.error.code).toBe('FIELD_IN_USE');
    const retarget = await admin.agent.patch(`/api/fields/${fields.bac.id}`).send({ options: { lookupType: xepLoai.code } });
    expect(retarget.status, retarget.text).toBe(409);
    expect((await admin.agent.patch(`/api/fields/${fields.heSo.id}`).send({ label: 'Hệ số lương' })).status).toBe(200);
    await admin.agent.patch(`/api/fields/${fields.heSo.id}`).send({ label: 'Hệ số' });
  });
});

describe('DM-US4 bản ghi: lọc phụ thuộc và hệ số chỉ đọc', () => {
  it('201: lưu xếp loại + bậc; attrs.he_so theo giá trị hiện hành, không lưu he_so trong data; refs có tên liên kết', async () => {
    const res = await addRecord({ xep_loai_luong: a1, bac_luong: a12 });
    expect(res.status, res.text).toBe(201);
    expect(res.body.data).toEqual({ xep_loai_luong: a1, bac_luong: a12 });
    expect(res.body.attrs).toEqual({ he_so: 2.67 });
    expect(res.body.refs.bac_luong).toMatchObject({ id: a12, display: 'A1 bậc 2', isActive: true, deleted: false });
    const stored = await getDb().selectFrom('function_records').select(['data', 'search_text']).where('id', '=', res.body.id).executeTakeFirstOrThrow();
    expect(JSON.parse(stored.data)).not.toHaveProperty('he_so');
    expect(stored.search_text).toBe('vien chuc loai a1 a1 bac 2');
    const read = await user.agent.get(recordsUrl(employeeId, `/${res.body.id}`));
    expect(read.body.attrs).toEqual({ he_so: 2.67 });
    const list = await user.agent.get(recordsUrl(employeeId, `?functionId=${fn.id}`));
    expect(list.body.data.find((r: Body) => r.id === res.body.id).attrs).toEqual({ he_so: 2.67 });
  });

  it('400 bac_luong: bậc không thuộc xếp loại đã chọn; thiếu xếp loại; he_so (chỉ đọc) không gửi được', async () => {
    const wrongGroup = await addRecord({ xep_loai_luong: a1, bac_luong: a211 });
    expect(wrongGroup.status).toBe(400);
    expect(detailsOf(wrongGroup).bac_luong).toBe('Bậc lương không thuộc Xếp loại lương đã chọn');
    const missing = await addRecord({ bac_luong: a12 });
    expect(missing.status).toBe(400);
    expect(detailsOf(missing).bac_luong).toBe('Hãy chọn Xếp loại lương trước');
    const readonly = await addRecord({ xep_loai_luong: a1, bac_luong: a12, he_so: 9 });
    expect(readonly.status).toBe(400);
    expect(detailsOf(readonly).he_so).toContain('chỉ đọc');
    expect((await addRecord({ xep_loai_luong: a21, bac_luong: a211 })).status).toBe(201);
    expect((await addRecord({ xep_loai_luong: a1 })).status).toBe(201);
  });

  it('PATCH: đổi xếp loại mà bậc cũ không còn khớp → 400; giữ nguyên cặp cũ → 200 không đổi version', async () => {
    const rec = (await addRecord({ xep_loai_luong: a1, bac_luong: a11 })).body;
    const same = await user.agent.patch(recordsUrl(employeeId, `/${rec.id}`)).send({ data: { xep_loai_luong: a1, bac_luong: a11 }, version: 1 });
    expect(same.status, same.text).toBe(200);
    expect(same.body.version).toBe(1);
    const mismatch = await user.agent.patch(recordsUrl(employeeId, `/${rec.id}`)).send({ data: { xep_loai_luong: a21, bac_luong: a11 }, version: 1 });
    expect(mismatch.status).toBe(400);
    expect(detailsOf(mismatch).bac_luong).toBe('Bậc lương không thuộc Xếp loại lương đã chọn');
    const moved = await user.agent.patch(recordsUrl(employeeId, `/${rec.id}`)).send({ data: { xep_loai_luong: a21, bac_luong: a211 }, version: 1 });
    expect(moved.status, moved.text).toBe(200);
    expect(moved.body.attrs).toEqual({ he_so: 4.4 });
  });

  it('ADMIN sửa he_so của A1-2 thành 2,70 → bản ghi cũ hiện hệ số mới (hiện hành); biểu ghi đã ẩn vẫn hiện hệ số', async () => {
    const rec = (await addRecord({ xep_loai_luong: a1, bac_luong: a12 })).body;
    const patched = await admin.agent.patch(`/api/lookups/${bacLuong.code}/${a12}`).send({ data: { xep_loai: a1, bac: 2, he_so: 2.7 } });
    expect(patched.status, patched.text).toBe(200);
    const read = await user.agent.get(recordsUrl(employeeId, `/${rec.id}`));
    expect(read.body.attrs).toEqual({ he_so: 2.7 });
    await admin.agent.patch(`/api/lookups/${bacLuong.code}/${a12}`).send({ isActive: false });
    const hidden = await user.agent.get(recordsUrl(employeeId, `/${rec.id}`));
    expect(hidden.body.attrs).toEqual({ he_so: 2.7 });
    expect(hidden.body.refs.bac_luong).toMatchObject({ id: a12, isActive: false });
    const again = await addRecord({ xep_loai_luong: a1, bac_luong: a12 });
    expect(again.status).toBe(400);
    await admin.agent.patch(`/api/lookups/${bacLuong.code}/${a12}`).send({ isActive: true });
  });

  it('lookup_attr không có trong chỉ mục lọc và không vào search_text', async () => {
    const rec = (await addRecord({ xep_loai_luong: a1, bac_luong: a11 })).body;
    const filterRows = await getDb().selectFrom('record_filter_values').select('field_id').where('record_id', '=', rec.id).execute();
    expect(filterRows.map((r) => r.field_id)).not.toContain(fields.heSo.id);
    const row = await getDb().selectFrom('function_records').select('search_text').where('id', '=', rec.id).executeTakeFirstOrThrow();
    expect(row.search_text).not.toContain('2 34');
    expect(row.search_text).not.toContain('2.34');
  });

  it('trường hiển thị: refs.display theo displayFieldKey (trường số của danh mục đích)', async () => {
    const other = await created(admin.agent.post('/api/functions').send({ name: 'Hiển thị hệ số' })) as { id: number };
    await field(other.id, { label: 'Bậc', type: 'lookup', options: { lookupType: bacLuong.code, displayFieldKey: 'he_so' } });
    const res = await user.agent.post(recordsUrl()).send({ functionId: other.id, data: { bac: a11 } });
    expect(res.status, res.text).toBe(201);
    expect(res.body.refs.bac.display).toBe('2.34');
  });
});

describe('DM-US5 xuất Excel và nguồn tiêu chí', () => {
  it('xuất Excel có cột hệ số (giá trị hiện hành) và tên bậc theo trường hiển thị', async () => {
    const other = await created(admin.agent.post('/api/functions').send({ name: 'Lương xuất' })) as { id: number };
    await field(other.id, { label: 'Xếp loại', key: 'xl', type: 'lookup', options: { lookupType: xepLoai.code } });
    await field(other.id, { label: 'Bậc', key: 'bac', type: 'lookup', options: { lookupType: bacLuong.code, filter: { sourceFieldKey: 'xl', targetFieldKey: 'xep_loai' } } });
    await field(other.id, { label: 'Hệ số', type: 'lookup_attr', options: { sourceFieldKey: 'bac', targetFieldKey: 'he_so' } });
    expect((await user.agent.post(recordsUrl()).send({ functionId: other.id, data: { xl: a1, bac: a11 } })).status).toBe(201);
    const res = await user.agent.get(`/api/employees/export?functions=${other.id}`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as Buffer);
    const sheet = workbook.getWorksheet('Lương xuất')!;
    const rows: string[][] = [];
    sheet.eachRow((row) => rows.push((row.values as unknown[]).slice(1).map((v) => (v === null || v === undefined ? '' : String(v)))));
    expect(rows[0]).toEqual(['Mã CBVC', 'Họ tên', 'Xếp loại', 'Bậc', 'Hệ số']);
    expect(rows[1]).toEqual(['LUONG1', 'Nguyễn Văn A', 'Viên chức loại A1', 'A1 bậc 1', '2.34']);
  });

  it('nguồn tiêu chí nhận trường lookup; trường catalog cũ bị từ chối (400)', async () => {
    const put = (fieldId: number) => admin.agent.put('/api/planning/criteria-sources/PRO').send({ functionId: fn.id, fieldId, ranks: [{ catalogItemId: a1, rankValue: 3 }] });
    const ok = await put(fields.xepLoai.id);
    expect(ok.status, ok.text).toBe(200);
    const legacy = await getDb().insertInto('function_fields').values({
      function_id: fn.id, key: 'cu_catalog', label: 'Catalog cũ', type: 'catalog', options: JSON.stringify({ catalogId: 1 }),
    }).returning('id').executeTakeFirstOrThrow();
    const rejected = await put(legacy.id);
    expect(rejected.status).toBe(400);
    expect(rejected.body.error.details.fieldId).toContain('Danh mục');
    expect((await put(fields.heSo.id)).status).toBe(400);
    await admin.agent.put('/api/planning/criteria-sources/PRO').send({ functionId: fn.id, fieldId: fields.xepLoai.id, ranks: [] });
  });
});
