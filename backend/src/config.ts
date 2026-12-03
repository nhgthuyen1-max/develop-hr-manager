import path from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

const envSchema = z.object({
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  DATA_DIR: z.string().min(1).default('./data'),
  SESSION_SECRET: z
    .string({ error: 'SESSION_SECRET là bắt buộc' })
    .min(32, 'SESSION_SECRET phải dài ít nhất 32 ký tự'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  FRONTEND_DIST: z.string().optional(),
  IMPORT_MAX_ROWS: z.coerce.number().int().positive().default(10000),
  IMPORT_MAX_MB: z.coerce.number().positive().default(10),
  BACKUP_KEEP: z.coerce.number().int().positive().default(14),
  IMPORT_BACKUP_KEEP: z.coerce.number().int().positive().default(10),
  IMPORT_BACKUP_TIMEOUT_S: z.coerce.number().positive().default(60),
  BACKUP_TIME: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'BACKUP_TIME phải có dạng HH:mm (ví dụ 02:00)')
    .default('02:00'),
});

export interface AppConfig {
  host: string;
  port: number;
  dataDir: string;
  logsDir: string;
  uploadsDir: string;
  importsDir: string;
  backupsDir: string;
  dbPath: string;
  sessionSecret: string;
  logLevel: string;
  frontendDist: string;
  importMaxRows: number;
  importMaxMb: number;
  /** Số bản sao lưu DAILY/MANUAL giữ lại (mỗi loại). */
  backupKeep: number;
  /** Số bản sao lưu trước nhập giữ lại. */
  importBackupKeep: number;
  /** Giới hạn thời gian pha sao lưu trước nhập (giây). */
  importBackupTimeoutS: number;
  /** Giờ sao lưu hằng ngày, HH:mm theo giờ Việt Nam. */
  backupTime: string;
}

export class ConfigError extends Error {}

/** Đọc cấu hình từ biến môi trường (không đọc .env — việc đó do loadConfigFromProcess). */
export function parseConfig(env: NodeJS.ProcessEnv): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `- ${i.path.join('.') || 'env'}: ${i.message}`);
    throw new ConfigError(`Cấu hình không hợp lệ:\n${lines.join('\n')}`);
  }
  const e = parsed.data;
  const dataDir = path.resolve(e.DATA_DIR);
  return {
    host: e.HOST,
    port: e.PORT,
    dataDir,
    logsDir: path.join(dataDir, 'logs'),
    uploadsDir: path.join(dataDir, 'uploads'),
    importsDir: path.join(dataDir, 'imports'),
    backupsDir: path.join(dataDir, 'backups'),
    dbPath: path.join(dataDir, 'hr.db'),
    sessionSecret: e.SESSION_SECRET,
    logLevel: e.LOG_LEVEL,
    frontendDist: path.resolve(e.FRONTEND_DIST ?? path.join(__dirname, '../../frontend/dist')),
    importMaxRows: e.IMPORT_MAX_ROWS,
    importMaxMb: e.IMPORT_MAX_MB,
    backupKeep: e.BACKUP_KEEP,
    importBackupKeep: e.IMPORT_BACKUP_KEEP,
    importBackupTimeoutS: e.IMPORT_BACKUP_TIMEOUT_S,
    backupTime: e.BACKUP_TIME,
  };
}

export function loadConfigFromProcess(): AppConfig {
  loadDotenv({ quiet: true });
  return parseConfig(process.env);
}
