import type { Worksheet } from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';
import { getWorkbook, rowValues, setupReportWorld, type ReportWorld } from './training-reports-helpers';

let ctx: TestContext;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let world: ReportWorld;
let nld: number;

const get = async (path: string) => {
  const res = await user.agent.get(`/api/training-reports/lists/${path}`);
  expect(res.status, res.text).toBe(200);
  return res.body;
};
const setTotals = async (totalDoctors: number | null, totalNurses: number | null) => {
  const row = await getDb().selectFrom('training_report_config').select('data').where('id', '=', 1).executeTakeFirstOrThrow();
  await getDb().updateTable('training_report_config').set({ data: JSON.stringify({ ...JSON.parse(row.data), totalDoctors, totalNurses }) }).where('id', '=', 1).execute();
};
const allRows = (sheet: Worksheet): unknown[][] => Array.from({ length: sheet.rowCount }, (_, i) => rowValues(sheet, i + 1));

beforeAll(async () => {
  ctx = await createTestContext();
  user = await ctx.loginAs('USER');
  world = await setupReportWorld(await ctx.loginAs('ADMIN'));
  const { w, id, person, course } = world;
  nld = await person('N003', { employee_type_id: id.nld });
  // Bồi dưỡng: bác sĩ A học 3 lớp, điều dưỡng B 1 lớp, NLĐ 1 lớp; lớp năm khác không vào.
  await course(w.employeeA, { class_name: 'BD A1', cost: 1_000_000 });
  await course(w.employeeA, { class_name: 'BD A2', start_date: '2026-04-01', type_item_id: w.type.LY_LUAN_CHINH_TRI, cost: null });
  await course(w.employeeA, { class_name: 'BD A3', start_date: '2026-05-01', cost: 0 });
  await course(w.employeeB, { class_name: 'BD B1', start_date: '2026-02-01' });
  await course(nld, { class_name: 'BD NLĐ', start_date: '2026-06-01' });
  await course(w.employeeB, { class_name: 'BD 2025', start_date: '2025-06-01' });
  // Đào tạo chuyên môn: ThS trong nước, Đại học nước ngoài, Trung cấp, thiếu loại bằng.
  const dt = (name: string, bang: number | null, over: Record<string, unknown> = {}) => course(w.employeeA, {
    class_name: name, type_item_id: w.type.CHUYEN_MON, link_data: JSON.stringify(bang === null ? {} : { loai_bang: bang }), school_name: `Trường ${name}`, ...over,
  });
  await dt('CM ThS', w.item.THS, { start_date: '2026-01-10' });
  await dt('CM ĐH nước ngoài', w.item.DAIHOC, { start_date: '2026-01-20', scope: 'FOREIGN' });
  await dt('CM Trung cấp', id.trungCapBang, { start_date: '2026-01-30' });
  await dt('CM không bằng', null, { start_date: '2026-02-10' });
  await dt('CM TS', id.tienSi, { start_date: '2026-02-20' });
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('EX-US6 danh sách bồi dưỡng', () => {
  it('401 khi chưa đăng nhập; 400 khi năm sai', async () => {
    for (const path of ['boi-duong', 'boi-duong/export', 'chuyen-mon', 'chuyen-mon/export']) {
      expect((await ctx.anonymous().get(`/api/training-reports/lists/${path}?year=2026`)).status, path).toBe(401);
      expect((await user.agent.get(`/api/training-reports/lists/${path}?year=1999`)).status, path).toBe(400);
    }
  });

  it('lượt không thuộc Đào tạo của đúng năm (kể cả người lao động), STT liên tục theo ngày bắt đầu, chức vụ/chức danh theo hồ sơ', async () => {
    const list = await get('boi-duong?year=2026');
    expect(list.rows.map((r: { className: string }) => r.className)).toEqual(['BD B1', 'BD A1', 'BD A2', 'BD A3', 'BD NLĐ']);
    expect(list.rows.map((r: { stt: number }) => r.stt)).toEqual([1, 2, 3, 4, 5]);
    expect(list.rows[0]).toMatchObject({ staffCode: 'T002', titleOrPosition: 'Điều dưỡng hạng IV', typeName: 'Chứng chỉ khác', scope: 'DOMESTIC', cost: 1_000_000 });
    expect(list.rows[1]).toMatchObject({ staffCode: 'T001', titleOrPosition: 'Trưởng khoa', professionalTitleName: 'Bác sĩ chính', departmentName: 'Khoa' });
    expect(list.rows[2].cost).toBeNull();
    expect(list.rows[3].cost).toBe(0);
    expect(list.rows[4].staffCode).toBe('N003');
  });

  it('số bác sĩ/điều dưỡng là số người khác nhau (1 bác sĩ học 3 lớp → 1); chưa nhập mẫu số → không có tỷ lệ', async () => {
    const list = await get('boi-duong?year=2026');
    expect(list).toMatchObject({ doctorCount: 1, nurseCount: 1, totalDoctors: null, totalNurses: null, doctorPercent: null, nursePercent: null });
  });

  it('mẫu số nhập tay ở cấu hình: có tỷ lệ làm tròn 2 chữ số; mẫu số 0 → không có tỷ lệ', async () => {
    await setTotals(4, 3);
    expect(await get('boi-duong?year=2026')).toMatchObject({ totalDoctors: 4, totalNurses: 3, doctorPercent: 25, nursePercent: 33.33 });
    await setTotals(0, null);
    expect(await get('boi-duong?year=2026')).toMatchObject({ totalDoctors: 0, doctorPercent: null, nursePercent: null });
    await setTotals(null, null);
  });

  it('năm không có lượt → rỗng, 0 người', async () => {
    expect(await get('boi-duong?year=2024')).toMatchObject({ rows: [], doctorCount: 0, nurseCount: 0, doctorPercent: null });
  });

  it('xuất: tiêu đề năm, cột đúng mẫu, dòng Bác sĩ/Điều dưỡng — có mẫu số thì kèm tỷ lệ, chưa có thì không', async () => {
    const read = async () => {
      const { status, workbook, disposition } = await getWorkbook(user.agent, '/api/training-reports/lists/boi-duong/export?year=2026');
      expect(status).toBe(200);
      expect(disposition).toContain('danh-sach-boi-duong-2026.xlsx');
      return workbook;
    };
    let workbook = await read();
    const sheet = workbook.getWorksheet('Danh sách bồi dưỡng') as Worksheet;
    const rows = allRows(sheet);
    expect(String(rows[0][0])).toContain('ĐƯỢC CỬ THAM GIA BỒI DƯỠNG NĂM 2026');
    expect(String(rows[1][0])).toContain('tuổi tính đến 31/12/2026');
    const headerIndex = rows.findIndex((r) => r[0] === 'STT');
    expect(rows[headerIndex].slice(0, 9)).toEqual(['STT', 'HỌ VÀ TÊN', 'KHOA PHÒNG', 'CHỨC DANH/ CHỨC VỤ', 'TÊN LỚP', 'NGÀY BẮT ĐẦU', 'NGÀY KẾT THÚC', 'TÊN TRƯỜNG', 'KINH PHÍ']);
    expect(rows[headerIndex + 1].slice(0, 6)).toEqual([1, 'Người T002', 'Khoa', 'Điều dưỡng hạng IV', 'BD B1', '01/02/2026']);
    const lines = rows.map((r) => String(r[0]));
    expect(lines).toContain('   - Số lượng Bác sĩ đã cử tham gia đào tạo, bồi dưỡng nâng cao chuyên môn, nghiệp vụ: 1 Bác sĩ');
    expect(lines).toContain('   - Số lượng Điều dưỡng đã cử tham gia đào tạo, bồi dưỡng nâng cao chuyên môn, nghiệp vụ: 1 Điều dưỡng');
    await setTotals(4, 3);
    workbook = await read();
    const lines2 = allRows(workbook.getWorksheet('Danh sách bồi dưỡng') as Worksheet).map((r) => String(r[0]));
    expect(lines2).toContain('   - Số lượng Bác sĩ đã cử tham gia đào tạo, bồi dưỡng nâng cao chuyên môn, nghiệp vụ: 1/4 Bác sĩ, đạt 25%');
    expect(lines2).toContain('   - Số lượng Điều dưỡng đã cử tham gia đào tạo, bồi dưỡng nâng cao chuyên môn, nghiệp vụ: 1/3 Điều dưỡng, đạt 33.33%');
    await setTotals(null, null);
  });
});

describe('EX-US6 danh sách đào tạo chuyên môn', () => {
  it('chỉ lượt nhóm Đào tạo; cột trình độ theo bậc loại bằng (TS/ThS → sau đại học, Đại học, còn lại → khác) và phạm vi', async () => {
    const list = await get('chuyen-mon?year=2026');
    expect(list.rows.map((r: { className: string; degreeColumn: string; scope: string }) => [r.className, r.degreeColumn, r.scope])).toEqual([
      ['CM ThS', 'SAU_DAI_HOC', 'DOMESTIC'], ['CM ĐH nước ngoài', 'DAI_HOC', 'FOREIGN'], ['CM Trung cấp', 'KHAC', 'DOMESTIC'],
      ['CM không bằng', 'KHAC', 'DOMESTIC'], ['CM TS', 'SAU_DAI_HOC', 'DOMESTIC'],
    ]);
    expect(list.rows.map((r: { stt: number }) => r.stt)).toEqual([1, 2, 3, 4, 5]);
    expect(await get('chuyen-mon?year=2025')).toEqual({ year: 2025, rows: [] });
  });

  it('xuất: tiêu đề mẫu, tên lớp vào đúng một cột trình độ, trường vào cột trong/ngoài nước', async () => {
    const { status, workbook, disposition } = await getWorkbook(user.agent, '/api/training-reports/lists/chuyen-mon/export?year=2026');
    expect(status).toBe(200);
    expect(disposition).toContain('danh-sach-dao-tao-chuyen-mon-2026.xlsx');
    const rows = allRows(workbook.getWorksheet('Danh sách đào tạo') as Worksheet);
    expect(String(rows[0][0])).toContain('ĐÀO TẠO NÂNG CAO TRÌNH ĐỘ CHUYÊN MÔN NĂM 2026');
    const h = rows.findIndex((r) => r[0] === 'STT');
    expect(rows[h].slice(4, 5)).toEqual(['TÊN LỚP']);
    expect(rows[h + 1].slice(4, 7)).toEqual(['ĐẠI HỌC', 'SAU ĐẠI HỌC', 'KHÁC']);
    expect(rows[h + 1].slice(9, 11)).toEqual(['TRONG NƯỚC', 'NGOÀI NƯỚC']);
    const body = rows.slice(h + 2);
    const sdh = body.find((r) => r[1] === 'Người T001' && r[5] === 'CM ThS');
    expect(sdh?.slice(4, 7)).toEqual([undefined, 'CM ThS', undefined]);
    expect(sdh?.[9]).toBe('Trường CM ThS');
    const foreign = body.find((r) => r[4] === 'CM ĐH nước ngoài');
    expect(foreign?.[10]).toBe('Trường CM ĐH nước ngoài');
    expect(foreign?.[9]).toBeUndefined();
  });
});

describe('EX-US6 người lao động', () => {
  it('có trong danh sách bồi dưỡng nhưng không phải viên chức (không vào biểu BNV)', async () => {
    const { loadFacts } = await import('../src/modules/training-reports/facts');
    const facts = (await loadFacts(2026)).facts;
    const row = facts.find((f) => f.className === 'BD NLĐ');
    expect(row?.isCivilServant).toBe(false);
    expect((await get('boi-duong?year=2026')).rows.map((r: { staffCode: string }) => r.staffCode)).toContain('N003');
  });
});
