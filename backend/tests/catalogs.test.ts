import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
});
afterAll(async () => {
  await ctx.cleanup();
});

type Agent = typeof admin.agent;

const confirmedDelete = async (agent: Agent, entity: string, id: number, url: string) => {
  const step1 = await agent.post('/api/delete-requests').send({ entity, id });
  expect(step1.status).toBe(200);
  const res = await agent.delete(url).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
  return { step1: step1.body, res };
};

async function createUnit(code: string, name = `Đơn vị ${code}`) {
  const res = await admin.agent.post('/api/units').send({ code, name });
  expect(res.status).toBe(201);
  return res.body as { id: number; code: string };
}

async function createDepartment(unitId: number, code: string) {
  const res = await admin.agent.post('/api/departments').send({ unitId, code, name: `Khoa ${code}` });
  expect(res.status).toBe(201);
  return res.body as { id: number; code: string };
}

describe('US-03 đơn vị', () => {
  it('tạo → 201, mã trùng (kể cả khác hoa/thường) → 409, thiếu mã/tên → 400', async () => {
    const res = await admin.agent.post('/api/units').send({ code: ' DV01 ', name: 'Bệnh viện Đa khoa', sortOrder: 2 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ code: 'DV01', name: 'Bệnh viện Đa khoa', sortOrder: 2, isActive: true, deleted: false });
    expect((await admin.agent.post('/api/units').send({ code: 'DV01', name: 'Khác' })).status).toBe(409);
    expect((await admin.agent.post('/api/units').send({ code: 'dv01', name: 'Khác' })).status).toBe(409);
    const noCode = await admin.agent.post('/api/units').send({ name: 'Thiếu mã' });
    expect(noCode.status).toBe(400);
    expect(noCode.body.error.details.code).toBeTypeOf('string');
    const noName = await admin.agent.post('/api/units').send({ code: 'DV02', name: '   ' });
    expect(noName.status).toBe(400);
    expect(noName.body.error.details.name).toBeTypeOf('string');
  });

  it('sửa tên/thứ tự/ẩn → 200 + audit chỉ trường đổi; không đổi mã; 404 khi không có', async () => {
    const unit = await createUnit('DVSUA');
    const res = await admin.agent.patch(`/api/units/${unit.id}`).send({ name: 'Tên mới', isActive: false });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Tên mới', isActive: false });
    const log = await getDb()
      .selectFrom('audit_logs')
      .selectAll()
      .where('entity', '=', 'unit')
      .where('entity_id', '=', unit.id)
      .where('action', '=', 'UPDATE')
      .executeTakeFirstOrThrow();
    expect(JSON.parse(log.after as string)).toEqual({ name: 'Tên mới', isActive: false });
    expect((await admin.agent.patch(`/api/units/${unit.id}`).send({ code: 'DOI' })).status).toBe(400);
    expect((await admin.agent.patch(`/api/units/${unit.id}`).send({})).status).toBe(400);
    expect((await admin.agent.patch('/api/units/999999').send({ name: 'x' })).status).toBe(404);
  });

  it('ghi audit CREATE; active=true loại mục ẩn; danh sách mặc định không có mục đã xóa', async () => {
    const hidden = await createUnit('DVAN');
    await admin.agent.patch(`/api/units/${hidden.id}`).send({ isActive: false });
    const all = (await user.agent.get('/api/units')).body.data as { code: string }[];
    const active = (await user.agent.get('/api/units?active=true')).body.data as { code: string }[];
    expect(all.some((u) => u.code === 'DVAN')).toBe(true);
    expect(active.some((u) => u.code === 'DVAN')).toBe(false);
    const created = await getDb().selectFrom('audit_logs').select('id').where('entity', '=', 'unit')
      .where('entity_id', '=', hidden.id).where('action', '=', 'CREATE').execute();
    expect(created).toHaveLength(1);
  });

  it('USER ghi → 403, chưa đăng nhập → 401, USER đọc được', async () => {
    expect((await user.agent.post('/api/units').send({ code: 'DVU', name: 'x' })).status).toBe(403);
    expect((await user.agent.patch('/api/units/1').send({ name: 'x' })).status).toBe(403);
    expect((await ctx.anonymous().get('/api/units')).status).toBe(401);
    expect((await user.agent.get('/api/units')).status).toBe(200);
  });

  it('xóa đơn vị còn khoa/phòng → 409; xóa hết khoa rồi xóa được; khôi phục khoa khi đơn vị đã xóa → 409', async () => {
    const unit = await createUnit('DVKHOA');
    const dept = await createDepartment(unit.id, 'KDVKHOA');
    const blocked = await confirmedDelete(admin.agent, 'unit', unit.id, `/api/units/${unit.id}`);
    expect(blocked.step1.impact).toContain('1 khoa/phòng');
    expect(blocked.res.status).toBe(409);

    const delDept = await confirmedDelete(admin.agent, 'department', dept.id, `/api/departments/${dept.id}`);
    expect(delDept.res.status).toBe(200);
    expect((await confirmedDelete(admin.agent, 'unit', unit.id, `/api/units/${unit.id}`)).res.status).toBe(200);
    expect((await admin.agent.post(`/api/trash/department/${dept.id}/restore`)).status).toBe(409);
    expect((await admin.agent.post(`/api/trash/unit/${unit.id}/restore`)).status).toBe(200);
    expect((await admin.agent.post(`/api/trash/department/${dept.id}/restore`)).status).toBe(200);
  });

  it('mã của đơn vị đã xóa mềm vẫn bị giữ (409 kèm gợi ý Thùng rác)', async () => {
    const unit = await createUnit('DVXOA');
    await confirmedDelete(admin.agent, 'unit', unit.id, `/api/units/${unit.id}`);
    const res = await admin.agent.post('/api/units').send({ code: 'DVXOA', name: 'Tạo lại' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('Thùng rác');
  });
});

describe('US-03 khoa/phòng', () => {
  it('tạo → 201 kèm unitId; mã trùng 409; thiếu trường 400; đơn vị không tồn tại/đã xóa 400', async () => {
    const unit = await createUnit('DVK1');
    const res = await admin.agent.post('/api/departments').send({ unitId: unit.id, code: 'K001', name: 'Khoa Nội' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ code: 'K001', unitId: unit.id });
    const other = await createUnit('DVK2');
    expect((await admin.agent.post('/api/departments').send({ unitId: other.id, code: 'k001', name: 'Trùng' })).status).toBe(409);
    const missing = await admin.agent.post('/api/departments').send({ code: 'K002', name: 'Thiếu đơn vị' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.details.unitId).toBeTypeOf('string');
    expect((await admin.agent.post('/api/departments').send({ unitId: 999999, code: 'K003', name: 'x' })).status).toBe(400);
    const gone = await createUnit('DVK3');
    await confirmedDelete(admin.agent, 'unit', gone.id, `/api/units/${gone.id}`);
    expect((await admin.agent.post('/api/departments').send({ unitId: gone.id, code: 'K004', name: 'x' })).status).toBe(400);
  });

  it('lọc theo unitId, active=true; sửa không đổi được đơn vị; USER ghi 403', async () => {
    const a = await createUnit('DVL1');
    const b = await createUnit('DVL2');
    const da = await createDepartment(a.id, 'KLA');
    await createDepartment(b.id, 'KLB');
    await admin.agent.patch(`/api/departments/${da.id}`).send({ isActive: false });
    const byUnit = (await user.agent.get(`/api/departments?unitId=${a.id}`)).body.data as { code: string; unitId: number }[];
    expect(byUnit.map((d) => d.code)).toEqual(['KLA']);
    expect(byUnit[0].unitId).toBe(a.id);
    expect((await user.agent.get(`/api/departments?unitId=${a.id}&active=true`)).body.data).toHaveLength(0);
    expect((await admin.agent.patch(`/api/departments/${da.id}`).send({ unitId: b.id })).status).toBe(400);
    expect((await user.agent.post('/api/departments').send({ unitId: a.id, code: 'KU', name: 'x' })).status).toBe(403);
    expect((await user.agent.get('/api/departments?unitId=abc')).status).toBe(400);
  });

  it('xóa mềm khoa/phòng → includeDeleted vẫn trả tên với cờ deleted', async () => {
    const unit = await createUnit('DVX1');
    const dept = await createDepartment(unit.id, 'KX1');
    await confirmedDelete(admin.agent, 'department', dept.id, `/api/departments/${dept.id}`);
    expect((await user.agent.get(`/api/departments?unitId=${unit.id}`)).body.data).toHaveLength(0);
    const withDeleted = (await user.agent.get(`/api/departments?unitId=${unit.id}&includeDeleted=true`)).body.data;
    expect(withDeleted).toEqual([expect.objectContaining({ id: dept.id, name: 'Khoa KX1', deleted: true })]);
  });
});

describe('US-03 danh mục dùng chung', () => {
  it('GET /types liệt kê 16 loại (15 cũ + Loại hình đào tạo); type lạ → 404 (đọc, ghi, sửa, xóa)', async () => {
    const types = await user.agent.get('/api/lookups/types');
    expect(types.status).toBe(200);
    expect(types.body.data).toHaveLength(16);
    expect((await user.agent.get('/api/lookups/XYZ')).status).toBe(404);
    expect((await admin.agent.post('/api/lookups/XYZ').send({ code: 'A', name: 'B' })).status).toBe(404);
    expect((await admin.agent.patch('/api/lookups/XYZ/1').send({ name: 'B' })).status).toBe(404);
  });

  it('tạo 201, trùng mã cùng type 409 (khác hoa/thường), khác type được; thiếu mã/tên 400', async () => {
    const res = await admin.agent.post('/api/lookups/POSITION').send({ code: 'TRUONGKHOA', name: 'Trưởng khoa' });
    expect(res.status).toBe(201);
    expect((await admin.agent.post('/api/lookups/POSITION').send({ code: 'truongkhoa', name: 'Trùng' })).status).toBe(409);
    expect((await admin.agent.post('/api/lookups/EMPLOYEE_TYPE').send({ code: 'TRUONGKHOA', name: 'Khác type' })).status).toBe(201);
    expect((await admin.agent.post('/api/lookups/POSITION').send({ name: 'x' })).status).toBe(400);
    expect((await admin.agent.post('/api/lookups/POSITION').send({ code: 'X' })).status).toBe(400);
    const audit = await getDb().selectFrom('audit_logs').select('after').where('entity', '=', 'lookup')
      .where('entity_id', '=', res.body.id).where('action', '=', 'CREATE').executeTakeFirstOrThrow();
    expect(JSON.parse(audit.after as string)).toMatchObject({ type: 'POSITION', code: 'TRUONGKHOA' });
  });

  it('active=true loại mục ẩn; sửa qua type sai → 404; USER ghi 403', async () => {
    const item = (await admin.agent.post('/api/lookups/RELIGION').send({ code: 'AN', name: 'Mục ẩn' })).body;
    await admin.agent.patch(`/api/lookups/RELIGION/${item.id}`).send({ isActive: false });
    const active = (await user.agent.get('/api/lookups/RELIGION?active=true')).body.data as { code: string }[];
    expect(active.some((i) => i.code === 'AN')).toBe(false);
    expect((await user.agent.get('/api/lookups/RELIGION')).body.data.some((i: { code: string }) => i.code === 'AN')).toBe(true);
    expect((await admin.agent.patch(`/api/lookups/ETHNICITY/${item.id}`).send({ name: 'x' })).status).toBe(404);
    expect((await user.agent.post('/api/lookups/RELIGION').send({ code: 'B', name: 'x' })).status).toBe(403);
    expect((await user.agent.patch(`/api/lookups/RELIGION/${item.id}`).send({ name: 'x' })).status).toBe(403);
    expect((await ctx.anonymous().get('/api/lookups/RELIGION')).status).toBe(401);
  });

  it('xóa 2 bước: mục đang dùng bị chặn ở bước 1 (409), mục không dùng xóa mềm vẫn trả tên với cờ deleted; sai type → 404', async () => {
    const unit = await createUnit('DVLK');
    const dept = await createDepartment(unit.id, 'KLK');
    const type = (await admin.agent.post('/api/lookups/EMPLOYEE_TYPE').send({ code: 'VIENCHUC', name: 'Viên chức' })).body;
    const insertEmployee = (code: string) =>
      getDb().insertInto('employees').values({
        full_name: 'Nguyễn Văn A', staff_code: code, gender: 'MALE', date_of_birth: '1990-01-01',
        unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
      }).execute();
    await insertEmployee('LK1');
    await insertEmployee('LK2');

    // P1 (DM-B07): mục đang được hồ sơ dùng bị chặn ngay ở bước 1, gợi ý Ẩn.
    const blocked = await admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: type.id });
    expect(blocked.status, blocked.text).toBe(409);
    expect(blocked.body.error.code).toBe('CATALOG_ITEM_IN_USE');
    expect(blocked.body.error.message).toBe('Đang được dùng: 2 hồ sơ nhân sự. Hãy ẩn thay vì xóa');
    expect(blocked.body.error.details.usages).toEqual([{ kind: 'employees', label: 'hồ sơ nhân sự', count: 2 }]);
    expect((await admin.agent.patch(`/api/lookups/EMPLOYEE_TYPE/${type.id}`).send({ isActive: false })).status).toBe(200);
    await getDb().deleteFrom('employees').where('staff_code', 'in', ['LK1', 'LK2']).execute();

    const wrongType = await admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: type.id });
    expect(wrongType.status, wrongType.text).toBe(200);
    expect((await admin.agent.delete(`/api/lookups/POSITION/${type.id}`)
      .send({ confirmToken: wrongType.body.token, confirmText: wrongType.body.confirmText })).status).toBe(404);

    const { step1, res } = await confirmedDelete(admin.agent, 'lookup', type.id, `/api/lookups/EMPLOYEE_TYPE/${type.id}`);
    expect(step1.confirmText).toBe('VIENCHUC');
    expect(step1.impact).toContain('chưa được hồ sơ, bản ghi hay danh mục nào dùng');
    expect(res.status).toBe(200);
    expect((await user.agent.get('/api/lookups/EMPLOYEE_TYPE')).body.data.some((i: { id: number }) => i.id === type.id)).toBe(false);
    const withDeleted = (await user.agent.get('/api/lookups/EMPLOYEE_TYPE?includeDeleted=true')).body.data;
    expect(withDeleted).toContainEqual(expect.objectContaining({ id: type.id, name: 'Viên chức', deleted: true }));
    expect((await user.agent.post('/api/delete-requests').send({ entity: 'lookup', id: type.id })).status).toBe(403);
    expect((await admin.agent.post(`/api/trash/lookup/${type.id}/restore`)).status).toBe(200);
  });

  it('hai request đồng thời tạo cùng mã → 1 × 201 + 1 × 409', async () => {
    const results = await Promise.all([
      admin.agent.post('/api/lookups/NATIONALITY').send({ code: 'DONGTHOI', name: 'A' }),
      admin.agent.post('/api/lookups/NATIONALITY').send({ code: 'DONGTHOI', name: 'B' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });
});
