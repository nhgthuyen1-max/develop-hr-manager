import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { todayVN } from '../src/lib/age';
import { addMonths, foreignDurationOf, loadFacts, REASON, WARNING, type Fact } from '../src/modules/training-reports/facts';
import { createTestContext, TestContext } from './helpers';
import { setupTrainingWorld, TrainingWorld } from './training-helpers';

let ctx: TestContext;
let w: TrainingWorld;
const id: Record<string, number> = {};
const thisYear = Number(todayVN().slice(0, 4));

const insertItem = async (type: string, code: string, name: string): Promise<number> =>
  (await getDb().insertInto('lookup_items').values({ type, code, name, search_text: name.toLowerCase() }).returning('id').executeTakeFirstOrThrow()).id;

const person = async (code: string, over: Record<string, unknown>): Promise<number> =>
  (await getDb().insertInto('employees').values({
    full_name: `Người ${code}`, staff_code: code, search_text: code.toLowerCase(), gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: w.unitId, department_id: w.deptId, employee_type_id: id.vc, ethnicity_id: id.kinh, ...over,
  } as never).returning('id').executeTakeFirstOrThrow()).id;

let seq = 0;
const course = async (employeeId: number, over: Record<string, unknown> = {}): Promise<number> => {
  seq += 1;
  return (await getDb().insertInto('training_courses').values({
    employee_id: employeeId, type_item_id: w.type.CHUNG_CHI_KHAC, class_name: `Lớp ${seq}`, start_date: '2026-03-01', scope: 'DOMESTIC',
    cost: 1_000_000, ...over,
  } as never).returning('id').executeTakeFirstOrThrow()).id;
};

const facts = async (year = 2026): Promise<Fact[]> => (await loadFacts(year)).facts;
const factOf = async (courseId: number, year = 2026): Promise<Fact> => {
  const found = (await facts(year)).find((f) => f.courseId === courseId);
  if (!found) throw new Error(`Không có lượt ${courseId}`);
  return found;
};

