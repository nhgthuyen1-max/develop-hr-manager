import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { COLUMNS, ROWS } from '../src/modules/training-reports/bnv-0208b';
import { buildBnv } from '../src/modules/training-reports/bnv-service';
import type { AgeGroup, Fact } from '../src/modules/training-reports/facts';
import { createTestContext, TestContext } from './helpers';
import { getWorkbook, setupReportWorld, type ReportWorld } from './training-reports-helpers';

interface Expected {
  year: number;
  labels: Record<string, string>;
  headerCodes: string[];
  cells: Record<string, (number | null)[]>;
}
const expected = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'bnv-expected.json'), 'utf8')) as Expected;

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let world: ReportWorld;

const million = (m: number | null): number | null => (m === null ? null : Math.round(m * 1_000_000));
const bnv = async (qs = 'year=2026') => {
  const res = await user.agent.get(`/api/training-reports/bnv?${qs}`);
  expect(res.status, res.text).toBe(200);
  return res.body as ReturnType<typeof buildBnv>;
};

interface Person { code: string; gender: 'MALE' | 'FEMALE'; birth: string; tay: boolean; manager: boolean; title: string }
interface Turn {
  who: string;
  type: string;
  nsnn: number | null;
  other?: number;
  level?: 'TS' | 'THS' | 'DH';
  llct?: 'CAO' | 'TRUNG' | 'SO';
  foreign?: { content: string; start: string; end: string };
  scope?: 'FOREIGN';
}

