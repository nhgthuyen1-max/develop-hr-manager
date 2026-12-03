import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const scheduled: { callback: () => void }[] = [];
vi.mock('node-cron', () => ({
  default: {
    schedule: (_expression: string, callback: () => void) => {
      scheduled.push({ callback });
      return { stop: () => undefined };
    },
  },
}));

import BetterSqlite3 from 'better-sqlite3';
import pino from 'pino';
import { createApp } from '../src/app';
import { getDb, getSqlite } from '../src/db/connection';
import { audit } from '../src/lib/audit';
import { backup, kindOfBackupName, verifyBackup } from '../src/lib/backup';
import { scheduleDailyBackup } from '../src/lib/backup-cron';
import { cleanupTemporaryFiles } from '../src/lib/files';
import { AppError } from '../src/lib/errors';
import { computeFingerprint } from '../src/lib/fingerprint';
import {
  ImportActor, ImportAdapter, ImportCounts, RowWriteError, runImportWithSafety, recoverInterruptedImports, SafetyTestHooks,
} from '../src/lib/import-safety';
import { initWriteGate, RESTORE_MARKER_FILE } from '../src/lib/restore-marker';
import { enterRestoring, getGate, releaseImport, resetGate, setGateBackupPath, tryAcquireImport } from '../src/lib/write-gate';
import { parseConfig } from '../src/config';
import { sessionDir } from '../src/modules/import/jobs';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let adminActor: ImportActor;
let userActor: ImportActor;
let refs: { unitId: number; departmentId: number; typeId: number; functionId: number; fieldId: number; existingId: number };
let seq = 0;

const logLines: { level: number; msg?: string; [key: string]: unknown }[] = [];
const logger = pino({ level: 'info' }, { write: (chunk: string) => void logLines.push(JSON.parse(chunk)) });
/** Dấu vân tay dữ liệu nghiệp vụ (không gồm audit — audit IMPORT_ROLLBACK được ghi SAU hoàn tác). */
const dataFingerprint = () => ({ ...computeFingerprint(), audit_logs: undefined });

const LEVEL = { info: 30, warn: 40, error: 50, fatal: 60 };

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  adminActor = { id: admin.userId, fullName: 'Quản Trị Viên', role: 'ADMIN' };
  userActor = { id: user.userId, fullName: 'Người Dùng', role: 'USER' };
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  const fn = await db.insertInto('functions').values({ code: 'bang', name: 'Bằng' }).returning('id').executeTakeFirstOrThrow();
  const field = await db.insertInto('function_fields').values({ function_id: fn.id, key: 'nganh', label: 'Ngành', type: 'text' }).returning('id').executeTakeFirstOrThrow();
  const existing = await insertEmployee('EXIST');
  refs = { unitId: unit.id, departmentId: dept.id, typeId: type.id, functionId: fn.id, fieldId: field.id, existingId: existing };
});
afterAll(async () => {
  await ctx.cleanup();
});
beforeEach(() => {
  logLines.length = 0;
  resetGate();
});

async function insertEmployee(code: string, tx = getDb()): Promise<number> {
  const row = await tx.insertInto('employees').values({
    full_name: `Người ${code}`, staff_code: code, gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: refs?.unitId ?? 1, department_id: refs?.departmentId ?? 1, employee_type_id: refs?.typeId ?? 1,
  }).returning('id').executeTakeFirstOrThrow();
  return row.id;
}

/** Băm toàn bộ bảng nghiệp vụ (giá trị + version), dùng để chứng minh dữ liệu y nguyên. */
function businessHash(): string {
  const hash = createHash('sha256');
  for (const table of ['employees', 'function_records', 'record_filter_values', 'staff_code_history']) {
    hash.update(JSON.stringify(getSqlite().prepare(`SELECT * FROM ${table} ORDER BY id`).all()));
  }
  return hash.digest('hex');
}

interface FakeOptions {
  rows?: number;
  /** Ném lỗi ở dòng thứ k (1-based). */
  failAt?: number;
  failWith?: Error | 'row';
  onFirstRow?: () => void;
  revalidate?: ImportAdapter['revalidate'];
}

/** Hàm ghi giả: mỗi dòng tạo hồ sơ + bản ghi + chỉ mục lọc + audit, và sửa 1 hồ sơ có sẵn (tăng version). */
function fakeAdapter(options: FakeOptions = {}): ImportAdapter {
  const rows = options.rows ?? 5;
  return {
    revalidate: options.revalidate,
    async writeRows(tx, context): Promise<ImportCounts> {
      for (let i = 1; i <= rows; i += 1) {
        context.markRow(i + 2);
        if (i === 1) options.onFirstRow?.();
        seq += 1;
        const employeeId = await insertEmployee(`IMP${seq}`, tx as never);
        const record = await tx.insertInto('function_records').values({
          function_id: refs.functionId, employee_id: employeeId, data: JSON.stringify({ nganh: `N${i}` }),
        }).returning('id').executeTakeFirstOrThrow();
        await tx.insertInto('record_filter_values').values({ record_id: record.id, field_id: refs.fieldId, employee_id: employeeId, v_text: `n${i}` }).execute();
        await tx.updateTable('employees').set((eb) => ({ version: eb('version', '+', 1) })).where('id', '=', refs.existingId).execute();
        await audit(tx, { userId: adminActor.id, action: 'CREATE', entity: 'record', entityId: record.id, employeeId, after: { i } });
        if (i === options.failAt) {
          if (options.failWith instanceof Error) throw options.failWith;
          throw new RowWriteError('Lỗi giả lập', i + 2, 'Chuyên ngành', 'nganh');
        }
      }
      return { created: rows, updated: 0, unchanged: 0, skipped: 0 };
    },
  };
}

