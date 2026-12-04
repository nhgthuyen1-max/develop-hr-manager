/**
 * Đo hiệu năng Quy hoạch (PLAN-QUY-HOACH Đ9, QH-B13): `npm run perf:planning -w backend`.
 * Phần 1: DB tạm `seed:large` + quy hoạch mẫu (3.000 nhân sự, ~6.000 mục quy hoạch, ~30.000 dòng QTCT), chạy ứng dụng thật
 * và gọi `/api/appointment/review` cho MỌI cặp (chức vụ có cấp × khoa/phòng), tuần tự — p95 ≤ 500 ms; xuất Excel cặp
 * có nhiều ứng viên nhất ≤ 3 s. Thêm lượt tải 10 kết nối song song (tham khảo, p97,5).
 * Phần 2: DB tạm riêng với 30.000 dòng QTCT kiểu cũ (chức vụ là văn bản) — chuyển đổi ≤ 15 s.
 */
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import autocannon from 'autocannon';
import pino from 'pino';
import { createApp } from '../../src/app';
import { parseConfig } from '../../src/config';
import { runQtctConversion } from '../../src/conversions/qtct-chuc-vu';
import { closeDb, getDb, getSqlite, openDb } from '../../src/db/connection';
import { migrateToLatest } from '../../src/db/migrations';
import { seedBase } from '../../src/db/seed/base';
import { seedLarge, seedLargePlanning } from '../../src/db/seed/large';
import { CSRF_HEADER, CSRF_VALUE } from '../../src/middleware/csrf';
import { hashPassword } from '../../src/modules/auth/password';

const USERNAME = 'perf';
const PASSWORD = 'Passw0rd1';
const REVIEW_P95_MS = 500;
const EXPORT_MS = 3000;
const CONVERT_MS = 15_000;
const CONVERSION_ROWS = 30_000;

interface Row { name: string; value: string; limit: string; ok: boolean; informational?: boolean }
const rows: Row[] = [];
const add = (name: string, value: string, limit: string, ok: boolean, informational = false): void => {
  rows.push({ name, value, limit, ok: informational || ok, informational });
};

const percentile = (sorted: number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];

function openTemp(label: string): { dir: string; config: ReturnType<typeof parseConfig> } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `hr-perf-${label}-`));
  const config = parseConfig({ SESSION_SECRET: 'perf-secret-'.padEnd(40, 'x'), DATA_DIR: dir, FRONTEND_DIST: path.join(dir, 'none'), LOG_LEVEL: 'silent' });
  openDb(config.dbPath);
  return { dir, config };
}

async function measureReview(): Promise<void> {
  const { dir, config } = openTemp('review');
  try {
    const db = getDb();
    await migrateToLatest(db);
    await seedBase();
    await seedLarge();
    const planning = await seedLargePlanning();
    await db.insertInto('users')
      .values({ username: USERNAME, full_name: 'Perf', password_hash: await hashPassword(PASSWORD, 4), role: 'ADMIN', must_change_password: 0 })
      .execute();
    const count = (sql: string): number => (getSqlite().prepare(sql).get() as { n: number }).n;
    const qtct = count("SELECT COUNT(*) AS n FROM function_records r JOIN functions f ON f.id = r.function_id WHERE f.code = 'qua_trinh_cong_tac'");
    process.stdout.write(`Dữ liệu: ${count('SELECT COUNT(*) AS n FROM employees')} nhân sự, ${planning.entriesAdded} mục quy hoạch, ${qtct} dòng QTCT\n`);

    const server = createApp({ config, logger: pino({ level: 'silent' }) }).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST', headers: { 'content-type': 'application/json', [CSRF_HEADER]: CSRF_VALUE }, body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
      });
      if (login.status !== 200) throw new Error(`Đăng nhập thất bại: ${login.status}`);
      const cookie = (login.headers.getSetCookie()[0] ?? '').split(';')[0];
      const headers = { cookie, [CSRF_HEADER]: CSRF_VALUE };
      await reviewAllPairs(base, headers);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function reviewAllPairs(base: string, headers: Record<string, string>): Promise<void> {
  const sqlite = getSqlite();
  const positions = sqlite.prepare("SELECT id FROM lookup_items WHERE type = 'POSITION' AND rank_level IS NOT NULL ORDER BY id").all() as { id: number }[];
  const departments = sqlite.prepare('SELECT id FROM departments ORDER BY id').all() as { id: number }[];
  const pairs = positions.flatMap((p) => departments.map((d) => ({ positionId: p.id, departmentId: d.id })));
  const query = (pair: { positionId: number; departmentId: number }): string => `positionId=${pair.positionId}&departmentId=${pair.departmentId}`;

  const timings: { pair: (typeof pairs)[number]; ms: number; people: number }[] = [];
  let failures = 0;
  for (const pair of pairs) {
    const started = performance.now();
    const res = await fetch(`${base}/api/appointment/review?${query(pair)}`, { headers });
    const body = (await res.json()) as { qualified?: { sameDepartment: unknown[]; equivalentElsewhere: unknown[] }; notQualified?: unknown[] };
    const ms = performance.now() - started;
    if (res.status !== 200) failures += 1;
    const people = (body.qualified?.sameDepartment.length ?? 0) + (body.qualified?.equivalentElsewhere.length ?? 0) + (body.notQualified?.length ?? 0);
    timings.push({ pair, ms, people });
  }
  const sorted = timings.map((t) => t.ms).sort((a, b) => a - b);
  const worst = timings.reduce((a, b) => (b.people > a.people ? b : a));
  add('Rà soát: HTTP không-200', String(failures), '0', failures === 0);
  add(`Rà soát p95 (${pairs.length} cặp, tuần tự)`, `${percentile(sorted, 0.95).toFixed(0)} ms (p50 ${percentile(sorted, 0.5).toFixed(0)}, max ${sorted[sorted.length - 1].toFixed(0)}; cặp đông nhất ${worst.people} ứng viên, ${worst.ms.toFixed(0)} ms)`, `≤ ${REVIEW_P95_MS} ms`, percentile(sorted, 0.95) <= REVIEW_P95_MS);

  const started = performance.now();
  const exported = await fetch(`${base}/api/appointment/review/export?${query(worst.pair)}`, { headers });
  const size = (await exported.arrayBuffer()).byteLength;
  const exportMs = performance.now() - started;
  add('Xuất Excel (cặp đông nhất)', `${exportMs.toFixed(0)} ms (${(size / 1024).toFixed(0)} KB, HTTP ${exported.status})`, `≤ ${EXPORT_MS} ms`, exported.status === 200 && exportMs <= EXPORT_MS);

  const load = await autocannon({ url: `${base}/api/appointment/review?${query(worst.pair)}`, connections: 10, duration: 8, headers });
  add('Rà soát 10 kết nối song song (cặp đông nhất)', `p97,5 ${load.latency.p97_5} ms; p50 ${load.latency.p50} ms; ${load.requests.average.toFixed(1)} req/s; lỗi/không-2xx ${load.non2xx + load.errors + load.timeouts}`, 'tham khảo', true, true);
}

