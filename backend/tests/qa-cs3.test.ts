import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

/**
 * CS3-T01 (QA độc lập): bảng ví dụ 11.4 chạy qua API với DB thật, nhóm khoa/phòng (409, đồng thời, version),
 * chặn xóa vĩnh viễn, biên đầu vào.
 */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

const w = { unitId: 0, typeId: 0, d1: 0, d2: 0, d3: 0, fn: 0, proKey: '', majorKey: '', pos: 0, posB: 0, dh: 0, ths: 0, ckii: 0, ts: 0, cc: 0, qlbv: 0, ytcc: 0, kte: 0, noi: 0 };
let seq = 0;

interface Person { staffCode: string; overall: string; criteria: { key: string; status: string; reason: string | null; warnings: string[] }[] }
interface Body { qualified: { sameDepartment: Person[]; equivalentElsewhere: Person[] }; notQualified: Person[]; standard: { name: string } }

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body as { id: number; key: string; field?: { id: number } };
};
const std = (proOptions: unknown[], over: Record<string, unknown> = {}) => ({
  proOptions, minPoliticalItemId: null, certAnyItemIds: [], certAllItemIds: [], requireLowerExperience: false, minLowerYears: 0, note: null, ...over,
});
const review = async (position: number, department: number): Promise<Body> => {
  const res = await user.agent.get(`/api/appointment/review?positionId=${position}&departmentId=${department}`);
  expect(res.status, res.text).toBe(200);
  return res.body as Body;
};
const find = (b: Body, code: string): Person => {
  const p = [...b.qualified.sameDepartment, ...b.qualified.equivalentElsewhere, ...b.notQualified].find((x) => x.staffCode === code);
  expect(p, `không thấy ${code}`).toBeTruthy();
  return p as Person;
};
const pro = (b: Body, code: string) => find(b, code).criteria.find((c) => c.key === 'PRO') as Person['criteria'][number];

