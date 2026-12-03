import type { Logger } from 'pino';
import type { AppConfig } from '../config';
import { backup } from '../lib/backup';
import { getDb } from './connection';
import { hasPendingMigrationsOnExistingDb, migrateToLatest } from './migrations';

/**
 * Chạy migration; nếu sắp đổi cấu trúc một DB đã có dữ liệu thì sao lưu DB trước (PLAN 5.8).
 * DB mới tinh không cần sao lưu. Sao lưu lỗi → ném lỗi, không migrate.
 */
export async function migrateWithBackup(
  config: Pick<AppConfig, 'backupsDir' | 'uploadsDir' | 'backupKeep'>,
  logger?: Logger,
): Promise<string[]> {
  const db = getDb();
  if (await hasPendingMigrationsOnExistingDb(db)) {
    const result = await backup(config, { kind: 'MANUAL', label: 'premigrate', includeUploads: false });
    logger?.info({ backup: result.id }, 'Đã sao lưu DB trước khi migrate');
  }
  return migrateToLatest(db);
}
