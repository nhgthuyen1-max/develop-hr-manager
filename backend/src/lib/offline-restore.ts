import fs from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type { AppConfig } from '../config';
import { RESTORE_MARKER_FILE } from './restore-marker';

export interface OfflineRestoreResult {
  /** Tệp DB cũ đã đổi tên (null nếu trước đó chưa có `hr.db`). */
  previousDbPath: string | null;
  markerRemoved: boolean;
}

const SIDECARS = ['-wal', '-shm'];
/** Bảng bắt buộc để coi một tệp là CSDL của ứng dụng (tệp rỗng/CSDL lạ không có các bảng này). */
const REQUIRED_TABLES = ['users', 'employees', 'kysely_migration'];

function assertAppTables(sqlite: BetterSqlite3.Database): void {
  const rows = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
  const present = new Set(rows.map((row) => row.name));
  const missing = REQUIRED_TABLES.filter((table) => !present.has(table));
  if (missing.length > 0) throw new Error(`Không phải CSDL của ứng dụng, thiếu bảng: ${missing.join(', ')}`);
}

/**
 * `PRAGMA integrity_check` trên một tệp DB (mở chỉ đọc), rồi kiểm các bảng bắt buộc; ném lỗi nếu tệp rỗng (0 byte),
 * không mở được, không đạt hoặc không phải CSDL của ứng dụng.
 */
export function assertIntegrity(dbFile: string): void {
  if (fs.statSync(dbFile).size === 0) throw new Error('Tệp CSDL rỗng (0 byte)');
  const sqlite = new BetterSqlite3(dbFile, { readonly: true, fileMustExist: true });
  try {
    const rows = sqlite.pragma('integrity_check') as { integrity_check: string }[];
    const problems = rows.map((row) => row.integrity_check).filter((line) => line !== 'ok');
    if (rows.length === 0 || problems.length > 0) {
      throw new Error(`integrity_check không đạt: ${problems.slice(0, 3).join('; ') || 'không có kết quả'}`);
    }
    assertAppTables(sqlite);
  } finally {
    sqlite.close();
  }
}

const removeSidecars = (dbFile: string): void => {
  for (const suffix of SIDECARS) fs.rmSync(`${dbFile}${suffix}`, { force: true });
};

function freeName(base: string): string {
  if (!fs.existsSync(base)) return base;
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  let candidate = `${base}-${stamp}`;
  for (let i = 2; fs.existsSync(candidate); i += 1) candidate = `${base}-${stamp}-${i}`;
  return candidate;
}

/**
 * Khôi phục khi dịch vụ đã dừng (restore.cmd; PLAN 5.8): kiểm tra `integrity_check` bản sao lưu TRƯỚC khi đụng vào
 * `hr.db` → đổi tên `hr.db` và `-wal`/`-shm` thành `hr.db.before-restore[-wal/-shm]` (đã có thì thêm hậu tố thời
 * gian, không ghi đè; lỗi ở bước đổi tên cũng được hoàn tác) → chép bản sao lưu → `integrity_check` lại; lỗi thì trả `hr.db` cũ về chỗ cũ. Chỉ sau khi thành công
 * mới xóa `RESTORE_REQUIRED.json`. Chạy lại với cùng tệp vẫn thành công (idempotent).
 */
export function restoreOffline(config: Pick<AppConfig, 'dbPath' | 'dataDir'>, backupFile: string): OfflineRestoreResult {
  const source = path.resolve(backupFile);
  if (!fs.existsSync(source) || !fs.statSync(source).isFile()) throw new Error(`Không tìm thấy tệp sao lưu: ${source}`);
  if (path.resolve(config.dbPath) === source) throw new Error('Tệp sao lưu trùng với CSDL đang dùng');
  assertIntegrity(source);

  const previousDbPath = fs.existsSync(config.dbPath) ? freeName(`${config.dbPath}.before-restore`) : null;
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  const undo = (): void => {
    // Đổi tên hr.db chưa xảy ra (previousDbPath chưa có) thì hr.db hiện tại còn nguyên, không được xóa.
    if (previousDbPath && !fs.existsSync(previousDbPath)) return;
    fs.rmSync(config.dbPath, { force: true });
    removeSidecars(config.dbPath);
    if (!previousDbPath) return;
    fs.renameSync(previousDbPath, config.dbPath);
    for (const suffix of SIDECARS) {
      if (fs.existsSync(`${previousDbPath}${suffix}`)) fs.renameSync(`${previousDbPath}${suffix}`, `${config.dbPath}${suffix}`);
    }
  };
  try {
    if (previousDbPath) {
      fs.renameSync(config.dbPath, previousDbPath);
      for (const suffix of SIDECARS) {
        if (fs.existsSync(`${config.dbPath}${suffix}`)) fs.renameSync(`${config.dbPath}${suffix}`, `${previousDbPath}${suffix}`);
      }
    }
    fs.copyFileSync(source, config.dbPath);
    assertIntegrity(config.dbPath);
  } catch (error) {
    undo();
    throw error;
  }

  const markerFile = path.join(config.dataDir, RESTORE_MARKER_FILE);
  const markerRemoved = fs.existsSync(markerFile);
  fs.rmSync(markerFile, { force: true });
  return { previousDbPath, markerRemoved };
}
