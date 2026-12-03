import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
const emp: Record<string, number> = {};
let fn: { id: number };
let fields: Record<string, { id: number }>;
let items: Record<string, number>;
let otherFn: { id: number };
let otherField: { id: number };

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'A' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'K' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  for (const code of ['A', 'B', 'C', 'D']) {
    emp[code] = (await db.insertInto('employees').values({
      full_name: `Nhân sự ${code}`, staff_code: `L${code}`, search_text: `nhan su ${code.toLowerCase()} l${code.toLowerCase()}`, gender: 'MALE', date_of_birth: '1990-01-01',
      unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
    }).returning('id').executeTakeFirstOrThrow()).id;
  }
  const post = async (path: string, body: object) => {
    const res = await admin.agent.post(path).send(body);
    expect(res.status, res.text).toBe(201);
    return res.body;
  };
  fn = await post('/api/functions', { name: 'Bằng' });
  const cat = await post(`/api/functions/${fn.id}/catalogs`, { name: 'Loại' });
  items = {
    ths: (await post(`/api/catalogs/${cat.id}/items`, { code: 'THS', name: 'Thạc sĩ' })).id,
    dh: (await post(`/api/catalogs/${cat.id}/items`, { code: 'DH', name: 'Đại học' })).id,
  };
  const field = (body: object) => post(`/api/functions/${fn.id}/fields`, body);
  fields = {
    loai: await field({ label: 'Loại', key: 'loai', type: 'catalog', options: { catalogId: cat.id }, filterable: true }),
    nganh: await field({ label: 'Ngành', key: 'nganh', type: 'text', filterable: true }),
    nam: await field({ label: 'Năm', key: 'nam', type: 'number', filterable: true }),
    ngay: await field({ label: 'Ngày', key: 'ngay', type: 'date', filterable: true }),
    dep: await field({ label: 'Phụ thuộc', key: 'dep', type: 'checkbox', filterable: true }),
    ghichu: await field({ label: 'Ghi chú', key: 'ghichu', type: 'text' }),
    tep: await field({ label: 'Tệp', key: 'tep', type: 'file' }),
  };
  otherFn = await post('/api/functions', { name: 'Khen thưởng' });
  otherField = await post(`/api/functions/${otherFn.id}/fields`, { label: 'Nội dung', key: 'noidung', type: 'text', filterable: true });
  const rec = async (who: string, data: object, functionId = fn.id) => {
    const res = await user.agent.post(`/api/employees/${emp[who]}/records`).send({ functionId, data });
    expect(res.status, res.text).toBe(201);
    return res.body.id as number;
  };
  await rec('A', { loai: items.ths, nganh: 'Nội Tổng Quát', nam: 2010, ngay: '2010-06-01', dep: true, ghichu: 'Du học Pháp' });
  await rec('A', { loai: items.dh, nganh: 'Y Đa Khoa', nam: 2004, ngay: '2004-06-01', dep: false });
  await rec('B', { loai: items.dh, nganh: 'Ngoại Khoa', nam: 2015, ngay: '2015-06-01', dep: false });
  await rec('C', { loai: items.ths, nganh: 'Răng Hàm Mặt', nam: 2020, ngay: '2020-06-01' });
  await rec('D', { noidung: 'Chiến sĩ thi đua' }, otherFn.id);
});
afterAll(async () => {
  await ctx.cleanup();
});

const list = async (qs: string, agent = user.agent) => {
  const res = await agent.get(`/api/employees?${qs}`); 
  return { status: res.status, body: res.body, codes: (res.body.data ?? []).map((e: { staffCode: string }) => e.staffCode).sort() as string[] };
};
const ff = (key: string, suffix = '') => `ff.${fields[key].id}${suffix}`;

