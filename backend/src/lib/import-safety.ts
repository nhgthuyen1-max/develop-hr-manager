import fs from 'node:fs';
import BetterSqlite3 from 'better-sqlite3';
import type { Transaction } from 'kysely';
import type { Logger } from 'pino';
import type { AppConfig } from '../config';
import { getDb, getDbPath, openDb } from '../db/connection';
import type { Database, Role } from '../db/schema';
import {
  ImportJob, readSessionResult, requireActiveJob, updateImportJob, updateImportJobSafely, writeSessionResult,
} from '../modules/import/jobs';
import { audit } from './audit';
import { backup, backupDirFor, BackupResult, verifyBackup } from './backup';
import { AppError, conflict, forbidden, notFound } from './errors';
import { computeFingerprint, Fingerprint, fingerprintsEqual, parseFingerprint } from './fingerprint';
import { writeRestoreMarker } from './restore-marker';
import { restoreFromBackup, RestoreError } from './snapshot-restore';
import { enterRestoreFailed, getGate, GateState, releaseImport, setGateBackupPath, tryAcquireImport } from './write-gate';

export interface ImportActor {
  id: number;
  fullName: string;
  role: Role;
}

export interface ImportCounts {
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
}

export interface ImportWriteContext {
  /** Báo số hàng Excel đang ghi — mọi ngoại lệ sau đó được gán cho hàng này (nếu lỗi không tự nêu hàng). */
  markRow(rowNumber: number): void;
}

/** Phần riêng của từng loại nhập (B16 chức năng, B17 hồ sơ). */
export interface ImportAdapter {
  /** Bước 3: kiểm tra lại toàn bộ `rows.json` với DB hiện tại (không ghi). Ném `AppError` 409 nếu có lỗi mới/định nghĩa đổi. */
  revalidate?(job: ImportJob): Promise<void>;
  /** Bước 6: ghi từng dòng theo thứ tự hàng Excel qua đúng hàm service (nhận `tx`). Lỗi → ném ngay. */
  writeRows(tx: Transaction<Database>, context: ImportWriteContext, job: ImportJob): Promise<ImportCounts>;
}

/** Lỗi ghi một dòng cụ thể. `kind=DATA`: do dữ liệu dòng (409); `SYSTEM`: do hệ thống (500). */
export class RowWriteError extends Error {
  constructor(
    message: string,
    public readonly rowNumber: number,
    public readonly column?: string,
    public readonly key?: string,
    public readonly kind: 'DATA' | 'SYSTEM' = 'DATA',
  ) {
    super(message);
    this.name = 'RowWriteError';
  }
}

/** Móc kiểm thử — chỉ có hiệu lực khi `NODE_ENV=test`. */
export interface SafetyTestHooks {
  /** Chạy trong pha sao lưu (cổng đã khóa) — để test dừng giữa chừng. */
  duringBackup?(): Promise<void>;
  /** Thay `backup()` (vd ném lỗi hoặc chạy chậm). */
  backup?: typeof backup;
  /** Giả lập dung lượng trống (byte). */
  freeBytes?: number;
  /** Ép khôi phục vật lý dù ROLLBACK đã khớp dấu vân tay. */
  forcePhysicalRestore?: boolean;
  /** Khôi phục vật lý ném lỗi ở bước kiểm tra. */
  failPhysicalRestore?: boolean;
}

export interface ImportSafetyDeps {
  config: AppConfig;
  logger: Logger;
  testHooks?: SafetyTestHooks;
  now?: number;
}

export interface ImportOutcome extends ImportCounts {
  backupId: string;
}

const hooksOf = (deps: ImportSafetyDeps): SafetyTestHooks =>
  process.env.NODE_ENV === 'test' ? (deps.testHooks ?? {}) : {};

const MB = 1024 * 1024;

