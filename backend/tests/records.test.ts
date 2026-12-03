import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { validateRecordData, FieldDef, ValidatorContext } from '../src/modules/records/dynamic-validator';
import { createTestContext, TestContext } from './helpers';

// ---------- unit test validator ----------

const field = (over: Partial<FieldDef> & Pick<FieldDef, 'key' | 'type'>): FieldDef => ({
  id: 1, label: over.key, required: false, filterable: false, options: {}, deleted: false, ...over,
});

const context = (fields: FieldDef[], extra: Partial<ValidatorContext> = {}): ValidatorContext => ({
  fields, items: new Map(), files: new Map(), recordId: null, ...extra,
});

const check = (fields: FieldDef[], input: unknown, existing = {}, extra: Partial<ValidatorContext> = {}) =>
  validateRecordData(context(fields, extra), input, existing);

describe('B10 validator động (US-08)', () => {
  it('đầu vào không phải đối tượng → lỗi data', () => {
    expect(check([], [1]).errors.data).toBeTypeOf('string');
    expect(check([], null).errors.data).toBeTypeOf('string');
  });

  it('bắt buộc: thiếu, null, chuỗi rỗng đều lỗi; 0 và false là có giá trị', () => {
    const fields = [
      field({ key: 't', type: 'text', required: true }),
      field({ key: 'n', type: 'number', required: true }),
      field({ key: 'c', type: 'checkbox', required: true }),
    ];
    expect(Object.keys(check(fields, { t: '  ', n: null }).errors).sort()).toEqual(['c', 'n', 't']);
    const ok = check(fields, { t: ' abc ', n: 0, c: false });
    expect(ok.errors).toEqual({});
    expect(ok.data).toEqual({ t: 'abc', n: 0, c: false });
  });

  it('text: sai kiểu, quá 500 (1 dòng) / 4000 (nhiều dòng) / maxLength', () => {
    const single = [field({ key: 't', type: 'text' })];
    expect(check(single, { t: 5 }).errors.t).toBeTypeOf('string');
    expect(check(single, { t: 'a'.repeat(500) }).errors).toEqual({});
    expect(check(single, { t: 'a'.repeat(501) }).errors.t).toBeTypeOf('string');
    const multi = [field({ key: 't', type: 'text', options: { multiline: true } })];
    expect(check(multi, { t: 'a'.repeat(4000) }).errors).toEqual({});
    expect(check(multi, { t: 'a'.repeat(4001) }).errors.t).toBeTypeOf('string');
    const limited = [field({ key: 't', type: 'text', options: { maxLength: 3 } })];
    expect(check(limited, { t: 'abcd' }).errors.t).toBeTypeOf('string');
  });

  it('number: sai kiểu (chuỗi, NaN), số nguyên, min/max', () => {
    const fields = [field({ key: 'n', type: 'number', options: { integer: true, min: 1950, max: 2100 } })];
    expect(check(fields, { n: '2000' }).errors.n).toBeTypeOf('string');
    expect(check(fields, { n: Number.NaN }).errors.n).toBeTypeOf('string');
    expect(check(fields, { n: 2000.5 }).errors.n).toBeTypeOf('string');
    expect(check(fields, { n: 1949 }).errors.n).toBeTypeOf('string');
    expect(check(fields, { n: 2101 }).errors.n).toBeTypeOf('string');
    expect(check(fields, { n: 2000 }).errors).toEqual({});
  });

  it('date: chỉ YYYY-MM-DD hợp lệ', () => {
    const fields = [field({ key: 'd', type: 'date' })];
    for (const bad of ['2024-02-30', '2024-2-3', '03/02/2024', 20240203, '2023-02-29']) {
      expect(check(fields, { d: bad }).errors.d, String(bad)).toBeTypeOf('string');
    }
    expect(check(fields, { d: '2024-02-29' }).errors).toEqual({});
  });

  it('checkbox: chỉ boolean', () => {
    const fields = [field({ key: 'c', type: 'checkbox' })];
    expect(check(fields, { c: 'true' }).errors.c).toBeTypeOf('string');
    expect(check(fields, { c: 1 }).errors.c).toBeTypeOf('string');
    expect(check(fields, { c: true }).data).toEqual({ c: true });
  });

  it('catalog: mục của danh mục khác/không tồn tại lỗi; mục ẩn chỉ được giữ khi không đổi', () => {
    const fields = [field({ key: 'c', type: 'catalog', options: { catalogId: 10 } })];
    const items = new Map([
      [1, { catalogId: 10, name: 'Một', usable: true }],
      [2, { catalogId: 10, name: 'Hai ẩn', usable: false }],
      [3, { catalogId: 99, name: 'Danh mục khác', usable: true }],
    ]);
    expect(check(fields, { c: 1 }, {}, { items }).errors).toEqual({});
    expect(check(fields, { c: 3 }, {}, { items }).errors.c).toBeTypeOf('string');
    expect(check(fields, { c: 404 }, {}, { items }).errors.c).toBeTypeOf('string');
    expect(check(fields, { c: '1' }, {}, { items }).errors.c).toBeTypeOf('string');
    expect(check(fields, { c: 2 }, {}, { items }).errors.c).toBeTypeOf('string');
    expect(check(fields, { c: 2 }, { c: 1 }, { items }).errors.c).toBeTypeOf('string'); // đổi sang mục ẩn
    expect(check(fields, { c: 2 }, { c: 2 }, { items }).errors).toEqual({}); // giữ giá trị cũ đã ẩn
  });

  it('file: phải tồn tại, là tệp đính kèm, chưa gắn bản ghi khác', () => {
    const fields = [field({ key: 'f', type: 'file' })];
    const files = new Map([
      [1, { kind: 'ATTACHMENT', recordId: null, originalName: 'a.pdf' }],
      [2, { kind: 'ATTACHMENT', recordId: 7, originalName: 'b.pdf' }],
      [3, { kind: 'ATTACHMENT', recordId: 5, originalName: 'c.pdf' }],
      [4, { kind: 'PHOTO', recordId: null, originalName: 'd.png' }],
    ]);
    expect(check(fields, { f: 1 }, {}, { files, recordId: 5 }).errors).toEqual({});
    expect(check(fields, { f: 3 }, {}, { files, recordId: 5 }).errors).toEqual({}); // chính bản ghi này
    expect(check(fields, { f: 2 }, {}, { files, recordId: 5 }).errors.f).toBeTypeOf('string');
    expect(check(fields, { f: 99 }, {}, { files, recordId: 5 }).errors.f).toBeTypeOf('string');
    expect(check(fields, { f: 4 }, {}, { files, recordId: 5 }).errors.f).toBeTypeOf('string');
    expect(check(fields, { f: 'x' }, {}, { files }).errors.f).toBeTypeOf('string');
  });

  it('khóa lạ → lỗi theo key (kể cả __proto__/constructor); trường đã xóa bị bỏ qua và giữ nguyên giá trị cũ', () => {
    const fields = [field({ key: 'a', type: 'text' }), field({ id: 2, key: 'cu', type: 'text', deleted: true })];
    const bad = check(fields, JSON.parse('{"a":"x","la":1,"constructor":2,"__proto__":3}'));
    expect(Object.keys(bad.errors).sort()).toEqual(['__proto__', 'constructor', 'la']);
    const kept = check(fields, { a: 'moi', cu: 'bi bo qua' }, { a: 'cu', cu: 'giu lai', mo_coi: 5 });
    expect(kept.errors).toEqual({});
    expect(kept.data).toEqual({ a: 'moi', cu: 'giu lai', mo_coi: 5 });
  });

  it('trường đã xóa không bị bắt buộc', () => {
    const fields = [field({ key: 'cu', type: 'text', required: true, deleted: true })];
    expect(check(fields, {}).errors).toEqual({});
  });
});

