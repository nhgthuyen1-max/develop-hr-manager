import fs from 'node:fs';
import path from 'node:path';
import type { AppConfig } from '../config';
import { getSqlite } from '../db/connection';
import { enterRestoreFailed, resetGate } from './write-gate';

/** Nội dung `DATA_DIR\RESTORE_REQUIRED.json`: dấu hiệu khôi phục thất bại, còn tới khi IT khôi phục thủ công. */
export interface RestoreMarker {
  jobId: string;
  backupPath: string;
  failedDbPath: string;
  at: string;
}

export const RESTORE_MARKER_FILE = 'RESTORE_REQUIRED.json';

const markerPath = (config: Pick<AppConfig, 'dataDir'>): string => path.join(config.dataDir, RESTORE_MARKER_FILE);

export function writeRestoreMarker(config: Pick<AppConfig, 'dataDir'>, marker: RestoreMarker): void {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(markerPath(config), JSON.stringify(marker, null, 2));
}

export function readRestoreMarker(config: Pick<AppConfig, 'dataDir'>): RestoreMarker | null {
  const file = markerPath(config);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as RestoreMarker;
  } catch {
    // Tệp có nhưng hỏng vẫn phải chặn hệ thống: coi như chưa biết bản sao lưu nào.
    return { jobId: '', backupPath: '', failedDbPath: '', at: new Date(0).toISOString() };
  }
}

/** Tên tệp sao lưu không được xoay vòng xóa: bản tham chiếu bởi `RESTORE_REQUIRED.json` hoặc phiên `RESTORE_FAILED`. */
export function protectedBackupNames(config: Pick<AppConfig, 'dataDir'>): Set<string> {
  const names = new Set<string>();
  const marker = readRestoreMarker(config);
  if (marker?.backupPath) names.add(path.basename(marker.backupPath));
  try {
    const rows = getSqlite()
      .prepare("SELECT backup_id FROM import_jobs WHERE status = 'RESTORE_FAILED' AND backup_id IS NOT NULL")
      .all() as { backup_id: string }[];
    for (const row of rows) names.add(row.backup_id);
  } catch {
    // DB đang đóng/chưa migrate: chỉ dựa vào tệp đánh dấu.
  }
  return names;
}

/** Khởi tạo cổng ghi lúc khởi động: có tệp đánh dấu → `RESTORE_FAILED` cho tới khi IT khôi phục và xóa tệp. */
export function initWriteGate(config: Pick<AppConfig, 'dataDir'>): void {
  resetGate();
  const marker = readRestoreMarker(config);
  if (marker) enterRestoreFailed({ importJobId: marker.jobId || undefined, backupPath: marker.backupPath || undefined });
}
