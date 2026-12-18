import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { todayVN } from '../src/lib/age';
import { REASON, WARNING } from '../src/modules/training-reports/facts';
import { createTestContext, TestContext } from './helpers';
import { getWorkbook, rowValues, setupReportWorld, type ReportWorld } from './training-reports-helpers';

let ctx: TestContext;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let world: ReportWorld;
const thisYear = Number(todayVN().slice(0, 4));

const check = async (year = 2026) => (await user.agent.get(`/api/training-reports/check?year=${year}`)).body;

beforeAll(async () => {
  ctx = await createTestContext();
  user = await ctx.loginAs('USER');
  world = await setupReportWorld(await ctx.loginAs('ADMIN'));
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('EX-US7 GET /api/training-reports/check', () => {
  it('401 khi chưa đăng nhập; 400 khi năm sai', async () => {
    expect((await ctx.anonymous().get('/api/training-reports/check?year=2026')).status).toBe(401);
    for (const bad of ['year=1999', 'year=2101', 'year=abc', 'year=2026.5']) {
      expect((await user.agent.get(`/api/training-reports/check?${bad}`)).status, bad).toBe(400);
      expect((await user.agent.get(`/api/training-reports/check/export?${bad}`)).status, bad).toBe(400);
    }
  });

  it('năm không có lượt → 200, không thiếu gì', async () => {
    expect(await check(2024)).toMatchObject({ year: 2024, blocking: [], warnings: [], byReason: {}, configIncomplete: false, configReasons: [] });
  });

  it('đủ dữ liệu → blocking rỗng; thiếu → lượt kèm lý do, đếm theo lý do', async () => {
    const { w, person, course } = world;
    await course(w.employeeA, { class_name: 'Đủ dữ liệu' });
    expect((await check()).blocking).toEqual([]);
    const lack = await person('K001', { ethnicity_id: null, professional_title_id: world.id.dd4 });
    const bad = await course(lack, { class_name: 'Thiếu dân tộc, phạm vi', scope: null });
    const res = await check();
    expect(res.blocking).toEqual([{
      courseId: bad, staffCode: 'K001', fullName: 'Người K001', departmentName: 'Khoa', className: 'Thiếu dân tộc, phạm vi', startDate: '2026-03-01',
      reasons: [REASON.scope, REASON.ethnicity],
    }]);
    expect(res.byReason).toMatchObject({ [REASON.scope]: 1, [REASON.ethnicity]: 1 });
  });

  it('sửa hồ sơ nhân sự (thêm dân tộc) → lý do biến mất ở lần gọi sau', async () => {
    await getDb().updateTable('employees').set({ ethnicity_id: world.id.kinh }).where('staff_code', '=', 'K001').execute();
    const res = await check();
    expect(res.blocking[0].reasons).toEqual([REASON.scope]);
    expect(res.byReason[REASON.ethnicity]).toBeUndefined();
  });

  it('cảnh báo: kinh phí cả hai nguồn trống; lớp tạo trong năm chưa có ngày bắt đầu', async () => {
    const { w, course } = world;
    const noCost = await course(w.employeeB, { class_name: 'Không kinh phí', cost: null });
    const undated = await course(w.employeeB, { class_name: 'Không ngày', start_date: null });
    const res = await check();
    expect(res.warnings.find((r: { courseId: number }) => r.courseId === noCost).reasons).toEqual([WARNING.noCost]);
    expect(res.blocking.map((r: { courseId: number }) => r.courseId)).not.toContain(noCost);
    expect(await check(thisYear).then((r) => r.warnings.find((x: { courseId: number }) => x.courseId === undated))).toMatchObject({ startDate: null, reasons: [WARNING.noStartDate] });
    expect((await check(thisYear - 1)).warnings.map((r: { courseId: number }) => r.courseId)).not.toContain(undated);
    expect(res.byReason[WARNING.noCost]).toBe(1);
  });

  it('lớp đã xóa mềm không được kiểm tra', async () => {
    const { w, course } = world;
    const gone = await course(w.employeeB, { scope: null, deleted_at: new Date().toISOString() });
    expect((await check()).blocking.map((r: { courseId: number }) => r.courseId)).not.toContain(gone);
  });
});

describe('EX-US7 GET /api/training-reports/check/export', () => {
  it('tệp đúng tên, có Mã CBVC mỗi dòng, sheet Điều kiện, ô bắt đầu bằng = ghi dạng văn bản an toàn', async () => {
    const { w, course } = world;
    await course(w.employeeB, { class_name: '=HYPERLINK("x")', scope: null });
    const { status, workbook, disposition } = await getWorkbook(user.agent, '/api/training-reports/check/export?year=2026');
    expect(status).toBe(200);
    expect(disposition).toContain('kiem-tra-du-lieu-dao-tao-2026.xlsx');
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Thiếu dữ liệu', 'Cảnh báo', 'Điều kiện']);
    const missing = workbook.getWorksheet('Thiếu dữ liệu') as import('exceljs').Worksheet;
    const header = rowValues(missing, 1);
    expect(header).toContain('Mã CBVC');
    const rows = Array.from({ length: missing.rowCount - 1 }, (_, i) => rowValues(missing, i + 2));
    for (const r of rows) expect(r[header.indexOf('Mã CBVC')]).toMatch(/^(T00\d|K001)$/);
    const injected = rows.find((r) => String(r[header.indexOf('Tên lớp')]).includes('HYPERLINK'));
    expect(String(injected?.[header.indexOf('Tên lớp')]).startsWith("'=")).toBe(true);
    expect(injected?.[header.indexOf('Thông tin cần bổ sung')]).toBe(REASON.scope);
    const cond = workbook.getWorksheet('Điều kiện') as import('exceljs').Worksheet;
    const text = Array.from({ length: cond.rowCount }, (_, i) => rowValues(cond, i + 1).join('|')).join('\n');
    expect(text).toContain('Năm báo cáo|2026');
    const fullName = (await getDb().selectFrom('users').select('full_name').where('id', '=', user.userId).executeTakeFirstOrThrow()).full_name;
    expect(fullName.length).toBeGreaterThan(0);
    expect(text).toContain(`Người xuất|${fullName}`);
    expect(text).toContain('Thông tin nhân sự theo hồ sơ tại ngày xuất');
    expect(text).toContain('tuổi tính đến 31/12/2026');
  });
});