function gateRefusal(state: GateState): AppError {
  if (state === 'RESTORE_FAILED') {
    return new AppError(503, 'MAINTENANCE_RESTORE_FAILED', 'Hệ thống đang bảo trì do lỗi khôi phục dữ liệu, vui lòng liên hệ quản trị viên');
  }
  if (state === 'RESTORING') return new AppError(503, 'MAINTENANCE', 'Hệ thống đang khôi phục dữ liệu, vui lòng thử lại sau ít phút');
  return new AppError(503, 'IMPORT_IN_PROGRESS', 'Đang có lượt nhập dữ liệu khác, vui lòng thử lại sau ít phút');
}

function assertCanStart(job: ImportJob, actor: ImportActor): void {
  if (job.user_id !== actor.id) throw notFound('Không tìm thấy phiên nhập');
  if (job.mode !== 'CREATE' && actor.role !== 'ADMIN') throw forbidden('Chỉ quản trị viên được nhập ở chế độ cập nhật');
  if (job.status !== 'VALIDATED') throw conflict('Phiên nhập đã kết thúc hoặc đang được xử lý', undefined, 'IMPORT_SESSION_CLOSED');
  if (job.error_rows > 0) throw conflict('Phiên nhập còn dòng lỗi, vui lòng sửa tệp và kiểm tra lại', undefined, 'IMPORT_HAS_ERRORS');
}

// ---------------------------------------------------------------- sao lưu

function assertEnoughDiskSpace(config: AppConfig, hooks: SafetyTestHooks): void {
  const dir = backupDirFor(config, 'PRE_IMPORT');
  fs.mkdirSync(dir, { recursive: true });
  const stats = fs.statfsSync(dir);
  const free = hooks.freeBytes ?? Number(stats.bavail) * Number(stats.bsize);
  const needed = 2 * fs.statSync(getDbPath()).size;
  if (free < needed) {
    throw new Error(`Không đủ dung lượng trống để sao lưu (cần ${Math.ceil(needed / MB)} MB, còn ${Math.floor(free / MB)} MB)`);
  }
}

/** Chờ `promise` tối đa `timeoutMs`; nếu quá hạn thì xóa tệp sao lưu dở khi nó (muộn) hoàn tất. */
async function withBackupTimeout(promise: Promise<BackupResult>, timeoutMs: number): Promise<BackupResult> {
  let timer: NodeJS.Timeout | undefined;
  let timedOut = false;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      reject(new Error(`Sao lưu quá ${timeoutMs / 1000} giây`));
    }, timeoutMs);
  });
  promise.then(
    (late) => {
      if (timedOut) fs.rmSync(late.path, { force: true });
    },
    () => undefined,
  );
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function fingerprintOfFile(file: string): Fingerprint {
  const copy = new BetterSqlite3(file, { readonly: true, fileMustExist: true });
  try {
    return computeFingerprint(copy);
  } finally {
    copy.close();
  }
}

interface BackupPhaseResult {
  backup: BackupResult;
  preFingerprint: Fingerprint;
}

/** Bước 4–5–6a: kiểm tra dung lượng, sao lưu (≤ timeout), `quick_check`, đối chiếu dấu vân tay bản sao với dữ liệu sống. */
async function takeVerifiedBackup(job: ImportJob, deps: ImportSafetyDeps): Promise<BackupPhaseResult> {
  const hooks = hooksOf(deps);
  await hooks.duringBackup?.();
  assertEnoughDiskSpace(deps.config, hooks);
  const run = hooks.backup ?? backup;
  const timeoutMs = deps.config.importBackupTimeoutS * 1000;
  const created = await withBackupTimeout(
    run(deps.config, { kind: 'PRE_IMPORT', includeUploads: false, importJobId: job.id }),
    timeoutMs,
  );
  try {
    if (!verifyBackup(created.path, 'quick_check')) throw new Error('Bản sao lưu không qua kiểm tra quick_check');
    const preFingerprint = computeFingerprint();
    if (!fingerprintsEqual(fingerprintOfFile(created.path), preFingerprint)) {
      throw new Error('Dữ liệu bị thay đổi trong lúc sao lưu, vui lòng thử lại');
    }
    return { backup: created, preFingerprint };
  } catch (error) {
    fs.rmSync(created.path, { force: true });
    throw error;
  }
}

