import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { todayVN } from '../src/lib/age';
import { createTestContext, TestContext } from './helpers';
import { getWorkbook, rowValues, setupReportWorld, type ReportWorld } from './training-reports-helpers';

let ctx: TestContext;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let world: ReportWorld;
let nld: number;
const thisYear = Number(todayVN().slice(0, 4));

const classes = async (qs = 'year=2026') => {
  const res = await user.agent.get(`/api/training-reports/classes?${qs}`);
  expect(res.status, res.text).toBe(200);
  return res.body as { year: number; rows: Record<string, unknown>[]; totals: Record<string, number> };
};

beforeAll(async () => {
  ctx = await createTestContext();
  user = await ctx.loginAs('USER');
  world = await setupReportWorld(await ctx.loginAs('ADMIN'));
  nld = await world.person('N003', { employee_type_id: world.id.nld });
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('EX-US5 GET /api/training-reports/classes', () => {
  it('401 khi chưa đăng nhập; 400 khi tham số sai', async () => {
    expect((await ctx.anonymous().get('/api/training-reports/classes?year=2026')).status).toBe(401);
    for (const bad of ['year=1999', 'year=x', 'typeItemId=0', 'typeItemId=abc']) {
      expect((await user.agent.get(`/api/training-reports/classes?${bad}`)).status, bad).toBe(400);
    }
  });

  it('năm không có lớp → danh sách rỗng, tổng 0', async () => {
    expect(await classes('year=2024')).toEqual({
      year: 2024, rows: [], totals: { vcql: 0, vcqh: 0, vc: 0, nld: 0, total: 0, turns: 0, costVc: 0 },
    });
  });

  it('mẫu: quản lý + viên chức thường + người lao động cùng lớp → vcql 1, vc 1, nld 1, tổng 3; kinh phí chỉ của viên chức', async () => {
    const { w, course } = world;
    const base = { class_name: 'Lớp mẫu', school_name: 'Trường X', end_date: '2026-03-20' };
    await course(w.employeeA, { ...base, cost: 45_000_000 });
    await course(w.employeeB, { ...base, cost: 10_000_000 });
    await course(nld, { ...base, cost: 7_000_000 });
    const res = await classes();
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({
      className: 'Lớp mẫu', startDate: '2026-03-01', endDate: '2026-03-20', schoolName: 'Trường X',
      vcql: 1, vcqh: 0, vc: 1, nld: 1, total: 3, turns: 3, costVc: 55_000_000,
    });
    expect(res.totals).toMatchObject({ vcql: 1, vc: 1, nld: 1, total: 3, costVc: 55_000_000 });
  });

  it('người đã tính ở Quản lý thì không tính lại ở Quy hoạch; người không quản lý thuộc quy hoạch tính ở VCQH', async () => {
    const { w, id, course } = world;
    const plan = (employeeId: number, slot: number) => getDb().insertInto('planning_entries').values({
      employee_id: employeeId, slot, position_id: id.truongKhoa, department_id: w.deptId, term_start_year: thisYear - 2, term_end_year: thisYear + 2,
    } as never).execute();
    await plan(w.employeeA, 1);
    await plan(w.employeeB, 1);
    const base = { class_name: 'Lớp quy hoạch', start_date: '2026-04-01' };
    await course(w.employeeA, base);
    await course(w.employeeB, base);
    const row = (await classes()).rows.find((r) => r.className === 'Lớp quy hoạch');
    expect(row).toMatchObject({ vcql: 1, vcqh: 1, vc: 0, nld: 0, total: 2, turns: 2 });
  });

  it('người lao động có chức vụ tính ở cả VCQL và NLĐ (như Excel): tổng vượt số lượt, `turns` là số lượt thực', async () => {
    const { id, person, course } = world;
    const boss = await person('N004', { employee_type_id: id.nld, position_id: id.truongKhoa });
    await course(boss, { class_name: 'Lớp NLĐ quản lý', start_date: '2026-05-01' });
    const row = (await classes()).rows.find((r) => r.className === 'Lớp NLĐ quản lý');
    expect(row).toMatchObject({ vcql: 1, nld: 1, total: 2, turns: 1, costVc: 0 });
  });

  it('gom lớp không phân biệt hoa/thường và khoảng trắng thừa, bất kể loại hình; khác ngày bắt đầu → dòng riêng', async () => {
    const { w, course } = world;
    await course(w.employeeA, { class_name: 'Khóa Gom Lớp', start_date: '2026-06-01' });
    await course(w.employeeB, { class_name: '  khóa   gom lớp ', start_date: '2026-06-01', type_item_id: w.type.CHUNG_CHI_QUAN_LY });
    await course(w.employeeB, { class_name: 'Khóa Gom Lớp', start_date: '2026-06-02' });
    const rows = (await classes()).rows.filter((r) => String(r.className).toLowerCase().includes('gom'));
    expect(rows.map((r) => [r.startDate, r.turns])).toEqual([['2026-06-01', 2], ['2026-06-02', 1]]);
    expect(rows[0].className).toBe('Khóa Gom Lớp');
  });

  it('lọc theo loại hình và từ khóa tên lớp (không dấu); lớp xóa mềm, người đã nghỉ', async () => {
    const { w, person, course } = world;
    const left = await person('N005', { status: 'LEFT', left_date: '2026-01-01' });
    await course(left, { class_name: 'Lớp người nghỉ', type_item_id: w.type.CHUYEN_MON, link_data: JSON.stringify({ loai_bang: w.item.THS }), start_date: '2026-07-01' });
    await course(w.employeeA, { class_name: 'Lớp đã xóa', start_date: '2026-07-01', deleted_at: new Date().toISOString() });
    const byType = await classes(`year=2026&typeItemId=${w.type.CHUYEN_MON}`);
    expect(byType.rows.map((r) => r.className)).toEqual(['Lớp người nghỉ']);
    expect(byType.rows[0].typeName).toBe('Đào tạo chuyên môn');
    expect((await classes('year=2026&q=nguoi nghi')).rows.map((r) => r.className)).toEqual(['Lớp người nghỉ']);
    expect((await classes('year=2026&q=da xoa')).rows).toEqual([]);
  });
});

describe('EX-US5 GET /api/training-reports/classes/export', () => {
  it('thong-ke-theo-lop-2026.xlsx: bảng, dòng tổng cộng, chú thích GA8 ở sheet Điều kiện', async () => {
    const { status, workbook, disposition } = await getWorkbook(user.agent, '/api/training-reports/classes/export?year=2026');
    expect(status).toBe(200);
    expect(disposition).toContain('thong-ke-theo-lop-2026.xlsx');
    const sheet = workbook.getWorksheet('Thống kê theo lớp') as import('exceljs').Worksheet;
    const header = rowValues(sheet, 1);
    expect(header.slice(5, 12)).toEqual(['VCQL', 'VCQH', 'VC', 'NLĐ', 'Tổng', 'Số lượt', 'Kinh phí NSNN viên chức (đồng)']);
    const sample = Array.from({ length: sheet.rowCount }, (_, i) => rowValues(sheet, i + 1)).find((r) => r[1] === 'Lớp mẫu');
    // Người B đã vào quy hoạch ở test trước nên lớp mẫu: VCQL 1, VCQH 1, VC 0, NLĐ 1.
    expect(sample?.slice(3, 12)).toEqual(['01/03/2026 - 20/03/2026', 'Chứng chỉ khác', 1, 1, 0, 1, 3, 3, 55_000_000]);
    const totalRow = Array.from({ length: sheet.rowCount }, (_, i) => rowValues(sheet, i + 1)).find((r) => r[1] === 'Tổng cộng');
    expect(totalRow).toBeDefined();
    const cond = workbook.getWorksheet('Điều kiện') as import('exceljs').Worksheet;
    expect(Array.from({ length: cond.rowCount }, (_, i) => rowValues(cond, i + 1).join('|')).join('\n')).toContain('tuổi tính đến 31/12/2026');
    expect((await user.agent.get('/api/training-reports/classes/export?year=1999')).status).toBe(400);
  });

  it('năm không có lớp → tệp chỉ có tiêu đề và dòng tổng 0', async () => {
    const { status, workbook } = await getWorkbook(user.agent, '/api/training-reports/classes/export?year=2024');
    expect(status).toBe(200);
    const sheet = workbook.getWorksheet('Thống kê theo lớp') as import('exceljs').Worksheet;
    expect(rowValues(sheet, 2).slice(1, 2)).toEqual(['Tổng cộng']);
  });
});
