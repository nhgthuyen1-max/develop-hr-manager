import { Kysely, Migrator, MigrationProvider, Migration } from 'kysely';
import { migration001Core } from './001_core';
import { migration002Functions } from './002_functions';

/** Tên migration tăng dần theo thứ tự chữ cái; thêm migration mới vào cuối. */
const migrations: Record<string, Migration> = {
  '001_core': migration001Core,
  '002_functions': migration002Functions,
};

const provider: MigrationProvider = {
  async getMigrations() {
    return migrations;
  },
};

/** Chạy mọi migration chưa áp dụng; gọi nhiều lần không lỗi. */
export async function migrateToLatest(db: Kysely<any>): Promise<string[]> {
  const migrator = new Migrator({ db, provider });
  const { error, results } = await migrator.migrateToLatest();
  if (error) throw error;
  return (results ?? []).filter((r) => r.status === 'Success').map((r) => r.migrationName);
}
