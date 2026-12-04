import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runQtctConversion } from '../src/conversions/qtct-chuc-vu';
import { getDb } from '../src/db/connection';
import { releaseImport, tryAcquireImport } from '../src/lib/write-gate';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let fnId: number;
let deptA: number;
let deptB: number;
const employees: number[] = [];
const pos: Record<string, number> = {};

const URL_PENDING = '/api/planning/work-history/pending';
const URL_ASSIGN = '/api/planning/work-history/bulk-assign';

beforeEach(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  employees.length = 0;
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
  deptA = (await db.insertInto('departments').values({ unit_id: unit.id, code: 'KA', name: 'Khoa A' }).returning('id').executeTakeFirstOrThrow()).id;
  deptB = (await db.insertInto('departments').values({ unit_id: unit.id, code: 'KB', name: 'Khoa B' }).returning('id').executeTakeFirstOrThrow()).id;
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VCX', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  for (const [code, name, dept] of [['N1', 'Nguyễn An', deptA], ['N2', 'Trần Bình', deptB], ['N3', 'Lê Cường', deptA]] as const) {
    employees.push((await db.insertInto('employees').values({
      full_name: name, staff_code: code, search_text: `${name} ${code}`.toLowerCase(), gender: 'MALE', date_of_birth: '1990-01-01',
      unit_id: unit.id, department_id: dept, employee_type_id: type.id,
    }).returning('id').executeTakeFirstOrThrow()).id);
  }
  for (const [code, name] of [['KHONG', 'Không'], ['TRUONGKHOA', 'Trưởng khoa']]) {
    pos[code] = (await db.insertInto('lookup_items').values({ type: 'POSITION', code, name }).returning('id').executeTakeFirstOrThrow()).id;
  }
  fnId = (await db.insertInto('functions').values({ code: 'qua_trinh_cong_tac', name: 'Quá trình công tác' }).returning('id').executeTakeFirstOrThrow()).id;
  const fields: [string, string, string, number][] = [['tu_ngay', 'Từ ngày', 'date', 0], ['den_ngay', 'Đến ngày', 'date', 0], ['chuc_vu', 'Chức vụ', 'text', 1]];
  for (const [index, [key, label, fieldType, filterable]] of fields.entries()) {
    await db.insertInto('function_fields').values({
      function_id: fnId, key, label, type: fieldType as 'text', filterable: filterable as 0, sort_order: (index + 1) * 10, options: '{}',
    }).execute();
  }
});
afterEach(async () => {
  await ctx.cleanup();
});

async function addRecord(employeeIndex: number, data: object, deleted = false): Promise<number> {
  return (await getDb().insertInto('function_records').values({
    function_id: fnId, employee_id: employees[employeeIndex], data: JSON.stringify(data), search_text: 'cu', created_by: user.userId, updated_by: user.userId,
    ...(deleted ? { deleted_at: new Date().toISOString(), deleted_by: user.userId } : {}),
  }).returning('id').executeTakeFirstOrThrow()).id;
}

/** 3 dòng "Chờ xử lý" (2 nhân sự, 3 cách viết), 1 dòng khác nhóm, 1 dòng đã xóa mềm, 1 dòng khớp "Trưởng khoa", 1 dòng không có ghi cũ. */
async function seedPending() {
  const rows = {
    a1: await addRecord(0, { chuc_vu: 'Chờ  Xử lý', tu_ngay: '2020-01-01', den_ngay: '2021-01-01' }),
    a2: await addRecord(0, { chuc_vu: 'cho xu ly' }),
    b1: await addRecord(1, { chuc_vu: 'CHỜ XỬ LÝ' }),
    other: await addRecord(2, { chuc_vu: 'Trưởng khoa Nội' }),
    deleted: await addRecord(0, { chuc_vu: 'Chờ xử lý' }, true),
    matched: await addRecord(2, { chuc_vu: 'Trưởng khoa' }),
  };
  expect((await runQtctConversion()).status).toBe('DONE');
  // Sau chuyển đổi (dòng trống đã thành "Không"), dòng mới thiếu cả chức vụ lẫn ghi cũ vẫn là dòng chờ.
  return { ...rows, empty: await addRecord(2, {}) };
}

const recordOf = (id: number) => getDb().selectFrom('function_records').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
const dataOf = async (id: number) => JSON.parse((await recordOf(id)).data) as Record<string, unknown>;

