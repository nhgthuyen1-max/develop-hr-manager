import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { audit, changedFields } from '../src/lib/audit';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.cleanup();
});

const countAudit = async (): Promise<number> =>
  Number((await getDb().selectFrom('audit_logs').select((eb) => eb.fn.countAll().as('c')).executeTakeFirstOrThrow()).c);

describe('audit() lõi', () => {
  it('changedFields chỉ giữ trường đổi, so sánh theo giá trị', () => {
    expect(changedFields({ a: 1, b: 'x', c: { k: 1 } }, { a: 1, b: 'y', c: { k: 1 }, d: 5 })).toEqual({
      before: { b: 'x', d: null },
      after: { b: 'y', d: 5 },
    });
  });

  it('UPDATE chỉ lưu trường thay đổi; không đổi gì thì không ghi', async () => {
    const { id } = await ctx.insertUser('ADMIN');
    const wrote = await audit(getDb(), {
      userId: id,
      action: 'UPDATE',
      entity: 'unit',
      entityId: 7,
      before: { name: 'A', code: 'U1' },
      after: { name: 'B', code: 'U1' },
    });
    expect(wrote).toBe(true);
    const row = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'unit').executeTakeFirstOrThrow();
    expect(JSON.parse(row.before as string)).toEqual({ name: 'A' });
    expect(JSON.parse(row.after as string)).toEqual({ name: 'B' });

    const before = await countAudit();
    expect(
      await audit(getDb(), { userId: id, action: 'UPDATE', entity: 'unit', entityId: 7, before: { n: 1 }, after: { n: 1 } }),
    ).toBe(false);
    expect(await countAudit()).toBe(before);
  });

  it('gọi trong transaction: rollback thì dòng nhật ký cũng mất', async () => {
    const before = await countAudit();
    await expect(
      getDb()
        .transaction()
        .execute(async (tx) => {
          await audit(tx, { userId: null, action: 'CREATE', entity: 'unit', entityId: 1, after: { code: 'X' } });
          throw new Error('hủy');
        }),
    ).rejects.toThrow('hủy');
    expect(await countAudit()).toBe(before);
  });
});

describe('audit tài khoản & đăng nhập', () => {
  it('tạo / sửa / reset mật khẩu / đổi mật khẩu đều ghi, không lộ mật khẩu', async () => {
    const { agent, userId: adminId } = await ctx.loginAs('ADMIN');
    const created = await agent
      .post('/api/users')
      .send({ username: 'audit01', fullName: 'Người Mới', password: 'Matkhau123', role: 'USER' });
    const id = created.body.id as number;
    await agent.patch(`/api/users/${id}`).send({ role: 'ADMIN', fullName: 'Người Mới' });
    await agent.post(`/api/users/${id}/reset-password`).send({ newPassword: 'Khac12345' });
    const self = await ctx.anonymous().post('/api/auth/login').send({ username: 'audit01', password: 'Khac12345' });
    expect(self.status).toBe(200);

    const res = await agent.get(`/api/audit?entity=user&page=1&pageSize=100`);
    expect(res.status).toBe(200);
    const mine = (res.body.data as { entityId: number; action: string; userId: number; before: any; after: any }[]).filter(
      (r) => r.entityId === id,
    );
    expect(mine.map((r) => r.action)).toEqual(['UPDATE', 'UPDATE', 'CREATE']); // mới nhất trước
    const [reset, update, create] = mine;
    expect(create).toMatchObject({ userId: adminId, after: { username: 'audit01', role: 'USER' } });
    expect(update.before).toEqual({ role: 'USER' });
    expect(update.after).toEqual({ role: 'ADMIN' });
    expect(reset.after).toMatchObject({ passwordReset: true });
    expect(res.text).not.toContain('Matkhau123');
    expect(res.text).not.toContain('Khac12345');
    expect(res.text).not.toContain('$2');
    expect(res.text).not.toContain('password_hash');

    // đổi mật khẩu bởi chính người dùng
    const agentSelf = ctx.anonymous();
    await agentSelf.post('/api/auth/login').send({ username: 'audit01', password: 'Khac12345' });
    expect(
      (await agentSelf.post('/api/auth/change-password').send({ currentPassword: 'Khac12345', newPassword: 'Cuoi123456' })).status,
    ).toBe(200);
    const after = await agent.get(`/api/audit?entity=user&userId=${id}`);
    expect(after.body.data[0].after).toMatchObject({ passwordChanged: true });
  });

  it('đăng nhập thất bại ghi LOGIN_FAILED (user có/không tồn tại), không ghi mật khẩu đã gõ', async () => {
    const { agent } = await ctx.loginAs('ADMIN');
    const target = await ctx.insertUser('USER');
    await ctx.anonymous().post('/api/auth/login').send({ username: target.username, password: 'SaiPass999' });
    await ctx.anonymous().post('/api/auth/login').send({ username: 'ma-nhan-vien-la', password: 'SaiPass999' });
    const res = await agent.get('/api/audit?action=LOGIN_FAILED');
    expect(res.body.total).toBeGreaterThanOrEqual(2);
    const rows = res.body.data as { userId: number | null; entityId: number | null; after: { username: string } }[];
    expect(rows.some((r) => r.entityId === target.id && r.after.username === target.username)).toBe(true);
    expect(rows.some((r) => r.userId === null && r.after.username === 'ma-nhan-vien-la')).toBe(true);
    expect(res.text).not.toContain('SaiPass999');
  });
});

