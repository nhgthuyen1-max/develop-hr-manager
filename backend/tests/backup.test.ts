import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import BetterSqlite3 from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const scheduled: { expression: string; callback: () => void; options: unknown }[] = [];
vi.mock('node-cron', () => ({
  default: {
    schedule: (expression: string, callback: () => void, options: unknown) => {
      scheduled.push({ expression, callback, options });
      return { stop: () => undefined };
    },
  },
}));

import pino from 'pino';
import { getDb } from '../src/db/connection';
import { backup, findBackupPath, kindOfBackupName, listBackups, verifyBackup } from '../src/lib/backup';
import { cronExpression, runDailyBackup, scheduleDailyBackup } from '../src/lib/backup-cron';
import { parseConfig } from '../src/config';
import { createTestContext, TEST_SESSION_SECRET, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
});
afterAll(async () => {
  await ctx.cleanup();
});

const minute = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n, 0));
const countUnits = (file: string): number => {
  const copy = new BetterSqlite3(file, { readonly: true });
  try {
    return (copy.prepare('SELECT COUNT(*) AS n FROM units').get() as { n: number }).n;
  } finally {
    copy.close();
  }
};
const insertUnits = async (prefix: string, count: number) => {
  for (let i = 0; i < count; i += 1) {
    await getDb().insertInto('units').values({ code: `${prefix}${i}`, name: `Đơn vị ${prefix}${i}` }).execute();
  }
};
const dirOf = (name: string) => fs.readdirSync(path.join(ctx.config.backupsDir, name));

