import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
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

describe('giới hạn đăng nhập sai theo IP (M-01)', () => {
  it('20 lần sai/phút (đổi tên liên tục) → 429 kể cả đúng mật khẩu; sau 1 phút dùng lại được', async () => {
    const { username } = await ctx.insertUser('USER');
    const agent = ctx.anonymous();
    for (let i = 0; i < 20; i += 1) {
      expect((await login(agent, `nguoi-la-${i}`, 'SaiMatKhau1')).status).toBe(401);
    }
    const blocked = await login(agent, username, TEST_PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61 * 1000);
    expect((await login(agent, username, TEST_PASSWORD)).status).toBe(200);
  });
});
