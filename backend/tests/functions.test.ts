import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { slugify, uniqueSlug } from '../src/modules/functions/slug';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let employeeId: number;
let seq = 0;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'A' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'K' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  employeeId = (await db.insertInto('employees').values({
    full_name: 'Nguyễn Văn A', staff_code: 'FN1', gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
  }).returning('id').executeTakeFirstOrThrow()).id;
});
afterAll(async () => {
  await ctx.cleanup();
});

type Agent = typeof admin.agent;

async function makeFunction(overrides: Record<string, unknown> = {}) {
  seq += 1;
  const res = await admin.agent.post('/api/functions').send({ name: `Chức năng ${seq}`, ...overrides });
  expect(res.status, res.text).toBe(201);
  return res.body as { id: number; code: string; name: string };
}

async function makeField(functionId: number, overrides: Record<string, unknown> = {}) {
  seq += 1;
  const res = await admin.agent.post(`/api/functions/${functionId}/fields`).send({ label: `Trường ${seq}`, type: 'text', ...overrides });
  expect(res.status, res.text).toBe(201);
  return res.body as { id: number; key: string; sortOrder: number };
}

async function makeCatalog(functionId: number, name = `Danh mục ${++seq}`) {
  const res = await admin.agent.post(`/api/functions/${functionId}/catalogs`).send({ name });
  expect(res.status, res.text).toBe(201);
  return res.body as { id: number };
}

const addRecord = (functionId: number, data: Record<string, unknown>, deleted = false) =>
  getDb().insertInto('function_records').values({
    function_id: functionId, employee_id: employeeId, data: JSON.stringify(data),
    deleted_at: deleted ? new Date().toISOString() : null,
  }).execute();

const confirmedDelete = async (agent: Agent, entity: string, id: number, url: string) => {
  const step1 = await agent.post('/api/delete-requests').send({ entity, id });
  expect(step1.status, step1.text).toBe(200);
  return { step1: step1.body, res: await agent.delete(url).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText }) };
};

describe('slug', () => {
  it('bỏ dấu, ký tự lạ thành gạch dưới, duy nhất bằng hậu tố', () => {
    expect(slugify('Năm tốt nghiệp')).toBe('nam_tot_nghiep');
    expect(slugify('  Đơn giá (VNĐ)! ')).toBe('don_gia_vnd');
    expect(slugify('???')).toBe('');
    expect(uniqueSlug('ten', new Set(['ten', 'ten_2']))).toBe('ten_3');
  });
});

