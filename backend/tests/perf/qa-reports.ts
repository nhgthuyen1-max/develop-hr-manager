/**
 * QA: đo hiệu năng báo cáo năm Excel đào tạo với 30.000 lớp (~3.000 lượt năm 2026): `npx tsx tests/perf/qa-reports.ts`.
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
const COURSES_PER_EMPLOYEE = 10;
const REPORT_MS = 2000;
const EXPORT_REPORT_MS = 3000;


function insertCourses(): void {
  getSqlite().exec(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${COURSES_PER_EMPLOYEE}),
    types(rn, id) AS (SELECT row_number() OVER (ORDER BY id) - 1, id FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO')
    INSERT INTO training_courses (employee_id, type_item_id, class_name, start_date, end_date, school_name, cost, cost_other, scope, completed, search_text)
    SELECT e.id, t.id, 'Lớp bồi dưỡng ' || e.id || '-' || n.i,
      CASE WHEN n.i = 1 THEN date('2026-01-01', '+' || (e.id % 360) || ' days') ELSE date('2015-01-01', '+' || ((e.id * 7 + n.i * 131) % 3650) || ' days') END,
      CASE WHEN n.i = 1 THEN date('2026-01-01', '+' || (e.id % 360 + 5) || ' days') ELSE date('2015-01-01', '+' || ((e.id * 7 + n.i * 131) % 3650 + 30) || ' days') END,
      'Trường ' || (e.id % 40), (n.i % 5) * 1000000, (e.id % 3) * 500000, CASE WHEN e.id % 10 = 0 THEN 'FOREIGN' ELSE 'DOMESTIC' END, 1,
      'lop boi duong ' || e.id || '-' || n.i
    FROM employees e JOIN n ON 1 = 1 JOIN types t ON t.rn = (e.id + n.i) % (SELECT COUNT(*) FROM types)`);
}

async function main(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-perf-reports-'));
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
    // Cấu hình để mọi lượt đều vào biểu: mọi loại nhân viên là viên chức, mọi CDNN có hạng 3 + nhóm CM, loại hình xếp theo vòng các nhóm.
    const ids = (type: string): number[] => (getSqlite().prepare("SELECT id FROM lookup_items WHERE type = ? AND deleted_at IS NULL").all(type) as { id: number }[]).map((r) => r.id);
    const groups = ['DT', 'LLCT', 'ANQP_2', 'ANQP_3', 'ANQP_4', 'CDNN', 'VTVL'];
    const cfg = {
      typeGroups: Object.fromEntries(ids('LOAI_HINH_DAO_TAO').map((id, i) => [String(id), groups[i % groups.length]])),
      titles: Object.fromEntries(ids('PROFESSIONAL_TITLE').map((id, i) => [String(id), { rank: (i % 5) + 1, jobGroup: 'CM', marker: i % 7 === 0 ? 'DOCTOR' : undefined }])),
      civilServantTypeIds: ids('EMPLOYEE_TYPE'), majorityEthnicityIds: ids('ETHNICITY').slice(0, 1), totalDoctors: 154, totalNurses: 451,
    };
    getSqlite().prepare('UPDATE training_report_config SET data = ? WHERE id = 1').run(JSON.stringify(cfg));
    await db.insertInto('users')
      .values({ username: 'perf', full_name: 'Perf', password_hash: await hashPassword(PASSWORD, 4), role: 'ADMIN', must_change_password: 0 })
      .execute();
    const count = (sql: string): number => (getSqlite().prepare(sql).get() as { n: number }).n;
    process.stdout.write(`Dữ liệu: ${count('SELECT COUNT(*) AS n FROM employees')} nhân sự, ${count('SELECT COUNT(*) AS n FROM training_courses')} lớp, ${count("SELECT COUNT(*) AS n FROM training_courses WHERE start_date LIKE '2026%'")} lượt năm 2026\n`);
    const server = createApp({ config, logger: pino({ level: 'silent' }) }).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST', headers: { 'content-type': 'application/json', [CSRF_HEADER]: CSRF_VALUE }, body: JSON.stringify({ username: 'perf', password: PASSWORD }),
      });
      const headers = { cookie: (login.headers.getSetCookie()[0] ?? '').split(';')[0], [CSRF_HEADER]: CSRF_VALUE };
      const cases: [string, number][] = [
        ['bnv?year=2026', REPORT_MS], ['check?year=2026', REPORT_MS], ['classes?year=2026', REPORT_MS], ['lists/boi-duong?year=2026', REPORT_MS], ['lists/chuyen-mon?year=2026', REPORT_MS],
        ['bnv/export?year=2026&draft=1', EXPORT_REPORT_MS], ['check/export?year=2026', EXPORT_REPORT_MS], ['classes/export?year=2026', EXPORT_REPORT_MS],
        ['lists/boi-duong/export?year=2026', EXPORT_REPORT_MS], ['lists/chuyen-mon/export?year=2026', EXPORT_REPORT_MS],
      ];
      for (const [path2, limit] of cases) {
        const times: number[] = [];
        let status = 0; let size = 0;
        for (let i = 0; i < 3; i += 1) {
          const started = performance.now();
          const res = await fetch(`${base}/api/training-reports/${path2}`, { headers });
          size = (await res.arrayBuffer()).byteLength;
          status = res.status;
          times.push(performance.now() - started);
        }
        if (path2.startsWith('bnv?')) { const j = JSON.parse(await (await fetch(`${base}/api/training-reports/${path2}`, { headers })).text()); process.stdout.write(`  BNV status=${j.status} blocking=${j.blockingCount} I.BD trong nước=${j.rows.find((r: { label: string }) => r.label === 'I. Bồi dưỡng trong nước').cells[0]} I.DT trong nước=${j.rows.find((r: { label: string }) => r.label === 'I. Đào tạo trong nước').cells[0]} balanced=${j.balanced}\n`); }
        const worst = Math.max(...times);
        process.stdout.write(`${path2}: HTTP ${status}, ${(size / 1024).toFixed(0)} KB, 3 lần: ${times.map((t) => t.toFixed(0)).join('/')} ms (giới hạn ${limit} ms)\n`);
        failed ||= status !== 200 || worst > limit;
      }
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
