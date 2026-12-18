import ExcelJS from 'exceljs';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';
import { setupTrainingWorld, TrainingWorld } from './training-helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let w: TrainingWorld;
let unit2: number;
let dept2: number;
let employeeLeft: number;
let employeeOther: number;
const course: Record<string, number> = {};

const create = async (key: string, body: Record<string, unknown>) => {
  const res = await user.agent.post('/api/training-courses').send(body);
  expect(res.status, res.text).toBe(201);
  course[key] = res.body.id;
};
const list = async (qs = '') => {
  const res = await user.agent.get(`/api/training-courses${qs ? `?${qs}` : ''}`);
  expect(res.status, res.text).toBe(200);
  return res.body as { data: { id: number; staffCode: string; className: string; levelName: string | null }[]; total: number; totalCost: number; page: number; pageSize: number };
};
const names = async (qs = '') => (await list(qs)).data.map((r) => r.className);

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  w = await setupTrainingWorld(admin);
  const db = getDb();
  unit2 = (await db.insertInto('units').values({ code: 'U2', name: 'Đơn vị 2' }).returning('id').executeTakeFirstOrThrow()).id;
  dept2 = (await db.insertInto('departments').values({ unit_id: unit2, code: 'K2', name: 'Khoa 2' }).returning('id').executeTakeFirstOrThrow()).id;
  const employeeType = (await db.selectFrom('employees').select('employee_type_id').where('id', '=', w.employeeA).executeTakeFirstOrThrow()).employee_type_id;
  const employee = async (code: string, extra: Record<string, unknown>) => (await db.insertInto('employees').values({
    full_name: `Người ${code}`, staff_code: code, search_text: `nguoi ${code.toLowerCase()}`, gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: unit2, department_id: dept2, employee_type_id: employeeType, ...extra,
  } as never).returning('id').executeTakeFirstOrThrow()).id;
  employeeLeft = await employee('T003', { status: 'LEFT', left_date: '2024-01-01' });
  employeeOther = await employee('T004', {});

  await create('ths', {
    employeeId: w.employeeA, typeItemId: w.type.CHUYEN_MON, className: 'Cao học Quản lý bệnh viện', startDate: '2022-09-01', endDate: '2024-06-30',
    schoolName: 'ĐH Y tế công cộng', cost: 45000000, dossierDate: '2022-07-15', linkData: { loai_bang: w.item.THS, chuyen_nganh: 'Quản lý bệnh viện' },
  });
  await create('qlnn', {
    employeeId: w.employeeA, typeItemId: w.type.CHUNG_CHI_QUAN_LY, className: 'Bồi dưỡng QLNN chuyên viên', startDate: '2023-03-01',
    cost: 5000000, linkData: { loai_chung_chi: w.item.QLNN_CV },
  });
  await create('anh', { employeeId: w.employeeB, typeItemId: w.type.CHUNG_CHI_KHAC, className: '=Tiếng Anh B1', cost: 1000000 });
  await create('dh', {
    employeeId: w.employeeB, typeItemId: w.type.CHUYEN_MON, className: 'Đại học Y từ xa', startDate: '2024-01-10', completed: false,
    linkData: { loai_bang: w.item.DAIHOC },
  });
  await create('llct', {
    employeeId: employeeLeft, typeItemId: w.type.LY_LUAN_CHINH_TRI, className: 'Trung cấp lý luận chính trị', startDate: '2021-05-01',
    linkData: { trinh_do: w.item.TRUNG_CAP },
  });
  await create('giaotiep', { employeeId: employeeOther, typeItemId: w.type.CHUNG_CHI_KHAC, className: 'Kỹ năng giao tiếp', startDate: '2022-09-01' });
  await create('xoa', { employeeId: w.employeeA, typeItemId: w.type.CHUNG_CHI_KHAC, className: 'Lớp đã xóa', startDate: '2025-01-01', cost: 7000000 });
  await db.updateTable('training_courses').set({ deleted_at: '2025-02-01T00:00:00.000Z' }).where('id', '=', course.xoa).execute();
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('GET /api/training-courses (DT-B07, DT-US9)', () => {
  it('401 chưa đăng nhập; USER và ADMIN đều xem được', async () => {
    expect((await ctx.anonymous().get('/api/training-courses')).status).toBe(401);
    expect((await admin.agent.get('/api/training-courses')).status).toBe(200);
    expect((await ctx.anonymous().get('/api/training-courses/export')).status).toBe(401);
  });

  it('mặc định: ẩn lớp của người nghỉ việc và lớp đã xóa; ngày bắt đầu giảm dần, trống xuống cuối; đủ trường mỗi dòng', async () => {
    const res = await list();
    expect(res).toMatchObject({ total: 5, page: 1, pageSize: 50 });
    expect(res.data.map((r) => r.className)).toEqual([
      'Đại học Y từ xa', 'Bồi dưỡng QLNN chuyên viên', 'Cao học Quản lý bệnh viện', 'Kỹ năng giao tiếp', '=Tiếng Anh B1',
    ]);
    expect(res.data[2]).toEqual({
      id: course.ths, employeeId: w.employeeA, staffCode: 'T001', fullName: 'Người T001', status: 'WORKING',
      unit: { id: w.unitId, name: 'Đơn vị' }, department: { id: w.deptId, name: 'Khoa' },
      type: { id: w.type.CHUYEN_MON, code: 'CHUYEN_MON', name: 'Đào tạo chuyên môn' },
      className: 'Cao học Quản lý bệnh viện', startDate: '2022-09-01', endDate: '2024-06-30', schoolName: 'ĐH Y tế công cộng', cost: 45000000,
      dossierDate: '2022-07-15', completed: true, linkStatus: 'LINKED', levelName: 'Thạc sĩ',
      scope: null, costOther: null, note: null, positionName: null, professionalTitleName: null, employeeTypeName: 'VC',
    });
  });

  it('levelName: theo trường mức của chức năng đích; loại không liên kết hoặc chưa nhập mức → null', async () => {
    const byName = Object.fromEntries((await list('includeLeft=true')).data.map((r) => [r.className, r.levelName]));
    expect(byName).toMatchObject({
      'Cao học Quản lý bệnh viện': 'Thạc sĩ', 'Đại học Y từ xa': 'Đại học', 'Bồi dưỡng QLNN chuyên viên': 'QLNN ngạch chuyên viên',
      'Trung cấp lý luận chính trị': 'Trung cấp', 'Kỹ năng giao tiếp': null, '=Tiếng Anh B1': null,
    });
  });

  it('includeLeft=true thêm lớp của người nghỉ việc (total 6); includeLeft=0 như mặc định', async () => {
    expect((await list('includeLeft=true')).total).toBe(6);
    expect((await list('includeLeft=1')).total).toBe(6);
    expect((await list('includeLeft=0')).total).toBe(5);
  });

  it('lọc từng tham số', async () => {
    expect(await names(`typeItemId=${w.type.CHUYEN_MON}&sort=className`)).toEqual(['Cao học Quản lý bệnh viện', 'Đại học Y từ xa']);
    expect(await names(`unitId=${unit2}`)).toEqual(['Kỹ năng giao tiếp']);
    expect(await names(`unitId=${unit2}&includeLeft=true&sort=className`)).toEqual(['Kỹ năng giao tiếp', 'Trung cấp lý luận chính trị']);
    expect(await names(`departmentId=${dept2}&includeLeft=true&sort=className`)).toEqual(['Kỹ năng giao tiếp', 'Trung cấp lý luận chính trị']);
    expect(await names(`employeeId=${w.employeeB}&sort=className`)).toEqual(['=Tiếng Anh B1', 'Đại học Y từ xa']);
    expect(await names('completed=0')).toEqual(['Đại học Y từ xa']);
    expect(await names('completed=true&sort=className')).toHaveLength(4);
    expect(await names('linkStatus=LINKED&sort=className')).toEqual(['Bồi dưỡng QLNN chuyên viên', 'Cao học Quản lý bệnh viện']);
    expect(await names('linkStatus=NOT_COMPLETED')).toEqual(['Đại học Y từ xa']);
    expect(await names('linkStatus=NO_LINK&sort=className')).toEqual(['=Tiếng Anh B1', 'Kỹ năng giao tiếp']);
    expect(await names('startFrom=2023-01-01')).toEqual(['Đại học Y từ xa', 'Bồi dưỡng QLNN chuyên viên']);
    expect(await names('startTo=2022-09-01&sort=className')).toEqual(['Cao học Quản lý bệnh viện', 'Kỹ năng giao tiếp']);
    expect(await names('startFrom=2022-09-01&startTo=2022-09-01&sort=className')).toEqual(['Cao học Quản lý bệnh viện', 'Kỹ năng giao tiếp']);
    expect(await names(`typeItemId=${w.type.CHUNG_CHI_KHAC}&unitId=${w.unitId}`)).toEqual(['=Tiếng Anh B1']);
  });

  it('q không dấu: tên lớp, tên trường, họ tên, đúng Mã CBVC, nhiều từ phải khớp đủ', async () => {
    expect(await names('q=quan ly benh vien')).toEqual(['Cao học Quản lý bệnh viện']);
    expect(await names('q=Y TẾ CÔNG CỘNG')).toEqual(['Cao học Quản lý bệnh viện']);
    expect(await names('q=t002&sort=className')).toEqual(['=Tiếng Anh B1', 'Đại học Y từ xa']);
    expect(await names('q=nguoi t004')).toEqual(['Kỹ năng giao tiếp']);
    expect(await names('q=ky nang quan ly')).toEqual([]);
    expect(await names('q=%25')).toEqual([]);
  });

  it('sort: startDate tăng dần (trống cuối), staffCode, className; sort sai → 400', async () => {
    expect(await names('sort=startDate')).toEqual(['Cao học Quản lý bệnh viện', 'Kỹ năng giao tiếp', 'Bồi dưỡng QLNN chuyên viên', 'Đại học Y từ xa', '=Tiếng Anh B1']);
    const byCode = (await list('sort=staffCode')).data.map((r) => r.staffCode);
    expect(byCode).toEqual([...byCode].sort());
    expect(await names('sort=className')).toEqual(['=Tiếng Anh B1', 'Bồi dưỡng QLNN chuyên viên', 'Cao học Quản lý bệnh viện', 'Kỹ năng giao tiếp', 'Đại học Y từ xa']);
    const res = await user.agent.get('/api/training-courses?sort=name');
    expect(res.status).toBe(400);
    expect(res.body.error.details.sort).toBeDefined();
  });

  it('400 theo khóa khi tham số sai', async () => {
    const bad: [string, string][] = [
      ['typeItemId=abc', 'typeItemId'], ['unitId=0', 'unitId'], ['employeeId=-1', 'employeeId'], ['completed=2', 'completed'],
      ['linkStatus=XYZ', 'linkStatus'], ['startFrom=2022-13-01', 'startFrom'], ['startTo=hôm qua', 'startTo'],
      ['startFrom=2024-01-01&startTo=2023-01-01', 'startFrom'], ['includeLeft=maybe', 'includeLeft'],
    ];
    for (const [qs, key] of bad) {
      const res = await user.agent.get(`/api/training-courses?${qs}`);
      expect(res.status, qs).toBe(400);
      expect(Object.keys(res.body.error.details), qs).toContain(key);
    }
  });

  it('phân trang: pageSize ép tối đa 100; total giữ nguyên; trang vượt cuối vẫn có total', async () => {
    const p1 = await list('pageSize=2&page=1&sort=className');
    const p3 = await list('pageSize=2&page=3&sort=className');
    expect([p1.data.length, p1.total, p3.data.length, p3.total]).toEqual([2, 5, 1, 5]);
    expect(await list('pageSize=2&page=9')).toMatchObject({ data: [], total: 5, page: 9 });
    expect((await list('pageSize=500')).pageSize).toBe(100);
  });
});