async function makeJob(over: { userId?: number; mode?: 'CREATE' | 'UPDATE' | 'UPSERT'; errorRows?: number; expiresAt?: string } = {}) {
  seq += 1;
  const uuid = `job-${seq}-${Math.random().toString(16).slice(2)}`;
  await getDb().insertInto('import_jobs').values({
    uuid, user_id: over.userId ?? admin.userId, target: 'FUNCTION_RECORD', function_id: refs.functionId,
    mode: over.mode ?? 'CREATE', original_name: 'nhập.xlsx', size: 10, status: 'VALIDATED',
    total_rows: 5, valid_rows: 5, error_rows: over.errorRows ?? 0,
    expires_at: over.expiresAt ?? new Date(Date.now() + 30 * 60 * 1000).toISOString(),
  }).execute();
  fs.mkdirSync(sessionDir(ctx.config, uuid), { recursive: true });
  fs.writeFileSync(path.join(sessionDir(ctx.config, uuid), 'result.json'), JSON.stringify({ errors: [] }));
  return uuid;
}

const jobRow = (uuid: string) => getDb().selectFrom('import_jobs').selectAll().where('uuid', '=', uuid).executeTakeFirstOrThrow();

const run = (uuid: string, adapter: ImportAdapter, hooks: SafetyTestHooks = {}, actor = adminActor, config = ctx.config) =>
  runImportWithSafety(uuid, actor, adapter, { config, logger, testHooks: hooks });

async function expectRejection(promise: Promise<unknown>, status: number, code: string) {
  const error = (await promise.then(() => null, (e: unknown) => e)) as { status?: number; code?: string; details?: Record<string, unknown>; message?: string } | null;
  expect(error, 'phải bị từ chối').not.toBeNull();
  expect({ status: error?.status, code: error?.code }).toEqual({ status, code });
  return error!;
}

const preImportFiles = () => {
  const dir = path.join(ctx.config.backupsDir, 'pre-import');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.db')) : [];
};
const patchEmployee = async (agent: typeof admin.agent, id = refs.existingId) => {
  const current = await agent.get(`/api/employees/${id}`);
  return agent.patch(`/api/employees/${id}`).send({ version: current.body.version, note: `ghi chú ${Math.random()}` });
};
const waitFor = (condition: () => boolean) => vi.waitFor(() => expect(condition()).toBe(true));
const marker = () => path.join(ctx.config.dataDir, RESTORE_MARKER_FILE);

describe('B22 (1) nhập thành công', () => {
  it('sao lưu tồn tại TRƯỚC khi ghi dòng đầu, quick_check ok, lưu backup_id/path/pre_fingerprint, audit BACKUP + IMPORT, log', async () => {
    const uuid = await makeJob();
    let seenAtFirstWrite: string[] = [];
    const before = preImportFiles().length;
    const outcome = await run(uuid, fakeAdapter({
      onFirstRow: () => { seenAtFirstWrite = preImportFiles(); },
    }));
    expect(seenAtFirstWrite.length).toBe(before + 1);
    expect(outcome).toMatchObject({ created: 5, updated: 0, unchanged: 0, skipped: 0 });
    expect(outcome.backupId).toMatch(/-preimport-job\d+\.db$/);
    expect(kindOfBackupName(outcome.backupId)).toBe('PRE_IMPORT');

    const job = await jobRow(uuid);
    expect(job).toMatchObject({ status: 'COMMITTED', backup_id: outcome.backupId, created_count: 5, rollback_method: null });
    expect(job.backup_path).toBe(path.join(ctx.config.backupsDir, 'pre-import', outcome.backupId));
    expect(job.commit_started_at).toBeTruthy();
    expect(job.committed_at).toBeTruthy();
    expect(verifyBackup(job.backup_path!, 'quick_check')).toBe(true);
    const fingerprint = JSON.parse(job.pre_fingerprint!);
    expect(Object.keys(fingerprint).sort()).toEqual(['audit_logs', 'employees', 'function_records', 'record_filter_values', 'staff_code_history']);

    const audits = await getDb().selectFrom('audit_logs').selectAll().where('import_job_id', '=', job.id).execute();
    expect(audits.filter((a) => a.action === 'BACKUP')).toHaveLength(1);
    expect(audits.filter((a) => a.action === 'IMPORT')).toHaveLength(1);
    expect(audits.filter((a) => a.action === 'IMPORT_ROLLBACK')).toHaveLength(0);
    expect(JSON.parse(audits.find((a) => a.action === 'IMPORT')!.after!)).toMatchObject({ fileName: 'nhập.xlsx', created: 5, backupId: outcome.backupId });
    expect(logLines.some((l) => l.level === LEVEL.info && String(l.backupPath).includes(outcome.backupId))).toBe(true);
    expect(getGate().state).toBe('OPEN');
  });

  it('bản sao lưu là DB trước khi nhập (không chứa dòng vừa nhập)', async () => {
    const uuid = await makeJob();
    const employeesBefore = (getSqlite().prepare('SELECT COUNT(*) AS n FROM employees').get() as { n: number }).n;
    const outcome = await run(uuid, fakeAdapter({ rows: 3 }));
    const copy = new BetterSqlite3(path.join(ctx.config.backupsDir, 'pre-import', outcome.backupId), { readonly: true });
    expect((copy.prepare('SELECT COUNT(*) AS n FROM employees').get() as { n: number }).n).toBe(employeesBefore);
    copy.close();
    expect((getSqlite().prepare('SELECT COUNT(*) AS n FROM employees').get() as { n: number }).n).toBe(employeesBefore + 3);
  });
});

