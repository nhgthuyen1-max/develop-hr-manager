import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Express } from 'express';
import pino from 'pino';
import request from 'supertest';
import { createApp } from '../src/app';
import { AppConfig, parseConfig } from '../src/config';
import { closeDb, getDb, openDb } from '../src/db/connection';
import { migrateToLatest } from '../src/db/migrations';
import type { Role } from '../src/db/schema';
import { CSRF_HEADER, CSRF_VALUE } from '../src/middleware/csrf';
import { hashPassword } from '../src/modules/auth/password';
import type { ImportTestHooks } from '../src/modules/import/types';

export const TEST_PASSWORD = 'Passw0rd1';
export const TEST_SESSION_SECRET = 'test-secret-'.padEnd(40, 'x');

export interface TestContext {
  config: AppConfig;
  app: Express;
  tmpDir: string;
  /** Chèn trực tiếp một tài khoản (chưa qua API) với vai trò cho trước; mật khẩu mặc định TEST_PASSWORD. */
  insertUser: (
    role: Role,
    overrides?: { username?: string; password?: string; mustChangePassword?: boolean },
  ) => Promise<{ id: number; username: string }>;
  /** Tạo tài khoản theo vai trò rồi đăng nhập qua API; agent tự gửi cookie + header CSRF. */
  loginAs: (role: Role) => Promise<{ agent: ReturnType<typeof request.agent>; userId: number; username: string }>;
  /** Agent chưa đăng nhập, đã gắn header CSRF. */
  anonymous: () => ReturnType<typeof request.agent>;
  cleanup: () => Promise<void>;
}

/** DB tạm (tệp trong thư mục tạm, đã migrate) + app Express dùng chung kết nối getDb(). */
export async function createTestContext(options: { importTestHooks?: ImportTestHooks } = {}): Promise<TestContext> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-test-'));
  const config = parseConfig({
    SESSION_SECRET: TEST_SESSION_SECRET,
    DATA_DIR: tmpDir,
    FRONTEND_DIST: path.join(tmpDir, 'no-frontend'),
    LOG_LEVEL: 'silent',
  });
  openDb(config.dbPath);
  await migrateToLatest(getDb());
  const app = createApp({ config, logger: pino({ level: 'silent' }), importTestHooks: options.importTestHooks });

  let counter = 0;
  const insertUser: TestContext['insertUser'] = async (role, overrides = {}) => {
    counter += 1;
    const username = overrides.username ?? `${role.toLowerCase()}${counter}`;
    const row = await getDb()
      .insertInto('users')
      .values({
        username,
        full_name: `Tài khoản ${role} ${counter}`,
        password_hash: await hashPassword(overrides.password ?? TEST_PASSWORD, 4), // cost thấp cho nhanh
        role,
        must_change_password: overrides.mustChangePassword ? 1 : 0,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return { id: row.id, username };
  };

  const anonymous: TestContext['anonymous'] = () => request.agent(app).set(CSRF_HEADER, CSRF_VALUE);

  const loginAs: TestContext['loginAs'] = async (role) => {
    const { id, username } = await insertUser(role);
    const agent = anonymous();
    const res = await agent.post('/api/auth/login').send({ username, password: TEST_PASSWORD });
    if (res.status !== 200) throw new Error(`Đăng nhập test thất bại: ${res.status} ${res.text}`);
    return { agent, userId: id, username };
  };

  const cleanup = async (): Promise<void> => {
    await closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  return { config, app, tmpDir, insertUser, loginAs, anonymous, cleanup };
}
