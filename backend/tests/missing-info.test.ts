import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { normalize } from '../src/lib/normalize';
import { createTestContext, TestContext } from './helpers';

type Agent = Awaited<ReturnType<TestContext['loginAs']>>['agent'];

let ctx: TestContext;
let user: Agent;
let admin: Agent;
const emp: Record<string, number> = {};
let unitA: number;
let unitB: number;
let deptA: number;
let deptB: number;
let typeVC: number;
let typeHD: number;
let fnDegree: number;
let fnHidden: number;
let fieldIds: Record<string, number>;

const post = async (agent: Agent, path: string, body: object) => {
  const res = await agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};

beforeAll(async () => {
  ctx = await createTestContext();
  admin = (await ctx.loginAs('ADMIN')).agent;
  user = (await ctx.loginAs('USER')).agent;
  const db = getDb();
  const insertId = async (q: { returning: (c: 'id') => { executeTakeFirstOrThrow: () => Promise<{ id: number }> } }) =>
    (await q.returning('id').executeTakeFirstOrThrow()).id;
  unitA = await insertId(db.insertInto('units').values({ code: 'DVA', name: 'Đơn vị A' }));
  unitB = await insertId(db.insertInto('units').values({ code: 'DVB', name: 'Đơn vị B' }));
  deptA = await insertId(db.insertInto('departments').values({ unit_id: unitA, code: 'KA', name: 'Khoa A', sort_order: 2 }));
  deptB = await insertId(db.insertInto('departments').values({ unit_id: unitB, code: 'KB', name: 'Khoa B', sort_order: 1 }));
  typeVC = await insertId(db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'Viên chức' }));
  typeHD = await insertId(db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'HD', name: 'Hợp đồng' }));
  const photo = await insertId(db.insertInto('files').values({ uuid: 'u-1', original_name: 'a.jpg', mime: 'image/jpeg', size: 1, kind: 'PHOTO' }));

  const add = async (code: string, name: string, extra: Record<string, unknown> = {}) => {
    emp[code] = await insertId(db.insertInto('employees').values({
      full_name: name, staff_code: code, search_text: `${normalize(name)} ${code.toLowerCase()}`, gender: 'MALE', date_of_birth: '1990-01-01',
      unit_id: unitA, department_id: deptA, employee_type_id: typeVC, email: 'a@b.vn', phone: '0912345678', ...extra,
    } as never));
  };
  await add('NV001', 'Lê An', { email: null });
  await add('NV002', 'Lê Bình', { phone: null });
  await add('NV003', 'Lê Cường', { email: '  ', phone: null });
  await add('NV004', 'Lê Dũng', { photo_file_id: photo });
  await add('NV009', 'Lê Hùng', { email: null, status: 'LEFT', left_date: '2024-01-01' });
  await add('NV010', 'Trần Khoa B', { email: null, unit_id: unitB, department_id: deptB, employee_type_id: typeHD });
  await add('NV011', 'Đã Xóa', { email: null, deleted_at: '2025-01-01T00:00:00.000Z' });

  const fn = await post(admin, '/api/functions', { name: 'Trình độ' });
  fnDegree = fn.id;
  const field = async (body: object) => (await post(admin, `/api/functions/${fnDegree}/fields`, body)).id as number;
  fieldIds = {
    nganh: await field({ label: 'Chuyên ngành', key: 'nganh', type: 'text' }),
    so: await field({ label: 'Số văn bằng', key: 'so_van_bang', type: 'text' }),
    dep: await field({ label: 'Phụ thuộc', key: 'dep', type: 'checkbox' }),
  };
  fnHidden = (await post(admin, '/api/functions', { name: 'Chức năng ẩn' })).id;
  await post(admin, `/api/functions/${fnHidden}/fields`, { label: 'Ghi', key: 'ghi', type: 'text' });
  expect((await admin.patch(`/api/functions/${fnHidden}`).send({ isActive: false })).status).toBe(200);

  const rec = async (who: string, data: object) => {
    await post(user, `/api/employees/${emp[who]}/records`, { functionId: fnDegree, data });
  };
  await rec('NV001', { nganh: 'Nội', so_van_bang: 'VB1' });
  await rec('NV002', { nganh: 'Ngoại', so_van_bang: '   ' });
  await rec('NV003', { nganh: 'Nhi' });
  const deleted = await post(user, `/api/employees/${emp.NV004}/records`, { functionId: fnDegree, data: { nganh: 'Mắt', so_van_bang: 'VB4' } });
  await getDb().updateTable('function_records').set({ deleted_at: '2025-01-01T00:00:00.000Z' }).where('id', '=', deleted.id).execute();
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('GET /api/missing-info/fields (DT-B01)', () => {
  it('401 khi chưa đăng nhập', async () => {
    expect((await ctx.anonymous().get('/api/missing-info/fields')).status).toBe(401);
  });

  it('nhóm general theo thứ tự form, bỏ trường bắt buộc/leftDate/status; photo; training = 4 loại hình', async () => {
    const res = await user.get('/api/missing-info/fields');
    expect(res.status).toBe(200);
    const keys = res.body.general.map((i: { key: string }) => i.key);
    expect(keys.slice(0, 4)).toEqual(['emp.code2', 'emp.alias', 'emp.officialDate', 'emp.startDate']);
    for (const banned of ['emp.fullName', 'emp.gender', 'emp.dateOfBirth', 'emp.unitId', 'emp.departmentId', 'emp.employeeTypeId', 'emp.status', 'emp.leftDate']) {
      expect(keys).not.toContain(banned);
    }
    expect(keys).toEqual(expect.arrayContaining(['emp.email', 'emp.phone', 'emp.positionId', 'emp.note']));
    expect(res.body.general[0]).toEqual({ key: 'emp.code2', label: 'Mã 2', group: 'general' });
    expect(res.body.photo).toEqual([{ key: 'photo', label: 'Ảnh', group: 'photo' }]);
    expect(res.body.training.map((i: { label: string }) => i.label)).toEqual(
      expect.arrayContaining(['Đào tạo chuyên môn', 'Lý luận chính trị', 'Chứng chỉ quản lý', 'Chứng chỉ khác']),
    );
    expect(res.body.training).toHaveLength(9);
    expect(res.body.training[0]).toEqual({ key: expect.stringMatching(/^tr\.\d+$/), label: expect.any(String), group: 'training' });
  });

  it('functions: chỉ chức năng đang hoạt động, mục "Chưa có bản ghi" + trường (trừ checkbox)', async () => {
    const res = await admin.get('/api/missing-info/fields');
    const group = res.body.functions.find((f: { functionId: number }) => f.functionId === fnDegree);
    expect(group.name).toBe('Trình độ');
    expect(group.items.map((i: { key: string; label: string }) => [i.key, i.label])).toEqual([
      [`fn.${fnDegree}`, 'Chưa có bản ghi'],
      [`ff.${fieldIds.nganh}`, 'Chuyên ngành'],
      [`ff.${fieldIds.so}`, 'Số văn bằng'],
    ]);
    expect(res.body.functions.some((f: { functionId: number }) => f.functionId === fnHidden)).toBe(false);
  });

  it('chức năng/trường đã xóa mềm không còn trong danh sách', async () => {
    const extra = await post(admin, `/api/functions/${fnDegree}/fields`, { label: 'Tạm', key: 'tam', type: 'text' });
    const key = `ff.${extra.id}`;
    const before = await admin.get('/api/missing-info/fields');
    expect(JSON.stringify(before.body)).toContain(key);
    await getDb().updateTable('function_fields').set({ deleted_at: '2025-01-01T00:00:00.000Z' }).where('id', '=', extra.id).execute();
    expect(JSON.stringify((await admin.get('/api/missing-info/fields')).body)).not.toContain(key);
  });
});