describe('B22 kiểm tra phiên (bước 1–3)', () => {
  it('phiên người khác 404; lần 2 409; hết hạn 410; còn lỗi 409; USER UPSERT 403 — đều không sao lưu, không đổi dữ liệu', async () => {
    const hash = businessHash();
    const files = preImportFiles().length;
    await expectRejection(run(await makeJob({ userId: user.userId }), fakeAdapter()), 404, 'NOT_FOUND');
    await expectRejection(run('khong-ton-tai', fakeAdapter()), 404, 'NOT_FOUND');

    const done = await makeJob();
    await run(done, fakeAdapter({ rows: 1 }));
    await expectRejection(run(done, fakeAdapter()), 409, 'IMPORT_SESSION_CLOSED');

    const old = await makeJob({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    await expectRejection(run(old, fakeAdapter()), 410, 'IMPORT_EXPIRED');
    expect((await jobRow(old)).status).toBe('EXPIRED');

    await expectRejection(run(await makeJob({ errorRows: 2 }), fakeAdapter()), 409, 'IMPORT_HAS_ERRORS');
    await expectRejection(run(await makeJob({ userId: user.userId, mode: 'UPSERT' }), fakeAdapter(), {}, userActor), 403, 'FORBIDDEN');
    await expectRejection(run(await makeJob({ userId: user.userId, mode: 'UPDATE' }), fakeAdapter(), {}, userActor), 403, 'FORBIDDEN');
    expect(preImportFiles().length).toBe(files + 1); // chỉ lượt thành công ở trên
    expect(businessHash()).not.toBe(hash); // lượt thành công đã ghi 1 dòng
    expect(getGate().state).toBe('OPEN');
  });

  it('kiểm tra lại (bước 3) phát hiện dữ liệu đổi → 409, phiên giữ VALIDATED, không sao lưu, không ghi, nhả khóa', async () => {
    const uuid = await makeJob();
    const hash = businessHash();
    const files = preImportFiles().length;
    const revalidate = vi.fn(async () => {
      throw new AppError(409, 'CONFLICT', 'Dữ liệu đã thay đổi, vui lòng kiểm tra lại');
    });
    await expectRejection(run(uuid, fakeAdapter({ revalidate })), 409, 'CONFLICT');
    expect(revalidate).toHaveBeenCalledTimes(1);
    expect((await jobRow(uuid)).status).toBe('VALIDATED');
    expect(preImportFiles().length).toBe(files);
    expect(businessHash()).toBe(hash);
    expect(getGate().state).toBe('OPEN');
  });
});

describe('B22 (2) lỗi ở dòng k → ROLLBACK', () => {
  it('hash bằng trước nhập, TRANSACTION, ROLLED_BACK, failed_row, audit IMPORT_ROLLBACK, nhả khóa, tệp lỗi có dòng lỗi', async () => {
    const uuid = await makeJob();
    const hash = businessHash();
    const fp = dataFingerprint();
    const error = await expectRejection(run(uuid, fakeAdapter({ rows: 8, failAt: 4 })), 409, 'IMPORT_ROLLED_BACK');
    expect(error.message).toContain('dòng 6');
    expect(error.details).toMatchObject({ row: 6, column: 'Chuyên ngành', key: 'nganh', message: 'Lỗi giả lập', errorFile: `/api/imports/${uuid}/error-file` });
    expect(error.details?.backupId).toMatch(/-preimport-job/);
    expect(businessHash()).toBe(hash);
    expect(dataFingerprint()).toEqual(fp);

    const job = await jobRow(uuid);
    expect(job).toMatchObject({ status: 'ROLLED_BACK', rollback_method: 'TRANSACTION', failed_row: 6, message: 'Lỗi giả lập' });
    expect(job.finished_at).toBeTruthy();
    expect(fs.existsSync(job.backup_path!)).toBe(true);
    const audits = await getDb().selectFrom('audit_logs').selectAll().where('import_job_id', '=', job.id).execute();
    expect(audits.map((a) => a.action).sort()).toEqual(['BACKUP', 'IMPORT_ROLLBACK']);
    expect(audits.filter((a) => a.action === 'CREATE')).toHaveLength(0); // audit từng dòng đã bị hoàn tác cùng transaction
    const result = JSON.parse(fs.readFileSync(path.join(sessionDir(ctx.config, uuid), 'result.json'), 'utf8'));
    expect(result.commitError).toMatchObject({ row: 6, key: 'nganh' });
    expect(logLines.some((l) => l.level === LEVEL.warn)).toBe(true);

    expect(getGate().state).toBe('OPEN');
    expect((await patchEmployee(user.agent)).status).toBe(200);
  });

  it('lỗi hệ thống (không phải lỗi dữ liệu dòng) → 500 IMPORT_ROLLED_BACK gán cho dòng đang ghi, không lộ nội dung lỗi', async () => {
    const uuid = await makeJob();
    const hash = businessHash();
    const error = await expectRejection(
      run(uuid, fakeAdapter({ rows: 6, failAt: 3, failWith: new Error('SQLITE_FULL: bí mật nội bộ') })), 500, 'IMPORT_ROLLED_BACK');
    expect(error.details).toMatchObject({ row: 5, message: 'Lỗi hệ thống khi ghi dữ liệu' });
    expect(JSON.stringify(error)).not.toContain('bí mật');
    expect(businessHash()).toBe(hash);
    expect((await jobRow(uuid)).failed_row).toBe(5);
  });

  it('vi phạm ràng buộc DB (trùng Mã CBVC) → 409', async () => {
    const uuid = await makeJob();
    const hash = businessHash();
    const adapter: ImportAdapter = {
      async writeRows(tx, context) {
        context.markRow(3);
        await insertEmployee('DUP-1', tx as never);
        context.markRow(4);
        await insertEmployee('DUP-1', tx as never);
        return { created: 2, updated: 0, unchanged: 0, skipped: 0 };
      },
    };
    const error = await expectRejection(run(uuid, adapter), 409, 'IMPORT_ROLLED_BACK');
    expect(error.details).toMatchObject({ row: 4 });
    expect(businessHash()).toBe(hash);
  });
});

describe('B22 (3) khôi phục vật lý', () => {
  it('ép khôi phục vật lý: hash bằng trước nhập, SNAPSHOT, integrity ok, giữ hr.db.failed-import-<uuid>, module chạy bình thường', async () => {
    const uuid = await makeJob();
    const hash = businessHash();
    const fp = computeFingerprint();
    const dataFp = dataFingerprint();
    const before = getSqlite();
    const failedBefore = fs.readdirSync(ctx.config.dataDir).filter((n) => n.includes('.failed-import-')).length;
    const error = await expectRejection(run(uuid, fakeAdapter({ rows: 6, failAt: 5 }), { forcePhysicalRestore: true }), 409, 'IMPORT_ROLLED_BACK');
    expect(error.details).toMatchObject({ row: 7 });
    expect(getSqlite()).not.toBe(before); // đã reopen
    expect(getSqlite().pragma('integrity_check', { simple: true })).toBe('ok');
    expect(businessHash()).toBe(hash);
    expect(dataFingerprint()).toEqual(dataFp);
    expect(fs.readdirSync(ctx.config.dataDir).filter((n) => n.includes('.failed-import-'))).toHaveLength(failedBefore + 1);

    const job = await jobRow(uuid);
    expect(job).toMatchObject({ status: 'ROLLED_BACK', rollback_method: 'SNAPSHOT', failed_row: 7 });
    expect(job.backup_id).toBeTruthy();
    expect(JSON.parse(job.pre_fingerprint!)).toEqual(fp);
    const actions = (await getDb().selectFrom('audit_logs').select('action').where('import_job_id', '=', job.id).execute()).map((a) => a.action).sort();
    expect(actions).toEqual(['BACKUP', 'IMPORT_ROLLBACK']); // cả hai nằm SAU khôi phục

    expect(getGate().state).toBe('OPEN');
    expect((await admin.agent.get('/api/auth/me')).status).toBe(200); // phiên đăng nhập còn nguyên
    expect((await user.agent.get('/api/employees')).status).toBe(200);
    expect((await patchEmployee(user.agent)).status).toBe(200);
    expect((await admin.agent.post('/api/system/backups')).status).toBe(201);
    expect((await ctx.anonymous().post('/api/auth/login').send({ username: 'khong-co', password: 'x' })).status).toBe(401);
  });
});

describe('B22 (4) sao lưu thất bại', () => {
  const expectUntouched = async (uuid: string, hash: string) => {
    const job = await jobRow(uuid);
    expect(job.status).toBe('FAILED');
    expect(job.message).toBeTruthy();
    expect(businessHash()).toBe(hash);
    expect(getGate().state).toBe('OPEN');
    const rollback = await getDb().selectFrom('audit_logs').selectAll().where('import_job_id', '=', job.id).where('action', '=', 'IMPORT_ROLLBACK').executeTakeFirstOrThrow();
    expect(JSON.parse(rollback.after!)).toMatchObject({ reason: 'BACKUP_FAILED' });
    expect((await patchEmployee(admin.agent)).status).toBe(200);
  };

  it('backup() ném lỗi → 500 IMPORT_BACKUP_FAILED, phiên FAILED, không ghi dòng nào', async () => {
    const uuid = await makeJob();
    const hash = businessHash();
    let wrote = false;
    const hooks: SafetyTestHooks = { backup: async () => { throw new Error('đĩa đầy giả lập'); } };
    await expectRejection(run(uuid, fakeAdapter({ onFirstRow: () => { wrote = true; } }), hooks), 500, 'IMPORT_BACKUP_FAILED');
    expect(wrote).toBe(false);
    await expectUntouched(uuid, hash);
    expect(logLines.some((l) => l.level === LEVEL.error)).toBe(true);
  });

  it('dung lượng trống không đủ (< 2 × kích thước hr.db) → 500 IMPORT_BACKUP_FAILED', async () => {
    const uuid = await makeJob();
    const hash = businessHash();
    const files = preImportFiles().length;
    await expectRejection(run(uuid, fakeAdapter(), { freeBytes: 1 }), 500, 'IMPORT_BACKUP_FAILED');
    expect(preImportFiles().length).toBe(files);
    await expectUntouched(uuid, hash);
    expect((await jobRow(uuid)).message).toContain('dung lượng');
  });

  it('sao lưu quá thời gian → 500 IMPORT_BACKUP_FAILED và tệp sao lưu dở bị xóa khi nó hoàn tất muộn', async () => {
    const uuid = await makeJob();
    const hash = businessHash();
    const files = preImportFiles().length;
    const config = { ...ctx.config, importBackupTimeoutS: 0.05 };
    const slow: SafetyTestHooks = {
      backup: async (cfg, opts) => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return backup(cfg, opts);
      },
    };
    await expectRejection(run(uuid, fakeAdapter(), slow, adminActor, config), 500, 'IMPORT_BACKUP_FAILED');
    await expectUntouched(uuid, hash);
    expect((await jobRow(uuid)).message).toContain('quá');
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(preImportFiles().length).toBe(files);
  });

  it('bản sao lưu hỏng (quick_check không đạt) → 500 IMPORT_BACKUP_FAILED, xóa tệp hỏng', async () => {
    const uuid = await makeJob();
    const hash = businessHash();
    const files = preImportFiles().length;
    const corrupt: SafetyTestHooks = {
      backup: async (cfg, opts) => {
        const result = await backup(cfg, opts);
        fs.writeFileSync(result.path, 'không phải sqlite');
        return result;
      },
    };
    await expectRejection(run(uuid, fakeAdapter(), corrupt), 500, 'IMPORT_BACKUP_FAILED');
    expect(preImportFiles().length).toBe(files);
    await expectUntouched(uuid, hash);
  });
});

describe('B22 (5) khôi phục vật lý thất bại', () => {
  it('500 IMPORT_RESTORE_FAILED + RESTORE_REQUIRED.json + log fatal + 503 MAINTENANCE_RESTORE_FAILED, sống sót qua khởi động lại, bản sao lưu được giữ', async () => {
    const uuid = await makeJob({ userId: user.userId });
    const hooks: SafetyTestHooks = { forcePhysicalRestore: true, failPhysicalRestore: true };
    const error = await expectRejection(run(uuid, fakeAdapter({ rows: 4, failAt: 2 }), hooks, userActor), 500, 'IMPORT_RESTORE_FAILED');
    expect(error.message).toContain('restore.cmd');
    expect(error.details).not.toHaveProperty('backupPath'); // USER không thấy đường dẫn
    expect(error.details).toHaveProperty('backupId');

    const job = await jobRow(uuid);
    expect(job.status).toBe('RESTORE_FAILED');
    const backupPath = job.backup_path!;
    expect(fs.existsSync(backupPath)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(marker(), 'utf8'));
    expect(saved).toMatchObject({ jobId: uuid, backupPath });
    expect(fs.existsSync(saved.failedDbPath)).toBe(true);
    expect(saved.at).toBeTruthy();
    const fatal = logLines.find((l) => l.level === LEVEL.fatal);
    expect(fatal?.msg).toContain(`restore.cmd "${backupPath}"`);
    expect(getGate().state).toBe('RESTORE_FAILED');

    // mọi /api/* trừ health/status → 503
    const blocked = await admin.agent.get('/api/employees');
    expect(blocked.status).toBe(503);
    expect(blocked.body.error.code).toBe('MAINTENANCE_RESTORE_FAILED');
    expect((await admin.agent.post('/api/system/backups')).body.error.code).toBe('MAINTENANCE_RESTORE_FAILED');
    expect((await ctx.anonymous().post('/api/auth/login').send({})).body.error.code).toBe('MAINTENANCE_RESTORE_FAILED');
    expect((await ctx.anonymous().post('/api/auth/logout')).body.error.code).toBe('MAINTENANCE_RESTORE_FAILED');
    const health = await ctx.anonymous().get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.maintenance).toBe('RESTORE_FAILED');
    const status = await admin.agent.get('/api/system/status');
    expect(status.status).toBe(200);
    expect(status.body).toMatchObject({ writeGate: 'RESTORE_FAILED', backupPath, importJobId: uuid });
    const userStatus = await user.agent.get('/api/system/status');
    expect(userStatus.body).toEqual({ writeGate: 'RESTORE_FAILED', since: expect.any(String) });

    // bản sao lưu không bị xoay vòng xóa dù có 12 bản mới hơn
    for (let i = 0; i < 12; i += 1) await backup(ctx.config, { kind: 'PRE_IMPORT', importJobId: 9000 + i });
    expect(fs.existsSync(backupPath)).toBe(true);
    expect(preImportFiles().length).toBe(11);

    // giả lập khởi động lại: còn tệp đánh dấu → vẫn 503; xóa tệp → mở lại
    const restarted = createApp({ config: ctx.config, logger: pino({ level: 'silent' }) });
    const request = (await import('supertest')).default;
    const stillBlocked = await request(restarted).get('/api/employees');
    expect(stillBlocked.status).toBe(503);
    expect(stillBlocked.body.error.code).toBe('MAINTENANCE_RESTORE_FAILED');
    fs.rmSync(marker());
    createApp({ config: ctx.config, logger: pino({ level: 'silent' }) });
    expect(getGate().state).toBe('OPEN');
    expect((await admin.agent.get('/api/employees')).status).toBe(200);
  });

  it('ADMIN nhận đường dẫn + lệnh restore.cmd trong chi tiết lỗi', async () => {
    const uuid = await makeJob();
    const error = await expectRejection(
      run(uuid, fakeAdapter({ rows: 3, failAt: 2 }), { forcePhysicalRestore: true, failPhysicalRestore: true }), 500, 'IMPORT_RESTORE_FAILED');
    const job = await jobRow(uuid);
    expect(error.details).toMatchObject({ backupPath: job.backup_path, restoreCommand: `restore.cmd "${job.backup_path}"` });
    fs.rmSync(marker());
    initWriteGate(ctx.config);
    expect(getGate().state).toBe('OPEN');
  });

  it('initWriteGate đọc tệp đánh dấu hỏng vẫn chặn hệ thống', () => {
    fs.writeFileSync(marker(), '{hỏng');
    initWriteGate(ctx.config);
    expect(getGate().state).toBe('RESTORE_FAILED');
    fs.rmSync(marker());
    initWriteGate(ctx.config);
    expect(getGate().state).toBe('OPEN');
  });
});

