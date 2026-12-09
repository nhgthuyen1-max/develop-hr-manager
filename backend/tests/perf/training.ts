/**
 * Đo hiệu năng đào tạo với dữ liệu mẫu đầy đủ (PLAN-DAO-TAO DT-B10): `npm run perf:training -w backend`.
 * DB tạm `seed:large` (3.000 nhân sự) + ~30.000 lớp qua đường chính thức (`seedLargeTraining`, có bản ghi liên kết); ứng dụng thật.
 * DT-US9: danh sách (nhiều kiểu lọc/sắp xếp, tuần tự) p95 ≤ 300 ms; xuất Excel ≤ 20.000 dòng ≤ 5 s.
 * DT-US1: rà soát thông tin còn thiếu gồm khóa `tr.<id>` của các loại hình, p95 ≤ 500 ms; xuất Excel ≤ 3 s.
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
const LIST_P95_MS = 300;
const EXPORT_MS = 5000;
const ROUNDS = 10;
const REVIEW_P95_MS = 500;
const REVIEW_EXPORT_MS = 3000;
const REVIEW_REQUESTS = 60;

const percentile = (sorted: number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];

interface FieldsBody { general: { key: string }[]; photo: { key: string }[]; training: { key: string }[] }

async function measureReview(base: string, headers: Record<string, string>): Promise<boolean> {
  const fields = (await (await fetch(`${base}/api/missing-info/fields`, { headers })).json()) as FieldsBody;
  const keys = [...fields.general.slice(0, 5).map((i) => i.key), fields.photo[0].key, ...fields.training.map((i) => i.key)];
  process.stdout.write(`Rà soát ${keys.length} trường: ${keys.join(', ')}\n`);
  const timings: number[] = [];
  let total = 0;
  let non200 = 0;
  for (let i = 0; i < REVIEW_REQUESTS; i += 1) {
    const started = performance.now();
    const res = await fetch(`${base}/api/missing-info?fields=${keys.join(',')}&includeLeft=true&pageSize=50&page=${(i % 20) + 1}`, { headers });
    const body = (await res.json()) as { total?: number };
    timings.push(performance.now() - started);
    if (res.status !== 200) non200 += 1;
    total = body.total ?? total;
  }
  const sorted = timings.sort((a, b) => a - b);
  const p95 = percentile(sorted, 0.95);
  process.stdout.write(`Rà soát (gồm tr.): ${REVIEW_REQUESTS} lượt tuần tự: p50 ${percentile(sorted, 0.5).toFixed(0)} ms, p95 ${p95.toFixed(0)} ms, max ${sorted[sorted.length - 1].toFixed(0)} ms (tổng ${total} người, giới hạn p95 ≤ ${REVIEW_P95_MS} ms, HTTP không-200: ${non200})\n`);
  const started = performance.now();
  const exported = await fetch(`${base}/api/missing-info/export?fields=${keys.join(',')}&includeLeft=true`, { headers });
  const size = (await exported.arrayBuffer()).byteLength;
  const exportMs = performance.now() - started;
  process.stdout.write(`Xuất Excel rà soát ${total} dòng: ${exportMs.toFixed(0)} ms (${(size / 1024).toFixed(0)} KB, HTTP ${exported.status}; giới hạn ≤ ${REVIEW_EXPORT_MS} ms)\n`);
  return p95 > REVIEW_P95_MS || non200 > 0 || exported.status !== 200 || exportMs > REVIEW_EXPORT_MS;
}

async function main(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-perf-training-'));
  const config = parseConfig({ SESSION_SECRET: 'perf-secret-'.padEnd(40, 'x'), DATA_DIR: dir, FRONTEND_DIST: path.join(dir, 'none'), LOG_LEVEL: 'silent' });
  openDb(config.dbPath);
  let failed = false;
  try {
    const db = getDb();
    await migrateToLatest(db);
    await seedBase();
    await seedLarge();
    const seedStarted = performance.now();
    const seeded = await seedLargeTraining();
    process.stdout.write(`Sinh lớp qua đường chính thức: ${seeded.coursesAdded} lớp (${seeded.linkedAdded} có bản ghi liên kết, ${seeded.incompleteAdded} chưa hoàn thành) trong ${((performance.now() - seedStarted) / 1000).toFixed(1)} s\n`);
    await db.insertInto('users')
      .values({ username: 'perf', full_name: 'Perf', password_hash: await hashPassword(PASSWORD, 4), role: 'ADMIN', must_change_password: 0 })
      .execute();
    const count = (sql: string): number => (getSqlite().prepare(sql).get() as { n: number }).n;
    process.stdout.write(`Dữ liệu: ${count('SELECT COUNT(*) AS n FROM employees')} nhân sự, ${count('SELECT COUNT(*) AS n FROM training_courses')} lớp đào tạo, ${count('SELECT COUNT(*) AS n FROM training_courses WHERE linked_record_id IS NOT NULL')} lớp có bản ghi liên kết\n`);
    const typeId = count("SELECT MIN(id) AS n FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO'");
    const unitId = count('SELECT MIN(id) AS n FROM units');

    const server = createApp({ config, logger: pino({ level: 'silent' }) }).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST', headers: { 'content-type': 'application/json', [CSRF_HEADER]: CSRF_VALUE }, body: JSON.stringify({ username: 'perf', password: PASSWORD }),
      });
      if (login.status !== 200) throw new Error(`Đăng nhập thất bại: ${login.status}`);
      const headers = { cookie: (login.headers.getSetCookie()[0] ?? '').split(';')[0], [CSRF_HEADER]: CSRF_VALUE };

      const variants = [
        'includeLeft=true&pageSize=50',
        'pageSize=50&sort=staffCode',
        'includeLeft=true&pageSize=100&sort=className',
        `includeLeft=true&typeItemId=${typeId}&sort=startDate`,
        `unitId=${unitId}&startFrom=2018-01-01&startTo=2022-12-31`,
        'includeLeft=true&q=truong dao tao 7',
        'includeLeft=true&q=lop boi duong 15',
        'includeLeft=true&completed=1&linkStatus=NO_LINK',
      ];
      const timings: number[] = [];
      let non200 = 0;
      let lastTotal = 0;
      for (let round = 0; round < ROUNDS; round += 1) {
        for (const query of variants) {
          const started = performance.now();
          const res = await fetch(`${base}/api/training-courses?${query}&page=${(round % 5) + 1}`, { headers });
          const body = (await res.json()) as { total?: number };
          timings.push(performance.now() - started);
          if (res.status !== 200) non200 += 1;
          lastTotal = body.total ?? lastTotal;
        }
      }
      const sorted = timings.sort((a, b) => a - b);
      const p95 = percentile(sorted, 0.95);
      process.stdout.write(`Danh sách ${variants.length} kiểu lọc/sắp xếp × ${ROUNDS} vòng = ${timings.length} lượt tuần tự: p50 ${percentile(sorted, 0.5).toFixed(0)} ms, p95 ${p95.toFixed(0)} ms, max ${sorted[sorted.length - 1].toFixed(0)} ms (giới hạn p95 ≤ ${LIST_P95_MS} ms, HTTP không-200: ${non200}; lượt cuối total ${lastTotal})\n`);
      failed ||= p95 > LIST_P95_MS || non200 > 0;

      const started = performance.now();
      const exported = await fetch(`${base}/api/training-courses/export?includeLeft=true&startFrom=2015-01-01&startTo=2021-06-30`, { headers });
      const size = (await exported.arrayBuffer()).byteLength;
      const exportMs = performance.now() - started;
      process.stdout.write(`Xuất Excel (bộ lọc ngày bắt đầu): ${exportMs.toFixed(0)} ms (${(size / 1024).toFixed(0)} KB, HTTP ${exported.status}; giới hạn ≤ ${EXPORT_MS} ms)\n`);
      failed ||= exported.status !== 200 || exportMs > EXPORT_MS;
      failed ||= await measureReview(base, headers);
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
