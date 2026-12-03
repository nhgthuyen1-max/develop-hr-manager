import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { createTestContext, TEST_PASSWORD, TestContext } from './helpers';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.cleanup();
});

const newUser = (overrides = {}) => ({
  username: `nv${Math.random().toString(36).slice(2, 8)}`,
  fullName: 'Nguyễn Thị Ánh',
  password: 'Matkhau123',
  role: 'USER',
  ...overrides,
});

describe('US-02 quản lý tài khoản', () => {
  it('tạo tài khoản → 201, bắt đổi mật khẩu lần đầu, không lộ hash', async () => {
    const { agent } = await ctx.loginAs('ADMIN');
    const body = newUser();
    const res = await agent.post('/api/users').send(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ username: body.username, fullName: body.fullName, role: 'USER', isActive: true, mustChangePassword: true });
    expect(res.text).not.toContain('password');
    const login = await ctx.anonymous().post('/api/auth/login').send({ username: body.username, password: body.password });
    expect(login.status).toBe(200);
  });

  it('mật khẩu yếu → 400 theo trường; thiếu chữ/số/ngắn', async () => {
    const { agent } = await ctx.loginAs('ADMIN');
    for (const password of ['abc12', 'abcdefgh', '12345678', '']) {
      const res = await agent.post('/api/users').send(newUser({ password }));
      expect(res.status).toBe(400);
      expect(res.body.error.details.password).toBeTypeOf('string');
    }
  });

  it('tên đăng nhập trùng (kể cả khác hoa/thường) → 409; sai định dạng/vai trò → 400', async () => {
    const { agent } = await ctx.loginAs('ADMIN');
    const body = newUser({ username: 'tranvana' });
    expect((await agent.post('/api/users').send(body)).status).toBe(201);
    expect((await agent.post('/api/users').send(newUser({ username: 'TranVanA' }))).status).toBe(409);
    expect((await agent.post('/api/users').send(newUser({ username: 'a b' }))).status).toBe(400);
    expect((await agent.post('/api/users').send(newUser({ role: 'SUPER' }))).status).toBe(400);
  });

  it('USER không tạo/sửa/reset được (403)', async () => {
    const { agent } = await ctx.loginAs('USER');
    expect((await agent.post('/api/users').send(newUser())).status).toBe(403);
    expect((await agent.patch('/api/users/1').send({ isActive: false })).status).toBe(403);
    expect((await agent.post('/api/users/1/reset-password').send({ newPassword: 'Abcdefg1' })).status).toBe(403);
  });

  it('đổi vai trò/khóa/mở; khóa hủy phiên đang có', async () => {
    const admin = await ctx.loginAs('ADMIN');
    const target = await ctx.loginAs('USER');
    expect((await target.agent.get('/api/auth/me')).status).toBe(200);

    const lock = await admin.agent.patch(`/api/users/${target.userId}`).send({ isActive: false });
    expect(lock.status).toBe(200);
    expect(lock.body.isActive).toBe(false);
    expect((await target.agent.get('/api/auth/me')).status).toBe(401);

    const unlock = await admin.agent.patch(`/api/users/${target.userId}`).send({ isActive: true, role: 'ADMIN', fullName: 'Tên mới' });
    expect(unlock.body).toMatchObject({ isActive: true, role: 'ADMIN', fullName: 'Tên mới' });
  });

  it('PATCH rỗng → 400; tài khoản không tồn tại → 404; id sai → 400', async () => {
    const { agent } = await ctx.loginAs('ADMIN');
    expect((await agent.patch('/api/users/1').send({})).status).toBe(400);
    expect((await agent.patch('/api/users/99999').send({ fullName: 'X' })).status).toBe(404);
    expect((await agent.patch('/api/users/abc').send({ fullName: 'X' })).status).toBe(400);
  });

  it('ADMIN tự khóa / tự hạ quyền → 400', async () => {
    const { agent, userId } = await ctx.loginAs('ADMIN');
    expect((await agent.patch(`/api/users/${userId}`).send({ isActive: false })).status).toBe(400);
    expect((await agent.patch(`/api/users/${userId}`).send({ role: 'USER' })).status).toBe(400);
    const me = await agent.get('/api/auth/me');
    expect(me.body.user.role).toBe('ADMIN');
  });

  it('khóa/hạ quyền ADMIN hoạt động cuối cùng → 400', async () => {
    const { agent, userId } = await ctx.loginAs('ADMIN');
    // Chỉ còn một ADMIN hoạt động: khóa hết các ADMIN khác trực tiếp trong DB
    await getDb().updateTable('users').set({ is_active: 0 }).where('role', '=', 'ADMIN').where('id', '!=', userId).execute();
    // Tạo thêm 1 ADMIN đã khóa rồi thử mở: ok; còn thao tác với admin cuối cùng (chính mình) bị chặn
    const res = await agent.patch(`/api/users/${userId}`).send({ role: 'USER' });
    expect(res.status).toBe(400);
    // Khôi phục để không ảnh hưởng test khác
    await getDb().updateTable('users').set({ is_active: 1 }).where('role', '=', 'ADMIN').execute();
  });

  it('hạ quyền ADMIN khác được khi vẫn còn ADMIN hoạt động', async () => {
    const actor = await ctx.loginAs('ADMIN');
    const other = await ctx.insertUser('ADMIN');
    // Chỉ actor và other còn hoạt động
    await getDb().updateTable('users').set({ is_active: 0 }).where('role', '=', 'ADMIN').where('id', 'not in', [actor.userId, other.id]).execute();
    // actor hạ quyền other: được (còn actor)
    expect((await actor.agent.patch(`/api/users/${other.id}`).send({ role: 'USER' })).status).toBe(200);
    await getDb().updateTable('users').set({ is_active: 1 }).where('role', '=', 'ADMIN').execute();
  });

  it('reset mật khẩu → hủy mọi phiên cũ, mật khẩu cũ hết hiệu lực, bắt đổi mật khẩu', async () => {
    const admin = await ctx.loginAs('ADMIN');
    const target = await ctx.loginAs('USER');
    const weak = await admin.agent.post(`/api/users/${target.userId}/reset-password`).send({ newPassword: 'yeu' });
    expect(weak.status).toBe(400);

    const res = await admin.agent.post(`/api/users/${target.userId}/reset-password`).send({ newPassword: 'Moi12345' });
    expect(res.status).toBe(200);
    expect(res.body.mustChangePassword).toBe(true);
    expect((await target.agent.get('/api/auth/me')).status).toBe(401);
    expect(
      (getSqlite().prepare('SELECT COUNT(*) c FROM sessions WHERE user_id = ?').get(target.userId) as { c: number }).c,
    ).toBe(0);
    expect((await ctx.anonymous().post('/api/auth/login').send({ username: target.username, password: TEST_PASSWORD })).status).toBe(401);
    const again = await ctx.anonymous().post('/api/auth/login').send({ username: target.username, password: 'Moi12345' });
    expect(again.status).toBe(200);
    expect(again.body.user.mustChangePassword).toBe(true);
    expect((await admin.agent.post('/api/users/99999/reset-password').send({ newPassword: 'Moi12345' })).status).toBe(404);
  });

  it('danh sách phân trang + tìm kiếm', async () => {
    const { agent } = await ctx.loginAs('ADMIN');
    await agent.post('/api/users').send(newUser({ username: 'timkiem01', fullName: 'Lê Văn Tìm' }));
    const res = await agent.get('/api/users?q=timkiem&pageSize=1');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 1, page: 1, pageSize: 1 });
    expect(res.body.data[0].username).toBe('timkiem01');
    const wildcard = await agent.get('/api/users?q=%25');
    expect(wildcard.status).toBe(200);
    expect(wildcard.body.total).toBe(0);
    const big = await agent.get('/api/users?pageSize=1000');
    expect(big.body.pageSize).toBe(100);
  });
});
