/**
 * Đo hiệu năng danh mục tùy biến (PLAN-DANH-MUC mục 5): `npm run perf:catalogs -w backend`.
 * DB tạm với `seed:large` (3.000 nhân sự × ~10 bản ghi) + 10 danh mục × 5.000 biểu ghi (có trường liên kết, số, thông tin theo
 * liên kết) + 2 chức năng × 15.000 bản ghi (có/không có trường `lookup_attr`). Gọi API thật bằng supertest, MỘT kết nối
 * tuần tự (đo độ trễ từng yêu cầu, p95 trên 100 lần). Chuyển đổi đo riêng trên DB cũ (migration 008) cùng cỡ `seed:large`.
 * Đặt NODE_ENV=test để dùng móc đo từng pha nhập (chỉ có tác dụng trong tiến trình đo này).
 */
process.env.NODE_ENV = 'test';

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { Migrator } from 'kysely';
import pino from 'pino';
import request from 'supertest';
import { createApp } from '../../src/app';
import { parseConfig } from '../../src/config';
import { closeDb, getDb, getSqlite, openDb } from '../../src/db/connection';
import { migrateToLatest } from '../../src/db/migrations';
import { migration001Core } from '../../src/db/migrations/001_core';
import { migration002Functions } from '../../src/db/migrations/002_functions';
import { migration003Import } from '../../src/db/migrations/003_import';
import { migration004ListPerformance } from '../../src/db/migrations/004_list_performance';
import { migration005Planning } from '../../src/db/migrations/005_planning';
import { migration006CertGroupsPurge } from '../../src/db/migrations/006_cert_groups_purge';
import { migration007CertFromFunction } from '../../src/db/migrations/007_cert_from_function';
import { migration008StandardGroups } from '../../src/db/migrations/008_standard_groups';
import { seedLookups, seedBase } from '../../src/db/seed/base';
import { insertFunctionSpec } from '../../src/db/seed/function-insert';
import { DEFAULT_FUNCTIONS } from '../../src/db/seed/functions';
import { seedLarge, seedLargePlanning } from '../../src/db/seed/large';
import { applyPlanningDefaults } from '../../src/db/seed/planning-defaults';
import { normalize } from '../../src/lib/normalize';
import { CSRF_HEADER, CSRF_VALUE } from '../../src/middleware/csrf';
import { hashPassword } from '../../src/modules/auth/password';
import type { ImportTestHooks } from '../../src/modules/import/types';
import { buildXlsx } from '../import-helpers';

const CATALOGS = 10;
const ITEMS_PER_CATALOG = 5000;
const GROUPS = 50;
const EMPLOYEES = 3000;
const RECORDS_PER_EMPLOYEE_PER_FUNCTION = 5;
const IMPORT_ROWS = 10_000;
const SAMPLES = 100;

interface Result { name: string; value: string; limit: string; ok: boolean }
const results: Result[] = [];
const report = (name: string, value: number, limit: number, unit: string, extra = ''): void => {
  results.push({ name, value: `${value.toFixed(unit === 's' ? 2 : 0)} ${unit}${extra}`, limit: `≤ ${limit} ${unit}`, ok: value <= limit });
};

const percentile = (samples: number[], p: number): number => {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
};

async function timed(times: number, call: (i: number) => PromiseLike<{ status: number }>): Promise<number[]> {
  const samples: number[] = [];
  for (let i = 0; i < times; i += 1) {
    const started = performance.now();
    const res = await call(i);
    samples.push(performance.now() - started);
    if (res.status !== 200) throw new Error(`Kỳ vọng 200, nhận ${res.status}`);
  }
  return samples;
}

const itemCode = (catalog: number, index: number): string => `C${String(catalog).padStart(2, '0')}-${String(index).padStart(4, '0')}`;

