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
import { seedBase } from '../src/db/seed/base';

let tmpDir: string;
beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-planning-mig-'));
  openDb(path.join(tmpDir, 'test.db'));
});
afterEach(async () => {
  await closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

/** Dựng DB ở phiên bản 004 (trước Quy hoạch) rồi chèn dữ liệu cũ. */
async function migrateTo004(): Promise<void> {
  const migrator = new Migrator({
    db: getDb() as never,
    provider: {
      getMigrations: async () => ({
        '001_core': migration001Core, '002_functions': migration002Functions, '003_import': migration003Import, '004_list_performance': migration004ListPerformance,
      }),
    },
  });
  expect((await migrator.migrateToLatest()).error).toBeUndefined();
}

/** Id mới (lookup_items) của mục danh mục riêng cũ sau khi 009 chuyển đổi. */
const mappedItemId = (oldId: number): number =>
  (getSqlite().prepare('SELECT new_item_id AS id FROM catalog_item_map WHERE old_item_id = ?').get(oldId) as { id: number }).id;

const count = (table: string, where = '1=1'): number =>
  (getSqlite().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;

async function insertLegacyData() {
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'U', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K1', name: 'Khoa 1' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'Viên chức' }).returning('id').executeTakeFirstOrThrow();
  const employee = await db.insertInto('employees')
    .values({ full_name: 'A', staff_code: 'A1', gender: 'MALE', date_of_birth: '1990-01-01', unit_id: unit.id, department_id: dept.id, employee_type_id: type.id, search_text: 'a' })
    .returning('id').executeTakeFirstOrThrow();
  const fn = await db.insertInto('functions').values({ code: 'qua_trinh_cong_tac', name: 'Quá trình công tác' }).returning('id').executeTakeFirstOrThrow();
  const fields = [];
  for (const key of ['a', 'b', 'c']) {
    fields.push(await db.insertInto('function_fields').values({ function_id: fn.id, key, label: key, type: 'text', filterable: 1 }).returning('id').executeTakeFirstOrThrow());
  }
  const record = await db.insertInto('function_records').values({ function_id: fn.id, employee_id: employee.id }).returning('id').executeTakeFirstOrThrow();
  for (const field of fields) {
    await db.insertInto('record_filter_values').values({ record_id: record.id, field_id: field.id, employee_id: employee.id, v_text: 'x' }).execute();
  }
  await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'KHONG', name: 'Không (cũ)', is_active: 0, deleted_at: '2025-01-01T00:00:00.000Z' }).execute();
  await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'TRUONGKHOA', name: 'Trưởng khoa' }).execute();
  return { unitId: unit.id, deptId: dept.id, employeeId: employee.id, positionId: 0 };
}

