import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { formatDateVN, safeCell, uniqueSheetName } from '../src/lib/excel';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let unitId: number;
let deptId: number;
let typeId: number;
let fnBang: { id: number };
let fnKt: { id: number };
let fnNgoai: { id: number };
let items: Record<string, number>;
let fieldIds: Record<string, number>;

const insertEmployees = async (n: number, prefix: string, status = 'WORKING') => {
  const rows = Array.from({ length: n }, (_, i) => ({
    full_name: `Nhân sự ${prefix}${i}`, staff_code: `${prefix}${i}`, gender: 'FEMALE' as const, date_of_birth: '1985-03-07',
    unit_id: unitId, department_id: deptId, employee_type_id: typeId, status: status as 'WORKING', search_text: `nhan su ${prefix}${i}`.toLowerCase(),
  }));
  for (let i = 0; i < rows.length; i += 500) await getDb().insertInto('employees').values(rows.slice(i, i + 500)).execute();
};

beforeAll(async () => {
  ctx = await createTestContext();
  user = await ctx.loginAs('USER');
  admin = await ctx.loginAs('ADMIN');
  const db = getDb();
  unitId = (await db.insertInto('units').values({ code: 'DV', name: 'Bệnh viện A' }).returning('id').executeTakeFirstOrThrow()).id;
  deptId = (await db.insertInto('departments').values({ unit_id: unitId, code: 'K', name: 'Khoa Nội' }).returning('id').executeTakeFirstOrThrow()).id;
  typeId = (await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'Viên chức' }).returning('id').executeTakeFirstOrThrow()).id;
  const post = async (path: string, body: object) => {
    const res = await admin.agent.post(path).send(body);
    expect(res.status, res.text).toBe(201);
    return res.body;
  };
  const create = (code: string, extra: object = {}) => post('/api/employees', {
    staffCode: code, fullName: `Nguyễn Văn ${code}`, gender: 'MALE', dateOfBirth: '1990-01-31', startDate: '2015-09-05',
    unitId, departmentId: deptId, employeeTypeId: typeId, ...extra,
  });
  await create('EX1');
  await create('EX2', { status: 'LEFT', leftDate: '2020-12-31' });
  await create('EX3', { fullName: '=HYPERLINK("http://x")' });

  fnBang = await post('/api/functions', { name: 'Bằng cấp' });
  const cat = await post(`/api/functions/${fnBang.id}/catalogs`, { name: 'Loại' });
  items = { ths: (await post(`/api/catalogs/${cat.id}/items`, { code: 'THS', name: 'Thạc sĩ' })).id };
  const field = async (body: object) => (await post(`/api/functions/${fnBang.id}/fields`, body)).id as number;
  fieldIds = {
    loai: await field({ label: 'Loại bằng', key: 'loai', type: 'catalog', options: { catalogId: cat.id }, filterable: true }),
    nganh: await field({ label: 'Chuyên ngành', key: 'nganh', type: 'text', filterable: true }),
    nam: await field({ label: 'Năm', key: 'nam', type: 'number' }),
    ngay: await field({ label: 'Ngày cấp', key: 'ngay', type: 'date' }),
    cu: await field({ label: 'Trường cũ', key: 'cu', type: 'text' }),
  };
  fnKt = await post('/api/functions', { name: 'Khen thưởng' });
  await post(`/api/functions/${fnKt.id}/fields`, { label: 'Nội dung', key: 'noidung', type: 'text' });
  await post(`/api/functions/${fnKt.id}/fields`, { label: 'Đã nhận', key: 'nhan', type: 'checkbox' });
  fnNgoai = await post('/api/functions', { name: 'Chức năng trống' });

  const rec = async (employeeCode: string, functionId: number, data: object) => {
    const employee = await db.selectFrom('employees').select('id').where('staff_code', '=', employeeCode).executeTakeFirstOrThrow();
    const res = await user.agent.post(`/api/employees/${employee.id}/records`).send({ functionId, data });
    expect(res.status, res.text).toBe(201);
  };
  await rec('EX1', fnBang.id, { loai: items.ths, nganh: 'Nội tổng quát', nam: 2012, ngay: '2012-07-15', cu: 'Sẽ bị xóa' });
  await rec('EX2', fnBang.id, { loai: items.ths, nganh: 'Ngoại', nam: 2014, ngay: '2014-01-02' });
  await rec('EX1', fnKt.id, { noidung: '+cmd|calc', nhan: true });
  // trường đã xóa không xuất
  const del = await admin.agent.post('/api/delete-requests').send({ entity: 'field', id: fieldIds.cu });
  await admin.agent.delete(`/api/fields/${fieldIds.cu}`).send({ confirmToken: del.body.token, confirmText: del.body.confirmText });
}, 30000);
afterAll(async () => {
  await ctx.cleanup();
});