describe('US-06 chức năng', () => {
  it('tạo → 201, mã tự sinh không dấu hoặc mã tự chọn; tên/mã trùng → 409; thiếu tên 400; mã sai định dạng 400', async () => {
    const auto = await admin.agent.post('/api/functions').send({ name: 'Khen thưởng đặc biệt', description: 'Mô tả', sortOrder: 3 });
    expect(auto.status).toBe(201);
    expect(auto.body).toMatchObject({ code: 'khen_thuong_dac_biet', name: 'Khen thưởng đặc biệt', description: 'Mô tả', sortOrder: 3, isActive: true });
    const custom = await admin.agent.post('/api/functions').send({ name: 'Bằng cấp', code: 'bang-cap' });
    expect(custom.body.code).toBe('bang-cap');
    expect((await admin.agent.post('/api/functions').send({ name: 'KHEN THUONG DAC BIET' })).status).toBe(409);
    expect((await admin.agent.post('/api/functions').send({ name: 'Tên khác', code: 'bang-cap' })).status).toBe(409);
    const sameSlug = await admin.agent.post('/api/functions').send({ name: 'Khen-thưởng đặc biệt!' });
    expect(sameSlug.status).toBe(201);
    expect(sameSlug.body.code).toBe('khen_thuong_dac_biet_2');
    expect((await admin.agent.post('/api/functions').send({})).status).toBe(400);
    expect((await admin.agent.post('/api/functions').send({ name: 'x', code: 'Có Dấu' })).status).toBe(400);
    expect((await admin.agent.post('/api/functions').send({ name: '???' })).status).toBe(400);
  });

  it('sửa tên/mô tả/thứ tự/ẩn → 200 + audit; mã không đổi (400); 404; USER 403', async () => {
    const fn = await makeFunction();
    const res = await admin.agent.patch(`/api/functions/${fn.id}`).send({ name: 'Tên mới', isActive: false, description: null });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Tên mới', isActive: false, code: fn.code });
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'function').where('entity_id', '=', fn.id).where('action', '=', 'UPDATE').executeTakeFirstOrThrow();
    expect(JSON.parse(log.after as string)).toEqual({ name: 'Tên mới', isActive: false });
    expect((await admin.agent.patch(`/api/functions/${fn.id}`).send({ code: 'khac' })).status).toBe(400);
    const other = await makeFunction();
    expect((await admin.agent.patch(`/api/functions/${other.id}`).send({ name: 'Tên mới' })).status).toBe(409);
    expect((await admin.agent.patch('/api/functions/999999').send({ name: 'x' })).status).toBe(404);
    expect((await user.agent.patch(`/api/functions/${fn.id}`).send({ name: 'x' })).status).toBe(403);
    expect((await user.agent.post('/api/functions').send({ name: 'Không được' })).status).toBe(403);
  });

  it('GET /api/functions: định nghĩa đầy đủ, hiện ngay chức năng mới, ẩn chức năng không hoạt động; ETag/304', async () => {
    const fn = await makeFunction();
    const cat = await makeCatalog(fn.id, 'Loại bằng');
    const item = await admin.agent.post(`/api/catalogs/${cat.id}/items`).send({ code: 'DAIHOC', name: 'Đại học', sortOrder: 1 });
    expect(item.status).toBe(201);
    await makeField(fn.id, { label: 'Loại bằng', type: 'catalog', options: { catalogId: cat.id }, required: true, filterable: true, showInList: true });

    const res = await user.agent.get('/api/functions');
    expect(res.status).toBe(200);
    const def = res.body.data.find((f: { id: number }) => f.id === fn.id);
    expect(def.fields).toEqual([expect.objectContaining({ key: 'loai_bang', type: 'catalog', required: true, filterable: true, showInList: true, options: { catalogId: cat.id } })]);
    expect(def.catalogs).toEqual([{ id: cat.id, name: 'Loại bằng', items: [expect.objectContaining({ code: 'DAIHOC', name: 'Đại học', deleted: false })] }]);

    const etag = res.headers.etag;
    expect(etag).toBeTruthy();
    expect((await user.agent.get('/api/functions').set('If-None-Match', etag)).status).toBe(304);
    await admin.agent.patch(`/api/functions/${fn.id}`).send({ name: 'Đổi tên để đổi ETag' });
    expect((await user.agent.get('/api/functions').set('If-None-Match', etag)).status).toBe(200);

    await admin.agent.patch(`/api/functions/${fn.id}`).send({ isActive: false });
    expect((await user.agent.get('/api/functions')).body.data.some((f: { id: number }) => f.id === fn.id)).toBe(false);
    expect((await user.agent.get('/api/functions?includeInactive=true')).status).toBe(403);
    expect((await admin.agent.get('/api/functions?includeInactive=true')).body.data.some((f: { id: number }) => f.id === fn.id)).toBe(true);
    expect((await ctx.anonymous().get('/api/functions')).status).toBe(401);
  });
});

