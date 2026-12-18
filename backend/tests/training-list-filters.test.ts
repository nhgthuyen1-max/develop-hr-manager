import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { todayVN } from '../src/lib/age';
import { createTestContext, TestContext } from './helpers';
import { setupTrainingWorld, TrainingWorld } from './training-helpers';

let ctx: TestContext;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let w: TrainingWorld;
const thisYear = Number(todayVN().slice(0, 4));
const emp: Record<string, number> = {};
const lookup: Record<string, number> = {};

const names = async (qs: string): Promise<string[]> => {
  const res = await user.agent.get(`/api/training-courses?includeLeft=true&sort=className&${qs}`);
  expect(res.status, res.text).toBe(200);
  return res.body.data.map((r: { className: string }) => r.className);
};
const page = async (qs: string) => (await user.agent.get(`/api/training-courses?includeLeft=true&${qs}`)).body as { total: number; totalCost: number };

const course = async (className: string, employeeId: number, over: Record<string, unknown> = {}) => {
  const res = await user.agent.post('/api/training-courses').send({
    employeeId, typeItemId: w.type.CHUNG_CHI_KHAC, className, startDate: '2026-03-01', ...over,
  });
  expect(res.status, res.text).toBe(201);
};

beforeAll(async () => {
  ctx = await createTestContext();
  const admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  w = await setupTrainingWorld(admin);
  const db = getDb();
  const item = async (type: string, code: string, name: string) =>
    (lookup[code] = (await db.insertInto('lookup_items').values({ type, code, name, search_text: name.toLowerCase() }).returning('id').executeTakeFirstOrThrow()).id);
  await item('PROFESSIONAL_TITLE', 'BSC', 'Bác sĩ chính');
  await item('PROFESSIONAL_TITLE', 'DD4', 'Điều dưỡng hạng IV');
  await item('EMPLOYEE_TYPE', 'NLD', 'Hợp đồng lao động');
  await item('POSITION', 'TK', 'Trưởng khoa');
  const person = async (code: string, extra: Record<string, unknown>) => (await db.insertInto('employees').values({
    full_name: `Người ${code}`, staff_code: code, search_text: code.toLowerCase(), gender: 'FEMALE', date_of_birth: '1990-01-01',
    unit_id: w.unitId, department_id: w.deptId, employee_type_id: (await db.selectFrom('employees').select('employee_type_id').where('id', '=', w.employeeA).executeTakeFirstOrThrow()).employee_type_id,
    ...extra,
  }).returning('id').executeTakeFirstOrThrow()).id;
  await db.updateTable('employees').set({ professional_title_id: lookup.BSC, position_id: lookup.TK }).where('id', '=', w.employeeA).execute();
  await db.updateTable('employees').set({ professional_title_id: lookup.DD4 }).where('id', '=', w.employeeB).execute();
  emp.nld = await person('X003', { employee_type_id: lookup.NLD });
  emp.left = await person('X004', { status: 'LEFT' });

  await course('A trong nước 2026', w.employeeA, { scope: 'DOMESTIC', cost: 10_000_000, costOther: 5_000_000, note: 'Ghi chú A' });
  await course('B nước ngoài 2026', w.employeeB, { scope: 'FOREIGN', foreignContent: 'NGOAI_NGU', cost: 2_000_000 });
  await course('C chưa phạm vi 2025', w.employeeA, { startDate: '2025-12-31', cost: 1_000_000 });
  await course('D NLĐ 2027', emp.nld, { startDate: '2027-01-01', scope: 'DOMESTIC', costOther: 20_000_000 });
  await course('E người nghỉ 2026', emp.left, { scope: 'DOMESTIC' });
  await course('F không ngày', w.employeeB, { startDate: null });

  // Quy hoạch: A còn hiệu lực (kết thúc = năm nay), B đã hết (năm nay − 1), NLĐ có mục đã xóa mềm.
  const entry = (employeeId: number, slot: number, end: number, deleted: string | null = null) => db.insertInto('planning_entries').values({
    employee_id: employeeId, slot, position_id: lookup.TK, department_id: w.deptId, term_start_year: end - 4, term_end_year: end, deleted_at: deleted,
  }).execute();
  await entry(w.employeeA, 1, thisYear);
  await entry(w.employeeB, 1, thisYear - 1);
  await entry(emp.nld, 1, thisYear + 3, '2025-01-01T00:00:00.000Z');
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('EX-US4 bộ lọc mới của GET /api/training-courses', () => {
  it('professionalTitleId, employeeTypeId lọc theo hồ sơ hiện tại; đổi hồ sơ thì kết quả đổi theo', async () => {
    expect(await names(`professionalTitleId=${lookup.BSC}`)).toEqual(['A trong nước 2026', 'C chưa phạm vi 2025']);
    expect(await names(`professionalTitleId=${lookup.DD4}`)).toEqual(['B nước ngoài 2026', 'F không ngày']);
    expect(await names(`employeeTypeId=${lookup.NLD}`)).toEqual(['D NLĐ 2027']);
    await getDb().updateTable('employees').set({ professional_title_id: lookup.DD4 }).where('id', '=', w.employeeA).execute();
    expect(await names(`professionalTitleId=${lookup.BSC}`)).toEqual([]);
    await getDb().updateTable('employees').set({ professional_title_id: lookup.BSC }).where('id', '=', w.employeeA).execute();
  });

  it('costMin so với kinh phí NSNN + nguồn khác (biên bằng nhau tính)', async () => {
    expect(await names('costMin=15000000')).toEqual(['A trong nước 2026', 'D NLĐ 2027']);
    expect(await names('costMin=15000001')).toEqual(['D NLĐ 2027']);
    expect(await names('costMin=0')).toHaveLength(6);
  });

  it('planned=1|0 theo quy hoạch còn hiệu lực (term_end_year ≥ năm nay), bỏ mục đã xóa', async () => {
    expect(await names('planned=1')).toEqual(['A trong nước 2026', 'C chưa phạm vi 2025']);
    expect(await names('planned=0')).toEqual(['B nước ngoài 2026', 'D NLĐ 2027', 'E người nghỉ 2026', 'F không ngày']);
    expect(await names('planned=true')).toEqual(await names('planned=1'));
  });

  it('scope và year (năm của ngày bắt đầu; lớp không ngày không khớp năm nào)', async () => {
    expect(await names('scope=DOMESTIC')).toEqual(['A trong nước 2026', 'D NLĐ 2027', 'E người nghỉ 2026']);
    expect(await names('scope=FOREIGN')).toEqual(['B nước ngoài 2026']);
    expect(await names('year=2026')).toEqual(['A trong nước 2026', 'B nước ngoài 2026', 'E người nghỉ 2026']);
    expect(await names('year=2025')).toEqual(['C chưa phạm vi 2025']);
    expect(await names('year=2024')).toEqual([]);
  });

  it('kết hợp bằng AND với nhau và với bộ lọc cũ; total và totalCost đúng theo bộ lọc', async () => {
    expect(await names(`year=2026&scope=DOMESTIC&planned=1&professionalTitleId=${lookup.BSC}`)).toEqual(['A trong nước 2026']);
    expect(await page('year=2026')).toMatchObject({ total: 3, totalCost: 12_000_000 });
    expect(await page('scope=DOMESTIC&costMin=1')).toMatchObject({ total: 2, totalCost: 10_000_000 });
    expect(await page(`planned=0&employeeTypeId=${lookup.NLD}`)).toMatchObject({ total: 1, totalCost: 0 });
    const working = await user.agent.get('/api/training-courses?year=2026&sort=className');
    expect(working.body.data.map((r: { className: string }) => r.className)).toEqual(['A trong nước 2026', 'B nước ngoài 2026']);
  });

  it('dòng danh sách có scope, costOther, note và chức vụ/CDNN/loại NV hiện tại', async () => {
    const res = await user.agent.get('/api/training-courses?q=A trong nuoc');
    expect(res.body.data[0]).toMatchObject({
      scope: 'DOMESTIC', costOther: 5_000_000, note: 'Ghi chú A', positionName: 'Trưởng khoa', professionalTitleName: 'Bác sĩ chính', employeeTypeName: 'VC',
    });
  });

  it('400 khi tham số sai', async () => {
    for (const bad of ['professionalTitleId=0', 'professionalTitleId=x', 'employeeTypeId=-1', 'costMin=-1', 'costMin=1.5', 'costMin=abc',
      'planned=maybe', 'scope=ABROAD', 'year=1999', 'year=2101', 'year=2026.5', 'year=abc']) {
      expect((await user.agent.get(`/api/training-courses?${bad}`)).status, bad).toBe(400);
      expect((await user.agent.get(`/api/training-courses/export?${bad}`)).status, `export ${bad}`).toBe(400);
    }
  });

  it('xuất Excel: bộ lọc mới áp dụng; thêm cột Phạm vi, Kinh phí nguồn khác, Ghi chú, Chức vụ, Chức danh, Loại NV; tổng kinh phí nguồn khác', async () => {
    const res = await user.agent.get('/api/training-courses/export?year=2026&scope=DOMESTIC&planned=1').buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as Buffer);
    const sheet = workbook.worksheets[0];
    const header = (sheet.getRow(1).values as string[]).slice(1);
    const row = (sheet.getRow(2).values as unknown[]).slice(1);
    const at = (name: string) => row[header.indexOf(name)];
    expect(sheet.rowCount).toBe(3);
    expect([at('Tên lớp'), at('Phạm vi'), at('Kinh phí nguồn khác'), at('Ghi chú'), at('Chức vụ'), at('Chức danh nghề nghiệp'), at('Loại nhân viên')])
      .toEqual(['A trong nước 2026', 'Trong nước', 5_000_000, 'Ghi chú A', 'Trưởng khoa', 'Bác sĩ chính', 'VC']);
    const total = (sheet.getRow(3).values as unknown[]).slice(1);
    expect([total[header.indexOf('Kinh phí')], total[header.indexOf('Kinh phí nguồn khác')]]).toEqual([10_000_000, 5_000_000]);
  });
});