describe('QH-US3 dòng chờ: danh sách', () => {
  it('409 khi chưa chuyển đổi (chưa có trường ghi cũ)', async () => {
    const res = await user.agent.get(URL_PENDING);
    expect(res.status).toBe(409);
  });

  it('401 chưa đăng nhập; view=text gộp theo chuỗi chuẩn hóa, đếm dòng/nhân sự, bỏ dòng đã xóa và dòng đã khớp', async () => {
    await seedPending();
    expect((await ctx.anonymous().get(URL_PENDING)).status).toBe(401);
    const res = await user.agent.get(`${URL_PENDING}?view=text`);
    expect(res.status).toBe(200);
    const byText = Object.fromEntries(res.body.data.map((g: { text: string }) => [g.text, g]));
    expect(res.body.total).toBe(3);
    const group = res.body.data[0];
    expect(group).toMatchObject({ text: 'Chờ  Xử lý'.trim(), rowCount: 3, employeeCount: 2 });
    expect(group.sample).toEqual(['Chờ  Xử lý', 'cho xu ly', 'CHỜ XỬ LÝ']);
    expect(byText['Trưởng khoa Nội']).toMatchObject({ rowCount: 1, employeeCount: 1 });
    expect(byText['']).toMatchObject({ rowCount: 1, sample: [] });
    expect(byText['Trưởng khoa']).toBeUndefined();
  });

  it('view=text: tìm theo q và phân trang', async () => {
    await seedPending();
    const found = await user.agent.get(`${URL_PENDING}?view=text&q=noi`);
    expect(found.body.data.map((g: { text: string }) => g.text)).toEqual(['Trưởng khoa Nội']);
    const page = await user.agent.get(`${URL_PENDING}?view=text&pageSize=2&page=2`);
    expect(page.body).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(page.body.data).toHaveLength(1);
  });

  it('view=row&text= trả từng dòng; lọc khoa/phòng và q; thiếu text → 400', async () => {
    const rows = await seedPending();
    const res = await user.agent.get(`${URL_PENDING}?view=row&text=${encodeURIComponent('cho xu ly')}`);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    expect(res.body.data.map((r: { recordId: number }) => r.recordId)).toEqual([rows.a1, rows.a2, rows.b1]);
    expect(res.body.data[0]).toMatchObject({
      employeeId: employees[0], staffCode: 'N1', fullName: 'Nguyễn An', legacyText: 'Chờ  Xử lý', fromDate: '2020-01-01', toDate: '2021-01-01',
    });
    const dept = await user.agent.get(`${URL_PENDING}?view=row&text=cho xu ly&departmentId=${deptB}`);
    expect(dept.body.data.map((r: { staffCode: string }) => r.staffCode)).toEqual(['N2']);
    const q = await user.agent.get(`${URL_PENDING}?view=row&text=cho xu ly&q=nguyen`);
    expect(q.body.total).toBe(2);
    const empty = await user.agent.get(`${URL_PENDING}?view=row&text=`);
    expect(empty.body.data.map((r: { recordId: number }) => r.recordId)).toEqual([rows.empty]);
    expect((await user.agent.get(`${URL_PENDING}?view=row`)).status).toBe(400);
    expect((await user.agent.get(`${URL_PENDING}?view=xyz`)).status).toBe(400);
  });

  it('bỏ dòng của nhân sự đã xóa mềm', async () => {
    await seedPending();
    await getDb().updateTable('employees').set({ deleted_at: new Date().toISOString(), deleted_by: user.userId }).where('id', '=', employees[1]).execute();
    const res = await user.agent.get(`${URL_PENDING}?view=text`);
    expect(res.body.data[0]).toMatchObject({ rowCount: 2, employeeCount: 1 });
  });
});

