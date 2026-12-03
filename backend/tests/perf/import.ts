/**
 * Đo hiệu năng nhập Excel 10.000 dòng (PLAN US-19): `npm run perf:import -w backend`.
 * Dùng DB tạm với `seed:large` (3.000 nhân sự × ~10 bản ghi chức năng), gọi API thật bằng supertest.
 * Ngưỡng: kiểm tra ≤ 15 s; sao lưu ≤ 5 s; ghi ≤ 10 s; tổng khóa ghi ≤ 20 s; ROLLBACK ≤ 2 s; khôi phục vật lý ≤ 30 s.
 * Đặt NODE_ENV=test để dùng móc đo từng pha (chỉ có tác dụng trong tiến trình đo này).
 */
process.env.NODE_ENV = 'test';

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import pino from 'pino';
import request from 'supertest';
import { createApp } from '../../src/app';
import { parseConfig } from '../../src/config';
import { closeDb, getDb, getSqlite, openDb } from '../../src/db/connection';
import { migrateToLatest } from '../../src/db/migrations';
import { seedBase } from '../../src/db/seed/base';
import { LARGE_EMPLOYEES, LARGE_RECORDS_PER_EMPLOYEE, seedLarge } from '../../src/db/seed/large';
import { CSRF_HEADER, CSRF_VALUE } from '../../src/middleware/csrf';
import { hashPassword } from '../../src/modules/auth/password';
import type { ImportTestHooks } from '../../src/modules/import/types';
import { buildXlsx } from '../import-helpers';

const ROWS = 10_000;
const LIMITS = { validate: 15, backup: 5, write: 10, lock: 20, rollback: 2, restore: 30 } as const;

const results: { name: string; seconds: number; limit: number }[] = [];
const record = (name: string, ms: number, limit: number): void => {
  results.push({ name, seconds: ms / 1000, limit });
};

const logged: Record<string, unknown>[] = [];
const logger = pino({ level: 'info' }, { write: (chunk: string) => void logged.push(JSON.parse(chunk)) });
const hooks: ImportTestHooks = {};

async function prepareDatabase(passwordHash: string): Promise<{ functionId: number; keys: string[] }> {
  await seedBase();
  await seedLarge();
  getSqlite().prepare("INSERT INTO users (username, full_name, password_hash, role, must_change_password) VALUES ('perf', 'Perf', ?, 'ADMIN', 0)").run(passwordHash);
  const fn = getSqlite().prepare("SELECT id FROM functions WHERE code = 'trinh_do_chuyen_mon'").get() as { id: number };
  return { functionId: fn.id, keys: ['staffCode', 'loai_bang', 'chuyen_nganh', 'nam_tot_nghiep', 'ngay_cap'] };
}

const functionRows = (tag: string): (string | number)[][] =>
  Array.from({ length: ROWS }, (_, i) => [`LG${String((i % LARGE_EMPLOYEES) + 1).padStart(5, '0')}`, 'DAIHOC', `Nhập ${tag} ${i}`, 2010, '01/06/2010']);

const employeeKeys = ['staffCode', 'fullName', 'gender', 'dateOfBirth', 'unitCode', 'departmentCode', 'employeeTypeCode'];
const employeeRows = (tag: string): (string | number)[][] =>
  Array.from({ length: ROWS }, (_, i) => [`${tag}${String(i).padStart(5, '0')}`, `Người ${tag}${i}`, 'NAM', '15/05/1990', 'BVDK', 'BVDK-NOI', 'VIENCHUC']);

interface Target {
  label: string;
  field: Record<string, string>;
  build(tag: string): Promise<Buffer>;
}