describe('QH-B01 migration 005_planning', () => {
  it('DB cũ: dựng lại function_fields giữ dữ liệu/index/FK, nhận type=lookup, chạy lại không lỗi', async () => {
    await migrateTo004();
    await insertLegacyData();
    const legacyFields = "function_id = (SELECT id FROM functions WHERE code = 'qua_trinh_cong_tac')";
    const before = { fields: count('function_fields', legacyFields), rfv: count('record_filter_values') };
    expect(await migrateToLatest(getDb())).toEqual(['005_planning', '006_cert_groups_purge', '007_cert_from_function', '008_standard_groups', '009_dynamic_catalogs', '010_training', '011_training_reports']);
    expect(await migrateToLatest(getDb())).toEqual([]);

    expect({ fields: count('function_fields', legacyFields), rfv: count('record_filter_values') }).toEqual(before);
    expect(count('record_filter_values', 'field_id NOT IN (SELECT id FROM function_fields)')).toBe(0);
    expect(getSqlite().prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    const indexes = getSqlite().prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='function_fields'").all() as { name: string }[];
    expect(indexes.map((i) => i.name)).toContain('ux_function_fields_key');
    const fn = (await getDb().selectFrom('functions').select('id').where('code', '=', 'qua_trinh_cong_tac').executeTakeFirstOrThrow()).id;
    await getDb().insertInto('function_fields').values({ function_id: fn, key: 'lk', label: 'LK', type: 'lookup', options: '{"lookupType":"POSITION"}' }).execute();
    await expect(getDb().insertInto('function_fields').values({ function_id: fn, key: 'lk', label: 'LK2', type: 'lookup' }).execute()).rejects.toThrow(/UNIQUE/);
    expect(() => getSqlite().prepare("INSERT INTO function_fields (function_id, key, label, type) VALUES (?, 'bad', 'Bad', 'xxx')").run(fn)).toThrow(/CHECK/);
  });

  it('DB cũ: mục KHONG đúng 1 (khôi phục bản đã xóa mềm), cấp bậc, 2 chức năng mới, nguồn PRO/POLITICAL (không còn MGMT_CERT)', async () => {
    await migrateTo004();
    await insertLegacyData();
    await migrateToLatest(getDb());

    const khong = await getDb().selectFrom('lookup_items').selectAll().where('type', '=', 'POSITION').where('code', '=', 'KHONG').execute();
    expect(khong).toHaveLength(1);
    expect(khong[0]).toMatchObject({ is_active: 1, deleted_at: null, rank_level: null });
    const head = await getDb().selectFrom('lookup_items').select('rank_level').where('type', '=', 'POSITION').where('code', '=', 'TRUONGKHOA').executeTakeFirstOrThrow();
    expect(head.rank_level).toBe(3);

    const codes = (await getDb().selectFrom('functions').select('code').execute()).map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(['ly_luan_chinh_tri', 'chung_chi_boi_duong']));
    const sources = await getDb().selectFrom('criteria_sources').select('criterion').execute();
    // DB cũ này không có chức năng "Trình độ chuyên môn" → chỉ nguồn LLCT được đặt; chứng chỉ không có nguồn riêng.
    expect(sources.map((s) => s.criterion).sort()).toEqual(['POLITICAL']);
    const political = await getDb().selectFrom('criteria_item_ranks as r').innerJoin('lookup_items as i', 'i.id', 'r.catalog_item_id')
      .select(['i.code', 'r.rank_value']).where('r.criterion', '=', 'POLITICAL').orderBy('r.rank_value').execute();
    expect(political.map((p) => `${p.code}:${p.rank_value}`).sort()).toEqual(['CAO_CAP:3', 'CU_NHAN:3', 'SO_CAP:1', 'TRUNG_CAP:2']);
  });

  it('DB cũ đủ chức năng mặc định: có nguồn PRO với bậc TRUNGCAP 1 … TS 5; chạy seed lại không nhân đôi', async () => {
    await migrateToLatest(getDb());
    const first = await seedBase();
    expect(first.functionsAdded).toBe(9);
    const sources = (await getDb().selectFrom('criteria_sources').select('criterion').execute()).map((s) => s.criterion).sort();
    expect(sources).toEqual(['POLITICAL', 'PRO']);
    const pro = await getDb().selectFrom('criteria_item_ranks as r').innerJoin('lookup_items as i', 'i.id', 'r.catalog_item_id')
      .select(['i.code', 'r.rank_value']).where('r.criterion', '=', 'PRO').execute();
    expect(Object.fromEntries(pro.map((p) => [p.code, p.rank_value]))).toEqual({ TRUNGCAP: 1, CAODANG: 2, DAIHOC: 3, CKI: 4, THS: 4, CKII: 5, TS: 5 });
    const counts = () => ({ lookups: count('lookup_items'), functions: count('functions'), ranks: count('criteria_item_ranks'), khong: count('lookup_items', "type='POSITION' AND code='KHONG'") });
    const snapshot = counts();
    await seedBase();
    expect(counts()).toEqual(snapshot);
    expect(snapshot.khong).toBe(1);
    expect(count('lookup_items', "type='POSITION' AND code='KHONG' AND sort_order=0 AND rank_level IS NULL")).toBe(1);
    expect(count('lookup_items', "type='POSITION' AND rank_level IS NOT NULL")).toBe(8);
  });

  it('cài mới: Quá trình công tác có chuc_vu lookup POSITION bắt buộc + chuc_danh lookup PROFESSIONAL_TITLE; 2 chức năng Quy hoạch', async () => {
    await migrateToLatest(getDb());
    await seedBase();
    const fields = await getDb().selectFrom('function_fields as ff').innerJoin('functions as f', 'f.id', 'ff.function_id')
      .select(['ff.key', 'ff.type', 'ff.required', 'ff.options']).where('f.code', '=', 'qua_trinh_cong_tac').orderBy('ff.sort_order').execute();
    expect(fields.map((f) => f.key)).toEqual(['loai', 'tu_ngay', 'den_ngay', 'noi_cong_tac', 'chuc_vu', 'chuc_danh', 'so_qd', 'ngay_qd']);
    expect(fields.find((f) => f.key === 'chuc_vu')).toMatchObject({ type: 'lookup', required: 1, options: '{"lookupType":"POSITION"}' });
    expect(fields.find((f) => f.key === 'chuc_danh')).toMatchObject({ type: 'lookup', required: 0, options: '{"lookupType":"PROFESSIONAL_TITLE"}' });
    expect(count('functions', "code IN ('ly_luan_chinh_tri','chung_chi_boi_duong')")).toBe(2);
  });

  it('planning_entries: slot 4, trùng slot, trùng chức vụ+khoa/phòng, năm sai → lỗi DB; xóa mềm giải phóng slot', async () => {
    await migrateToLatest(getDb());
    const db = getDb();
    const { unitId, deptId, employeeId } = await insertLegacyDataOn005();
    const position = await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'P1', name: 'P1' }).returning('id').executeTakeFirstOrThrow();
    const position2 = await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'P2', name: 'P2' }).returning('id').executeTakeFirstOrThrow();
    const dept2 = await db.insertInto('departments').values({ unit_id: unitId, code: 'K2', name: 'Khoa 2' }).returning('id').executeTakeFirstOrThrow();
    const row = (slot: number, positionId: number, departmentId: number, extra: Record<string, unknown> = {}) => ({
      employee_id: employeeId, slot, position_id: positionId, department_id: departmentId, term_start_year: 2025, term_end_year: 2030, ...extra,
    });
    await db.insertInto('planning_entries').values(row(1, position.id, deptId)).execute();
    await expect(db.insertInto('planning_entries').values(row(4, position.id, dept2.id)).execute()).rejects.toThrow(/CHECK/);
    await expect(db.insertInto('planning_entries').values(row(1, position2.id, deptId)).execute()).rejects.toThrow(/UNIQUE/);
    await expect(db.insertInto('planning_entries').values(row(2, position.id, deptId)).execute()).rejects.toThrow(/UNIQUE/);
    await expect(db.insertInto('planning_entries').values(row(2, position.id, dept2.id, { term_end_year: 2024 })).execute()).rejects.toThrow(/CHECK/);
    await expect(db.insertInto('planning_entries').values(row(2, position.id, dept2.id, { term_start_year: 1999 })).execute()).rejects.toThrow(/CHECK/);
    await db.insertInto('planning_entries').values([row(2, position.id, dept2.id), row(3, position2.id, deptId)]).execute();
    await db.updateTable('planning_entries').set({ deleted_at: '2026-01-01T00:00:00.000Z' }).where('slot', '=', 1).execute();
    await db.insertInto('planning_entries').values(row(1, position.id, deptId)).execute();
    expect(count('planning_entries', 'deleted_at IS NULL')).toBe(3);
  });

  it('bảng mới có ràng buộc CHECK/PK đúng', async () => {
    await migrateToLatest(getDb());
    const sqlite = getSqlite();
    expect(() => sqlite.prepare("INSERT INTO data_conversions (name, status) VALUES ('X','LAM_LUNG')").run()).toThrow(/CHECK/);
    sqlite.prepare("INSERT INTO data_conversions (name, status) VALUES ('X','DONE')").run();
    expect(() => sqlite.prepare("INSERT INTO data_conversions (name, status) VALUES ('X','DONE')").run()).toThrow(/UNIQUE|PRIMARY/);
    const lib = "INSERT INTO library_files (uuid, original_name, mime, size, sha256, deleted_at) VALUES (?, 'a.pdf', 'application/pdf', 1, 'h', ?)";
    sqlite.prepare(lib).run('u1', null);
    expect(() => sqlite.prepare(lib).run('u2', null)).toThrow(/UNIQUE/);
    sqlite.prepare(lib).run('u3', '2026-01-01');
    expect(() => sqlite.prepare("UPDATE lookup_items SET rank_level = 21 WHERE 1=0").run()).not.toThrow();
    sqlite.prepare("INSERT INTO lookup_items (type, code, name, rank_level) VALUES ('POSITION','R20','R20',20)").run();
    expect(() => sqlite.prepare("INSERT INTO lookup_items (type, code, name, rank_level) VALUES ('POSITION','R21','R21',21)").run()).toThrow(/CHECK/);
    expect(() => sqlite.prepare("INSERT INTO lookup_items (type, code, name, rank_level) VALUES ('POSITION','R0','R0',0)").run()).toThrow(/CHECK/);
    expect(() => sqlite.prepare("INSERT INTO criteria_sources (criterion, function_id) VALUES ('KHAC', 1)").run()).toThrow(/CHECK|FOREIGN/);
  });
});

