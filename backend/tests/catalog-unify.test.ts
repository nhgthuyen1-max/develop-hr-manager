import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Migrator } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOG_UNIFY_NAME, formatUnifyReport, runCatalogUnify, slugCatalogCode, uniqueCatalogCode, uniqueCatalogName } from '../src/conversions/catalog-unify';
import type { UnifyDetails } from '../src/conversions/catalog-unify';
import { dryRunCatalogUnify } from '../src/conversions/catalog-unify-dry-run';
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
import { insertFunctionSpec } from '../src/db/seed/function-insert';
import { DEFAULT_FUNCTIONS } from '../src/db/seed/functions';
import { seedLookups } from '../src/db/seed/base';
import { seedDemo, seedDemoPlanning } from '../src/db/seed/demo';
import { seedLarge, seedLargePlanning } from '../src/db/seed/large';
import { applyPlanningDefaults } from '../src/db/seed/planning-defaults';
import { reviewPlanning } from '../src/modules/appointment/loader';
import { buildEmployeeFilterQuery } from '../src/modules/employees/list-query';
import { listStandards } from '../src/modules/position-standards/service';
import { getFunctionFieldStats } from '../src/modules/stats/service';

let tmpDir: string;
beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-catalog-unify-'));
  openDb(path.join(tmpDir, 'test.db'));
});
afterEach(async () => {
  await closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

type Row = Record<string, any>;  
const rows = <T = Row>(query: string, ...params: unknown[]): T[] => getSqlite().prepare(query).all(...params) as T[];
const count = (table: string, where = '1=1'): number => (getSqlite().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;
const run = (query: string, ...params: unknown[]): number => Number(getSqlite().prepare(query).run(...params).lastInsertRowid);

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

const unifyRow = (): { status: string; details: UnifyDetails } => {
  const row = rows<{ status: string; details: string }>('SELECT status, details FROM data_conversions WHERE name = ?', CATALOG_UNIFY_NAME)[0];
  return { status: row.status, details: JSON.parse(row.details) };
};

// ---------------------------------------------------------------- dữ liệu cũ

interface Legacy {
  fnDegree: number; fnOther: number; fnGone: number;
  degree: number; form: number; otherDegree: number; goneCatalog: number;
  items: Record<string, number>;
  fields: Record<string, number>;
  records: Record<string, number>;
  position: number;
  groups: number[];
  employee: number;
}

/**
 * Dữ liệu cũ đủ trường hợp: 2 chức năng cùng có "Loại bằng" (tên trùng), chức năng + danh mục + trường + bản ghi đã xóa mềm,
 * mục ẩn/đã xóa/mã khác hoa-thường, giá trị mồ côi, nguồn tiêu chí + bậc, nguồn kinh nghiệm, tiêu chuẩn có nhóm khoa/phòng.
 */
function insertLegacy(): Legacy {
  const unit = run("INSERT INTO units (code, name) VALUES ('U', 'Đơn vị')");
  const dept = run('INSERT INTO departments (unit_id, code, name) VALUES (?, ?, ?)', unit, 'K1', 'Khoa 1');
  const type = run("INSERT INTO lookup_items (type, code, name) VALUES ('EMPLOYEE_TYPE', 'VC', 'Viên chức')");
  const position = run("INSERT INTO lookup_items (type, code, name, rank_level) VALUES ('POSITION', 'TK', 'Trưởng khoa', 3)");
  const employee = run(
    `INSERT INTO employees (full_name, staff_code, gender, date_of_birth, unit_id, department_id, employee_type_id, search_text)
     VALUES ('A', 'A1', 'MALE', '1990-01-01', ?, ?, ?, 'a')`, unit, dept, type);
  const admin = run("INSERT INTO users (username, full_name, password_hash, role) VALUES ('ad', 'Admin', 'h', 'ADMIN')");

  const fnDegree = run("INSERT INTO functions (code, name) VALUES ('trinh_do', 'Trình độ')");
  const fnOther = run("INSERT INTO functions (code, name) VALUES ('khac', 'Khác')");
  const fnGone = run("INSERT INTO functions (code, name, deleted_at) VALUES ('2024_cu', 'Chức năng cũ', '2025-01-01T00:00:00.000Z')");
  const degree = run("INSERT INTO function_catalogs (function_id, name, created_by, updated_by) VALUES (?, 'Loại bằng', ?, ?)", fnDegree, admin, admin);
  const form = run("INSERT INTO function_catalogs (function_id, name) VALUES (?, 'Hình thức')", fnDegree);
  const otherDegree = run("INSERT INTO function_catalogs (function_id, name) VALUES (?, 'Loại bằng')", fnOther);
  const goneCatalog = run("INSERT INTO function_catalogs (function_id, name, deleted_at) VALUES (?, 'Đã xóa', '2025-02-01T00:00:00.000Z')", fnGone);

  const item = (catalog: number, code: string, name: string, sort: number, extra = '') =>
    run(`INSERT INTO function_catalog_items (catalog_id, code, name, sort_order, is_active, deleted_at, created_by) VALUES (?, ?, ?, ?, ${extra || '1, NULL'}, ?)`, catalog, code, name, sort, admin);
  const items: Record<string, number> = {
    daihoc: item(degree, 'DAIHOC', 'Đại học', 1), ths: item(degree, 'THS', 'Thạc sĩ', 2), thsLower: item(degree, 'ths', 'thạc sĩ (viết thường)', 3),
    hidden: item(degree, 'CKI', 'Chuyên khoa I', 4, '0, NULL'), deleted: item(degree, 'CU', 'Mục cũ', 5, "0, '2025-03-01T00:00:00.000Z'"),
    chinhquy: item(form, 'CQ', 'Chính quy', 1), other: item(otherDegree, 'DAIHOC', 'Đại học (khác)', 1), gone: item(goneCatalog, 'X', 'Mục của danh mục đã xóa', 1),
  };

  const field = (fn: number, key: string, label: string, kind: string, filterable: number, options: object, deletedAt: string | null = null) =>
    run('INSERT INTO function_fields (function_id, key, label, type, filterable, options, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)', fn, key, label, kind, filterable, JSON.stringify(options), deletedAt);
  const fields: Record<string, number> = {
    loai: field(fnDegree, 'loai_bang', 'Loại bằng', 'catalog', 1, { catalogId: degree }),
    hinh: field(fnDegree, 'hinh_thuc', 'Hình thức', 'catalog', 0, { catalogId: form }),
    ten: field(fnDegree, 'chuyen_nganh', 'Chuyên ngành', 'text', 1, {}),
    oldLoai: field(fnDegree, 'loai_cu', 'Loại cũ', 'catalog', 1, { catalogId: degree }, '2025-01-01T00:00:00.000Z'),
    otherLoai: field(fnOther, 'loai_bang', 'Loại bằng', 'catalog', 1, { catalogId: otherDegree }),
    goneLoai: field(fnGone, 'loai', 'Loại', 'catalog', 0, { catalogId: goneCatalog }),
  };

  const record = (fn: number, data: object, filterFieldKey: string | null, extra = '') => {
    const id = run(`INSERT INTO function_records (function_id, employee_id, data, search_text, version, updated_by${extra ? ', deleted_at' : ''}) VALUES (?, ?, ?, 'cu', 7, ?${extra ? ', ?' : ''})`,
      ...[fn, employee, JSON.stringify(data), admin, ...(extra ? [extra] : [])]);
    if (filterFieldKey) {
      const fieldId = fields[filterFieldKey];
      const value = (data as Record<string, unknown>)[(rows<{ key: string }>('SELECT key FROM function_fields WHERE id = ?', fieldId)[0]).key];
      if (typeof value === 'number') run('INSERT INTO record_filter_values (record_id, field_id, employee_id, v_num) VALUES (?, ?, ?, ?)', id, fieldId, employee, value);
    }
    return id;
  };
  const records: Record<string, number> = {
    a: record(fnDegree, { loai_bang: items.daihoc, hinh_thuc: items.chinhquy, chuyen_nganh: 'Nội' }, 'loai'),
    b: record(fnDegree, { loai_bang: items.ths, loai_cu: items.hidden }, 'loai'),
    orphan: record(fnDegree, { loai_bang: items.other, hinh_thuc: 999_999 }, 'loai'),
    deleted: record(fnDegree, { loai_bang: items.deleted }, 'loai', '2025-04-01T00:00:00.000Z'),
    other: record(fnOther, { loai_bang: items.other }, 'otherLoai'),
    noValue: record(fnDegree, { chuyen_nganh: 'Ngoại' }, null),
  };

  // Nguồn tiêu chí, bậc, tiêu chuẩn (5 bảng quy hoạch).
  const ranks = [['PRO', items.daihoc, 3], ['PRO', items.ths, 4], ['POLITICAL', items.chinhquy, 1]] as const;
  run("INSERT INTO criteria_sources (criterion, function_id, field_id) VALUES ('PRO', ?, ?)", fnDegree, fields.loai);
  run("INSERT INTO criteria_sources (criterion, function_id, field_id) VALUES ('POLITICAL', ?, ?)", fnDegree, fields.hinh);
  for (const [criterion, id, rank] of ranks) run('INSERT INTO criteria_item_ranks (criterion, catalog_item_id, rank_value) VALUES (?, ?, ?)', criterion, id, rank);
  const fieldMap = { fromFieldId: fields.ten, toFieldId: fields.ten, positionFieldId: fields.ten, typeFieldId: fields.loai, excludedTypeItemIds: [items.ths, items.hidden] };
  run("INSERT INTO criteria_sources (criterion, function_id, field_id, field_map) VALUES ('EXPERIENCE', ?, NULL, ?)", fnDegree, JSON.stringify(fieldMap));

  const g1 = run("INSERT INTO position_standard_groups (position_id, is_default, name, min_political_item_id, version, updated_by) VALUES (?, 1, 'Mặc định', ?, 4, ?)", position, items.chinhquy, admin);
  const g2 = run("INSERT INTO position_standard_groups (position_id, is_default, name, sort_order) VALUES (?, 0, 'Nhóm 2', 1)", position);
  run('INSERT INTO position_standard_group_departments (group_id, position_id, department_id) VALUES (?, ?, ?)', g2, position, dept);
  run('INSERT INTO position_standard_pro_options (group_id, slot, min_item_id) VALUES (?, 1, ?), (?, 2, ?)', g1, items.daihoc, g1, items.ths);
  run('INSERT INTO position_standard_pro_majors (group_id, slot, catalog_item_id) VALUES (?, 1, ?)', g1, items.thsLower);
  run("INSERT INTO position_standard_certs (group_id, cert_group, catalog_item_id) VALUES (?, 'ANY', ?), (?, 'ALL', ?)", g1, items.daihoc, g2, items.hidden);
  return { fnDegree, fnOther, fnGone, degree, form, otherDegree, goneCatalog, items, fields, records, position, groups: [g1, g2], employee };
}

const dump = (table: string): Row[] => rows(`SELECT * FROM ${table} ORDER BY rowid`);

// ---------------------------------------------------------------- đặt mã/tên

describe('DM-B02 đặt mã và tên danh mục', () => {
  it('slugCatalogCode: bỏ dấu, in hoa, ký tự lạ → _, ≤ 50, bắt đầu bằng số → DM_, đúng mẫu mã', () => {
    expect(slugCatalogCode('trinh_do_chuyen_mon', 'Loại bằng')).toBe('TRINH_DO_CHUYEN_MON_LOAI_BANG');
    expect(slugCatalogCode('2024_cu', 'Đã  xóa!!')).toBe('DM_2024_CU_DA_XOA');
    expect(slugCatalogCode('a', '---')).toBe('DM_A');
    expect(slugCatalogCode('', '')).toBe('DM_MUC');
    const long = slugCatalogCode('x'.repeat(40), 'y'.repeat(40));
    expect(long).toHaveLength(50);
    for (const code of [slugCatalogCode('qtct', 'Loại'), slugCatalogCode('9', '9'), long]) expect(code).toMatch(/^[A-Z][A-Z0-9_]{1,49}$/);
  });

  it('uniqueCatalogCode: hậu tố _2, _3, cắt để ≤ 50; uniqueCatalogName: "(chức năng)" rồi số', () => {
    const base = 'A'.repeat(50);
    const taken = new Set(['ABC', 'ABC_2', base]);
    expect(uniqueCatalogCode('ABC', taken)).toBe('ABC_3');
    expect(uniqueCatalogCode('XYZ', taken)).toBe('XYZ');
    const cut = uniqueCatalogCode(base, taken);
    expect(cut).toHaveLength(50);
    expect(cut.endsWith('_2')).toBe(true);
    const names = new Set(['loai bang']);
    expect(uniqueCatalogName('Loại bằng', 'Khác', names)).toBe('Loại bằng (Khác)');
    names.add('loai bang (khac)');
    expect(uniqueCatalogName('LOẠI BẰNG', 'Khác', names)).toBe('LOẠI BẰNG (Khác) 2');
    expect(uniqueCatalogName('Mới', 'Khác', names)).toBe('Mới');
  });
});

// ---------------------------------------------------------------- chuyển đổi

describe('DM-B02 chuyển đổi CATALOG_UNIFY_V1 trên DB cũ', () => {
  it('danh mục, mục, trường, bản ghi, chỉ mục lọc và 5 bảng quy hoạch được chuyển; bảng cũ còn nguyên', async () => {
    await migrateTo008();
    const L = insertLegacy();
    const oldCatalogs = dump('function_catalogs');
    const oldItems = dump('function_catalog_items');
    const oldVersions = rows('SELECT id, version, updated_by, updated_at, search_text, deleted_at FROM function_records ORDER BY id');
    const systemItems = () => rows("SELECT id, type, code, name, sort_order, is_active, rank_level, created_at, updated_at, deleted_at FROM lookup_items WHERE type IN ('EMPLOYEE_TYPE','POSITION') ORDER BY id");
    const oldSystemItems = systemItems();
    const oldEmployees = dump('employees');
    const oldDepartments = dump('position_standard_group_departments');

    expect(await migrateToLatest(getDb())).toEqual(['009_dynamic_catalogs', '010_training', '011_training_reports']);
    expect(await migrateToLatest(getDb())).toEqual([]);

    // Danh mục: 15 hệ thống + 4 danh mục FUNCTION (kể cả của chức năng đã xóa), mã slug + hậu tố, tên trùng đổi theo P5.
    const functionCatalogs = rows('SELECT code, name, origin, origin_function_id, is_system, is_active, deleted_at, created_by FROM lookup_catalogs WHERE origin = \'FUNCTION\' ORDER BY id');
    expect(functionCatalogs).toEqual([
      { code: 'TRINH_DO_LOAI_BANG', name: 'Loại bằng', origin: 'FUNCTION', origin_function_id: L.fnDegree, is_system: 0, is_active: 1, deleted_at: null, created_by: expect.any(Number) },
      { code: 'TRINH_DO_HINH_THUC', name: 'Hình thức', origin: 'FUNCTION', origin_function_id: L.fnDegree, is_system: 0, is_active: 1, deleted_at: null, created_by: null },
      { code: 'KHAC_LOAI_BANG', name: 'Loại bằng (Khác)', origin: 'FUNCTION', origin_function_id: L.fnOther, is_system: 0, is_active: 1, deleted_at: null, created_by: null },
      { code: 'DM_2024_CU_DA_XOA', name: 'Đã xóa', origin: 'FUNCTION', origin_function_id: L.fnGone, is_system: 0, is_active: 1, deleted_at: '2025-02-01T00:00:00.000Z', created_by: null },
    ]);
    expect(count('lookup_catalogs', 'is_system = 1')).toBe(16); // 15 loại cũ + LOAI_HINH_DAO_TAO (010)

    // Mục: chép đủ (kể cả ẩn/xóa mềm/mã khác hoa-thường), giữ mã/tên/thứ tự/ẩn/xóa/người tạo; id hệ thống không đổi.
    const map = rows<{ old_item_id: number; new_item_id: number; old_catalog_id: number; new_catalog_id: number }>('SELECT * FROM catalog_item_map ORDER BY old_item_id');
    expect(map.map((m) => m.old_item_id)).toEqual(oldItems.map((i) => i.id));
    for (const old of oldItems) {
      const mapped = map.find((m) => m.old_item_id === old.id)!;
      const created = rows('SELECT type, code, name, sort_order, is_active, deleted_at, created_by, data, version FROM lookup_items WHERE id = ?', mapped.new_item_id)[0];
      expect(created).toMatchObject({ code: old.code, name: old.name, sort_order: old.sort_order, is_active: old.is_active, deleted_at: old.deleted_at, created_by: old.created_by, data: '{}', version: 1 });
      expect(rows('SELECT code FROM lookup_catalogs WHERE id = ?', mapped.new_catalog_id)[0].code).toBe(created.type);
    }
    expect(systemItems()).toEqual(oldSystemItems);
    expect(dump('employees')).toEqual(oldEmployees);
    expect(rows("SELECT search_text FROM lookup_items WHERE id = ?", map.find((m) => m.old_item_id === L.items.daihoc)!.new_item_id)[0].search_text).toBe('daihoc dai hoc');

    // Trường: catalog → lookup (kể cả đã xóa), giữ filterable/required/show_in_list; không còn trường catalog.
    expect(count('function_fields', "type = 'catalog'")).toBe(0);
    const fieldsAfter = rows<{ id: number; type: string; options: string; deleted_at: string | null; filterable: number }>("SELECT id, type, options, deleted_at, filterable FROM function_fields WHERE type = 'lookup' ORDER BY id");
    expect(fieldsAfter.map((f) => [f.id, JSON.parse(f.options)])).toEqual([
      [L.fields.loai, { lookupType: 'TRINH_DO_LOAI_BANG' }], [L.fields.hinh, { lookupType: 'TRINH_DO_HINH_THUC' }], [L.fields.oldLoai, { lookupType: 'TRINH_DO_LOAI_BANG' }],
      [L.fields.otherLoai, { lookupType: 'KHAC_LOAI_BANG' }], [L.fields.goneLoai, { lookupType: 'DM_2024_CU_DA_XOA' }],
    ]);
    expect(fieldsAfter.find((f) => f.id === L.fields.oldLoai)?.deleted_at).toBe('2025-01-01T00:00:00.000Z');
    const newId = (oldId: number): number => map.find((m) => m.old_item_id === oldId)!.new_item_id;

    // Bản ghi (kể cả đã xóa): id mới; version/updated_*/search_text/deleted_at giữ nguyên; giá trị mồ côi giữ số cũ.
    const data = (key: string): Row => JSON.parse(rows<{ data: string }>('SELECT data FROM function_records WHERE id = ?', L.records[key])[0].data);
    expect(data('a')).toEqual({ loai_bang: newId(L.items.daihoc), hinh_thuc: newId(L.items.chinhquy), chuyen_nganh: 'Nội' });
    expect(data('b')).toEqual({ loai_bang: newId(L.items.ths), loai_cu: newId(L.items.hidden) });
    expect(data('deleted')).toEqual({ loai_bang: newId(L.items.deleted) });
    expect(data('orphan')).toEqual({ loai_bang: L.items.other, hinh_thuc: 999_999 });
    expect(data('other')).toEqual({ loai_bang: newId(L.items.other) });
    expect(data('noValue')).toEqual({ chuyen_nganh: 'Ngoại' });
    expect(rows('SELECT id, version, updated_by, updated_at, search_text, deleted_at FROM function_records ORDER BY id')).toEqual(oldVersions);

    // Chỉ mục lọc dựng lại theo id mới (chỉ bản ghi chưa xóa, chỉ trường filterable).
    const filters = rows<{ field_id: number; v_num: number }>('SELECT field_id, v_num FROM record_filter_values WHERE field_id IN (?, ?) ORDER BY field_id, v_num', L.fields.loai, L.fields.otherLoai);
    expect(filters).toEqual([
      { field_id: L.fields.loai, v_num: Math.min(newId(L.items.daihoc), newId(L.items.ths)) },
      { field_id: L.fields.loai, v_num: Math.max(newId(L.items.daihoc), newId(L.items.ths)) },
      { field_id: L.fields.loai, v_num: L.items.other },
      { field_id: L.fields.otherLoai, v_num: newId(L.items.other) },
    ].sort((a, b) => a.field_id - b.field_id || a.v_num - b.v_num));

    // 5 bảng quy hoạch + field_map.
    expect(rows('SELECT criterion, catalog_item_id, rank_value FROM criteria_item_ranks ORDER BY criterion, catalog_item_id')).toEqual([
      { criterion: 'POLITICAL', catalog_item_id: newId(L.items.chinhquy), rank_value: 1 },
      ...[[L.items.daihoc, 3], [L.items.ths, 4]].map(([id, rank]) => ({ criterion: 'PRO', catalog_item_id: newId(id), rank_value: rank })).sort((a, b) => a.catalog_item_id - b.catalog_item_id),
    ]);
    const groups = rows('SELECT id, position_id, is_default, name, min_political_item_id, version, updated_by FROM position_standard_groups ORDER BY id');
    expect(groups).toEqual([
      { id: L.groups[0], position_id: L.position, is_default: 1, name: 'Mặc định', min_political_item_id: newId(L.items.chinhquy), version: 4, updated_by: expect.any(Number) },
      { id: L.groups[1], position_id: L.position, is_default: 0, name: 'Nhóm 2', min_political_item_id: null, version: 1, updated_by: null },
    ]);
    expect(rows('SELECT group_id, slot, min_item_id FROM position_standard_pro_options ORDER BY slot')).toEqual([
      { group_id: L.groups[0], slot: 1, min_item_id: newId(L.items.daihoc) }, { group_id: L.groups[0], slot: 2, min_item_id: newId(L.items.ths) },
    ]);
    expect(rows('SELECT group_id, slot, catalog_item_id FROM position_standard_pro_majors')).toEqual([{ group_id: L.groups[0], slot: 1, catalog_item_id: newId(L.items.thsLower) }]);
    expect(rows('SELECT group_id, cert_group, catalog_item_id FROM position_standard_certs ORDER BY group_id')).toEqual([
      { group_id: L.groups[0], cert_group: 'ANY', catalog_item_id: newId(L.items.daihoc) }, { group_id: L.groups[1], cert_group: 'ALL', catalog_item_id: newId(L.items.hidden) },
    ]);
    expect(dump('position_standard_group_departments')).toEqual(oldDepartments);
    expect(JSON.parse(rows<{ field_map: string }>("SELECT field_map FROM criteria_sources WHERE criterion = 'EXPERIENCE'")[0].field_map)).toMatchObject({
      typeFieldId: L.fields.loai, excludedTypeItemIds: [newId(L.items.ths), newId(L.items.hidden)],
    });
    for (const table of ['criteria_item_ranks_old', 'position_standard_groups_old', 'position_standard_pro_options_old', 'position_standard_pro_majors_old', 'position_standard_certs_old']) {
      expect(rows("SELECT name FROM sqlite_master WHERE name = ?", table)).toEqual([]);
    }

    // Bảng cũ giữ nguyên; trạng thái + thống kê + audit; foreign_key_check rỗng.
    expect(dump('function_catalogs')).toEqual(oldCatalogs);
    expect(dump('function_catalog_items')).toEqual(oldItems);
    expect(rows('PRAGMA foreign_key_check')).toEqual([]);
    const { status, details } = unifyRow();
    expect(status).toBe('DONE');
    expect(details).toMatchObject({ catalogs: 4, items: 8, fields: 5, orphanValues: 2, excludedTypeItemsMapped: 2 });
    expect(details.records).toBe(4);
    expect(details.renamedCatalogs).toEqual([{ code: 'KHAC_LOAI_BANG', from: 'Loại bằng', to: 'Loại bằng (Khác)' }]);
    expect(details.caseDuplicateItemCodes).toEqual([{ catalog: 'TRINH_DO_LOAI_BANG', codes: ['THS', 'ths'] }]);
    // 009 ghi 1 dòng tóm tắt; 010 (chuyển bản ghi đào tạo thành lớp, DT-B09) ghi thêm 1 dòng.
    expect(rows<{ after: string }>("SELECT action, after FROM audit_logs WHERE entity = 'dataConversion' ORDER BY id").map((r) => [JSON.parse(r.after).name]))
      .toEqual([[CATALOG_UNIFY_NAME], ['TRAINING_FROM_RECORDS_V1']]);
  });

  it('chạy lại không đổi: runCatalogUnify trả ALREADY, không ghi gì', async () => {
    await migrateTo008();
    insertLegacy();
    await migrateToLatest(getDb());
    const before = { catalogs: dump('lookup_catalogs'), items: dump('lookup_items'), map: dump('catalog_item_map'), records: dump('function_records'), conv: dump('data_conversions'), audit: dump('audit_logs') };
    const report = await getDb().transaction().execute((tx) => runCatalogUnify(tx));
    expect(report.status).toBe('ALREADY');
    expect({ catalogs: dump('lookup_catalogs'), items: dump('lookup_items'), map: dump('catalog_item_map'), records: dump('function_records'), conv: dump('data_conversions'), audit: dump('audit_logs') }).toEqual(before);
  });

  it('tiêm lỗi giữa chừng → ROLLBACK toàn bộ migration, DB y nguyên; hết lỗi thì chạy lại thành công', async () => {
    await migrateTo008();
    insertLegacy();
    getSqlite().exec("CREATE TRIGGER boom BEFORE UPDATE ON function_records BEGIN SELECT RAISE(ABORT, 'tiem loi'); END");
    const tables = ['lookup_items', 'function_fields', 'function_records', 'record_filter_values', 'criteria_item_ranks', 'position_standard_groups', 'position_standard_pro_options',
      'position_standard_pro_majors', 'position_standard_certs', 'criteria_sources', 'import_jobs', 'data_conversions', 'audit_logs', 'function_catalog_items'];
    const before = Object.fromEntries(tables.map((t) => [t, dump(t)]));
    const schemaBefore = rows('SELECT type, name, sql FROM sqlite_master ORDER BY name');

    await expect(migrateToLatest(getDb())).rejects.toThrow(/CATALOG_UNIFY_V1.*ROLLBACK.*restore\.cmd/s);

    expect(Object.fromEntries(tables.map((t) => [t, dump(t)]))).toEqual(before);
    expect(rows('SELECT type, name, sql FROM sqlite_master ORDER BY name')).toEqual(schemaBefore);
    expect(rows("SELECT name FROM kysely_migration WHERE name = '009_dynamic_catalogs'")).toEqual([]);
    expect(rows('PRAGMA foreign_key_check')).toEqual([]);

    getSqlite().exec('DROP TRIGGER boom');
    expect(await migrateToLatest(getDb())).toEqual(['009_dynamic_catalogs', '010_training', '011_training_reports']);
    expect(unifyRow().status).toBe('DONE');
  });

  it('cài mới (DB trống): NOT_NEEDED, 5 bảng quy hoạch dựng lại dùng được, không có bảng tạm', async () => {
    await migrateTo008();
    await migrateToLatest(getDb());
    expect(unifyRow().status).toBe('NOT_NEEDED');
    expect(count('lookup_catalogs')).toBe(16);
    expect(count('catalog_item_map')).toBe(0);
    for (const table of ['criteria_item_ranks', 'position_standard_groups', 'position_standard_pro_options', 'position_standard_pro_majors', 'position_standard_certs']) {
      expect(count(table)).toBe(0);
      expect(rows('SELECT name FROM sqlite_master WHERE name = ?', `${table}_old`)).toEqual([]);
    }
    const position = run("INSERT INTO lookup_items (type, code, name, rank_level) VALUES ('POSITION', 'P', 'P', 2)");
    const item = run("INSERT INTO lookup_items (type, code, name) VALUES ('X', 'A', 'A')");
    const group = run("INSERT INTO position_standard_groups (position_id, is_default, name, min_political_item_id) VALUES (?, 1, 'g', ?)", position, item);
    run('INSERT INTO position_standard_pro_options (group_id, slot, min_item_id) VALUES (?, 1, ?)', group, item);
    run('INSERT INTO position_standard_pro_majors (group_id, slot, catalog_item_id) VALUES (?, 1, ?)', group, item);
    expect(() => run('INSERT INTO position_standard_pro_majors (group_id, slot, catalog_item_id) VALUES (?, 2, ?)', group, item)).toThrow(/FOREIGN KEY/);
    expect(() => run("INSERT INTO criteria_item_ranks (criterion, catalog_item_id, rank_value) VALUES ('PRO', ?, 21)", item)).toThrow(/CHECK/);
  });

  it('DB đã có dữ liệu nhưng chưa có danh mục riêng: DONE với số 0, tên không đổi', async () => {
    await migrateTo008();
    run("INSERT INTO lookup_items (type, code, name) VALUES ('EMPLOYEE_TYPE', 'VC', 'Viên chức')");
    run("INSERT INTO functions (code, name) VALUES ('f', 'F')");
    await migrateToLatest(getDb());
    expect(unifyRow()).toMatchObject({ status: 'DONE', details: { catalogs: 0, items: 0, fields: 0, records: 0, orphanValues: 0 } });
  });
});

// ---------------------------------------------------------------- dry-run

describe('DM-B02 dry-run', () => {
  it('báo cáo danh mục sẽ tạo, tên đổi, mã trùng hoa/thường, giá trị mồ côi; KHÔNG ghi CSDL thật', async () => {
    await migrateTo008();
    insertLegacy();
    const schemaBefore = rows('SELECT type, name, sql FROM sqlite_master ORDER BY name');
    const tables = ['lookup_items', 'function_fields', 'function_records', 'criteria_item_ranks', 'position_standard_groups', 'data_conversions', 'audit_logs', 'kysely_migration'];
    const before = Object.fromEntries(tables.map((t) => [t, dump(t)]));

    const report = await dryRunCatalogUnify();
    expect(report.status).toBe('DONE');
    expect(report.details).toMatchObject({ catalogs: 4, items: 8, fields: 5, orphanValues: 2 });
    const lines = formatUnifyReport(report);
    expect(lines.join('\n')).toContain('TRINH_DO_LOAI_BANG\tLoại bằng\t5 mục');
    expect(lines.join('\n')).toContain('KHAC_LOAI_BANG: "Loại bằng" -> "Loại bằng (Khác)"');
    expect(lines.join('\n')).toContain('TRINH_DO_LOAI_BANG: THS, ths');
    expect(lines[0]).toContain('giá trị mồ côi: 2');

    expect(Object.fromEntries(tables.map((t) => [t, dump(t)]))).toEqual(before);
    expect(rows('SELECT type, name, sql FROM sqlite_master ORDER BY name')).toEqual(schemaBefore);

    await migrateToLatest(getDb());
    expect((await dryRunCatalogUnify()).status).toBe('ALREADY');
  });

  it('DB trống → NOT_NEEDED', async () => {
    await migrateTo008();
    expect((await dryRunCatalogUnify()).status).toBe('NOT_NEEDED');
    expect(formatUnifyReport({ status: 'NOT_NEEDED', reason: 'Cài mới' })[0]).toContain('NOT_NEEDED');
  });
});

// ---------------------------------------------------------------- so sánh trước/sau trên seed:demo

type Names = (id: number) => string;

/** Thay id mục trong kết quả bằng tên mục để so sánh trước/sau (id đổi, tên giữ nguyên). */
function canonical(value: unknown, nameOf: Names): unknown {
  const idKeys = new Set(['minItemId', 'minPoliticalItemId']);
  const listKeys = new Set(['majorItemIds', 'certAnyItemIds', 'certAllItemIds']);
  if (Array.isArray(value)) return value.map((v) => canonical(v, nameOf));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, v]) => {
    if (idKeys.has(key) && typeof v === 'number') return [key, nameOf(v)];
    if (listKeys.has(key) && Array.isArray(v)) return [key, (v as number[]).map(nameOf).sort()];
    return [key, canonical(v, nameOf)];
  }));
}

