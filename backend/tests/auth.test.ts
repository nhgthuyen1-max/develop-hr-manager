import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb, getSqlite, reopenDb } from '../src/db/connection';
import { createTestContext, TEST_PASSWORD, TestContext } from './helpers';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.cleanup();
});
afterEach(() => {
  vi.useRealTimers();
});

const login = (agent: ReturnType<TestContext['anonymous']>, username: string, password: string) =>
  agent.post('/api/auth/login').send({ username, password });

describe('US-01 đăng nhập', () => {
  it('đúng thông tin → 200, cookie hrsid HttpOnly SameSite=Strict, không lộ password_hash', async () => {
    const { username } = await ctx.insertUser('USER');
    const res = await login(ctx.anonymous(), username, TEST_PASSWORD);
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe(username);
    expect(res.text).not.toContain('password_hash');
    expect(res.text).not.toContain('$2');
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/hrsid=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
  });

  it('sai mật khẩu và sai tên đều 401 cùng một thông báo', async () => {
    const { username } = await ctx.insertUser('USER');
    const a = await login(ctx.anonymous(), username, 'SaiMatKhau1');
    const b = await login(ctx.anonymous(), 'khong-co-nguoi-nay', 'SaiMatKhau1');
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe('Tên đăng nhập hoặc mật khẩu không đúng');
    expect(b.body.error.message).toBe(a.body.error.message);
  });

  it('sai 5 lần → các lần sau 429 (kể cả đúng mật khẩu), hết 15 phút thì đăng nhập lại được', async () => {
    const { username } = await ctx.insertUser('USER');
    const agent = ctx.anonymous();
    for (let i = 0; i < 5; i += 1) {
      expect((await login(agent, username, 'SaiMatKhau1')).status).toBe(401);
    }
    const locked = await login(agent, username, TEST_PASSWORD);
    expect(locked.status).toBe(429);
    expect(locked.headers['retry-after']).toBeDefined();
    // tên khác hoa/thường vẫn tính cùng tên
    expect((await login(agent, username.toUpperCase(), TEST_PASSWORD)).status).toBe(429);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 15 * 60 * 1000 + 1000);
    expect((await login(agent, username, TEST_PASSWORD)).status).toBe(200);
  });

  it('tên đăng nhập > 64 ký tự → 400, không ghi nhật ký', async () => {
    const before = await getDb().selectFrom('audit_logs').select('id').where('action', '=', 'LOGIN_FAILED').execute();
    const res = await login(ctx.anonymous(), 'u'.repeat(65), 'x');
    expect(res.status).toBe(400);
    const after = await getDb().selectFrom('audit_logs').select('id').where('action', '=', 'LOGIN_FAILED').execute();
    expect(after).toHaveLength(before.length);
    expect((await login(ctx.anonymous(), 'u'.repeat(64), 'x')).status).toBe(401);
  });

  it('tài khoản bị khóa → 403', async () => {
    const { id, username } = await ctx.insertUser('USER');
    await getDb().updateTable('users').set({ is_active: 0 }).where('id', '=', id).execute();
    const res = await login(ctx.anonymous(), username, TEST_PASSWORD);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('chưa đăng nhập → 401; phiên hết hạn → 401', async () => {
    expect((await ctx.anonymous().get('/api/auth/me')).status).toBe(401);
    expect((await ctx.anonymous().get('/api/users')).status).toBe(401);

    const { agent } = await ctx.loginAs('USER');
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    getSqlite().prepare('UPDATE sessions SET expires_at = ?').run(Date.now() - 1000);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('phiên kéo dài 8 giờ không hoạt động (expires_at gia hạn sau mỗi request)', async () => {
    const { agent, userId } = await ctx.loginAs('USER');
    const read = () =>
      (getSqlite().prepare('SELECT expires_at FROM sessions WHERE user_id = ?').get(userId) as { expires_at: number })
        .expires_at;
    const first = read();
    expect(first - Date.now()).toBeGreaterThan(7.9 * 3600 * 1000);
    getSqlite().prepare('UPDATE sessions SET expires_at = ? WHERE user_id = ?').run(Date.now() + 1000, userId);
    await agent.get('/api/auth/me');
    expect(read() - Date.now()).toBeGreaterThan(7.9 * 3600 * 1000);
  });

  it('session store dùng kết nối hiện tại: phiên vẫn hợp lệ sau reopenDb', async () => {
    const { agent } = await ctx.loginAs('USER');
    await reopenDb();
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  it('logout hủy phiên', async () => {
    const { agent } = await ctx.loginAs('USER');
    expect((await agent.post('/api/auth/logout')).status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('USER gọi /api/users → 403; ADMIN → 200', async () => {
    const user = await ctx.loginAs('USER');
    expect((await user.agent.get('/api/users')).status).toBe(403);
    const admin = await ctx.loginAs('ADMIN');
    expect((await admin.agent.get('/api/users')).status).toBe(200);
  });

  it('thiếu header CSRF khi ghi → 403, kể cả khi đã đăng nhập', async () => {
    const { username } = await ctx.insertUser('USER');
    const noHeader = await request(ctx.app).post('/api/auth/login').send({ username, password: TEST_PASSWORD });
    expect(noHeader.status).toBe(403);

    const admin = await ctx.insertUser('ADMIN');
    const loginRes = await login(ctx.anonymous(), admin.username, TEST_PASSWORD);
    const cookie = (loginRes.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]).join('; ');
    const res = await request(ctx.app).post('/api/users').set('Cookie', cookie).send({});
    expect(res.status).toBe(403);
  });

  it('không response nào của users chứa password_hash', async () => {
    const admin = await ctx.loginAs('ADMIN');
    const list = await admin.agent.get('/api/users');
    expect(list.text).not.toContain('password_hash');
    expect(list.text).not.toContain('$2');
  });
});

describe('must_change_password & đổi mật khẩu', () => {
  it('bị chặn mọi API khác (403) cho tới khi đổi mật khẩu', async () => {
    const { username } = await ctx.insertUser('USER', { mustChangePassword: true });
    const agent = ctx.anonymous();
    expect((await login(agent, username, TEST_PASSWORD)).body.user.mustChangePassword).toBe(true);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    const blocked = await agent.get('/api/users');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const weak = await agent.post('/api/auth/change-password').send({ currentPassword: TEST_PASSWORD, newPassword: 'abc' });
    expect(weak.status).toBe(400);
    const wrong = await agent.post('/api/auth/change-password').send({ currentPassword: 'Sai12345', newPassword: 'MoiMoi123' });
    expect(wrong.status).toBe(400);
    const ok = await agent.post('/api/auth/change-password').send({ currentPassword: TEST_PASSWORD, newPassword: 'MoiMoi123' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.mustChangePassword).toBe(false);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    expect((await login(ctx.anonymous(), username, 'MoiMoi123')).status).toBe(200);
    expect((await login(ctx.anonymous(), username, TEST_PASSWORD)).status).toBe(401);
  });
});
