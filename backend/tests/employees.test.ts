import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { dobEarliestExclusiveForAgeAtMost, dobLatestForAgeAtLeast } from '../src/modules/employees/list-query';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
const ref = {} as Record<string, number>;
let seq = 0;

async function lookup(type: string, code: string, isActive = 1): Promise<number> {
  const row = await getDb().insertInto('lookup_items').values({ type, code, name: `${type} ${code}`, is_active: isActive })
    .returning('id').executeTakeFirstOrThrow();
  return row.id;
}

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  ref.unit = (await db.insertInto('units').values({ code: 'DV1', name: 'Bệnh viện A' }).returning('id').executeTakeFirstOrThrow()).id;
  ref.unit2 = (await db.insertInto('units').values({ code: 'DV2', name: 'Bệnh viện B' }).returning('id').executeTakeFirstOrThrow()).id;
  ref.dept = (await db.insertInto('departments').values({ unit_id: ref.unit, code: 'K1', name: 'Khoa Nội' }).returning('id').executeTakeFirstOrThrow()).id;
  ref.dept2 = (await db.insertInto('departments').values({ unit_id: ref.unit, code: 'K2', name: 'Khoa Ngoại' }).returning('id').executeTakeFirstOrThrow()).id;
  ref.deptOther = (await db.insertInto('departments').values({ unit_id: ref.unit2, code: 'K3', name: 'Khoa B' }).returning('id').executeTakeFirstOrThrow()).id;
  ref.type = await lookup('EMPLOYEE_TYPE', 'VC');
  ref.type2 = await lookup('EMPLOYEE_TYPE', 'HD');
  ref.position = await lookup('POSITION', 'TK');
  ref.title = await lookup('PROFESSIONAL_TITLE', 'BS');
  ref.hiddenPosition = await lookup('POSITION', 'AN', 0);
});
afterAll(async () => {
  await ctx.cleanup();
});

const body = (overrides: Record<string, unknown> = {}) => {
  seq += 1;
  return {
    staffCode: `NV${String(seq).padStart(4, '0')}`,
    fullName: 'Nguyễn Văn Ấn',
    gender: 'MALE',
    dateOfBirth: '1990-05-20',
    unitId: ref.unit,
    departmentId: ref.dept,
    employeeTypeId: ref.type,
    ...overrides,
  };
};

async function create(overrides: Record<string, unknown> = {}, agent = admin.agent) {
  const res = await agent.post('/api/employees').send(body(overrides));
  expect(res.status, res.text).toBe(201);
  return res.body as { id: number; staffCode: string; version: number };
}