describe('US-06 trường', () => {
  it('tạo → 201, key sinh từ nhãn không dấu, duy nhất (_2), thứ tự tự tăng, audit CREATE', async () => {
    const fn = await makeFunction();
    const a = await makeField(fn.id, { label: 'Năm tốt nghiệp', type: 'number', options: { integer: true, min: 1950, max: 2100 } });
    const b = await makeField(fn.id, { label: 'Năm Tốt Nghiệp', type: 'text' });
    expect(a.key).toBe('nam_tot_nghiep');
    expect(b.key).toBe('nam_tot_nghiep_2');
    expect(b.sortOrder).toBe(a.sortOrder + 1);
    const log = await getDb().selectFrom('audit_logs').select('after').where('entity', '=', 'field').where('entity_id', '=', a.id).where('action', '=', 'CREATE').executeTakeFirstOrThrow();
    expect(JSON.parse(log.after as string)).toMatchObject({ key: 'nam_tot_nghiep', type: 'number' });
    const explicit = await makeField(fn.id, { label: 'Khác', key: 'ma_rieng' });
    expect(explicit.key).toBe('ma_rieng');
    expect((await admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'Khác nữa', key: 'ma_rieng', type: 'text' })).status).toBe(409);
    expect((await admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'Khác nữa', key: 'constructor', type: 'text' })).status).toBe(400);
    expect((await admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'Khác nữa', key: 'Co Dau', type: 'text' })).status).toBe(400);
  });

  it('kiểu và tùy chọn không hợp lệ → 400 theo trường; chức năng không có → 404; USER → 403', async () => {
    const fn = await makeFunction();
    const post = (body: Record<string, unknown>) => admin.agent.post(`/api/functions/${fn.id}/fields`).send(body);
    expect((await post({ label: 'x', type: 'khac' })).status).toBe(400);
    expect((await post({ type: 'text' })).status).toBe(400);
    expect((await post({ label: 'x', type: 'number', options: { min: 10, max: 1 } })).body.error.details['options.min']).toBeTypeOf('string');
    expect((await post({ label: 'x', type: 'text', options: { maxLength: 600 } })).status).toBe(400);
    expect((await post({ label: 'x', type: 'text', options: { multiline: true, maxLength: 4000 } })).status).toBe(201);
    expect((await post({ label: 'x', type: 'file', filterable: true })).body.error.details.filterable).toBeTypeOf('string');
    expect((await admin.agent.post('/api/functions/999999/fields').send({ label: 'x', type: 'text' })).status).toBe(404);
    expect((await user.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'x', type: 'text' })).status).toBe(403);
  });

  it('trường catalog: thiếu danh mục → 400; danh mục của chức năng khác → 400; đúng → 201', async () => {
    const fn = await makeFunction();
    const other = await makeFunction();
    const mine = await makeCatalog(fn.id);
    const theirs = await makeCatalog(other.id);
    const post = (options?: Record<string, unknown>) => admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'DM', type: 'catalog', options });
    const missing = await post();
    expect(missing.status).toBe(400);
    expect(missing.body.error.details['options.catalogId']).toBeTypeOf('string');
    expect((await post({ catalogId: theirs.id })).status).toBe(400);
    expect((await post({ catalogId: 999999 })).status).toBe(400);
    expect((await post({ catalogId: mine.id })).status).toBe(201);
  });

  it('giới hạn 40 trường và 8 trường cho phép lọc → 400', async () => {
    const fn = await makeFunction();
    for (let i = 0; i < 8; i += 1) await makeField(fn.id, { label: `Lọc ${i}`, filterable: true });
    const ninth = await admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'Lọc 9', type: 'text', filterable: true });
    expect(ninth.status).toBe(400);
    const plain = await makeField(fn.id, { label: 'Thường' });
    const turnOn = await admin.agent.patch(`/api/fields/${plain.id}`).send({ filterable: true });
    expect(turnOn.status).toBe(400);
    for (let i = 9; i < 40; i += 1) await makeField(fn.id, { label: `Thường ${i}` });
    const over = await admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'Thứ 41', type: 'text' });
    expect(over.status).toBe(400);
    expect(over.body.error.message).toContain('40');
  });

  it('sửa nhãn/thứ tự/bắt buộc/lọc/hiện ở bảng → 200; key không sửa được; 404; USER 403', async () => {
    const fn = await makeFunction();
    const f = await makeField(fn.id, { label: 'Nhãn cũ' });
    const res = await admin.agent.patch(`/api/fields/${f.id}`).send({ label: 'Nhãn mới', sortOrder: 7, required: true, filterable: true, showInList: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ key: f.key, label: 'Nhãn mới', sortOrder: 7, required: true, filterable: true, showInList: true, warnings: [] });
    expect((await admin.agent.patch(`/api/fields/${f.id}`).send({ key: 'moi' })).status).toBe(400);
    expect((await admin.agent.patch(`/api/fields/${f.id}`).send({})).status).toBe(400);
    expect((await admin.agent.patch('/api/fields/999999').send({ label: 'x' })).status).toBe(404);
    expect((await user.agent.patch(`/api/fields/${f.id}`).send({ label: 'x' })).status).toBe(403);
  });

  it('đổi kiểu: chưa có dữ liệu → 200; đã có dữ liệu → 409 "Hãy tạo trường mới"', async () => {
    const fn = await makeFunction();
    const empty = await makeField(fn.id, { label: 'Chưa có dữ liệu' });
    expect((await admin.agent.patch(`/api/fields/${empty.id}`).send({ type: 'date' })).body.type).toBe('date');
    const used = await makeField(fn.id, { label: 'Có dữ liệu' });
    await addRecord(fn.id, { [used.key]: 'abc' });
    const res = await admin.agent.patch(`/api/fields/${used.id}`).send({ type: 'number' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('Hãy tạo trường mới');
    expect((await admin.agent.patch(`/api/fields/${used.id}`).send({ type: 'text', label: 'Vẫn sửa nhãn' })).status).toBe(200);
  });

  it('bật bắt buộc khi có bản ghi thiếu giá trị → 200 kèm cảnh báo số bản ghi', async () => {
    const fn = await makeFunction();
    const f = await makeField(fn.id, { label: 'Cần có' });
    await addRecord(fn.id, { [f.key]: 'có' });
    await addRecord(fn.id, {});
    await addRecord(fn.id, { [f.key]: '' });
    await addRecord(fn.id, {}, true); // bản ghi đã xóa không tính
    const res = await admin.agent.patch(`/api/fields/${f.id}`).send({ required: true });
    expect(res.status).toBe(200);
    expect(res.body.warnings).toEqual(['2 bản ghi đang thiếu giá trị']);
    expect((await admin.agent.patch(`/api/fields/${f.id}`).send({ required: true })).body.warnings).toEqual([]);
  });

  it('đổi danh mục của trường đã có dữ liệu → 409; chưa có dữ liệu → 200', async () => {
    const fn = await makeFunction();
    const a = await makeCatalog(fn.id);
    const b = await makeCatalog(fn.id);
    const f = await makeField(fn.id, { label: 'DM', type: 'catalog', options: { catalogId: a.id } });
    expect((await admin.agent.patch(`/api/fields/${f.id}`).send({ options: { catalogId: b.id } })).status).toBe(200);
    await addRecord(fn.id, { [f.key]: 1 });
    expect((await admin.agent.patch(`/api/fields/${f.id}`).send({ options: { catalogId: a.id } })).status).toBe(409);
  });

  it('sắp xếp thứ tự: đủ tập trường → 200 và GET trả đúng thứ tự; thiếu/thừa/trùng → 400', async () => {
    const fn = await makeFunction();
    const [a, b, c] = [await makeField(fn.id), await makeField(fn.id), await makeField(fn.id)];
    const res = await admin.agent.put(`/api/functions/${fn.id}/fields/order`).send({ fieldIds: [c.id, a.id, b.id] });
    expect(res.status).toBe(200);
    expect(res.body.data.map((f: { id: number; sortOrder: number }) => [f.id, f.sortOrder])).toEqual([[c.id, 0], [a.id, 1], [b.id, 2]]);
    const def = (await user.agent.get('/api/functions')).body.data.find((f: { id: number }) => f.id === fn.id);
    expect(def.fields.map((f: { id: number }) => f.id)).toEqual([c.id, a.id, b.id]);
    expect((await admin.agent.put(`/api/functions/${fn.id}/fields/order`).send({ fieldIds: [a.id, b.id] })).status).toBe(400);
    expect((await admin.agent.put(`/api/functions/${fn.id}/fields/order`).send({ fieldIds: [a.id, a.id, b.id] })).status).toBe(400);
    expect((await user.agent.put(`/api/functions/${fn.id}/fields/order`).send({ fieldIds: [a.id, b.id, c.id] })).status).toBe(403);
  });
});