/** Mục của trường danh mục theo giai đoạn: trước = function_catalog_items, sau = lookup_items của danh mục thống nhất. */
function itemsOfField(field: { type: string; options: string }): { id: number; code: string; name: string }[] {
  const options = JSON.parse(field.options) as { catalogId?: number; lookupType?: string };
  return field.type === 'catalog'
    ? rows('SELECT id, code, name FROM function_catalog_items WHERE catalog_id = ? AND deleted_at IS NULL ORDER BY id', options.catalogId)
    : rows('SELECT id, code, name FROM lookup_items WHERE type = ? AND deleted_at IS NULL ORDER BY id', options.lookupType);
}

async function runtimeSnapshot(nameOf: Names) {
  const positions = rows<{ id: number }>("SELECT id FROM lookup_items WHERE type = 'POSITION' AND rank_level IS NOT NULL ORDER BY id");
  const departments = rows<{ id: number }>('SELECT id FROM departments ORDER BY id').slice(0, 4);
  const review: unknown[] = [];
  for (const position of positions) {
    for (const department of departments) {
      review.push(canonical(await reviewPlanning({ positionId: position.id, departmentId: department.id, includeExpired: true, includeLeft: true }), nameOf));
    }
  }
  const catalogFields = rows<{ id: number; key: string; type: string; options: string; function_code: string }>(
    `SELECT ff.id, ff.key, ff.type, ff.options, f.code AS function_code FROM function_fields ff JOIN functions f ON f.id = ff.function_id
     WHERE ff.deleted_at IS NULL AND ff.filterable = 1 AND ff.type IN ('catalog', 'lookup') ORDER BY ff.id`)
    .filter((f) => f.type === 'catalog' || !(JSON.parse(f.options).lookupType in LOOKUP_SYSTEM));
  const filters: Record<string, number[]> = {};
  const stats: Record<string, unknown> = {};
  for (const field of catalogFields) {
    for (const item of itemsOfField(field)) {
      const { qb } = await buildEmployeeFilterQuery({ status: 'ALL', [`ff.${field.id}`]: String(item.id) } as never);
      filters[`${field.function_code}.${field.key}=${item.code}`] = (await qb.select('id').orderBy('id').execute()).map((r) => r.id);
    }
    const result = await getFunctionFieldStats(field.id, undefined);
    stats[`${field.function_code}.${field.key}`] = { ...result, items: result.items.map(({ code, name, count: n }) => ({ code, name, count: n })) };
  }
  return { review, standards: canonical(await listStandards(), nameOf), filters, stats };
}

