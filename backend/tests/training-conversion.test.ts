import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Migrator } from 'kysely';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { formatTrainingReport, legacyClassName, TRAINING_CONVERSION_NAME } from '../src/conversions/training-from-records';
import type { TrainingConversionDetails } from '../src/conversions/training-from-records';
import { dryRunTrainingConversion } from '../src/conversions/training-from-records-dry-run';
import { normalize } from '../src/lib/normalize';
import { seedBase } from '../src/db/seed/base';
import { seedDemo, seedDemoPlanning } from '../src/db/seed/demo';
import { seedLarge, seedLargePlanning } from '../src/db/seed/large';
import { reviewPlanning } from '../src/modules/appointment/loader';
import { buildEmployeeFilterQuery } from '../src/modules/employees/list-query';
import { getFunctionFieldStats } from '../src/modules/stats/service';
import { resyncType } from '../src/modules/training/sync';

const gate = vi.hoisted(() => ({ failConversionAudit: false }));
vi.mock('../src/lib/audit', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/lib/audit')>();
  return {
    ...original,
    audit: (db: Parameters<typeof original.audit>[0], entry: Parameters<typeof original.audit>[1]) => {
      if (gate.failConversionAudit && entry.entity === 'dataConversion') throw new Error('Tiêm lỗi sau khi đã ghi các lớp');
      return original.audit(db, entry);
    },
  };
});