async function failBeforeWrite(job: ImportJob, actor: ImportActor, deps: ImportSafetyDeps, error: unknown): Promise<never> {
  const message = error instanceof Error ? error.message : String(error);
  deps.logger.error({ err: error, importJob: job.uuid }, 'Sao lưu trước nhập thất bại');
  await updateImportJobSafely(job.uuid, { status: 'FAILED', message, finished_at: new Date().toISOString() });
  await audit(getDb(), {
    userId: actor.id,
    action: 'IMPORT_ROLLBACK',
    entity: 'import',
    entityId: job.id,
    importJobId: job.id,
    after: { reason: 'BACKUP_FAILED', message },
  }).catch((auditError: unknown) => deps.logger.error({ err: auditError }, 'Không ghi được nhật ký IMPORT_ROLLBACK'));
  throw new AppError(
    500,
    'IMPORT_BACKUP_FAILED',
    'Không sao lưu được dữ liệu trước khi nhập nên chưa có dòng nào được ghi. Vui lòng thử lại hoặc liên hệ quản trị viên.',
    { reason: message },
  );
}

// ---------------------------------------------------------------- lỗi lúc ghi

interface WriteFailure {
  row: number | null;
  column?: string;
  key?: string;
  message: string;
  /** DATA → 409, SYSTEM → 500. */
  kind: 'DATA' | 'SYSTEM';
}

function describeFailure(error: unknown, currentRow: number | null): WriteFailure {
  if (error instanceof RowWriteError) {
    return { row: error.rowNumber, column: error.column, key: error.key, message: error.message, kind: error.kind };
  }
  if (error instanceof AppError) {
    const kind = error.status >= 500 ? 'SYSTEM' : 'DATA';
    return { row: currentRow, message: error.message, kind };
  }
  const code = (error as { code?: string }).code ?? '';
  if (code.startsWith('SQLITE_CONSTRAINT')) {
    return { row: currentRow, message: 'Dữ liệu vi phạm ràng buộc của hệ thống', kind: 'DATA' };
  }
  return { row: currentRow, message: 'Lỗi hệ thống khi ghi dữ liệu', kind: 'SYSTEM' };
}

interface RolledBackFacts {
  method: 'TRANSACTION' | 'SNAPSHOT';
  failedRow: number | null;
  message: string;
  backupId: string;
  backupPath: string;
  preFingerprint: Fingerprint | null;
  reason: string;
}

/** Ghi trạng thái `ROLLED_BACK` + audit `IMPORT_ROLLBACK` (SAU khôi phục, vì khôi phục vật lý làm mất mọi ghi sau bản sao lưu). */
async function recordRolledBack(job: ImportJob, userId: number | null, facts: RolledBackFacts, logger: Logger): Promise<void> {
  await updateImportJobSafely(job.uuid, {
    status: 'ROLLED_BACK',
    failed_row: facts.failedRow,
    message: facts.message,
    rollback_method: facts.method,
    backup_id: facts.backupId,
    backup_path: facts.backupPath,
    pre_fingerprint: facts.preFingerprint ? JSON.stringify(facts.preFingerprint) : null,
    finished_at: new Date().toISOString(),
  });
  const db = getDb();
  if (facts.method === 'SNAPSHOT') {
    // Audit BACKUP được ghi trước bản sao lưu nên không có trong đó: ghi lại để vết kiểm toán đủ.
    const existing = await db.selectFrom('audit_logs').select('id').where('action', '=', 'BACKUP').where('import_job_id', '=', job.id).executeTakeFirst();
    if (!existing) {
      await audit(db, {
        userId, action: 'BACKUP', entity: 'backup', importJobId: job.id, after: { kind: 'PRE_IMPORT', id: facts.backupId },
      });
    }
  }
  await audit(db, {
    userId,
    action: 'IMPORT_ROLLBACK',
    entity: 'import',
    entityId: job.id,
    importJobId: job.id,
    after: { reason: facts.reason, row: facts.failedRow, message: facts.message, method: facts.method, backupId: facts.backupId },
  });
  logger.warn({ importJob: job.uuid, row: facts.failedRow, method: facts.method }, 'Nhập thất bại, dữ liệu đã được hoàn tác');
}

