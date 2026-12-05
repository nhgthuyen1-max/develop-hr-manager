import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import {
  buildReviewWorkbook, NOT_QUALIFIED_SHEET, QUALIFIED_SHEET, reviewExportFileName, STANDARD_SHEET,
} from '../src/modules/appointment/export';
import type { ReviewPersonDto, ReviewResult } from '../src/modules/appointment/loader';
import type { CriterionResult } from '../src/modules/appointment/review';
import { emptyDefaultGroup, type GroupDto } from '../src/modules/position-standards/groups-store';
import { createTestContext, TestContext } from './helpers';

const crit = (key: CriterionResult['key'], status: CriterionResult['status'], reason: string | null = null, warnings: string[] = []): CriterionResult =>
  ({ key, label: key, status, reason, warnings });
const person = (code: string, over: Partial<ReviewPersonDto> = {}): ReviewPersonDto => ({
  employeeId: 1, staffCode: code, fullName: `Người ${code}`, employeeStatus: 'WORKING', departmentId: 1, departmentName: 'Khoa D',
  entries: [{ id: 1, slot: 1, positionId: 1, positionName: 'Trưởng khoa', departmentId: 1, departmentName: 'Khoa D', termStartYear: 2021, termEndYear: 2026, decisionNo: null }],
  overall: 'QUALIFIED',
  criteria: [crit('PRO', 'PASS'), crit('POLITICAL', 'PASS'), crit('MGMT_CERT', 'NOT_REQUIRED'), crit('EXPERIENCE', 'PASS', null, ['Có 1 dòng chờ'])],
  ...over,
});
const customGroup: GroupDto = {
  ...emptyDefaultGroup(), id: 7, isDefault: false, name: 'Cận lâm sàng', configured: true, version: 3, minPoliticalItemId: 8, certAnyItemIds: [5, 9], certAllItemIds: [6],
  proOptions: [{ minItemId: 1, majorItemIds: [3, 4] }, { minItemId: 2, majorItemIds: [] }], requireLowerExperience: true, minLowerYears: 2.5,
};
const itemNames = new Map([[1, 'Thạc sĩ'], [2, 'CKII'], [3, 'QLBV'], [4, 'YTCC'], [5, 'QLNN'], [6, 'QLBV-CC'], [8, 'Trung cấp'], [9, 'Khác']]);
const result = (over: Partial<ReviewResult> = {}): ReviewResult => ({
  position: { id: 1, code: 'TRUONG', name: 'Trưởng khoa', rankLevel: 3 }, department: { id: 1, name: 'Khoa D' },
  standard: customGroup, standardConfigured: true,
  qualified: { sameDepartment: [], equivalentElsewhere: [] }, notQualified: [], warnings: { pendingRows: 0, invalidRows: 0 }, ...over,
});
const rowsOf = (sheet: ExcelJS.Worksheet): string[][] => {
  const out: string[][] = [];
  sheet.eachRow((row) => out.push((row.values as unknown[]).slice(1).map((v) => (v === null || v === undefined ? '' : String(v)))));
  return out;
};
async function reload(wb: ExcelJS.Workbook): Promise<ExcelJS.Workbook> {
  const copy = new ExcelJS.Workbook();
  await copy.xlsx.load(Buffer.from(await wb.xlsx.writeBuffer()) as unknown as ExcelJS.Buffer);
  return copy;
}