const LOOKUP_SYSTEM: Record<string, true> = Object.fromEntries([
  'POSITION', 'PROFESSIONAL_TITLE', 'EMPLOYEE_TYPE', 'LABOR_TYPE', 'MAIN_JOB', 'ETHNICITY', 'NATIONALITY', 'RELIGION', 'ISSUE_PLACE', 'MARITAL_STATUS',
  'EDUCATION_LEVEL', 'MEDICAL_SPECIALTY_TYPE', 'SPECIALTY_GROUP', 'STATE_MGMT_GROUP', 'LEADERSHIP_GROUP',
].map((t) => [t, true]));

/** Seed cũ (danh mục riêng ở function_catalogs) trên DB phiên bản 008, như bản cài trước nâng cấp. */
async function seedLegacyDemo(): Promise<void> {
  await seedLookups();
  await getDb().transaction().execute(async (tx) => {
    for (const [index, spec] of DEFAULT_FUNCTIONS.entries()) await insertFunctionSpec(tx, spec, index + 1, 'LEGACY');
    await applyPlanningDefaults(tx, 'LEGACY');
  });
  await seedDemo();
  await seedDemoPlanning();
}

describe('DM-B02 so sánh trước/sau nâng cấp trên dữ liệu seed:demo', () => {
  it('rà soát tiêu chuẩn quy hoạch, danh sách lọc ff., thống kê theo trường danh mục, tiêu chuẩn chức vụ: giống hệt', async () => {
    await migrateTo008();
    await seedLegacyDemo();
    expect(count('function_catalogs')).toBeGreaterThan(0);
    const oldNames = new Map(rows<{ id: number; name: string }>('SELECT id, name FROM function_catalog_items').map((i) => [i.id, i.name]));
    const before = await runtimeSnapshot((id) => oldNames.get(id) ?? `?${id}`);

    expect(await migrateToLatest(getDb())).toEqual(['009_dynamic_catalogs', '010_training', '011_training_reports']);
    expect(unifyRow().status).toBe('DONE');
    expect(rows('PRAGMA foreign_key_check')).toEqual([]);
    const newNames = new Map(rows<{ id: number; name: string }>('SELECT id, name FROM lookup_items').map((i) => [i.id, i.name]));
    const after = await runtimeSnapshot((id) => newNames.get(id) ?? `?${id}`);

    // Không rỗng: có người đạt/chưa đạt, có bộ lọc và thống kê.
    const persons = (before.review as { qualified: { sameDepartment: unknown[]; equivalentElsewhere: unknown[] }; notQualified: unknown[] }[])
      .reduce((n, r) => n + r.qualified.sameDepartment.length + r.qualified.equivalentElsewhere.length + r.notQualified.length, 0);
    expect(persons).toBeGreaterThan(10);
    expect(Object.keys(before.filters).length).toBeGreaterThan(10);
    expect(Object.values(before.filters).some((ids) => ids.length > 0)).toBe(true);
    expect(JSON.stringify(before.review)).not.toContain('"?');
    expect(JSON.stringify(before.standards)).not.toContain('"?');

    expect(after.standards).toEqual(before.standards);
    expect(after.filters).toEqual(before.filters);
    expect(after.stats).toEqual(before.stats);
    expect(after.review).toEqual(before.review);
  }, 120_000);
});

describe('DM-B02 hiệu năng trên dữ liệu seed:large', () => {
  it('chuyển đổi (3.000 nhân sự, ~30.000 bản ghi QTCT, ~6.000 mục quy hoạch) trong ≤ 15 giây, foreign_key_check rỗng', async () => {
    await migrateTo008();
    await seedLookups();
    await getDb().transaction().execute(async (tx) => {
      for (const [index, spec] of DEFAULT_FUNCTIONS.entries()) await insertFunctionSpec(tx, spec, index + 1, 'LEGACY');
      await applyPlanningDefaults(tx, 'LEGACY');
    });
    await seedLarge();
    await seedLargePlanning();
    expect(count('function_records')).toBeGreaterThan(20_000);

    const started = Date.now();
    expect(await migrateToLatest(getDb())).toEqual(['009_dynamic_catalogs', '010_training', '011_training_reports']);
    const elapsed = Date.now() - started;
    expect(unifyRow().status).toBe('DONE');
    expect(rows('PRAGMA foreign_key_check')).toEqual([]);
    expect(count('function_fields', "type = 'catalog'")).toBe(0);
    expect(unifyRow().details.records).toBeGreaterThan(10_000);
    expect(elapsed).toBeLessThan(15_000);
  }, 300_000);
});