describe('B19 backup()', () => {
  it('trả { id, path, sizeBytes, durationMs }; tệp mở được, integrity_check ok, đủ số dòng', async () => {
    await insertUnits('A', 30);
    const result = await backup(ctx.config, { kind: 'MANUAL' });
    expect(result.id).toMatch(/^hr-\d{8}-\d{6}-manual\.db$/);
    expect(result.path).toBe(path.join(ctx.config.backupsDir, result.id));
    expect(result.sizeBytes).toBeGreaterThan(0);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(fs.existsSync(`${result.path}.partial`)).toBe(false);
    expect(verifyBackup(result.path, 'integrity_check')).toBe(true);
    expect(verifyBackup(result.path)).toBe(true);
    expect(countUnits(result.path)).toBe(30);
  });

  it('khi đang có ghi đồng thời vẫn tạo tệp nhất quán (mở được, integrity_check ok, không ít hơn lúc bắt đầu)', async () => {
    const before = (await getDb().selectFrom('units').select(({ fn }) => fn.countAll<number>().as('n')).executeTakeFirstOrThrow()).n;
    const writing = insertUnits('B', 200);
    const result = await backup(ctx.config, { kind: 'MANUAL' });
    await writing;
    expect(verifyBackup(result.path, 'integrity_check')).toBe(true);
    const inBackup = countUnits(result.path);
    expect(inBackup).toBeGreaterThanOrEqual(before);
    expect(inBackup).toBeLessThanOrEqual(before + 200);
  });

  it('DAILY đặt tên hr-YYYYMMDD-HHmm.db theo giờ VN; trùng tên thì thêm hậu tố', async () => {
    const now = new Date('2026-03-04T20:15:30.000Z'); // 03:15 ngày 05/03 giờ VN
    const a = await backup(ctx.config, { kind: 'DAILY', now, keep: 99 });
    const b = await backup(ctx.config, { kind: 'DAILY', now, keep: 99 });
    expect(a.id).toBe('hr-20260305-0315.db');
    expect(b.id).toBe('hr-20260305-0315-2.db');
    expect(kindOfBackupName(a.id)).toBe('DAILY');
  });

  it('includeUploads:false không chép uploads; true chỉ thêm tệp mới và không xóa tệp đã chép', async () => {
    const filesDir = path.join(ctx.config.uploadsDir, 'files');
    fs.mkdirSync(filesDir, { recursive: true });
    fs.writeFileSync(path.join(filesDir, 'f1'), 'một');
    const mirror = path.join(ctx.config.backupsDir, 'uploads', 'files');
    fs.rmSync(path.join(ctx.config.backupsDir, 'uploads'), { recursive: true, force: true });

    await backup(ctx.config, { kind: 'MANUAL', includeUploads: false });
    expect(fs.existsSync(path.join(ctx.config.backupsDir, 'uploads'))).toBe(false);

    await backup(ctx.config, { kind: 'MANUAL' });
    expect(fs.readFileSync(path.join(mirror, 'f1'), 'utf8')).toBe('một');

    fs.writeFileSync(path.join(filesDir, 'f2'), 'hai');
    fs.writeFileSync(path.join(mirror, 'f1'), 'đã chép (không bị ghi đè)');
    fs.rmSync(path.join(filesDir, 'f1'));
    await backup(ctx.config, { kind: 'MANUAL' });
    expect(fs.readFileSync(path.join(mirror, 'f2'), 'utf8')).toBe('hai');
    expect(fs.readFileSync(path.join(mirror, 'f1'), 'utf8')).toBe('đã chép (không bị ghi đè)');
  });

  it('xoay vòng giữ N bản theo từng kind, không đụng loại khác', async () => {
    const dir = path.join(ctx.tmpDir, 'rotate');
    for (let i = 0; i < 5; i += 1) await backup(ctx.config, { kind: 'DAILY', dir, keep: 3, now: minute(i), includeUploads: false });
    for (let i = 0; i < 4; i += 1) await backup(ctx.config, { kind: 'MANUAL', dir, keep: 2, now: minute(i), includeUploads: false });
    const names = fs.readdirSync(dir).sort();
    const daily = names.filter((n) => kindOfBackupName(n) === 'DAILY');
    const manual = names.filter((n) => kindOfBackupName(n) === 'MANUAL');
    expect(daily).toEqual(['hr-20260101-0702.db', 'hr-20260101-0703.db', 'hr-20260101-0704.db']);
    expect(manual).toHaveLength(2);
  });

  it('mặc định DAILY/MANUAL theo BACKUP_KEEP', async () => {
    const config = parseConfig({
      SESSION_SECRET: TEST_SESSION_SECRET, DATA_DIR: path.join(ctx.tmpDir, 'keepdata'), BACKUP_KEEP: '2', LOG_LEVEL: 'silent',
    });
    for (let i = 0; i < 4; i += 1) await backup(config, { kind: 'DAILY', now: minute(i) });
    expect(fs.readdirSync(config.backupsDir).filter((n) => n.endsWith('.db'))).toHaveLength(2);
  });

  it('PRE_IMPORT: vào backups/pre-import, không chép uploads, tên có mã phiên, xoay vòng riêng (10) và tôn trọng tên được bảo vệ', async () => {
    const config = parseConfig({ SESSION_SECRET: TEST_SESSION_SECRET, DATA_DIR: path.join(ctx.tmpDir, 'preimport'), LOG_LEVEL: 'silent' });
    fs.mkdirSync(path.join(config.uploadsDir, 'files'), { recursive: true });
    fs.writeFileSync(path.join(config.uploadsDir, 'files', 'x'), 'x');
    const daily = await backup(config, { kind: 'DAILY', includeUploads: false });
    const first = await backup(config, { kind: 'PRE_IMPORT', importJobId: 7, now: minute(0) });
    expect(first.path).toBe(path.join(config.backupsDir, 'pre-import', first.id));
    expect(first.id).toMatch(/^hr-20260101-\d{6}-preimport-job7\.db$/);
    expect(fs.existsSync(path.join(config.backupsDir, 'uploads'))).toBe(false);
    const protectedNames = new Set([first.id]);
    for (let i = 1; i <= 12; i += 1) {
      await backup(config, { kind: 'PRE_IMPORT', importJobId: 100 + i, now: minute(i), protectedNames });
    }
    const pre = fs.readdirSync(path.join(config.backupsDir, 'pre-import'));
    expect(pre).toContain(first.id); // được bảo vệ nên vẫn còn dù quá hạn
    expect(pre).toHaveLength(11); // 10 mới nhất + 1 bản được bảo vệ
    expect(fs.existsSync(daily.path)).toBe(true);
    expect(listBackups(config, 'PRE_IMPORT').every((b) => b.importJobId !== null)).toBe(true);
  });

  it('lỗi sao lưu không để lại tệp .partial', async () => {
    const blocked = path.join(ctx.tmpDir, 'blocked');
    fs.writeFileSync(blocked, 'tệp chứ không phải thư mục');
    await expect(backup(ctx.config, { kind: 'MANUAL', dir: path.join(blocked, 'con') })).rejects.toThrow();
    expect(fs.readdirSync(ctx.config.backupsDir).some((n) => n.endsWith('.partial'))).toBe(false);
  });

  it('findBackupPath chỉ nhận tên hợp lệ', async () => {
    const result = await backup(ctx.config, { kind: 'MANUAL' });
    expect(findBackupPath(ctx.config, result.id)).toBe(result.path);
    expect(findBackupPath(ctx.config, '../hr.db')).toBeUndefined();
    expect(findBackupPath(ctx.config, 'hr-không-có.db')).toBeUndefined();
  });
});

