import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { AppConfig } from '../config';
import { getSqlite, reopenDb } from '../db/connection';
import { computeFingerprint, Fingerprint, fingerprintsEqual } from './fingerprint';
import { enterRestoring, getGate, leaveRestoring } from './write-gate';

/** Khôi phục vật lý thất bại; `failedDbPath` là tệp DB cũ đã đổi tên (nếu bước đổi tên đã xảy ra). */
export class RestoreError extends Error {
  constructor(
    message: string,
    public readonly failedDbPath: string,
  ) {
    super(message);
    this.name = 'RestoreError';
  }
}

export interface RestoreOptions {
  /** Chỉ dùng trong test: ném lỗi sau khi đã chép bản sao lưu và mở lại (giả lập hỏng ở bước kiểm tra). */
  failAfterReopen?: boolean;
}

const removeSidecars = (dbPath: string): void => {
  for (const suffix of ['-wal', '-shm']) fs.rmSync(`${dbPath}${suffix}`, { force: true });
};

/**
 * Khôi phục vật lý (PLAN 5.9.4 bước 7): cổng `RESTORING` → đóng kết nối → đổi tên `hr.db` thành
 * `hr.db.failed-import-<uuid>`, xóa `-wal`/`-shm` → chép bản sao lưu thành `hr.db` → mở lại + PRAGMA →
 * `integrity_check` = ok và (nếu có) dấu vân tay khớp. Thành công trả cổng về trạng thái trước đó
 * (người gọi nhả khóa). Lỗi → ném `RestoreError`, cổng vẫn `RESTORING` để người gọi chuyển `RESTORE_FAILED`.
 */
export async function restoreFromBackup(
  config: Pick<AppConfig, 'dbPath'>,
  backupPath: string,
  expected: Fingerprint | null,
  options: RestoreOptions = {},
): Promise<{ failedDbPath: string }> {
  const previous = { ...getGate() };
  const failedDbPath = `${config.dbPath}.failed-import-${randomUUID()}`;
  enterRestoring();
  try {
    if (!fs.existsSync(backupPath)) throw new Error(`Không tìm thấy bản sao lưu: ${backupPath}`);
    await reopenDb(() => {
      fs.renameSync(config.dbPath, failedDbPath);
      removeSidecars(config.dbPath);
      removeSidecars(failedDbPath);
      try {
        fs.copyFileSync(backupPath, config.dbPath);
      } catch (error) {
        // Chép dở: trả tệp cũ về chỗ cũ để vẫn còn một DB mở được.
        fs.rmSync(config.dbPath, { force: true });
        fs.renameSync(failedDbPath, config.dbPath);
        throw error;
      }
    });
    if (options.failAfterReopen) throw new Error('Giả lập lỗi kiểm tra sau khôi phục');
    if (getSqlite().pragma('integrity_check', { simple: true }) !== 'ok') {
      throw new Error('integrity_check của CSDL sau khôi phục không đạt');
    }
    if (expected && !fingerprintsEqual(computeFingerprint(), expected)) {
      throw new Error('Dấu vân tay dữ liệu sau khôi phục không khớp bản sao lưu');
    }
  } catch (error) {
    throw new RestoreError(error instanceof Error ? error.message : String(error), failedDbPath);
  }
  leaveRestoring(previous);
  return { failedDbPath };
}