describe('B11 tìm theo nội dung bản ghi (inRecords)', () => {
  it('không bật inRecords → không khớp nội dung bản ghi; bật → khớp văn bản không dấu', async () => {
    expect((await list('q=ngoai%20khoa')).codes).toEqual([]);
    expect((await list('q=ngoai%20khoa&inRecords=1')).codes).toEqual(['LB']);
    expect((await list('q=NGOẠI&inRecords=1')).codes).toEqual(['LB']);
  });

  it('khớp tên mục danh mục và tên tệp; vẫn khớp trường của hồ sơ', async () => {
    expect((await list('q=thac%20si&inRecords=1')).codes).toEqual(['LA', 'LC']);
    expect((await list('q=Nhân%20sự%20D&inRecords=1')).codes).toEqual(['LD']);
    expect((await list('q=chien%20si&inRecords=true')).codes).toEqual(['LD']);
  });

  it('nhiều từ khóa phải cùng nằm trong một bản ghi; không khớp trường dữ liệu ghi chú đã gõ vào hồ sơ khác', async () => {
    expect((await list('q=noi%20tong%20thac&inRecords=1')).codes).toEqual(['LA']);
    expect((await list('q=thac%20ngoai&inRecords=1')).codes).toEqual([]);
  });

  it('bản ghi đã xóa và chức năng đã xóa không được tính; giá trị inRecords sai → 400', async () => {
    const q = 'q=ngoai%20khoa&inRecords=1';
    const ids = await getDb().selectFrom('function_records').select('id').where('search_text', 'like', '%ngoai khoa%').execute();
    await getDb().updateTable('function_records').set({ deleted_at: new Date().toISOString() }).where('id', '=', ids[0].id).execute();
    expect((await list(q)).codes).toEqual([]);
    await getDb().updateTable('function_records').set({ deleted_at: null }).where('id', '=', ids[0].id).execute();
    expect((await list(q)).codes).toEqual(['LB']);
    await getDb().updateTable('functions').set({ deleted_at: new Date().toISOString() }).where('id', '=', otherFn.id).execute();
    expect((await list('q=chien%20si&inRecords=1')).codes).toEqual([]);
    await getDb().updateTable('functions').set({ deleted_at: null }).where('id', '=', otherFn.id).execute();
    expect((await list('q=x&inRecords=maybe')).status).toBe(400);
  });
});

