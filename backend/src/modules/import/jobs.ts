import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Selectable, Updateable } from 'kysely';
import type { AppConfig } from '../../config';
import { getDb } from '../../db/connection';
import type { ImportJobsTable, ImportMode, ImportTarget } from '../../db/schema';
import { AppError, notFound } from '../../lib/errors';
import type { ParsedSheet } from './xlsx-reader';

/** Phiên kiểm tra hết hạn 30 phút sau khi tạo (PLAN 5.9.3). */
export const IMPORT_SESSION_TTL_MS = 30 * 60 * 1000;

export type ImportJob = Selectable<ImportJobsTable>;

export interface NewImportJob {
  userId: number;
  target: ImportTarget;
  functionId?: number | null;
  catalogId?: number | null;
  /** Mã loại hình đào tạo (khi nhập lớp đào tạo). */
  trainingType?: string | null;
  mode?: ImportMode;
  duplicatePolicy?: 'SKIP' | 'ALLOW';
  originalName: string;
  definitionHash?: string | null;
  /** Tệp gốc người dùng tải lên → `source.xlsx`. */
  source: Buffer;
  /** Giá trị thô theo cột → `rows.json`. */
  sheet: Pick<ParsedSheet, 'columns' | 'rows'>;
  /** Kết quả kiểm tra (lỗi, trùng, trạng thái từng dòng) → `result.json`. */
  result: unknown;
  counts?: Partial<Pick<ImportJob, 'total_rows' | 'valid_rows' | 'error_rows' | 'duplicate_rows'>>;
  now?: number;
}

export const sessionDir = (config: Pick<AppConfig, 'importsDir'>, uuid: string): string =>
  path.join(config.importsDir, uuid);

const sessionFile = (config: Pick<AppConfig, 'importsDir'>, uuid: string, name: string): string =>
  path.join(sessionDir(config, uuid), name);

/** Tạo thư mục phiên (`source.xlsx`, `rows.json`, `result.json`) rồi dòng `import_jobs` (VALIDATED). */
export async function createImportJob(config: Pick<AppConfig, 'importsDir'>, input: NewImportJob): Promise<ImportJob> {
  const now = input.now ?? Date.now();
  const uuid = randomUUID();
  const dir = sessionDir(config, uuid);
  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.writeFileSync(path.join(dir, 'source.xlsx'), input.source);
    fs.writeFileSync(path.join(dir, 'rows.json'), JSON.stringify(input.sheet));
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(input.result));
    await getDb()
      .insertInto('import_jobs')
      .values({
        uuid,
        user_id: input.userId,
        target: input.target,
        function_id: input.functionId ?? null,
        catalog_id: input.catalogId ?? null,
        training_type: input.trainingType ?? null,
        mode: input.mode ?? 'CREATE',
        duplicate_policy: input.duplicatePolicy ?? 'SKIP',
        original_name: input.originalName,
        size: input.source.length,
        definition_hash: input.definitionHash ?? null,
        ...input.counts,
        created_at: new Date(now).toISOString(),
        expires_at: new Date(now + IMPORT_SESSION_TTL_MS).toISOString(),
        // Cột nullable không có Generated trong kiểu Kysely nên phải nêu rõ.
        backup_id: null,
        backup_path: null,
        pre_fingerprint: null,
        failed_row: null,
        rollback_method: null,
        message: null,
        commit_started_at: null,
        committed_at: null,
        finished_at: null,
      })
      .execute();
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true }); // không để thư mục mồ côi khi chèn DB lỗi
    throw error;
  }
  return getImportJobOrThrow(uuid);
}

export async function findImportJob(uuid: string): Promise<ImportJob | undefined> {
  return getDb().selectFrom('import_jobs').selectAll().where('uuid', '=', uuid).executeTakeFirst();
}

async function getImportJobOrThrow(uuid: string): Promise<ImportJob> {
  const job = await findImportJob(uuid);
  if (!job) throw notFound('Không tìm thấy phiên nhập');
  return job;
}

export const isJobExpired = (job: Pick<ImportJob, 'expires_at'>, now: number = Date.now()): boolean =>
  Date.parse(job.expires_at) <= now;

/**
 * Lấy phiên để dùng: 404 nếu không có; phiên `VALIDATED` quá hạn → đánh dấu `EXPIRED` và 410.
 * (Kiểm tra quyền sở hữu do route làm — người khác cũng nhận 404.)
 */
export async function requireActiveJob(uuid: string, now: number = Date.now()): Promise<ImportJob> {
  const job = await getImportJobOrThrow(uuid);
  if (job.status === 'EXPIRED' || (job.status === 'VALIDATED' && isJobExpired(job, now))) {
    if (job.status === 'VALIDATED') {
      await updateImportJob(uuid, { status: 'EXPIRED', finished_at: new Date(now).toISOString() });
    }
    throw new AppError(410, 'IMPORT_EXPIRED', 'Phiên nhập đã hết hạn, vui lòng tải tệp lên kiểm tra lại');
  }
  return job;
}

export async function updateImportJob(uuid: string, patch: Updateable<ImportJobsTable>): Promise<void> {
  await getDb().updateTable('import_jobs').set(patch).where('uuid', '=', uuid).execute();
}

/** Như `updateImportJob` nhưng không ném lỗi (DB có thể không ghi được sau sự cố); trả false nếu thất bại. */
export async function updateImportJobSafely(uuid: string, patch: Updateable<ImportJobsTable>): Promise<boolean> {
  try {
    await updateImportJob(uuid, patch);
    return true;
  } catch {
    return false;
  }
}

function readJson<T>(config: Pick<AppConfig, 'importsDir'>, uuid: string, name: string): T {
  const file = sessionFile(config, uuid, name);
  if (!fs.existsSync(file)) {
    throw new AppError(410, 'IMPORT_FILES_GONE', 'Tệp của phiên nhập đã được dọn, vui lòng kiểm tra lại');
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

export const readSessionRows = (config: Pick<AppConfig, 'importsDir'>, uuid: string) =>
  readJson<Pick<ParsedSheet, 'columns' | 'rows'>>(config, uuid, 'rows.json');

export const readSessionResult = <T = unknown>(config: Pick<AppConfig, 'importsDir'>, uuid: string): T =>
  readJson<T>(config, uuid, 'result.json');

export function writeSessionResult(config: Pick<AppConfig, 'importsDir'>, uuid: string, result: unknown): void {
  fs.writeFileSync(sessionFile(config, uuid, 'result.json'), JSON.stringify(result));
}

export const sessionSourcePath = (config: Pick<AppConfig, 'importsDir'>, uuid: string): string =>
  sessionFile(config, uuid, 'source.xlsx');