describe('GET /api/audit', () => {
  it('USER → 403, chưa đăng nhập → 401', async () => {
    const user = await ctx.loginAs('USER');
    expect((await user.agent.get('/api/audit')).status).toBe(403);
    expect((await ctx.anonymous().get('/api/audit')).status).toBe(401);
  });

  it('không có route sửa/xóa nhật ký (404 với ADMIN)', async () => {
    const { agent } = await ctx.loginAs('ADMIN');
    for (const call of [
      agent.post('/api/audit').send({}),
      agent.put('/api/audit/1').send({}),
      agent.patch('/api/audit/1').send({}),
      agent.delete('/api/audit/1'),
      agent.delete('/api/audit'),
    ]) {
      expect((await call).status).toBe(404);
    }
  });

  it('lọc theo người/đối tượng/khoảng ngày (giờ VN)/nhân sự (Mã CBVC), phân trang', async () => {
    const { agent } = await ctx.loginAs('ADMIN');
    const db = getDb();
    const unit = await db.insertInto('units').values({ code: 'AU', name: 'Đv' }).returning('id').executeTakeFirstOrThrow();
    const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'AD', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow();
    const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'AT', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
    const emp = await db
      .insertInto('employees')
      .values({
        full_name: 'Trần Thị Bích',
        staff_code: 'CB777',
        gender: 'FEMALE',
        date_of_birth: '1990-05-05',
        unit_id: unit.id,
        department_id: dept.id,
        employee_type_id: type.id,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const ins = (created_at: string, employeeId: number | null) =>
      db
        .insertInto('audit_logs')
        .values({ user_id: null, action: 'CREATE', entity: 'record', entity_id: 1, employee_id: employeeId, created_at })
        .execute();
    // 2026-03-01 00:30 giờ VN = 2026-02-28T17:30Z ; 2026-03-01 23:59 VN = 2026-03-01T16:59Z
    await ins('2026-02-28T17:30:00.000Z', emp.id);
    await ins('2026-03-01T16:59:00.000Z', emp.id);
    await ins('2026-03-01T17:00:00.000Z', null); // 02/03 00:00 VN
    await ins('2026-02-28T16:59:59.000Z', null); // 28/02 23:59 VN

    const day = await agent.get('/api/audit?entity=record&from=2026-03-01&to=2026-03-01');
    expect(day.body.total).toBe(2);

    const byCode = await agent.get('/api/audit?staffCode=%20cb777%20');
    expect(byCode.body.total).toBe(2);
    expect(byCode.body.data[0]).toMatchObject({ staffCode: 'CB777', employeeName: 'Trần Thị Bích', employeeId: emp.id });
    expect((await agent.get(`/api/audit?employeeId=${emp.id}`)).body.total).toBe(2);
    expect((await agent.get('/api/audit?staffCode=KHONGCO')).body.total).toBe(0);

    const page = await agent.get('/api/audit?entity=record&pageSize=1&page=2');
    expect(page.body).toMatchObject({ total: 4, page: 2, pageSize: 1 });
    expect(page.body.data).toHaveLength(1);
  });

  it('tham số sai → 400', async () => {
    const { agent } = await ctx.loginAs('ADMIN');
    expect((await agent.get('/api/audit?from=2026-13-40')).status).toBe(400);
    expect((await agent.get('/api/audit?action=XOA')).status).toBe(400);
    expect((await agent.get('/api/audit?userId=abc')).status).toBe(400);
  });
});
