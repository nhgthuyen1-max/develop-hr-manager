import { ConfigError, loadConfigFromProcess } from './config';
import { closeDb, openDb } from './db/connection';
import { migrateWithBackup } from './db/migrate-safely';
import { formatUnifyReport } from './conversions/catalog-unify';
import { dryRunCatalogUnify } from './conversions/catalog-unify-dry-run';
import { formatTrainingReport } from './conversions/training-from-records';
import { dryRunTrainingConversion } from './conversions/training-from-records-dry-run';
import { dryRunQtctConversion, formatConversionReport } from './conversions/qtct-chuc-vu';
import { backup } from './lib/backup';
import { restoreOffline } from './lib/offline-restore';
import { auditBackup } from './modules/system/backup-service';
import { isSeedMode, runSeed, SeedMode } from './db/seed';

const USAGE = 'Cách dùng: node dist/cli.js <backup|migrate|seed [demo|large]|restore <tệp.db>|convert-qtct --dry-run|convert-catalogs --dry-run|convert-training --dry-run>\n';

async function runBackup(config: ReturnType<typeof loadConfigFromProcess>): Promise<void> {
  const result = await backup(config, { kind: 'MANUAL' });
  try {
    await auditBackup(null, 'MANUAL', result);
  } catch {
    process.stderr.write('Cảnh báo: đã sao lưu nhưng chưa ghi được nhật ký (CSDL chưa được migrate?).\n');
  }
  process.stdout.write(`Đã sao lưu: ${result.path} (${result.sizeBytes} byte, ${result.durationMs} ms)\n`);
}

async function runMigrate(config: ReturnType<typeof loadConfigFromProcess>): Promise<void> {
  const applied = await migrateWithBackup(config);
  process.stdout.write(applied.length > 0 ? `Đã chạy migration: ${applied.join(', ')}\n` : 'CSDL đã ở phiên bản mới nhất.\n');
}

async function runSeedCommand(config: ReturnType<typeof loadConfigFromProcess>, mode: SeedMode): Promise<void> {
  for (const line of await runSeed(config, mode)) process.stdout.write(`${line}\n`);
}

/** Báo cáo trước khi nâng cấp: không ghi gì vào CSDL (chỉ dùng được khi DB đã có migration 005). */
async function runConvertQtctDryRun(): Promise<void> {
  for (const line of formatConversionReport(await dryRunQtctConversion())) process.stdout.write(`${line}\n`);
}

/** Báo cáo trước khi nâng cấp lên danh mục thống nhất: chạy thử trên bản sao trong bộ nhớ, không ghi vào CSDL thật. */
async function runConvertCatalogsDryRun(): Promise<void> {
  for (const line of formatUnifyReport(await dryRunCatalogUnify())) process.stdout.write(`${line}\n`);
}

/** Báo cáo trước khi nâng cấp lên phân hệ Đào tạo, bồi dưỡng: chạy thử trên bản sao tạm, không ghi vào CSDL thật. */
async function runConvertTrainingDryRun(): Promise<void> {
  for (const line of formatTrainingReport(await dryRunTrainingConversion())) process.stdout.write(`${line}\n`);
}

/** Khôi phục khi dịch vụ đã dừng: không mở kết nối CSDL của ứng dụng (restore.cmd gọi lệnh này). */
function runRestore(config: ReturnType<typeof loadConfigFromProcess>, backupFile: string): void {
  const result = restoreOffline(config, backupFile);
  if (result.previousDbPath) process.stdout.write(`CSDL cũ được giữ tại: ${result.previousDbPath}\n`);
  process.stdout.write(`integrity_check = ok. Đã khôi phục từ: ${backupFile}\n`);
  if (result.markerRemoved) process.stdout.write('Đã xóa RESTORE_REQUIRED.json.\n');
}

async function main(command: string | undefined, argument: string | undefined): Promise<number> {
  if (command !== 'backup' && command !== 'migrate' && command !== 'seed' && command !== 'restore' && command !== 'convert-qtct' && command !== 'convert-catalogs' && command !== 'convert-training') {
    process.stderr.write(USAGE);
    return 2;
  }
  if (command === 'seed' && argument !== undefined && !isSeedMode(argument)) {
    process.stderr.write(USAGE);
    return 2;
  }
  if (command === 'restore' && !argument) {
    process.stderr.write(USAGE);
    return 2;
  }
  if ((command === 'convert-qtct' || command === 'convert-catalogs' || command === 'convert-training') && argument !== '--dry-run') {
    process.stderr.write(USAGE);
    return 2;
  }
  const config = loadConfigFromProcess();
  if (command === 'restore') {
    runRestore(config, argument as string);
    return 0;
  }
  openDb(config.dbPath);
  try {
    if (command === 'migrate') await runMigrate(config);
    else if (command === 'convert-qtct') await runConvertQtctDryRun();
    else if (command === 'convert-catalogs') await runConvertCatalogsDryRun();
    else if (command === 'convert-training') await runConvertTrainingDryRun();
    else if (command === 'seed') await runSeedCommand(config, (argument ?? 'base') as SeedMode);
    else await runBackup(config);
    return 0;
  } finally {
    await closeDb();
  }
}

main(process.argv[2], process.argv[3]).then(
  (code) => process.exit(code),
  (err) => {
    const message = err instanceof ConfigError ? `${err.message}\nHãy đặt biến trong tệp .env (xem backend/.env.example).` : err instanceof Error ? err.message : String(err);
    process.stderr.write(`Lỗi: ${message}\n`);
    process.exit(1);
  },
);