// ---------- API ----------

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let employeeId: number;
let otherEmployeeId: number;
let seq = 0;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'A' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'K' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  const make = async (code: string) => (await db.insertInto('employees').values({
    full_name: `Người ${code}`, staff_code: code, gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
  }).returning('id').executeTakeFirstOrThrow()).id;
  employeeId = await make('R1');
  otherEmployeeId = await make('R2');
});
afterAll(async () => {
  await ctx.cleanup();
});

async function setup() {
  seq += 1;
  const fn = (await admin.agent.post('/api/functions').send({ name: `Bằng cấp ${seq}` })).body;
  const cat = (await admin.agent.post(`/api/functions/${fn.id}/catalogs`).send({ name: 'Loại' })).body;
  const item = async (code: string, name: string) => (await admin.agent.post(`/api/catalogs/${cat.id}/items`).send({ code, name })).body;
  const [ths, dh] = [await item('THS', 'Thạc sĩ'), await item('DH', 'Đại học')];
  const mk = async (body: Record<string, unknown>) => (await admin.agent.post(`/api/functions/${fn.id}/fields`).send(body)).body;
  const loai = await mk({ label: 'Loại bằng', key: 'loai', type: 'catalog', options: { catalogId: cat.id }, required: true, filterable: true });
  const nganh = await mk({ label: 'Chuyên ngành', key: 'nganh', type: 'text', required: true, filterable: true });
  const ngay = await mk({ label: 'Ngày cấp', key: 'ngay', type: 'date' });
  const tep = await mk({ label: 'Tệp', key: 'tep', type: 'file' });
  return { fn, cat, ths, dh, loai, nganh, ngay, tep };
}