describe('B22 (6) trong lúc IMPORTING', () => {
  it('ghi bị 503 IMPORT_IN_PROGRESS + Retry-After; đọc 200; logout 204; sau khi job lỗi và khôi phục thì gửi lại 200', async () => {
    const other = await ctx.loginAs('USER');
    const uuid = await makeJob();
    let release!: () => void;
    const paused = new Promise<void>((resolve) => { release = resolve; });
    let inBackupPhase = false;
    const running = run(uuid, fakeAdapter({ rows: 4, failAt: 3 }), { duringBackup: async () => { inBackupPhase = true; await paused; } });
    const settled = running.then(() => null, (e: unknown) => e);
    await waitFor(() => inBackupPhase);
    expect(getGate().state).toBe('IMPORTING');

    const hash = businessHash();
    const detail = await other.agent.get(`/api/employees/${refs.existingId}`);
    expect(detail.status).toBe(200);
    const blockedRequests = [
      other.agent.patch(`/api/employees/${refs.existingId}`).send({ version: detail.body.version, note: 'ghi trong lúc nhập' }),
      other.agent.post('/api/employees').send({ fullName: 'A' }),
      other.agent.post('/api/imports/validate'),
      admin.agent.post('/api/system/backups'),
      ctx.anonymous().post('/api/auth/login').send({ username: 'x', password: 'y' }),
      admin.agent.delete('/api/employees/1').send({}),
    ];
    for (const res of await Promise.all(blockedRequests)) {
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('IMPORT_IN_PROGRESS');
      expect(res.headers['retry-after']).toBe('30');
      expect(res.body.error.message).toContain('nhập dữ liệu');
    }
    expect((await other.agent.get('/api/employees')).status).toBe(200);
    expect((await other.agent.get('/api/system/status')).body).toMatchObject({ writeGate: 'IMPORTING', importedBy: 'Quản Trị Viên', retryAfterS: 30 });
    expect((await other.agent.post('/api/auth/logout')).status).toBe(204);
    expect(businessHash()).toBe(hash);

    release();
    const failure = (await settled) as { code?: string };
    expect(failure.code).toBe('IMPORT_ROLLED_BACK');
    expect(businessHash()).toBe(hash);
    expect(getGate().state).toBe('OPEN');
    const retry = await patchEmployee(admin.agent);
    expect(retry.status).toBe(200);
    expect((await ctx.anonymous().post('/api/auth/login').send({ username: 'x', password: 'y' })).status).toBe(401);
  });

  it('cổng đóng: session store không ghi/touch (expires_at không đổi)', async () => {
    const sid = () => getSqlite().prepare('SELECT expires_at FROM sessions WHERE user_id = ? ORDER BY expires_at DESC').get(user.userId) as { expires_at: number };
    const before = sid().expires_at;
    await new Promise((resolve) => setTimeout(resolve, 15));
    tryAcquireImport({ userId: 1, importedBy: 'A', importJobId: 'x' });
    expect((await user.agent.get('/api/employees')).status).toBe(200);
    expect(sid().expires_at).toBe(before);
    releaseImport();
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect((await user.agent.get('/api/employees')).status).toBe(200);
    expect(sid().expires_at).toBeGreaterThan(before);
  });
});

