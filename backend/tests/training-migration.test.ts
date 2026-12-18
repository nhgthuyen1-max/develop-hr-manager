import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Migrator } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb, getSqlite, openDb } from '../src/db/connection';
import { migrateToLatest } from '../src/db/migrations';
import { migration001Core } from '../src/db/migrations/001_core';
import { migration002Functions } from '../src/db/migrations/002_functions';
import { migration003Import } from '../src/db/migrations/003_import';
import { migration004ListPerformance } from '../src/db/migrations/004_list_performance';
import { migration005Planning } from '../src/db/migrations/005_planning';
import { migration006CertGroupsPurge } from '../src/db/migrations/006_cert_groups_purge';
import { migration007CertFromFunction } from '../src/db/migrations/007_cert_from_function';
import { migration008StandardGroups } from '../src/db/migrations/008_standard_groups';
import { migration009DynamicCatalogs } from '../src/db/migrations/009_dynamic_catalogs';
import { isSystemLookupRow } from '../src/lib/code-list';
import { LOOKUP_TYPES } from '../src/modules/lookups/types';
import { createTestContext, TestContext } from './helpers';

type Row = Record<string, unknown>;
const rows = <T = Row>(query: string, ...params: unknown[]): T[] => getSqlite().prepare(query).all(...params) as T[];
const count = (table: string, where = '1=1'): number => (getSqlite().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;
const run = (query: string, ...params: unknown[]): number => Number(getSqlite().prepare(query).run(...params).lastInsertRowid);
const tableSql = (name: string): string => (getSqlite().prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name = ?").get(name) as { sql: string }).sql;

const TYPE_CODES = ['CHUYEN_MON', 'LY_LUAN_CHINH_TRI', 'CHUNG_CHI_QUAN_LY', 'CHUNG_CHI_KHAC'];

/** Dựng DB ở phiên bản 009 (trước đào tạo, bảng `import_jobs` chưa có TRAINING). */
async function migrateTo009(): Promise<void> {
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
  expect((await migrator.migrateToLatest()).error).toBeUndefined();
}

let tmpDir: string;
beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-training-mig-'));
  openDb(path.join(tmpDir, 'test.db'));
});
afterEach(async () => {
  await closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const trainingItems = () => rows<{ code: string; name: string; sort_order: number; is_active: number; deleted_at: string | null }>(
  "SELECT code, name, sort_order, is_active, deleted_at FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO' AND code IN ('CHUYEN_MON','LY_LUAN_CHINH_TRI','CHUNG_CHI_QUAN_LY','CHUNG_CHI_KHAC') ORDER BY sort_order");

describe('DT-B03 migration 010_training: danh mục và 4 mục hệ thống', () => {
  it('DB trống: danh mục hệ thống thứ 16 + đúng 4 mục; chạy lại không thêm', async () => {
    expect(await migrateToLatest(getDb())).toContain('010_training');
    expect(await migrateToLatest(getDb())).toEqual([]);
    expect(rows('SELECT code, name, is_system, origin, employee_column, sort_order, is_active FROM lookup_catalogs WHERE code = ?', 'LOAI_HINH_DAO_TAO')).toEqual([
      { code: 'LOAI_HINH_DAO_TAO', name: 'Loại hình đào tạo', is_system: 1, origin: 'SYSTEM', employee_column: null, sort_order: (LOOKUP_TYPES.length + 1) * 10, is_active: 1 },
    ]);
    expect(count('lookup_catalogs', 'is_system = 1')).toBe(LOOKUP_TYPES.length + 1);
    expect(trainingItems()).toEqual([
      { code: 'CHUYEN_MON', name: 'Đào tạo chuyên môn', sort_order: 10, is_active: 1, deleted_at: null },
      { code: 'LY_LUAN_CHINH_TRI', name: 'Lý luận chính trị', sort_order: 20, is_active: 1, deleted_at: null },
      { code: 'CHUNG_CHI_QUAN_LY', name: 'Chứng chỉ quản lý', sort_order: 30, is_active: 1, deleted_at: null },
      { code: 'CHUNG_CHI_KHAC', name: 'Chứng chỉ khác', sort_order: 40, is_active: 1, deleted_at: null },
    ]);
    expect(rows("SELECT search_text FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO' AND code = 'CHUYEN_MON'")[0].search_text).toContain('dao tao chuyen mon');
  });

  it('DB cũ (009 có dữ liệu): giữ nguyên dữ liệu/id, import_jobs giữ id + nhật ký tham chiếu, foreign_key_check rỗng', async () => {
    await migrateTo009();
    run("INSERT INTO units (code, name) VALUES ('U', 'Đơn vị')");
    const admin = run("INSERT INTO users (username, full_name, password_hash, role) VALUES ('ad', 'Admin', 'h', 'ADMIN')");
    const fn = run("INSERT INTO functions (code, name) VALUES ('hs', 'Hồ sơ phụ')");
    const job = run(
      `INSERT INTO import_jobs (uuid, user_id, target, function_id, original_name, size, status, expires_at)
       VALUES ('u-1', ?, 'FUNCTION_RECORD', ?, 'f.xlsx', 10, 'COMMITTED', '2099-01-01T00:00:00.000Z')`, admin, fn);
    run("INSERT INTO audit_logs (action, entity, entity_id, import_job_id) VALUES ('IMPORT', 'record', 1, ?)", job);
    const jobsBefore = rows('SELECT id, uuid, user_id, target, function_id, catalog_id, status, original_name FROM import_jobs ORDER BY id');
    const unitsBefore = rows('SELECT * FROM units');

    expect(await migrateToLatest(getDb())).toEqual(['010_training', '011_training_reports']);
    expect(await migrateToLatest(getDb())).toEqual([]);

    expect(rows('SELECT id, uuid, user_id, target, function_id, catalog_id, status, original_name FROM import_jobs ORDER BY id')).toEqual(jobsBefore);
    expect(rows('SELECT training_type FROM import_jobs')).toEqual([{ training_type: null }]);
    expect(rows('SELECT import_job_id FROM audit_logs WHERE entity = ?', 'record')).toEqual([{ import_job_id: job }]);
    expect(rows('SELECT * FROM units')).toEqual(unitsBefore);
    expect(rows('PRAGMA foreign_key_check')).toEqual([]);
    expect(trainingItems().map((i) => i.code)).toEqual(TYPE_CODES);
    // Ba chỉ mục của import_jobs vẫn còn.
    expect(rows("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'import_jobs' AND name LIKE 'ix_%' ORDER BY name").map((r) => r.name))
      .toEqual(['ix_import_jobs_created', 'ix_import_jobs_status', 'ix_import_jobs_user_created']);
    expect(() => run("INSERT INTO import_jobs (uuid, user_id, target, original_name, size, expires_at, training_type) VALUES ('u-2', ?, 'TRAINING', 't.xlsx', 1, '2099-01-01', 'CHUYEN_MON')", admin)).not.toThrow();
    expect(() => run("INSERT INTO import_jobs (uuid, user_id, target, original_name, size, expires_at) VALUES ('u-3', ?, 'LA', 't.xlsx', 1, '2099-01-01')", admin)).toThrow(/CHECK/);
  });

  it('trùng tên với danh mục khác (không dấu/hoa-thường, kể cả đã xóa) → tên có hậu tố " (hệ thống)"', async () => {
    await migrateTo009();
    run("INSERT INTO lookup_catalogs (code, name, origin, deleted_at) VALUES ('DM_CU', 'LOAI HINH DAO TAO', 'CUSTOM', '2025-01-01T00:00:00.000Z')");
    await migrateToLatest(getDb());
    expect(rows('SELECT name, code FROM lookup_catalogs WHERE is_system = 1 AND origin = ? AND code = ?', 'SYSTEM', 'LOAI_HINH_DAO_TAO')).toEqual([
      { name: 'Loại hình đào tạo (hệ thống)', code: 'LOAI_HINH_DAO_TAO' },
    ]);
  });

  it('trùng mã với danh mục do ADMIN tạo → ROLLBACK có hướng dẫn, DB giữ nguyên, hết trùng thì chạy lại được', async () => {
    await migrateTo009();
    run("INSERT INTO lookup_catalogs (code, name, origin) VALUES ('LOAI_HINH_DAO_TAO', 'Danh mục của ADMIN', 'CUSTOM')");
    const schemaBefore = rows('SELECT type, name, sql FROM sqlite_master ORDER BY name');

    await expect(migrateToLatest(getDb())).rejects.toThrow(/LOAI_HINH_DAO_TAO.*đổi mã.*ROLLBACK/s);

    expect(rows('SELECT type, name, sql FROM sqlite_master ORDER BY name')).toEqual(schemaBefore);
    expect(rows("SELECT name FROM kysely_migration WHERE name = '010_training'")).toEqual([]);
    expect(count('lookup_items', "type = 'LOAI_HINH_DAO_TAO'")).toBe(0);

    run("UPDATE lookup_catalogs SET code = 'DM_ADMIN' WHERE code = 'LOAI_HINH_DAO_TAO'");
    expect(await migrateToLatest(getDb())).toEqual(['010_training', '011_training_reports']);
    expect(trainingItems()).toHaveLength(4);
  });

  it('mục đã có (đã xóa mềm/ẩn) trong danh mục hệ thống → khôi phục, không nhân đôi', async () => {
    await migrateTo009();
    // Danh mục hệ thống đã có sẵn (vd chạy một phần trước đó) với 1 mục bị xóa mềm.
    run("INSERT INTO lookup_catalogs (code, name, is_system, origin, sort_order) VALUES ('LOAI_HINH_DAO_TAO', 'Loại hình đào tạo', 1, 'SYSTEM', 160)");
    run("INSERT INTO lookup_items (type, code, name, is_active, deleted_at) VALUES ('LOAI_HINH_DAO_TAO', 'CHUYEN_MON', 'Tên cũ', 0, '2025-01-01T00:00:00.000Z')");
    await migrateToLatest(getDb());
    expect(count('lookup_catalogs', "code = 'LOAI_HINH_DAO_TAO'")).toBe(1);
    expect(trainingItems().map((i) => i.code)).toEqual(TYPE_CODES);
    expect(trainingItems()[0]).toMatchObject({ code: 'CHUYEN_MON', is_active: 1, deleted_at: null });
  });
});

describe('DT-B03 bảng training_courses / training_link_config', () => {
  let employeeId: number;
  let typeId: number;
  beforeEach(async () => {
    await migrateToLatest(getDb());
    const unit = run("INSERT INTO units (code, name) VALUES ('U', 'Đơn vị')");
    const dept = run('INSERT INTO departments (unit_id, code, name) VALUES (?, ?, ?)', unit, 'K1', 'Khoa 1');
    const employeeType = run("INSERT INTO lookup_items (type, code, name) VALUES ('EMPLOYEE_TYPE', 'VC', 'Viên chức')");
    employeeId = run(
      `INSERT INTO employees (full_name, staff_code, gender, date_of_birth, unit_id, department_id, employee_type_id, search_text)
       VALUES ('A', 'A1', 'MALE', '1990-01-01', ?, ?, ?, 'a')`, unit, dept, employeeType);
    typeId = (rows<{ id: number }>("SELECT id FROM lookup_items WHERE code = 'CHUYEN_MON'"))[0].id;
  });

  const insertCourse = (extra: Record<string, unknown> = {}): number => {
    const values = { employee_id: employeeId, type_item_id: typeId, class_name: 'Lớp A', ...extra };
    const keys = Object.keys(values);
    return run(`INSERT INTO training_courses (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...Object.values(values));
  };

  it('mặc định, cột và chỉ mục theo thiết kế mục 3', () => {
    const id = insertCourse();
    expect(rows('SELECT completed, link_data, linked_record_id, link_status, search_text, version, deleted_at, cost FROM training_courses WHERE id = ?', id)).toEqual([
      { completed: 1, link_data: '{}', linked_record_id: null, link_status: 'NO_LINK', search_text: '', version: 1, deleted_at: null, cost: null },
    ]);
    const indexes = rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'training_courses' AND name LIKE '%training%' ORDER BY name").map((r) => r.name);
    expect(indexes).toEqual([
      'ix_training_courses_deleted', 'ix_training_courses_employee_type', 'ix_training_courses_start', 'ix_training_courses_type', 'ux_training_courses_linked_record',
    ]);
    expect(tableSql('training_courses')).toContain('REFERENCES employees(id)');
    expect(tableSql('training_courses')).toContain('REFERENCES lookup_items(id)');
    expect(tableSql('training_courses')).toContain('REFERENCES function_records(id)');
  });

  it('CHECK: completed, cost, link_status, ngày kết thúc ≥ ngày bắt đầu; class_name bắt buộc', () => {
    expect(() => insertCourse({ completed: 2 })).toThrow(/CHECK/);
    expect(() => insertCourse({ cost: -1 })).toThrow(/CHECK/);
    expect(() => insertCourse({ link_status: 'LA' })).toThrow(/CHECK/);
    expect(() => insertCourse({ start_date: '2024-02-01', end_date: '2024-01-01' })).toThrow(/CHECK/);
    expect(() => insertCourse({ class_name: null })).toThrow(/NOT NULL/);
    expect(() => insertCourse({ cost: 0, start_date: '2024-01-01', end_date: '2024-01-01' })).not.toThrow();
    expect(() => insertCourse({ end_date: '2024-01-01' })).not.toThrow();
    expect(() => insertCourse({ start_date: '2024-01-01' })).not.toThrow();
  });

  it('UNIQUE linked_record_id khi không NULL (nhiều lớp NULL được); FK employee/loại hình/bản ghi', () => {
    const fn = run("INSERT INTO functions (code, name) VALUES ('hs', 'Hồ sơ')");
    const record = run("INSERT INTO function_records (function_id, employee_id) VALUES (?, ?)", fn, employeeId);
    insertCourse({ linked_record_id: record, link_status: 'LINKED' });
    expect(() => insertCourse({ linked_record_id: record })).toThrow(/UNIQUE/);
    insertCourse();
    insertCourse();
    expect(() => insertCourse({ employee_id: 9999 })).toThrow(/FOREIGN KEY/);
    expect(() => insertCourse({ type_item_id: 9999 })).toThrow(/FOREIGN KEY/);
    expect(() => insertCourse({ linked_record_id: 9999 })).toThrow(/FOREIGN KEY/);
  });

  it('training_link_config: khóa là mã loại hình liên kết, field_map mặc định {}', () => {
    run("INSERT INTO training_link_config (type_code) VALUES ('CHUYEN_MON')");
    expect(rows('SELECT type_code, field_map, updated_by FROM training_link_config')).toEqual([{ type_code: 'CHUYEN_MON', field_map: '{}', updated_by: null }]);
    expect(() => run("INSERT INTO training_link_config (type_code) VALUES ('CHUYEN_MON')")).toThrow(/UNIQUE|PRIMARY/);
    expect(() => run("INSERT INTO training_link_config (type_code) VALUES ('CHUNG_CHI_KHAC')")).toThrow(/CHECK/);
  });
});

describe('DT-B03 isSystemLookupRow', () => {
  it('POSITION/KHONG và 4 mã LOAI_HINH_DAO_TAO là mục hệ thống; mã khác thì không', () => {
    expect(isSystemLookupRow({ type: 'POSITION', code: 'khong' })).toBe(true);
    expect(isSystemLookupRow({ type: 'POSITION', code: 'CHUYEN_MON' })).toBe(false);
    for (const code of TYPE_CODES) expect(isSystemLookupRow({ type: 'LOAI_HINH_DAO_TAO', code })).toBe(true);
    expect(isSystemLookupRow({ type: 'LOAI_HINH_DAO_TAO', code: 'NGOAI_NGU' })).toBe(false);
    expect(isSystemLookupRow({ type: 'GENDER_X', code: 'CHUYEN_MON' })).toBe(false);
  });
});

describe('DT-B03 qua API danh mục', () => {
  let ctx: TestContext;
  let admin: Awaited<ReturnType<TestContext['loginAs']>>;
  let user: Awaited<ReturnType<TestContext['loginAs']>>;
  let items: { id: number; code: string; name: string; isSystem?: boolean }[];

  beforeEach(async () => {
    await closeDb();
    ctx = await createTestContext();
    admin = await ctx.loginAs('ADMIN');
    user = await ctx.loginAs('USER');
    items = (await user.agent.get('/api/lookups/LOAI_HINH_DAO_TAO')).body.data;
  });
  afterEach(async () => {
    await ctx.cleanup();
    openDb(path.join(tmpDir, 'test.db'));
  });

  const item = (code: string) => items.find((i) => i.code === code)!;

  it('GET /lookups/types có danh mục mới (sau 15 loại cũ); USER đọc được danh sách 4 mục isSystem', async () => {
    const types = (await user.agent.get('/api/lookups/types')).body.data as { type: string; label: string }[];
    expect(types).toHaveLength(LOOKUP_TYPES.length + 1);
    expect(types[types.length - 1]).toEqual({ type: 'LOAI_HINH_DAO_TAO', label: 'Loại hình đào tạo' });
    expect(items.slice(0, 4).map((i) => [i.code, i.name, i.isSystem])).toEqual([
      ['CHUYEN_MON', 'Đào tạo chuyên môn', true], ['LY_LUAN_CHINH_TRI', 'Lý luận chính trị', true],
      ['CHUNG_CHI_QUAN_LY', 'Chứng chỉ quản lý', true], ['CHUNG_CHI_KHAC', 'Chứng chỉ khác', true],
    ]);
    const catalogs = (await user.agent.get('/api/lookup-catalogs')).body.data as { code: string; isSystem: boolean; origin: string; itemCount: number }[];
    expect(catalogs.find((c) => c.code === 'LOAI_HINH_DAO_TAO')).toMatchObject({ isSystem: true, origin: 'SYSTEM', itemCount: 9 });
  });

  it('4 mục: xóa bước 1 → 409; ẩn → 409; đổi tên → 200; gửi code → 400; USER ghi → 403', async () => {
    const target = item('CHUNG_CHI_KHAC');
    const del = await admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: target.id });
    expect(del.status).toBe(409);
    expect(del.body.error.message).toContain('Mục hệ thống, không xóa được');
    const hide = await admin.agent.patch(`/api/lookups/LOAI_HINH_DAO_TAO/${target.id}`).send({ isActive: false });
    expect(hide.status).toBe(409);
    expect(hide.body.error.message).toContain('Mục hệ thống, không ẩn được');
    const renamed = await admin.agent.patch(`/api/lookups/LOAI_HINH_DAO_TAO/${target.id}`).send({ name: 'Chứng chỉ, bồi dưỡng khác' });
    expect(renamed.status, renamed.text).toBe(200);
    expect(renamed.body.name).toBe('Chứng chỉ, bồi dưỡng khác');
    expect((await admin.agent.patch(`/api/lookups/LOAI_HINH_DAO_TAO/${target.id}`).send({ code: 'DOI_MA' })).status).toBe(400);
    expect((await user.agent.patch(`/api/lookups/LOAI_HINH_DAO_TAO/${target.id}`).send({ name: 'X' })).status).toBe(403);
  });

  it('danh mục: ẩn/xóa → 409; thêm mục mới 201 (isSystem=false), xóa được 2 bước như thường', async () => {
    const catalogs = (await admin.agent.get('/api/lookup-catalogs')).body.data as { id: number; code: string }[];
    const catalogId = catalogs.find((c) => c.code === 'LOAI_HINH_DAO_TAO')!.id;
    expect((await admin.agent.patch(`/api/lookup-catalogs/${catalogId}`).send({ isActive: false })).status).toBe(409);
    expect((await admin.agent.post('/api/delete-requests').send({ entity: 'lookupCatalog', id: catalogId })).status).toBe(409);

    const created = await admin.agent.post('/api/lookups/LOAI_HINH_DAO_TAO').send({ code: 'NGOAI_NGU', name: 'Ngoại ngữ' });
    expect(created.status, created.text).toBe(201);
    expect(created.body.isSystem).toBe(false);
    const hide = await admin.agent.patch(`/api/lookups/LOAI_HINH_DAO_TAO/${created.body.id}`).send({ isActive: false });
    expect(hide.status).toBe(200);
    const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: created.body.id });
    expect(step1.status, step1.text).toBe(200);
  });
});