function recordCommitError(config: AppConfig, uuid: string, failure: WriteFailure): void {
  try {
    const result = readSessionResult<Record<string, unknown>>(config, uuid);
    writeSessionResult(config, uuid, { ...result, commitError: { row: failure.row, column: failure.column, key: failure.key, message: failure.message } });
  } catch {
    // Tệp phiên đã bị dọn: bỏ qua, thông tin lỗi vẫn nằm ở `import_jobs.message`.
  }
}

/** Bước 8: khôi phục vật lý thất bại → khóa hệ thống ở RESTORE_FAILED, ghi tệp đánh dấu, log fatal. */
async function enterRestoreFailedState(
  job: ImportJob,
  actor: ImportActor | null,
  deps: ImportSafetyDeps,
  facts: { backupId: string; backupPath: string; failedRow: number | null; error: RestoreError },
): Promise<AppError> {
  const { config, logger } = deps;
  const { backupId, backupPath, failedRow, error } = facts;
  enterRestoreFailed({ importJobId: job.uuid, backupPath });
  writeRestoreMarker(config, { jobId: job.uuid, backupPath, failedDbPath: error.failedDbPath, at: new Date().toISOString() });
  logger.fatal(
    { importJob: job.uuid, backupPath, failedDbPath: error.failedDbPath, err: error },
    `Khôi phục dữ liệu sau lỗi nhập THẤT BẠI. Chạy: restore.cmd "${backupPath}"`,
  );
  if (!(await isDbUsable(config))) await tryReopenAnyDb(config);
  await updateImportJobSafely(job.uuid, {
    status: 'RESTORE_FAILED', failed_row: failedRow, message: error.message, backup_id: backupId, backup_path: backupPath,
    finished_at: new Date().toISOString(),
  });
  const instruction = 'Quản trị viên cần chạy restore.cmd với bản sao lưu trước nhập để khôi phục thủ công.';
  const details: Record<string, unknown> = { backupId };
  if (actor?.role === 'ADMIN') {
    details.backupPath = backupPath;
    details.restoreCommand = `restore.cmd "${backupPath}"`;
  }
  return new AppError(500, 'IMPORT_RESTORE_FAILED', `Khôi phục dữ liệu sau lỗi nhập thất bại; hệ thống tạm ngừng ghi. ${instruction}`, details);
}

async function isDbUsable(config: AppConfig): Promise<boolean> {
  try {
    await getDb().selectFrom('users').select('id').limit(1).execute();
    return true;
  } catch {
    return false;
  }
}

/** Cố mở lại bất kỳ DB nào có sẵn để `/api/system/status` còn trả lời được. */
async function tryReopenAnyDb(config: AppConfig): Promise<void> {
  try {
    openDb(config.dbPath);
  } catch {
    // Kết nối đã mở hoặc tệp hỏng: không còn gì để làm, tệp đánh dấu đã ghi.
  }
}

