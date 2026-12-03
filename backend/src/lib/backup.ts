import fs from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type { AppConfig } from '../config';
import { getSqlite } from '../db/connection';
import { protectedBackupNames } from './restore-marker';

export type BackupKind = 'DAILY' | 'MANUAL' | 'PRE_IMPORT';

export interface BackupOptions {
  kind: BackupKind;
  /** Thư mục đích; mặc định `backups\` (DAILY/MANUAL) hoặc `backups\pre-import\` (PRE_IMPORT). */
  dir?: string;
  /** Sao chép tệp mới trong `uploads\` sang `backups\uploads\` (mặc định: true, trừ PRE_IMPORT). */
  includeUploads?: boolean;
  /** Nhãn thêm vào tên tệp (chữ thường/số), vd `premigrate`. */
  label?: string;
  /** Phiên nhập sinh ra bản sao lưu này (PRE_IMPORT) — ghi vào tên tệp. */
  importJobId?: number;
  /** Số bản giữ lại cho loại này; mặc định `BACKUP_KEEP` (PRE_IMPORT: `IMPORT_BACKUP_KEEP`, mặc định 10). */
  keep?: number;
  /** Tên tệp không được xoay vòng xóa (vd bản đang được phiên `RESTORE_FAILED` tham chiếu). */
  protectedNames?: ReadonlySet<string>;
  /** Thời điểm đặt tên (test). */
  now?: Date;
}

export interface BackupResult {
  id: string;
  path: string;
  sizeBytes: number;
  durationMs: number;
}

export interface BackupInfo {
  name: string;
  kind: BackupKind;
  sizeBytes: number;
  createdAt: string;
  importJobId: number | null;
}

export type BackupConfig = Pick<AppConfig, 'backupsDir' | 'uploadsDir' | 'backupKeep' | 'dataDir'> &
  Partial<Pick<AppConfig, 'importBackupKeep'>>;

export const PRE_IMPORT_SUBDIR = 'pre-import';
export const DEFAULT_PRE_IMPORT_KEEP = 10;
/** Tên tệp sao lưu hợp lệ: chữ, số, gạch ngang, đuôi `.db` (chặn `..`, dấu đường dẫn). */
const BACKUP_NAME = /^hr-[A-Za-z0-9-]+\.db$/;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

const KIND_TAG: Record<BackupKind, string> = { DAILY: '', MANUAL: '-manual', PRE_IMPORT: '-preimport' };

const pad = (n: number): string => String(n).padStart(2, '0');

/** `YYYYMMDD-HHmm` (DAILY) hoặc `YYYYMMDD-HHmmss` theo giờ Việt Nam. */
function timestamp(now: Date, withSeconds: boolean): string {
  const t = new Date(now.getTime() + VN_OFFSET_MS);
  const date = `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}`;
  const time = `${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}${withSeconds ? pad(t.getUTCSeconds()) : ''}`;
  return `${date}-${time}`;
}

export function kindOfBackupName(name: string): BackupKind {
  if (name.includes('-preimport')) return 'PRE_IMPORT';
  if (name.includes('-manual')) return 'MANUAL';
  return 'DAILY';
}

const importJobIdOfName = (name: string): number | null => {
  const match = /-job(\d+)/.exec(name);
  return match ? Number(match[1]) : null;
};

export function backupDirFor(config: Pick<AppConfig, 'backupsDir'>, kind: BackupKind): string {
  return kind === 'PRE_IMPORT' ? path.join(config.backupsDir, PRE_IMPORT_SUBDIR) : config.backupsDir;
}

function uniqueTarget(dir: string, base: string): string {
  let candidate = path.join(dir, `${base}.db`);
  for (let n = 2; fs.existsSync(candidate); n += 1) candidate = path.join(dir, `${base}-${n}.db`);
  return candidate;
}

/** Sao chép tệp mới trong `uploads\` sang `backups\uploads\` (chỉ thêm, không ghi đè, không xóa). */
function copyNewUploads(config: Pick<AppConfig, 'backupsDir' | 'uploadsDir'>): void {
  if (!fs.existsSync(config.uploadsDir)) return;
  fs.cpSync(config.uploadsDir, path.join(config.backupsDir, 'uploads'), { recursive: true, force: false, errorOnExist: false });
}

