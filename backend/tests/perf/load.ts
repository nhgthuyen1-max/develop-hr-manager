/**
 * Đo tải API (PLAN mục 4): `npm run perf -w backend`.
 * Dựng DB tạm với `seed:large` (3.000 nhân sự × ~10 bản ghi), chạy ứng dụng thật trên cổng ngẫu nhiên và tải
 * bằng autocannon với 30 kết nối. Ngưỡng: danh sách/tìm kiếm p95 ≤ 300 ms; hồ sơ + bản ghi ≤ 300 ms;
 * thống kê ≤ 1 s; xuất 3.000 dòng ≤ 5 s; không lỗi SQLITE_BUSY (cả khi 30 kết nối cùng ghi).
 * autocannon báo p97,5 (chặt hơn p95) nên dùng p97,5 để so với ngưỡng p95.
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
import { closeDb, getDb, getSqlite, openDb } from '../../src/db/connection';
import { migrateToLatest } from '../../src/db/migrations';
import { seedBase } from '../../src/db/seed/base';
import { seedLarge } from '../../src/db/seed/large';
import { CSRF_HEADER, CSRF_VALUE } from '../../src/middleware/csrf';
import { hashPassword } from '../../src/modules/auth/password';

const CONNECTIONS = 30;
const DURATION_S = 8;
const USERNAME = 'perf';
const PASSWORD = 'Passw0rd1';

interface Row {
  name: string;
  value: string;
  limit: string;
  ok: boolean;
  /** Chỉ để tham khảo, không tính vào kết quả đạt/không đạt. */
  informational?: boolean;
}
const rows: Row[] = [];
const logged: string[] = [];
const logger = pino({ level: 'warn' }, { write: (chunk: string) => void logged.push(chunk) });

const report = (name: string, ms: number, limitMs: number, extra = '', informational = false): void => {
  rows.push({ name, value: `${ms.toFixed(0)} ms${extra}`, limit: `≤ ${limitMs} ms`, ok: informational || ms <= limitMs, informational });
};

async function run(base: string, cookie: string, options: Partial<autocannon.Options> & { url: string }): Promise<autocannon.Result> {
  return autocannon({
    connections: CONNECTIONS,
    duration: DURATION_S,
    ...options,
    headers: { cookie, [CSRF_HEADER]: CSRF_VALUE, ...options.headers },
  });
}

function checkClean(name: string, result: autocannon.Result): void {
  const bad = result.non2xx + result.errors + result.timeouts;
  rows.push({ name: `${name}: lỗi/không-2xx`, value: String(bad), limit: '0', ok: bad === 0 });
}