async function rollBackAfterFailure(
  job: ImportJob,
  actor: ImportActor,
  deps: ImportSafetyDeps,
  backupPhase: BackupPhaseResult,
  failure: WriteFailure,
): Promise<AppError> {
  const hooks = hooksOf(deps);
  const { config, logger } = deps;
  const { backup: created, preFingerprint } = backupPhase;
  let method: 'TRANSACTION' | 'SNAPSHOT' = 'TRANSACTION';
  let needPhysical = hooks.forcePhysicalRestore === true;
  if (!needPhysical) {
    try {
      needPhysical = !fingerprintsEqual(computeFingerprint(), preFingerprint);
    } catch {
      needPhysical = true;
    }
  }
  if (needPhysical) {
    try {
      await restoreFromBackup(config, created.path, preFingerprint, { failAfterReopen: hooks.failPhysicalRestore });
      method = 'SNAPSHOT';
    } catch (error) {
      const restoreError = error instanceof RestoreError ? error : new RestoreError(String(error), '');
      return enterRestoreFailedState(job, actor, deps, {
        backupId: created.id, backupPath: created.path, failedRow: failure.row, error: restoreError,
      });
    }
  }
  const rowText = failure.row === null ? '' : ` tại dòng ${failure.row}`;
  const message = `Nhập thất bại${rowText}; dữ liệu đã được khôi phục về trước khi nhập, không dòng nào được ghi`;
  await recordRolledBack(job, actor.id, {
    method, failedRow: failure.row, message: failure.message, backupId: created.id, backupPath: created.path,
    preFingerprint, reason: failure.kind === 'DATA' ? 'ROW_ERROR' : 'SYSTEM_ERROR',
  }, logger);
  recordCommitError(config, job.uuid, failure);
  return new AppError(failure.kind === 'DATA' ? 409 : 500, 'IMPORT_ROLLED_BACK', message, {
    row: failure.row, column: failure.column ?? null, key: failure.key ?? null, message: failure.message,
    backupId: created.id, errorFile: `/api/imports/${job.uuid}/error-file`,
  });
}

// ---------------------------------------------------------------- điểm vào

/**
 * Xác nhận nhập an toàn (PLAN 5.9.4): kiểm tra phiên → khóa ghi → kiểm tra lại → sao lưu đầy đủ →
 * dấu vân tay → ghi 1 transaction → khi lỗi: ROLLBACK, đối chiếu dấu vân tay, khôi phục vật lý nếu cần.
 */
export async function runImportWithSafety(
  jobUuid: string,
  actor: ImportActor,
  adapter: ImportAdapter,
  deps: ImportSafetyDeps,
): Promise<ImportOutcome> {
  const { config, logger } = deps;
  const job = await requireActiveJob(jobUuid, deps.now);
  assertCanStart(job, actor);

  const acquired = tryAcquireImport({ userId: actor.id, importedBy: actor.fullName, importJobId: job.uuid });
  if (!acquired.ok) throw gateRefusal(acquired.state);
  try {
    await adapter.revalidate?.(job);
    await updateImportJob(job.uuid, { status: 'COMMITTING', commit_started_at: new Date().toISOString() });

    let phase: BackupPhaseResult;
    try {
      phase = await takeVerifiedBackup(job, deps);
      const { backup: created, preFingerprint } = phase;
      await audit(getDb(), {
        userId: actor.id, action: 'BACKUP', entity: 'backup', importJobId: job.id,
        after: { kind: 'PRE_IMPORT', id: created.id, sizeBytes: created.sizeBytes },
      });
      logger.info({ importJob: job.uuid, backupPath: created.path, durationMs: created.durationMs }, 'Đã sao lưu trước khi nhập');
      setGateBackupPath(created.path);
      await updateImportJob(job.uuid, {
        backup_id: created.id, backup_path: created.path, pre_fingerprint: JSON.stringify(preFingerprint),
      });
    } catch (error) {
      return await failBeforeWrite(job, actor, deps, error);
    }
    const created = phase.backup;

    let currentRow: number | null = null;
    try {
      const counts = await getDb().transaction().execute(async (tx) => {
        const written = await adapter.writeRows(tx, { markRow: (row) => { currentRow = row; } }, job);
        const finishedAt = new Date().toISOString();
        await audit(tx, {
          userId: actor.id, action: 'IMPORT', entity: 'import', entityId: job.id, importJobId: job.id,
          after: { fileName: job.original_name, target: job.target, mode: job.mode, ...written, backupId: created.id },
        });
        // Trạng thái COMMITTED nằm trong cùng transaction: tiến trình chết sau COMMIT không bị coi là nhập dở.
        await tx.updateTable('import_jobs').set({
          status: 'COMMITTED', created_count: written.created, updated_count: written.updated,
          unchanged_count: written.unchanged, skipped_count: written.skipped,
          committed_at: finishedAt, finished_at: finishedAt,
        }).where('uuid', '=', job.uuid).execute();
        return written;
      });
      logger.info({ importJob: job.uuid, ...counts }, 'Nhập dữ liệu thành công');
      return { ...counts, backupId: created.id };
    } catch (error) {
      throw await rollBackAfterFailure(job, actor, deps, phase, describeFailure(error, currentRow));
    }
  } finally {
    releaseImport();
  }
}