describe('US-07 danh mục riêng', () => {
  it('tạo danh mục (409 trùng tên), mục (201, 409 trùng mã, 400 thiếu), sửa/ẩn mục; USER 403; 404', async () => {
    const fn = await makeFunction();
    const cat = await makeCatalog(fn.id, 'Hình thức đào tạo');
    expect((await admin.agent.post(`/api/functions/${fn.id}/catalogs`).send({ name: 'hinh thuc dao tao' })).status).toBe(409);
    expect((await admin.agent.post(`/api/functions/${fn.id}/catalogs`).send({})).status).toBe(400);
    expect((await admin.agent.post('/api/functions/999999/catalogs').send({ name: 'x' })).status).toBe(404);
    expect((await user.agent.post(`/api/functions/${fn.id}/catalogs`).send({ name: 'x' })).status).toBe(403);
    expect((await admin.agent.patch(`/api/catalogs/${cat.id}`).send({ name: 'Đổi tên' })).body.name).toBe('Đổi tên');

    const item = await admin.agent.post(`/api/catalogs/${cat.id}/items`).send({ code: 'CHINHQUY', name: 'Chính quy' });
    expect(item.status).toBe(201);
    expect((await admin.agent.post(`/api/catalogs/${cat.id}/items`).send({ code: 'chinhquy', name: 'Trùng' })).status).toBe(409);
    expect((await admin.agent.post(`/api/catalogs/${cat.id}/items`).send({ name: 'Thiếu mã' })).status).toBe(400);
    expect((await admin.agent.post('/api/catalogs/999999/items').send({ code: 'A', name: 'B' })).status).toBe(404);
    const hidden = await admin.agent.patch(`/api/catalog-items/${item.body.id}`).send({ name: 'Chính quy mới', isActive: false, sortOrder: 5 });
    expect(hidden.body).toMatchObject({ name: 'Chính quy mới', isActive: false, sortOrder: 5 });
    expect((await admin.agent.patch(`/api/catalog-items/${item.body.id}`).send({ code: 'DOI' })).status).toBe(400);
    expect((await user.agent.patch(`/api/catalog-items/${item.body.id}`).send({ name: 'x' })).status).toBe(403);
    expect((await admin.agent.patch('/api/catalog-items/999999').send({ name: 'x' })).status).toBe(404);
    const other = await makeFunction();
    const otherCat = await makeCatalog(other.id);
    expect((await admin.agent.post(`/api/catalogs/${otherCat.id}/items`).send({ code: 'CHINHQUY', name: 'Khác danh mục' })).status).toBe(201);
    const audit = await getDb().selectFrom('audit_logs').select('after').where('entity', '=', 'catalogItem').where('entity_id', '=', item.body.id).where('action', '=', 'CREATE').executeTakeFirstOrThrow();
    expect(JSON.parse(audit.after as string)).toMatchObject({ code: 'CHINHQUY', catalogId: cat.id });
  });
});

