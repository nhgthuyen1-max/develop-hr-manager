import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let unitId: number;
let deptA: number;
let deptB: number;
let hiddenDept: number;
let typeId: number;
let counter = 0;
const positions: Record<string, number> = {};
let fileId: number;

const pdf = (text: string): Buffer => Buffer.from(`%PDF-1.4 ${text}`);
const insertPosition = async (code: string, rank: number | null, active = 1): Promise<number> =>
  (await getDb().insertInto('lookup_items').values({ type: 'POSITION', code, name: `Chức vụ ${code}`, rank_level: rank, is_active: active as 0 | 1 }).returning('id').executeTakeFirstOrThrow()).id;
const newEmployee = async (status: 'WORKING' | 'LEFT' = 'WORKING'): Promise<number> => {
  counter += 1;
  return (await getDb().insertInto('employees').values({
    full_name: `Nhân sự QH ${counter}`, staff_code: `QH${counter}`, search_text: `nhan su qh ${counter} qh${counter}`, gender: 'MALE',
    date_of_birth: '1990-01-01', unit_id: unitId, department_id: deptA, employee_type_id: typeId, status,
  }).returning('id').executeTakeFirstOrThrow()).id;
};
const body = (positionId: number, departmentId: number, extra: Record<string, unknown> = {}) =>
  ({ positionId, departmentId, termStartYear: 2025, termEndYear: 2030, ...extra });
