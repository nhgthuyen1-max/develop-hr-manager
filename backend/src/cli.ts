import { ConfigError, loadConfigFromProcess } from './config';
import { closeDb, openDb } from './db/connection';
import { migrateWithBackup } from './db/migrate-safely';
import { backup } from './lib/backup';
import { auditBackup } from './modules/system/backup-service';
import { isSeedMode, runSeed, SeedMode } from './db/seed';

const USAGE = 'Cách dùng: node dist/cli.js <backup|migrate|seed [demo|large]>\n';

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

async function main(command: string | undefined, argument: string | undefined): Promise<number> {
  if (command !== 'backup' && command !== 'migrate' && command !== 'seed') {
    process.stderr.write(USAGE);
    return 2;
  }
  if (command === 'seed' && argument !== undefined && !isSeedMode(argument)) {
    process.stderr.write(USAGE);
    return 2;
  }
  const config = loadConfigFromProcess();
  openDb(config.dbPath);
  try {
    if (command === 'migrate') await runMigrate(config);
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