const url = (id = employeeId, extra = '') => `/api/employees/${id}/records${extra}`;
const filterRows = (recordId: number) => getDb().selectFrom('record_filter_values').selectAll().where('record_id', '=', recordId).orderBy('field_id').execute();
const PDF = Buffer.from('%PDF-1.4 noi dung');
const upload = async (agent = user.agent) => (await agent.post('/api/files').attach('file', PDF, 'ba.pdf')).body.fileId as number;

describe('B10 API bản ghi chức năng', () => {
  it('POST 201: lưu data, version=1, staffCode, search_text không dấu, chỉ mục lọc, audit kèm employee_id', async () => {
    const s = await setup();
    const res = await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.ths.id, nganh: 'Nội Tổng Quát', ngay: '2020-05-01' } });
    expect(res.status, res.text).toBe(201);
    expect(res.body).toMatchObject({ functionId: s.fn.id, employeeId, staffCode: 'R1', version: 1, data: { loai: s.ths.id, nganh: 'Nội Tổng Quát', ngay: '2020-05-01' } });
    const row = await getDb().selectFrom('function_records').selectAll().where('id', '=', res.body.id).executeTakeFirstOrThrow();
    expect(row.search_text).toBe('thac si noi tong quat');
    expect((await filterRows(row.id)).map((r) => ({ f: r.field_id, t: r.v_text, n: r.v_num }))).toEqual([
      { f: s.loai.id, t: null, n: s.ths.id },
      { f: s.nganh.id, t: 'noi tong quat', n: null },
    ]);
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'record').where('entity_id', '=', row.id).executeTakeFirstOrThrow();
    expect(log).toMatchObject({ action: 'CREATE', employee_id: employeeId, user_id: user.userId });
  });

  it('POST 400 theo key: thiếu bắt buộc, khóa lạ, mục danh mục của danh mục khác, ngày sai', async () => {
    const s = await setup();
    const other = await setup();
    const res = await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: other.ths.id, ngay: '2020-13-01', la: 1 } });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.details).sort()).toEqual(['la', 'loai', 'nganh', 'ngay']);
    expect(await getDb().selectFrom('function_records').select('id').where('function_id', '=', s.fn.id).execute()).toHaveLength(0);
  });

  it('POST 404: nhân sự không có/đã xóa, chức năng không có/đã xóa; 400 thiếu functionId; 401 chưa đăng nhập', async () => {
    const s = await setup();
    const body = { functionId: s.fn.id, data: { loai: s.ths.id, nganh: 'x' } };
    expect((await user.agent.post(url(999999)).send(body)).status).toBe(404);
    expect((await user.agent.post(url()).send({ ...body, functionId: 999999 })).status).toBe(404);
    expect((await user.agent.post(url()).send({ data: {} })).status).toBe(400);
    expect((await ctx.anonymous().post(url()).send(body)).status).toBe(401);
    const gone = await getDb().insertInto('employees').values({
      full_name: 'Đã xóa', staff_code: 'RDEL', gender: 'MALE', date_of_birth: '1990-01-01', unit_id: 1, department_id: 1, employee_type_id: 1,
      deleted_at: new Date().toISOString(),
    }).returning('id').executeTakeFirstOrThrow();
    expect((await user.agent.post(url(gone.id)).send(body)).status).toBe(404);
  });

  it('PATCH 200: version+1, search_text và chỉ mục cập nhật cùng lúc, audit chỉ trường đổi; không đổi gì → không tăng version', async () => {
    const s = await setup();
    const created = (await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.ths.id, nganh: 'Nội' } })).body;
    const same = await user.agent.patch(url(employeeId, `/${created.id}`)).send({ data: { loai: s.ths.id, nganh: 'Nội' }, version: 1 });
    expect(same.status).toBe(200);
    expect(same.body.version).toBe(1);
    const res = await user.agent.patch(url(employeeId, `/${created.id}`)).send({ functionId: s.fn.id, data: { loai: s.dh.id, nganh: 'Ngoại Khoa' }, version: 1 });
    expect(res.status, res.text).toBe(200);
    expect(res.body.version).toBe(2);
    const row = await getDb().selectFrom('function_records').selectAll().where('id', '=', created.id).executeTakeFirstOrThrow();
    expect(row.search_text).toBe('dai hoc ngoai khoa');
    const rows = await filterRows(created.id);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.field_id === s.loai.id)?.v_num).toBe(s.dh.id);
    expect(rows.find((r) => r.field_id === s.nganh.id)?.v_text).toBe('ngoai khoa');
    const logs = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'record').where('entity_id', '=', created.id).where('action', '=', 'UPDATE').execute();
    expect(logs).toHaveLength(1);
    expect(JSON.parse(logs[0].after as string)).toEqual({ loai: s.dh.id, nganh: 'Ngoại Khoa' });
    expect(logs[0].employee_id).toBe(employeeId);
  });

  it('PATCH 409 version cũ, 404 bản ghi thuộc nhân sự khác, 400 đổi functionId', async () => {
    const s = await setup();
    const created = (await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.ths.id, nganh: 'A' } })).body;
    const data = { loai: s.ths.id, nganh: 'B' };
    expect((await user.agent.patch(url(employeeId, `/${created.id}`)).send({ data, version: 5 })).status).toBe(409);
    expect((await user.agent.patch(url(otherEmployeeId, `/${created.id}`)).send({ data, version: 1 })).status).toBe(404);
    expect((await user.agent.get(url(otherEmployeeId, `/${created.id}`))).status).toBe(404);
    expect((await user.agent.patch(url(employeeId, `/${created.id}`)).send({ functionId: s.fn.id + 1, data, version: 1 })).status).toBe(400);
    expect((await user.agent.patch(url(employeeId, '/999999')).send({ data, version: 1 })).status).toBe(404);
    expect((await user.agent.patch(url(employeeId, `/${created.id}`)).send({ data })).status).toBe(400);
  });

  it('giá trị cũ của mục đã ẩn được giữ khi không đổi, nhưng không chọn mới được', async () => {
    const s = await setup();
    const created = (await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.ths.id, nganh: 'A' } })).body;
    await admin.agent.patch(`/api/catalog-items/${s.ths.id}`).send({ isActive: false });
    const keep = await user.agent.patch(url(employeeId, `/${created.id}`)).send({ data: { loai: s.ths.id, nganh: 'B' }, version: 1 });
    expect(keep.status, keep.text).toBe(200);
    const again = await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.ths.id, nganh: 'C' } });
    expect(again.status).toBe(400);
    expect(again.body.error.details.loai).toBeTypeOf('string');
  });

  it('trường file: gắn tệp vào bản ghi, tệp đã gắn bản ghi khác bị từ chối, thay tệp nhả tệp cũ', async () => {
    const s = await setup();
    const f1 = await upload();
    const f2 = await upload();
    const base = { loai: s.dh.id, nganh: 'A' };
    const a = await user.agent.post(url()).send({ functionId: s.fn.id, data: { ...base, tep: f1 } });
    expect(a.status, a.text).toBe(201);
    const fileRow = (id: number) => getDb().selectFrom('files').select('record_id').where('id', '=', id).executeTakeFirstOrThrow();
    expect((await fileRow(f1)).record_id).toBe(a.body.id);
    const clash = await user.agent.post(url(otherEmployeeId)).send({ functionId: s.fn.id, data: { ...base, tep: f1 } });
    expect(clash.status).toBe(400);
    expect(clash.body.error.details.tep).toBeTypeOf('string');
    expect((await user.agent.post(url()).send({ functionId: s.fn.id, data: { ...base, tep: 987654 } })).status).toBe(400);
    const swapped = await user.agent.patch(url(employeeId, `/${a.body.id}`)).send({ data: { ...base, tep: f2 }, version: 1 });
    expect(swapped.status, swapped.text).toBe(200);
    expect((await fileRow(f1)).record_id).toBeNull();
    expect((await fileRow(f2)).record_id).toBe(a.body.id);
    const row = await getDb().selectFrom('function_records').select('search_text').where('id', '=', a.body.id).executeTakeFirstOrThrow();
    expect(row.search_text).toContain('ba.pdf');
  });

  it('GET danh sách: sắp xếp theo trường ngày giảm dần, chỉ của nhân sự và chức năng đó; functionId bắt buộc', async () => {
    const s = await setup();
    const post = async (ngay: string, id = employeeId) =>
      (await user.agent.post(url(id)).send({ functionId: s.fn.id, data: { loai: s.dh.id, nganh: 'x', ngay } })).body.id as number;
    const [a, b, c] = [await post('2019-01-01'), await post('2021-01-01'), await post('2020-01-01')];
    await post('2022-01-01', otherEmployeeId);
    const res = await user.agent.get(url(employeeId, `?functionId=${s.fn.id}`));
    expect(res.status).toBe(200);
    expect(res.body.data.map((r: { id: number }) => r.id)).toEqual([b, c, a]);
    expect((await user.agent.get(url())).status).toBe(400);
    expect((await user.agent.get(url(employeeId, '?functionId=999999'))).status).toBe(404);
  });

  it('trường đã xóa: ẩn khỏi API, giữ nguyên trong JSON khi sửa, khôi phục thì thấy lại', async () => {
    const s = await setup();
    const created = (await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.dh.id, nganh: 'A', ngay: '2020-01-01' } })).body;
    const del = await admin.agent.post('/api/delete-requests').send({ entity: 'field', id: s.ngay.id });
    await admin.agent.delete(`/api/fields/${s.ngay.id}`).send({ confirmToken: del.body.token, confirmText: del.body.confirmText });
    const view = await user.agent.get(url(employeeId, `/${created.id}`));
    expect(view.body.data).toEqual({ loai: s.dh.id, nganh: 'A' });
    const patch = await user.agent.patch(url(employeeId, `/${created.id}`)).send({ data: { loai: s.dh.id, nganh: 'B', ngay: '1999-01-01' }, version: 1 });
    expect(patch.status, patch.text).toBe(200);
    const row = await getDb().selectFrom('function_records').select('data').where('id', '=', created.id).executeTakeFirstOrThrow();
    expect(JSON.parse(row.data)).toEqual({ loai: s.dh.id, nganh: 'B', ngay: '2020-01-01' });
    expect((await admin.agent.post(`/api/trash/field/${s.ngay.id}/restore`)).status).toBe(200);
    expect((await user.agent.get(url(employeeId, `/${created.id}`))).body.data.ngay).toBe('2020-01-01');
  });

  it('xóa bản ghi: confirmText XOA, ẩn khỏi danh sách, USER 403, audit kèm employee_id, khôi phục được', async () => {
    const s = await setup();
    const created = (await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.dh.id, nganh: 'A' } })).body;
    expect((await user.agent.post('/api/delete-requests').send({ entity: 'record', id: created.id })).status).toBe(403);
    const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'record', id: created.id });
    expect(step1.status, step1.text).toBe(200);
    expect(step1.body.confirmText).toBe('XOA');
    const wrong = await admin.agent.delete(`/api/records/${created.id}`).send({ confirmToken: step1.body.token, confirmText: 'xoa' });
    expect(wrong.status).toBe(400);
    const ok = await admin.agent.delete(`/api/records/${created.id}`).send({ confirmToken: step1.body.token, confirmText: 'XOA' });
    expect(ok.status, ok.text).toBe(200);
    expect((await user.agent.get(url(employeeId, `?functionId=${s.fn.id}`))).body.data).toEqual([]);
    expect((await user.agent.get(url(employeeId, `/${created.id}`))).status).toBe(404);
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'record').where('action', '=', 'DELETE').where('entity_id', '=', created.id).executeTakeFirstOrThrow();
    expect(log.employee_id).toBe(employeeId);
    expect((await admin.agent.post(`/api/trash/record/${created.id}/restore`)).status).toBe(200);
    expect((await user.agent.get(url(employeeId, `/${created.id}`))).status).toBe(200);
  });

  it('xóa chức năng ẩn bản ghi của nó (danh sách 404, chi tiết 404, không ghi được)', async () => {
    const s = await setup();
    const created = (await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.dh.id, nganh: 'A' } })).body;
    const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'function', id: s.fn.id });
    await admin.agent.delete(`/api/functions/${s.fn.id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
    expect((await user.agent.get(url(employeeId, `?functionId=${s.fn.id}`))).status).toBe(404);
    expect((await user.agent.get(url(employeeId, `/${created.id}`))).status).toBe(404);
    expect((await user.agent.patch(url(employeeId, `/${created.id}`)).send({ data: {}, version: 1 })).status).toBe(404);
  });

  it('chức năng đang tắt: đọc được nhưng không thêm → 409', async () => {
    const s = await setup();
    await admin.agent.patch(`/api/functions/${s.fn.id}`).send({ isActive: false });
    expect((await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.dh.id, nganh: 'A' } })).status).toBe(409);
    expect((await user.agent.get(url(employeeId, `?functionId=${s.fn.id}`))).status).toBe(200);
  });
});

describe('B10 dựng lại chỉ mục khi bật/tắt filterable', () => {
  it('bật filterable cho trường đã có dữ liệu → có chỉ mục; tắt → mất; bản ghi đã xóa không được dựng', async () => {
    const s = await setup();
    const live = (await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.dh.id, nganh: 'A', ngay: '2020-02-02' } })).body;
    const dead = (await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.dh.id, nganh: 'B', ngay: '2021-02-02' } })).body;
    await getDb().updateTable('function_records').set({ deleted_at: new Date().toISOString() }).where('id', '=', dead.id).execute();
    const count = (fieldId: number) => getDb().selectFrom('record_filter_values').select('record_id').where('field_id', '=', fieldId).execute();
    expect(await count(s.ngay.id)).toHaveLength(0);
    expect((await admin.agent.patch(`/api/fields/${s.ngay.id}`).send({ filterable: true })).status).toBe(200);
    const rows = await count(s.ngay.id);
    expect(rows.map((r) => r.record_id)).toEqual([live.id]);
    const row = await getDb().selectFrom('record_filter_values').selectAll().where('field_id', '=', s.ngay.id).executeTakeFirstOrThrow();
    expect(row).toMatchObject({ v_date: '2020-02-02', employee_id: employeeId, v_text: null, v_num: null });
    expect((await admin.agent.patch(`/api/fields/${s.ngay.id}`).send({ filterable: false })).status).toBe(200);
    expect(await count(s.ngay.id)).toHaveLength(0);
  });

  it('dựng lại chỉ mục ≤ 5 s cho 30.000 bản ghi', async () => {
    const s = await setup();
    const db = getDb();
    const rows = Array.from({ length: 30000 }, (_, i) => ({
      function_id: s.fn.id, employee_id: employeeId, data: JSON.stringify({ loai: s.dh.id, nganh: `Chuyên ngành ${i}`, ngay: '2020-01-01' }),
    }));
    for (let i = 0; i < rows.length; i += 1000) await db.insertInto('function_records').values(rows.slice(i, i + 1000)).execute();
    const started = Date.now();
    const res = await admin.agent.patch(`/api/fields/${s.ngay.id}`).send({ filterable: true });
    const elapsed = Date.now() - started;
    expect(res.status, res.text).toBe(200);
    expect(elapsed).toBeLessThan(5000);
    const { n } = await db.selectFrom('record_filter_values').select((eb) => eb.fn.countAll<number>().as('n')).where('field_id', '=', s.ngay.id).executeTakeFirstOrThrow();
    expect(n).toBe(30000);
  }, 30000);

  it('khôi phục trường filterable dựng lại chỉ mục cho bản ghi lưu khi trường đang bị xóa', async () => {
    const s = await setup();
    const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'field', id: s.nganh.id });
    await admin.agent.delete(`/api/fields/${s.nganh.id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
    // trường nganh đã xóa nhưng loai/ngay còn; bản ghi mới không có chỉ mục cho nganh
    const created = (await user.agent.post(url()).send({ functionId: s.fn.id, data: { loai: s.dh.id } })).body;
    await getDb().updateTable('function_records').set({ data: JSON.stringify({ loai: s.dh.id, nganh: 'Hồi sinh' }) }).where('id', '=', created.id).execute();
    expect((await admin.agent.post(`/api/trash/field/${s.nganh.id}/restore`)).status).toBe(200);
    const row = await getDb().selectFrom('record_filter_values').selectAll().where('field_id', '=', s.nganh.id).executeTakeFirstOrThrow();
    expect(row.v_text).toBe('hoi sinh');
  });
});