/** Danh mục nhóm + 10 danh mục lớn: mỗi biểu ghi có nhóm (liên kết), bậc, hệ số, tên nhóm (thông tin theo liên kết). */
function seedCatalogs(): { groupIds: number[]; firstCatalogCode: string; bigCatalogs: string[] } {
  const sqlite = getSqlite();
  const insertCatalog = sqlite.prepare("INSERT INTO lookup_catalogs (code, name, sort_order, is_active, is_system, origin) VALUES (?, ?, ?, 1, 0, 'CUSTOM')");
  const insertField = sqlite.prepare('INSERT INTO lookup_catalog_fields (catalog_id, key, label, type, sort_order, show_in_list, options) VALUES (?, ?, ?, ?, ?, 1, ?)');
  const insertItem = sqlite.prepare('INSERT INTO lookup_items (type, code, name, sort_order, data, search_text) VALUES (?, ?, ?, ?, ?, ?)');
  const groupIds: number[] = [];
  const bigCatalogs: string[] = [];
  sqlite.transaction(() => {
    insertCatalog.run('PF_NHOM', 'Nhóm hiệu năng', 1);
    for (let g = 0; g < GROUPS; g += 1) {
      groupIds.push(Number(insertItem.run('PF_NHOM', `G${String(g).padStart(2, '0')}`, `Nhóm ${g}`, g, '{}', `g${g} nhom ${g}`).lastInsertRowid));
    }
    for (let c = 1; c <= CATALOGS; c += 1) {
      const code = `PF_C${String(c).padStart(2, '0')}`;
      bigCatalogs.push(code);
      const catalogId = Number(insertCatalog.run(code, `Danh mục hiệu năng ${c}`, c + 1).lastInsertRowid);
      insertField.run(catalogId, 'nhom', 'Nhóm', 'lookup', 1, JSON.stringify({ lookupType: 'PF_NHOM' }));
      insertField.run(catalogId, 'bac', 'Bậc', 'number', 2, JSON.stringify({ integer: true, min: 1, max: 100 }));
      insertField.run(catalogId, 'he_so', 'Hệ số', 'number', 3, JSON.stringify({ min: 0, max: 100 }));
      insertField.run(catalogId, 'ten_nhom', 'Tên nhóm', 'lookup_attr', 4, JSON.stringify({ sourceFieldKey: 'nhom', targetFieldKey: 'name' }));
      for (let i = 0; i < ITEMS_PER_CATALOG; i += 1) {
        const group = groupIds[i % GROUPS];
        const data = { nhom: group, bac: (i % 20) + 1, he_so: 1 + (i % 20) * 0.33 };
        insertItem.run(code, itemCode(c, i), `Biểu ghi ${c}.${i}`, i, JSON.stringify(data), normalize(`${itemCode(c, i)} biểu ghi ${c}.${i} nhóm ${i % GROUPS}`));
      }
    }
  })();
  return { groupIds, firstCatalogCode: bigCatalogs[0], bigCatalogs };
}

/** 2 chức năng giống nhau; chỉ chức năng thứ nhất có trường `lookup_attr` (Hệ số). Mỗi nhân sự 5 bản ghi/chức năng. */
function seedFunctions(groupIds: number[], bacCatalog: string): { withAttr: number; withoutAttr: number; employeeIds: number[] } {
  const sqlite = getSqlite();
  const insertFn = sqlite.prepare("INSERT INTO functions (code, name, sort_order) VALUES (?, ?, ?)");
  const insertField = sqlite.prepare('INSERT INTO function_fields (function_id, key, label, type, required, sort_order, filterable, show_in_list, options) VALUES (?, ?, ?, ?, 0, ?, 0, 1, ?)');
  const insertRecord = sqlite.prepare('INSERT INTO function_records (function_id, employee_id, data, search_text) VALUES (?, ?, ?, ?)');
  const steps = sqlite.prepare('SELECT id, json_extract(data, \'$.nhom\') AS nhom FROM lookup_items WHERE type = ?').all(bacCatalog) as { id: number; nhom: number }[];
  const byGroup = new Map<number, number[]>();
  for (const step of steps) byGroup.set(step.nhom, [...(byGroup.get(step.nhom) ?? []), step.id]);
  const employeeIds = (sqlite.prepare('SELECT id FROM employees ORDER BY id LIMIT ?').all(EMPLOYEES) as { id: number }[]).map((r) => r.id);
  const ids: number[] = [];
  sqlite.transaction(() => {
    for (const [index, withAttr] of [true, false].entries()) {
      const fnId = Number(insertFn.run(withAttr ? 'pf_co_attr' : 'pf_khong_attr', withAttr ? 'Hiệu năng có thông tin theo liên kết' : 'Hiệu năng không có thông tin theo liên kết', 100 + index).lastInsertRowid);
      ids.push(fnId);
      insertField.run(fnId, 'nhom', 'Nhóm', 'lookup', 1, JSON.stringify({ lookupType: 'PF_NHOM' }));
      insertField.run(fnId, 'bac', 'Bậc', 'lookup', 2, JSON.stringify({ lookupType: bacCatalog, filter: { sourceFieldKey: 'nhom', targetFieldKey: 'nhom' } }));
      if (withAttr) insertField.run(fnId, 'he_so', 'Hệ số', 'lookup_attr', 3, JSON.stringify({ sourceFieldKey: 'bac', targetFieldKey: 'he_so' }));
      employeeIds.forEach((employeeId, e) => {
        for (let r = 0; r < RECORDS_PER_EMPLOYEE_PER_FUNCTION; r += 1) {
          const group = groupIds[(e + r) % GROUPS];
          const options = byGroup.get(group) ?? [];
          insertRecord.run(fnId, employeeId, JSON.stringify({ nhom: group, bac: options[(e + r) % options.length] }), '');
        }
      });
    }
  })();
  return { withAttr: ids[0], withoutAttr: ids[1], employeeIds };
}

