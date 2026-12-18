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
import { migration010Training } from '../src/db/migrations/010_training';
import { seedLookups, seedReportConfig } from '../src/db/seed/base';
import type { ReportConfigData } from '../src/modules/training-reports/constants';

type Row = Record<string, unknown>;
const rows = <T = Row>(query: string, ...params: unknown[]): T[] => getSqlite().prepare(query).all(...params) as T[];
const run = (query: string, ...params: unknown[]): number => Number(getSqlite().prepare(query).run(...params).lastInsertRowid);

const NEW_CODES = ['BOI_DUONG', 'ANQP_DT2', 'ANQP_DT3', 'ANQP_DT4', 'BD_CDNN'];

/** DB ở phiên bản 010 (đã có đào tạo, chưa có báo cáo). */
async function migrateTo010(): Promise<void> {
  const migrator = new Migrator({
    db: getDb() as never,
    provider: {
      getMigrations: async () => ({
        '001_core': migration001Core, '002_functions': migration002Functions, '003_import': migration003Import,
        '004_list_performance': migration004ListPerformance, '005_planning': migration005Planning,
        '006_cert_groups_purge': migration006CertGroupsPurge, '007_cert_from_function': migration007CertFromFunction,
        '008_standard_groups': migration008StandardGroups, '009_dynamic_catalogs': migration009DynamicCatalogs,
        '010_training': migration010Training,
      }),
    },
  });
  expect((await migrator.migrateToLatest()).error).toBeUndefined();
}

const config = () => {
  const row = rows<{ data: string; version: number }>('SELECT data, version FROM training_report_config WHERE id = 1')[0];
  return { data: JSON.parse(row.data) as ReportConfigData, version: row.version };
};
const itemId = (type: string, name: string): number =>
  rows<{ id: number }>('SELECT id FROM lookup_items WHERE type = ? AND name = ?', type, name)[0].id;
const typeId = (code: string): number => rows<{ id: number }>("SELECT id FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO' AND code = ?", code)[0].id;