describe('QH-US3 gán hàng loạt', () => {
  const assign = (agent: typeof admin.agent, body: object) => agent.post(URL_ASSIGN).send(body);

  it('ADMIN gán: version + 1, audit từng bản ghi, chỉ mục + search_text dựng lại, chuỗi biến khỏi danh sách', async () => {
    const rows = await seedPending();
    const before = await recordOf(rows.a1);
    const res = await assign(admin.agent, { text: 'cho  xu ly', positionId: pos.TRUONGKHOA, expectedCount: 3 });
    expect(res.status, res.text).toBe(200);
    expect(res.body).toEqual({ updated: 3 });
    for (const id of [rows.a1, rows.a2, rows.b1]) {
      const row = await recordOf(id);
      expect(JSON.parse(row.data).chuc_vu).toBe(pos.TRUONGKHOA);
      expect(row.updated_by).toBe(admin.userId);
    }
    expect((await recordOf(rows.a1)).version).toBe(before.version + 1);
    expect((await dataOf(rows.a1)).chuc_vu_ghi_cu).toBe('Chờ  Xử lý');
    expect((await recordOf(rows.a1)).search_text).toContain('truong khoa');
    expect((await recordOf(rows.other)).version).toBe(before.version);
    expect((await dataOf(rows.deleted)).chuc_vu).toBeUndefined();

    const field = await getDb().selectFrom('function_fields').select('id').where('function_id', '=', fnId).where('key', '=', 'chuc_vu').executeTakeFirstOrThrow();
    const filters = await getDb().selectFrom('record_filter_values').select(['record_id', 'v_num']).where('field_id', '=', field.id).where('record_id', 'in', [rows.a1, rows.a2, rows.b1]).execute();
    expect(filters).toHaveLength(3);
    expect(filters.every((f) => f.v_num === pos.TRUONGKHOA)).toBe(true);

    const audits = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'record').where('action', '=', 'UPDATE').where('entity_id', 'in', [rows.a1, rows.a2, rows.b1]).execute();
    expect(audits).toHaveLength(3);
    expect(audits.every((a) => a.user_id === admin.userId && a.employee_id !== null)).toBe(true);

    const list = await user.agent.get(`${URL_PENDING}?view=text`);
    expect(list.body.data.map((g: { text: string }) => g.text)).not.toContain('Chờ  Xử lý');
    expect(list.body.total).toBe(2);
  });

  it('nhóm "không có ghi cũ" gán được bằng text rỗng', async () => {
    const rows = await seedPending();
    const res = await assign(admin.agent, { text: '', positionId: pos.KHONG, expectedCount: 1 });
    expect(res.status, res.text).toBe(200);
    expect((await dataOf(rows.empty)).chuc_vu).toBe(pos.KHONG);
  });

  it('409 khi expectedCount lệch, không đổi gì', async () => {
    const rows = await seedPending();
    const res = await assign(admin.agent, { text: 'cho xu ly', positionId: pos.TRUONGKHOA, expectedCount: 2 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PENDING_COUNT_MISMATCH');
    expect((await dataOf(rows.a1)).chuc_vu).toBeUndefined();
    expect((await assign(admin.agent, { text: 'khong co nhom nay', positionId: pos.TRUONGKHOA, expectedCount: 1 })).status).toBe(409);
  });

  it('400 khi chức vụ ẩn/xóa/sai loại/không tồn tại hoặc body sai', async () => {
    const rows = await seedPending();
    const body = { text: 'cho xu ly', expectedCount: 3 };
    await getDb().updateTable('lookup_items').set({ is_active: 0 }).where('id', '=', pos.TRUONGKHOA).execute();
    expect((await assign(admin.agent, { ...body, positionId: pos.TRUONGKHOA })).status).toBe(400);
    await getDb().updateTable('lookup_items').set({ is_active: 1, deleted_at: new Date().toISOString() }).where('id', '=', pos.TRUONGKHOA).execute();
    expect((await assign(admin.agent, { ...body, positionId: pos.TRUONGKHOA })).status).toBe(400);
    const wrongType = (await getDb().selectFrom('lookup_items').select('id').where('type', '=', 'EMPLOYEE_TYPE').executeTakeFirstOrThrow()).id;
    expect((await assign(admin.agent, { ...body, positionId: wrongType })).status).toBe(400);
    expect((await assign(admin.agent, { ...body, positionId: 99999 })).status).toBe(400);
    expect((await assign(admin.agent, { text: 'x', positionId: 'a', expectedCount: 0 })).status).toBe(400);
    expect((await dataOf(rows.a1)).chuc_vu).toBeUndefined();
  });

  it('USER → 403; chưa đăng nhập → 401', async () => {
    await seedPending();
    const body = { text: 'cho xu ly', positionId: pos.TRUONGKHOA, expectedCount: 3 };
    expect((await assign(user.agent, body)).status).toBe(403);
    expect((await ctx.anonymous().post(URL_ASSIGN).send(body)).status).toBe(401);
  });

  it('503 khi cổng ghi đóng (đang nhập Excel), không đổi gì', async () => {
    const rows = await seedPending();
    expect(tryAcquireImport({ userId: 1, importedBy: 'X', importJobId: 'j' }).ok).toBe(true);
    try {
      const res = await assign(admin.agent, { text: 'cho xu ly', positionId: pos.TRUONGKHOA, expectedCount: 3 });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('IMPORT_IN_PROGRESS');
    } finally {
      releaseImport();
    }
    expect((await dataOf(rows.a1)).chuc_vu).toBeUndefined();
  });
});