describe('GET /api/training-courses: totalCost (DT-B11)', () => {
  it('tổng kinh phí theo cùng bộ lọc: bỏ qua lớp không có kinh phí, lớp đã xóa; không đổi theo trang', async () => {
    expect((await list()).totalCost).toBe(51000000);
    expect((await list('pageSize=1&page=2')).totalCost).toBe(51000000);
    expect((await list('pageSize=2&page=9')).totalCost).toBe(51000000);
    expect((await list(`typeItemId=${w.type.CHUYEN_MON}`)).totalCost).toBe(45000000);
    expect((await list(`employeeId=${w.employeeB}`)).totalCost).toBe(1000000);
    expect((await list('completed=0')).totalCost).toBe(0);
    expect((await list('q=khong-co-lop-nao')).totalCost).toBe(0);
    expect((await list('includeLeft=true')).totalCost).toBe(51000000);
  });
});

describe('GET /api/employees/:id/training-courses (DT-B07)', () => {
  it('lớp chưa xóa của nhân sự: ngày bắt đầu giảm dần, trống xuống cuối', async () => {
    const res = await user.agent.get(`/api/employees/${w.employeeB}/training-courses`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { className: string }) => c.className)).toEqual(['Đại học Y từ xa', '=Tiếng Anh B1']);
    const a = await user.agent.get(`/api/employees/${w.employeeA}/training-courses`);
    expect(a.body.data.map((c: { className: string }) => c.className)).toEqual(['Bồi dưỡng QLNN chuyên viên', 'Cao học Quản lý bệnh viện']);
  });

  it('người nghỉ việc vẫn xem được; id không tồn tại/không hợp lệ → 404/400; chưa đăng nhập → 401', async () => {
    expect((await user.agent.get(`/api/employees/${employeeLeft}/training-courses`)).body.data).toHaveLength(1);
    expect((await user.agent.get('/api/employees/999999/training-courses')).status).toBe(404);
    expect((await user.agent.get('/api/employees/abc/training-courses')).status).toBe(400);
    expect((await ctx.anonymous().get(`/api/employees/${w.employeeA}/training-courses`)).status).toBe(401);
  });
});