const create = (employeeId: number, payload: Record<string, unknown>) => admin.agent.post(`/api/employees/${employeeId}/planning-entries`).send(payload);
const removeEntry = async (id: number) => {
  const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'planningEntry', id });
  if (step1.status !== 200) return step1;
  return admin.agent.delete(`/api/planning-entries/${id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
};

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  unitId = (await db.insertInto('units').values({ code: 'PU', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow()).id;
  const dept = async (code: string, active = 1) =>
    (await db.insertInto('departments').values({ unit_id: unitId, code, name: `Khoa ${code}`, is_active: active as 0 | 1 }).returning('id').executeTakeFirstOrThrow()).id;
  deptA = await dept('A');
  deptB = await dept('B');
  hiddenDept = await dept('H', 0);
  typeId = (await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'PT', name: 'VC' }).returning('id').executeTakeFirstOrThrow()).id;
  positions.head = await insertPosition('P_HEAD', 2);
  positions.deputy = await insertPosition('P_DEP', 3);
  positions.third = await insertPosition('P_THIRD', 4);
  positions.fourth = await insertPosition('P_FOURTH', 5);
  positions.hidden = await insertPosition('P_HID', 2, 0);
  positions.norank = await insertPosition('P_NO', null);
  positions.none = (await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'KHONG', name: 'Không' }).returning('id').executeTakeFirstOrThrow()).id;
  fileId = (await user.agent.post('/api/library').attach('file', pdf('qd'), 'qd.pdf')).body.id;
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('QH-US6 tạo', () => {
  it('hợp lệ → 201 có slot 1, 2, 3; audit CREATE; version 1', async () => {
    const emp = await newEmployee();
    const first = await user.agent.post(`/api/employees/${emp}/planning-entries`).send(body(positions.head, deptA, { decisionNo: ' 12/QĐ ', libraryFileId: fileId }));
    expect(first.status, first.text).toBe(201);
    expect(first.body).toMatchObject({ slot: 1, version: 1, decisionNo: '12/QĐ', libraryFile: { id: fileId, name: 'qd.pdf' }, positionId: positions.head, rankLevel: 2 });
    expect((await create(emp, body(positions.deputy, deptA))).body.slot).toBe(2);
    expect((await create(emp, body(positions.head, deptB))).body.slot).toBe(3);
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'planningEntry').where('entity_id', '=', first.body.id).executeTakeFirstOrThrow();
    expect(log).toMatchObject({ action: 'CREATE', employee_id: emp });
    const list = await user.agent.get(`/api/employees/${emp}/planning-entries`);
    expect(list.body.data.map((e: { slot: number }) => e.slot)).toEqual([1, 2, 3]);
  });

  it('đủ 3 → 409 PLANNING_LIMIT; 2 request đồng thời chỉ 1 thành công', async () => {
    const full = await newEmployee();
    await create(full, body(positions.head, deptA));
    await create(full, body(positions.deputy, deptA));
    await create(full, body(positions.third, deptA));
    const res = await create(full, body(positions.fourth, deptA));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PLANNING_LIMIT');

    const emp = await newEmployee();
    await create(emp, body(positions.head, deptA));
    await create(emp, body(positions.deputy, deptA));
    const results = await Promise.all([create(emp, body(positions.third, deptA)), create(emp, body(positions.fourth, deptA))]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)?.body.error.code).toBe('PLANNING_LIMIT');
  });

  it('trùng chức vụ + khoa/phòng → 409 PLANNING_DUPLICATE', async () => {
    const emp = await newEmployee();
    await create(emp, body(positions.head, deptA));
    const res = await create(emp, body(positions.head, deptA));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PLANNING_DUPLICATE');
  });

  it('dữ liệu sai → 400 (Không, không cấp, ẩn, khoa/phòng ẩn/không có, năm, tệp)', async () => {
    const emp = await newEmployee();
    const bad: Record<string, unknown>[] = [
      body(positions.none, deptA), body(positions.norank, deptA), body(positions.hidden, deptA), body(999999, deptA),
      body(positions.head, hiddenDept), body(positions.head, 999999),
      body(positions.head, deptA, { termStartYear: 2031 }), body(positions.head, deptA, { termStartYear: 1999 }), body(positions.head, deptA, { termEndYear: 2101 }),
      body(positions.head, deptA, { termStartYear: 2025.5 }), body(positions.head, deptA, { libraryFileId: 999999 }),
      body(positions.head, deptA, { decisionNo: 'x'.repeat(101) }), { departmentId: deptA, termStartYear: 2025, termEndYear: 2026 },
    ];
    for (const payload of bad) expect((await create(emp, payload)).status, JSON.stringify(payload)).toBe(400);
    expect((await user.agent.get(`/api/employees/${emp}/planning-entries`)).body.data).toEqual([]);
  });

  it('tệp thư viện đã xóa mềm → 400; nhân sự nghỉ việc → 400; không có nhân sự → 404; chưa đăng nhập → 401', async () => {
    const gone = (await user.agent.post('/api/library').attach('file', pdf('gone'), 'gone.pdf')).body.id;
    await getDb().updateTable('library_files').set({ deleted_at: new Date().toISOString() }).where('id', '=', gone).execute();
    const emp = await newEmployee();
    expect((await create(emp, body(positions.head, deptA, { libraryFileId: gone }))).status).toBe(400);
    expect((await create(await newEmployee('LEFT'), body(positions.head, deptA))).status).toBe(400);
    expect((await create(999999, body(positions.head, deptA))).status).toBe(404);
    expect((await ctx.anonymous().post(`/api/employees/${emp}/planning-entries`).send(body(positions.head, deptA))).status).toBe(401);
  });
});

describe('QH-US6 sửa', () => {
  it('đổi nhiệm kỳ → version + 1, audit UPDATE chỉ trường đổi; không đổi gì → không tăng version', async () => {
    const emp = await newEmployee();
    const created = (await create(emp, body(positions.head, deptA))).body;
    const url = `/api/employees/${emp}/planning-entries/${created.id}`;
    const res = await user.agent.patch(url).send({ termEndYear: 2032, decisionNo: '99', libraryFileId: fileId, version: 1 });
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ termEndYear: 2032, decisionNo: '99', version: 2, slot: 1, libraryFile: { id: fileId } });
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'planningEntry').where('entity_id', '=', created.id).where('action', '=', 'UPDATE').executeTakeFirstOrThrow();
    expect(Object.keys(JSON.parse(log.after as string)).sort()).toEqual(['decisionNo', 'libraryFileId', 'termEndYear']);
    expect((await user.agent.patch(url).send({ termEndYear: 2032, version: 2 })).body.version).toBe(2);
    const cleared = await user.agent.patch(url).send({ decisionNo: null, libraryFileId: null, version: 2 });
    expect(cleared.body).toMatchObject({ decisionNo: null, libraryFile: null, version: 3 });
  });

  it('version cũ → 409; trùng → 409; năm sai → 400; sai nhân sự/mục → 404; nghỉ việc → 400', async () => {
    const emp = await newEmployee();
    const a = (await create(emp, body(positions.head, deptA))).body;
    await create(emp, body(positions.head, deptB));
    const url = `/api/employees/${emp}/planning-entries/${a.id}`;
    const stale = await user.agent.patch(url).send({ termEndYear: 2031, version: 7 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    const dup = await user.agent.patch(url).send({ departmentId: deptB, version: 1 });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('PLANNING_DUPLICATE');
    expect((await user.agent.patch(url).send({ termEndYear: 2020, version: 1 })).status).toBe(400);
    expect((await user.agent.patch(url).send({ positionId: positions.none, version: 1 })).status).toBe(400);
    expect((await user.agent.patch(url).send({ termEndYear: 2031 })).status).toBe(400);
    expect((await user.agent.patch(`/api/employees/${emp}/planning-entries/999999`).send({ termEndYear: 2031, version: 1 })).status).toBe(404);
    expect((await user.agent.patch(`/api/employees/${await newEmployee()}/planning-entries/${a.id}`).send({ termEndYear: 2031, version: 1 })).status).toBe(404);
    await getDb().updateTable('employees').set({ status: 'LEFT' }).where('id', '=', emp).execute();
    expect((await user.agent.patch(url).send({ termEndYear: 2031, version: 1 })).status).toBe(400);
  });
});

describe('QH-US6 xóa & khôi phục', () => {
  it('USER 403; ADMIN xóa 2 bước, không xóa tệp, giải phóng slot; khôi phục', async () => {
    const emp = await newEmployee();
    const e1 = (await create(emp, body(positions.head, deptA, { libraryFileId: fileId }))).body;
    const step1 = await user.agent.post('/api/delete-requests').send({ entity: 'planningEntry', id: e1.id });
    expect(step1.status).toBe(403);
    const adminStep1 = await admin.agent.post('/api/delete-requests').send({ entity: 'planningEntry', id: e1.id });
    expect(adminStep1.status).toBe(200);
    expect(adminStep1.body.impact).toContain('tệp đính kèm trong thư viện được giữ nguyên');
    expect((await admin.agent.delete(`/api/planning-entries/${e1.id}`).send({ confirmToken: 'sai', confirmText: String(e1.id) })).status).toBe(400);
    expect((await removeEntry(e1.id)).status).toBe(200);
    expect(await getDb().selectFrom('library_files').select('deleted_at').where('id', '=', fileId).executeTakeFirstOrThrow()).toEqual({ deleted_at: null });
    expect((await user.agent.get(`/api/employees/${emp}/planning-entries`)).body.data).toEqual([]);
    expect((await create(emp, body(positions.head, deptA))).body.slot).toBe(1); // slot 1 được dùng lại
  });

  it('khôi phục khi đủ 3 → 409 PLANNING_LIMIT; khi trùng → 409 PLANNING_DUPLICATE; còn chỗ → 200, dùng slot trống', async () => {
    const emp = await newEmployee();
    const e1 = (await create(emp, body(positions.head, deptA))).body;
    await removeEntry(e1.id);
    const dupe = (await create(emp, body(positions.head, deptA))).body; // chiếm slot 1, trùng với e1
    const restoreDup = await admin.agent.post(`/api/trash/planningEntry/${e1.id}/restore`).send({});
    expect(restoreDup.status, restoreDup.text).toBe(409);
    expect(restoreDup.body.error.code).toBe('PLANNING_DUPLICATE');
    await removeEntry(dupe.id);
    await create(emp, body(positions.deputy, deptA)); // slot 1
    await create(emp, body(positions.third, deptA)); // slot 2
    await create(emp, body(positions.fourth, deptA)); // slot 3
    const restoreFull = await admin.agent.post(`/api/trash/planningEntry/${e1.id}/restore`).send({});
    expect(restoreFull.status).toBe(409);
    expect(restoreFull.body.error.code).toBe('PLANNING_LIMIT');
    const list = (await user.agent.get(`/api/employees/${emp}/planning-entries`)).body.data;
    await removeEntry(list[1].id); // giải phóng slot 2
    const ok = await admin.agent.post(`/api/trash/planningEntry/${e1.id}/restore`).send({});
    expect(ok.status, ok.text).toBe(200);
    const after = (await user.agent.get(`/api/employees/${emp}/planning-entries`)).body.data;
    expect(after.map((e: { slot: number }) => e.slot)).toEqual([1, 2, 3]);
    expect(after.find((e: { id: number }) => e.id === e1.id).slot).toBe(2);
  });

  it('tệp thư viện đang được quy hoạch dùng → xóa tệp 409', async () => {
    const file = (await user.agent.post('/api/library').attach('file', pdf('dang dung'), 'dung.pdf')).body.id;
    const emp = await newEmployee();
    await create(emp, body(positions.head, deptA, { libraryFileId: file }));
    const res = await admin.agent.post('/api/delete-requests').send({ entity: 'libraryFile', id: file });
    expect(res.status).toBe(200);
    const del = await admin.agent.delete(`/api/library/${file}`).send({ confirmToken: res.body.token, confirmText: res.body.confirmText });
    expect(del.status).toBe(409);
  });
});

describe('GET /planning-entries', () => {
  it('lọc, phân trang, staffCode, activeOnly', async () => {
    const a = await newEmployee();
    const b = await newEmployee();
    const left = await newEmployee();
    const unit2 = (await getDb().insertInto('units').values({ code: 'PU2', name: 'ĐV 2' }).returning('id').executeTakeFirstOrThrow()).id;
    const deptC = (await getDb().insertInto('departments').values({ unit_id: unit2, code: 'C', name: 'Khoa C' }).returning('id').executeTakeFirstOrThrow()).id;
    const pos = await insertPosition('P_LIST', 7);
    await create(a, body(pos, deptA));
    await create(b, body(pos, deptC));
    await create(b, body(positions.head, deptA, { termStartYear: 2010, termEndYear: 2015 }));
    await create(left, body(pos, deptA));
    await getDb().updateTable('employees').set({ status: 'LEFT' }).where('id', '=', left).execute();

    const byPos = await user.agent.get(`/api/planning-entries?positionId=${pos}`);
    expect(byPos.status).toBe(200);
    expect(byPos.body.total).toBe(3);
    expect(byPos.body.data[0]).toHaveProperty('staffCode');
    expect((await user.agent.get(`/api/planning-entries?positionId=${pos}&departmentId=${deptC}`)).body.total).toBe(1);
    expect((await user.agent.get(`/api/planning-entries?positionId=${pos}&unitId=${unit2}`)).body.total).toBe(1);
    expect((await user.agent.get(`/api/planning-entries?positionId=${pos}&activeOnly=true`)).body.total).toBe(2);
    const bCode = byPos.body.data.find((e: { employeeId: number }) => e.employeeId === b).staffCode;
    const byQ = await user.agent.get(`/api/planning-entries?q=${bCode}`);
    expect(byQ.body.total).toBe(2);
    const paged = await user.agent.get(`/api/planning-entries?positionId=${pos}&pageSize=2&page=2`);
    expect(paged.body).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(paged.body.data).toHaveLength(1);
    expect((await user.agent.get('/api/planning-entries?positionId=abc')).status).toBe(400);
    expect((await ctx.anonymous().get('/api/planning-entries')).status).toBe(401);
  });
});