async function download(qs = '', agent = user.agent) {
  const res = await agent.get(`/api/employees/export${qs}`).buffer(true).parse((r, cb) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  return res;
}
async function open(qs = '') {
  const res = await download(qs);
  expect(res.status, res.status === 200 ? '' : res.body.toString()).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(res.body as Buffer);
  return { wb, res };
}
const rowsOf = (sheet: ExcelJS.Worksheet) => {
  const out: string[][] = [];
  sheet.eachRow((row) => out.push((row.values as unknown[]).slice(1).map((v) => (v === null || v === undefined ? '' : String(v)))));
  return out;
};

describe('B12 xuất Excel (US-13)', () => {
  it('tên tệp, loại nội dung, sheet "Nhân sự": cột đầu Mã CBVC, tiêu đề tiếng Việt, ngày dd/MM/yyyy, tên danh mục', async () => {
    const { wb, res } = await open();
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toMatch(/danh-sach-nhan-su-\d{8}\.xlsx/);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['Nhân sự']);
    const [header, ...data] = rowsOf(wb.getWorksheet('Nhân sự') as ExcelJS.Worksheet);
    expect(header.slice(0, 3)).toEqual(['Mã CBVC', 'Họ tên', 'Mã 2']);
    expect(header).toContain('Ngày sinh');
    const col = (name: string) => header.indexOf(name);
    expect(data.map((r) => r[0]).sort()).toEqual(['EX1', 'EX3']); // mặc định WORKING
    const ex1 = data.find((r) => r[0] === 'EX1') as string[];
    expect(ex1[col('Ngày sinh')]).toBe('31/01/1990');
    expect(ex1[col('Ngày vào làm')]).toBe('05/09/2015');
    expect(ex1[col('Giới tính')]).toBe('Nam');
    expect(ex1[col('Đơn vị')]).toBe('Bệnh viện A');
    expect(ex1[col('Khoa/phòng')]).toBe('Khoa Nội');
    expect(ex1[col('Loại nhân viên')]).toBe('Viên chức');
    expect(ex1[col('Trạng thái')]).toBe('Đang làm việc');
  });

  it('đúng bộ lọc: status, q, ff.', async () => {
    const all = await open('?status=ALL');
    expect(rowsOf(all.wb.worksheets[0]).slice(1).map((r) => r[0]).sort()).toEqual(['EX1', 'EX2', 'EX3']);
    const left = await open('?status=LEFT');
    expect(rowsOf(left.wb.worksheets[0]).slice(1).map((r) => r[0])).toEqual(['EX2']);
    expect(rowsOf(left.wb.worksheets[0])[1].join('|')).toContain('31/12/2020');
    const q = await open('?q=ex1');
    expect(rowsOf(q.wb.worksheets[0]).slice(1).map((r) => r[0])).toEqual(['EX1']);
    const ff = await open(`?status=ALL&ff.${fieldIds.nganh}=ngoai&functions=${fnBang.id}`);
    expect(rowsOf(ff.wb.worksheets[0]).slice(1).map((r) => r[0])).toEqual(['EX2']);
    expect(rowsOf(ff.wb.worksheets[1]).slice(1).map((r) => r[0])).toEqual(['EX2']); // sheet chức năng cùng bộ lọc
  });

  it('sheet chức năng: Mã CBVC, Họ tên, chỉ trường chưa xóa, tên danh mục, dd/MM/yyyy, Có/Không', async () => {
    const { wb } = await open(`?status=ALL&functions=${fnBang.id},${fnKt.id}`);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['Nhân sự', 'Bằng cấp', 'Khen thưởng']);
    const [header, ...data] = rowsOf(wb.getWorksheet('Bằng cấp') as ExcelJS.Worksheet);
    expect(header).toEqual(['Mã CBVC', 'Họ tên', 'Loại bằng', 'Chuyên ngành', 'Năm', 'Ngày cấp']);
    expect(data).toEqual([
      ['EX1', 'Nguyễn Văn EX1', 'Thạc sĩ', 'Nội tổng quát', '2012', '15/07/2012'],
      ['EX2', 'Nguyễn Văn EX2', 'Thạc sĩ', 'Ngoại', '2014', '02/01/2014'],
    ]);
    const kt = rowsOf(wb.getWorksheet('Khen thưởng') as ExcelJS.Worksheet);
    expect(kt[0]).toEqual(['Mã CBVC', 'Họ tên', 'Nội dung', 'Đã nhận']);
    expect(kt[1][3]).toBe('Có');
  });

  it('chức năng không có bản ghi → sheet chỉ có tiêu đề; thứ tự sheet theo tham số', async () => {
    const { wb } = await open(`?functions=${fnNgoai.id},${fnKt.id}`);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['Nhân sự', 'Chức năng trống', 'Khen thưởng']);
    expect(rowsOf(wb.worksheets[1])).toEqual([['Mã CBVC', 'Họ tên']]);
  });

  it('bản ghi đã xóa và nhân sự đã xóa không xuất', async () => {
    const employee = await getDb().selectFrom('employees').select('id').where('staff_code', '=', 'EX1').executeTakeFirstOrThrow();
    await getDb().updateTable('function_records').set({ deleted_at: new Date().toISOString() }).where('employee_id', '=', employee.id).where('function_id', '=', fnKt.id).execute();
    const { wb } = await open(`?functions=${fnKt.id}`);
    expect(rowsOf(wb.worksheets[1]).length).toBe(1);
    await getDb().updateTable('function_records').set({ deleted_at: null }).where('employee_id', '=', employee.id).execute();
    await getDb().updateTable('employees').set({ deleted_at: new Date().toISOString() }).where('id', '=', employee.id).execute();
    const after = await open(`?functions=${fnBang.id}&status=ALL`);
    expect(rowsOf(after.wb.worksheets[0]).slice(1).map((r) => r[0]).sort()).toEqual(['EX2', 'EX3']);
    expect(rowsOf(after.wb.worksheets[1]).slice(1).map((r) => r[0])).toEqual(['EX2']);
    await getDb().updateTable('employees').set({ deleted_at: null }).where('id', '=', employee.id).execute();
  });

  it('chống chèn công thức: ô bắt đầu bằng = + - @ được thêm dấu nháy', async () => {
    const { wb } = await open();
    const rows = rowsOf(wb.worksheets[0]);
    expect(rows.find((r) => r[0] === 'EX3')?.[1]).toBe(`'=HYPERLINK("http://x")`);
    const kt = await open(`?functions=${fnKt.id}`);
    expect(rowsOf(kt.wb.worksheets[1])[1][2]).toBe("'+cmd|calc");
    expect(safeCell('=1+1')).toBe("'=1+1");
    expect(safeCell(-5)).toBe(-5);
  });

  it('không có nhân sự phù hợp → chỉ dòng tiêu đề', async () => {
    const { wb } = await open('?q=khongtontai');
    expect(rowsOf(wb.worksheets[0]).length).toBe(1);
  });

  it('tham số sai → 400: quá 5 chức năng, chức năng không tồn tại/đã xóa, id sai, lặp; bộ lọc sai', async () => {
    expect((await download('?functions=1,2,3,4,5,6')).status).toBe(400);
    expect((await download('?functions=999999')).status).toBe(400);
    expect((await download('?functions=abc')).status).toBe(400);
    expect((await download(`?functions=${fnBang.id},${fnBang.id}`)).status).toBe(400);
    expect((await download('?ff.999999=x')).status).toBe(400);
    expect((await download('?ageFrom=50&ageTo=20')).status).toBe(400);
    const step = await admin.agent.post('/api/delete-requests').send({ entity: 'function', id: fnNgoai.id });
    await admin.agent.delete(`/api/functions/${fnNgoai.id}`).send({ confirmToken: step.body.token, confirmText: step.body.confirmText });
    expect((await download(`?functions=${fnNgoai.id}`)).status).toBe(400);
  });

  it('chưa đăng nhập → 401', async () => {
    expect((await ctx.anonymous().get('/api/employees/export')).status).toBe(401);
  });

  it('hàm tiện ích: ngày, tên sheet hợp lệ và không trùng', () => {
    expect(formatDateVN('2024-02-29')).toBe('29/02/2024');
    expect(formatDateVN(null)).toBe('');
    const long = 'A'.repeat(40);
    expect(uniqueSheetName(long, new Set())).toHaveLength(31);
    expect(uniqueSheetName('Nhân sự', new Set(['nhân sự']))).toBe('Nhân sự (2)');
    expect(uniqueSheetName('a/b:c?', new Set())).toBe('a b c');
  });

  it('3.000 nhân sự (kèm sheet chức năng) ≤ 5 s; > 5.000 → 400 "thu hẹp bộ lọc"', async () => {
    await insertEmployees(3000, 'BULK');
    const bulkIds = await getDb().selectFrom('employees').select('id').where('staff_code', 'like', 'BULK%').execute();
    const records = bulkIds.map(({ id }) => ({
      function_id: fnBang.id, employee_id: id, data: JSON.stringify({ loai: items.ths, nganh: 'Nội', nam: 2000, ngay: '2000-01-01' }),
    }));
    for (let i = 0; i < records.length; i += 500) await getDb().insertInto('function_records').values(records.slice(i, i + 500)).execute();
    const started = Date.now();
    const { wb } = await open(`?functions=${fnBang.id}`);
    const elapsed = Date.now() - started;
    expect(rowsOf(wb.worksheets[0]).length).toBe(1 + 3002); // BULK + EX1 + EX3
    expect(rowsOf(wb.worksheets[1]).length).toBe(1 + 3000 + 1); // + EX1 có bản ghi bằng cấp (EX2 đã nghỉ)
    expect(elapsed).toBeLessThan(5000);

    await insertEmployees(2100, 'MORE');
    const over = await download();
    expect(over.status).toBe(400);
    expect(JSON.parse(over.body.toString()).error.message).toContain('thu hẹp bộ lọc');
    const narrowed = await download('?q=bulk1');
    expect(narrowed.status).toBe(200);
  }, 60000);
});