/** Dựng 9 người học và 43 lượt của năm 2026 (40 lượt viên chức vào biểu + 3 lượt không vào); cách tính tay ở `bnv-expected.json`. */
async function buildScenario(): Promise<void> {
  const { w, id, insertItem, person, course } = world;
  const db = getDb();
  const titles: Record<string, number> = { cm1: await insertItem('PROFESSIONAL_TITLE', 'H1', 'CDNN hạng I'), hc3: await insertItem('PROFESSIONAL_TITLE', 'H3', 'CDNN hạng III'),
    htpv4: await insertItem('PROFESSIONAL_TITLE', 'H4', 'CDNN hạng IV'), cm5: await insertItem('PROFESSIONAL_TITLE', 'H5', 'CDNN hạng V'), cm2: id.bsChinh };
  const config = JSON.parse((await db.selectFrom('training_report_config').select('data').executeTakeFirstOrThrow()).data);
  Object.assign(config.titles, {
    [titles.cm1]: { rank: 1, jobGroup: 'CM' }, [titles.hc3]: { rank: 3, jobGroup: 'HC' },
    [titles.htpv4]: { rank: 4, jobGroup: 'HTPV' }, [titles.cm5]: { rank: 5, jobGroup: 'CM' },
  });
  await db.updateTable('training_report_config').set({ data: JSON.stringify(config) }).where('id', '=', 1).execute();
  const lluctType = (await db.selectFrom('lookup_items').select('type').where('id', '=', w.item.CAO_CAP).executeTakeFirstOrThrow()).type;
  const soCap = await insertItem(lluctType, 'SOCAP', 'Sơ cấp');
  await db.insertInto('criteria_item_ranks').values({ criterion: 'POLITICAL', catalog_item_id: soCap, rank_value: 1 } as never).execute();

  const people: Person[] = [
    { code: 'M1', gender: 'FEMALE', birth: '1990-05-05', tay: true, manager: true, title: 'cm2' },
    { code: 'M2', gender: 'MALE', birth: '1975-03-03', tay: false, manager: true, title: 'hc3' },
    { code: 'P1', gender: 'MALE', birth: '1960-01-01', tay: false, manager: false, title: 'cm1' },
    { code: 'P2', gender: 'FEMALE', birth: '1996-12-31', tay: false, manager: false, title: 'cm2' },
    { code: 'P3', gender: 'FEMALE', birth: '1985-06-06', tay: true, manager: false, title: 'hc3' },
    { code: 'P4', gender: 'MALE', birth: '1995-01-01', tay: false, manager: false, title: 'htpv4' },
    { code: 'P5', gender: 'FEMALE', birth: '1966-12-31', tay: false, manager: false, title: 'cm5' },
    { code: 'P6', gender: 'MALE', birth: '2000-07-07', tay: true, manager: false, title: 'hc3' },
  ];
  const ids: Record<string, number> = {};
  for (const p of people) {
    ids[p.code] = await person(`B${p.code}`, {
      gender: p.gender, date_of_birth: p.birth, ethnicity_id: p.tay ? id.tay : id.kinh,
      position_id: p.manager ? id.truongKhoa : id.nhanVien, professional_title_id: titles[p.title],
    });
  }
  ids.N1 = await person('BN1', { employee_type_id: id.nld, gender: 'FEMALE', ethnicity_id: id.tay });

  const t = w.type;
  const ds = (who: string, level: Turn['level'], nsnn: number, other = 0, scope?: 'FOREIGN'): Turn => ({ who, type: 'CHUYEN_MON', level, nsnn, other, scope });
  const bd = (who: string, type: string, nsnn: number | null, extra: Partial<Turn> = {}): Turn => ({ who, type, nsnn, ...extra });
  const nn = (who: string, type: string, content: string, end: string, nsnn: number, other = 0, start = '2026-03-01'): Turn =>
    ({ who, type, nsnn, other, foreign: { content, start, end } });
  const turns: Turn[] = [
    ds('M1', 'TS', 100, 10), ds('M2', 'THS', 50), ds('P1', 'THS', 30, 5), ds('P2', 'DH', 20), ds('P3', 'TS', 40, 2),
    ds('P4', 'THS', 25), ds('P5', 'DH', 10, 1.234567), ds('P6', 'THS', 15, 0.5),
    ds('M1', 'THS', 60, 0, 'FOREIGN'), ds('P2', 'TS', 70, 5, 'FOREIGN'), ds('P3', 'DH', 5, 0, 'FOREIGN'), ds('P6', 'TS', 80, 20, 'FOREIGN'),
    bd('P1', 'LY_LUAN_CHINH_TRI', 10, { llct: 'CAO' }), bd('P2', 'LY_LUAN_CHINH_TRI', 8, { llct: 'TRUNG' }), bd('M2', 'LY_LUAN_CHINH_TRI', 12, { llct: 'CAO', other: 1 }),
    bd('P4', 'LY_LUAN_CHINH_TRI', 5, { llct: 'SO' }), bd('P5', 'LY_LUAN_CHINH_TRI', 6, { llct: 'TRUNG' }),
    bd('P3', 'ANQP_DT2', 3), bd('P6', 'ANQP_DT3', 4), bd('M1', 'ANQP_DT3', 2), bd('P4', 'ANQP_DT4', 7),
    bd('P2', 'BD_CDNN', 9), bd('P5', 'BD_CDNN', 11),
    bd('P1', 'BOI_DUONG', 1), bd('P2', 'CHUNG_CHI_QUAN_LY', 2, { other: 0.5 }), bd('P3', 'CHUNG_CHI_KHAC', 3), bd('P4', 'BOI_DUONG', 4),
    bd('P5', 'CHUNG_CHI_KHAC', 5), bd('P6', 'BOI_DUONG', null), bd('M1', 'CHUNG_CHI_QUAN_LY', 7), bd('M2', 'BOI_DUONG', 8),
    nn('M1', 'BOI_DUONG', 'QL_KTXH', '2026-03-20', 20, 5), nn('P2', 'CHUNG_CHI_KHAC', 'QL_HCC', '2026-06-01', 30),
    nn('P3', 'BD_CDNN', 'QLNN_CHUYEN_NGANH', '2027-04-01', 40, 10), nn('P4', 'ANQP_DT2', 'PT_NGUON_NHAN_LUC', '2026-03-31', 15),
    nn('P5', 'BOI_DUONG', 'QL_NSNN', '2027-03-01', 25), nn('P6', 'BOI_DUONG', 'PHUONG_PHAP_GIANG_DAY', '2027-06-01', 50, 12, '2026-01-01'),
    nn('P1', 'CHUNG_CHI_QUAN_LY', 'NGOAI_NGU', '2026-09-01', 10), nn('M2', 'BOI_DUONG', 'KHAC', '2026-03-10', 5),
    nn('P2', 'ANQP_DT3', 'NGOAI_NGU', '2026-12-31', 35),
    // Không vào biểu: người lao động (3 lượt thuộc cả đào tạo, bồi dưỡng trong và ngoài nước).
    ds('N1', 'THS', 99, 99), bd('N1', 'BOI_DUONG', 77), nn('N1', 'BOI_DUONG', 'KHAC', '2026-04-01', 66),
  ];
  const levelId = { TS: id.tienSi, THS: w.item.THS, DH: w.item.DAIHOC };
  const llctId = { CAO: w.item.CAO_CAP, TRUNG: w.item.TRUNG_CAP, SO: soCap };
  for (const turn of turns) {
    const link = turn.level ? { loai_bang: levelId[turn.level] } : turn.llct ? { trinh_do: llctId[turn.llct] } : {};
    await course(ids[turn.who], {
      type_item_id: t[turn.type], class_name: `Lớp ${turn.who} ${turn.type}`,
      start_date: turn.foreign?.start ?? '2026-03-01', end_date: turn.foreign?.end ?? null,
      scope: turn.foreign || turn.scope ? 'FOREIGN' : 'DOMESTIC', foreign_content: turn.foreign?.content ?? null,
      link_data: JSON.stringify(link),
      cost: turn.nsnn === null ? null : million(turn.nsnn), cost_other: turn.nsnn === null ? null : million(turn.other ?? 0),
    });
  }
  // Lớp năm khác không vào biểu 2026.
  await course(ids.P1, { start_date: '2025-12-31' });
  expect(turns.filter((x) => x.who !== 'N1')).toHaveLength(40);
}

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  world = await setupReportWorld(admin);
  await buildScenario();
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('EX-B06 khai báo biểu', () => {
  it('68 dòng, mã số 01.. theo thứ tự dòng, nhãn đúng mẫu đã sửa số thứ tự và khoảng trắng đôi', () => {
    expect(ROWS).toHaveLength(68);
    expect(ROWS.map((r) => r.code)).toEqual(Array.from({ length: 68 }, (_, i) => String(i + 1).padStart(2, '0')));
    expect(Object.fromEntries(ROWS.map((r) => [r.code, r.label]))).toEqual(expected.labels);
    const labels = ROWS.map((r) => r.label);
    expect(labels.some((l) => l.includes('  '))).toBe(false);
    expect(labels).toContain('5. Kinh phí (Triệu đồng)');
    expect(labels.some((l) => l.startsWith('6.'))).toBe(false);
    expect(COLUMNS.map((c) => c.code)).toEqual(['C', '1', '4', '6', '8', '9', '10', '11', '12', '13', '14', '15']);
  });
});