describe('B11 lọc theo trường chức năng (ff.<fieldId>)', () => {
  it('catalog: bằng mục', async () => {
    expect((await list(`${ff('loai')}=${items.ths}`)).codes).toEqual(['LA', 'LC']);
    expect((await list(`${ff('loai')}=${items.dh}`)).codes).toEqual(['LA', 'LB']);
    expect((await list(`${ff('loai')}=abc`)).status).toBe(400);
  });

  it('checkbox: có / không', async () => {
    expect((await list(`${ff('dep')}=true`)).codes).toEqual(['LA']);
    expect((await list(`${ff('dep')}=false`)).codes).toEqual(['LA', 'LB']);
    expect((await list(`${ff('dep')}=co`)).status).toBe(400);
  });

  it('số: khoảng from/to (biên gồm cả hai đầu), một đầu, from > to → 400, không phải số → 400', async () => {
    expect((await list(`${ff('nam', '.from')}=2010&${ff('nam', '.to')}=2015`)).codes).toEqual(['LA', 'LB']);
    expect((await list(`${ff('nam', '.from')}=2016`)).codes).toEqual(['LC']);
    expect((await list(`${ff('nam', '.to')}=2004`)).codes).toEqual(['LA']);
    expect((await list(`${ff('nam', '.from')}=2020&${ff('nam', '.to')}=2010`)).status).toBe(400);
    expect((await list(`${ff('nam', '.from')}=abc`)).status).toBe(400);
  });

  it('ngày: khoảng from/to, định dạng sai → 400', async () => {
    expect((await list(`${ff('ngay', '.from')}=2015-06-01&${ff('ngay', '.to')}=2020-06-01`)).codes).toEqual(['LB', 'LC']);
    expect((await list(`${ff('ngay', '.from')}=2015-6-1`)).status).toBe(400);
    expect((await list(`${ff('ngay', '.from')}=2021-01-01&${ff('ngay', '.to')}=2020-01-01`)).status).toBe(400);
  });

  it('văn bản: chứa, không dấu, không phân biệt hoa thường; ký tự % được thoát', async () => {
    expect((await list(`${ff('nganh')}=${encodeURIComponent('KHOA')}`)).codes).toEqual(['LA', 'LB']);
    expect((await list(`${ff('nganh')}=${encodeURIComponent('Răng')}`)).codes).toEqual(['LC']);
    expect((await list(`${ff('nganh')}=%25`)).codes).toEqual([]);
  });

  it('nhiều điều kiện = AND (mỗi trường: có ít nhất 1 bản ghi thỏa)', async () => {
    expect((await list(`${ff('loai')}=${items.ths}&${ff('nam', '.to')}=2012`)).codes).toEqual(['LA']);
    expect((await list(`${ff('loai')}=${items.ths}&${ff('nganh')}=ngoai`)).codes).toEqual([]);
    expect((await list(`${ff('loai')}=${items.dh}&unitId=999999`)).codes).toEqual([]);
  });

  it('kết hợp với từ khóa và lọc cố định; phân trang có tổng', async () => {
    const res = await list(`${ff('loai')}=${items.dh}&q=nhan%20su&pageSize=1`);
    expect(res.body.total).toBe(2);
    expect(res.body.data).toHaveLength(1);
  });

  it('trường không filterable, không tồn tại, đã xóa, chức năng đã xóa, khóa sai → 400', async () => {
    expect((await list(`ff.${fields.ghichu.id}=x`)).status).toBe(400);
    expect((await list(`ff.${fields.tep.id}=1`)).status).toBe(400);
    expect((await list('ff.999999=x')).status).toBe(400);
    expect((await list('ff.abc=x')).status).toBe(400);
    expect((await list(`${ff('loai', '.from')}=1`)).status).toBe(400); // catalog không lọc khoảng
    expect((await list(`${ff('nganh')}=a&${ff('nganh')}=b`)).status).toBe(400); // lặp khóa → mảng
    await getDb().updateTable('function_fields').set({ deleted_at: new Date().toISOString() }).where('id', '=', fields.nganh.id).execute();
    expect((await list(`${ff('nganh')}=khoa`)).status).toBe(400);
    await getDb().updateTable('function_fields').set({ deleted_at: null }).where('id', '=', fields.nganh.id).execute();
    await getDb().updateTable('functions').set({ deleted_at: new Date().toISOString() }).where('id', '=', otherFn.id).execute();
    expect((await list(`ff.${otherField.id}=chien`)).status).toBe(400);
    await getDb().updateTable('functions').set({ deleted_at: null }).where('id', '=', otherFn.id).execute();
  });

  it('bản ghi đã xóa, chức năng đã xóa, nhân sự đã xóa không được tính', async () => {
    const rec = await getDb().selectFrom('function_records').select('id').where('employee_id', '=', emp.B).executeTakeFirstOrThrow();
    const q = `${ff('nam', '.from')}=2015&${ff('nam', '.to')}=2015`;
    expect((await list(q)).codes).toEqual(['LB']);
    await getDb().updateTable('function_records').set({ deleted_at: new Date().toISOString() }).where('id', '=', rec.id).execute();
    expect((await list(q)).codes).toEqual([]);
    await getDb().updateTable('function_records').set({ deleted_at: null }).where('id', '=', rec.id).execute();
    await getDb().updateTable('employees').set({ deleted_at: new Date().toISOString() }).where('id', '=', emp.B).execute();
    expect((await list(q)).codes).toEqual([]);
    await getDb().updateTable('employees').set({ deleted_at: null }).where('id', '=', emp.B).execute();
    expect((await list(q)).codes).toEqual(['LB']);
  });

  it('chỉ mục phản ánh sửa bản ghi (PATCH đổi giá trị → lọc thấy ngay)', async () => {
    const rec = await getDb().selectFrom('function_records').select(['id', 'version']).where('employee_id', '=', emp.C).executeTakeFirstOrThrow();
    const res = await user.agent.patch(`/api/employees/${emp.C}/records/${rec.id}`).send({
      data: { loai: items.ths, nganh: 'Răng Hàm Mặt', nam: 2030, ngay: '2020-06-01' }, version: rec.version,
    });
    expect(res.status, res.text).toBe(200);
    expect((await list(`${ff('nam', '.from')}=2025`)).codes).toEqual(['LC']);
    expect((await list(`${ff('nam', '.from')}=2020&${ff('nam', '.to')}=2020`)).codes).toEqual([]);
  });

  it('chưa đăng nhập → 401', async () => {
    expect((await ctx.anonymous().get('/api/employees')).status).toBe(401);
  });
});