async function main(): Promise<void> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-perf-import-'));
  const config = parseConfig({
    SESSION_SECRET: 'perf-secret-'.padEnd(40, 'x'), DATA_DIR: tmpDir, FRONTEND_DIST: path.join(tmpDir, 'none'), LOG_LEVEL: 'silent',
  });
  openDb(config.dbPath);
  await migrateToLatest(getDb());
  const { functionId, keys } = await prepareDatabase(await hashPassword('Passw0rd1', 4));
  const app = createApp({ config, logger, importTestHooks: hooks });
  const agent = request.agent(app).set(CSRF_HEADER, CSRF_VALUE);
  const login = await agent.post('/api/auth/login').send({ username: 'perf', password: 'Passw0rd1' });
  if (login.status !== 200) throw new Error(`Đăng nhập thất bại: ${login.status}`);

  const targets: Target[] = [
    { label: 'chức năng', field: { target: 'function', functionId: String(functionId) },
      build: (tag) => buildXlsx([{ rows: [keys, keys, ...functionRows(tag)] }]) },
    { label: 'hồ sơ', field: { target: 'employees', mode: 'CREATE' },
      build: (tag) => buildXlsx([{ rows: [employeeKeys, employeeKeys, ...employeeRows(tag)] }]) },
  ];

  const validate = async (target: Target, tag: string): Promise<string> => {
    const file = await target.build(tag);
    let req = agent.post('/api/imports/validate');
    for (const [k, v] of Object.entries(target.field)) req = req.field(k, v);
    const started = performance.now();
    const res = await req.attach('file', file, 'perf.xlsx');
    record(`Kiểm tra ${ROWS} dòng (${target.label})`, performance.now() - started, LIMITS.validate);
    if (res.status !== 200 || res.body.errorRows !== 0) throw new Error(`Kiểm tra thất bại: ${res.status} ${res.text.slice(0, 300)}`);
    return res.body.importId as string;
  };

  for (const [t, target] of targets.entries()) {
    const prefix = `T${t}`;
    // 1. Lỗi ở dòng cuối → ROLLBACK.
    let id = await validate(target, `${prefix}a`);
    let failedAt = 0;
    hooks.beforeRow = ({ index }) => {
      if (index === ROWS) {
        failedAt = performance.now();
        throw new Error('Lỗi giả lập');
      }
    };
    let res = await agent.post(`/api/imports/${id}/commit`);
    record(`ROLLBACK ${ROWS} dòng (${target.label})`, performance.now() - failedAt, LIMITS.rollback);
    if (res.body.error?.code !== 'IMPORT_ROLLED_BACK') throw new Error(`Kỳ vọng IMPORT_ROLLED_BACK: ${res.text.slice(0, 300)}`);

    // 2. Lỗi ở dòng cuối + ép khôi phục vật lý.
    id = await validate(target, `${prefix}b`);
    hooks.safety = { forcePhysicalRestore: true };
    res = await agent.post(`/api/imports/${id}/commit`);
    record(`Khôi phục vật lý (${target.label})`, performance.now() - failedAt, LIMITS.restore);
    if (res.body.error?.code !== 'IMPORT_ROLLED_BACK') throw new Error(`Kỳ vọng IMPORT_ROLLED_BACK: ${res.text.slice(0, 300)}`);
    delete hooks.safety;

    // 3. Thành công: tách các pha.
    id = await validate(target, `${prefix}c`);
    const mark = { start: 0, backupStart: 0, writeStart: 0 };
    hooks.safety = { duringBackup: async () => { mark.backupStart = performance.now(); } };
    hooks.beforeRow = ({ index }) => { if (index === 1) mark.writeStart = performance.now(); };
    mark.start = performance.now();
    res = await agent.post(`/api/imports/${id}/commit`);
    const end = performance.now();
    if (res.status !== 200) throw new Error(`Commit thất bại: ${res.status} ${res.text.slice(0, 300)}`);
    record(`Sao lưu trước nhập (${target.label})`, mark.writeStart - mark.backupStart, LIMITS.backup);
    record(`Ghi ${ROWS} dòng (${target.label})`, end - mark.writeStart, LIMITS.write);
    record(`Tổng thời gian khóa ghi (${target.label})`, end - mark.start, LIMITS.lock);
    delete hooks.safety;
    delete hooks.beforeRow;
  }

  await closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });

  const width = Math.max(...results.map((r) => r.name.length));
  let failed = false;
  process.stdout.write(`Nhập ${ROWS} dòng trên DB seed:large (${LARGE_EMPLOYEES} nhân sự x ${LARGE_RECORDS_PER_EMPLOYEE} bản ghi)\n`);
  for (const r of results) {
    const ok = r.seconds <= r.limit;
    if (!ok) failed = true;
    process.stdout.write(`${ok ? 'ĐẠT ' : 'LỖI '} ${r.name.padEnd(width)}  ${r.seconds.toFixed(2).padStart(6)} s  (≤ ${r.limit} s)\n`);
  }
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  process.stderr.write(`Lỗi: ${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