async function measureConversion(): Promise<void> {
  const { dir } = openTemp('convert');
  try {
    const db = getDb();
    await migrateToLatest(db);
    const unit = await db.insertInto('units').values({ code: 'DV', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
    const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow();
    const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VCX', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
    const employee = await db.insertInto('employees').values({
      full_name: 'Nhân sự', staff_code: 'N1', search_text: 'nhan su n1', gender: 'MALE', date_of_birth: '1990-01-01',
      unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
    }).returning('id').executeTakeFirstOrThrow();
    for (const [code, name] of [['KHONG', 'Không'], ['TRUONGKHOA', 'Trưởng khoa'], ['PHOTRUONGKHOA', 'Phó trưởng khoa'], ['PHOTRUONGPHONG', 'Phó trưởng phòng'], ['TRUONGPHONG', 'Trưởng phòng']]) {
      await db.insertInto('lookup_items').values({ type: 'POSITION', code, name }).execute();
    }
    const fn = await db.insertInto('functions').values({ code: 'qua_trinh_cong_tac', name: 'Quá trình công tác' }).returning('id').executeTakeFirstOrThrow();
    await db.insertInto('function_fields')
      .values({ function_id: fn.id, key: 'chuc_vu', label: 'Chức vụ', type: 'text', filterable: 1, sort_order: 10, options: '{}' }).execute();
    const sqlite = getSqlite();
    const insert = sqlite.prepare('INSERT INTO function_records (function_id, employee_id, data, search_text) VALUES (?, ?, ?, ?)');
    const texts = ['Trưởng khoa', 'Phó khoa', 'Trưởng phòng', '', 'Chức lạ'];
    sqlite.transaction(() => {
      for (let i = 0; i < CONVERSION_ROWS; i += 1) insert.run(fn.id, employee.id, JSON.stringify({ chuc_vu: texts[i % texts.length], so_qd: String(i) }), 'cu');
    })();

    const started = performance.now();
    const report = await runQtctConversion();
    const ms = performance.now() - started;
    add(`Chuyển đổi ${CONVERSION_ROWS} dòng QTCT`, `${ms.toFixed(0)} ms (trạng thái ${report.status})`, `≤ ${CONVERT_MS} ms`, report.status === 'DONE' && ms <= CONVERT_MS);
  } finally {
    await closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  await measureReview();
  await measureConversion();
  const width = Math.max(...rows.map((r) => r.name.length));
  for (const r of rows) {
    const mark = r.informational ? 'THAM KHẢO' : r.ok ? 'ĐẠT' : 'VƯỢT NGƯỠNG';
    process.stdout.write(`${mark.padEnd(12)} ${r.name.padEnd(width)}  ${r.value}  (${r.limit})\n`);
  }
  process.exit(rows.every((r) => r.ok) ? 0 : 1);
}

main().catch((error) => {
  process.stderr.write(`Lỗi: ${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
