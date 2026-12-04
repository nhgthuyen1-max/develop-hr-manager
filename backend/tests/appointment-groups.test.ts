import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

/** CS3-B05: loader chọn nhóm theo khoa/phòng, dữ kiện văn bằng (trình độ + chuyên ngành cùng bản ghi), xuất Excel. */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

interface Person { staffCode: string; overall: string; criteria: { key: string; status: string; reason: string | null; warnings: string[] }[] }
interface ReviewBody {
  position: { id: number; rankLevel: number; name: string };
  standard: { id: number | null; isDefault: boolean; name: string; configured: boolean; proOptions: { minItemId: number; majorItemIds: number[] }[] };
  standardConfigured: boolean;
  qualified: { sameDepartment: Person[]; equivalentElsewhere: Person[] };
  notQualified: Person[];
}

const w = {
  unitId: 0, typeId: 0, d1: 0, d2: 0, fn: 0, proKey: '', majorKey: '', majorFieldId: 0, pho: 0, pho2: 0,
  dh: 0, ths: 0, qlbv: 0, noi: 0, groupId: 0,
};
const sequence = { n: 0 };

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body as { id: number; key: string; field?: { id: number } };
};
const standardBody = (proOptions: unknown[]) => ({
  proOptions, minPoliticalItemId: null, certAnyItemIds: [], certAllItemIds: [], requireLowerExperience: false, minLowerYears: 0, note: null,
});
const review = async (positionId: number, departmentId: number, agent = user.agent): Promise<ReviewBody> => {
  const res = await agent.get(`/api/appointment/review?positionId=${positionId}&departmentId=${departmentId}`);
  expect(res.status, res.text).toBe(200);
  return res.body as ReviewBody;
};
const codes = (list: Person[]): string[] => list.map((p) => p.staffCode).sort();
const all = (b: ReviewBody): Person[] => [...b.qualified.sameDepartment, ...b.qualified.equivalentElsewhere, ...b.notQualified];
const pro = (b: ReviewBody, code: string) => all(b).find((p) => p.staffCode === code)?.criteria.find((c) => c.key === 'PRO');