describe('B22 (7) đồng thời', () => {
  it('2 lời gọi gần đồng thời: 1 chạy, 1 nhận 503 IMPORT_IN_PROGRESS (phiên còn VALIDATED)', async () => {
    const first = await makeJob();
    const second = await makeJob();
    const results = await Promise.allSettled([run(first, fakeAdapter({ rows: 2 })), run(second, fakeAdapter({ rows: 2 }))]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const rejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')!;
    expect(rejected.reason).toMatchObject({ status: 503, code: 'IMPORT_IN_PROGRESS' });
    const loser = results[0].status === 'rejected' ? first : second;
    expect((await jobRow(loser)).status).toBe('VALIDATED');
    expect(getGate().state).toBe('OPEN');
  });

  it('khi cổng đang MAINTENANCE/RESTORE_FAILED, lượt nhập nhận 503 tương ứng', async () => {
    const uuid = await makeJob();
    fs.writeFileSync(marker(), JSON.stringify({ jobId: 'x', backupPath: 'p', failedDbPath: 'q', at: new Date().toISOString() }));
    initWriteGate(ctx.config);
    await expectRejection(run(uuid, fakeAdapter()), 503, 'MAINTENANCE_RESTORE_FAILED');
    fs.rmSync(marker());
    initWriteGate(ctx.config);
    expect((await jobRow(uuid)).status).toBe('VALIDATED');
  });
});

describe('B22 (8) khởi động với phiên COMMITTING', () => {
  async function stageInterruptedJob(mutateAfterFingerprint?: () => Promise<void>) {
    const uuid = await makeJob();
    await getDb().updateTable('import_jobs').set({ status: 'COMMITTING', commit_started_at: new Date().toISOString() }).where('uuid', '=', uuid).execute();
    const taken = await backup(ctx.config, { kind: 'PRE_IMPORT', includeUploads: false, importJobId: (await jobRow(uuid)).id });
    await getDb().updateTable('import_jobs').set({
      backup_id: taken.id, backup_path: taken.path, pre_fingerprint: JSON.stringify(computeFingerprint()),
    }).where('uuid', '=', uuid).execute();
    await mutateAfterFingerprint?.();
    return { uuid, taken };
  }

  it('dấu vân tay khớp → ROLLED_BACK (TRANSACTION), không khôi phục vật lý', async () => {
    const { uuid } = await stageInterruptedJob();
    const before = getSqlite();
    await recoverInterruptedImports(ctx.config, logger);
    expect(getSqlite()).toBe(before);
    expect(await jobRow(uuid)).toMatchObject({ status: 'ROLLED_BACK', rollback_method: 'TRANSACTION', message: 'Dịch vụ dừng đột ngột khi nhập' });
    const rollback = await getDb().selectFrom('audit_logs').selectAll().where('action', '=', 'IMPORT_ROLLBACK').orderBy('id', 'desc').executeTakeFirstOrThrow();
    expect(rollback.user_id).toBe(admin.userId);
    expect(getGate().state).toBe('OPEN');
  });

  it('dấu vân tay lệch → khôi phục vật lý từ backup_path trước khi nhận request', async () => {
    const hash0 = businessHash();
    const { uuid } = await stageInterruptedJob(async () => { await insertEmployee(`NUA-${++seq}`); });
    expect(businessHash()).not.toBe(hash0);
    await recoverInterruptedImports(ctx.config, logger);
    expect(businessHash()).toBe(hash0);
    expect(getSqlite().pragma('integrity_check', { simple: true })).toBe('ok');
    expect(await jobRow(uuid)).toMatchObject({ status: 'ROLLED_BACK', rollback_method: 'SNAPSHOT' });
    expect(getGate().state).toBe('OPEN');
    expect((await patchEmployee(admin.agent)).status).toBe(200);
  });

  it('chưa sao lưu xong → FAILED; không có phiên COMMITTING → không làm gì', async () => {
    const uuid = await makeJob();
    await getDb().updateTable('import_jobs').set({ status: 'COMMITTING' }).where('uuid', '=', uuid).execute();
    await recoverInterruptedImports(ctx.config, logger);
    expect(await jobRow(uuid)).toMatchObject({ status: 'FAILED' });
    const hash = businessHash();
    await recoverInterruptedImports(ctx.config, logger);
    expect(businessHash()).toBe(hash);
  });

  it('khôi phục vật lý lúc khởi động thất bại → RESTORE_FAILED + tệp đánh dấu', async () => {
    const hash0 = businessHash();
    const { uuid, taken } = await stageInterruptedJob(async () => { await insertEmployee(`LECH-${++seq}`); });
    expect(businessHash()).not.toBe(hash0);
    await recoverInterruptedImports(ctx.config, logger, { failPhysicalRestore: true });
    expect(getGate().state).toBe('RESTORE_FAILED');
    expect(JSON.parse(fs.readFileSync(marker(), 'utf8'))).toMatchObject({ jobId: uuid, backupPath: taken.path });
    expect((await jobRow(uuid)).status).toBe('RESTORE_FAILED');
    fs.rmSync(marker());
    initWriteGate(ctx.config);
  });
});

describe('B22 (9) cron sao lưu và job dọn tệp hoãn khi cổng ≠ OPEN', () => {
  it('cron: không chạy khi IMPORTING, tự chạy ngay khi cổng mở lại', async () => {
    const config = { ...ctx.config, backupsDir: path.join(ctx.tmpDir, 'cron-gate') };
    scheduleDailyBackup(config, pino({ level: 'silent' }));
    const task = scheduled.at(-1)!;
    tryAcquireImport({ userId: 1, importedBy: 'A', importJobId: 'j' });
    task.callback();
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(fs.existsSync(config.backupsDir)).toBe(false);
    releaseImport();
    await vi.waitFor(() => expect(fs.readdirSync(config.backupsDir).filter((n) => n.endsWith('.db'))).toHaveLength(1));
  });

  it('cleanupTemporaryFiles trả deferred và không xóa gì khi cổng đóng', async () => {
    const dir = path.join(ctx.config.importsDir, 'old-session');
    fs.mkdirSync(dir, { recursive: true });
    const farFuture = Date.now() + 48 * 60 * 60 * 1000;
    tryAcquireImport({ userId: 1, importedBy: 'A', importJobId: 'j' });
    expect(await cleanupTemporaryFiles(ctx.config, farFuture)).toEqual({ orphanFiles: 0, importDirs: 0, deferred: true });
    expect(fs.existsSync(dir)).toBe(true);
    releaseImport();
    expect((await cleanupTemporaryFiles(ctx.config, farFuture)).importDirs).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(dir)).toBe(false);
  });
});

