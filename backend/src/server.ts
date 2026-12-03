import { createApp } from './app';
import { ConfigError, loadConfigFromProcess } from './config';
import { createLogger } from './logger';

function main(): void {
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
  const app = createApp({ config, logger });
  app.listen(config.port, config.host, () => {
    logger.info({ host: config.host, port: config.port }, 'HR Manager đang chạy');
    process.stdout.write(`HR Manager đang chạy tại http://${config.host}:${config.port}\n`);
  });
}

main();