const query = async (qs: string, agent: Agent = user) => {
  const res = await agent.get(`/api/missing-info?${qs}`);
  const codes = (res.body.data ?? []).map((r: { staffCode: string }) => r.staffCode) as string[];
  return { res, codes };
};

describe('GET /api/missing-info (DT-B02)', () => {
  it('hợp nhiều trường: mỗi người 1 dòng, missing đúng, bỏ người nghỉ việc/đã xóa', async () => {
    const { res, codes } = await query('fields=emp.email,emp.phone&unitId=' + unitA);
    expect(res.status).toBe(200);
    expect(codes).toEqual(['NV001', 'NV002', 'NV003']);
    expect(res.body.total).toBe(3);
    const byCode = Object.fromEntries(res.body.data.map((r: { staffCode: string }) => [r.staffCode, r]));
    expect(byCode.NV001.missing).toEqual(['emp.email']);
    expect(byCode.NV002.missing).toEqual(['emp.phone']);
    expect(byCode.NV003.missing).toEqual(['emp.email', 'emp.phone']);
    expect(byCode.NV003).toMatchObject({ missingCount: 2, fullName: 'Lê Cường', status: 'WORKING', unit: { id: unitA, name: 'Đơn vị A' }, department: { id: deptA, name: 'Khoa A' } });
  });

  it('includeLeft=true thêm người nghỉ việc', async () => {
    const { res, codes } = await query(`fields=emp.email,emp.phone&unitId=${unitA}&includeLeft=true`);
    expect(res.body.total).toBe(4);
    expect(codes).toContain('NV009');
  });

  it('fn.: người không có bản ghi chưa xóa (bản ghi xóa mềm không tính)', async () => {
    const { codes } = await query(`fields=fn.${fnDegree}`);
    expect(codes).toEqual(['NV010', 'NV004']);
  });

  it('ff.: không có bản ghi nào có giá trị khác rỗng (kể cả người không có bản ghi, giá trị chỉ khoảng trắng)', async () => {
    const { codes } = await query(`fields=ff.${fieldIds.so}`);
    expect(codes).toEqual(['NV010', 'NV002', 'NV003', 'NV004']);
  });

  it('photo: người chưa có ảnh', async () => {
    const { codes } = await query('fields=photo');
    expect(codes).not.toContain('NV004');
    expect(codes).toEqual(['NV010', 'NV001', 'NV002', 'NV003']);
  });

  it('sắp theo thứ tự khoa/phòng rồi họ tên (Khoa B có sort_order nhỏ hơn đứng trước)', async () => {
    const { codes } = await query('fields=emp.email,emp.phone');
    expect(codes).toEqual(['NV010', 'NV001', 'NV002', 'NV003']);
  });

  it('lọc đơn vị/khoa/phòng/loại nhân viên và q (không dấu, theo Mã CBVC) kết hợp được', async () => {
    expect((await query(`fields=emp.email&departmentId=${deptB}`)).codes).toEqual(['NV010']);
    expect((await query(`fields=emp.email&employeeTypeId=${typeHD}`)).codes).toEqual(['NV010']);
    expect((await query('fields=emp.email&q=le an')).codes).toEqual(['NV001']);
    expect((await query('fields=emp.email&q=nv003')).codes).toEqual(['NV003']);
    expect((await query(`fields=emp.email&q=le&unitId=${unitB}`)).codes).toEqual([]);
  });

  it('phân trang: pageSize ≤ 100, total giữ nguyên, trang vượt cuối vẫn có total', async () => {
    const first = await query('fields=emp.email,emp.phone&pageSize=2');
    expect(first.codes).toEqual(['NV010', 'NV001']);
    expect(first.res.body).toMatchObject({ total: 4, page: 1, pageSize: 2 });
    expect((await query('fields=emp.email,emp.phone&pageSize=2&page=2')).codes).toEqual(['NV002', 'NV003']);
    const beyond = await query('fields=emp.email,emp.phone&pageSize=2&page=9');
    expect(beyond.codes).toEqual([]);
    expect(beyond.res.body.total).toBe(4);
    expect((await query('fields=emp.email&pageSize=1000')).res.body.pageSize).toBe(100);
  });

  it('không ai thiếu → 200 total = 0', async () => {
    const { res } = await query('fields=emp.code2&q=zzzzkhongco');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ data: [], total: 0 });
  });

  it('400 theo khóa fields: thiếu/rỗng, quá 30, khóa lạ, trường bắt buộc, checkbox, chức năng ẩn', async () => {
    const bad = async (qs: string) => {
      const res = await user.get(`/api/missing-info${qs}`);
      expect(res.status, qs).toBe(400);
      expect(res.body.error.details.fields, qs).toBeTruthy();
      return res.body.error.details.fields as string;
    };
    expect(await bad('')).toBe('Hãy chọn ít nhất 1 trường');
    expect(await bad('?fields=')).toBe('Hãy chọn ít nhất 1 trường');
    const many = Array.from({ length: 31 }, (_, i) => `ff.${i + 1}`).join(',');
    await bad(`?fields=${many}`);
    expect(await bad('?fields=emp.nope')).toContain('emp.nope');
    await bad('?fields=emp.fullName');
    await bad('?fields=emp.leftDate');
    await bad('?fields=emp.status');
    await bad(`?fields=ff.${fieldIds.dep}`);
    await bad('?fields=tr.999999');
    await bad('?fields=fn.999999');
    await bad(`?fields=fn.${fnHidden}`);
    expect((await user.get('/api/missing-info?fields=emp.email&unitId=abc')).status).toBe(400);
  });

  it('401 chưa đăng nhập; USER và ADMIN đều dùng được', async () => {
    expect((await ctx.anonymous().get('/api/missing-info?fields=photo')).status).toBe(401);
    expect((await query('fields=photo', admin)).res.status).toBe(200);
    expect((await ctx.anonymous().get('/api/missing-info/export?fields=photo')).status).toBe(401);
  });
});