describe('xóa qua khung xóa an toàn (B05)', () => {
  it('chức năng: confirmText = mã, impact đếm bản ghi/nhân sự; xóa mềm ẩn khỏi GET; USER 403; khôi phục', async () => {
    const fn = await makeFunction();
    const f = await makeField(fn.id);
    await addRecord(fn.id, { [f.key]: 'a' });
    await addRecord(fn.id, { [f.key]: 'b' });
    await addRecord(fn.id, { [f.key]: 'c' }, true);
    const { step1, res } = await confirmedDelete(admin.agent, 'function', fn.id, `/api/functions/${fn.id}`);
    expect(step1.confirmText).toBe(fn.code);
    expect(step1.impact).toBe('Chức năng có 2 bản ghi của 1 nhân sự');
    expect(res.status).toBe(200);
    expect((await user.agent.get('/api/functions')).body.data.some((x: { id: number }) => x.id === fn.id)).toBe(false);
    expect((await user.agent.post('/api/delete-requests').send({ entity: 'function', id: fn.id })).status).toBe(403);
    expect((await admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'x', type: 'text' })).status).toBe(404);
    expect((await admin.agent.post(`/api/trash/function/${fn.id}/restore`)).status).toBe(200);
    expect((await user.agent.get('/api/functions')).body.data.some((x: { id: number }) => x.id === fn.id)).toBe(true);
  });

  it('trường: xóa ẩn trường khỏi định nghĩa nhưng giữ giá trị JSON; khôi phục trùng key → 409', async () => {
    const fn = await makeFunction();
    const f = await makeField(fn.id, { label: 'Số QĐ' });
    await addRecord(fn.id, { [f.key]: 'QD-1' });
    const { step1, res } = await confirmedDelete(admin.agent, 'field', f.id, `/api/fields/${f.id}`);
    expect(step1.confirmText).toBe(f.key);
    expect(step1.impact).toContain('1 bản ghi');
    expect(res.status).toBe(200);
    const stored = await getDb().selectFrom('function_records').select('data').where('function_id', '=', fn.id).executeTakeFirstOrThrow();
    expect(JSON.parse(stored.data)).toEqual({ [f.key]: 'QD-1' });
    const def = (await user.agent.get('/api/functions')).body.data.find((x: { id: number }) => x.id === fn.id);
    expect(def.fields).toHaveLength(0);

    const again = await makeField(fn.id, { label: 'Số QĐ' }); // key trùng key của trường đã xóa được phép
    expect(again.key).toBe(f.key);
    const restore = await admin.agent.post(`/api/trash/field/${f.id}/restore`);
    expect(restore.status).toBe(409);
    await confirmedDelete(admin.agent, 'field', again.id, `/api/fields/${again.id}`);
    expect((await admin.agent.post(`/api/trash/field/${f.id}/restore`)).status).toBe(200);
  });

  it('danh mục đang gắn với trường → 409 "Đang gắn với trường X"; sau khi gỡ trường xóa được', async () => {
    const fn = await makeFunction();
    const cat = await makeCatalog(fn.id, 'Loại tài sản');
    const f = await makeField(fn.id, { label: 'Loại', type: 'catalog', options: { catalogId: cat.id } });
    const blocked = await confirmedDelete(admin.agent, 'catalog', cat.id, `/api/catalogs/${cat.id}`);
    expect(blocked.step1.confirmText).toBe('Loại tài sản');
    expect(blocked.res.status).toBe(409);
    expect(blocked.res.body.error.message).toContain('Đang gắn với trường "Loại"');
    await confirmedDelete(admin.agent, 'field', f.id, `/api/fields/${f.id}`);
    expect((await confirmedDelete(admin.agent, 'catalog', cat.id, `/api/catalogs/${cat.id}`)).res.status).toBe(200);
    // trường đã xóa không khôi phục được khi danh mục của nó đã bị xóa
    expect((await admin.agent.post(`/api/trash/field/${f.id}/restore`)).status).toBe(409);
  });

  it('mục danh mục: impact đếm bản ghi dùng; xóa mềm vẫn trả tên với cờ deleted; khôi phục', async () => {
    const fn = await makeFunction();
    const cat = await makeCatalog(fn.id);
    const item = (await admin.agent.post(`/api/catalogs/${cat.id}/items`).send({ code: 'TS', name: 'Tiến sĩ' })).body;
    const f = await makeField(fn.id, { label: 'Bằng', type: 'catalog', options: { catalogId: cat.id } });
    await addRecord(fn.id, { [f.key]: item.id });
    await addRecord(fn.id, { [f.key]: item.id });
    const { step1, res } = await confirmedDelete(admin.agent, 'catalogItem', item.id, `/api/catalog-items/${item.id}`);
    expect(step1.confirmText).toBe('TS');
    expect(step1.impact).toContain('2 bản ghi');
    expect(res.status).toBe(200);
    const def = (await user.agent.get('/api/functions')).body.data.find((x: { id: number }) => x.id === fn.id);
    expect(def.catalogs[0].items).toEqual([expect.objectContaining({ id: item.id, name: 'Tiến sĩ', deleted: true })]);
    expect((await admin.agent.post(`/api/trash/catalogItem/${item.id}/restore`)).status).toBe(200);
  });

  it('xóa hồ sơ: impact có số bản ghi chức năng', async () => {
    const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'employee', id: employeeId });
    expect(step1.body.impact).toContain('bản ghi chức năng');
  });
});
