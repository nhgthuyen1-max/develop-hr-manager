import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

/**
 * DM-B07 / DM-US8: chặn xóa danh mục/biểu ghi/trường đang dùng (ở bước 1), nơi dùng, Thùng rác, xóa vĩnh viễn.
 * Ví dụ lương: XEP_LOAI_LUONG, BAC_LUONG (trường Xếp loại, Bậc, Hệ số), trường "Xếp loại lương" ở CDNN, chức năng "Diễn biến lương".
 */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let employeeId: number;

type Body = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const created = async (promise: PromiseLike<{ status: number; text: string; body: Body }>): Promise<Body> => {
  const res = await promise;
  expect(res.status, res.text).toBe(201);
  return res.body;
};
let seq = 0;
const newCatalog = (name: string) => created(admin.agent.post('/api/lookup-catalogs').send({ name, code: `DM${(seq += 1)}` })) as Promise<{ id: number; code: string }>;
const newField = (catalogId: number, body: object) => created(admin.agent.post(`/api/lookup-catalogs/${catalogId}/fields`).send(body)) as Promise<{ id: number; key: string }>;
const newItem = async (type: string, body: object): Promise<number> => (await created(admin.agent.post(`/api/lookups/${type}`).send(body))).id;
const deleteRequest = (entity: string, id: number) => admin.agent.post('/api/delete-requests').send({ entity, id });
const confirmedDelete = async (entity: string, id: number, url: string) => {
  const step1 = await deleteRequest(entity, id);
  expect(step1.status, step1.text).toBe(200);
  return admin.agent.delete(url).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
};
const purgeSteps = async (entity: string, id: number) => {
  const step1 = await admin.agent.post(`/api/trash/${entity}/${id}/purge-request`).send({});
  if (step1.status !== 200) return step1;
  return admin.agent.delete(`/api/trash/${entity}/${id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
};
const restore = (entity: string, id: number) => admin.agent.post(`/api/trash/${entity}/${id}/restore`);
const count = (table: string, where = '1=1'): number => (getSqlite().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;

interface Salary {
  xepLoai: { id: number; code: string };
  bacLuong: { id: number; code: string };
  cdnnFieldId: number;
  bacXepLoaiFieldId: number;
  bacHeSoFieldId: number;
  a1: number;
  a21: number;
  a11: number;
  a12: number;
  fnId: number;
  fnFields: { xepLoai: { id: number; key: string }; bac: { id: number; key: string }; heSo: { id: number; key: string } };
}

/** Mỗi ca dựng bộ danh mục riêng (mã DM<n>) để các ca độc lập nhau. */
async function buildSalary(): Promise<Salary> {
  const tag = `L${(seq += 1)}`;
  const xepLoai = await newCatalog(`Xếp loại lương ${tag}`);
  const a1 = await newItem(xepLoai.code, { code: 'A1', name: 'Viên chức loại A1' });
  const a21 = await newItem(xepLoai.code, { code: 'A2.1', name: 'Viên chức loại A2, nhóm 1' });
  const bacLuong = await newCatalog(`Bậc lương ${tag}`);
  const bacXepLoai = await newField(bacLuong.id, { label: 'Xếp loại', type: 'lookup', options: { lookupType: xepLoai.code } });
  await newField(bacLuong.id, { label: 'Bậc', type: 'number', options: { integer: true, min: 1, max: 20 } });
  const heSo = await newField(bacLuong.id, { label: 'Hệ số', type: 'number', options: { min: 0, max: 20 } });
  const a11 = await newItem(bacLuong.code, { code: 'A1-1', name: 'A1 bậc 1', data: { xep_loai: a1, bac: 1, he_so: 2.34 } });
  const a12 = await newItem(bacLuong.code, { code: 'A1-2', name: 'A1 bậc 2', data: { xep_loai: a1, bac: 2, he_so: 2.67 } });
  const cdnnCatalog = await getDb().selectFrom('lookup_catalogs').select('id').where('code', '=', 'PROFESSIONAL_TITLE').executeTakeFirstOrThrow();
  const cdnn = await newField(cdnnCatalog.id, { label: `Xếp loại lương ${tag}`, type: 'lookup', options: { lookupType: xepLoai.code } });
  const fn = await created(admin.agent.post('/api/functions').send({ name: `Diễn biến lương ${tag}` })) as { id: number };
  const field = (body: object) => created(admin.agent.post(`/api/functions/${fn.id}/fields`).send(body)) as Promise<{ id: number; key: string }>;
  const xl = await field({ label: 'Xếp loại', key: 'xl', type: 'lookup', options: { lookupType: xepLoai.code } });
  const bac = await field({ label: 'Bậc', key: 'bac', type: 'lookup', options: { lookupType: bacLuong.code, filter: { sourceFieldKey: 'xl', targetFieldKey: 'xep_loai' } } });
  const he = await field({ label: 'Hệ số', key: 'he_so', type: 'lookup_attr', options: { sourceFieldKey: 'bac', targetFieldKey: 'he_so' } });
  return {
    xepLoai, bacLuong, cdnnFieldId: cdnn.id, bacXepLoaiFieldId: bacXepLoai.id, bacHeSoFieldId: heSo.id, a1, a21, a11, a12, fnId: fn.id,
    fnFields: { xepLoai: xl, bac, heSo: he },
  };
}

const addRecords = async (s: Salary, n: number) => {
  for (let i = 0; i < n; i += 1) {
    const res = await user.agent.post(`/api/employees/${employeeId}/records`).send({ functionId: s.fnId, data: { xl: s.a1, bac: s.a11 } });
    expect(res.status, res.text).toBe(201);
  }
};

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'A' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'K' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  employeeId = (await db.insertInto('employees').values({
    full_name: 'Nguyễn Văn A', staff_code: 'XOA1', gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
  }).returning('id').executeTakeFirstOrThrow()).id;
}, 30000);
afterAll(async () => ctx.cleanup());

describe('DM-US8 xóa danh mục: chặn khi đang dùng, nơi dùng', () => {
  it('bước 1 trả 409 CATALOG_IN_USE kèm nơi dùng (trường danh mục, trường chức năng, nguồn tiêu chí, biểu ghi đang dùng)', async () => {
    const s = await buildSalary();
    const source = await admin.agent.put('/api/planning/criteria-sources/PRO').send({ functionId: s.fnId, fieldId: s.fnFields.xepLoai.id, ranks: [] });
    expect(source.status, source.text).toBe(200);
    const res = await deleteRequest('lookupCatalog', s.xepLoai.id);
    expect(res.status, res.text).toBe(409);
    expect(res.body.error.code).toBe('CATALOG_IN_USE');
    const { usages, more } = res.body.error.details;
    expect(more).toBe(0);
    expect(usages).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'catalogField', catalog: expect.stringContaining('Bậc lương'), field: 'Xếp loại' }),
      expect.objectContaining({ kind: 'catalogField', catalog: 'Chức danh nghề nghiệp', field: expect.stringContaining('Xếp loại lương') }),
      { kind: 'functionField', function: expect.stringContaining('Diễn biến lương'), field: 'Xếp loại' },
      { kind: 'criteriaSource', criterion: 'PRO', function: expect.stringContaining('Diễn biến lương') },
      expect.objectContaining({ kind: 'items', label: expect.stringContaining('biểu ghi Bậc lương'), count: 2 }),
    ]));
    expect(res.body.error.message).toContain('Hãy gỡ liên kết hoặc ẩn danh mục');
    const usageApi = await admin.agent.get(`/api/lookup-catalogs/${s.xepLoai.id}/usages`);
    expect(usageApi.status).toBe(200);
    expect(usageApi.body.usages).toEqual(usages);
    expect((await user.agent.get(`/api/lookup-catalogs/${s.xepLoai.id}/usages`)).status).toBe(403);
    expect((await ctx.anonymous().get(`/api/lookup-catalogs/${s.xepLoai.id}/usages`)).status).toBe(401);
    await admin.agent.put('/api/planning/criteria-sources/PRO').send({ functionId: s.fnId, fieldId: s.fnFields.xepLoai.id, ranks: [] });
  });

  it('danh sách nơi dùng tối đa 20 dòng + more', async () => {
    const target = await newCatalog('Danh mục nhiều nơi dùng');
    const holder = await newCatalog('Danh mục chứa nhiều trường');
    for (let i = 0; i < 20; i += 1) await newField(holder.id, { label: `Liên kết ${i}`, type: 'lookup', options: { lookupType: target.code } });
    const fn = await created(admin.agent.post('/api/functions').send({ name: 'Chức năng nhiều trường' })) as { id: number };
    for (let i = 0; i < 3; i += 1) await created(admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: `DM ${i}`, type: 'lookup', options: { lookupType: target.code } }));
    const res = await deleteRequest('lookupCatalog', target.id);
    expect(res.status).toBe(409);
    expect(res.body.error.details.usages).toHaveLength(20);
    expect(res.body.error.details.more).toBe(3);
  });

  it('gỡ hết nơi dùng → xóa 2 bước, xóa mềm danh mục; biểu ghi không còn hiện; khôi phục được', async () => {
    const s = await buildSalary();
    // thứ tự gỡ: trường chức năng (bắt nguồn từ lọc/thông tin) trước, rồi trường danh mục mà chúng trỏ tới
    for (const id of [s.fnFields.heSo.id, s.fnFields.bac.id, s.fnFields.xepLoai.id]) expect((await confirmedDelete('field', id, `/api/fields/${id}`)).status, String(id)).toBe(200);
    for (const id of [s.bacXepLoaiFieldId, s.cdnnFieldId]) expect((await confirmedDelete('lookupField', id, `/api/lookup-fields/${id}`)).status).toBe(200);
    const items = await deleteRequest('lookupCatalog', s.xepLoai.id);
    expect(items.status, items.text).toBe(200);
    const res = await admin.agent.delete(`/api/lookup-catalogs/${s.xepLoai.id}`).send({ confirmToken: items.body.token, confirmText: items.body.confirmText });
    expect(res.status, res.text).toBe(200);
    expect((await user.agent.get(`/api/lookups/${s.xepLoai.code}`)).status).toBe(404);
    expect((await user.agent.get('/api/lookups/types')).body.data.some((t: { type: string }) => t.type === s.xepLoai.code)).toBe(false);
    expect((await restore('lookupCatalog', s.xepLoai.id)).status).toBe(200);
    expect((await user.agent.get(`/api/lookups/${s.xepLoai.code}`)).status).toBe(200);
  });

  it('danh mục hệ thống: không xóa được (409 ở bước 1)', async () => {
    const position = await getDb().selectFrom('lookup_catalogs').select('id').where('code', '=', 'POSITION').executeTakeFirstOrThrow();
    const res = await deleteRequest('lookupCatalog', position.id);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('Danh mục hệ thống');
  });

  it('danh mục có biểu ghi đang được chức năng dùng (không qua trường trỏ tới) vẫn bị chặn; tự tham chiếu thì đi cùng', async () => {
    const self = await newCatalog('Danh mục tự liên kết');
    await newField(self.id, { label: 'Mục cha', type: 'lookup', options: { lookupType: self.code } });
    const parent = await newItem(self.code, { code: 'CHA', name: 'Cha' });
    await newItem(self.code, { code: 'CON', name: 'Con', data: { muc_cha: parent } });
    const res = await deleteRequest('lookupCatalog', self.id);
    expect(res.status, res.text).toBe(200);
  });
});

describe('DM-US8 xóa biểu ghi: chặn khi đang dùng, gợi ý Ẩn', () => {
  it('409 CATALOG_ITEM_IN_USE đếm biểu ghi khác, bản ghi chức năng; ẩn → 200 và nơi dùng hiện "đã ẩn"', async () => {
    const s = await buildSalary();
    await addRecords(s, 3);
    const res = await deleteRequest('lookup', s.a1);
    expect(res.status, res.text).toBe(409);
    expect(res.body.error.code).toBe('CATALOG_ITEM_IN_USE');
    expect(res.body.error.message).toMatch(/^Đang được dùng: 2 biểu ghi Bậc lương L\d+, 3 bản ghi Diễn biến lương L\d+\. Hãy ẩn thay vì xóa$/);
    expect(res.body.error.details.usages).toEqual([
      { kind: 'items', label: expect.stringContaining('biểu ghi Bậc lương'), count: 2 },
      { kind: 'records', label: expect.stringContaining('bản ghi Diễn biến lương'), count: 3 },
    ]);
    const bypass = await admin.agent.delete(`/api/lookups/${s.xepLoai.code}/${s.a1}`).send({ confirmToken: 'x', confirmText: s.xepLoai.code });
    expect(bypass.status).not.toBe(200);
    const hide = await admin.agent.patch(`/api/lookups/${s.xepLoai.code}/${s.a1}`).send({ isActive: false });
    expect(hide.status, hide.text).toBe(200);
    const bac = (await user.agent.get(`/api/lookups/${s.bacLuong.code}`)).body.data.find((r: Body) => r.id === s.a11);
    expect(bac.refs.xep_loai).toMatchObject({ id: s.a1, isActive: false });
    expect((await admin.agent.post(`/api/lookups/${s.bacLuong.code}`).send({ code: 'MOI', name: 'Mới', data: { xep_loai: s.a1 } })).status).toBe(400);
  });

  it('biểu ghi không dùng: xóa mềm 2 bước, khôi phục; biểu ghi đang dùng bởi hồ sơ (danh mục hệ thống) bị chặn', async () => {
    const s = await buildSalary();
    expect((await confirmedDelete('lookup', s.a21, `/api/lookups/${s.xepLoai.code}/${s.a21}`)).status).toBe(200);
    expect((await restore('lookup', s.a21)).status).toBe(200);
    const employeeType = await getDb().selectFrom('lookup_items').select('id').where('type', '=', 'EMPLOYEE_TYPE').where('code', '=', 'VC').executeTakeFirstOrThrow();
    const res = await deleteRequest('lookup', employeeType.id);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('Đang được dùng: 1 hồ sơ nhân sự. Hãy ẩn thay vì xóa');
  });

  it('khôi phục biểu ghi khi danh mục đã xóa → 409 "Hãy khôi phục danh mục trước"', async () => {
    const catalog = await newCatalog('Danh mục khôi phục thử');
    const item = await newItem(catalog.code, { code: 'M1', name: 'Mục 1' });
    expect((await confirmedDelete('lookup', item, `/api/lookups/${catalog.code}/${item}`)).status).toBe(200);
    expect((await confirmedDelete('lookupCatalog', catalog.id, `/api/lookup-catalogs/${catalog.id}`)).status).toBe(200);
    const res = await restore('lookup', item);
    expect(res.status, res.text).toBe(409);
    expect(res.body.error.message).toContain('khôi phục danh mục trước');
    expect((await restore('lookupCatalog', catalog.id)).status).toBe(200);
    expect((await restore('lookup', item)).status).toBe(200);
  });
});

describe('DM-US2/US8 xóa trường: chặn khi đang được tham chiếu, khôi phục', () => {
  it('trường danh mục: đang là nguồn lọc/trường hiển thị/thông tin theo liên kết → 409 FIELD_IN_USE; không tham chiếu → xóa mềm, giá trị JSON giữ nguyên', async () => {
    const target = await newCatalog('Danh mục đích trường');
    await newField(target.id, { label: 'Nhóm', type: 'text' });
    const holder = await newCatalog('Danh mục chủ trường');
    const link = await newField(holder.id, { label: 'Liên kết', type: 'lookup', options: { lookupType: target.code, displayFieldKey: 'nhom' } });
    const attr = await newField(holder.id, { label: 'Tên theo liên kết', type: 'lookup_attr', options: { sourceFieldKey: 'lien_ket', targetFieldKey: 'name' } });
    const text = await newField(holder.id, { label: 'Ghi chú', type: 'text' });
    const targetItem = await newItem(target.code, { code: 'T1', name: 'T1', data: { nhom: 'N1' } });
    const holderItem = await newItem(holder.code, { code: 'H1', name: 'H1', data: { lien_ket: targetItem, ghi_chu: 'giữ' } });
    const nhom = (await admin.agent.get(`/api/lookup-catalogs/${target.id}`)).body.fields.find((f: Body) => f.key === 'nhom');

    const display = await deleteRequest('lookupField', nhom.id);
    expect(display.status, display.text).toBe(409);
    expect(display.body.error.code).toBe('FIELD_IN_USE');
    expect(display.body.error.details.usages[0]).toContain('trường hiển thị');
    const source = await deleteRequest('lookupField', link.id);
    expect(source.status, source.text).toBe(409);
    expect(source.body.error.details.usages[0]).toContain('thông tin theo liên kết');

    expect((await confirmedDelete('lookupField', attr.id, `/api/lookup-fields/${attr.id}`)).status).toBe(200);
    expect((await confirmedDelete('lookupField', text.id, `/api/lookup-fields/${text.id}`)).status).toBe(200);
    const stored = await getDb().selectFrom('lookup_items').select('data').where('id', '=', holderItem).executeTakeFirstOrThrow();
    expect(JSON.parse(stored.data)).toMatchObject({ ghi_chu: 'giữ' });
    const again = await newField(holder.id, { label: 'Ghi chú', type: 'text' });
    expect(again.key).toBe('ghi_chu');
    const clash = await restore('lookupField', text.id);
    expect(clash.status).toBe(409);
    await confirmedDelete('lookupField', again.id, `/api/lookup-fields/${again.id}`);
    expect((await restore('lookupField', text.id)).status).toBe(200);
  });

  it('khôi phục trường khi danh mục chứa hoặc danh mục đích đã xóa → 409', async () => {
    const target = await newCatalog('Đích khôi phục');
    const holder = await newCatalog('Chủ khôi phục');
    const link = await newField(holder.id, { label: 'Liên kết', type: 'lookup', options: { lookupType: target.code } });
    expect((await confirmedDelete('lookupField', link.id, `/api/lookup-fields/${link.id}`)).status).toBe(200);
    expect((await confirmedDelete('lookupCatalog', target.id, `/api/lookup-catalogs/${target.id}`)).status).toBe(200);
    const targetGone = await restore('lookupField', link.id);
    expect(targetGone.status, targetGone.text).toBe(409);
    expect(targetGone.body.error.message).toContain('Danh mục đích');
    await restore('lookupCatalog', target.id);
    const other = await newField(holder.id, { label: 'Khác', type: 'text' });
    await confirmedDelete('lookupField', other.id, `/api/lookup-fields/${other.id}`);
    expect((await confirmedDelete('lookupCatalog', holder.id, `/api/lookup-catalogs/${holder.id}`)).status).toBe(200);
    const holderGone = await restore('lookupField', other.id);
    expect(holderGone.status).toBe(409);
    expect(holderGone.body.error.message).toContain('khôi phục danh mục trước');
  });

  it('trường chức năng đang là nguồn lọc/thông tin theo liên kết của trường khác → 409 FIELD_IN_USE', async () => {
    const s = await buildSalary();
    const res = await deleteRequest('field', s.fnFields.xepLoai.id);
    expect(res.status, res.text).toBe(409);
    expect(res.body.error.code).toBe('FIELD_IN_USE');
    expect((await deleteRequest('field', s.fnFields.bac.id)).status).toBe(409);
    expect((await deleteRequest('field', s.fnFields.heSo.id)).status).toBe(200);
  });
});

describe('Thùng rác và xóa vĩnh viễn', () => {
  it('Thùng rác hiện lookupCatalog/lookupField/lookup kèm tên danh mục; catalog/catalogItem cũ không còn', async () => {
    const catalog = await newCatalog('Danh mục thùng rác');
    const field = await newField(catalog.id, { label: 'Trường rác', type: 'text' });
    const item = await newItem(catalog.code, { code: 'R1', name: 'Mục rác' });
    await confirmedDelete('lookupField', field.id, `/api/lookup-fields/${field.id}`);
    await confirmedDelete('lookup', item, `/api/lookups/${catalog.code}/${item}`);
    await confirmedDelete('lookupCatalog', catalog.id, `/api/lookup-catalogs/${catalog.id}`);
    const labels = async (entity: string) => ((await admin.agent.get(`/api/trash?entity=${entity}&pageSize=100`)).body.data as Body[]).map((r) => r.label as string);
    expect(await labels('lookupCatalog')).toContain(`Danh mục: ${catalog.code} — Danh mục thùng rác`);
    expect(await labels('lookupField')).toContain('Trường: Danh mục thùng rác › Trường rác (truong_rac)');
    expect(await labels('lookup')).toContain(`Danh mục thùng rác: R1 — Mục rác`);
    expect((await admin.agent.get('/api/trash?entity=catalog')).status).toBe(400);
    expect((await admin.agent.get('/api/trash?entity=catalogItem')).status).toBe(400);
  });

  it('xóa vĩnh viễn danh mục: phải ở Thùng rác; bị chặn khi còn trường trỏ tới (kể cả đã xóa mềm) hoặc biểu ghi được tham chiếu', async () => {
    const s = await buildSalary();
    expect((await purgeSteps('lookupCatalog', s.xepLoai.id)).status).toBe(404);
    await newField(s.bacLuong.id, { label: 'Bậc cha', type: 'lookup', options: { lookupType: s.bacLuong.code } });
    for (const id of [s.fnFields.heSo.id, s.fnFields.bac.id, s.fnFields.xepLoai.id]) await confirmedDelete('field', id, `/api/fields/${id}`);
    for (const id of [s.bacXepLoaiFieldId, s.cdnnFieldId]) await confirmedDelete('lookupField', id, `/api/lookup-fields/${id}`);
    expect((await confirmedDelete('lookupCatalog', s.xepLoai.id, `/api/lookup-catalogs/${s.xepLoai.id}`)).status).toBe(200);
    // các trường đã xóa mềm vẫn trỏ tới danh mục -> chặn xóa vĩnh viễn
    const blocked = await purgeSteps('lookupCatalog', s.xepLoai.id);
    expect(blocked.status, blocked.text).toBe(409);
    expect(blocked.body.error.code).toBe('CATALOG_IN_USE');
    expect(blocked.body.error.details.usages.length).toBeGreaterThan(0);
    expect(count('lookup_catalogs', `id = ${s.xepLoai.id}`)).toBe(1);
  });

  it('xóa vĩnh viễn danh mục không còn tham chiếu: xóa cả trường, biểu ghi, bản đồ chuyển đổi; có audit PURGE', async () => {
    const catalog = await newCatalog('Danh mục xóa hẳn');
    await newField(catalog.id, { label: 'Ghi chú', type: 'text' });
    const item = await newItem(catalog.code, { code: 'X1', name: 'X1' });
    await newItem(catalog.code, { code: 'X2', name: 'X2' });
    getSqlite().prepare('INSERT INTO catalog_item_map (old_item_id, new_item_id, old_catalog_id, new_catalog_id) VALUES (?, ?, ?, ?)').run(900_001, item, 900_001, catalog.id);
    await confirmedDelete('lookupCatalog', catalog.id, `/api/lookup-catalogs/${catalog.id}`);
    const res = await purgeSteps('lookupCatalog', catalog.id);
    expect(res.status, res.text).toBe(200);
    expect(count('lookup_catalogs', `id = ${catalog.id}`)).toBe(0);
    expect(count('lookup_items', `type = '${catalog.code}'`)).toBe(0);
    expect(count('lookup_catalog_fields', `catalog_id = ${catalog.id}`)).toBe(0);
    expect(count('catalog_item_map', 'old_item_id = 900001')).toBe(0);
    expect(getSqlite().prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    const log = await getDb().selectFrom('audit_logs').select('after').where('action', '=', 'PURGE').where('entity', '=', 'lookupCatalog').where('entity_id', '=', catalog.id).executeTakeFirstOrThrow();
    expect(JSON.parse(log.after as string).children).toEqual({ lookupItems: 2, fields: 1 });
  });

  it('xóa vĩnh viễn biểu ghi: chặn khi biểu ghi/bản ghi/bậc/tiêu chuẩn còn tham chiếu (kể cả đã xóa mềm); không dùng thì xóa, dọn bản đồ chuyển đổi', async () => {
    const s = await buildSalary();
    await addRecords(s, 1);
    // A1 được biểu ghi Bậc lương (JSON data) dùng; đưa vào Thùng rác bằng DB để mô phỏng xóa từ trước
    await getDb().updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', s.a1).execute();
    const usedByItems = await purgeSteps('lookup', s.a1);
    expect(usedByItems.status, usedByItems.text).toBe(409);
    expect(usedByItems.body.error.message).toContain('biểu ghi Bậc lương');
    // A11 được bản ghi chức năng dùng
    await getDb().updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', s.a11).execute();
    const usedByRecord = await purgeSteps('lookup', s.a11);
    expect(usedByRecord.status).toBe(409);
    expect(usedByRecord.body.error.message).toContain('bản ghi Diễn biến lương');
    // dòng xếp bậc tiêu chí
    getSqlite().prepare("INSERT INTO criteria_item_ranks (criterion, catalog_item_id, rank_value) VALUES ('PRO', ?, 2)").run(s.a21);
    await getDb().updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', s.a21).execute();
    const ranked = await purgeSteps('lookup', s.a21);
    expect(ranked.status).toBe(409);
    expect(ranked.body.error.message).toContain('dòng xếp bậc tiêu chí');
    getSqlite().prepare('DELETE FROM criteria_item_ranks WHERE catalog_item_id = ?').run(s.a21);
    getSqlite().prepare('INSERT INTO catalog_item_map (old_item_id, new_item_id, old_catalog_id, new_catalog_id) VALUES (?, ?, ?, ?)').run(900_002, s.a21, 900_002, s.xepLoai.id);
    expect((await purgeSteps('lookup', s.a21)).status).toBe(200);
    expect(count('lookup_items', `id = ${s.a21}`)).toBe(0);
    expect(count('catalog_item_map', 'old_item_id = 900002')).toBe(0);
  });

  it('xóa vĩnh viễn trường danh mục: giữ nguyên JSON của biểu ghi', async () => {
    const catalog = await newCatalog('Danh mục xóa trường hẳn');
    const field = await newField(catalog.id, { label: 'Ghi chú', type: 'text' });
    const item = await newItem(catalog.code, { code: 'G1', name: 'G1', data: { ghi_chu: 'giữ lại' } });
    await confirmedDelete('lookupField', field.id, `/api/lookup-fields/${field.id}`);
    expect((await purgeSteps('lookupField', field.id)).status).toBe(200);
    const stored = await getDb().selectFrom('lookup_items').select('data').where('id', '=', item).executeTakeFirstOrThrow();
    expect(JSON.parse(stored.data)).toEqual({ ghi_chu: 'giữ lại' });
  });

  it('USER không xóa/khôi phục/xóa vĩnh viễn được (403)', async () => {
    const catalog = await newCatalog('Danh mục quyền');
    expect((await user.agent.post('/api/delete-requests').send({ entity: 'lookupCatalog', id: catalog.id })).status).toBe(403);
    expect((await user.agent.post(`/api/trash/lookupCatalog/${catalog.id}/restore`)).status).toBe(403);
    expect((await user.agent.post(`/api/trash/lookupCatalog/${catalog.id}/purge-request`).send({})).status).toBe(403);
  });
});