/** Xoay vòng: giữ `keep` bản mới nhất của đúng loại trong `dir`, trừ tên được bảo vệ. */
export function rotateBackups(dir: string, kind: BackupKind, keep: number, protectedNames: ReadonlySet<string> = new Set()): string[] {
  if (!fs.existsSync(dir)) return [];
  const files = fs
    .readdirSync(dir)
    .filter((name) => BACKUP_NAME.test(name) && kindOfBackupName(name) === kind)
    .map((name) => ({ name, mtime: fs.statSync(path.join(dir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime || b.name.localeCompare(a.name));
  const removed: string[] = [];
  for (const file of files.slice(keep)) {
    if (protectedNames.has(file.name)) continue;
    fs.rmSync(path.join(dir, file.name), { force: true });
    removed.push(file.name);
  }
  return removed;
}

// Mọi lượt sao lưu chạy lần lượt: tránh trùng tên và tranh I/O khi cron/API/nhập gọi cùng lúc.
let queue: Promise<unknown> = Promise.resolve();

async function runBackup(config: BackupConfig, options: BackupOptions): Promise<BackupResult> {
  const startedAt = Date.now();
  const dir = options.dir ?? backupDirFor(config, options.kind);
  fs.mkdirSync(dir, { recursive: true });
  const jobTag = options.importJobId === undefined ? '' : `-job${options.importJobId}`;
  const labelTag = options.label ? `-${options.label.replace(/[^a-z0-9]/g, '')}` : '';
  const stamp = timestamp(options.now ?? new Date(), options.kind !== 'DAILY');
  const target = uniqueTarget(dir, `hr-${stamp}${KIND_TAG[options.kind]}${labelTag}${jobTag}`);
  const partial = `${target}.partial`;
  try {
    await getSqlite().backup(partial); // online backup API: không dừng dịch vụ, đọc nhất quán khi đang có ghi
    fs.renameSync(partial, target);
  } catch (error) {
    fs.rmSync(partial, { force: true });
    throw error;
  }
  if (options.includeUploads ?? options.kind !== 'PRE_IMPORT') {
    copyNewUploads({ backupsDir: options.dir ?? config.backupsDir, uploadsDir: config.uploadsDir });
  }
  const keep = options.keep ?? (options.kind === 'PRE_IMPORT' ? (config.importBackupKeep ?? DEFAULT_PRE_IMPORT_KEEP) : config.backupKeep);
  rotateBackups(dir, options.kind, keep, new Set([...(options.protectedNames ?? []), ...protectedBackupNames(config)]));
  return { id: path.basename(target), path: target, sizeBytes: fs.statSync(target).size, durationMs: Date.now() - startedAt };
}

/** Tạo bản sao lưu DB (và tùy chọn tệp tải lên). Lỗi được ném nguyên để người gọi quyết định. */
export function backup(config: BackupConfig, options: BackupOptions): Promise<BackupResult> {
  const result = queue.then(() => runBackup(config, options));
  queue = result.catch(() => undefined);
  return result;
}

/** Mở bản sao chỉ đọc và chạy `PRAGMA quick_check`/`integrity_check`; true khi kết quả là `ok`. */
export function verifyBackup(filePath: string, check: 'quick_check' | 'integrity_check' = 'quick_check'): boolean {
  const copy = new BetterSqlite3(filePath, { readonly: true, fileMustExist: true });
  try {
    return copy.pragma(check, { simple: true }) === 'ok';
  } finally {
    copy.close();
  }
}

/** Danh sách bản sao lưu (mới nhất trước), có thể lọc theo loại. */
export function listBackups(config: Pick<AppConfig, 'backupsDir'>, kind?: BackupKind): BackupInfo[] {
  const dirs = [config.backupsDir, path.join(config.backupsDir, PRE_IMPORT_SUBDIR)];
  const items: BackupInfo[] = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!BACKUP_NAME.test(name)) continue;
      const stat = fs.statSync(path.join(dir, name));
      if (!stat.isFile()) continue;
      const itemKind = kindOfBackupName(name);
      if (kind && itemKind !== kind) continue;
      items.push({ name, kind: itemKind, sizeBytes: stat.size, createdAt: stat.mtime.toISOString(), importJobId: importJobIdOfName(name) });
    }
  }
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name));
}

export const isValidBackupName = (name: string): boolean => BACKUP_NAME.test(name);

/** Đường dẫn tệp sao lưu theo tên; undefined nếu không có. Người gọi đã kiểm tên bằng `isValidBackupName`. */
export function findBackupPath(config: Pick<AppConfig, 'backupsDir'>, name: string): string | undefined {
  if (!isValidBackupName(name)) return undefined;
  return [config.backupsDir, path.join(config.backupsDir, PRE_IMPORT_SUBDIR)]
    .map((dir) => path.join(dir, name))
    .find((candidate) => fs.existsSync(candidate));
}
