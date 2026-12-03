import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Express } from 'express';
import pino from 'pino';
import { createApp } from '../src/app';
import { AppConfig, parseConfig } from '../src/config';
import { closeDb, getDb, openDb } from '../src/db/connection';
import { migrateToLatest } from '../src/db/migrations';
import type { Role } from '../src/db/schema';

export const TEST_SESSION_SECRET = 'test-secret-'.padEnd(40, 'x');

export interface TestContext {
  config: AppConfig;
  app: Express;
  tmpDir: string;
  /** Chèn trực tiếp một tài khoản (chưa qua API) với vai trò cho trước. */
  insertUser: (role: Role, overrides?: { username?: string; passwordHash?: string }) => Promise<number>;
  cleanup: () => Promise<void>;
}

/** DB tạm (tệp trong thư mục tạm, đã migrate) + app Express dùng chung kết nối getDb(). */
export async function createTestContext(): Promise<TestContext> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-test-'));
  const config = parseConfig({
    SESSION_SECRET: TEST_SESSION_SECRET,
    DATA_DIR: tmpDir,
    FRONTEND_DIST: path.join(tmpDir, 'no-frontend'),
    LOG_LEVEL: 'silent',
  });
  openDb(config.dbPath);
  await migrateToLatest(getDb());
  const app = createApp({ config, logger: pino({ level: 'silent' }) });

  let counter = 0;
  const insertUser: TestContext['insertUser'] = async (role, overrides = {}) => {
    counter += 1;
    const row = await getDb()
      .insertInto('users')
      .values({
        username: overrides.username ?? `${role.toLowerCase()}${counter}`,
        full_name: `Tài khoản ${role} ${counter}`,
        password_hash: overrides.passwordHash ?? '!',
        role,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  };

  const cleanup = async (): Promise<void> => {
    await closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  return { config, app, tmpDir, insertUser, cleanup };
}