beforeAll(async () => {
  ctx = await createTestContext();
  const admin = await ctx.loginAs('ADMIN');
  w = await setupTrainingWorld(admin);
  const db = getDb();
  id.bsChinh = await insertItem('PROFESSIONAL_TITLE', 'BSC', 'Bác sĩ chính');
  id.dd4 = await insertItem('PROFESSIONAL_TITLE', 'DD4', 'Điều dưỡng hạng IV');
  id.noRank = await insertItem('PROFESSIONAL_TITLE', 'CHUAHANG', 'Chức danh chưa hạng');
  id.nld = await insertItem('EMPLOYEE_TYPE', 'NLD', 'Hợp đồng lao động');
  id.kinh = await insertItem('ETHNICITY', 'KINH', 'Kinh');
  id.tay = await insertItem('ETHNICITY', 'TAY', 'Tày');
  id.truongKhoa = await insertItem('POSITION', 'TK', 'Trưởng khoa');
  id.nhanVien = await insertItem('POSITION', 'NV', 'Nhân viên');
  await db.updateTable('lookup_items').set({ rank_level: 3 }).where('id', '=', id.truongKhoa).execute();
  id.vc = (await db.selectFrom('employees').select('employee_type_id').where('id', '=', w.employeeA).executeTakeFirstOrThrow()).employee_type_id;

  // Bậc tiêu chí: Loại bằng (Tiến sĩ 5, Thạc sĩ 4, Đại học 3, Trung cấp 2, một mục chưa có bậc); LLCT (Cao cấp 3, Trung cấp 2).
  const bangType = (await db.selectFrom('lookup_items').select('type').where('id', '=', w.item.DAIHOC).executeTakeFirstOrThrow()).type;
  id.tienSi = await insertItem(bangType, 'TS', 'Tiến sĩ');
  id.trungCapBang = await insertItem(bangType, 'TCB', 'Trung cấp');
  id.bangChuaBac = await insertItem(bangType, 'CB', 'Bằng chưa có bậc');
  await db.deleteFrom('criteria_item_ranks').execute();
  await db.insertInto('criteria_item_ranks').values([
    { criterion: 'PRO', catalog_item_id: id.tienSi, rank_value: 5 }, { criterion: 'PRO', catalog_item_id: w.item.THS, rank_value: 4 },
    { criterion: 'PRO', catalog_item_id: w.item.DAIHOC, rank_value: 3 }, { criterion: 'PRO', catalog_item_id: id.trungCapBang, rank_value: 2 },
    { criterion: 'POLITICAL', catalog_item_id: w.item.CAO_CAP, rank_value: 3 }, { criterion: 'POLITICAL', catalog_item_id: w.item.TRUNG_CAP, rank_value: 2 },
  ] as never).execute();

  // Cấu hình báo cáo: viên chức, dân tộc đa số, hạng/nhóm/đánh dấu chức danh.
  const row = await db.selectFrom('training_report_config').select('data').where('id', '=', 1).executeTakeFirstOrThrow();
  const data = JSON.parse(row.data);
  data.civilServantTypeIds = [id.vc];
  data.majorityEthnicityIds = [id.kinh];
  data.titles = {
    [id.bsChinh]: { rank: 2, jobGroup: 'CM', marker: 'DOCTOR' },
    [id.dd4]: { rank: 4, jobGroup: 'CM', marker: 'NURSE' },
    [id.noRank]: {},
  };
  await db.updateTable('training_report_config').set({ data: JSON.stringify(data) }).where('id', '=', 1).execute();

  await db.updateTable('employees').set({
    gender: 'FEMALE', date_of_birth: '1990-05-05', ethnicity_id: id.tay, position_id: id.truongKhoa, professional_title_id: id.bsChinh,
  }).where('id', '=', w.employeeA).execute();
  await db.updateTable('employees').set({
    gender: 'MALE', date_of_birth: '1960-02-02', ethnicity_id: id.kinh, position_id: id.nhanVien, professional_title_id: id.dd4,
  }).where('id', '=', w.employeeB).execute();
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('hàm thuần', () => {
  it('addMonths lùi về cuối tháng khi ngày vượt', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
  });

  it('foreignDurationOf: đúng 1 tháng và đúng 12 tháng thuộc nhóm 1–12 tháng', () => {
    expect(foreignDurationOf('2026-03-01', '2026-03-31')).toBe('UNDER_1_MONTH');
    expect(foreignDurationOf('2026-03-01', '2026-04-01')).toBe('FROM_1_TO_12_MONTHS');
    expect(foreignDurationOf('2026-03-01', '2027-03-01')).toBe('FROM_1_TO_12_MONTHS');
    expect(foreignDurationOf('2026-03-01', '2027-03-02')).toBe('OVER_1_YEAR');
    expect(foreignDurationOf('2026-01-31', '2026-02-28')).toBe('FROM_1_TO_12_MONTHS');
  });
});

describe('EX-B04 loadFacts', () => {
  it('dữ liệu mẫu: lớp chuyên môn ThS trong nước của người quản lý, nữ, dân tộc thiểu số, tuổi 36, quy hoạch còn hiệu lực', async () => {
    await getDb().insertInto('planning_entries').values({
      employee_id: w.employeeA, slot: 1, position_id: id.truongKhoa, department_id: w.deptId, term_start_year: thisYear - 3, term_end_year: thisYear,
    } as never).execute();
    const c = await course(w.employeeA, { type_item_id: w.type.CHUYEN_MON, link_data: JSON.stringify({ loai_bang: w.item.THS }), cost: 45_000_000, cost_other: 3_000_000 });
    expect(await factOf(c)).toMatchObject({
      employeeId: w.employeeA, staffCode: 'T001', isCivilServant: true, isManager: true, rank: 2, age: 36, ageGroup: 'FROM_31_TO_40',
      female: true, minority: true, scope: 'DOMESTIC', group: 'DT', level: 'THS_CKI', jobGroup: 'CM', marker: 'DOCTOR',
      costNsnn: 45_000_000, costOther: 3_000_000, hasCost: true, planned: true, reasons: [], warnings: [],
    });
  });

  it('bậc loại bằng: 5 = TS/CKII, 4 = ThS/CKI, 3 = Đại học, thấp hơn = Khác', async () => {
    const level = async (bang: number) => (await factOf(await course(w.employeeA, { type_item_id: w.type.CHUYEN_MON, link_data: JSON.stringify({ loai_bang: bang }) }))).level;
    expect(await level(id.tienSi)).toBe('TS_CKII');
    expect(await level(w.item.THS)).toBe('THS_CKI');
    expect(await level(w.item.DAIHOC)).toBe('DAI_HOC');
    expect(await level(id.trungCapBang)).toBe('KHAC');
  });

  it('ranh giới tuổi theo năm báo cáo − năm sinh (không theo ngày sinh), xuất ngày nào cũng cùng kết quả', async () => {
    const c = await course(w.employeeB);
    const at = async (dob: string) => {
      await getDb().updateTable('employees').set({ date_of_birth: dob }).where('id', '=', w.employeeB).execute();
      const f = await factOf(c);
      return [f.age, f.ageGroup];
    };
    expect(await at('1996-12-31')).toEqual([30, 'LE_30']);
    expect(await at('1995-01-01')).toEqual([31, 'FROM_31_TO_40']);
    expect(await at('1986-06-01')).toEqual([40, 'FROM_31_TO_40']);
    expect(await at('1985-06-01')).toEqual([41, 'FROM_41_TO_50']);
    expect(await at('1966-12-31')).toEqual([60, 'FROM_51_TO_60']);
    expect(await at('1965-01-01')).toEqual([61, 'OVER_60']);
    await getDb().updateTable('employees').set({ date_of_birth: '1960-02-02' }).where('id', '=', w.employeeB).execute();
  });

  it('đổi chức vụ/CDNN trong hồ sơ → lượt dùng giá trị mới', async () => {
    const c = await course(w.employeeB);
    expect(await factOf(c)).toMatchObject({ isManager: false, rank: 4, marker: 'NURSE', positionName: 'Nhân viên', titleName: 'Điều dưỡng hạng IV' });
    await getDb().updateTable('employees').set({ position_id: id.truongKhoa, professional_title_id: id.bsChinh }).where('id', '=', w.employeeB).execute();
    expect(await factOf(c)).toMatchObject({ isManager: true, rank: 2, marker: 'DOCTOR', titleName: 'Bác sĩ chính' });
    await getDb().updateTable('employees').set({ position_id: id.nhanVien, professional_title_id: id.dd4 }).where('id', '=', w.employeeB).execute();
  });

  it('nhóm thời gian nước ngoài: đúng 1 tháng và đúng 12 tháng thuộc 1–12 tháng', async () => {
    const dur = async (start: string, end: string | null) =>
      (await factOf(await course(w.employeeA, { scope: 'FOREIGN', start_date: start, end_date: end }))).foreignDuration;
    expect(await dur('2026-03-01', '2026-03-31')).toBe('UNDER_1_MONTH');
    expect(await dur('2026-03-01', '2026-04-01')).toBe('FROM_1_TO_12_MONTHS');
    expect(await dur('2026-03-01', '2027-03-01')).toBe('FROM_1_TO_12_MONTHS');
    expect(await dur('2026-03-01', '2027-03-02')).toBe('OVER_1_YEAR');
    expect(await dur('2026-03-01', null)).toBeNull();
  });

  it('quy hoạch: term_end_year = năm nay − 1 không tính, = năm nay tính, mục đã xóa mềm không tính', async () => {
    const nobody = async (code: string, entries: { end: number; deleted?: boolean }[]) => {
      const e = await person(code, {});
      let slot = 0;
      for (const entry of entries) {
        slot += 1;
        await getDb().insertInto('planning_entries').values({
          employee_id: e, slot, position_id: id.truongKhoa, department_id: w.deptId, term_start_year: thisYear - 6, term_end_year: entry.end,
          ...(entry.deleted ? { deleted_at: new Date().toISOString() } : {}),
        } as never).execute();
      }
      return factOf(await course(e));
    };
    expect((await nobody('P001', [{ end: thisYear - 1 }])).planned).toBe(false);
    expect((await nobody('P002', [{ end: thisYear }])).planned).toBe(true);
    expect((await nobody('P003', [{ end: thisYear + 1, deleted: true }])).planned).toBe(false);
    expect((await nobody('P004', [])).planned).toBe(false);
  });

  it('người đã nghỉ có trong lượt; lớp, nhân sự đã xóa mềm và lớp năm khác/không ngày thì không', async () => {
    const left = await person('L001', { status: 'LEFT', left_date: '2026-06-01' });
    const gone = await person('L002', { deleted_at: new Date().toISOString() });
    const working = await person('L003', {});
    const cLeft = await course(left);
    const cGone = await course(gone);
    const cDeleted = await course(working, { deleted_at: new Date().toISOString() });
    const cOtherYear = await course(working, { start_date: '2025-12-31' });
    const cNoDate = await course(working, { start_date: null });
    const cEdge = await course(working, { start_date: '2026-12-31' });
    const ids = (await facts()).map((f) => f.courseId);
    expect(ids).toContain(cLeft);
    expect(ids).toContain(cEdge);
    for (const absent of [cGone, cDeleted, cOtherYear, cNoDate]) expect(ids).not.toContain(absent);
    expect((await facts(2025)).map((f) => f.courseId)).toContain(cOtherYear);
  });

  it('lý do thiếu: loại bằng không có bậc / thiếu loại bằng / LLCT / hạng / dân tộc / nhóm vị trí / nước ngoài', async () => {
    const reasons = async (employeeId: number, over: Record<string, unknown>) => (await factOf(await course(employeeId, over))).reasons;
    // Đào tạo chuyên môn
    expect(await reasons(w.employeeB, { type_item_id: w.type.CHUYEN_MON, link_data: JSON.stringify({ loai_bang: id.bangChuaBac }) })).toEqual([REASON.degreeRank]);
    expect(await reasons(w.employeeB, { type_item_id: w.type.CHUYEN_MON })).toEqual([REASON.degree]);
    // LLCT
    expect(await reasons(w.employeeB, { type_item_id: w.type.LY_LUAN_CHINH_TRI })).toEqual([REASON.political]);
    expect(await reasons(w.employeeB, { type_item_id: w.type.LY_LUAN_CHINH_TRI, link_data: JSON.stringify({ trinh_do: w.item.CAO_CAP }) })).toEqual([]);
    expect((await factOf(await course(w.employeeB, { type_item_id: w.type.LY_LUAN_CHINH_TRI, link_data: JSON.stringify({ trinh_do: w.item.TRUNG_CAP }) }))).politicalLevel).toBe('TRUNG_CAP');
    // Thiếu phạm vi, hạng, dân tộc, ngày sinh
    const noInfo = await person('M001', { professional_title_id: id.noRank, ethnicity_id: null });
    expect(await reasons(noInfo, { scope: null })).toEqual([REASON.scope, REASON.rank, REASON.ethnicity]);
    // Người quản lý không cần hạng
    expect(await reasons(w.employeeA, {})).toEqual([]);
    // Bồi dưỡng theo vị trí việc làm: CDNN chưa có nhóm
    const noGroup = await person('M002', { professional_title_id: id.noRank });
    await getDb().updateTable('training_report_config').set({
      data: JSON.stringify({ ...JSON.parse((await getDb().selectFrom('training_report_config').select('data').executeTakeFirstOrThrow()).data), titles: {
        [id.bsChinh]: { rank: 2, jobGroup: 'CM', marker: 'DOCTOR' }, [id.dd4]: { rank: 4, jobGroup: 'CM', marker: 'NURSE' }, [id.noRank]: { rank: 3 } } }),
    }).where('id', '=', 1).execute();
    expect(await reasons(noGroup, { type_item_id: w.type.CHUNG_CHI_QUAN_LY })).toEqual([REASON.jobGroup]);
    // Bồi dưỡng nước ngoài: thiếu nội dung và ngày kết thúc
    expect(await reasons(w.employeeB, { scope: 'FOREIGN' })).toEqual([REASON.foreignContent, REASON.foreignEnd]);
    expect(await reasons(w.employeeB, { scope: 'FOREIGN', foreign_content: 'NGOAI_NGU', end_date: '2026-04-01' })).toEqual([]);
    // Đào tạo nước ngoài không cần nội dung/ngày kết thúc
    expect(await reasons(w.employeeB, { scope: 'FOREIGN', type_item_id: w.type.CHUYEN_MON, link_data: JSON.stringify({ loai_bang: w.item.THS }) })).toEqual([]);
  });

  it('loại hình chưa xếp nhóm → lý do; người lao động chỉ kiểm phạm vi và nhóm loại hình', async () => {
    const custom = await insertItem('LOAI_HINH_DAO_TAO', 'TU_THEM', 'Loại tự thêm');
    const nld = await person('N001', { employee_type_id: id.nld, ethnicity_id: null, professional_title_id: id.noRank });
    const f = await factOf(await course(nld, { type_item_id: custom, scope: null, cost: null }));
    expect(f).toMatchObject({ isCivilServant: false, group: 'NONE', reasons: [REASON.scope, REASON.group], warnings: [] });
    const nldDt = await factOf(await course(nld, { type_item_id: w.type.CHUYEN_MON }));
    expect(nldDt.reasons).toEqual([]);
  });

  it('cảnh báo thiếu kinh phí khi cả hai nguồn trống (chỉ viên chức); kinh phí 0 là đã nhập', async () => {
    expect((await factOf(await course(w.employeeB, { cost: null, cost_other: null }))).warnings).toEqual([WARNING.noCost]);
    expect((await factOf(await course(w.employeeB, { cost: null, cost_other: 0 }))).warnings).toEqual([]);
    expect((await factOf(await course(w.employeeB, { cost: 0, cost_other: null }))).warnings).toEqual([]);
  });

  it('3.000 lượt tính trong ≤ 1 giây', async () => {
    const e = await person('F001', {});
    const sqlite = getSqlite();
    const insert = sqlite.prepare(`INSERT INTO training_courses (employee_id, type_item_id, class_name, start_date, scope, cost, search_text) VALUES (?, ?, ?, ?, 'DOMESTIC', 1000, '')`);
    sqlite.transaction(() => { for (let i = 0; i < 3000; i += 1) insert.run(e, w.type.CHUNG_CHI_KHAC, `Lớp tải ${i}`, '2031-05-05'); })();
    const started = Date.now();
    const set = await loadFacts(2031);
    expect(set.facts).toHaveLength(3000);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