describe('QH-B12 buildReviewWorkbook (hàm thuần)', () => {
  it('2 sheet đúng tên, cột đúng thứ tự, nhóm đúng', async () => {
    const wb = await reload(buildReviewWorkbook(result({
      qualified: { sameDepartment: [person('NV1')], equivalentElsewhere: [person('NV2', { departmentName: 'Khoa E' })] },
      notQualified: [person('NV3', {
        overall: 'NOT_QUALIFIED',
        criteria: [crit('PRO', 'FAIL', 'Trình độ chuyên môn: Cao đẳng, yêu cầu tối thiểu Đại học'), crit('POLITICAL', 'NO_DATA', 'Chưa có dữ liệu Lý luận chính trị'), crit('MGMT_CERT', 'PASS'), crit('EXPERIENCE', 'PASS')],
      })],
    })));
    expect(wb.worksheets.map((s) => s.name)).toEqual([QUALIFIED_SHEET, NOT_QUALIFIED_SHEET, STANDARD_SHEET]);
    const [h1, a, b] = rowsOf(wb.getWorksheet(QUALIFIED_SHEET)!);
    expect(h1).toEqual(['Nhóm', 'Mã CBVC', 'Họ và tên', 'Khoa/phòng', 'Quy hoạch', 'Cảnh báo']);
    expect(a.slice(0, 3)).toEqual(['Quy hoạch tại chính khoa/phòng', 'NV1', 'Người NV1']);
    expect(a[4]).toBe('Trưởng khoa - Khoa D (2021–2026)');
    expect(a[5]).toBe('Có 1 dòng chờ');
    expect(b[0]).toBe('Quy hoạch cấp tương đương tại khoa/phòng khác');
    const [h2, n] = rowsOf(wb.getWorksheet(NOT_QUALIFIED_SHEET)!);
    expect(h2).toEqual(['Mã CBVC', 'Họ và tên', 'Khoa/phòng', 'Quy hoạch', 'Kết luận', 'Trình độ chuyên môn', 'Lý luận chính trị', 'Chứng chỉ quản lý', 'Kinh nghiệm cấp liền kề', 'Lý do', 'Cảnh báo']);
    expect(n.slice(4, 9)).toEqual(['Chưa đạt tiêu chuẩn', 'Không đạt', 'Chưa đủ dữ liệu', 'Đạt', 'Đạt']);
    expect(n[9]).toBe('Trình độ chuyên môn: Cao đẳng, yêu cầu tối thiểu Đại học; Chưa có dữ liệu Lý luận chính trị');
  });

  it('rỗng: chỉ có dòng tiêu đề ở 2 sheet danh sách', async () => {
    const wb = await reload(buildReviewWorkbook(result()));
    for (const name of [QUALIFIED_SHEET, NOT_QUALIFIED_SHEET]) expect(rowsOf(wb.getWorksheet(name)!)).toHaveLength(1);
  });

  it('sheet "Tiêu chuẩn áp dụng": chức vụ, khoa/phòng, nhóm, 4 tiêu chí với tên mục (câu chữ như trang Rà soát)', async () => {
    const wb = await reload(buildReviewWorkbook(result(), itemNames));
    expect(rowsOf(wb.getWorksheet(STANDARD_SHEET)!)).toEqual([
      ['Mục', 'Nội dung'], ['Chức vụ', 'Trưởng khoa'], ['Khoa/phòng', 'Khoa D'], ['Nhóm tiêu chuẩn', 'Cận lâm sàng'],
      ['Trình độ chuyên môn', 'tối thiểu Thạc sĩ (chuyên ngành: QLBV, YTCC) hoặc tối thiểu CKII'],
      ['Lý luận chính trị', 'tối thiểu Trung cấp'],
      ['Chứng chỉ quản lý', 'ít nhất 1 trong: QLNN, Khác; đủ: QLBV-CC'],
      ['Kinh nghiệm cấp liền kề', 'từ 2,5 năm giữ chức vụ cấp liền kề'],
    ]);
  });

  it('sheet "Tiêu chuẩn áp dụng" khi nhóm mặc định chưa khai báo: mọi tiêu chí "Không yêu cầu"', async () => {
    const wb = await reload(buildReviewWorkbook(result({ standard: emptyDefaultGroup(), standardConfigured: false })));
    const rows = rowsOf(wb.getWorksheet(STANDARD_SHEET)!);
    expect(rows[3]).toEqual(['Nhóm tiêu chuẩn', 'Các khoa/phòng còn lại (chưa khai báo tiêu chuẩn)']);
    expect(rows.slice(4).map((r) => r[1])).toEqual(Array(4).fill('Không yêu cầu'));
  });

  it('chống công thức: ô bắt đầu = + - @ được thêm dấu nháy', async () => {
    const evil = person('=1+1', { fullName: '@SUM(A1)', departmentName: '-cmd', entries: [], criteria: [crit('PRO', 'FAIL', '+HYPERLINK("x")')], overall: 'NOT_QUALIFIED' });
    const wb = await reload(buildReviewWorkbook(result({ qualified: { sameDepartment: [evil], equivalentElsewhere: [] }, notQualified: [evil] })));
    const q = rowsOf(wb.getWorksheet(QUALIFIED_SHEET)!)[1];
    expect(q.slice(1, 4)).toEqual(["'=1+1", "'@SUM(A1)", "'-cmd"]);
    const n = rowsOf(wb.getWorksheet(NOT_QUALIFIED_SHEET)!)[1];
    expect(n[0]).toBe("'=1+1");
    expect(n[9]).toBe("'+HYPERLINK(\"x\")");
  });

  it('tên tệp theo mã chức vụ, mã khoa/phòng, ngày; ký tự lạ bị thay', () => {
    expect(reviewExportFileName('TRUONG', 'D', '2026-06-01')).toBe('ra-soat-TRUONG-D-20260601.xlsx');
    expect(reviewExportFileName('A/B "x"', '../K', '2026-06-01')).toBe('ra-soat-A_B_x_-_K-20260601.xlsx');
  });
});