async function measureApi(agent: ReturnType<typeof request.agent>, groupIds: number[], bacCatalog: string, fn: ReturnType<typeof seedFunctions>): Promise<void> {
  const list = await timed(SAMPLES, () => agent.get(`/api/lookups/${bacCatalog}`));
  report(`GET /lookups/:type ${ITEMS_PER_CATALOG} biểu ghi kèm refs/attrs, p95`, percentile(list, 0.95), 300, 'ms', ` (p50 ${percentile(list, 0.5).toFixed(0)} ms)`);
  const filtered = await timed(SAMPLES, (i) => agent.get(`/api/lookups/${bacCatalog}?active=true&filterField=nhom&filterValue=${groupIds[i % GROUPS]}`));
  report('GET /lookups/:type?filterField=…, p95', percentile(filtered, 0.95), 100, 'ms', ` (p50 ${percentile(filtered, 0.5).toFixed(0)} ms)`);

  const withAttr = await timed(SAMPLES, (i) => agent.get(`/api/employees/${fn.employeeIds[i]}/records?functionId=${fn.withAttr}`));
  const without = await timed(SAMPLES, (i) => agent.get(`/api/employees/${fn.employeeIds[i]}/records?functionId=${fn.withoutAttr}`));
  const extra = percentile(withAttr, 0.5) - percentile(without, 0.5);
  report('Danh sách bản ghi có lookup_attr: thêm so với không có (chênh p50)', Math.max(extra, 0), 50, 'ms',
    ` (có ${percentile(withAttr, 0.5).toFixed(1)} / không ${percentile(without, 0.5).toFixed(1)} ms; p95 ${percentile(withAttr, 0.95).toFixed(1)} / ${percentile(without, 0.95).toFixed(1)})`);

  const item = getSqlite().prepare('SELECT id FROM lookup_items WHERE type = ? ORDER BY id LIMIT 1').get(bacCatalog) as { id: number };
  const started = performance.now();
  const res = await agent.post('/api/delete-requests').send({ entity: 'lookup', id: item.id });
  const elapsed = performance.now() - started;
  if (res.status !== 409) throw new Error(`Kỳ vọng 409 CATALOG_ITEM_IN_USE, nhận ${res.status} ${res.text.slice(0, 200)}`);
  const records = (getSqlite().prepare('SELECT COUNT(*) AS n FROM function_records').get() as { n: number }).n;
  report(`Bước 1 xóa biểu ghi đang dùng (đếm nơi dùng qua ${records} bản ghi chức năng)`, elapsed / 1000, 1, 's');
  const catalogStarted = performance.now();
  const catalogRes = await agent.post('/api/delete-requests').send({ entity: 'lookupCatalog', id: (getSqlite().prepare("SELECT id FROM lookup_catalogs WHERE code = 'PF_NHOM'").get() as { id: number }).id });
  if (catalogRes.status !== 409) throw new Error(`Kỳ vọng 409 CATALOG_IN_USE, nhận ${catalogRes.status}`);
  report('Bước 1 xóa danh mục đang dùng (nơi dùng của trường)', (performance.now() - catalogStarted) / 1000, 1, 's');
}

