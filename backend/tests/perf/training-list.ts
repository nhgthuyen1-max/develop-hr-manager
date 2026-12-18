/**
 * Đo hiệu năng danh sách lớp đào tạo (PLAN-DAO-TAO DT-US9, DT-B07): `npm run perf:training-list -w backend`.
 * DB tạm `seed:large` (3.000 nhân sự) + 30.000 lớp chèn trực tiếp (10 lớp/nhân sự, 4 loại hình); ứng dụng thật.
 * Danh sách (nhiều kiểu lọc/sắp xếp, tuần tự) p95 ≤ 300 ms; xuất Excel ≤ 20.000 dòng ≤ 5 s.
 * Lớp sinh nhanh không qua API nên không có bản ghi liên kết; đo đầy đủ cùng dữ liệu mẫu do DT-B10 (`perf:training`).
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
import { seedLarge, seedLargePlanning } from '../../src/db/seed/large';
import { CSRF_HEADER, CSRF_VALUE } from '../../src/middleware/csrf';
import { hashPassword } from '../../src/modules/auth/password';

const PASSWORD = 'Passw0rd1';
const LIST_P95_MS = 300;
const EXPORT_MS = 5000;
const ROUNDS = 10;
const COURSES_PER_EMPLOYEE = 10;

const percentile = (sorted: number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];

function insertCourses(): void {
  getSqlite().exec(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${COURSES_PER_EMPLOYEE}),
    types(rn, id) AS (SELECT row_number() OVER (ORDER BY id) - 1, id FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO')
    INSERT INTO training_courses (employee_id, type_item_id, class_name, start_date, end_date, school_name, cost, completed, search_text)
    SELECT e.id, t.id, 'Lớp bồi dưỡng ' || e.id || '-' || n.i, date('2015-01-01', '+' || ((e.id * 7 + n.i * 131) % 3650) || ' days'),
      date('2015-01-01', '+' || ((e.id * 7 + n.i * 131) % 3650 + 30) || ' days'), 'Trường đào tạo ' || (e.id % 40),
      (n.i % 5) * 1000000, 1, 'lop boi duong ' || e.id || '-' || n.i || ' truong dao tao ' || (e.id % 40)
    FROM employees e JOIN n ON 1 = 1 JOIN types t ON t.rn = (e.id + n.i) % (SELECT COUNT(*) FROM types)`);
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
    await seedLargePlanning();
    insertCourses();
    await db.insertInto('users')
      .values({ username: 'perf', full_name: 'Perf', password_hash: await hashPassword(PASSWORD, 4), role: 'ADMIN', must_change_password: 0 })
      .execute();
    const count = (sql: string): number => (getSqlite().prepare(sql).get() as { n: number }).n;
    process.stdout.write(`Dữ liệu: ${count('SELECT COUNT(*) AS n FROM employees')} nhân sự, ${count('SELECT COUNT(*) AS n FROM training_courses')} lớp đào tạo\n`);
    const typeId = count("SELECT MIN(id) AS n FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO'");
    const unitId = count('SELECT MIN(id) AS n FROM units');
    const titleId = count('SELECT MIN(professional_title_id) AS n FROM employees');
    const employeeTypeId = count('SELECT MIN(employee_type_id) AS n FROM employees');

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
        // Bộ lọc của EX-US4 (EX-B09): năm, phạm vi, kinh phí tối thiểu, quy hoạch, chức danh, loại nhân viên.
        'includeLeft=true&year=2019&sort=staffCode',
        'includeLeft=true&year=2020&scope=DOMESTIC&costMin=2000000',
        'includeLeft=true&planned=1',
        'includeLeft=true&planned=0&costMin=3000000&sort=className',
        `includeLeft=true&professionalTitleId=${titleId}&employeeTypeId=${employeeTypeId}`,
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