async function readExport(qs = '') {
  const res = await user.agent.get(`/api/training-courses/export${qs ? `?${qs}` : ''}`).buffer(true).parse((r, cb) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  const workbook = new ExcelJS.Workbook();
  if (res.status === 200) await workbook.xlsx.load(res.body as Buffer);
  return { res, sheet: workbook.worksheets[0], workbook };
}
const rowValues = (sheet: ExcelJS.Worksheet, n: number) => (sheet.getRow(n).values as unknown[]).slice(1);

describe('GET /api/training-courses/export (DT-B07)', () => {
  it('tên tệp, 1 sheet, đúng cột, dòng theo bộ lọc/sắp xếp và dòng tổng kinh phí cuối bảng', async () => {
    const { res, sheet, workbook } = await readExport('sort=staffCode&includeLeft=true');
    expect(res.headers['content-disposition']).toMatch(/dao-tao-boi-duong-\d{8}\.xlsx/);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Đào tạo bồi dưỡng']);
    expect(rowValues(sheet, 1)).toEqual([
      'STT', 'Mã CBVC', 'Họ tên', 'Đơn vị', 'Khoa/phòng', 'Loại hình', 'Tên lớp', 'Ngày bắt đầu', 'Ngày kết thúc',
      'Trường/nơi đào tạo', 'Mức', 'Kinh phí', 'Ngày hồ sơ', 'Hoàn thành', 'Liên kết hồ sơ',
      'Phạm vi', 'Kinh phí nguồn khác', 'Ghi chú', 'Chức vụ', 'Chức danh nghề nghiệp', 'Loại nhân viên',
    ]);
    expect(sheet.rowCount).toBe(1 + 6 + 1);
    expect(rowValues(sheet, 2).slice(0, 2)).toEqual([1, 'T001']);
    const first = Array.from({ length: 6 }, (_, i) => rowValues(sheet, i + 2)).find((r) => r[6] === 'Cao học Quản lý bệnh viện') as unknown[];
    expect(first).toEqual([
      expect.any(Number), 'T001', 'Người T001', 'Đơn vị', 'Khoa', 'Đào tạo chuyên môn', 'Cao học Quản lý bệnh viện', '01/09/2022', '30/06/2024',
      'ĐH Y tế công cộng', 'Thạc sĩ', 45000000, '15/07/2022', 'Có', 'Đã liên kết hồ sơ',
      undefined, undefined, undefined, undefined, undefined, 'VC',
    ]);
    const last = rowValues(sheet, 8);
    expect(last[6]).toBe('Tổng kinh phí');
    expect(last[11]).toBe(45000000 + 5000000 + 1000000);
  });

  it('bộ lọc áp dụng như danh sách; chống chèn công thức; không có lớp → chỉ tiêu đề + dòng tổng 0', async () => {
    const { sheet } = await readExport(`employeeId=${w.employeeB}&sort=className`);
    expect(sheet.rowCount).toBe(4);
    expect(rowValues(sheet, 2)[6]).toBe("'=Tiếng Anh B1");
    expect(rowValues(sheet, 4)[11]).toBe(1000000);
    const empty = await readExport('q=khong-co-lop-nao');
    expect(empty.sheet.rowCount).toBe(2);
    expect(rowValues(empty.sheet, 2)[11]).toBe(0);
  });

  it('400 khi tham số sai và khi vượt 20.000 dòng (đúng 20.000 vẫn xuất được)', async () => {
    expect((await user.agent.get('/api/training-courses/export?sort=zzz')).status).toBe(400);
    const fill = (count: number) => sql`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
      INSERT INTO training_courses (employee_id, type_item_id, class_name, search_text)
      SELECT ${w.employeeA}, ${w.type.CHUNG_CHI_KHAC}, 'Lớp ' || i, 'lop' FROM n`.execute(getDb());
    await fill(20000 - 5);
    expect((await readExport()).res.status).toBe(200);
    await fill(1);
    const over = await readExport();
    expect(over.res.status).toBe(400);
    expect(over.res.body.toString()).toContain('20000');
  });
});