let tmpDir: string;
beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-training-rep-mig-'));
  openDb(path.join(tmpDir, 'test.db'));
});
afterEach(async () => {
  await closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

/** Dựng DB cũ: danh mục chung + 1 nhân sự + 1 lớp ở phiên bản 010. */
async function oldDbWithCourse(): Promise<number> {
  await migrateTo010();
  await seedLookups();
  const unit = run("INSERT INTO units (code, name) VALUES ('U', 'Đơn vị')");
  const dept = run('INSERT INTO departments (unit_id, code, name) VALUES (?, ?, ?)', unit, 'K', 'Khoa');
  const emp = run(
    "INSERT INTO employees (full_name, staff_code, search_text, gender, date_of_birth, unit_id, department_id, employee_type_id) VALUES ('Người A', 'NV1', 'nguoi a', 'MALE', '1990-01-01', ?, ?, ?)",
    unit, dept, rows<{ id: number }>("SELECT id FROM lookup_items WHERE type = 'EMPLOYEE_TYPE' LIMIT 1")[0].id);
  return run("INSERT INTO training_courses (employee_id, type_item_id, class_name, cost) VALUES (?, ?, 'Lớp cũ', 5000)", emp,
    rows<{ id: number }>("SELECT id FROM lookup_items WHERE code = 'CHUYEN_MON'")[0].id);
}

describe('EX-B01 migration 011_training_reports', () => {
  it('DB cũ: 4 cột mới trống, 5 loại hình mới, cấu hình mặc định đúng; chạy lần 2 không đổi; dữ liệu cũ nguyên', async () => {
    const courseId = await oldDbWithCourse();
    const before = rows('SELECT id, employee_id, type_item_id, class_name, cost, version, search_text FROM training_courses');

    expect(await migrateToLatest(getDb())).toEqual(['011_training_reports']);
    const course = rows('SELECT * FROM training_courses WHERE id = ?', courseId)[0];
    expect(course).toMatchObject({ scope: null, foreign_content: null, cost_other: null, note: null });
    expect(rows('SELECT id, employee_id, type_item_id, class_name, cost, version, search_text FROM training_courses')).toEqual(before);

    expect(rows("SELECT code, name, is_active FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO' AND code IN (?,?,?,?,?) ORDER BY sort_order", ...NEW_CODES)).toEqual([
      { code: 'BOI_DUONG', name: 'Bồi dưỡng', is_active: 1 },
      { code: 'ANQP_DT2', name: 'ANQP đối tượng 2', is_active: 1 },
      { code: 'ANQP_DT3', name: 'ANQP đối tượng 3', is_active: 1 },
      { code: 'ANQP_DT4', name: 'ANQP đối tượng 4', is_active: 1 },
      { code: 'BD_CDNN', name: 'Bồi dưỡng theo tiêu chuẩn CDNN', is_active: 1 },
    ]);
    // Không có loại hình ANQP đối tượng 1 (quyết định 10.3).
    expect(rows("SELECT id FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO' AND name LIKE '%đối tượng 1%'")).toEqual([]);

    const { data, version } = config();
    expect(version).toBe(1);
    expect(data.typeGroups).toEqual({
      [typeId('CHUYEN_MON')]: 'DT', [typeId('LY_LUAN_CHINH_TRI')]: 'LLCT', [typeId('CHUNG_CHI_QUAN_LY')]: 'VTVL',
      [typeId('CHUNG_CHI_KHAC')]: 'VTVL', [typeId('BOI_DUONG')]: 'VTVL', [typeId('ANQP_DT2')]: 'ANQP_2',
      [typeId('ANQP_DT3')]: 'ANQP_3', [typeId('ANQP_DT4')]: 'ANQP_4', [typeId('BD_CDNN')]: 'CDNN',
    });
    expect(data.civilServantTypeIds).toEqual([itemId('EMPLOYEE_TYPE', 'Viên chức')]);
    expect(data.majorityEthnicityIds).toEqual([itemId('ETHNICITY', 'Kinh')]);
    expect([data.totalDoctors, data.totalNurses]).toEqual([null, null]);
    const title = (name: string) => data.titles[String(itemId('PROFESSIONAL_TITLE', name))];
    expect(title('Bác sĩ cao cấp')).toEqual({ rank: 1, jobGroup: 'CM', marker: 'DOCTOR' });
    expect(title('Bác sĩ chính')).toEqual({ rank: 2, jobGroup: 'CM', marker: 'DOCTOR' });
    expect(title('Bác sĩ')).toEqual({ rank: 3, jobGroup: 'CM', marker: 'DOCTOR' });
    expect(title('Dược sĩ')).toEqual({ rank: 3, jobGroup: 'CM' });
    expect(title('Điều dưỡng hạng II')).toEqual({ rank: 2, jobGroup: 'CM', marker: 'NURSE' });
    expect(title('Điều dưỡng hạng IV')).toEqual({ rank: 4, jobGroup: 'CM', marker: 'NURSE' });
    expect(title('Kỹ thuật y hạng III')).toEqual({ rank: 3, jobGroup: 'CM' });
    expect(title('Chuyên viên')).toEqual({ jobGroup: 'HC' });
    expect(title('Kỹ sư')).toBeUndefined();

    const snapshot = { items: rows('SELECT id, code, name FROM lookup_items ORDER BY id'), config: config() };
    expect(await migrateToLatest(getDb())).toEqual([]);
    expect({ items: rows('SELECT id, code, name FROM lookup_items ORDER BY id'), config: config() }).toEqual(snapshot);
    expect(rows('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('CHECK từ chối scope, foreign_content, cost_other sai; nhận giá trị đúng', async () => {
    const courseId = await oldDbWithCourse();
    await migrateToLatest(getDb());
    const update = (set: string, value: unknown) => run(`UPDATE training_courses SET ${set} = ? WHERE id = ?`, value, courseId);
    expect(() => update('scope', 'X')).toThrow(/CHECK/);
    expect(() => update('cost_other', -1)).toThrow(/CHECK/);
    expect(() => update('foreign_content', 'X')).toThrow(/CHECK/);
    expect(() => update('scope', 'FOREIGN')).not.toThrow();
    expect(() => update('foreign_content', 'NGOAI_NGU')).not.toThrow();
    expect(() => update('cost_other', 0)).not.toThrow();
    expect(() => run("INSERT INTO training_report_config (id, data) VALUES (2, '{}')")).toThrow(/CHECK/);
  });

  it('DB đã có mục cùng tên (khác mã) → dùng mục đó, không thêm trùng', async () => {
    await oldDbWithCourse();
    const existing = run("INSERT INTO lookup_items (type, code, name, search_text) VALUES ('LOAI_HINH_DAO_TAO', 'BD_TU_TAO', 'bồi dưỡng', 'boi duong')");
    await migrateToLatest(getDb());
    expect(rows("SELECT code FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO' AND code = 'BOI_DUONG'")).toEqual([]);
    expect(config().data.typeGroups[String(existing)]).toBe('VTVL');
    expect(rows("SELECT COUNT(*) AS n FROM lookup_items WHERE type = 'LOAI_HINH_DAO_TAO'")[0].n).toBe(4 + 1 + 4);
  });

  it('cài mới: migrate trên DB trống rồi seed → có cấu hình đầy đủ; seed lại không đổi; ADMIN đã lưu (version > 1) thì không bị ghi đè', async () => {
    await migrateToLatest(getDb());
    expect(config().data.civilServantTypeIds).toEqual([]);
    await seedLookups();
    await seedReportConfig();
    const first = config();
    expect(first.data.civilServantTypeIds).toEqual([itemId('EMPLOYEE_TYPE', 'Viên chức')]);
    expect(first.data.majorityEthnicityIds).toEqual([itemId('ETHNICITY', 'Kinh')]);
    expect(Object.keys(first.data.titles).length).toBeGreaterThan(10);
    expect(Object.values(first.data.typeGroups).sort()).toContain('ANQP_4');
    await seedReportConfig();
    expect(config()).toEqual(first);

    run("UPDATE training_report_config SET version = 2, data = ? WHERE id = 1", JSON.stringify({ ...first.data, totalDoctors: 154, civilServantTypeIds: [] }));
    await seedReportConfig();
    expect(config()).toMatchObject({ version: 2, data: { totalDoctors: 154, civilServantTypeIds: [] } });
  });
});