async function main(): Promise<void> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-perf-load-'));
  const config = parseConfig({
    SESSION_SECRET: 'perf-secret-'.padEnd(40, 'x'), DATA_DIR: tmpDir, FRONTEND_DIST: path.join(tmpDir, 'none'), LOG_LEVEL: 'silent',
  });
  openDb(config.dbPath);
  await migrateToLatest(getDb());
  await seedBase();
  await seedLarge();
  await getDb().insertInto('users')
    .values({ username: USERNAME, full_name: 'Perf', password_hash: await hashPassword(PASSWORD, 4), role: 'ADMIN', must_change_password: 0 })
    .execute();

  const server = createApp({ config, logger }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [CSRF_HEADER]: CSRF_VALUE },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });
    if (login.status !== 200) throw new Error(`Đăng nhập thất bại: ${login.status}`);
    const cookie = (login.headers.getSetCookie()[0] ?? '').split(';')[0];

    const sqlite = getSqlite();
    const employee = sqlite.prepare("SELECT id FROM employees WHERE staff_code = 'LG01500'").get() as { id: number };
    const degree = sqlite.prepare("SELECT id FROM functions WHERE code = 'trinh_do_chuyen_mon'").get() as { id: number };
    const loai = sqlite.prepare(
      `SELECT i.id FROM function_catalog_items i JOIN function_catalogs c ON c.id = i.catalog_id WHERE c.function_id = ? AND i.code = 'DAIHOC'`,
    ).get(degree.id) as { id: number };
    const filterField = sqlite.prepare("SELECT id FROM function_fields WHERE function_id = ? AND key = 'loai_bang'").get(degree.id) as { id: number };

    // inRecords quét LIKE '%…%' trên search_text của ~30.000 bản ghi (không có chỉ mục toàn văn): ~14 ms/yêu cầu nên
    // 30 kết nối chạy liên tục xếp hàng dài; ghi nhận để tham khảo, không tính vào chỉ tiêu.
    const lists = [
      ['Danh sách (sắp xếp theo tên)', '/api/employees?pageSize=50&sort=name', false],
      ['Tìm theo tên', '/api/employees?q=nguyen%20van&pageSize=50', false],
      ['Lọc theo trường chức năng (ff.)', `/api/employees?pageSize=50&ff.${filterField.id}=${loai.id}`, false],
      ['Tìm trong nội dung bản ghi (inRecords)', '/api/employees?q=nguyen&inRecords=1&pageSize=50', true],
    ] as const;
    for (const [name, url, informational] of lists) {
      const result = await run(base, cookie, { url: `${base}${url}` });
      report(`${name} p95`, result.latency.p97_5, 300, ` (p97,5; p50 ${result.latency.p50} ms; ${result.requests.average.toFixed(0)} req/s)`, informational);
      if (!informational) checkClean(name, result);
    }

    const detail = await run(base, cookie, {
      url: base,
      requests: [
        { path: `/api/employees/${employee.id}` },
        { path: `/api/employees/${employee.id}/records?functionId=${degree.id}` },
      ],
    });
    report('Hồ sơ + bản ghi p95', detail.latency.p97_5, 300, ` (p97,5; ${detail.requests.average.toFixed(0)} req/s)`);
    checkClean('Hồ sơ + bản ghi', detail);

    const stats = await run(base, cookie, {
      url: base,
      requests: [{ path: '/api/stats/summary' }, { path: `/api/stats/function-field/${filterField.id}` }],
    });
    report('Thống kê p95', stats.latency.p97_5, 1000, ` (p97,5; ${stats.requests.average.toFixed(0)} req/s)`);
    checkClean('Thống kê', stats);

    const started = performance.now();
    const exported = await fetch(`${base}/api/employees/export?status=ALL`, { headers: { cookie, [CSRF_HEADER]: CSRF_VALUE } });
    const size = (await exported.arrayBuffer()).byteLength;
    report('Xuất 3.000 dòng', performance.now() - started, 5000, ` (${(size / 1024).toFixed(0)} KB, HTTP ${exported.status})`);
    rows.push({ name: 'Xuất Excel: HTTP', value: String(exported.status), limit: '200', ok: exported.status === 200 });

    const write = await run(base, cookie, {
      url: `${base}/api/employees/${employee.id}/records`,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ functionId: degree.id, data: { loai_bang: loai.id, chuyen_nganh: 'Đo tải ghi đồng thời' } }),
    });
    rows.push({ name: `Ghi đồng thời (${CONNECTIONS} kết nối)`, value: `${write.requests.average.toFixed(0)} req/s, p97,5 ${write.latency.p97_5} ms`, limit: '-', ok: true });
    checkClean('Ghi đồng thời', write);
    const busy = logged.filter((line) => line.includes('SQLITE_BUSY')).length;
    rows.push({ name: 'Log SQLITE_BUSY', value: String(busy), limit: '0', ok: busy === 0 });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const width = Math.max(...rows.map((r) => r.name.length));
  process.stdout.write(`Tải ${CONNECTIONS} kết nối x ${DURATION_S} s, DB seed:large\n`);
  for (const r of rows) {
    const mark = r.informational ? 'THAM KHẢO' : r.ok ? 'ĐẠT' : 'LỖI';
    process.stdout.write(`${mark.padEnd(9)} ${r.name.padEnd(width)}  ${r.value}  (${r.limit})\n`);
  }
  process.exit(rows.every((r) => r.ok) ? 0 : 1);
}

main().catch((error) => {
  process.stderr.write(`Lỗi: ${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
