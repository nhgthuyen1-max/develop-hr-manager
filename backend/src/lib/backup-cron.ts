import cron, { ScheduledTask } from 'node-cron';
import type { Logger } from 'pino';
import type { AppConfig } from '../config';
import { auditBackup } from '../modules/system/backup-service';
import { backup, BackupConfig } from './backup';
import { runWhenGateOpen } from './write-gate';

const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** `HH:mm` → biểu thức cron `m H * * *`. */
export function cronExpression(time: string): string {
  const [hour, minute] = time.split(':').map(Number);
  return `${minute} ${hour} * * *`;
}

/** Một lượt sao lưu hằng ngày; lỗi chỉ được log (không làm sập tiến trình). */
export async function runDailyBackup(
  config: BackupConfig,
  logger: Logger,
): Promise<void> {
  try {
    const result = await backup(config, { kind: 'DAILY' });
    await auditBackup(null, 'DAILY', result);
    logger.info({ backup: result.id, sizeBytes: result.sizeBytes, durationMs: result.durationMs }, 'Đã sao lưu hằng ngày');
  } catch (err) {
    logger.error({ err }, 'Sao lưu hằng ngày thất bại');
  }
}

/** Đặt lịch sao lưu hằng ngày theo `BACKUP_TIME` (giờ Việt Nam); hoãn tới khi cổng ghi OPEN. */
export function scheduleDailyBackup(config: AppConfig, logger: Logger): ScheduledTask {
  return cron.schedule(cronExpression(config.backupTime), () => runWhenGateOpen(() => runDailyBackup(config, logger)), {
    timezone: VN_TIME_ZONE,
  });
}