// ---------------------------------------------------------------- khởi động

/**
 * Khi khởi động (trước khi lắng nghe HTTP): xử lý phiên `COMMITTING` còn sót (tiến trình chết giữa lúc ghi).
 * SQLite đã tự hoàn tác giao dịch dở; so dấu vân tay với `pre_fingerprint` — khớp: `ROLLED_BACK`; lệch hoặc
 * chưa có dấu vân tay nhưng đã có bản sao lưu: khôi phục vật lý; chưa sao lưu xong: `FAILED`.
 */
export async function recoverInterruptedImports(
  config: AppConfig,
  logger: Logger,
  testHooks?: SafetyTestHooks,
): Promise<void> {
  if (getGate().state === 'RESTORE_FAILED') return; // chờ IT khôi phục thủ công
  const deps: ImportSafetyDeps = { config, logger, testHooks };
  const jobs = await getDb().selectFrom('import_jobs').selectAll().where('status', '=', 'COMMITTING').orderBy('id').execute();
  for (const job of jobs) {
    await recoverOne(job, deps);
    if (getGate().state === 'RESTORE_FAILED') return;
  }
}

async function recoverOne(job: ImportJob, deps: ImportSafetyDeps): Promise<void> {
  const { logger } = deps;
  const message = 'Dịch vụ dừng đột ngột khi nhập';
  if (!job.backup_path || !job.backup_id) {
    await updateImportJobSafely(job.uuid, { status: 'FAILED', message: `${message} (chưa sao lưu xong, chưa ghi dữ liệu)`, finished_at: new Date().toISOString() });
    await audit(getDb(), {
      userId: job.user_id, action: 'IMPORT_ROLLBACK', entity: 'import', entityId: job.id, importJobId: job.id,
      after: { reason: 'INTERRUPTED_BEFORE_BACKUP', message },
    });
    logger.warn({ importJob: job.uuid }, message);
    return;
  }
  const pre = parseFingerprint(job.pre_fingerprint);
  const facts = { backupId: job.backup_id, backupPath: job.backup_path, failedRow: null, message, preFingerprint: pre, reason: 'INTERRUPTED' };
  if (pre && fingerprintsEqual(computeFingerprint(), pre)) {
    await recordRolledBack(job, job.user_id, { ...facts, method: 'TRANSACTION' }, logger);
    return;
  }
  try {
    await restoreFromBackup(deps.config, job.backup_path, pre, { failAfterReopen: hooksOf(deps).failPhysicalRestore });
  } catch (error) {
    const restoreError = error instanceof RestoreError ? error : new RestoreError(String(error), '');
    await enterRestoreFailedState(job, null, deps, { backupId: job.backup_id, backupPath: job.backup_path, failedRow: null, error: restoreError });
    return;
  }
  await recordRolledBack(job, job.user_id, { ...facts, method: 'SNAPSHOT' }, logger);
}