/** Thêm nhân sự có mục quy hoạch (chức vụ, khoa/phòng) và các văn bằng {trình độ, chuyên ngành?}. */
async function addPerson(code: string, entry: { position: number; department: number }, degrees: { level: number; major?: number }[]): Promise<void> {
  sequence.n += 1;
  const db = getDb();
  const id = (await db.insertInto('employees').values({
    full_name: `Người ${code}`, staff_code: code, search_text: `nguoi ${code}`, gender: 'MALE', date_of_birth: '1985-01-01',
    unit_id: w.unitId, department_id: entry.department, employee_type_id: w.typeId, status: 'WORKING',
  }).returning('id').executeTakeFirstOrThrow()).id;
  await db.insertInto('planning_entries').values({ employee_id: id, slot: 1, position_id: entry.position, department_id: entry.department, term_start_year: 2000, term_end_year: 2100 }).execute();
  for (const d of degrees) {
    const data = { [w.proKey]: d.level, ...(d.major === undefined ? {} : { [w.majorKey]: d.major }) };
    await db.insertInto('function_records').values({ function_id: w.fn, employee_id: id, data: JSON.stringify(data) }).execute();
  }
}

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  w.unitId = (await db.insertInto('units').values({ code: 'GU', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow()).id;
  const dept = async (code: string) => (await db.insertInto('departments').values({ unit_id: w.unitId, code, name: `Khoa ${code}` }).returning('id').executeTakeFirstOrThrow()).id;
  w.d1 = await dept('D1');
  w.d2 = await dept('D2');
  w.typeId = (await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'GT', name: 'VC' }).returning('id').executeTakeFirstOrThrow()).id;
  const position = async (code: string, name: string) => (await db.insertInto('lookup_items').values({ type: 'POSITION', code, name, rank_level: 2 }).returning('id').executeTakeFirstOrThrow()).id;
  w.pho = await position('PHO', 'Phó trưởng khoa');
  w.pho2 = await position('PHO2', 'Phó trưởng phòng');

  w.fn = (await post('/api/functions', { name: 'Trình độ chuyên môn' })).id;
  const levelCatalog = (await post(`/api/functions/${w.fn}/catalogs`, { name: 'Loại bằng' })).id;
  w.dh = (await post(`/api/catalogs/${levelCatalog}/items`, { code: 'DH', name: 'Đại học' })).id;
  w.ths = (await post(`/api/catalogs/${levelCatalog}/items`, { code: 'THS', name: 'Thạc sĩ' })).id;
  const proField = await post(`/api/functions/${w.fn}/fields`, { label: 'Loại bằng', type: 'catalog', options: { catalogId: levelCatalog } });
  w.proKey = proField.key;
  const majorCatalog = (await post(`/api/functions/${w.fn}/catalogs`, { name: 'Chuyên ngành' })).id;
  w.qlbv = (await post(`/api/catalogs/${majorCatalog}/items`, { code: 'QLBV', name: 'Quản lý bệnh viện' })).id;
  w.noi = (await post(`/api/catalogs/${majorCatalog}/items`, { code: 'NOI', name: 'Nội khoa' })).id;
  const majorField = await post(`/api/functions/${w.fn}/fields`, { label: 'Chuyên ngành', type: 'catalog', options: { catalogId: majorCatalog } });
  w.majorKey = majorField.key;
  w.majorFieldId = majorField.id;
  const src = await admin.agent.put('/api/planning/criteria-sources/PRO').send({
    functionId: w.fn, fieldId: proField.id, ranks: [{ catalogItemId: w.dh, rankValue: 3 }, { catalogItemId: w.ths, rankValue: 4 }],
  });
  expect(src.status, src.text).toBe(200);

  // Nhóm mặc định: từ Đại học (không chuyên ngành). Nhóm "Cận lâm sàng" (D1): từ Thạc sĩ, chuyên ngành QLBV.
  expect((await admin.agent.put(`/api/position-standards/${w.pho}/groups/default`).send(standardBody([{ minItemId: w.dh, majorItemIds: [] }]))).status).toBe(200);
  const group = await admin.agent.post(`/api/position-standards/${w.pho}/groups`).send({
    name: 'Cận lâm sàng', departmentIds: [w.d1], ...standardBody([{ minItemId: w.ths, majorItemIds: [w.qlbv] }]),
  });
  expect(group.status, group.text).toBe(201);
  w.groupId = group.body.groupId;

  await addPerson('A', { position: w.pho, department: w.d1 }, [{ level: w.ths, major: w.qlbv }]);
  await addPerson('B', { position: w.pho, department: w.d1 }, [{ level: w.dh, major: w.qlbv }]);
  await addPerson('C', { position: w.pho, department: w.d2 }, [{ level: w.dh }]);
  await addPerson('E', { position: w.pho, department: w.d1 }, [{ level: w.ths, major: w.noi }, { level: w.dh, major: w.qlbv }]);
  await addPerson('F', { position: w.pho, department: w.d1 }, [{ level: w.ths }]);
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('CS3-B05 rà soát theo nhóm khoa/phòng', () => {
  it('khoa/phòng thuộc nhóm tự đặt → dùng tiêu chí nhóm đó; standard là GroupDto; cấp lấy từ position.rankLevel', async () => {
    const body = await review(w.pho, w.d1);
    expect(body.standardConfigured).toBe(true);
    expect(body.standard).toMatchObject({ id: w.groupId, isDefault: false, name: 'Cận lâm sàng', configured: true, proOptions: [{ minItemId: w.ths, majorItemIds: [w.qlbv] }] });
    expect(body.position).toMatchObject({ id: w.pho, rankLevel: 2, name: 'Phó trưởng khoa' });
    expect(codes(body.qualified.sameDepartment)).toEqual(['A']);
    expect(codes(body.notQualified)).toEqual(['B', 'E', 'F']);
  });

  it('khoa/phòng không thuộc nhóm nào → nhóm mặc định', async () => {
    const body = await review(w.pho, w.d2);
    expect(body.standard).toMatchObject({ isDefault: true, name: 'Các khoa/phòng còn lại', configured: true, proOptions: [{ minItemId: w.dh, majorItemIds: [] }] });
    expect(codes(body.qualified.sameDepartment)).toEqual(['C']);
  });

  it('ứng viên cấp tương đương ở khoa khác được xét theo nhóm của khoa đang rà soát (CS3-Q4), không theo khoa trên dòng quy hoạch', async () => {
    const atD2 = await review(w.pho, w.d2);
    // B (quy hoạch tại D1, chỉ Đại học) đạt theo nhóm mặc định của D2; A, E, F cũng đạt vì D2 không yêu cầu chuyên ngành.
    expect(codes(atD2.qualified.equivalentElsewhere)).toEqual(['A', 'B', 'E', 'F']);
    const atD1 = await review(w.pho, w.d1);
    // C (quy hoạch tại D2, chỉ Đại học) bị xét theo nhóm Cận lâm sàng của D1 nên không đạt và không có trong danh sách nào.
    expect(all(atD1).some((p) => p.staffCode === 'C')).toBe(false);
  });

  it('trình độ và chuyên ngành ghép trên cùng bản ghi (dòng 4 bảng 11.4): Thạc sĩ–Nội khoa + Đại học–QLBV → không đạt', async () => {
    const body = await review(w.pho, w.d1);
    const c = pro(body, 'E');
    expect(c?.status).toBe('FAIL');
    expect(c?.reason).toBe('Chưa có bằng từ Thạc sĩ trở lên thuộc chuyên ngành Quản lý bệnh viện; đang có: Thạc sĩ – Nội khoa, Đại học – Quản lý bệnh viện');
  });

  it('văn bằng chưa nhập chuyên ngành → NO_DATA (INSUFFICIENT_DATA), nêu rõ văn bằng nào', async () => {
    const body = await review(w.pho, w.d1);
    expect(pro(body, 'F')).toMatchObject({ status: 'NO_DATA', reason: 'Thạc sĩ chưa nhập chuyên ngành' });
    expect(all(body).find((p) => p.staffCode === 'F')?.overall).toBe('INSUFFICIENT_DATA');
  });

  it('chuyên ngành bị ẩn hoặc xóa mềm vẫn khớp theo id', async () => {
    await getDb().updateTable('function_catalog_items').set({ is_active: 0 }).where('id', '=', w.qlbv).execute();
    expect(codes((await review(w.pho, w.d1)).qualified.sameDepartment)).toEqual(['A']);
    await getDb().updateTable('function_catalog_items').set({ is_active: 1, deleted_at: new Date().toISOString() }).where('id', '=', w.qlbv).execute();
    expect(codes((await review(w.pho, w.d1)).qualified.sameDepartment)).toEqual(['A']);
    await getDb().updateTable('function_catalog_items').set({ deleted_at: null }).where('id', '=', w.qlbv).execute();
  });

  it('nguồn chuyên ngành mất → PA có chuyên ngành NO_DATA "Chưa có danh mục Chuyên ngành"; nhóm không chọn chuyên ngành không bị ảnh hưởng', async () => {
    await getDb().updateTable('function_fields').set({ deleted_at: new Date().toISOString() }).where('id', '=', w.majorFieldId).execute();
    try {
      const atD1 = await review(w.pho, w.d1);
      expect(pro(atD1, 'A')).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có danh mục Chuyên ngành' });
      expect(codes(atD1.qualified.sameDepartment)).toEqual([]);
      expect(codes((await review(w.pho, w.d2)).qualified.sameDepartment)).toEqual(['C']);
    } finally {
      await getDb().updateTable('function_fields').set({ deleted_at: null }).where('id', '=', w.majorFieldId).execute();
    }
    expect(codes((await review(w.pho, w.d1)).qualified.sameDepartment)).toEqual(['A']);
  });

  it('nhóm mặc định chưa khai báo → standardConfigured=false, mọi tiêu chí NOT_REQUIRED, kể cả khi chức vụ có nhóm tự đặt khác', async () => {
    const grp = await admin.agent.post(`/api/position-standards/${w.pho2}/groups`).send({ name: 'Riêng', departmentIds: [w.d1], ...standardBody([{ minItemId: w.ths, majorItemIds: [] }]) });
    expect(grp.status, grp.text).toBe(201);
    await addPerson('G', { position: w.pho2, department: w.d1 }, []);
    await addPerson('H', { position: w.pho2, department: w.d2 }, []);
    const atD2 = await review(w.pho2, w.d2);
    expect(atD2.standardConfigured).toBe(false);
    expect(atD2.standard).toMatchObject({ id: null, isDefault: true, name: 'Các khoa/phòng còn lại', configured: false, proOptions: [] });
    expect(codes(atD2.qualified.sameDepartment)).toEqual(['H']);
    expect(pro(atD2, 'H')?.status).toBe('NOT_REQUIRED');
    const atD1 = await review(w.pho2, w.d1);
    expect(atD1.standardConfigured).toBe(true);
    expect(atD1.standard.name).toBe('Riêng');
    expect(codes(atD1.notQualified)).toEqual(['G']);
    expect(pro(atD1, 'G')?.status).toBe('NO_DATA');
  });

  it('2 phương án: có dữ liệu cả hai thì đạt 1 trong 2; xóa nhóm thì khoa/phòng dùng lại nhóm mặc định', async () => {
    const updated = await admin.agent.put(`/api/position-standards/${w.pho}/groups/${w.groupId}`).send({
      name: 'Cận lâm sàng', departmentIds: [w.d1], ...standardBody([{ minItemId: w.ths, majorItemIds: [w.qlbv] }, { minItemId: w.dh, majorItemIds: [w.noi] }]), version: 1,
    });
    expect(updated.status, updated.text).toBe(200);
    const body = await review(w.pho, w.d1);
    expect(codes(body.qualified.sameDepartment)).toEqual(['A', 'E']);
    expect(pro(body, 'B')).toMatchObject({ status: 'FAIL' });
    expect(pro(body, 'F')).toMatchObject({ status: 'NO_DATA', reason: 'Thạc sĩ chưa nhập chuyên ngành', warnings: [] });
    const del = await admin.agent.delete(`/api/position-standards/${w.pho}/groups/${w.groupId}`).send({ version: 2 });
    expect(del.status, del.text).toBe(200);
    const after = await review(w.pho, w.d1);
    expect(after.standard).toMatchObject({ isDefault: true, name: 'Các khoa/phòng còn lại' });
    expect(codes(after.qualified.sameDepartment)).toEqual(['A', 'B', 'E', 'F']);
  });

  it('xuất Excel: sheet "Tiêu chuẩn áp dụng" nêu nhóm áp dụng và tiêu chí bằng tên mục', async () => {
    const group = await admin.agent.post(`/api/position-standards/${w.pho}/groups`).send({
      name: 'Nhóm xuất', departmentIds: [w.d1], ...standardBody([{ minItemId: w.ths, majorItemIds: [w.qlbv, w.noi] }]),
    });
    expect(group.status, group.text).toBe(201);
    const res = await user.agent.get(`/api/appointment/review/export?positionId=${w.pho}&departmentId=${w.d1}`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body as Buffer);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['Đạt tiêu chuẩn', 'Chưa đạt', 'Tiêu chuẩn áp dụng']);
    const rows: string[][] = [];
    wb.getWorksheet('Tiêu chuẩn áp dụng')!.eachRow((row) => rows.push((row.values as unknown[]).slice(1).map((v) => String(v ?? ''))));
    expect(rows).toEqual([
      ['Mục', 'Nội dung'], ['Chức vụ', 'Phó trưởng khoa'], ['Khoa/phòng', 'Khoa D1'], ['Nhóm tiêu chuẩn', 'Nhóm xuất'],
      ['Trình độ chuyên môn', 'tối thiểu Thạc sĩ (chuyên ngành: Quản lý bệnh viện, Nội khoa)'],
      ['Lý luận chính trị', 'Không yêu cầu'], ['Chứng chỉ quản lý', 'Không yêu cầu'], ['Kinh nghiệm cấp liền kề', 'Không yêu cầu'],
    ]);
    const notQualified: string[][] = [];
    wb.getWorksheet('Chưa đạt')!.eachRow((row) => notQualified.push((row.values as unknown[]).slice(1).map((v) => String(v ?? ''))));
    expect(notQualified[0]).toEqual(['Mã CBVC', 'Họ và tên', 'Khoa/phòng', 'Quy hoạch', 'Kết luận', 'Trình độ chuyên môn', 'Lý luận chính trị', 'Chứng chỉ quản lý', 'Kinh nghiệm cấp liền kề', 'Lý do', 'Cảnh báo']);
  });
});
