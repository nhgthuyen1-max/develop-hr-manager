import { createApp } from './app';
import { ConfigError, loadConfigFromProcess } from './config';
import { closeDb, openDb } from './db/connection';
import { migrateToLatest } from './db/migrations';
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
  const db = openDb(config.dbPath);
  const applied = await migrateToLatest(db);
  if (applied.length > 0) logger.info({ applied }, 'Đã chạy migration');

  purgeExpiredSessions();
  const purgeTimer = setInterval(purgeExpiredSessions, 60 * 60 * 1000);
  purgeTimer.unref();

  const app = createApp({ config, logger });
  const server = app.listen(config.port, config.host, () => {
    logger.info({ host: config.host, port: config.port }, 'HR Manager đang chạy');
    process.stdout.write(`HR Manager đang chạy tại http://${config.host}:${config.port}\n`);
  });

  const shutdown = (): void => {
    server.close(() => void closeDb().finally(() => process.exit(0)));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  process.stderr.write(`Không khởi động được: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