async function insertLegacyDataOn005() {
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'U', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K1', name: 'Khoa 1' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'Viên chức' }).returning('id').executeTakeFirstOrThrow();
  const employee = await db.insertInto('employees')
    .values({ full_name: 'A', staff_code: 'A1', gender: 'MALE', date_of_birth: '1990-01-01', unit_id: unit.id, department_id: dept.id, employee_type_id: type.id, search_text: 'a' })
    .returning('id').executeTakeFirstOrThrow();
  return { unitId: unit.id, deptId: dept.id, employeeId: employee.id };
}

// ---------------------------------------------------------------- 006_cert_groups_purge

/** Dựng DB ở phiên bản 005 (tiêu chuẩn chứng chỉ kiểu cũ `cert_mode`) từ DB 004 có dữ liệu, để 005 nạp chức năng mặc định. */
async function migrateTo005(): Promise<void> {
  await migrateTo004();
  await insertLegacyData();
  const migrator = new Migrator({
    db: getDb() as never,
    provider: {
      getMigrations: async () => ({
        '001_core': migration001Core, '002_functions': migration002Functions, '003_import': migration003Import,
        '004_list_performance': migration004ListPerformance, '005_planning': migration005Planning,
      }),
    },
  });
  expect((await migrator.migrateToLatest()).error).toBeUndefined();
}