describe('EX-US8 GET /api/training-reports/bnv', () => {
  it('401 khi chưa đăng nhập; 400 khi năm sai', async () => {
    expect((await ctx.anonymous().get('/api/training-reports/bnv?year=2026')).status).toBe(401);
    for (const bad of ['year=1999', 'year=2101', 'year=x', 'year=2026&draft=2']) {
      expect((await user.agent.get(`/api/training-reports/bnv?${bad}`)).status, bad).toBe(400);
    }
  });

  it('40 lượt viên chức phủ mọi dòng, mọi cột: trùng bnv-expected.json từng ô; người lao động và lớp năm khác không vào', async () => {
    const result = await bnv();
    expect(result.status).toBe('OK');
    expect(result.blockingCount).toBe(0);
    expect(result.rows.map((r) => r.code)).toEqual(Object.keys(expected.labels).sort());
    for (const row of result.rows) {
      if (expected.headerCodes.includes(row.code)) expect(row.cells, row.code).toEqual(Array(12).fill(null));
      else expect(row.cells, `${row.code} ${row.label}`).toEqual(expected.cells[row.code]);
    }
    expect(result.balanced).toBe(true);
    expect(result.balance.every((b) => b.ok)).toBe(true);
  });

  it('dòng "ANQP đối tượng 1" luôn bằng 0', async () => {
    const row = (await bnv()).rows.find((r) => r.label === '- Đối tượng 1')!;
    expect(row.cells).toEqual(Array(12).fill(0));
  });

  it('mẫu EX-US8: lớp chuyên môn ThS trong nước của người quản lý nữ Tày sinh 1990 → +1 ở Tổng, QL, tuổi 31–40, dân tộc, nữ, ThS; kinh phí 45', async () => {
    const { w, id, course } = world;
    await course(w.employeeA, { type_item_id: w.type.CHUYEN_MON, start_date: '2030-02-01', link_data: JSON.stringify({ loai_bang: w.item.THS }), cost: 45_000_000, cost_other: 0 });
    const rows = Object.fromEntries((await bnv('year=2030')).rows.map((r) => [r.code, r.cells]));
    const sample = [1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
    for (const code of ['02', '05', '06', '09']) expect(rows[code], code).toEqual(sample);
    expect(rows['12']).toEqual(sample.map((v) => v * 45));
    // NV003 (người lao động) cùng lớp không đổi biểu.
    const nld = await world.person('BNLD3', { employee_type_id: id.nld });
    await course(nld, { type_item_id: w.type.CHUYEN_MON, start_date: '2030-02-01', link_data: JSON.stringify({ loai_bang: w.item.THS }), cost: 45_000_000 });
    expect((await bnv('year=2030')).rows.find((r) => r.code === '02')!.cells).toEqual(rows['02']);
  });

  it('năm không có dữ liệu → toàn 0, status OK', async () => {
    const result = await bnv('year=2024');
    expect(result.status).toBe('OK');
    expect(result.blockingCount).toBe(0);
    for (const row of result.rows) {
      if (expected.headerCodes.includes(row.code)) continue;
      expect(row.cells, row.code).toEqual(Array(12).fill(0));
    }
    expect(result.balanced).toBe(true);
  });

  it('hồ sơ hiện tại: đổi năm sinh của P2 (30 → 31 tuổi) thì cột nhóm tuổi đổi theo; tổng không đổi', async () => {
    const p2 = await getDb().selectFrom('employees').select('id').where('staff_code', '=', 'BP2').executeTakeFirstOrThrow();
    await getDb().updateTable('employees').set({ date_of_birth: '1995-01-01' }).where('id', '=', p2.id).execute();
    const cells = (await bnv()).rows.find((r) => r.code === '02')!.cells as number[];
    expect(cells.slice(7)).toEqual([1, 3, 1, 2, 1]);
    expect(cells[0]).toBe(8);
    await getDb().updateTable('employees').set({ date_of_birth: '1996-12-31' }).where('id', '=', p2.id).execute();
  });
});

describe('Q2 chặn xuất chính thức, bản nháp', () => {
  const sheetOf = async (qs: string) => {
    const { status, workbook, disposition } = await getWorkbook(user.agent, `/api/training-reports/bnv/export?${qs}`);
    return { status, disposition, sheet: workbook.getWorksheet('MAU BC BNV'), workbook };
  };
  const texts = (sheet: NonNullable<Awaited<ReturnType<typeof sheetOf>>['sheet']>): string[] => {
    const found: string[] = [];
    sheet.eachRow((row) => row.eachCell((cell) => { if (typeof cell.value === 'string') found.push(cell.value); }));
    return found;
  };

  it('đủ dữ liệu: xuất chính thức đúng bố cục mẫu, mã số, nhãn, số liệu, chú thích hồ sơ, chân biểu', async () => {
    const { status, disposition, sheet, workbook } = await sheetOf('year=2026');
    expect(status).toBe(200);
    expect(disposition).toContain('bieu-0208b-dao-tao-boi-duong-2026.xlsx');
    expect(sheet).toBeDefined();
    const s = sheet!;
    expect(String(s.getCell('A1').value)).toContain('Biểu số: 0208b.N.CBCCVC');
    expect(String(s.getCell('D1').value)).toBe('SỐ LƯỢT VIÊN CHỨC ĐƯỢC\nĐÀO TẠO, BỒI DƯỠNG\nNĂM 2026');
    expect(s.getCell('A7').value).toBe('Đơn vị tính: Số lượt; Kinh phí: Triệu đồng.');
    expect([s.getCell('A8').value, s.getCell('B8').value, s.getCell('C8').value]).toEqual(['Nội dung', 'Mã số', 'Tổng số']);
    expect([s.getCell('E10').value, s.getCell('I10').value, s.getCell('J10').value, s.getCell('N10').value]).toEqual(['Hạng I', 'Hạng V', 'Từ 30 trở xuống', 'Trên 60 tuổi']);
    expect(Array.from({ length: 14 }, (_, i) => s.getCell(11, i + 1).value)).toEqual(['A', 'B', 'C', '1', '4', '6', '8', '9', '10', '11', '12', '13', '14', '15']);
    for (const [code, label] of Object.entries(expected.labels)) {
      const r = 11 + Number(code);
      expect(s.getCell(r, 1).value, code).toBe(label);
      expect(s.getCell(r, 2).value, code).toBe(code);
      const cells = expected.cells[code];
      for (let c = 0; c < 12; c += 1) expect(s.getCell(r, 3 + c).value, `${code}/${c}`).toBe(cells ? cells[c] : null);
    }
    expect(texts(s).some((t) => t.includes('tuổi tính đến 31/12/2026'))).toBe(true);
    expect(texts(s)).toContain('Người lập bảng');
    expect(texts(s)).toContain('GIÁM ĐỐC');
    expect(texts(s).some((t) => t.includes('BẢN NHÁP'))).toBe(false);
    expect(workbook.getWorksheet('Điều kiện')).toBeDefined();
  });

  it('thiếu thông tin: xem trước vẫn có số và blockingCount; xuất chính thức 409 TRAINING_REPORT_INCOMPLETE; draft=1 có dòng đỏ và tên -NHAP', async () => {
    const { w, course } = world;
    await course(w.employeeB, { start_date: '2031-04-01', scope: null });
    const preview = await bnv('year=2031');
    expect(preview.status).toBe('INCOMPLETE');
    expect(preview.blockingCount).toBe(1);
    const res = await user.agent.get('/api/training-reports/bnv/export?year=2031');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TRAINING_REPORT_INCOMPLETE');
    expect(res.text).toContain('Còn 1 lượt thiếu thông tin — xem Kiểm tra dữ liệu');
    const draft = await sheetOf('year=2031&draft=1');
    expect(draft.status).toBe(200);
    expect(draft.disposition).toContain('bieu-0208b-dao-tao-boi-duong-2031-NHAP.xlsx');
    const banner = draft.sheet!.getCell('A1');
    expect(banner.value).toBe('BẢN NHÁP — còn 1 lượt thiếu thông tin');
    expect(banner.font?.color?.argb).toBe('FFFF0000');
    expect(String(draft.sheet!.getCell('A2').value)).toContain('Biểu số: 0208b.N.CBCCVC');
  });

  it('draft=1 khi đủ dữ liệu: bỏ qua draft, tên chính thức, không có dòng đỏ, sheet Điều kiện ghi Chính thức', async () => {
    const draft = await sheetOf('year=2026&draft=1');
    expect(draft.status).toBe(200);
    expect(draft.disposition).toContain('-2026.xlsx');
    expect(draft.disposition).not.toContain('NHAP');
    expect(texts(draft.sheet!).some((t) => t.includes('BẢN NHÁP'))).toBe(false);
    const condition = draft.workbook.getWorksheet('Điều kiện')!;
    const values: string[] = [];
    condition.eachRow((row) => row.eachCell((c) => values.push(String(c.value))));
    expect(values).toContain('Chính thức');
  });
});

describe('cân đối trên dữ liệu ngẫu nhiên', () => {
  /** Bộ sinh giả lập đơn giản, cố định hạt giống; mọi lượt đủ dữ liệu theo các quy tắc của facts.ts. */
  function* random(seed: number): Generator<number> {
    let s = seed;
    for (;;) { s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296; yield s / 4_294_967_296; }
  }

  it('3.000 lượt đủ dữ liệu: mọi phép kiểm cân đối khớp; thêm 1 lượt thiếu hạng → status INCOMPLETE và biểu báo lệch', () => {
    const rnd = random(20260101);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd.next().value * list.length)];
    const groups = ['DT', 'LLCT', 'ANQP_2', 'ANQP_3', 'ANQP_4', 'CDNN', 'VTVL'] as const;
    const ages: AgeGroup[] = ['LE_30', 'FROM_31_TO_40', 'FROM_41_TO_50', 'FROM_51_TO_60', 'OVER_60'];
    const contents = ['QL_KTXH', 'QL_HCC', 'QLNN_CHUYEN_NGANH', 'PT_NGUON_NHAN_LUC', 'QL_NSNN', 'PHUONG_PHAP_GIANG_DAY', 'NGOAI_NGU', 'KHAC'] as const;
    const durations = ['UNDER_1_MONTH', 'FROM_1_TO_12_MONTHS', 'OVER_1_YEAR'] as const;
    const facts: Fact[] = [];
    for (let i = 0; i < 3000; i += 1) {
      const group = pick(groups);
      const foreign = rnd.next().value < 0.25;
      const manager = rnd.next().value < 0.2;
      facts.push({
        courseId: i, employeeId: i, staffCode: `R${i}`, fullName: `Người ${i}`, departmentName: 'Khoa', positionName: null, titleName: null,
        typeItemId: 1, typeName: 'Loại', className: `Lớp ${i}`, startDate: '2026-03-01', endDate: '2026-04-01', schoolName: null,
        isCivilServant: rnd.next().value < 0.85, isManager: manager, rank: manager ? pick([null, 1, 2, 3]) : pick([1, 2, 3, 4, 5]),
        age: 40, ageGroup: pick(ages), female: rnd.next().value < 0.5, minority: rnd.next().value < 0.3,
        scope: foreign ? 'FOREIGN' : 'DOMESTIC', group,
        level: group === 'DT' ? pick(['TS_CKII', 'THS_CKI', 'DAI_HOC', 'KHAC'] as const) : null,
        politicalLevel: group === 'LLCT' ? pick(['CAO_CAP', 'TRUNG_CAP', 'SO_CAP'] as const) : null,
        jobGroup: group === 'VTVL' ? pick(['CM', 'HC', 'HTPV'] as const) : null,
        foreignContent: foreign && group !== 'DT' ? pick(contents) : null,
        foreignDuration: foreign ? pick(durations) : null,
        costNsnn: Math.floor(rnd.next().value * 90_000_000), costOther: Math.floor(rnd.next().value * 9_000_000), hasCost: true,
        planned: false, marker: null, reasons: [], warnings: [],
      });
    }
    const result = buildBnv(2026, facts);
    expect(result.status).toBe('OK');
    expect(result.balance.filter((b) => !b.ok)).toEqual([]);
    expect(result.balanced).toBe(true);
    // Lượt thiếu hạng (không quản lý, rank null): Tổng lớn hơn QL + Σ hạng → báo lệch, status INCOMPLETE.
    const broken = { ...facts[0], isCivilServant: true, isManager: false, rank: null, scope: 'DOMESTIC' as const, group: 'CDNN' as const, reasons: ['thiếu hạng'] };
    const withBroken = buildBnv(2026, [...facts, broken]);
    expect(withBroken.status).toBe('INCOMPLETE');
    expect(withBroken.balanced).toBe(false);
  });
});