describe('US-04 tạo hồ sơ', () => {
  it('hợp lệ → 201, kèm tên danh mục, version 1, search_text không dấu, audit CREATE có employee_id', async () => {
    const res = await admin.agent.post('/api/employees').send(body({ staffCode: ' cb001 ', alias: 'Ân', positionId: ref.position, phone: '0912345678', idNumber: '012345678901', email: 'an@example.com' }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      staffCode: 'CB001', fullName: 'Nguyễn Văn Ấn', version: 1, status: 'WORKING',
      unit: { code: 'DV1', deleted: false }, department: { code: 'K1' }, position: { code: 'TK' }, employeeType: { code: 'VC' },
    });
    expect(res.body.age).toBeGreaterThanOrEqual(35);
    const row = await getDb().selectFrom('employees').selectAll().where('id', '=', res.body.id).executeTakeFirstOrThrow();
    expect(row.search_text).toBe('nguyen van an an cb001 0912345678 012345678901');
    expect(row.created_by).toBe(admin.userId);
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'employee')
      .where('entity_id', '=', res.body.id).where('action', '=', 'CREATE').executeTakeFirstOrThrow();
    expect(log.employee_id).toBe(res.body.id);
    expect(JSON.parse(log.after as string)).toMatchObject({ staffCode: 'CB001', fullName: 'Nguyễn Văn Ấn' });
  });

  it('USER cũng tạo được; chưa đăng nhập → 401', async () => {
    await create({}, user.agent);
    expect((await ctx.anonymous().post('/api/employees').send(body())).status).toBe(401);
  });

  it('thiếu trường bắt buộc → 400 theo trường', async () => {
    const res = await admin.agent.post('/api/employees').send({});
    expect(res.status).toBe(400);
    for (const key of ['staffCode', 'fullName', 'gender', 'dateOfBirth', 'unitId', 'departmentId', 'employeeTypeId']) {
      expect(res.body.error.details[key], key).toBeTypeOf('string');
    }
  });

  it('từng quy tắc 400: ngày sinh tương lai, dưới 18 tuổi, ngày làm < ngày vào, email, điện thoại, CCCD, khoa không thuộc đơn vị', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ dateOfBirth: '2999-01-01' }, 'dateOfBirth'],
      [{ dateOfBirth: new Date(Date.now() - 10 * 365 * 86400000).toISOString().slice(0, 10) }, 'dateOfBirth'],
      [{ dateOfBirth: '1990-02-31' }, 'dateOfBirth'],
      [{ startDate: '2020-01-01', officialDate: '2019-12-31' }, 'officialDate'],
      [{ email: 'khong-hop-le' }, 'email'],
      [{ phone: '123456789' }, 'phone'],
      [{ phone: '09123456789' }, 'phone'],
      [{ idNumber: '12345' }, 'idNumber'],
      [{ idNumber: '12345678901a' }, 'idNumber'],
      [{ gender: 'KHAC' }, 'gender'],
      [{ departmentId: ref.deptOther }, 'departmentId'],
      [{ startDate: '2020-01-01', status: 'LEFT', leftDate: '2019-01-01' }, 'leftDate'],
    ];
    for (const [overrides, field] of cases) {
      const res = await admin.agent.post('/api/employees').send(body(overrides));
      expect(res.status, JSON.stringify(overrides)).toBe(400);
      expect(res.body.error.details[field], field).toBeTypeOf('string');
    }
    const eighteen = new Date();
    eighteen.setFullYear(eighteen.getFullYear() - 18);
    eighteen.setDate(eighteen.getDate() - 2);
    await create({ dateOfBirth: eighteen.toISOString().slice(0, 10) });
  });

  it('danh mục: id không tồn tại, sai type, đã ẩn, đã xóa → 400', async () => {
    const hiddenUnit = (await getDb().insertInto('units').values({ code: 'DVAN', name: 'Ẩn', is_active: 0 }).returning('id').executeTakeFirstOrThrow()).id;
    const cases: [Record<string, unknown>, string][] = [
      [{ positionId: 999999 }, 'positionId'],
      [{ positionId: ref.title }, 'positionId'],
      [{ positionId: ref.hiddenPosition }, 'positionId'],
      [{ employeeTypeId: ref.position }, 'employeeTypeId'],
      [{ unitId: 999999 }, 'unitId'],
      [{ unitId: hiddenUnit }, 'unitId'],
    ];
    for (const [overrides, field] of cases) {
      const res = await admin.agent.post('/api/employees').send(body(overrides));
      expect(res.status, JSON.stringify(overrides)).toBe(400);
      expect(res.body.error.details[field], field).toBeTypeOf('string');
    }
    const deleted = await lookup('POSITION', 'XOA');
    await getDb().updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', deleted).execute();
    expect((await admin.agent.post('/api/employees').send(body({ positionId: deleted }))).status).toBe(400);
  });

  it('CCCD trùng hồ sơ khác → 409 idNumber', async () => {
    await create({ idNumber: '111222333' });
    const res = await admin.agent.post('/api/employees').send(body({ idNumber: '111222333' }));
    expect(res.status).toBe(409);
    expect(res.body.error.details.idNumber).toBeTypeOf('string');
  });
});