/** Chạy thêm đúng migration 007 trên DB đang ở 006 (008 chưa chạy). */
async function migrateOnly007(): Promise<void> {
  const migrator = new Migrator({
    db: getDb() as never,
    provider: {
      getMigrations: async () => ({
        '001_core': migration001Core, '002_functions': migration002Functions, '003_import': migration003Import,
        '004_list_performance': migration004ListPerformance, '005_planning': migration005Planning, '006_cert_groups_purge': migration006CertGroupsPurge,
        '007_cert_from_function': migration007CertFromFunction,
      }),
    },
  });
  expect((await migrator.migrateToLatest()).error).toBeUndefined();
}

/** Chạy thêm đúng migration 006 trên DB đang ở 005 (007 chưa chạy, để kiểm riêng từng bước). */
async function migrateOnly006(): Promise<void> {
  const migrator = new Migrator({
    db: getDb() as never,
    provider: {
      getMigrations: async () => ({
        '001_core': migration001Core, '002_functions': migration002Functions, '003_import': migration003Import,
        '004_list_performance': migration004ListPerformance, '005_planning': migration005Planning, '006_cert_groups_purge': migration006CertGroupsPurge,
      }),
    },
  });
  expect((await migrator.migrateToLatest()).error).toBeUndefined();
}

interface Legacy { positions: number[]; certItems: number[]; certFn: number; certField: number }

/** Tiêu chuẩn cũ: ANY[x,y], SPECIFIC[z], NONE, ANY 4 mục (version 7). */
async function insertLegacyStandards(withCerts = true): Promise<Legacy> {
  const sqlite = getSqlite();
  const fn = sqlite.prepare("SELECT id FROM functions WHERE code = 'chung_chi_boi_duong'").get() as { id: number };
  const field = sqlite.prepare('SELECT id, options FROM function_fields WHERE function_id = ? AND type = ?').get(fn.id, 'catalog') as { id: number; options: string };
  const catalogId = (JSON.parse(field.options) as { catalogId: number }).catalogId;
  const insertItem = sqlite.prepare("INSERT INTO function_catalog_items (catalog_id, code, name) VALUES (?, ?, ?)");
  const certItems = ['X', 'Y', 'Z', 'W'].map((c) => Number(insertItem.run(catalogId, `T_${c}`, `Chứng chỉ ${c}`).lastInsertRowid));
  const insertPosition = sqlite.prepare("INSERT INTO lookup_items (type, code, name, rank_level) VALUES ('POSITION', ?, ?, 2)");
  const positions = ['P1', 'P2', 'P3', 'P4'].map((c) => Number(insertPosition.run(c, c).lastInsertRowid));
  const insertStandard = sqlite.prepare('INSERT INTO position_standards (position_id, cert_mode, min_lower_years, note, version) VALUES (?, ?, ?, ?, ?)');
  insertStandard.run(positions[0], 'ANY', 2, 'ghi chú', 3);
  insertStandard.run(positions[1], 'SPECIFIC', 1, null, 1);
  insertStandard.run(positions[2], 'NONE', 0, null, 5);
  insertStandard.run(positions[3], 'ANY', 0, null, 7);
  if (withCerts) {
    const insertCert = sqlite.prepare('INSERT INTO position_standard_certs (position_id, catalog_item_id) VALUES (?, ?)');
    for (const [p, items] of [[0, [0, 1]], [1, [2]], [3, [0, 1, 2, 3]]] as const) for (const i of items) insertCert.run(positions[p], certItems[i]);
  }
  return { positions, certItems, certFn: fn.id, certField: field.id };
}

