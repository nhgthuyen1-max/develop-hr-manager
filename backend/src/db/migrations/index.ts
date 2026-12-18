import { Kysely, Migrator, MigrationProvider, Migration } from 'kysely';
import { migration001Core } from './001_core';
import { migration002Functions } from './002_functions';
import { migration003Import } from './003_import';
import { migration004ListPerformance } from './004_list_performance';
import { migration005Planning } from './005_planning';
import { migration006CertGroupsPurge } from './006_cert_groups_purge';
import { migration007CertFromFunction } from './007_cert_from_function';
import { migration008StandardGroups } from './008_standard_groups';
import { migration009DynamicCatalogs } from './009_dynamic_catalogs';
import { migration010Training } from './010_training';
import { migration011TrainingReports } from './011_training_reports';

/** Tên migration tăng dần theo thứ tự chữ cái; thêm migration mới vào cuối. */
const migrations: Record<string, Migration> = {
  '001_core': migration001Core,
  '002_functions': migration002Functions,
  '003_import': migration003Import,
  '004_list_performance': migration004ListPerformance,
  '005_planning': migration005Planning,
  '006_cert_groups_purge': migration006CertGroupsPurge,
  '007_cert_from_function': migration007CertFromFunction,
  '008_standard_groups': migration008StandardGroups,
  '009_dynamic_catalogs': migration009DynamicCatalogs,
  '010_training': migration010Training,
  '011_training_reports': migration011TrainingReports,
};

const provider: MigrationProvider = {
  async getMigrations() {
    return migrations;
  },
};

/** Chạy mọi migration chưa áp dụng; gọi nhiều lần không lỗi. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- migration chạy trên lược đồ chưa có kiểu
export async function migrateToLatest(db: Kysely<any>): Promise<string[]> {
  const migrator = new Migrator({ db, provider });
  const { error, results } = await migrator.migrateToLatest();
  if (error) throw error;
  return (results ?? []).filter((r) => r.status === 'Success').map((r) => r.migrationName);
}

/** Có ít nhất một migration đã chạy VÀ còn migration chờ — tức là sắp đổi cấu trúc một DB đang có dữ liệu. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- migration chạy trên lược đồ chưa có kiểu
export async function hasPendingMigrationsOnExistingDb(db: Kysely<any>): Promise<boolean> {
  const all = await new Migrator({ db, provider }).getMigrations();
  return all.some((m) => m.executedAt !== undefined) && all.some((m) => m.executedAt === undefined);
}
