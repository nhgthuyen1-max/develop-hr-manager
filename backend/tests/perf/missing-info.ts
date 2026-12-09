/**
 * Đo hiệu năng Rà soát thông tin còn thiếu (PLAN-DAO-TAO DT-US1, DT-B02): `npm run perf:missing-info -w backend`.
 * DB tạm `seed:large` (3.000 nhân sự) + ~30.000 lớp đào tạo (`seedLargeTraining`), ứng dụng thật. Rà soát 14 trường (5 thông tin chung +
 * 3 trường chức năng + ảnh + 1 "Chưa có bản ghi" + 4 loại hình đào tạo `tr.<id>`) — p95 ≤ 500 ms trên các trang tuần tự; xuất Excel ≤ 3 s.
 */
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import pino from 'pino';
import { createApp } from '../../src/app';
import { parseConfig } from '../../src/config';
import { closeDb, getDb, getSqlite, openDb } from '../../src/db/connection';
import { migrateToLatest } from '../../src/db/migrations';
import { seedBase } from '../../src/db/seed/base';
import { seedLarge, seedLargeTraining } from '../../src/db/seed/large';
import { CSRF_HEADER, CSRF_VALUE } from '../../src/middleware/csrf';
import { hashPassword } from '../../src/modules/auth/password';

const PASSWORD = 'Passw0rd1';
const REVIEW_P95_MS = 500;
const EXPORT_MS = 3000;
const REQUESTS = 60;

const percentile = (sorted: number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];

interface FieldsBody { general: { key: string }[]; photo: { key: string }[]; functions: { items: { key: string }[] }[]; training: { key: string }[] }

function pickKeys(body: FieldsBody): string[] {
  const general = body.general.slice(0, 5).map((i) => i.key);
  const withRecords = body.functions.filter((f) => f.items.length >= 4);
  const fieldKeys = withRecords.flatMap((f) => f.items.filter((i) => i.key.startsWith('ff.')).slice(0, 3)).slice(0, 3).map((i) => i.key);
  const fn = body.functions[0].items[0].key;
  return [...general, ...fieldKeys, body.photo[0].key, fn, ...body.training.map((i) => i.key)];
}

async function main(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-perf-missing-'));
  const config = parseConfig({ SESSION_SECRET: 'perf-secret-'.padEnd(40, 'x'), DATA_DIR: dir, FRONTEND_DIST: path.join(dir, 'none'), LOG_LEVEL: 'silent' });
  openDb(config.dbPath);
  let failed = false;
  try {
    const db = getDb();
    await migrateToLatest(db);
    await seedBase();
    await seedLarge();
    await seedLargeTraining();
    await db.insertInto('users')
      .values({ username: 'perf', full_name: 'Perf', password_hash: await hashPassword(PASSWORD, 4), role: 'ADMIN', must_change_password: 0 })
      .execute();
    const count = (sql: string): number => (getSqlite().prepare(sql).get() as { n: number }).n;
    process.stdout.write(`Dữ liệu: ${count('SELECT COUNT(*) AS n FROM employees')} nhân sự, ${count('SELECT COUNT(*) AS n FROM function_records')} bản ghi chức năng\n`);

    const server = createApp({ config, logger: pino({ level: 'silent' }) }).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST', headers: { 'content-type': 'application/json', [CSRF_HEADER]: CSRF_VALUE }, body: JSON.stringify({ username: 'perf', password: PASSWORD }),
      });
      if (login.status !== 200) throw new Error(`Đăng nhập thất bại: ${login.status}`);
      const headers = { cookie: (login.headers.getSetCookie()[0] ?? '').split(';')[0], [CSRF_HEADER]: CSRF_VALUE };
      const keys = pickKeys((await (await fetch(`${base}/api/missing-info/fields`, { headers })).json()) as FieldsBody);
      process.stdout.write(`Trường (${keys.length}): ${keys.join(', ')}\n`);

      const timings: number[] = [];
      let total = 0;
      let non200 = 0;
      for (let i = 0; i < REQUESTS; i += 1) {
        const started = performance.now();
        const res = await fetch(`${base}/api/missing-info?fields=${keys.join(',')}&includeLeft=true&pageSize=50&page=${(i % 20) + 1}`, { headers });
        const body = (await res.json()) as { total?: number };
        timings.push(performance.now() - started);
        if (res.status !== 200) non200 += 1;
        total = body.total ?? total;
      }
      const sorted = timings.sort((a, b) => a - b);
      const p95 = percentile(sorted, 0.95);
      process.stdout.write(`Rà soát ${keys.length} trường, ${REQUESTS} lượt tuần tự: p50 ${percentile(sorted, 0.5).toFixed(0)} ms, p95 ${p95.toFixed(0)} ms, max ${sorted[sorted.length - 1].toFixed(0)} ms (tổng ${total} người, giới hạn p95 ≤ ${REVIEW_P95_MS} ms, HTTP không-200: ${non200})\n`);
      failed ||= p95 > REVIEW_P95_MS || non200 > 0;

      const started = performance.now();
      const exported = await fetch(`${base}/api/missing-info/export?fields=${keys.join(',')}&includeLeft=true`, { headers });
      const size = (await exported.arrayBuffer()).byteLength;
      const exportMs = performance.now() - started;
      process.stdout.write(`Xuất Excel ${total} dòng: ${exportMs.toFixed(0)} ms (${(size / 1024).toFixed(0)} KB, HTTP ${exported.status}; giới hạn ≤ ${EXPORT_MS} ms)\n`);
      failed ||= exported.status !== 200 || exportMs > EXPORT_MS;
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.stdout.write(failed ? 'KHÔNG ĐẠT\n' : 'ĐẠT\n');
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  process.stderr.write(`${String(err)}\n`);
  process.exitCode = 1;
});