describe('B22 (10) xoay vòng PRE_IMPORT', () => {
  it('giữ IMPORT_BACKUP_KEEP (10) bản PRE_IMPORT mới nhất, không đụng bản DAILY/MANUAL', async () => {
    const config = { ...ctx.config, backupsDir: path.join(ctx.tmpDir, 'rotation') };
    const daily = await backup(config, { kind: 'DAILY', includeUploads: false, keep: 99, now: new Date('2026-01-01T00:00:00Z') });
    const manual = await backup(config, { kind: 'MANUAL', includeUploads: false });
    for (let i = 0; i < 13; i += 1) await backup(config, { kind: 'PRE_IMPORT', importJobId: i, now: new Date(Date.UTC(2026, 0, 2, 0, i)) });
    const pre = fs.readdirSync(path.join(config.backupsDir, 'pre-import'));
    expect(pre).toHaveLength(10);
    expect(pre.some((n) => n.endsWith('-job12.db'))).toBe(true);
    expect(pre.some((n) => n.endsWith('-job0.db'))).toBe(false);
    expect(fs.existsSync(daily.path)).toBe(true);
    expect(fs.existsSync(manual.path)).toBe(true);
  });

  it('IMPORT_BACKUP_KEEP đọc từ cấu hình', async () => {
    const parsed = parseConfig({ SESSION_SECRET: 'x'.repeat(40), IMPORT_BACKUP_KEEP: '3', IMPORT_BACKUP_TIMEOUT_S: '5' });
    expect([parsed.importBackupKeep, parsed.importBackupTimeoutS]).toEqual([3, 5]);
    expect([parseConfig({ SESSION_SECRET: 'x'.repeat(40) }).importBackupKeep, parseConfig({ SESSION_SECRET: 'x'.repeat(40) }).importBackupTimeoutS]).toEqual([10, 60]);
  });
});

