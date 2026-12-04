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
    expect(await migrateToLatest(getDb())).toEqual(['005_planning']);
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

  it('DB cũ: mục KHONG đúng 1 (khôi phục bản đã xóa mềm), cấp bậc, 2 chức năng mới, nguồn PRO/POLITICAL/MGMT_CERT', async () => {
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
    // DB cũ này không có chức năng "Trình độ chuyên môn" → chỉ 2 nguồn còn lại được đặt.
    expect(sources.map((s) => s.criterion).sort()).toEqual(['MGMT_CERT', 'POLITICAL']);
    const political = await getDb().selectFrom('criteria_item_ranks as r').innerJoin('function_catalog_items as i', 'i.id', 'r.catalog_item_id')
      .select(['i.code', 'r.rank_value']).where('r.criterion', '=', 'POLITICAL').orderBy('r.rank_value').execute();
    expect(political.map((p) => `${p.code}:${p.rank_value}`).sort()).toEqual(['CAO_CAP:3', 'CU_NHAN:3', 'SO_CAP:1', 'TRUNG_CAP:2']);
  });

  it('DB cũ đủ chức năng mặc định: có nguồn PRO với bậc TRUNGCAP 1 … TS 5; chạy seed lại không nhân đôi', async () => {
    await migrateToLatest(getDb());
    const first = await seedBase();
    expect(first.functionsAdded).toBe(9);
    const sources = (await getDb().selectFrom('criteria_sources').select('criterion').execute()).map((s) => s.criterion).sort();
    expect(sources).toEqual(['MGMT_CERT', 'POLITICAL', 'PRO']);
    const pro = await getDb().selectFrom('criteria_item_ranks as r').innerJoin('function_catalog_items as i', 'i.id', 'r.catalog_item_id')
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