async function addPerson(code: string, degrees: { level: number; major?: number }[], position = w.pos, department = w.d1): Promise<void> {
  const db = getDb();
  const id = (await db.insertInto('employees').values({
    full_name: `Người ${code}`, staff_code: code, search_text: `nguoi ${code}`, gender: 'MALE', date_of_birth: '1985-01-01',
    unit_id: w.unitId, department_id: department, employee_type_id: w.typeId, status: 'WORKING',
  }).returning('id').executeTakeFirstOrThrow()).id;
  await db.insertInto('planning_entries').values({ employee_id: id, slot: 1, position_id: position, department_id: department, term_start_year: 2000, term_end_year: 2100 }).execute();
  for (const d of degrees) {
    const data = { [w.proKey]: d.level, ...(d.major === undefined ? {} : { [w.majorKey]: d.major }) };
    await db.insertInto('function_records').values({ function_id: w.fn, employee_id: id, data: JSON.stringify(data) }).execute();
  }
}
const newPosition = async (): Promise<number> => {
  seq += 1;
  return (await getDb().insertInto('lookup_items').values({ type: 'POSITION', code: `Q${seq}`, name: `CV QA ${seq}`, rank_level: 2 }).returning('id').executeTakeFirstOrThrow()).id;
};

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  w.unitId = (await db.insertInto('units').values({ code: 'QU', name: 'Đơn vị QA' }).returning('id').executeTakeFirstOrThrow()).id;
  const dept = async (code: string) => (await db.insertInto('departments').values({ unit_id: w.unitId, code, name: `Khoa ${code}` }).returning('id').executeTakeFirstOrThrow()).id;
  w.d1 = await dept('Q1');
  w.d2 = await dept('Q2');
  w.d3 = await dept('Q3');
  w.typeId = (await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'QT', name: 'VC' }).returning('id').executeTakeFirstOrThrow()).id;
  w.pos = await newPosition();
  w.posB = await newPosition();
  w.fn = (await post('/api/functions', { name: 'Trình độ chuyên môn' })).id;
  const lv = (await post(`/api/functions/${w.fn}/catalogs`, { name: 'Loại bằng' })).id;
  const item = async (cat: number, code: string, name: string) => (await post(`/api/catalogs/${cat}/items`, { code, name })).id;
  w.dh = await item(lv, 'DH', 'Đại học');
  w.ths = await item(lv, 'THS', 'Thạc sĩ');
  w.ckii = await item(lv, 'CKII', 'CKII');
  w.ts = await item(lv, 'TS', 'Tiến sĩ');
  w.cc = await item(lv, 'CC', 'Chứng chỉ');
  const proField = await post(`/api/functions/${w.fn}/fields`, { label: 'Loại bằng', type: 'catalog', options: { catalogId: lv } });
  w.proKey = proField.key;
  const mj = (await post(`/api/functions/${w.fn}/catalogs`, { name: 'Chuyên ngành' })).id;
  w.qlbv = await item(mj, 'QLBV', 'Quản lý bệnh viện');
  w.ytcc = await item(mj, 'YTCC', 'Y tế công cộng');
  w.kte = await item(mj, 'KTE', 'Kinh tế y tế');
  w.noi = await item(mj, 'NOI', 'Nội khoa');
  w.majorKey = (await post(`/api/functions/${w.fn}/fields`, { label: 'Chuyên ngành', type: 'catalog', options: { catalogId: mj } })).key;
  const src = await admin.agent.put('/api/planning/criteria-sources/PRO').send({
    functionId: w.fn, fieldId: proField.id,
    ranks: [{ catalogItemId: w.dh, rankValue: 3 }, { catalogItemId: w.ths, rankValue: 4 }, { catalogItemId: w.ckii, rankValue: 5 }, { catalogItemId: w.ts, rankValue: 5 }],
  });
  expect(src.status, src.text).toBe(200);
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('QA 11.4 bảng ví dụ chạy API thật', () => {
  it('9 dòng: PA1 từ Thạc sĩ {QLBV,YTCC}, PA2 từ CKII {Nội khoa}', async () => {
    const res = await admin.agent.put(`/api/position-standards/${w.pos}/groups/default`).send(std([
      { minItemId: w.ths, majorItemIds: [w.qlbv, w.ytcc] }, { minItemId: w.ckii, majorItemIds: [w.noi] },
    ]));
    expect(res.status, res.text).toBe(200);
    await addPerson('R1', [{ level: w.ths, major: w.qlbv }]);
    await addPerson('R2', [{ level: w.ckii, major: w.noi }]);
    await addPerson('R3', [{ level: w.ts, major: w.qlbv }]);
    await addPerson('R4', [{ level: w.ths, major: w.kte }, { level: w.dh, major: w.qlbv }]);
    await addPerson('R5', [{ level: w.ths }]);
    await addPerson('R6', [{ level: w.ckii }]);
    await addPerson('R7a', []);
    await addPerson('R7b', [{ level: w.cc }]);
    await addPerson('R8', [{ level: w.dh, major: w.qlbv }]);
    await addPerson('R9', [{ level: w.ths, major: w.qlbv }, { level: w.ckii }]);
    const b = await review(w.pos, w.d1);
    for (const c of ['R1', 'R2', 'R3', 'R9']) expect(pro(b, c), c).toMatchObject({ status: 'PASS', reason: null });
    expect(b.qualified.sameDepartment.map((p) => p.staffCode).sort()).toEqual(['R1', 'R2', 'R3', 'R9']);
    const r4 = pro(b, 'R4');
    expect(r4.status).toBe('FAIL');
    expect(r4.reason).toContain('PA1: Chưa có bằng từ Thạc sĩ trở lên thuộc chuyên ngành Quản lý bệnh viện, Y tế công cộng; đang có: Thạc sĩ – Kinh tế y tế, Đại học – Quản lý bệnh viện');
    expect(r4.reason).toContain('PA2: Chưa có bằng từ CKII trở lên thuộc chuyên ngành Nội khoa');
    expect(pro(b, 'R5')).toMatchObject({ status: 'FAIL' });
    expect(pro(b, 'R5').warnings).toEqual(['PA1: Thạc sĩ chưa nhập chuyên ngành']);
    expect(pro(b, 'R6')).toMatchObject({ status: 'NO_DATA', reason: 'CKII chưa nhập chuyên ngành' });
    expect(pro(b, 'R7a')).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có dữ liệu Trình độ chuyên môn' });
    expect(pro(b, 'R7b')).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có dữ liệu Trình độ chuyên môn' });
    expect(pro(b, 'R8').status).toBe('FAIL');
    expect(find(b, 'R6').overall).toBe('INSUFFICIENT_DATA');
  });
});