async function measureImport(agent: ReturnType<typeof request.agent>, hooks: ImportTestHooks): Promise<void> {
  const created = await agent.post('/api/lookup-catalogs').send({ name: 'Danh mục nhập hiệu năng' });
  if (created.status !== 201) throw new Error(`Tạo danh mục thất bại: ${created.status}`);
  const catalog = created.body as { id: number; code: string };
  const rows = Array.from({ length: IMPORT_ROWS }, (_, i) => [`NH${String(i).padStart(5, '0')}`, `Biểu ghi nhập ${i}`]);
  const file = await buildXlsx([{ rows: [['Mã *', 'Tên *'], ['code', 'name'], ...rows] }, { name: '_meta', rows: [['target', 'catalog'], ['catalogCode', catalog.code]] }]);
  const started = performance.now();
  const validated = await agent.post('/api/imports/validate').field('target', 'catalog').field('catalogId', String(catalog.id)).attach('file', file, 'perf.xlsx');
  const validateMs = performance.now() - started;
  if (validated.status !== 200 || validated.body.toCreate !== IMPORT_ROWS) throw new Error(`Kiểm tra thất bại: ${validated.status} ${validated.text.slice(0, 300)}`);
  report(`Nhập ${IMPORT_ROWS} dòng: kiểm tra`, validateMs / 1000, 15, 's');
  let writeStart = 0;
  const commitStarted = performance.now();
  hooks.beforeRow = ({ index }) => { if (index === 1) writeStart = performance.now(); };
  const commit = await agent.post(`/api/imports/${validated.body.importId}/commit`);
  const end = performance.now();
  delete hooks.beforeRow;
  if (commit.status !== 200 || commit.body.created !== IMPORT_ROWS) throw new Error(`Xác nhận thất bại: ${commit.status} ${commit.text.slice(0, 300)}`);
  report(`Nhập ${IMPORT_ROWS} dòng: ghi (không tính sao lưu)`, (end - writeStart) / 1000, 10, 's', ` (sao lưu + khóa ghi trước đó ${((writeStart - commitStarted) / 1000).toFixed(2)} s)`);
}

/** Chuyển đổi CATALOG_UNIFY_V1 trên DB 008 cỡ `seed:large` (bản cài cũ). */
async function measureConversion(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-perf-convert-'));
  openDb(path.join(dir, 'legacy.db'));
  try {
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
    const migrated = await migrator.migrateToLatest();
    if (migrated.error) throw migrated.error;
    await seedLookups();
    await getDb().transaction().execute(async (tx) => {
      for (const [index, spec] of DEFAULT_FUNCTIONS.entries()) await insertFunctionSpec(tx, spec, index + 1, 'LEGACY');
      await applyPlanningDefaults(tx, 'LEGACY');
    });
    await seedLarge();
    await seedLargePlanning();
    const records = (getSqlite().prepare('SELECT COUNT(*) AS n FROM function_records').get() as { n: number }).n;
    const started = performance.now();
    await migrateToLatest(getDb());
    report(`Chuyển đổi CATALOG_UNIFY_V1 trên seed:large (${records} bản ghi chức năng)`, (performance.now() - started) / 1000, 15, 's');
    const fk = getSqlite().prepare('PRAGMA foreign_key_check').all();
    results.push({ name: 'foreign_key_check sau chuyển đổi', value: String(fk.length), limit: '0', ok: fk.length === 0 });
  } finally {
    await closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-perf-catalogs-'));
  const config = parseConfig({
    SESSION_SECRET: 'perf-secret-'.padEnd(40, 'x'), DATA_DIR: tmpDir, FRONTEND_DIST: path.join(tmpDir, 'none'), LOG_LEVEL: 'silent',
  });
  const hooks: ImportTestHooks = {};
  try {
    openDb(config.dbPath);
    await migrateToLatest(getDb());
    await seedBase();
    await seedLarge();
    getSqlite().prepare("INSERT INTO users (username, full_name, password_hash, role, must_change_password) VALUES ('perf', 'Perf', ?, 'ADMIN', 0)").run(await hashPassword('Passw0rd1', 4));
    const { groupIds, firstCatalogCode } = seedCatalogs();
    const fn = seedFunctions(groupIds, firstCatalogCode);
    const app = createApp({ config, logger: pino({ level: 'silent' }), importTestHooks: hooks });
    const agent = request.agent(app).set(CSRF_HEADER, CSRF_VALUE);
    const login = await agent.post('/api/auth/login').send({ username: 'perf', password: 'Passw0rd1' });
    if (login.status !== 200) throw new Error(`Đăng nhập thất bại: ${login.status}`);
    await measureApi(agent, groupIds, firstCatalogCode, fn);
    await measureImport(agent, hooks);
    await closeDb();
    await measureConversion();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  const width = Math.max(...results.map((r) => r.name.length));
  process.stdout.write(`Danh mục tùy biến: ${CATALOGS} danh mục x ${ITEMS_PER_CATALOG} biểu ghi, ${RECORDS_PER_EMPLOYEE_PER_FUNCTION * EMPLOYEES * 2} bản ghi chức năng mới, seed:large\n`);
  for (const r of results) process.stdout.write(`${r.ok ? 'ĐẠT' : 'LỖI'}  ${r.name.padEnd(width)}  ${r.value}  (${r.limit})\n`);
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}

main().catch((error) => {
  process.stderr.write(`Lỗi: ${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