describe('B19 cron', () => {
  it('cronExpression đổi HH:mm thành biểu thức cron', () => {
    expect(cronExpression('02:00')).toBe('0 2 * * *');
    expect(cronExpression('23:45')).toBe('45 23 * * *');
  });

  it('BACKUP_TIME sai định dạng bị từ chối khi đọc cấu hình', () => {
    expect(() => parseConfig({ SESSION_SECRET: TEST_SESSION_SECRET, BACKUP_TIME: '25:00' })).toThrow(/BACKUP_TIME/);
    expect(parseConfig({ SESSION_SECRET: TEST_SESSION_SECRET }).backupTime).toBe('23:00');
  });

  it('scheduleDailyBackup đặt lịch theo BACKUP_TIME (giờ VN) và lượt chạy tạo bản DAILY + audit BACKUP', async () => {
    const config = { ...ctx.config, backupsDir: path.join(ctx.tmpDir, 'cron-backups'), backupTime: '03:30' };
    scheduleDailyBackup(config, pino({ level: 'silent' }));
    const task = scheduled.at(-1)!;
    expect(task.expression).toBe('30 3 * * *');
    expect(task.options).toMatchObject({ timezone: 'Asia/Ho_Chi_Minh' });
    task.callback();
    await vi.waitFor(() => expect(fs.readdirSync(config.backupsDir).filter((n) => n.endsWith('.db'))).toHaveLength(1));
    await vi.waitFor(async () => {
      const row = await getDb().selectFrom('audit_logs').selectAll().where('action', '=', 'BACKUP').where('user_id', 'is', null).executeTakeFirst();
      expect(row).toBeTruthy();
    });
  });

  it('runDailyBackup chỉ log khi lỗi, không ném', async () => {
    const logger = pino({ level: 'silent' });
    const blocked = path.join(ctx.tmpDir, 'blocked2');
    fs.writeFileSync(blocked, 'x');
    await expect(runDailyBackup({ ...ctx.config, backupsDir: path.join(blocked, 'con') }, logger)).resolves.toBeUndefined();
  });
});