describe('QH-B12 API /api/appointment/review/export', () => {
  let ctx: TestContext;
  let user: Awaited<ReturnType<TestContext['loginAs']>>;
  let positionId: number;
  let noRankId: number;
  let deptId: number;

  beforeAll(async () => {
    ctx = await createTestContext();
    user = await ctx.loginAs('USER');
    const db = getDb();
    const unitId = (await db.insertInto('units').values({ code: 'XU', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow()).id;
    deptId = (await db.insertInto('departments').values({ unit_id: unitId, code: 'KD', name: 'Khoa D' }).returning('id').executeTakeFirstOrThrow()).id;
    positionId = (await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'TK', name: 'Trưởng khoa', rank_level: 3 }).returning('id').executeTakeFirstOrThrow()).id;
    noRankId = (await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'NV', name: 'Nhân viên', rank_level: null }).returning('id').executeTakeFirstOrThrow()).id;
  });
  afterAll(async () => {
    await ctx.cleanup();
  });

  const exportUrl = (p: number | string = positionId, d: number | string = deptId) => `/api/appointment/review/export?positionId=${p}&departmentId=${d}`;
  const download = (url: string) => user.agent.get(url).buffer(true).parse((res, cb) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });

  it('200: tên tệp, loại nội dung, 2 sheet danh sách chỉ có tiêu đề khi không có ai, thêm sheet tiêu chuẩn', async () => {
    const res = await download(exportUrl());
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toMatch(/ra-soat-TK-KD-\d{8}\.xlsx/);
    expect(res.headers['cache-control']).toBe('no-store');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body as Buffer);
    expect(wb.worksheets.map((s) => s.name)).toEqual([QUALIFIED_SHEET, NOT_QUALIFIED_SHEET, STANDARD_SHEET]);
    for (const s of wb.worksheets.slice(0, 2)) expect(rowsOf(s)).toHaveLength(1);
    expect(rowsOf(wb.getWorksheet(STANDARD_SHEET)!).slice(1, 4)).toEqual([['Chức vụ', 'Trưởng khoa'], ['Khoa/phòng', 'Khoa D'], ['Nhóm tiêu chuẩn', 'Các khoa/phòng còn lại (chưa khai báo tiêu chuẩn)']]);
  });

  it('có dữ liệu: tên chứa công thức được thêm dấu nháy', async () => {
    const db = getDb();
    const unit = (await db.selectFrom('departments').select('unit_id').where('id', '=', deptId).executeTakeFirstOrThrow()).unit_id;
    const type = (await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'XT', name: 'VC' }).returning('id').executeTakeFirstOrThrow()).id;
    const emp = (await db.insertInto('employees').values({
      full_name: '=EVIL()', staff_code: 'NV900', search_text: 'evil', gender: 'MALE', date_of_birth: '1985-01-01',
      unit_id: unit, department_id: deptId, employee_type_id: type, status: 'WORKING',
    }).returning('id').executeTakeFirstOrThrow()).id;
    await db.insertInto('planning_entries').values({ employee_id: emp, slot: 1, position_id: positionId, department_id: deptId, term_start_year: 2000, term_end_year: 2100 }).execute();
    const res = await download(exportUrl());
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body as Buffer);
    const all = [...rowsOf(wb.getWorksheet(QUALIFIED_SHEET)!), ...rowsOf(wb.getWorksheet(NOT_QUALIFIED_SHEET)!)];
    const row = all.find((r) => r.includes('NV900'));
    expect(row).toBeDefined();
    expect(row).toContain("'=EVIL()");
  });

  it('401 / 400 / 404 / 409', async () => {
    expect((await ctx.anonymous().get(exportUrl())).status).toBe(401);
    expect((await user.agent.get('/api/appointment/review/export')).status).toBe(400);
    expect((await user.agent.get(exportUrl('abc'))).status).toBe(400);
    expect((await user.agent.get(exportUrl(999999))).status).toBe(404);
    expect((await user.agent.get(exportUrl(positionId, 999999))).status).toBe(404);
    expect((await user.agent.get(exportUrl(noRankId))).status).toBe(409);
  });
});
