import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let fnId: number;
let chucVu: { id: number; key: string };
const pos: Record<string, number> = {};
const emp: Record<string, number> = {};

const post = async (path: string, body: object, status = 201) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(status);
  return res.body;
};
const addRecord = (who: string, data: object) => user.agent.post(`/api/employees/${emp[who]}/records`).send({ functionId: fnId, data });
const codes = async (qs: string) =>
  ((await user.agent.get(`/api/employees?${qs}`)).body.data as { staffCode: string }[]).map((e) => e.staffCode).sort();

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VCX', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  for (const code of ['A', 'B', 'C']) {
    emp[code] = (await db.insertInto('employees').values({
      full_name: `Nhân sự ${code}`, staff_code: `LK${code}`, search_text: `nhan su ${code.toLowerCase()} lk${code.toLowerCase()}`, gender: 'MALE',
      date_of_birth: '1990-01-01', unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
    }).returning('id').executeTakeFirstOrThrow()).id;
  }
  for (const [code, name] of [['TK', 'Trưởng khoa'], ['PK', 'Phó khoa'], ['DD', 'Điều dưỡng trưởng']]) {
    pos[code] = (await post('/api/lookups/POSITION', { code: `LKX_${code}`, name })).id;
  }
  fnId = (await post('/api/functions', { name: 'Công tác thử' })).id;
  chucVu = await post(`/api/functions/${fnId}/fields`, { label: 'Chức vụ', key: 'chuc_vu', type: 'lookup', options: { lookupType: 'POSITION' }, filterable: true, required: true });
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('định nghĩa trường lookup', () => {
  it('tạo 201 và trả options.lookupType', () => {
    expect(chucVu).toMatchObject({ type: 'lookup', options: { lookupType: 'POSITION' }, filterable: true });
  });

  it('thiếu/sai lookupType, catalogId kèm lookup → 400; kiểu lookup không lỗi với mọi loại hợp lệ', async () => {
    const create = (options: object) => admin.agent.post(`/api/functions/${fnId}/fields`).send({ label: 'X', type: 'lookup', options });
    for (const options of [{}, { lookupType: 'KHONG_CO' }, { lookupType: 5 }, { lookupType: 'POSITION', catalogId: 1 }, { catalogId: 1 }]) {
      const res = await create(options);
      expect(res.status, JSON.stringify(options)).toBe(400);
      expect(Object.keys(res.body.error?.details ?? res.body.details ?? {}).some((k) => k.startsWith('options'))).toBe(true);
    }
    expect((await create({ lookupType: 'PROFESSIONAL_TITLE' })).status).toBe(201);
  });

  it('USER → 403', async () => {
    const res = await user.agent.post(`/api/functions/${fnId}/fields`).send({ label: 'Y', type: 'lookup', options: { lookupType: 'POSITION' } });
    expect(res.status).toBe(403);
  });
});

describe('bản ghi', () => {
  it('lưu id hợp lệ 201; sai loại/không tồn tại/không phải số → 400 theo key; bắt buộc', async () => {
    const ok = await addRecord('A', { chuc_vu: pos.TK });
    expect(ok.status, ok.text).toBe(201);
    expect(ok.body.data.chuc_vu).toBe(pos.TK);
    const wrongType = (await getDb().selectFrom('lookup_items').select('id').where('type', '=', 'EMPLOYEE_TYPE').executeTakeFirstOrThrow()).id;
    for (const value of [wrongType, 999999, 'TK', 1.5]) {
      const res = await addRecord('A', { chuc_vu: value });
      expect(res.status, String(value)).toBe(400);
      expect(Object.keys(res.body.error?.details ?? res.body.details)).toContain('chuc_vu');
    }
    expect((await addRecord('A', {})).status).toBe(400);
  });

  it('mục ẩn: chọn mới → 400, giữ nguyên khi sửa → 200; mục xóa mềm cũng vậy', async () => {
    const created = (await addRecord('B', { chuc_vu: pos.PK })).body;
    await admin.agent.patch(`/api/lookups/POSITION/${pos.PK}`).send({ isActive: false }).expect(200);
    expect((await addRecord('C', { chuc_vu: pos.PK })).status).toBe(400);
    const keep = await user.agent.patch(`/api/employees/${emp.B}/records/${created.id}`).send({ data: { chuc_vu: pos.PK }, version: created.version });
    expect(keep.status, keep.text).toBe(200);
    await admin.agent.patch(`/api/lookups/POSITION/${pos.PK}`).send({ isActive: true }).expect(200);
  });
});

describe('tìm, lọc, thống kê, xuất, impact', () => {
  it('inRecords tìm theo tên mục (không dấu); ff.<id> lọc theo id; id sai → 400', async () => {
    expect(await codes('q=truong khoa&inRecords=1')).toContain('LKA');
    expect(await codes('q=truong khoa')).not.toContain('LKA');
    expect(await codes(`ff.${chucVu.id}=${pos.TK}`)).toEqual(['LKA']);
    expect(await codes(`ff.${chucVu.id}=${pos.PK}`)).toEqual(['LKB']);
    expect((await user.agent.get(`/api/employees?ff.${chucVu.id}=abc`)).status).toBe(400);
  });

  it('thống kê theo trường lookup đếm nhân sự theo từng mục', async () => {
    const res = await user.agent.get(`/api/stats/function-field/${chucVu.id}`);
    expect(res.status, res.text).toBe(200);
    const byCode = Object.fromEntries(res.body.items.map((i: { code: string; count: number }) => [i.code, i.count]));
    expect(byCode).toMatchObject({ LKX_TK: 1, LKX_PK: 1, LKX_DD: 0 });
  });

  it('xuất Excel hiện tên mục', async () => {
    const res = await user.agent.get(`/api/employees/export?functions=${fnId}`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body as Buffer);
    const values: string[] = [];
    wb.getWorksheet('Công tác thử')?.eachRow((row) => values.push(String(row.getCell(3).value)));
    expect(values).toEqual(expect.arrayContaining(['Chức vụ', 'Trưởng khoa', 'Phó khoa']));
  });

  it('mục đang được bản ghi chức năng dùng bị chặn xóa ở bước 1 (409, đếm theo chức năng); mục đã xóa từ trước, bản ghi vẫn giữ giá trị', async () => {
    const blocked = await admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: pos.TK });
    expect(blocked.status, blocked.text).toBe(409);
    expect(blocked.body.error.code).toBe('CATALOG_ITEM_IN_USE');
    expect(blocked.body.error.message).toMatch(/^Đang được dùng: 1 bản ghi .+\. Hãy ẩn thay vì xóa$/);
    const unused = await admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: pos.DD });
    expect(unused.status, unused.text).toBe(200);
    await getDb().updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', pos.TK).execute();
    const records = (await user.agent.get(`/api/employees/${emp.A}/records?functionId=${fnId}`)).body;
    expect(JSON.stringify(records)).toContain(`"chuc_vu":${pos.TK}`);
  });
});

describe('đổi trường có dữ liệu', () => {
  it('đổi kiểu hoặc loại danh mục khi đã có dữ liệu → 409', async () => {
    expect((await admin.agent.patch(`/api/fields/${chucVu.id}`).send({ type: 'text' })).status).toBe(409);
    expect((await admin.agent.patch(`/api/fields/${chucVu.id}`).send({ options: { lookupType: 'PROFESSIONAL_TITLE' } })).status).toBe(409);
    expect((await admin.agent.patch(`/api/fields/${chucVu.id}`).send({ label: 'Chức vụ mới' })).status).toBe(200);
  });
});