describe('B19 API /api/system/backups', () => {
  it('USER 403, chưa đăng nhập 401', async () => {
    expect((await user.agent.get('/api/system/backups')).status).toBe(403);
    expect((await user.agent.post('/api/system/backups')).status).toBe(403);
    expect((await user.agent.get('/api/system/backups/hr-1.db/download')).status).toBe(403);
    expect((await ctx.anonymous().get('/api/system/backups')).status).toBe(401);
  });

  it('POST sao lưu ngay → 201 + audit BACKUP; GET liệt kê kèm kind, lọc theo kind', async () => {
    const created = await admin.agent.post('/api/system/backups');
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ kind: 'MANUAL', importJobId: null });
    expect(created.body.name).toMatch(/-manual(-\d+)?\.db$/);
    expect(created.body.sizeBytes).toBeGreaterThan(0);
    expect(created.body).not.toHaveProperty('path');
    const audit = await getDb().selectFrom('audit_logs').selectAll()
      .where('action', '=', 'BACKUP').where('user_id', '=', admin.userId).orderBy('id', 'desc').executeTakeFirstOrThrow();
    expect(JSON.parse(audit.after as string)).toMatchObject({ kind: 'MANUAL', id: created.body.name });

    await backup(ctx.config, { kind: 'PRE_IMPORT', importJobId: 42 });
    await backup(ctx.config, { kind: 'DAILY', now: new Date('2030-01-01T00:00:00Z'), keep: 99 });
    const all = await admin.agent.get('/api/system/backups');
    expect(all.status).toBe(200);
    expect(new Set(all.body.data.map((b: { kind: string }) => b.kind))).toEqual(new Set(['DAILY', 'MANUAL', 'PRE_IMPORT']));
    const pre = await admin.agent.get('/api/system/backups?kind=PRE_IMPORT');
    expect(pre.body.data.length).toBeGreaterThan(0);
    expect(pre.body.data.every((b: { kind: string; importJobId: number }) => b.kind === 'PRE_IMPORT' && b.importJobId === 42)).toBe(true);
    const manual = await admin.agent.get('/api/system/backups?kind=MANUAL');
    expect(manual.body.data.every((b: { kind: string }) => b.kind === 'MANUAL')).toBe(true);
    expect((await admin.agent.get('/api/system/backups?kind=LA')).status).toBe(400);
  });

  it('tải xuống: tệp SQLite hợp lệ, attachment; tên lạ hoặc ".." → 400; tên đúng nhưng không có → 404', async () => {
    const created = (await admin.agent.post('/api/system/backups')).body;
    const res = await admin.agent.get(`/api/system/backups/${created.name}/download`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain(created.name);
    expect((res.body as Buffer).subarray(0, 15).toString()).toBe('SQLite format 3');

    for (const bad of ['..', 'hr.db', 'abc.txt', '..%2F..%2Fhr.db', '%2e%2e%2fhr.db', 'hr-..%5Cx.db', 'hr-a.db.partial']) {
      const r = await admin.agent.get(`/api/system/backups/${bad}/download`);
      expect(r.status, bad).toBe(400);
    }
    expect((await admin.agent.get('/api/system/backups/hr-20000101-0000.db/download')).status).toBe(404);
  });
});

describe('B19 cli.ts', () => {
  const run = (dataDir: string, ...args: string[]) =>
    spawnSync(path.join(__dirname, '../../node_modules/.bin/tsx'), [path.join(__dirname, '../src/cli.ts'), ...args], {
      env: { ...process.env, DATA_DIR: dataDir, SESSION_SECRET: TEST_SESSION_SECRET, LOG_LEVEL: 'silent' },
      encoding: 'utf8',
    });

  it('migrate tạo DB, backup tạo bản sao lưu mở được, lệnh lạ trả mã lỗi, seed chạy được', () => {
    const dataDir = path.join(ctx.tmpDir, 'cli-data');
    const migrate = run(dataDir, 'migrate');
    expect(migrate.status, migrate.stderr).toBe(0);
    expect(migrate.stdout).toContain('001_core');
    expect(run(dataDir, 'migrate').stdout).toContain('mới nhất');
    expect(fs.existsSync(path.join(dataDir, 'backups'))).toBe(false); // DB mới: không cần sao lưu trước migrate

    const result = run(dataDir, 'backup');
    expect(result.status, result.stderr).toBe(0);
    const files = fs.readdirSync(path.join(dataDir, 'backups')).filter((n) => n.endsWith('.db'));
    expect(files).toHaveLength(1);
    expect(verifyBackup(path.join(dataDir, 'backups', files[0]), 'integrity_check')).toBe(true);

    expect(run(dataDir, 'xyz').status).toBe(2);
    expect(run(dataDir).status).toBe(2);
    expect(run(dataDir, 'seed').status).toBe(0); // seed khả dụng từ B18 (chi tiết ở tests/seed.test.ts)
  }, 60000);
});
