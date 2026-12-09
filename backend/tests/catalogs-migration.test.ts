import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Migrator } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb, getSqlite, openDb } from '../src/db/connection';
import { migration001Core } from '../src/db/migrations/001_core';
import { migration002Functions } from '../src/db/migrations/002_functions';
import { migration003Import } from '../src/db/migrations/003_import';
import { migration004ListPerformance } from '../src/db/migrations/004_list_performance';
import { migration005Planning } from '../src/db/migrations/005_planning';
import { migration006CertGroupsPurge } from '../src/db/migrations/006_cert_groups_purge';
import { migration007CertFromFunction } from '../src/db/migrations/007_cert_from_function';
import { migration008StandardGroups } from '../src/db/migrations/008_standard_groups';
import { migration009DynamicCatalogs } from '../src/db/migrations/009_dynamic_catalogs';
import { LOOKUP_EMPLOYEE_FIELDS } from '../src/modules/lookups/columns';
import { LOOKUP_TYPES } from '../src/modules/lookups/types';

let tmpDir: string;
beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-catalogs-mig-'));
  openDb(path.join(tmpDir, 'test.db'));
});
afterEach(async () => {
  await closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

type Row = Record<string, unknown>;
const rows = <T = Row>(query: string): T[] => getSqlite().prepare(query).all() as T[];
const count = (table: string, where = '1=1'): number => (getSqlite().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;
const tableSql = (name: string): string => (getSqlite().prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name = ?").get(name) as { sql: string }).sql;

/** Dựng DB ở phiên bản 008 (trước danh mục tùy biến). */
async function migrateTo008(): Promise<void> {
  const migrator = new Migrator({
    db: getDb() as never,
    provider: {
      getMigrations: async () => ({
        '001_core': migration001Core, '002_functions': migration002Functions, '003_import': migration003Import,
        '004_list_performance': migration004ListPerformance, '005_planning': migration005Planning,
        '006_cert_groups_purge': migration006CertGroupsPurge, '007_cert_from_function': migration007CertFromFunction,
        '008_standard_groups': migration008StandardGroups,
      }),
    },
  });
  expect((await migrator.migrateToLatest()).error).toBeUndefined();
}

/** Dữ liệu cũ: hồ sơ, biểu ghi danh mục (kể cả loại lạ), chức năng + trường + giá trị lọc, phiên nhập kèm nhật ký tham chiếu. */
function insertLegacyData() {
  const sqlite = getSqlite();
  const run = (query: string, ...params: unknown[]) => Number(sqlite.prepare(query).run(...params).lastInsertRowid);
  const unit = run("INSERT INTO units (code, name) VALUES ('U', 'Đơn vị')");
  const dept = run('INSERT INTO departments (unit_id, code, name) VALUES (?, ?, ?)', unit, 'K1', 'Khoa 1');
  const employeeType = run("INSERT INTO lookup_items (type, code, name) VALUES ('EMPLOYEE_TYPE', 'VC', 'Viên chức')");
  const title = run("INSERT INTO lookup_items (type, code, name) VALUES ('PROFESSIONAL_TITLE', 'BS', 'Bác sĩ')");
  const hidden = run("INSERT INTO lookup_items (type, code, name, is_active, deleted_at) VALUES ('PROFESSIONAL_TITLE', 'CU', 'Đặt cũ', 0, '2025-01-01T00:00:00.000Z')");
  const strange = run("INSERT INTO lookup_items (type, code, name) VALUES ('LOAI_LA', 'L1', 'Loại lạ')");
  const employee = run(
    `INSERT INTO employees (full_name, staff_code, gender, date_of_birth, unit_id, department_id, employee_type_id, professional_title_id, search_text)
     VALUES ('A', 'A1', 'MALE', '1990-01-01', ?, ?, ?, ?, 'a')`, unit, dept, employeeType, title);
  const fn = run("INSERT INTO functions (code, name) VALUES ('hs', 'Hồ sơ phụ')");
  const field = run("INSERT INTO function_fields (function_id, key, label, type, filterable, options) VALUES (?, 'ten', 'Tên', 'text', 1, '{}')", fn);
  const record = run("INSERT INTO function_records (function_id, employee_id, data) VALUES (?, ?, '{\"ten\":\"x\"}')", fn, employee);
  run("INSERT INTO record_filter_values (record_id, field_id, employee_id, v_text) VALUES (?, ?, ?, 'x')", record, field, employee);
  const admin = run("INSERT INTO users (username, full_name, password_hash, role) VALUES ('ad', 'Admin', 'h', 'ADMIN')");
  const job = run(
    `INSERT INTO import_jobs (uuid, user_id, target, function_id, original_name, size, status, expires_at)
     VALUES ('u-1', ?, 'FUNCTION_RECORD', ?, 'f.xlsx', 10, 'COMMITTED', '2099-01-01T00:00:00.000Z')`, admin, fn);
  run("INSERT INTO audit_logs (action, entity, entity_id, import_job_id) VALUES ('IMPORT', 'record', 1, ?)", job);
  return { employee, title, hidden, strange, field, job };
}

const snapshot = () => ({
  items: rows('SELECT id, type, code, name, sort_order, is_active, deleted_at, rank_level FROM lookup_items ORDER BY id'),
  employees: rows('SELECT id, employee_type_id, professional_title_id FROM employees ORDER BY id'),
  fields: rows('SELECT id, function_id, key, label, type, filterable, options, deleted_at FROM function_fields ORDER BY id'),
  filters: rows('SELECT * FROM record_filter_values ORDER BY id'),
  jobs: rows('SELECT id, uuid, user_id, target, function_id, status, original_name FROM import_jobs ORDER BY id'),
  audit: rows("SELECT id, import_job_id FROM audit_logs WHERE entity <> 'dataConversion' ORDER BY id"),
});

/** Chạy riêng migration 009 (các test dưới đây kiểm 009; 010 có test riêng ở training-migration.test.ts). */
async function migrateTo009(): Promise<string[]> {
  const migrator = new Migrator({
    db: getDb() as never,
    provider: {
      getMigrations: async () => ({
        '001_core': migration001Core, '002_functions': migration002Functions, '003_import': migration003Import,
        '004_list_performance': migration004ListPerformance, '005_planning': migration005Planning,
        '006_cert_groups_purge': migration006CertGroupsPurge, '007_cert_from_function': migration007CertFromFunction,
        '008_standard_groups': migration008StandardGroups, '009_dynamic_catalogs': migration009DynamicCatalogs,
      }),
    },
  });
  const { error, results } = await migrator.migrateToLatest();
  if (error) throw error;
  return (results ?? []).filter((r) => r.status === 'Success').map((r) => r.migrationName);
}

describe('DM-B01 migration 009_dynamic_catalogs', () => {
  it('DB cũ: giữ nguyên dữ liệu/id/FK, tạo 15 danh mục hệ thống + danh mục CUSTOM cho loại lạ, dựng search_text; chạy lại không lỗi', async () => {
    await migrateTo008();
    const legacy = insertLegacyData();
    const before = snapshot();

    expect(await migrateTo009()).toEqual(['009_dynamic_catalogs']);
    expect(await migrateTo009()).toEqual([]);

    const after = snapshot();
    expect(after).toEqual(before);
    expect(getSqlite().prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(count('lookup_items')).toBe(4);
    expect(after.employees).toEqual([{ id: legacy.employee, employee_type_id: expect.any(Number), professional_title_id: legacy.title }]);

    const systems = rows<{ code: string; name: string; employee_column: string; origin: string; sort_order: number }>(
      'SELECT * FROM lookup_catalogs WHERE is_system = 1 ORDER BY sort_order');
    expect(systems.map((c) => c.code)).toEqual(LOOKUP_TYPES.map((t) => t.type));
    expect(systems.map((c) => c.name)).toEqual(LOOKUP_TYPES.map((t) => t.label));
    for (const c of systems) {
      expect(c.employee_column).toBe(LOOKUP_EMPLOYEE_FIELDS[c.code as keyof typeof LOOKUP_EMPLOYEE_FIELDS].column);
      expect(c.origin).toBe('SYSTEM');
    }
    expect(rows('SELECT code, name, is_system, origin, employee_column, is_active, version FROM lookup_catalogs WHERE is_system = 0')).toEqual([
      { code: 'LOAI_LA', name: 'LOAI_LA', is_system: 0, origin: 'CUSTOM', employee_column: null, is_active: 1, version: 1 },
    ]);

    const search = rows<{ id: number; search_text: string; data: string; version: number }>('SELECT id, search_text, data, version FROM lookup_items ORDER BY id');
    expect(search.find((r) => r.id === legacy.title)).toMatchObject({ search_text: 'bs bac si', data: '{}', version: 1 });
    expect(search.find((r) => r.id === legacy.hidden)?.search_text).toBe('cu dat cu');
    expect(search.find((r) => r.id === legacy.strange)?.search_text).toBe('l1 loai la');
  });

  it('function_fields nhận lookup_attr (giữ index, FK với record_filter_values); import_jobs nhận CATALOG + catalog_id (giữ id, nhật ký, index)', async () => {
    await migrateTo008();
    const legacy = insertLegacyData();
    await migrateTo009();
    const sqlite = getSqlite();

    const fn = (rows<{ function_id: number }>(`SELECT function_id FROM function_fields WHERE id = ${legacy.field}`)[0]).function_id;
    sqlite.prepare("INSERT INTO function_fields (function_id, key, label, type, options) VALUES (?, 'hs', 'Hệ số', 'lookup_attr', '{}')").run(fn);
    expect(() => sqlite.prepare("INSERT INTO function_fields (function_id, key, label, type) VALUES (?, 'x', 'X', 'khac')").run(fn)).toThrow(/CHECK/);
    expect(() => sqlite.prepare("INSERT INTO function_fields (function_id, key, label, type) VALUES (?, 'ten', 'Trùng', 'text')").run(fn)).toThrow(/UNIQUE/);
    expect(tableSql('function_fields')).toContain("'catalog'");

    const catalog = Number(sqlite.prepare("INSERT INTO lookup_catalogs (code, name) VALUES ('DM_MOI', 'Mới')").run().lastInsertRowid);
    const admin = (rows<{ id: number }>('SELECT id FROM users')[0]).id;
    sqlite.prepare(
      `INSERT INTO import_jobs (uuid, user_id, target, catalog_id, original_name, size, expires_at) VALUES ('u-2', ?, 'CATALOG', ?, 'd.xlsx', 1, '2099-01-01')`,
    ).run(admin, catalog);
    expect(() => sqlite.prepare(
      `INSERT INTO import_jobs (uuid, user_id, target, original_name, size, expires_at) VALUES ('u-3', ?, 'KHAC', 'd.xlsx', 1, '2099-01-01')`,
    ).run(admin)).toThrow(/CHECK/);
    expect(() => sqlite.prepare(
      `INSERT INTO import_jobs (uuid, user_id, target, catalog_id, original_name, size, expires_at) VALUES ('u-4', ?, 'CATALOG', 9999, 'd.xlsx', 1, '2099-01-01')`,
    ).run(admin)).toThrow(/FOREIGN KEY/);
    expect(count('audit_logs', `import_job_id = ${legacy.job}`)).toBe(1);
    const indexes = rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='import_jobs'").map((i) => i.name);
    expect(indexes).toEqual(expect.arrayContaining(['ix_import_jobs_user_created', 'ix_import_jobs_created', 'ix_import_jobs_status']));
    expect(rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='function_fields'").map((i) => i.name)).toContain('ux_function_fields_key');
  });

  it('ràng buộc bảng mới: mã danh mục UNIQUE kể cả đã xóa, origin/type CHECK, khóa trường duy nhất trong danh mục (trừ đã xóa), bản đồ id', async () => {
    await migrateTo008();
    await migrateTo009();
    const sqlite = getSqlite();
    const insertCatalog = (code: string, extra = '') => Number(sqlite.prepare(`INSERT INTO lookup_catalogs (code, name${extra ? ', deleted_at' : ''}) VALUES (?, ?${extra ? ', ?' : ''})`).run(...[code, code, ...(extra ? [extra] : [])]).lastInsertRowid);

    const a = insertCatalog('DM_A', '2025-01-01T00:00:00.000Z');
    expect(() => insertCatalog('DM_A')).toThrow(/UNIQUE/);
    expect(() => sqlite.prepare("INSERT INTO lookup_catalogs (code, name, origin) VALUES ('DM_B', 'B', 'LA')").run()).toThrow(/CHECK/);
    expect(() => sqlite.prepare("INSERT INTO lookup_catalogs (code, name, is_system) VALUES ('DM_C', 'C', 2)").run()).toThrow(/CHECK/);

    const addField = (key: string, type = 'text', deletedAt: string | null = null) =>
      sqlite.prepare('INSERT INTO lookup_catalog_fields (catalog_id, key, label, type, deleted_at) VALUES (?, ?, ?, ?, ?)').run(a, key, key, type, deletedAt);
    addField('bac', 'number', '2025-01-01T00:00:00.000Z');
    addField('bac', 'number');
    expect(() => addField('bac')).toThrow(/UNIQUE/);
    for (const type of ['text', 'number', 'date', 'checkbox', 'lookup', 'lookup_attr']) expect(() => addField(`k_${type}`, type)).not.toThrow();
    expect(() => addField('k_file', 'file')).toThrow(/CHECK/);
    expect(() => addField('k_catalog', 'catalog')).toThrow(/CHECK/);

    const item = Number(sqlite.prepare("INSERT INTO lookup_items (type, code, name) VALUES ('DM_A', 'X', 'X')").run().lastInsertRowid);
    sqlite.prepare('INSERT INTO catalog_item_map (old_item_id, new_item_id, old_catalog_id, new_catalog_id) VALUES (1, ?, 1, ?)').run(item, a);
    expect(() => sqlite.prepare('INSERT INTO catalog_item_map (old_item_id, new_item_id, old_catalog_id, new_catalog_id) VALUES (1, ?, 1, ?)').run(item, a)).toThrow(/UNIQUE|PRIMARY/);
    expect(() => sqlite.prepare('INSERT INTO catalog_item_map (old_item_id, new_item_id, old_catalog_id, new_catalog_id) VALUES (2, 9999, 1, ?)').run(a)).toThrow(/FOREIGN KEY/);
  });

  it('DB mới (chưa có dữ liệu): vẫn có đúng 15 danh mục hệ thống, không có danh mục CUSTOM; cột mới của lookup_items có mặc định', async () => {
    await migrateTo008();
    await migrateTo009();
    expect(count('lookup_catalogs')).toBe(LOOKUP_TYPES.length);
    expect(count('lookup_catalogs', 'is_system = 1')).toBe(LOOKUP_TYPES.length);
    getSqlite().prepare("INSERT INTO lookup_items (type, code, name) VALUES ('POSITION', 'P', 'P')").run();
    expect(rows('SELECT data, search_text, version FROM lookup_items')).toEqual([{ data: '{}', search_text: '', version: 1 }]);
  });
});