describe('Mã CBVC (US-04, US-22)', () => {
  it('thiếu/rỗng/khoảng trắng → 400 "Mã CBVC là bắt buộc"; > 20 ký tự → 400', async () => {
    for (const staffCode of [undefined, '', '   ']) {
      const res = await admin.agent.post('/api/employees').send(body({ staffCode }));
      expect(res.status).toBe(400);
      expect(res.body.error.details.staffCode).toBe('Mã CBVC là bắt buộc');
    }
    const long = await admin.agent.post('/api/employees').send(body({ staffCode: 'A'.repeat(21) }));
    expect(long.status).toBe(400);
    expect(long.body.error.details.staffCode).toBeTypeOf('string');
    await create({ staffCode: 'B'.repeat(20) });
  });

  it('trùng (khác hoa/thường) → 409; trùng hồ sơ đã xóa mềm → 409 gợi ý Thùng rác; trùng mã cũ → 409', async () => {
    const a = await create({ staffCode: 'TRUNG1' });
    const dup = await admin.agent.post('/api/employees').send(body({ staffCode: 'trung1' }));
    expect(dup.status).toBe(409);
    expect(dup.body.error.details.staffCode).toBe('Mã CBVC đã tồn tại');

    await getDb().updateTable('employees').set({ deleted_at: new Date().toISOString() }).where('id', '=', a.id).execute();
    const deleted = await admin.agent.post('/api/employees').send(body({ staffCode: 'TRUNG1' }));
    expect(deleted.status).toBe(409);
    expect(deleted.body.error.details.staffCode).toContain('Thùng rác');

    const b = await create({ staffCode: 'CU1' });
    expect((await admin.agent.patch(`/api/employees/${b.id}`).send({ version: 1, staffCode: 'MOI1' })).status).toBe(200);
    const reuse = await admin.agent.post('/api/employees').send(body({ staffCode: 'cu1' }));
    expect(reuse.status).toBe(409);
    expect(reuse.body.error.details.staffCode).toContain('từng được sử dụng');
  });

  it('2 request tạo đồng thời cùng mã → 1 × 201 + 1 × 409', async () => {
    const results = await Promise.all([
      admin.agent.post('/api/employees').send(body({ staffCode: 'DONGTHOI' })),
      user.agent.post('/api/employees').send(body({ staffCode: 'dongthoi' })),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('USER đổi mã → 403, không lưu gì (kể cả trường khác); gửi cùng mã (khác hoa/thường) → bỏ qua', async () => {
    const e = await create({ staffCode: 'GIU1' });
    const res = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, staffCode: 'DOI1', fullName: 'Tên khác' });
    expect(res.status).toBe(403);
    const row = await getDb().selectFrom('employees').select(['staff_code', 'full_name', 'version']).where('id', '=', e.id).executeTakeFirstOrThrow();
    expect(row).toMatchObject({ staff_code: 'GIU1', full_name: 'Nguyễn Văn Ấn', version: 1 });
    const same = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, staffCode: ' giu1 ', fullName: 'Tên mới' });
    expect(same.status).toBe(200);
    expect(same.body).toMatchObject({ staffCode: 'GIU1', fullName: 'Tên mới', version: 2 });
  });

  it('ADMIN đổi mã → 200, version+1, audit before/after, lịch sử, search_text; mã mới trùng → 409; rỗng/dài → 400', async () => {
    const e = await create({ staffCode: 'CB001X', alias: 'Bí danh' });
    const res = await admin.agent.patch(`/api/employees/${e.id}`).send({ version: 1, staffCode: 'cb100x' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ staffCode: 'CB100X', version: 2 });
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity_id', '=', e.id).where('action', '=', 'UPDATE').executeTakeFirstOrThrow();
    expect(JSON.parse(log.before as string)).toEqual({ staffCode: 'CB001X' });
    expect(JSON.parse(log.after as string)).toEqual({ staffCode: 'CB100X' });
    expect(log.employee_id).toBe(e.id);
    const history = await getDb().selectFrom('staff_code_history').selectAll().where('employee_id', '=', e.id).execute();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ old_code: 'CB001X', new_code: 'CB100X', changed_by: admin.userId });
    expect((await admin.agent.get('/api/employees?q=CB100X')).body.data.map((r: { id: number }) => r.id)).toEqual([e.id]);
    expect((await admin.agent.get('/api/employees?q=CB001X')).body.data).toHaveLength(0);

    const other = await create({ staffCode: 'KHAC1' });
    const clash = await admin.agent.patch(`/api/employees/${e.id}`).send({ version: 2, staffCode: 'khac1' });
    expect(clash.status).toBe(409);
    expect(clash.body.error.details.staffCode).toBeTypeOf('string');
    expect((await admin.agent.patch(`/api/employees/${e.id}`).send({ version: 2, staffCode: 'CB001X' })).status).toBe(409);
    expect((await admin.agent.patch(`/api/employees/${e.id}`).send({ version: 2, staffCode: '  ' })).status).toBe(400);
    expect((await admin.agent.patch(`/api/employees/${e.id}`).send({ version: 2, staffCode: 'Z'.repeat(21) })).status).toBe(400);
    expect(other.id).not.toBe(e.id);
    expect((await admin.agent.get(`/api/audit?staffCode=cb100x`)).body.data.every((r: { employeeId: number }) => r.employeeId === e.id)).toBe(true);
  });

  it('GET by-code: 200 không phân biệt hoa/thường; 404 khi không có hoặc đã xóa; 401 chưa đăng nhập', async () => {
    const e = await create({ staffCode: 'TRACUU1' });
    const res = await user.agent.get('/api/employees/by-code/tracuu1');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: e.id, staffCode: 'TRACUU1' });
    expect((await user.agent.get('/api/employees/by-code/khongco')).status).toBe(404);
    await getDb().updateTable('employees').set({ deleted_at: new Date().toISOString() }).where('id', '=', e.id).execute();
    expect((await user.agent.get('/api/employees/by-code/TRACUU1')).status).toBe(404);
    expect((await ctx.anonymous().get('/api/employees/by-code/TRACUU1')).status).toBe(401);
  });
});