describe('B22 (11) GET /api/system/status', () => {
  it('OPEN: chỉ writeGate; cần đăng nhập', async () => {
    expect((await ctx.anonymous().get('/api/system/status')).status).toBe(401);
    expect((await user.agent.get('/api/system/status')).body).toEqual({ writeGate: 'OPEN' });
    expect((await admin.agent.get('/api/system/status')).body).toEqual({ writeGate: 'OPEN' });
  });

  it('IMPORTING: USER không thấy backupPath/importJobId, ADMIN thấy', async () => {
    tryAcquireImport({ userId: admin.userId, importedBy: 'Nguyễn Văn Quản', importJobId: 'job-xyz' });
    setGateBackupPath('C:\\HRManagerData\\backups\\pre-import\\x.db');
    const asUser = (await user.agent.get('/api/system/status')).body;
    expect(asUser).toEqual({ writeGate: 'IMPORTING', since: expect.any(String), importedBy: 'Nguyễn Văn Quản', retryAfterS: 30 });
    expect(JSON.stringify(asUser)).not.toContain('pre-import');
    const asAdmin = (await admin.agent.get('/api/system/status')).body;
    expect(asAdmin).toMatchObject({ writeGate: 'IMPORTING', importJobId: 'job-xyz', backupPath: 'C:\\HRManagerData\\backups\\pre-import\\x.db' });
    const health = await ctx.anonymous().get('/api/health');
    expect(health.body).toMatchObject({ status: 'ok', db: 'ok', maintenance: 'IMPORTING' });
    releaseImport();
  });

  it('RESTORING: mọi /api/* trừ health → 503 MAINTENANCE', async () => {
    enterRestoring();
    const res = await admin.agent.get('/api/employees');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('MAINTENANCE');
    expect(res.headers['retry-after']).toBe('30');
    expect((await ctx.anonymous().get('/api/health')).status).toBe(200);
    resetGate();
  });
});
