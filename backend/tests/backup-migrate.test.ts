import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Migrator } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb, openDb } from '../src/db/connection';
import { migrateWithBackup } from '../src/db/migrate-safely';
import { migration001Core } from '../src/db/migrations/001_core';
import { migration002Functions } from '../src/db/migrations/002_functions';
import { parseConfig } from '../src/config';
import { TEST_SESSION_SECRET } from './helpers';

let tmpDir: string;
let config: ReturnType<typeof parseConfig>;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-migrate-'));
  config = parseConfig({ SESSION_SECRET: TEST_SESSION_SECRET, DATA_DIR: tmpDir, LOG_LEVEL: 'silent' });
  openDb(config.dbPath);
});
afterEach(async () => {
  await closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const backupFiles = () => (fs.existsSync(config.backupsDir) ? fs.readdirSync(config.backupsDir).filter((n) => n.endsWith('.db')) : []);

describe('B19 tự sao lưu trước migration', () => {
  it('DB mới: migrate hết, không sao lưu', async () => {
    const applied = await migrateWithBackup(config);
    expect(applied).toEqual(['001_core', '002_functions', '003_import', '004_list_performance', '005_planning', '006_cert_groups_purge', '007_cert_from_function', '008_standard_groups', '009_dynamic_catalogs', '010_training', '011_training_reports']);
    expect(backupFiles()).toEqual([]);
  });

  it('DB đã mới nhất: không sao lưu', async () => {
    await migrateWithBackup(config);
    expect(await migrateWithBackup(config)).toEqual([]);
    expect(backupFiles()).toEqual([]);
  });

  it('DB có dữ liệu và còn migration chờ: sao lưu (nhãn premigrate) rồi mới migrate; bản sao lưu là DB phiên bản cũ', async () => {
    const partial = new Migrator({
      db: getDb() as never,
      provider: { getMigrations: async () => ({ '001_core': migration001Core, '002_functions': migration002Functions }) },
    });
    expect((await partial.migrateToLatest()).error).toBeUndefined();
    await getDb().insertInto('units').values({ code: 'DV', name: 'Đơn vị cũ' }).execute();

    const applied = await migrateWithBackup(config);
    expect(applied).toEqual(['003_import', '004_list_performance', '005_planning', '006_cert_groups_purge', '007_cert_from_function', '008_standard_groups', '009_dynamic_catalogs', '010_training', '011_training_reports']);
    const files = backupFiles();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/-manual-premigrate\.db$/);

    const { default: BetterSqlite3 } = await import('better-sqlite3');
    const old = new BetterSqlite3(path.join(config.backupsDir, files[0]), { readonly: true });
    const tables = (old.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((t) => t.name);
    expect(tables).not.toContain('import_jobs');
    expect((old.prepare('SELECT COUNT(*) AS n FROM units').get() as { n: number }).n).toBe(1);
    old.close();
  });
});