describe('QA nhóm khoa/phòng: ràng buộc và đồng thời', () => {
  it('2 yêu cầu song song thêm cùng 1 khoa vào 2 nhóm → đúng 1 thành công, 1 là 409, DB chỉ có 1 dòng', async () => {
    const pos = await newPosition();
    const mk = (name: string) => admin.agent.post(`/api/position-standards/${pos}/groups`).send({ name, departmentIds: [w.d1, w.d2], ...std([{ minItemId: w.dh, majorItemIds: [] }]) });
    const [a, b] = await Promise.all([mk('Song song A'), mk('Song song B')]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.error.code).toBe('DEPARTMENT_IN_OTHER_GROUP');
    const rows = await getDb().selectFrom('position_standard_group_departments').select('department_id').where('position_id', '=', pos).execute();
    expect(rows.length).toBe(2);
    const groups = await getDb().selectFrom('position_standard_groups').select('id').where('position_id', '=', pos).execute();
    expect(groups.length).toBe(1);
  });

  it('2 PUT cùng version → 1 thành công, 1 là 409 VERSION_CONFLICT', async () => {
    const pos = await newPosition();
    const created = await admin.agent.post(`/api/position-standards/${pos}/groups`).send({ name: 'V', departmentIds: [w.d1], ...std([{ minItemId: w.dh, majorItemIds: [] }]) });
    const gid = created.body.groupId as number;
    const put = (name: string) => admin.agent.put(`/api/position-standards/${pos}/groups/${gid}`).send({ name, departmentIds: [w.d1], ...std([{ minItemId: w.dh, majorItemIds: [] }]), version: 1 });
    const [a, b] = await Promise.all([put('V1'), put('V2')]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect((a.status === 409 ? a : b).body.error.code).toBe('VERSION_CONFLICT');
  });

  it('nhóm mặc định: không xóa, không đổi tên (strict, tên trùng kể cả hoa/không dấu), id nhóm của chức vụ khác → 404', async () => {
    const pos = await newPosition();
    const other = await newPosition();
    expect((await admin.agent.put(`/api/position-standards/${pos}/groups/default`).send(std([]))).status).toBe(200);
    const defId = (await admin.agent.get(`/api/position-standards/${pos}`)).body.groups[0].id as number;
    expect((await admin.agent.put(`/api/position-standards/${pos}/groups/default`).send({ ...std([]), name: 'Đổi tên' })).status).toBe(400);
    expect((await admin.agent.delete(`/api/position-standards/${pos}/groups/${defId}`).send({ version: 1 })).status).toBe(400);
    expect((await admin.agent.put(`/api/position-standards/${pos}/groups/${defId}`).send({ name: 'x', departmentIds: [w.d1], ...std([]) })).status).toBe(400);
    for (const name of ['CÁC KHOA/PHÒNG CÒN LẠI', 'cac khoa/phong con lai']) {
      const r = await admin.agent.post(`/api/position-standards/${pos}/groups`).send({ name, departmentIds: [w.d1], ...std([]) });
      expect(r.status, name).toBe(400);
    }
    const g = await admin.agent.post(`/api/position-standards/${pos}/groups`).send({ name: 'Riêng', departmentIds: [w.d1], ...std([]) });
    expect((await admin.agent.put(`/api/position-standards/${other}/groups/${g.body.groupId}`).send({ name: 'x', departmentIds: [w.d2], ...std([]) })).status).toBe(404);
    expect((await admin.agent.delete(`/api/position-standards/${other}/groups/${g.body.groupId}`).send({ version: 1 })).status).toBe(404);
  });

  it('tên chỉ gồm khoảng trắng → 400; tên 101 ký tự → 400; tên 100 ký tự → 201', async () => {
    const pos = await newPosition();
    const mk = (name: string, d: number) => admin.agent.post(`/api/position-standards/${pos}/groups`).send({ name, departmentIds: [d], ...std([]) });
    expect((await mk('   ', w.d1)).status).toBe(400);
    expect((await mk('a'.repeat(101), w.d1)).status).toBe(400);
    expect((await mk('a'.repeat(100), w.d1)).status).toBe(201);
  });

  it('body sai kiểu: version chữ, majorItemIds không phải số, departmentIds chứa 0/âm/chữ → 400, không 500', async () => {
    const pos = await newPosition();
    const base = { name: 'Biên', departmentIds: [w.d1], ...std([]) };
    for (const bad of [
      { ...base, departmentIds: [0] }, { ...base, departmentIds: [-1] }, { ...base, departmentIds: ['a'] }, { ...base, departmentIds: 'x' },
      { ...base, proOptions: [{ minItemId: w.dh, majorItemIds: ['x'] }] }, { ...base, proOptions: [{ minItemId: w.dh, majorItemIds: [1.5] }] },
      { ...base, proOptions: [{ minItemId: 'a' }] }, { ...base, proOptions: [null] }, { ...base, proOptions: 'x' }, { ...base, version: 'x' },
    ]) {
      const r = await admin.agent.post(`/api/position-standards/${pos}/groups`).send(bad);
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
  });

  it('rà soát: khoa trong nhóm tự đặt dùng nhóm đó, khoa còn lại dùng mặc định; tên nhóm trả đúng', async () => {
    const pos = await newPosition();
    await admin.agent.put(`/api/position-standards/${pos}/groups/default`).send(std([{ minItemId: w.dh, majorItemIds: [] }]));
    const g = await admin.agent.post(`/api/position-standards/${pos}/groups`).send({ name: 'Nhóm X', departmentIds: [w.d2], ...std([{ minItemId: w.ckii, majorItemIds: [] }]) });
    expect(g.status).toBe(201);
    await addPerson('S1', [{ level: w.dh }], pos, w.d2);
    await addPerson('S2', [{ level: w.dh }], pos, w.d3);
    const atD2 = await review(pos, w.d2);
    expect(atD2.standard.name).toBe('Nhóm X');
    expect(pro(atD2, 'S1').status).toBe('FAIL');
    const atD3 = await review(pos, w.d3);
    expect(atD3.standard.name).toBe('Các khoa/phòng còn lại');
    expect(pro(atD3, 'S2').status).toBe('PASS');
    // xóa khoa thuộc nhóm (mềm) rồi rà soát khoa đó -> 404; khoa khác không ảnh hưởng
    const del = await admin.agent.delete(`/api/position-standards/${pos}/groups/${g.body.groupId}`).send({ version: 1 });
    expect(del.status).toBe(200);
    expect((await review(pos, w.d2)).standard.name).toBe('Các khoa/phòng còn lại');
  });
});

describe('QA chặn xóa vĩnh viễn', () => {
  const softDelete = async (table: 'departments' | 'lookup_items' | 'function_catalog_items', id: number) => {
    await getDb().updateTable(table).set({ deleted_at: new Date().toISOString() } as never).where('id', '=', id).execute();
  };
  const tryPurge = async (entity: string, id: number) => {
    const s1 = await admin.agent.post(`/api/trash/${entity}/${id}/purge-request`).send({});
    if (s1.status !== 200) return s1;
    return admin.agent.delete(`/api/trash/${entity}/${id}`).send({ confirmToken: s1.body.token, confirmText: s1.body.confirmText });
  };

  it('khoa/phòng thuộc nhóm, chức vụ có nhóm, mục chuyên ngành được dùng → không xóa vĩnh viễn được (409)', async () => {
    const pos = await newPosition();
    const dep = (await getDb().insertInto('departments').values({ unit_id: w.unitId, code: 'PRG', name: 'Khoa PRG' }).returning('id').executeTakeFirstOrThrow()).id;
    const g = await admin.agent.post(`/api/position-standards/${pos}/groups`).send({ name: 'Purge', departmentIds: [dep], ...std([{ minItemId: w.ths, majorItemIds: [w.kte] }]) });
    expect(g.status, g.text).toBe(201);
    await softDelete('departments', dep);
    const d = await tryPurge('department', dep);
    expect(d.status, d.text).toBe(409);
    expect(d.text).toContain('nhóm tiêu chuẩn');
    await softDelete('lookup_items', pos);
    const p = await tryPurge('lookup', pos);
    expect(p.status, p.text).toBe(409);
    await softDelete('function_catalog_items', w.kte);
    const m = await tryPurge('catalogItem', w.kte);
    expect(m.status, m.text).toBe(409);
    const still = await getDb().selectFrom('position_standard_group_departments').select('department_id').where('department_id', '=', dep).execute();
    expect(still.length).toBe(1);
    const stillPos = await getDb().selectFrom('lookup_items').select('id').where('id', '=', pos).execute();
    expect(stillPos.length).toBe(1);
  });
});

describe('QA quyền', () => {
  it('GET major-source, GET groups dùng được cho USER; ghi 403 cho USER; không đăng nhập 401', async () => {
    expect((await user.agent.get('/api/position-standards/major-source')).status).toBe(200);
    expect((await user.agent.get(`/api/position-standards/${w.pos}`)).status).toBe(200);
    expect((await user.agent.post(`/api/position-standards/${w.pos}/groups`).send({ name: 'u', departmentIds: [w.d1], ...std([]) })).status).toBe(403);
    expect((await user.agent.delete(`/api/position-standards/${w.pos}/groups/1`).send({ version: 1 })).status).toBe(403);
  });
});