describe('US-04 sửa hồ sơ', () => {
  it('version cũ → 409; thiếu version → 400; không tồn tại → 404; hợp lệ → 200 version+1 + audit chỉ trường đổi', async () => {
    const e = await create({ fullName: 'Trần Thị B' });
    const ok = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, fullName: 'Trần Thị Bích', positionId: ref.position });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ fullName: 'Trần Thị Bích', version: 2, position: { code: 'TK' } });
    const stale = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, fullName: 'Khác' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.message).toContain('tải lại');
    expect((await user.agent.patch(`/api/employees/${e.id}`).send({ fullName: 'Khác' })).status).toBe(400);
    expect((await user.agent.patch('/api/employees/999999').send({ version: 1, fullName: 'x' })).status).toBe(404);
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity_id', '=', e.id).where('action', '=', 'UPDATE').executeTakeFirstOrThrow();
    expect(JSON.parse(log.after as string)).toEqual({ fullName: 'Trần Thị Bích', positionId: ref.position });
  });

  it('không đổi gì → 200, không tăng version, không audit; xóa trắng trường tùy chọn bằng null; không xóa được trường bắt buộc', async () => {
    const e = await create({ alias: 'Biệt danh', note: 'ghi chú' });
    const same = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, alias: 'Biệt danh' });
    expect(same.status).toBe(200);
    expect(same.body.version).toBe(1);
    const cleared = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, alias: null, note: '' });
    expect(cleared.body).toMatchObject({ alias: null, note: null, version: 2 });
    expect((await user.agent.patch(`/api/employees/${e.id}`).send({ version: 2, fullName: null })).status).toBe(400);
    expect((await user.agent.patch(`/api/employees/${e.id}`).send({ version: 2, unitId: null })).status).toBe(400);
  });

  it('khoa không thuộc đơn vị (đổi đơn vị mà giữ khoa cũ) → 400; đổi cả hai → 200; CCCD trùng → 409', async () => {
    const e = await create();
    const bad = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, unitId: ref.unit2 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.departmentId).toBeTypeOf('string');
    const ok = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, unitId: ref.unit2, departmentId: ref.deptOther });
    expect(ok.status).toBe(200);
    await create({ idNumber: '444555666' });
    const dup = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 2, idNumber: '444555666' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.details.idNumber).toBeTypeOf('string');
  });

  it('danh mục đã ẩn: giữ nguyên giá trị cũ thì sửa trường khác được, đổi sang mục ẩn → 400', async () => {
    const e = await create({ positionId: ref.position });
    await getDb().updateTable('lookup_items').set({ is_active: 0 }).where('id', '=', ref.position).execute();
    try {
      const keep = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, fullName: 'Vẫn sửa được', positionId: ref.position });
      expect(keep.status).toBe(200);
      const other = await create();
      const change = await user.agent.patch(`/api/employees/${other.id}`).send({ version: 1, positionId: ref.position });
      expect(change.status).toBe(400);
    } finally {
      await getDb().updateTable('lookup_items').set({ is_active: 1 }).where('id', '=', ref.position).execute();
    }
  });

  it('nghỉ việc: status=LEFT + leftDate ≥ ngày vào làm → 200; leftDate trước ngày vào → 400', async () => {
    const e = await create({ startDate: '2015-01-01' });
    const bad = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, status: 'LEFT', leftDate: '2014-12-31' });
    expect(bad.status).toBe(400);
    const ok = await user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, status: 'LEFT', leftDate: '2024-06-30' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ status: 'LEFT', leftDate: '2024-06-30' });
  });
});

