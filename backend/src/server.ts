import { createApp } from './app';
import { runQtctConversion } from './conversions/qtct-chuc-vu';
import { ConfigError, loadConfigFromProcess } from './config';
import { closeDb, openDb } from './db/connection';
import { migrateWithBackup } from './db/migrate-safely';
import { scheduleDailyBackup } from './lib/backup-cron';
import { cleanupTemporaryFiles } from './lib/files';
import { recoverInterruptedImports } from './lib/import-safety';
import { initWriteGate } from './lib/restore-marker';
import { runWhenGateOpen } from './lib/write-gate';
import { createLogger } from './logger';
import { purgeExpiredSessions } from './middleware/session';

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfigFromProcess();
  } catch (err) {
    if (err instanceof ConfigError) {
      process.stderr.write(`${err.message}\nHãy đặt biến trong tệp .env (xem backend/.env.example).\n`);
      process.exit(1);
    }
    throw err;
  }

  const logger = createLogger(config);
  openDb(config.dbPath);
  const applied = await migrateWithBackup(config, logger).catch((err: unknown) => {
    logger.error({ err }, 'Migration thất bại và đã ROLLBACK, CSDL giữ nguyên. Nếu cần, chạy restore.cmd với bản sao lưu "premigrate" mới nhất trong thư mục sao lưu');
    throw err;
  });
  if (applied.length > 0) logger.info({ applied }, 'Đã chạy migration');

  // Chuyển đổi dữ liệu một lần (sau khi đã sao lưu + migrate); lỗi chỉ ghi log/trạng thái FAILED, dịch vụ vẫn chạy.
  await runQtctConversion(logger);

  // Trước khi lắng nghe HTTP: dựng lại cổng ghi và xử lý phiên nhập bị dừng đột ngột (PLAN 5.9.4).
  initWriteGate(config);
  await recoverInterruptedImports(config, logger);

  purgeExpiredSessions();
  const purgeTimer = setInterval(purgeExpiredSessions, 60 * 60 * 1000);
  purgeTimer.unref();

  const runCleanup = (): void => {
    // Hoãn khi cổng ghi đóng (đang nhập/khôi phục) và chạy lại ngay khi cổng mở.
    runWhenGateOpen(() =>
      cleanupTemporaryFiles(config).then(
        (result) => {
          if (result.orphanFiles + result.importDirs > 0) logger.info(result, 'Đã dọn tệp tạm');
        },
        (err) => logger.error({ err }, 'Dọn tệp tạm thất bại'),
      ),
    );
  };
  runCleanup();
  const cleanupTimer = setInterval(runCleanup, 60 * 60 * 1000);
  cleanupTimer.unref();

  const backupTask = scheduleDailyBackup(config, logger);

  const app = createApp({ config, logger });
  const server = app.listen(config.port, config.host, () => {
    logger.info({ host: config.host, port: config.port }, 'HR Manager đang chạy');
    process.stdout.write(`HR Manager đang chạy tại http://${config.host}:${config.port}\n`);
  });

  const shutdown = (): void => {
    void backupTask.stop();
    server.close(() => void closeDb().finally(() => process.exit(0)));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  process.stderr.write(`Không khởi động được: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
