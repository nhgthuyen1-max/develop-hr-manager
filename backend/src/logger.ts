import fs from 'node:fs';
import path from 'node:path';
import pino, { Logger } from 'pino';
import type { AppConfig } from './config';

/** Log JSON ra DATA_DIR/logs/app.log (tạo thư mục nếu chưa có). */
export function createLogger(config: Pick<AppConfig, 'logsDir' | 'logLevel'>): Logger {
  if (config.logLevel === 'silent') return pino({ level: 'silent' });
  fs.mkdirSync(config.logsDir, { recursive: true });
  const destination = pino.destination({ dest: path.join(config.logsDir, 'app.log'), sync: true });
  return pino({ level: config.logLevel }, destination);
}