async function readWorkbook(qs: string, agent: Agent = user) {
  const res = await agent.get(`/api/missing-info/export?${qs}`).buffer(true).parse((r, cb) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  const workbook = new ExcelJS.Workbook();
  if (res.status === 200) await workbook.xlsx.load(res.body as Buffer);
  return { res, workbook };
}

describe('GET /api/missing-info/export (DT-B02)', () => {
  it('2 sheet, cột theo trường chọn, "Thiếu" hoặc để trống', async () => {
    const { res, workbook } = await readWorkbook(`fields=emp.email,ff.${fieldIds.so}&unitId=${unitA}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/ra-soat-thong-tin-thieu-\d{8}\.xlsx/);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Danh sách', 'Điều kiện']);
    const list = workbook.getWorksheet('Danh sách') as ExcelJS.Worksheet;
    expect((list.getRow(1).values as unknown[]).slice(1)).toEqual([
      'STT', 'Mã CBVC', 'Họ tên', 'Đơn vị', 'Khoa/phòng', 'Trạng thái', 'Số trường thiếu', 'Các trường thiếu', 'Email', 'Trình độ › Số văn bằng',
    ]);
    const rows = Array.from({ length: list.rowCount - 1 }, (_, i) => (list.getRow(i + 2).values as unknown[]).slice(1));
    expect(rows.map((r) => r[1])).toEqual(['NV001', 'NV002', 'NV003', 'NV004']);
    expect(rows[0]).toEqual([1, 'NV001', 'Lê An', 'Đơn vị A', 'Khoa A', 'Đang làm việc', 1, 'Email', 'Thiếu']);
    expect(rows[2]).toEqual([3, 'NV003', 'Lê Cường', 'Đơn vị A', 'Khoa A', 'Đang làm việc', 2, 'Email; Trình độ › Số văn bằng', 'Thiếu', 'Thiếu']);
    const cond = workbook.getWorksheet('Điều kiện') as ExcelJS.Worksheet;
    const labels = Array.from({ length: cond.rowCount }, (_, i) => (cond.getRow(i + 1).values as unknown[])[1]);
    expect(labels).toEqual(expect.arrayContaining(['Trường đã chọn', 'Đơn vị', 'Người xuất', 'Thời điểm']));
  });

  it('chống chèn công thức: ô văn bản bắt đầu bằng = + - @ được ghi dạng văn bản', async () => {
    await getDb().updateTable('employees').set({ full_name: '=HYPERLINK("x")' }).where('id', '=', emp.NV001).execute();
    const { workbook } = await readWorkbook('fields=emp.email&q=nv001');
    const cell = (workbook.getWorksheet('Danh sách') as ExcelJS.Worksheet).getRow(2).getCell(3);
    expect(cell.value).toBe('\'=HYPERLINK("x")');
    expect(cell.type).not.toBe(ExcelJS.ValueType.Formula);
  });

  it('400 khi tham số sai và khi vượt 5.000 dòng', async () => {
    expect((await readWorkbook('')).res.status).toBe(400);
    expect((await readWorkbook('fields=emp.nope')).res.status).toBe(400);
    const db = getDb();
    const base = { gender: 'MALE', date_of_birth: '1990-01-01', unit_id: unitB, department_id: deptB, employee_type_id: typeHD, email: null };
    const rows = Array.from({ length: 5001 }, (_, i) => ({ ...base, full_name: `Bulk ${i}`, staff_code: `BK${i}`, search_text: `bulk ${i}` }));
    for (let i = 0; i < rows.length; i += 500) await db.insertInto('employees').values(rows.slice(i, i + 500) as never).execute();
    const { res } = await readWorkbook(`fields=emp.email&unitId=${unitB}`);
    expect(res.status).toBe(400);
    expect(String(res.body)).toContain('vượt giới hạn 5000');
    // API danh sách vẫn phân trang bình thường trên tập lớn
    expect((await query(`fields=emp.email&unitId=${unitB}&pageSize=100`)).res.body.total).toBe(5002);
  });
});

describe('tr.<id> theo loại hình đào tạo (DT-B07, DT-US1)', () => {
  const itemOf = async (code: string) =>
    (await getDb().selectFrom('lookup_items').select('id').where('type', '=', 'LOAI_HINH_DAO_TAO').where('code', '=', code).executeTakeFirstOrThrow()).id;
  const addCourse = async (who: string, typeId: number, deletedAt: string | null = null) => {
    await getDb().insertInto('training_courses')
      .values({ employee_id: emp[who], type_item_id: typeId, class_name: 'Lớp', deleted_at: deletedAt } as never).execute();
  };
  const codesOf = (res: { body: { data: { staffCode: string }[] } }) => res.body.data.map((r) => r.staffCode);

  it('tr.<id>: người chưa có lớp loại đó (lớp xóa mềm không tính); loại hình tự thêm rồi ẩn → 400, biến mất khỏi danh sách', async () => {
    const chuyenMon = await itemOf('CHUYEN_MON');
    const khac = await itemOf('CHUNG_CHI_KHAC');
    await addCourse('NV001', chuyenMon);
    await addCourse('NV002', chuyenMon, '2025-01-01T00:00:00.000Z');
    await addCourse('NV003', khac);

    const res = await user.get(`/api/missing-info?fields=tr.${chuyenMon}&pageSize=100&q=NV0`);
    expect(res.status, res.text).toBe(200);
    expect(codesOf(res)).not.toContain('NV001');
    expect(codesOf(res)).toEqual(expect.arrayContaining(['NV002', 'NV003', 'NV004']));
    expect(res.body.data.find((r: { staffCode: string }) => r.staffCode === 'NV002').missing).toEqual([`tr.${chuyenMon}`]);

    const both = await user.get(`/api/missing-info?fields=tr.${chuyenMon},tr.${khac}&pageSize=100&q=Lê`);
    expect(codesOf(both)).toEqual(expect.arrayContaining(['NV001', 'NV003']));
    expect(both.body.data.find((r: { staffCode: string }) => r.staffCode === 'NV003').missing).toEqual([`tr.${chuyenMon}`]);

    const { workbook } = await readWorkbook(`fields=tr.${chuyenMon}&q=NV0`);
    expect((workbook.getWorksheet('Danh sách')?.getRow(1).values as unknown[]).slice(1)).toContain('Đào tạo › Đào tạo chuyên môn');

    const custom = (await post(admin, '/api/lookups/LOAI_HINH_DAO_TAO', { code: 'NGOAI_NGU', name: 'Ngoại ngữ' })).id as number;
    expect((await user.get('/api/missing-info/fields')).body.training).toHaveLength(10);
    await getDb().updateTable('lookup_items').set({ is_active: 0 }).where('id', '=', custom).execute();
    expect((await user.get(`/api/missing-info?fields=tr.${custom}`)).status).toBe(400);
    expect((await user.get('/api/missing-info/fields')).body.training).toHaveLength(9);
  });

  it('khóa tr.<id> lạ hoặc không phải loại hình → 400 theo khóa fields', async () => {
    const res = await user.get('/api/missing-info?fields=tr.999999');
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields).toContain('tr.999999');
  });
});