describe('US-12 xem hồ sơ', () => {
  it('GET kèm tên danh mục; 404 khi không có/đã xóa; id sai → 400; danh mục đã xóa mềm vẫn trả tên với cờ deleted', async () => {
    const pos = await lookup('POSITION', 'SAPXOA');
    const e = await create({ positionId: pos });
    const res = await user.agent.get(`/api/employees/${e.id}`);
    expect(res.status).toBe(200);
    expect(res.body.position).toMatchObject({ id: pos, name: 'POSITION SAPXOA', deleted: false });
    await getDb().updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', pos).execute();
    expect((await user.agent.get(`/api/employees/${e.id}`)).body.position).toMatchObject({ name: 'POSITION SAPXOA', deleted: true });
    expect((await user.agent.get('/api/employees/999999')).status).toBe(404);
    expect((await user.agent.get('/api/employees/abc')).status).toBe(400);
    expect((await ctx.anonymous().get(`/api/employees/${e.id}`)).status).toBe(401);
  });
});

describe('Xóa hồ sơ qua khung xóa an toàn (B05)', () => {
  const del = async (id: number) => {
    const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'employee', id });
    return { step1, res: await admin.agent.delete(`/api/employees/${id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText }) };
  };

  it('confirmText = Mã CBVC; xóa mềm + audit kèm employee_id; ẩn khỏi GET/danh sách; USER 403; mã vẫn bị giữ', async () => {
    const e = await create({ staffCode: 'XOA1' });
    const { step1, res } = await del(e.id);
    expect(step1.body.confirmText).toBe('XOA1');
    expect(res.status).toBe(200);
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'employee').where('entity_id', '=', e.id).where('action', '=', 'DELETE').executeTakeFirstOrThrow();
    expect(log.employee_id).toBe(e.id);
    expect((await user.agent.get(`/api/employees/${e.id}`)).status).toBe(404);
    expect((await user.agent.get('/api/employees?q=XOA1')).body.data).toHaveLength(0);
    expect((await admin.agent.post('/api/employees').send(body({ staffCode: 'xoa1' }))).status).toBe(409);
    expect((await user.agent.post('/api/delete-requests').send({ entity: 'employee', id: e.id })).status).toBe(403);
    const trash = await admin.agent.get('/api/trash?entity=employee');
    expect(trash.body.data.some((i: { id: number; label: string }) => i.id === e.id && i.label.startsWith('XOA1'))).toBe(true);
    expect((await admin.agent.post(`/api/trash/employee/${e.id}/restore`)).status).toBe(200);
    expect((await user.agent.get(`/api/employees/${e.id}`)).status).toBe(200);
  });

  it('khôi phục hồ sơ có CCCD đã thuộc hồ sơ khác đang hoạt động → 409, hồ sơ vẫn nằm trong thùng rác', async () => {
    const a = await create({ idNumber: '777888999' });
    expect((await del(a.id)).res.status).toBe(200);
    await create({ idNumber: '777888999' });
    const restore = await admin.agent.post(`/api/trash/employee/${a.id}/restore`);
    expect(restore.status).toBe(409);
    expect(restore.body.error.details.idNumber).toBeTypeOf('string');
    const row = await getDb().selectFrom('employees').select('deleted_at').where('id', '=', a.id).executeTakeFirstOrThrow();
    expect(row.deleted_at).not.toBeNull();
  });
});

describe('US-11 danh sách, tìm kiếm, lọc cố định', () => {
  let listCtx: TestContext;
  let agent: typeof admin.agent;
  const ids: Record<string, number> = {};

  beforeAll(async () => {
    // Dữ liệu riêng để đếm chính xác: dùng một DB tạm khác.
    await ctx.cleanup();
    listCtx = await createTestContext();
    ctx = listCtx;
    const a = await listCtx.loginAs('ADMIN');
    agent = a.agent;
    admin = a;
    const db = getDb();
    ref.unit = (await db.insertInto('units').values({ code: 'DV1', name: 'A' }).returning('id').executeTakeFirstOrThrow()).id;
    ref.unit2 = (await db.insertInto('units').values({ code: 'DV2', name: 'B' }).returning('id').executeTakeFirstOrThrow()).id;
    ref.dept = (await db.insertInto('departments').values({ unit_id: ref.unit, code: 'K1', name: 'Nội' }).returning('id').executeTakeFirstOrThrow()).id;
    ref.dept2 = (await db.insertInto('departments').values({ unit_id: ref.unit2, code: 'K2', name: 'Ngoại' }).returning('id').executeTakeFirstOrThrow()).id;
    ref.type = await lookup('EMPLOYEE_TYPE', 'VC');
    ref.type2 = await lookup('EMPLOYEE_TYPE', 'HD');
    ref.position = await lookup('POSITION', 'TK');
    ref.title = await lookup('PROFESSIONAL_TITLE', 'BS');
    const make = async (key: string, overrides: Record<string, unknown>) => {
      const res = await agent.post('/api/employees').send(body({ departmentId: ref.dept, ...overrides }));
      expect(res.status, res.text).toBe(201);
      ids[key] = res.body.id;
    };
    await make('an', { staffCode: 'A001', fullName: 'Nguyễn Văn Ấn', dateOfBirth: '1990-01-01', phone: '0901111111', idNumber: '100000001' });
    await make('binh', { staffCode: 'B002', fullName: 'Trần Thị Bình', gender: 'FEMALE', dateOfBirth: '1985-06-15', positionId: ref.position, professionalTitleId: ref.title });
    await make('chi', { staffCode: 'C003', fullName: 'Lê Chí Cường', unitId: ref.unit2, departmentId: ref.dept2, employeeTypeId: ref.type2, dateOfBirth: '2000-03-03' });
    await make('dung', { staffCode: 'D004', fullName: 'Phạm Dũng', alias: 'Nguyen Bi Danh', dateOfBirth: '1970-12-31' });
    await make('nghi', { staffCode: 'E005', fullName: 'Hoàng Nghỉ', dateOfBirth: '1980-02-02' });
    await agent.patch(`/api/employees/${ids.nghi}`).send({ version: 1, status: 'LEFT', leftDate: '2024-01-01' });
  });

  const list = async (qs = '') => (await agent.get(`/api/employees${qs}`)).body as { data: { id: number; staffCode: string }[]; total: number; page: number; pageSize: number };
  const idsOf = (r: { data: { id: number }[] }) => r.data.map((d) => d.id);

  it('mặc định chỉ WORKING; status=LEFT / ALL; có tổng và phân trang', async () => {
    const r = await list();
    expect(r.total).toBe(4);
    expect(idsOf(r)).not.toContain(ids.nghi);
    expect(r).toMatchObject({ page: 1, pageSize: 50 });
    expect(idsOf(await list('?status=LEFT'))).toEqual([ids.nghi]);
    expect((await list('?status=ALL')).total).toBe(5);
    const page2 = await list('?status=ALL&pageSize=2&page=2');
    expect(page2.data).toHaveLength(2);
    expect(page2.total).toBe(5);
    expect((await agent.get('/api/employees?status=XYZ')).status).toBe(400);
  });

  it('pageSize > 100 → 100', async () => {
    expect((await list('?pageSize=500')).pageSize).toBe(100);
  });

  it('tìm không dấu, không phân biệt hoa/thường: họ tên, bí danh, mã, điện thoại, CCCD', async () => {
    expect(idsOf(await list('?q=nguyen van an'))).toEqual([ids.an]);
    expect(idsOf(await list('?q=NGUYỄN VĂN ẤN'))).toEqual([ids.an]);
    expect(idsOf(await list('?q=van nguyen'))).toEqual([ids.an]);
    expect(idsOf(await list('?q=bi danh'))).toEqual([ids.dung]);
    expect(idsOf(await list('?q=0901111111'))).toEqual([ids.an]);
    expect(idsOf(await list('?q=100000001'))).toEqual([ids.an]);
    expect(idsOf(await list('?q=b002'))).toEqual([ids.binh]);
    expect((await list('?q=khongco')).total).toBe(0);
    expect((await list('?q=%25')).total).toBe(0); // ký tự LIKE được thoát
  });

  it('khớp chính xác Mã CBVC đứng đầu kết quả', async () => {
    const code = await agent.post('/api/employees').send(body({ staffCode: 'X7', fullName: 'Người Khác' }));
    await agent.post('/api/employees').send(body({ staffCode: 'X77', fullName: 'Họ X7 Nhiều' }));
    await agent.post('/api/employees').send(body({ staffCode: 'AAX7', fullName: 'AAA X7 Dài' }));
    const r = await list('?q=x7&sort=-name');
    expect(r.total).toBe(3);
    expect(r.data[0].id).toBe(code.body.id);
    expect(r.data[0].staffCode).toBe('X7');
  });

  it('lọc: đơn vị, khoa/phòng, loại nhân viên, chức vụ, chức danh, giới tính', async () => {
    expect(idsOf(await list(`?unitId=${ref.unit2}`))).toEqual([ids.chi]);
    expect(idsOf(await list(`?departmentId=${ref.dept2}`))).toEqual([ids.chi]);
    expect(idsOf(await list(`?employeeTypeId=${ref.type2}`))).toEqual([ids.chi]);
    expect(idsOf(await list(`?positionId=${ref.position}`))).toEqual([ids.binh]);
    expect(idsOf(await list(`?professionalTitleId=${ref.title}`))).toEqual([ids.binh]);
    expect(idsOf(await list('?gender=FEMALE'))).toEqual([ids.binh]);
    expect(idsOf(await list(`?unitId=${ref.unit}&gender=MALE&q=pham`))).toEqual([ids.dung]);
    expect((await agent.get('/api/employees?unitId=abc')).status).toBe(400);
  });

  it('lọc theo tuổi đúng ranh giới sinh nhật', async () => {
    expect(dobLatestForAgeAtLeast(18, '2026-06-15')).toBe('2008-06-15');
    expect(dobEarliestExclusiveForAgeAtMost(30, '2026-06-15')).toBe('1995-06-15');
    expect(dobLatestForAgeAtLeast(1, '2028-02-29')).toBe('2027-02-28');
    const today = new Date();
    const dobAged = (years: number, dayOffset: number) => {
      const d = new Date(Date.UTC(today.getUTCFullYear() - years, today.getUTCMonth(), today.getUTCDate() + dayOffset));
      return d.toISOString().slice(0, 10);
    };
    // đúng 30 tuổi hôm nay vs. còn 1 ngày nữa mới đủ 31 tuổi / vừa đủ 31 tuổi
    const thirty = await agent.post('/api/employees').send(body({ staffCode: 'T30', dateOfBirth: dobAged(31, 1) }));
    const thirtyOne = await agent.post('/api/employees').send(body({ staffCode: 'T31', dateOfBirth: dobAged(31, 0) }));
    expect(thirty.status).toBe(201);
    expect(thirtyOne.status).toBe(201);
    const atMost30 = idsOf(await list('?ageTo=30'));
    expect(atMost30).toContain(thirty.body.id);
    expect(atMost30).not.toContain(thirtyOne.body.id);
    const atLeast31 = idsOf(await list('?ageFrom=31&ageTo=31'));
    expect(atLeast31).toEqual([thirtyOne.body.id]);
    expect((await agent.get('/api/employees?ageFrom=40&ageTo=30')).status).toBe(400);
  });

  it('sắp xếp theo họ tên / mã / ngày sinh (tăng, giảm)', async () => {
    const codes = async (sort: string) => (await list(`?sort=${sort}&q=&pageSize=100`)).data.map((d) => d.staffCode).filter((c) => /^[A-D]00\d$/.test(c));
    expect(await codes('code')).toEqual(['A001', 'B002', 'C003', 'D004']);
    expect(await codes('-code')).toEqual(['D004', 'C003', 'B002', 'A001']);
    expect(await codes('dob')).toEqual(['D004', 'B002', 'A001', 'C003']);
    expect(await codes('-dob')).toEqual(['C003', 'A001', 'B002', 'D004']);
    expect((await codes('name')).length).toBe(4);
    expect((await agent.get('/api/employees?sort=khac')).status).toBe(400);
  });

  it('dòng danh sách có tên đơn vị/khoa/loại; USER xem được; chưa đăng nhập 401', async () => {
    const row = (await list(`?q=b002`)).data[0] as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(row).toMatchObject({ staffCode: 'B002', unit: { code: 'DV1' }, department: { code: 'K1' }, position: { code: 'TK' }, professionalTitle: { code: 'BS' } });
    const u = await listCtx.loginAs('USER');
    expect((await u.agent.get('/api/employees')).status).toBe(200);
    expect((await listCtx.anonymous().get('/api/employees')).status).toBe(401);
  });
});