type Row = Record<string, any>;  
const rows = <T = Row>(query: string, ...params: unknown[]): T[] => getSqlite().prepare(query).all(...params) as T[];
const count = (table: string, where = '1=1'): number => (getSqlite().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;
const run = (query: string, ...params: unknown[]): number => Number(getSqlite().prepare(query).run(...params).lastInsertRowid);

let tmpDir: string;
beforeEach(() => {
  gate.failConversionAudit = false;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-training-conv-'));
  openDb(path.join(tmpDir, 'test.db'));
});
afterEach(async () => {
  await closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

/** DB ở phiên bản 009 (trước phân hệ đào tạo): bản cài đang chạy được nâng cấp. */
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

const conversion = (): { status: string; details: TrainingConversionDetails } => {
  const row = rows<{ status: string; details: string }>('SELECT status, details FROM data_conversions WHERE name = ?', TRAINING_CONVERSION_NAME)[0];
  return { status: row.status, details: JSON.parse(row.details) };
};

/** Cài đặt cũ: admin, danh mục, chức năng mặc định; `withCertSource = false` đổi tên chức năng chứng chỉ để loại CHUNG_CHI_QUAN_LY không có đích. */
async function seedLegacyBase(withCertSource = true): Promise<void> {
  await seedBase();
  if (!withCertSource) run("UPDATE functions SET name = 'Chứng chỉ bồi dưỡng' WHERE code = 'chung_chi_boi_duong'");
}

const fnId = (code: string): number => rows<{ id: number }>('SELECT id FROM functions WHERE code = ?', code)[0].id;
const itemId = (type: string, code: string): number => rows<{ id: number }>('SELECT id FROM lookup_items WHERE type = ? AND code = ?', type, code)[0].id;
const adminId = (): number => rows<{ id: number }>('SELECT id FROM users ORDER BY id LIMIT 1')[0].id;

// ---------------------------------------------------------------- dữ liệu thủ công

interface Legacy {
  alive: number; gone: number;
  daiHoc: number; noMajor: number; emptyLevel: number; softDeleted: number; ofGoneEmployee: number; withSchool: number;
  llct: number; llctFile: number; cert: number;
}

function insertEmployee(code: string, deleted: boolean): number {
  const unit = rows<{ id: number }>('SELECT id FROM units LIMIT 1')[0]?.id ?? run("INSERT INTO units (code, name) VALUES ('U1', 'Đơn vị')");
  const dept = rows<{ id: number }>('SELECT id FROM departments LIMIT 1')[0]?.id ?? run("INSERT INTO departments (unit_id, code, name) VALUES (?, 'K1', 'Khoa')", unit);
  const type = rows<{ id: number }>("SELECT id FROM lookup_items WHERE type = 'EMPLOYEE_TYPE' LIMIT 1")[0].id;
  return run(
    `INSERT INTO employees (full_name, staff_code, search_text, gender, date_of_birth, unit_id, department_id, employee_type_id, deleted_at)
     VALUES (?, ?, ?, 'MALE', '1990-01-01', ?, ?, ?, ?)`,
    `Người ${code}`, code, code.toLowerCase(), unit, dept, type, deleted ? '2025-01-01T00:00:00.000Z' : null);
}

function insertRecord(functionId: number, employeeId: number, data: object, extra: { deleted?: boolean; by?: number } = {}): number {
  return run(
    `INSERT INTO function_records (function_id, employee_id, data, search_text, version, created_at, created_by, updated_at, updated_by, deleted_at, deleted_by)
     VALUES (?, ?, ?, 'tim kiem cu', 3, '2024-02-03T04:05:06.000Z', ?, '2024-03-04T05:06:07.000Z', ?, ?, ?)`,
    functionId, employeeId, JSON.stringify(data), extra.by ?? null, extra.by ?? null, extra.deleted ? '2025-02-02T00:00:00.000Z' : null, extra.deleted ? (extra.by ?? null) : null);
}

/** Bản ghi cũ đủ trường hợp ở 3 chức năng đích (bản ghi đã xóa mềm, nhân sự đã xóa mềm, trống mức, có trường Tệp). */
function seedLegacyRecords(): Legacy {
  const by = adminId();
  const pro = fnId('trinh_do_chuyen_mon');
  const llctFn = fnId('ly_luan_chinh_tri');
  const certFn = fnId('chung_chi_boi_duong');
  const level = (code: string): number => itemId('TRINH_DO_CHUYEN_MON_LOAI_BANG', code);
  const alive = insertEmployee('CB001', false);
  const gone = insertEmployee('CB002', true);
  const levelCode = rows<{ code: string }>("SELECT code FROM lookup_items WHERE type = 'TRINH_DO_CHUYEN_MON_LOAI_BANG' ORDER BY id").map((r) => r.code);
  const first = level(levelCode[0]);
  return {
    alive, gone,
    daiHoc: insertRecord(pro, alive, { loai_bang: first, chuyen_nganh: 'Y đa khoa', nam_tot_nghiep: 2012, noi_dao_tao: 'ĐH Y Hà Nội', ngay_cap: '2012-07-01', so_van_bang: 'A1' }, { by }),
    noMajor: insertRecord(pro, alive, { loai_bang: level(levelCode[1]), noi_dao_tao: '   ' }, { by }),
    emptyLevel: insertRecord(pro, alive, { chuyen_nganh: 'Dược', noi_dao_tao: 'Trường X' }, { by }),
    softDeleted: insertRecord(pro, alive, { loai_bang: first, chuyen_nganh: 'Răng hàm mặt' }, { by, deleted: true }),
    ofGoneEmployee: insertRecord(pro, gone, { loai_bang: first, chuyen_nganh: 'Điều dưỡng', noi_dao_tao: ' Trường Y ' }, { by }),
    withSchool: insertRecord(pro, gone, { loai_bang: first, chuyen_nganh: 'A'.repeat(400), noi_dao_tao: 'Học viện' }, { by, deleted: true }),
    llct: insertRecord(llctFn, alive, { trinh_do: itemId('LY_LUAN_CHINH_TRI_TRINH_DO_LLCT', rows<{ code: string }>("SELECT code FROM lookup_items WHERE type = 'LY_LUAN_CHINH_TRI_TRINH_DO_LLCT' ORDER BY id")[0].code), noi_dao_tao: 'Học viện CT', nam_tot_nghiep: 2015 }, { by }),
    llctFile: insertRecord(llctFn, alive, { trinh_do: itemId('LY_LUAN_CHINH_TRI_TRINH_DO_LLCT', rows<{ code: string }>("SELECT code FROM lookup_items WHERE type = 'LY_LUAN_CHINH_TRI_TRINH_DO_LLCT' ORDER BY id")[0].code), tep: [{ fileId: 7 }] }, { by }),
    cert: insertRecord(certFn, alive, { loai_chung_chi: itemId('CHUNG_CHI_BOI_DUONG_LOAI_CHUNG_CHI', rows<{ code: string }>("SELECT code FROM lookup_items WHERE type = 'CHUNG_CHI_BOI_DUONG_LOAI_CHUNG_CHI' ORDER BY id")[0].code), noi_cap: 'Bộ Y tế', ngay_cap: '2020-05-06' }, { by }),
  };
}

const courseOf = (recordId: number): Row => rows('SELECT c.*, it.code AS type_code FROM training_courses c JOIN lookup_items it ON it.id = c.type_item_id WHERE c.linked_record_id = ?', recordId)[0];

describe('DT-B09 tên lớp tự đặt (3.4)', () => {
  it('mức + chuyên ngành; mức trống; cắt 300 ký tự', () => {
    expect(legacyClassName('Đào tạo chuyên môn', 'Đại học', 'Y đa khoa')).toBe('Đại học — Y đa khoa');
    expect(legacyClassName('Đào tạo chuyên môn', 'Trung cấp', null)).toBe('Trung cấp');
    expect(legacyClassName('Đào tạo chuyên môn', null, 'Dược')).toBe('Đào tạo chuyên môn (dữ liệu cũ)');
    expect(legacyClassName('Đào tạo chuyên môn', 'Đại học', 'B'.repeat(400))).toHaveLength(300);
  });
});

describe('DT-B09 chuyển bản ghi cũ thành lớp (DT-US8)', () => {
  it('mọi bản ghi (kể cả xóa mềm / nhân sự xóa mềm) → đúng 1 lớp; trường lớp đúng; bản ghi không đổi', async () => {
    await migrateTo009();
    await seedLegacyBase();
    const legacy = seedLegacyRecords();
    const recordsBefore = rows('SELECT * FROM function_records ORDER BY id');
    const filtersBefore = rows('SELECT * FROM record_filter_values ORDER BY id');
    const targetRecords = count('function_records');

    expect(await migrateToLatest(getDb())).toEqual(['010_training', '011_training_reports']);
    const { status, details } = conversion();
    expect(status).toBe('DONE');
    expect(count('training_courses')).toBe(targetRecords);
    expect(count('training_courses', 'linked_record_id IS NOT NULL')).toBe(targetRecords);
    expect(details.courses).toBe(targetRecords);
    expect(details.skipped).toEqual([]);

    const dh = courseOf(legacy.daiHoc);
    const firstLevel = rows<{ name: string }>("SELECT name FROM lookup_items WHERE type = 'TRINH_DO_CHUYEN_MON_LOAI_BANG' ORDER BY id")[0].name;
    expect(dh).toMatchObject({
      employee_id: legacy.alive, type_code: 'CHUYEN_MON', class_name: `${firstLevel} — Y đa khoa`, start_date: null, end_date: null,
      school_name: 'ĐH Y Hà Nội', cost: null, dossier_date: null, completed: 1, link_status: 'LINKED', version: 1,
      created_at: '2024-02-03T04:05:06.000Z', created_by: adminId(), updated_at: '2024-03-04T05:06:07.000Z', updated_by: adminId(), deleted_at: null, deleted_by: null,
    });
    expect(JSON.parse(dh.link_data)).toEqual({ loai_bang: expect.any(Number), chuyen_nganh: 'Y đa khoa', nam_tot_nghiep: 2012, noi_dao_tao: 'ĐH Y Hà Nội', ngay_cap: '2012-07-01', so_van_bang: 'A1' });
    expect(dh.search_text).toBe(normalize(`${firstLevel} — Y đa khoa ĐH Y Hà Nội Đào tạo chuyên môn`));

    expect(courseOf(legacy.noMajor)).toMatchObject({ school_name: null });
    expect(courseOf(legacy.emptyLevel)).toMatchObject({ class_name: 'Đào tạo chuyên môn (dữ liệu cũ)', school_name: 'Trường X' });
    expect(courseOf(legacy.softDeleted)).toMatchObject({ deleted_at: '2025-02-02T00:00:00.000Z', deleted_by: adminId(), employee_id: legacy.alive });
    expect(courseOf(legacy.ofGoneEmployee)).toMatchObject({ employee_id: legacy.gone, deleted_at: null, school_name: ' Trường Y ' });
    expect(courseOf(legacy.withSchool).class_name).toHaveLength(300);
    expect(details.types.find((t) => t.typeCode === 'CHUYEN_MON')).toMatchObject({ courses: 6, softDeletedRecords: 2, emptyLevel: 1 });

    // LLCT: trường Tệp không vào link_data; năm tốt nghiệp ánh xạ mặc định không làm đổi ngày kết thúc.
    const llct = courseOf(legacy.llct);
    expect(llct).toMatchObject({ type_code: 'LY_LUAN_CHINH_TRI', school_name: 'Học viện CT', end_date: null });
    expect(JSON.parse(courseOf(legacy.llctFile).link_data)).not.toHaveProperty('tep');
    // Chứng chỉ quản lý: ánh xạ END_DATE = ngay_cap.
    expect(courseOf(legacy.cert)).toMatchObject({ type_code: 'CHUNG_CHI_QUAN_LY', school_name: 'Bộ Y tế', end_date: '2020-05-06' });

    // function_records và chỉ mục không đổi.
    expect(rows('SELECT * FROM function_records ORDER BY id')).toEqual(recordsBefore);
    expect(rows('SELECT * FROM record_filter_values ORDER BY id')).toEqual(filtersBefore);
    expect(rows('PRAGMA foreign_key_check')).toEqual([]);

    // Audit tóm tắt; log cũ không bị ghi cho từng lớp.
    const auditRows = rows<{ after: string }>("SELECT after FROM audit_logs WHERE entity = 'dataConversion' ORDER BY id DESC LIMIT 1");
    expect(JSON.parse(auditRows[0].after)).toMatchObject({ name: TRAINING_CONVERSION_NAME, status: 'DONE', courses: targetRecords });
    expect(count('audit_logs', "entity = 'trainingCourse'")).toBe(0);
  });

  it('đồng bộ lại sau chuyển đổi: 0 bản ghi đổi, không phát sinh audit bản ghi', async () => {
    await migrateTo009();
    await seedLegacyBase();
    const legacy = seedLegacyRecords();
    // Bản ghi thiếu trường bắt buộc hoặc trỏ tệp không tồn tại không đồng bộ lại được (kiểm tra hiện hành) nên xóa mềm trước khi nâng cấp.
    run('UPDATE function_records SET deleted_at = ? WHERE id IN (?, ?, ?)', '2025-03-03T00:00:00.000Z', legacy.noMajor, legacy.emptyLevel, legacy.llctFile);
    await migrateToLatest(getDb());
    const recordsBefore = rows('SELECT * FROM function_records ORDER BY id');
    const auditsBefore = count('audit_logs');
    for (const typeCode of ['CHUYEN_MON', 'LY_LUAN_CHINH_TRI', 'CHUNG_CHI_QUAN_LY'] as const) {
      const result = await getDb().transaction().execute((tx) => resyncType(tx, adminId(), typeCode));
      expect(result.resynced, typeCode).toBe(0);
    }
    expect(rows('SELECT * FROM function_records ORDER BY id')).toEqual(recordsBefore);
    expect(count('audit_logs')).toBe(auditsBefore);
  });

  it('chạy lại không đổi; loại hình không xác định được đích bị bỏ qua kèm lý do', async () => {
    await migrateTo009();
    await seedLegacyBase(false);
    seedLegacyRecords();
    expect(await migrateToLatest(getDb())).toEqual(['010_training', '011_training_reports']);
    const first = conversion();
    expect(first.status).toBe('DONE');
    expect(first.details.skipped).toHaveLength(1);
    expect(first.details.skipped[0]).toMatchObject({ typeCode: 'CHUNG_CHI_QUAN_LY', reason: expect.stringContaining('Chứng chỉ quản lý') });
    expect(count('training_courses', "type_item_id = (SELECT id FROM lookup_items WHERE code = 'CHUNG_CHI_QUAN_LY')")).toBe(0);
    const before = rows('SELECT * FROM training_courses ORDER BY id');
    expect(await migrateToLatest(getDb())).toEqual([]);
    expect(conversion()).toEqual(first);
    expect(rows('SELECT * FROM training_courses ORDER BY id')).toEqual(before);
  });

  it('cài mới → NOT_NEEDED, không có lớp', async () => {
    expect(await migrateToLatest(getDb())).toContain('010_training');
    expect(conversion().status).toBe('NOT_NEEDED');
    expect(count('training_courses')).toBe(0);
  });

  it('có dữ liệu nhưng không có chức năng đích nào → NOT_NEEDED + details.skipped đủ 3 loại', async () => {
    await migrateTo009();
    run("INSERT INTO lookup_items (type, code, name) VALUES ('EMPLOYEE_TYPE', 'VC', 'Viên chức')");
    insertEmployee('CB900', false);
    await migrateToLatest(getDb());
    const { status, details } = conversion();
    expect(status).toBe('NOT_NEEDED');
    expect(details.skipped.map((s) => s.typeCode)).toEqual(['CHUYEN_MON', 'LY_LUAN_CHINH_TRI', 'CHUNG_CHI_QUAN_LY']);
    expect(count('training_courses')).toBe(0);
  });

  it('lỗi giữa chừng → ROLLBACK cả migration 010, CSDL y nguyên; sau đó chạy lại được', async () => {
    await migrateTo009();
    await seedLegacyBase();
    seedLegacyRecords();
    const tablesBefore = rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
    const recordsBefore = rows('SELECT * FROM function_records ORDER BY id');
    const itemsBefore = count('lookup_items');

    gate.failConversionAudit = true;
    await expect(migrateToLatest(getDb())).rejects.toThrow('Tiêm lỗi');
    expect(rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")).toEqual(tablesBefore);
    expect(count('kysely_migration', "name = '010_training'")).toBe(0);
    expect(count('lookup_items')).toBe(itemsBefore);
    expect(count('data_conversions', `name = '${TRAINING_CONVERSION_NAME}'`)).toBe(0);
    expect(rows('SELECT * FROM function_records ORDER BY id')).toEqual(recordsBefore);

    gate.failConversionAudit = false;
    expect(await migrateToLatest(getDb())).toEqual(['010_training', '011_training_reports']);
    expect(conversion().status).toBe('DONE');
  });
});

describe('DT-B09 dry-run', () => {
  it('báo cáo theo loại hình, không ghi vào CSDL thật; sau nâng cấp báo ALREADY', async () => {
    await migrateTo009();
    await seedLegacyBase();
    seedLegacyRecords();
    const snapshot = (): unknown => ({
      tables: rows("SELECT name FROM sqlite_master ORDER BY name"), records: rows('SELECT * FROM function_records ORDER BY id'),
      migrations: rows('SELECT name FROM kysely_migration ORDER BY name'), audits: count('audit_logs'), items: count('lookup_items'),
    });
    const before = snapshot();
    const report = await dryRunTrainingConversion();
    expect(snapshot()).toEqual(before);
    expect(report.status).toBe('DONE');
    expect(report.details?.types.map((t) => [t.typeCode, t.courses])).toEqual([['CHUYEN_MON', 6], ['LY_LUAN_CHINH_TRI', 2], ['CHUNG_CHI_QUAN_LY', 1]]);

    const text = formatTrainingReport(report).join('\n');
    expect(text).toContain('Số lớp sẽ tạo: 6 (từ bản ghi đã xóa mềm: 2); bản ghi trống mức: 1');
    expect(text).toContain('Ánh xạ trường: SCHOOL -> noi_dao_tao, END_YEAR -> nam_tot_nghiep');
    expect(text).toContain('Đào tạo chuyên môn (dữ liệu cũ)');
    expect(text).toContain('END_DATE -> ngay_cap');

    expect(await migrateToLatest(getDb())).toEqual(['010_training', '011_training_reports']);
    expect((await dryRunTrainingConversion()).status).toBe('ALREADY');
    expect(formatTrainingReport({ status: 'ALREADY', reason: 'x' })).toEqual(['Trạng thái: ALREADY — x']);
  });
});

// ---------------------------------------------------------------- so sánh trước/sau trên seed:demo

async function runtimeSnapshot() {
  const positions = rows<{ id: number }>("SELECT id FROM lookup_items WHERE type = 'POSITION' AND rank_level IS NOT NULL ORDER BY id");
  const departments = rows<{ id: number }>('SELECT id FROM departments ORDER BY id').slice(0, 4);
  const review: unknown[] = [];
  for (const position of positions) {
    for (const department of departments) {
      review.push(await reviewPlanning({ positionId: position.id, departmentId: department.id, includeExpired: true, includeLeft: true }));
    }
  }
  const fields = rows<{ id: number; key: string; code: string; options: string }>(
    `SELECT ff.id, ff.key, f.code, ff.options FROM function_fields ff JOIN functions f ON f.id = ff.function_id
     WHERE ff.deleted_at IS NULL AND ff.filterable = 1 AND ff.type IN ('lookup', 'catalog') ORDER BY ff.id`);
  const filters: Record<string, number[]> = {};
  const stats: Record<string, unknown> = {};
  for (const field of fields) {
    const { lookupType } = JSON.parse(field.options) as { lookupType?: string };
    const items = rows<{ id: number; code: string }>('SELECT id, code FROM lookup_items WHERE type = ? AND deleted_at IS NULL ORDER BY id', lookupType);
    for (const item of items) {
      const { qb } = await buildEmployeeFilterQuery({ status: 'ALL', [`ff.${field.id}`]: String(item.id) } as never);
      filters[`${field.code}.${field.key}=${item.code}`] = (await qb.select('id').orderBy('id').execute()).map((r) => r.id);
    }
    stats[`${field.code}.${field.key}`] = await getFunctionFieldStats(field.id, undefined);
  }
  return { review, filters, stats };
}

describe('DT-B09 so sánh trước/sau nâng cấp trên dữ liệu seed:demo', () => {
  it('rà soát tiêu chuẩn quy hoạch, lọc ff., thống kê giống hệt; bản ghi/chỉ mục không đổi; đồng bộ lại = 0', async () => {
    await migrateTo009();
    await seedLegacyBase();
    await seedDemo();
    await seedDemoPlanning();
    const targetRecords = count('function_records', `function_id IN (${['trinh_do_chuyen_mon', 'ly_luan_chinh_tri', 'chung_chi_boi_duong'].map(fnId).join(',')})`);
    expect(targetRecords).toBeGreaterThan(20);
    const recordsBefore = rows('SELECT * FROM function_records ORDER BY id');
    const filtersBefore = rows('SELECT * FROM record_filter_values ORDER BY id');
    const before = await runtimeSnapshot();

    expect(await migrateToLatest(getDb())).toEqual(['010_training', '011_training_reports']);
    expect(conversion().status).toBe('DONE');
    expect(count('training_courses')).toBe(targetRecords);
    const after = await runtimeSnapshot();

    // Không rỗng: có người trong rà soát, có bộ lọc và thống kê.
    const persons = (before.review as { qualified: { sameDepartment: unknown[]; equivalentElsewhere: unknown[] }; notQualified: unknown[] }[])
      .reduce((n, r) => n + r.qualified.sameDepartment.length + r.qualified.equivalentElsewhere.length + r.notQualified.length, 0);
    expect(persons).toBeGreaterThan(10);
    expect(Object.values(before.filters).some((ids) => ids.length > 0)).toBe(true);
    expect(Object.keys(before.stats).length).toBeGreaterThan(3);

    expect(after.review).toEqual(before.review);
    expect(after.filters).toEqual(before.filters);
    expect(after.stats).toEqual(before.stats);
    expect(rows('SELECT * FROM function_records ORDER BY id')).toEqual(recordsBefore);
    expect(rows('SELECT * FROM record_filter_values ORDER BY id')).toEqual(filtersBefore);
    expect(rows('PRAGMA foreign_key_check')).toEqual([]);

    for (const typeCode of ['CHUYEN_MON', 'LY_LUAN_CHINH_TRI', 'CHUNG_CHI_QUAN_LY'] as const) {
      expect((await getDb().transaction().execute((tx) => resyncType(tx, adminId(), typeCode))).resynced, typeCode).toBe(0);
    }
    expect(rows('SELECT * FROM function_records ORDER BY id')).toEqual(recordsBefore);
  }, 120_000);
});

describe('DT-B09 hiệu năng trên dữ liệu seed:large', () => {
  it('chuyển đổi trên 3.000 nhân sự trong ≤ 15 giây, foreign_key_check rỗng', async () => {
    await migrateTo009();
    await seedLegacyBase();
    await seedLarge();
    await seedLargePlanning();
    const targetRecords = count('function_records', `function_id IN (${['trinh_do_chuyen_mon', 'ly_luan_chinh_tri', 'chung_chi_boi_duong'].map(fnId).join(',')})`);

    const started = Date.now();
    expect(await migrateToLatest(getDb())).toEqual(['010_training', '011_training_reports']);
    const elapsed = Date.now() - started;
    expect(conversion().status).toBe('DONE');
    expect(count('training_courses')).toBe(targetRecords);
    expect(rows('PRAGMA foreign_key_check')).toEqual([]);
    process.stdout.write(`[perf] DT-B09 seed:large: ${count('employees')} nhân sự, ${count('function_records')} bản ghi, ${targetRecords} lớp tạo ra, migration 010 ${elapsed} ms\n`);
    expect(elapsed).toBeLessThan(15_000);
  }, 300_000);
});