const certsOf = (positionId: number, group: string): number[] =>
  (getSqlite().prepare('SELECT catalog_item_id AS id FROM position_standard_certs WHERE position_id = ? AND cert_group = ? ORDER BY catalog_item_id').all(positionId, group) as { id: number }[]).map((r) => r.id);

describe('CS-B01 migration 006_cert_groups_purge', () => {
  it('chuyển cert_mode sang 2 nhóm, giữ version/tiêu chí khác, chạy lại không đổi', async () => {
    await migrateTo005();
    const legacy = await insertLegacyStandards();
    const { positions: [p1, p2, p3, p4], certItems: [x, y, z, w] } = legacy;
    await migrateOnly006();

    expect(certsOf(p1, 'ANY')).toEqual([x, y]);
    expect(certsOf(p1, 'ALL')).toEqual([]);
    expect(certsOf(p2, 'ALL')).toEqual([z]);
    expect(certsOf(p2, 'ANY')).toEqual([]);
    expect(count('position_standard_certs', `position_id = ${p3}`)).toBe(0);
    expect(certsOf(p4, 'ANY')).toEqual([x, y, z, w]);
    expect(count('position_standards')).toBe(4);
    const rows = getSqlite().prepare('SELECT position_id, version, min_lower_years, note FROM position_standards ORDER BY position_id').all();
    expect(rows).toEqual([
      { position_id: p1, version: 3, min_lower_years: 2, note: 'ghi chú' }, { position_id: p2, version: 1, min_lower_years: 1, note: null },
      { position_id: p3, version: 5, min_lower_years: 0, note: null }, { position_id: p4, version: 7, min_lower_years: 0, note: null },
    ]);
    const columns = (getSqlite().prepare('PRAGMA table_info(position_standards)').all() as { name: string }[]).map((c) => c.name);
    expect(columns).not.toContain('cert_mode');
    expect(getSqlite().prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(() => getSqlite().prepare("INSERT INTO position_standard_certs (position_id, cert_group, catalog_item_id) VALUES (?, 'XXX', ?)").run(p3, x)).toThrow(/CHECK/);
    expect(() => getSqlite().prepare("INSERT INTO position_standard_certs (position_id, cert_group, catalog_item_id) VALUES (?, 'ANY', ?)").run(p1, x)).toThrow(/UNIQUE|PRIMARY/);
  });

  it('audit_logs: giữ dòng, id, import_job_id, index; CHECK nhận PURGE', async () => {
    await migrateTo005();
    const sqlite = getSqlite();
    const insert = sqlite.prepare("INSERT INTO audit_logs (user_id, action, entity, entity_id, before, after) VALUES (NULL, ?, 'x', ?, 'b', 'a')");
    for (const [i, action] of ['CREATE', 'UPDATE', 'IMPORT_ROLLBACK'].entries()) insert.run(action, i);
    expect(() => insert.run('PURGE', 9)).toThrow(/CHECK/);
    const before = sqlite.prepare('SELECT * FROM audit_logs ORDER BY id').all();
    await migrateToLatest(getDb());
    // 009 ghi thêm 1 dòng nhật ký tóm tắt chuyển đổi (entity dataConversion); các dòng cũ giữ nguyên.
    expect(sqlite.prepare("SELECT * FROM audit_logs WHERE entity <> 'dataConversion' ORDER BY id").all()).toEqual(before);
    const indexes = (sqlite.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='audit_logs'").all() as { name: string }[]).map((i) => i.name);
    expect(indexes).toEqual(expect.arrayContaining(['ix_audit_entity', 'ix_audit_employee', 'ix_audit_created_at', 'ix_audit_import_job']));
    insert.run('PURGE', 9);
    expect(() => insert.run('KHAC', 9)).toThrow(/CHECK/);
    const next = sqlite.prepare('SELECT MAX(id) AS id FROM audit_logs').get() as { id: number };
    // 3 dòng cũ + dòng tóm tắt chuyển đổi của 009 và của 010 (DT-B09) + dòng PURGE.
    expect(next.id).toBe(6);
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  describe('CS-Q1 trỏ nguồn MGMT_CERT sang "Trình độ chuyên môn"', () => {
    /** Tạo chức năng "Trình độ chuyên môn" với `catalogNames` (mỗi danh mục một trường catalog). */
    function addProFunction(catalogNames: string[]): { fnId: number; fieldIds: number[] } {
      const sqlite = getSqlite();
      const fnId = Number(sqlite.prepare("INSERT INTO functions (code, name) VALUES ('trinh_do_chuyen_mon', 'Trình độ chuyên môn')").run().lastInsertRowid);
      const fieldIds = catalogNames.map((name, i) => {
        const catalogId = Number(sqlite.prepare('INSERT INTO function_catalogs (function_id, name) VALUES (?, ?)').run(fnId, name).lastInsertRowid);
        return Number(sqlite.prepare("INSERT INTO function_fields (function_id, key, label, type, options) VALUES (?, ?, ?, 'catalog', ?)")
          .run(fnId, `f${i}`, name, JSON.stringify({ catalogId })).lastInsertRowid);
      });
      return { fnId, fieldIds };
    }
    const certSource = () => getSqlite().prepare("SELECT function_id, field_id FROM criteria_sources WHERE criterion = 'MGMT_CERT'").get() as { function_id: number; field_id: number };

    async function setup(catalogNames: string[], withCerts: boolean) {
      await migrateTo005();
      const legacy = await insertLegacyStandards(withCerts);
      const pro = addProFunction(catalogNames);
      getSqlite().prepare("INSERT INTO criteria_sources (criterion, function_id, field_id) VALUES ('MGMT_CERT', ?, ?)").run(legacy.certFn, legacy.certField);
      const original = certSource();
      await migrateOnly006();
      return { legacy, pro, original };
    }

    it('có đúng 1 danh mục "Chứng chỉ" (không dấu/hoa thường) và chưa có tiêu chuẩn dùng chứng chỉ → trỏ sang', async () => {
      const { pro } = await setup(['Loại bằng', 'CHỨNG CHỈ'], false);
      expect(certSource()).toEqual({ function_id: pro.fnId, field_id: pro.fieldIds[1] });
    });

    it('chức năng không có danh mục "Chứng chỉ" → giữ nguyên', async () => {
      const { original } = await setup(['Loại bằng'], false);
      expect(certSource()).toEqual(original);
    });

    it('có 2 trường cùng dùng danh mục "Chứng chỉ" → giữ nguyên', async () => {
      const original = (await setup(['Chung chi', 'Chứng chỉ'], false)).original;
      expect(certSource()).toEqual(original);
    });

    it('đã có tiêu chuẩn dùng chứng chỉ → giữ nguyên', async () => {
      const { original } = await setup(['Chứng chỉ'], true);
      expect(certSource()).toEqual(original);
    });
  });
});

// ---------------------------------------------------------------- 007_cert_from_function

describe('Đợt 2b migration 007_cert_from_function', () => {
  const functionName = (code: string) => (getSqlite().prepare('SELECT name FROM functions WHERE code = ?').get(code) as { name: string }).name;
  const sourceCount = () => count('criteria_sources', "criterion = 'MGMT_CERT'");

  /** DB đang ở 006 với nguồn MGMT_CERT kiểu cũ: trỏ chức năng seed (tên cũ), có bậc, có tiêu chuẩn dùng chứng chỉ. */
  async function legacyCertSource() {
    await migrateTo005();
    const legacy = await insertLegacyStandards();
    const sqlite = getSqlite();
    sqlite.prepare("UPDATE functions SET name = 'Chứng chỉ bồi dưỡng' WHERE id = ?").run(legacy.certFn);
    sqlite.prepare("INSERT INTO criteria_sources (criterion, function_id, field_id) VALUES ('MGMT_CERT', ?, ?)").run(legacy.certFn, legacy.certField);
    sqlite.prepare("INSERT INTO criteria_item_ranks (criterion, catalog_item_id, rank_value) VALUES ('MGMT_CERT', ?, 1)").run(legacy.certItems[0]);
    await migrateOnly006();
    return legacy;
  }

  it('nguồn cũ trỏ chức năng seed: đổi tên thành "Chứng chỉ quản lý", xóa nguồn và bậc, giữ tiêu chuẩn; chạy lại không đổi', async () => {
    const legacy = await legacyCertSource();
    const standards = getSqlite().prepare('SELECT * FROM position_standard_certs ORDER BY position_id, cert_group, catalog_item_id').all() as { position_id: number; cert_group: string; catalog_item_id: number }[];
    expect(await migrateToLatest(getDb())).toEqual(['007_cert_from_function', '008_standard_groups', '009_dynamic_catalogs', '010_training', '011_training_reports']);
    expect(functionName('chung_chi_boi_duong')).toBe('Chứng chỉ quản lý');
    expect(sourceCount()).toBe(0);
    expect(count('criteria_item_ranks', "criterion = 'MGMT_CERT'")).toBe(0);
    expect(getSqlite().prepare(`SELECT g.position_id, c.cert_group, c.catalog_item_id FROM position_standard_certs c
      JOIN position_standard_groups g ON g.id = c.group_id ORDER BY g.position_id, c.cert_group, c.catalog_item_id`).all())
      .toEqual(standards.map((s) => ({ ...s, catalog_item_id: mappedItemId(s.catalog_item_id) })).sort((a, b) => a.position_id - b.position_id || a.cert_group.localeCompare(b.cert_group) || a.catalog_item_id - b.catalog_item_id));
    expect(count('function_catalog_items', `id IN (${legacy.certItems.join(',')})`)).toBe(4);
    expect(getSqlite().prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(await migrateToLatest(getDb())).toEqual([]);
  });

  it('đã có chức năng khác tên "chứng chỉ QUẢN LÝ" → không đổi tên, vẫn xóa nguồn', async () => {
    await legacyCertSource();
    getSqlite().prepare("INSERT INTO functions (code, name) VALUES ('cc_khac', 'chứng chỉ QUẢN LÝ')").run();
    await migrateToLatest(getDb());
    expect(functionName('chung_chi_boi_duong')).toBe('Chứng chỉ bồi dưỡng');
    expect(sourceCount()).toBe(0);
  });

  it('nguồn cũ trỏ chức năng không phải bản seed (vd Trình độ chuyên môn) → không đổi tên chức năng nào', async () => {
    const legacy = await legacyCertSource();
    const sqlite = getSqlite();
    const fnId = Number(sqlite.prepare("INSERT INTO functions (code, name) VALUES ('trinh_do_chuyen_mon', 'Trình độ chuyên môn')").run().lastInsertRowid);
    sqlite.prepare("UPDATE criteria_sources SET function_id = ?, field_id = ? WHERE criterion = 'MGMT_CERT'").run(fnId, legacy.certField);
    await migrateToLatest(getDb());
    expect(functionName('trinh_do_chuyen_mon')).toBe('Trình độ chuyên môn');
    expect(functionName('chung_chi_boi_duong')).toBe('Chứng chỉ bồi dưỡng');
    expect(sourceCount()).toBe(0);
  });

  it('cài mới: chức năng seed tên "Chứng chỉ quản lý", không có nguồn MGMT_CERT', async () => {
    await migrateToLatest(getDb());
    await seedBase();
    expect(functionName('chung_chi_boi_duong')).toBe('Chứng chỉ quản lý');
    expect(sourceCount()).toBe(0);
  });
});

// ---------------------------------------------------------------- 008_standard_groups

describe('Đợt 3 migration 008_standard_groups', () => {
  const rows = <T>(query: string): T[] => getSqlite().prepare(query).all() as T[];
  const groupIds = (): number[] => rows<{ id: number }>('SELECT id FROM position_standard_groups ORDER BY id').map((r) => r.id);

  /** DB đang ở 007 với tiêu chuẩn kiểu 1 bộ / chức vụ (có min_pro_item_id, LLCT, kinh nghiệm); thêm chức vụ P5 chưa có tiêu chuẩn. */
  async function legacyStandards() {
    await migrateTo005();
    const legacy = await insertLegacyStandards();
    await migrateOnly006();
    await migrateOnly007();
    const sqlite = getSqlite();
    const [p1, p2] = legacy.positions;
    const [, , z, w] = legacy.certItems;
    sqlite.prepare('UPDATE position_standards SET min_pro_item_id = ?, min_political_item_id = ?, require_lower_experience = 1 WHERE position_id = ?').run(w, z, p1);
    sqlite.prepare('UPDATE position_standards SET min_pro_item_id = ? WHERE position_id = ?').run(z, p2);
    const p5 = Number(sqlite.prepare("INSERT INTO lookup_items (type, code, name, rank_level) VALUES ('POSITION', 'P5', 'P5', 2)").run().lastInsertRowid);
    return { ...legacy, p5, proItem: w, polItem: z };
  }

  it('mỗi tiêu chuẩn cũ → 1 nhóm mặc định, giữ version/LLCT/kinh nghiệm/ghi chú, min_pro_item_id → PA1, chứng chỉ theo nhóm; chạy lại không đổi', async () => {
    const legacy = await legacyStandards();
    const { positions: [p1, p2, p3, p4], certItems: [x0, y0, z0, w0], p5 } = legacy;
    const oldUpdatedAt = rows<{ position_id: number; updated_at: string }>('SELECT position_id, updated_at FROM position_standards ORDER BY position_id');
    expect(await migrateToLatest(getDb())).toEqual(['008_standard_groups', '009_dynamic_catalogs', '010_training', '011_training_reports']);
    expect(await migrateToLatest(getDb())).toEqual([]);
    const [x, y, z, w] = [x0, y0, z0, w0].map(mappedItemId);

    const groups = rows<{ id: number; position_id: number; is_default: number; name: string; version: number; min_lower_years: number; note: string | null; require_lower_experience: number; min_political_item_id: number | null; updated_at: string }>(
      'SELECT * FROM position_standard_groups ORDER BY position_id');
    expect(groups.map((g) => g.position_id)).toEqual([p1, p2, p3, p4]);
    expect(groups.every((g) => g.is_default === 1 && g.name === 'Các khoa/phòng còn lại')).toBe(true);
    expect(groups.map((g) => g.version)).toEqual([3, 1, 5, 7]);
    expect(groups.map((g) => g.min_lower_years)).toEqual([2, 1, 0, 0]);
    expect(groups[0]).toMatchObject({ note: 'ghi chú', require_lower_experience: 1, min_political_item_id: z });
    expect(groups.map((g) => g.updated_at)).toEqual(oldUpdatedAt.map((r) => r.updated_at));
    expect(groups.some((g) => g.position_id === p5)).toBe(false);

    const gid = (position: number) => (groups.find((g) => g.position_id === position) as { id: number }).id;
    expect(rows('SELECT group_id, slot, min_item_id FROM position_standard_pro_options ORDER BY group_id')).toEqual([
      { group_id: gid(p1), slot: 1, min_item_id: w }, { group_id: gid(p2), slot: 1, min_item_id: z },
    ]);
    expect(count('position_standard_pro_majors')).toBe(0);
    expect(count('position_standard_group_departments')).toBe(0);
    const certs = (position: number, group: string) => rows<{ catalog_item_id: number }>(
      `SELECT catalog_item_id FROM position_standard_certs WHERE group_id = ${gid(position)} AND cert_group = '${group}' ORDER BY catalog_item_id`).map((r) => r.catalog_item_id);
    expect(certs(p1, 'ANY')).toEqual([x, y]);
    expect(certs(p2, 'ALL')).toEqual([z]);
    expect(count('position_standard_certs', `group_id = ${gid(p3)}`)).toBe(0);
    expect(certs(p4, 'ANY')).toEqual([x, y, z, w]);
    expect(rows('SELECT name FROM sqlite_master WHERE type = \'table\' AND name = \'position_standards\'')).toEqual([]);
    expect(getSqlite().prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('DB trống tiêu chuẩn: không sinh nhóm; ràng buộc UNIQUE/CHECK chặn đúng', async () => {
    await migrateTo005();
    await migrateOnly006();
    await migrateOnly007();
    await migrateToLatest(getDb());
    const sqlite = getSqlite();
    expect(count('position_standard_groups')).toBe(0);
    const position = Number(sqlite.prepare("INSERT INTO lookup_items (type, code, name, rank_level) VALUES ('POSITION', 'PX', 'PX', 2)").run().lastInsertRowid);
    const department = (sqlite.prepare('SELECT id FROM departments').get() as { id: number }).id;
    const item = Number(sqlite.prepare('SELECT id FROM function_catalog_items LIMIT 1').pluck().get());
    const insertGroup = (name: string, isDefault: number) =>
      Number(sqlite.prepare('INSERT INTO position_standard_groups (position_id, is_default, name) VALUES (?, ?, ?)').run(position, isDefault, name).lastInsertRowid);
    const defaultId = insertGroup('Các khoa/phòng còn lại', 1);
    expect(() => insertGroup('Mặc định 2', 1)).toThrow(/UNIQUE/);
    const customId = insertGroup('Nhóm A', 0);
    expect(() => insertGroup('Nhóm A', 0)).toThrow(/UNIQUE/);
    const other = insertGroup('Nhóm B', 0);
    const link = sqlite.prepare('INSERT INTO position_standard_group_departments (group_id, position_id, department_id) VALUES (?, ?, ?)');
    link.run(customId, position, department);
    expect(() => link.run(other, position, department)).toThrow(/UNIQUE/);
    const option = sqlite.prepare('INSERT INTO position_standard_pro_options (group_id, slot, min_item_id) VALUES (?, ?, ?)');
    expect(() => option.run(defaultId, 3, item)).toThrow(/CHECK/);
    option.run(defaultId, 1, item);
    expect(() => option.run(defaultId, 1, item)).toThrow(/UNIQUE|PRIMARY/);
    const major = sqlite.prepare('INSERT INTO position_standard_pro_majors (group_id, slot, catalog_item_id) VALUES (?, ?, ?)');
    expect(() => major.run(defaultId, 2, item)).toThrow(/FOREIGN KEY/);
    major.run(defaultId, 1, item);
    expect(groupIds()).toEqual([defaultId, customId, other]);
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
