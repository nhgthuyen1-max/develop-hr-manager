import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { ADMIN_USERNAME, generatePassword, seedBase } from '../src/db/seed/base';
import { DEFAULT_FUNCTIONS, PLANNING_FUNCTIONS } from '../src/db/seed/functions';
import { seedDemo, seedDemoPlanning, seedDemoTraining } from '../src/db/seed/demo';
import { seedLarge, seedLargeTraining } from '../src/db/seed/large';
import { normalizeStaffCode } from '../src/lib/staff-code';
import { createEmployeeSchema, EMPLOYEE_FIELDS } from '../src/modules/employees/schemas';
import { listDefinitions } from '../src/modules/functions/service';
import { validateRecordData } from '../src/modules/records/dynamic-validator';
import { loadRecordContext } from '../src/modules/records/service';
import { passwordSchema, verifyPassword } from '../src/modules/auth/password';
import { LOOKUP_TYPES } from '../src/modules/lookups/types';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let adminPassword: string | null;

const count = (table: string, where = '1=1'): number =>
  (getSqlite().prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('B18 seed cơ bản', () => {
  it('tạo admin với mật khẩu ngẫu nhiên, bắt đổi ở lần đăng nhập đầu; đăng nhập được và bị buộc đổi mật khẩu', async () => {
    const result = await seedBase();
    adminPassword = result.adminPassword;
    expect(adminPassword).toBeTruthy();
    expect(passwordSchema.safeParse(adminPassword).success).toBe(true);
    const admin = await getDb().selectFrom('users').selectAll().where('username', '=', ADMIN_USERNAME).executeTakeFirstOrThrow();
    expect(admin).toMatchObject({ role: 'ADMIN', must_change_password: 1, is_active: 1 });
    expect(await verifyPassword(adminPassword as string, admin.password_hash)).toBe(true);
    expect(admin.password_hash).not.toContain(adminPassword as string);
    const login = await ctx.anonymous().post('/api/auth/login').send({ username: ADMIN_USERNAME, password: adminPassword });
    expect(login.status).toBe(200);
    expect(login.body.mustChangePassword ?? login.body.user?.mustChangePassword).toBe(true);
  });

  it('mật khẩu ngẫu nhiên khác nhau mỗi lần và luôn có cả chữ lẫn số', () => {
    const passwords = new Set(Array.from({ length: 50 }, generatePassword));
    expect(passwords.size).toBe(50);
    for (const password of passwords) expect(passwordSchema.safeParse(password).success).toBe(true);
  });

  it('danh mục chung đủ 15 loại (54 dân tộc), mã chữ in hoa không dấu, không trùng trong loại', () => {
    for (const { type } of LOOKUP_TYPES) expect(count('lookup_items', `type = '${type}'`), type).toBeGreaterThan(0);
    expect(count('lookup_items', "type = 'ETHNICITY'")).toBe(54);
    expect(count('lookup_items', "type = 'ISSUE_PLACE'")).toBeGreaterThanOrEqual(63);
    const systemTypes = LOOKUP_TYPES.map((t) => `'${t.type}'`).join(',');
    const codes = getSqlite().prepare(`SELECT type, code FROM lookup_items WHERE type IN (${systemTypes})`).all() as { type: string; code: string }[];
    expect(codes.every((c) => /^[A-Z0-9]+$/.test(c.code))).toBe(true);
    expect(new Set(codes.map((c) => `${c.type}|${c.code}`)).size).toBe(codes.length);
    // 15 danh mục hệ thống có sẵn (migration 009) + Loại hình đào tạo (migration 010).
    expect(count('lookup_catalogs', 'is_system = 1')).toBe(16);
  });

  it('9 chức năng mặc định đúng 5.5 (+2 chức năng Quy hoạch): trường, bắt buộc, lọc, danh mục riêng mã in hoa không dấu', async () => {
    expect(count('functions')).toBe(11);
    const definitions = await listDefinitions({ includeInactive: true });
    expect(definitions.map((d) => d.name)).toEqual([
      'Trình độ chuyên môn', 'Quá trình công tác', 'Khen thưởng', 'Kỷ luật', 'Tài sản', 'Thu nhập', 'Gia đình', 'Đảng/Đoàn', 'Tập tin đính kèm', 'Lý luận chính trị', 'Chứng chỉ quản lý',
    ]);
    const byCode = new Map(definitions.map((d) => [d.code, d]));
    const degree = byCode.get('trinh_do_chuyen_mon')!;
    expect(degree.fields.map((f) => f.key)).toEqual([
      'loai_bang', 'chuyen_nganh', 'noi_dao_tao', 'hinh_thuc', 'nam_tot_nghiep', 'xep_loai', 'so_van_bang', 'ngay_cap',
    ]);
    expect(degree.fields.filter((f) => f.required).map((f) => f.key)).toEqual(['loai_bang', 'chuyen_nganh']);
    expect(degree.fields.filter((f) => f.filterable).map((f) => f.key)).toEqual(['loai_bang', 'chuyen_nganh']);
    expect(degree.fields.find((f) => f.key === 'nam_tot_nghiep')?.options).toMatchObject({ integer: true, min: 1950, max: 2100 });
    // Cài mới: danh mục riêng của chức năng tạo thẳng ở danh mục thống nhất (origin FUNCTION), không có dòng ở bảng cũ.
    expect(count('function_catalogs')).toBe(0);
    expect(count('function_catalog_items')).toBe(0);
    expect(count('function_fields', "type = 'catalog'")).toBe(0);
    const degreeType = degree.fields.find((f) => f.key === 'loai_bang')!;
    expect(degreeType.type).toBe('lookup');
    const degreeCatalog = getSqlite().prepare('SELECT code, name, origin, origin_function_id, is_system FROM lookup_catalogs WHERE code = ?').get(degreeType.options.lookupType) as Record<string, unknown>;
    expect(degreeCatalog).toEqual({ code: 'TRINH_DO_CHUYEN_MON_LOAI_BANG', name: 'Loại bằng', origin: 'FUNCTION', origin_function_id: degree.id, is_system: 0 });
    const degreeCodes = (getSqlite().prepare('SELECT code FROM lookup_items WHERE type = ? ORDER BY sort_order').all(degreeCatalog.code) as { code: string }[]).map((i) => i.code);
    expect(degreeCodes).toEqual(['TS', 'CKII', 'THS', 'CKI', 'DAIHOC', 'CAODANG', 'TRUNGCAP', 'CHUNGCHI']);
    for (const definition of definitions) {
      // 2 chức năng Quy hoạch dùng mã theo kế hoạch (SO_CAP, QLNN_CV…), không bị ràng buộc "chỉ chữ và số".
      const pattern = PLANNING_FUNCTIONS.some((f) => f.code === definition.code) ? /^[A-Z0-9_]+$/ : /^[A-Z0-9]+$/;
      for (const field of definition.fields.filter((f) => f.type === 'lookup' && !LOOKUP_TYPES.some((t) => t.type === f.options.lookupType))) {
        const items = getSqlite().prepare('SELECT code FROM lookup_items WHERE type = ?').all(field.options.lookupType) as { code: string }[];
        expect(items.length, `${definition.code}.${field.key}`).toBeGreaterThan(0);
        expect(items.every((i) => pattern.test(i.code))).toBe(true);
        expect(count('lookup_catalogs', `code = '${field.options.lookupType}' AND origin = 'FUNCTION' AND origin_function_id = ${definition.id}`), `${definition.code}.${field.key}`).toBe(1);
      }
      expect(definition.fields.filter((f) => f.filterable).length).toBeLessThanOrEqual(8);
    }
    const family = byCode.get('gia_dinh')!;
    expect(family.fields.find((f) => f.key === 'nguoi_phu_thuoc')).toMatchObject({ type: 'checkbox', filterable: true });
    expect(byCode.get('tap_tin_dinh_kem')!.fields.find((f) => f.type === 'file')?.required).toBe(true);
    expect(DEFAULT_FUNCTIONS).toHaveLength(9);
  });

  it('chạy lại không trùng và không ghi đè chỉnh sửa của ADMIN', async () => {
    const db = getDb();
    const before = { users: count('users'), lookups: count('lookup_items'), functions: count('functions'), fields: count('function_fields'), items: count('function_catalog_items') };
    // ADMIN: đổi tên mục, ẩn mục, đổi tên chức năng, xóa mềm 1 chức năng khác, đổi mật khẩu.
    await db.updateTable('lookup_items').set({ name: 'Kinh (đã sửa)' }).where('type', '=', 'ETHNICITY').where('code', '=', 'KINH').execute();
    await db.updateTable('lookup_items').set({ is_active: 0 }).where('type', '=', 'RELIGION').where('code', '=', 'KHAC').execute();
    await db.updateTable('functions').set({ name: 'Bằng cấp (đã sửa)' }).where('code', '=', 'trinh_do_chuyen_mon').execute();
    await db.updateTable('functions').set({ deleted_at: new Date().toISOString() }).where('code', '=', 'ky_luat').execute();
    await db.updateTable('function_fields').set({ label: 'Ngành học' }).where('key', '=', 'chuyen_nganh').execute();
    await db.updateTable('users').set({ must_change_password: 0 }).where('username', '=', ADMIN_USERNAME).execute();
    const hashBefore = (await db.selectFrom('users').select('password_hash').where('username', '=', ADMIN_USERNAME).executeTakeFirstOrThrow()).password_hash;

    const again = await seedBase();
    expect(again).toEqual({ adminPassword: null, lookupsAdded: 0, functionsAdded: 0 });
    expect({ users: count('users'), lookups: count('lookup_items'), functions: count('functions'), fields: count('function_fields'), items: count('function_catalog_items') }).toEqual(before);
    expect(count('lookup_items', "type = 'ETHNICITY' AND code = 'KINH' AND name = 'Kinh (đã sửa)'")).toBe(1);
    expect(count('lookup_items', "type = 'RELIGION' AND code = 'KHAC' AND is_active = 0")).toBe(1);
    expect(count('functions', "code = 'trinh_do_chuyen_mon' AND name = 'Bằng cấp (đã sửa)'")).toBe(1);
    expect(count('functions', "code = 'ky_luat' AND deleted_at IS NOT NULL")).toBe(1);
    expect(count('function_fields', "key = 'chuyen_nganh' AND label = 'Ngành học'")).toBe(1);
    const admin = await db.selectFrom('users').selectAll().where('username', '=', ADMIN_USERNAME).executeTakeFirstOrThrow();
    expect(admin.password_hash).toBe(hashBefore);
    expect(admin.must_change_password).toBe(0);
    // Khôi phục chức năng đã xóa để các test sau dùng đủ 9 chức năng.
    await db.updateTable('functions').set({ deleted_at: null }).where('code', '=', 'ky_luat').execute();
  });

  it('biểu mẫu nhập của chức năng seed dùng được; "Trình độ chuyên môn" (do Đào tạo quản lý) và "Tập tin đính kèm" (có trường tệp bắt buộc) trả 409', async () => {
    const { agent } = await ctx.loginAs('USER');
    const reward = await getDb().selectFrom('functions').select('id').where('code', '=', 'khen_thuong').executeTakeFirstOrThrow();
    expect((await agent.get(`/api/imports/templates/functions/${reward.id}`)).status).toBe(200);
    const degree = await getDb().selectFrom('functions').select('id').where('code', '=', 'trinh_do_chuyen_mon').executeTakeFirstOrThrow();
    expect((await agent.get(`/api/imports/templates/functions/${degree.id}`)).status).toBe(409);
    const attach = await getDb().selectFrom('functions').select('id').where('code', '=', 'tap_tin_dinh_kem').executeTakeFirstOrThrow();
    expect((await agent.get(`/api/imports/templates/functions/${attach.id}`)).status).toBe(409);
  });
});

describe('B18 dữ liệu mẫu', () => {
  it('seed:demo: 50 nhân sự, Mã CBVC duy nhất đã chuẩn hóa, hồ sơ và bản ghi qua đúng validator; chạy lại không thêm', async () => {
    const first = await seedDemo();
    expect(first.employeesAdded).toBe(50);
    expect(first.recordsAdded).toBeGreaterThan(50);
    const rows = getSqlite().prepare("SELECT * FROM employees WHERE staff_code LIKE 'DM%'").all() as Record<string, unknown>[];
    expect(rows).toHaveLength(50);
    expect(new Set(rows.map((r) => r.staff_code)).size).toBe(50);
    for (const row of rows) {
      expect(normalizeStaffCode(row.staff_code as string)).toBe(row.staff_code);
      const input: Record<string, unknown> = { staffCode: row.staff_code };
      for (const f of EMPLOYEE_FIELDS) if (row[f.column] !== null && f.key !== 'status' && f.key !== 'leftDate') input[f.key] = row[f.column];
      const parsed = createEmployeeSchema.safeParse(input);
      expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
      expect(String(row.search_text)).toContain(String(row.staff_code).toLowerCase());
    }
    const tx = getDb() as never;
    for (const fn of await listDefinitions({ includeInactive: false })) {
      const context = await loadRecordContext(tx, fn.id);
      const records = getSqlite().prepare('SELECT data FROM function_records WHERE function_id = ?').all(fn.id) as { data: string }[];
      for (const record of records) {
        const { errors } = validateRecordData(context, JSON.parse(record.data));
        expect(errors, `${fn.code}: ${record.data}`).toEqual({});
      }
    }
    const again = await seedDemo();
    expect(again).toEqual({ employeesAdded: 0, recordsAdded: 0 });
    expect(count('employees', "staff_code LIKE 'DM%'")).toBe(50);
  });

  it('seed:demo đào tạo: seedDemo không sinh bản ghi vào chức năng do Đào tạo quản lý; lớp mẫu đủ 4 loại hình, có lớp chưa hoàn thành, bản ghi liên kết đúng; chạy lại không thêm', async () => {
    const managed = `SELECT function_id FROM criteria_sources WHERE criterion IN ('PRO', 'POLITICAL') UNION SELECT id FROM functions WHERE code = 'chung_chi_boi_duong'`;
    expect(count('function_records', `function_id IN (${managed})`)).toBe(0);
    const result = await seedDemoTraining();
    expect(result.coursesAdded).toBeGreaterThan(100);
    expect(result.incompleteAdded).toBeGreaterThan(0);
    const types = getSqlite().prepare(
      `SELECT it.code, COUNT(*) AS n FROM training_courses c JOIN lookup_items it ON it.id = c.type_item_id GROUP BY it.code`,
    ).all() as { code: string; n: number }[];
    expect(types.map((t) => t.code).sort()).toEqual(['CHUNG_CHI_KHAC', 'CHUNG_CHI_QUAN_LY', 'CHUYEN_MON', 'LY_LUAN_CHINH_TRI']);
    expect(count('training_courses', 'completed = 0')).toBe(result.incompleteAdded);
    expect(count('training_courses', 'linked_record_id IS NOT NULL')).toBe(result.linkedAdded);
    expect(count('training_courses', "link_status = 'NOT_COMPLETED' AND linked_record_id IS NOT NULL")).toBe(0);
    expect(count('training_courses', "link_status = 'LINKED'")).toBe(result.linkedAdded);
    expect(count('function_records', `function_id IN (${managed})`)).toBe(result.linkedAdded);
    expect(count('audit_logs', "entity = 'trainingCourse' AND action = 'CREATE'")).toBe(result.coursesAdded);
    expect(await seedDemoTraining()).toEqual({ coursesAdded: 0, linkedAdded: 0, incompleteAdded: 0 });
  }, 60_000);

  it('seed:demo quy hoạch: mục quy hoạch ≤ 3/người, tiêu chuẩn chức vụ, QTCT có chức vụ/chức danh; rà soát chạy được; chạy lại không thêm', async () => {
    const result = await seedDemoPlanning();
    expect(result.entriesAdded).toBeGreaterThanOrEqual(50);
    expect(result.standardsAdded).toBeGreaterThan(0);
    const perPerson = getSqlite().prepare('SELECT MAX(n) AS m FROM (SELECT COUNT(*) AS n FROM planning_entries GROUP BY employee_id)').get() as { m: number };
    expect(perPerson.m).toBeLessThanOrEqual(3);
    expect(count('position_standard_groups', 'is_default = 1')).toBeGreaterThan(0);
    const demoGroup = getSqlite().prepare(
      `SELECT g.id, (SELECT code FROM lookup_items WHERE id = g.position_id) AS position_code FROM position_standard_groups g WHERE g.is_default = 0`).all() as { id: number; position_code: string }[];
    expect(demoGroup).toHaveLength(1);
    expect(demoGroup[0].position_code).toBe('PHOTRUONGKHOA');
    expect(count('position_standard_group_departments', `group_id = ${demoGroup[0].id}`)).toBe(2);
    expect(count('position_standard_pro_options', `group_id = ${demoGroup[0].id}`)).toBe(2);
    expect(count('criteria_sources', "criterion = 'EXPERIENCE'")).toBe(1);
    const withPosition = count(
      'function_records',
      `function_id = (SELECT id FROM functions WHERE code = 'qua_trinh_cong_tac') AND json_extract(data, '$.chuc_vu') IS NOT NULL AND json_extract(data, '$.chuc_danh') IS NOT NULL`,
    );
    expect(withPosition).toBeGreaterThan(50);
    const entry = getSqlite().prepare('SELECT position_id AS positionId, department_id AS departmentId FROM planning_entries LIMIT 1').get() as { positionId: number; departmentId: number };
    const { agent } = await ctx.loginAs('USER');
    const review = await agent.get(`/api/appointment/review?positionId=${entry.positionId}&departmentId=${entry.departmentId}`);
    expect(review.status).toBe(200);
    expect(await seedDemoPlanning()).toEqual({ entriesAdded: 0, recordsAdded: 0, standardsAdded: 0 });
  });

  it('bản ghi mẫu tìm và lọc được qua API (chỉ mục lọc/search_text đúng)', async () => {
    const { agent } = await ctx.loginAs('USER');
    const list = await agent.get('/api/employees?pageSize=100&status=ALL');
    expect(list.status).toBe(200);
    expect(list.body.total).toBeGreaterThanOrEqual(50);
    const hit = getSqlite().prepare(
      `SELECT r.employee_id AS employeeId, v.field_id AS fieldId, v.v_num AS vNum FROM record_filter_values v
       JOIN function_records r ON r.id = v.record_id WHERE v.v_num IS NOT NULL LIMIT 1`,
    ).get() as { employeeId: number; fieldId: number; vNum: number };
    const filtered = await agent.get(`/api/employees?status=ALL&pageSize=100&ff.${hit.fieldId}=${hit.vNum}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.map((e: { id: number }) => e.id)).toContain(hit.employeeId);
    const stats = await agent.get('/api/stats/summary');
    expect(stats.body.total).toBeGreaterThanOrEqual(48);
  });

  it('danh sách có từ khóa/lọc đếm tổng cùng lượt quét: tổng đúng, trang vượt cuối vẫn trả tổng; bộ lọc ff dùng chỉ mục (migration 004)', async () => {
    const { agent } = await ctx.loginAs('USER');
    const first = await agent.get('/api/employees?q=dm0&status=ALL&pageSize=10');
    expect(first.body.total).toBe(50);
    expect(first.body.data).toHaveLength(10);
    const beyond = await agent.get('/api/employees?q=dm0&status=ALL&pageSize=10&page=99');
    expect(beyond.body).toMatchObject({ total: 50, data: [], page: 99 });
    const none = await agent.get('/api/employees?q=khongco123&status=ALL');
    expect(none.body).toMatchObject({ total: 0, data: [] });
    const field = getSqlite().prepare("SELECT id FROM function_fields WHERE key = 'loai_bang'").get() as { id: number };
    const plan = getSqlite().prepare(
      `EXPLAIN QUERY PLAN SELECT 1 FROM employees WHERE EXISTS (SELECT 1 FROM record_filter_values v WHERE v.employee_id = employees.id AND v.field_id = ${field.id} AND v.v_num = 1)`,
    ).all() as { detail: string }[];
    expect(plan.map((p) => p.detail).join(' ')).toContain('ix_rfv_employee_field');
  });

  it('seed:large: Mã CBVC duy nhất, ~10 bản ghi/người, CCCD không trùng với demo; chạy lại không thêm', async () => {
    const result = await seedLarge({ employees: 200, recordsPerEmployee: 10 });
    expect(result.employeesAdded).toBe(200);
    expect(result.recordsAdded / 200).toBeGreaterThan(8);
    expect(result.recordsAdded / 200).toBeLessThan(12);
    expect(count('employees', "staff_code LIKE 'LG%'")).toBe(200);
    const ids = getSqlite().prepare('SELECT id_number FROM employees WHERE id_number IS NOT NULL').all() as { id_number: string }[];
    expect(new Set(ids.map((r) => r.id_number)).size).toBe(ids.length);
    expect(await seedLarge({ employees: 200, recordsPerEmployee: 10 })).toEqual({ employeesAdded: 0, recordsAdded: 0 });
    // Mở rộng lên 250: chỉ thêm 50 người còn thiếu.
    expect((await seedLarge({ employees: 250, recordsPerEmployee: 10 })).employeesAdded).toBe(50);
  }, 60_000);

  it('seed:large đào tạo: ~10 lớp/người tạo qua đường chính thức (có bản ghi liên kết); chạy lại không thêm', async () => {
    const people = count('employees', "staff_code LIKE 'LG%'");
    const result = await seedLargeTraining();
    expect(result.coursesAdded / people).toBeGreaterThan(8);
    expect(result.coursesAdded / people).toBeLessThan(12);
    expect(count('training_courses c JOIN employees e ON e.id = c.employee_id', "e.staff_code LIKE 'LG%'")).toBe(result.coursesAdded);
    expect(result.linkedAdded).toBeGreaterThan(result.coursesAdded / 2);
    expect(await seedLargeTraining()).toEqual({ coursesAdded: 0, linkedAdded: 0, incompleteAdded: 0 });
  }, 120_000);
});

describe('B18 cli.ts seed', () => {
  it('chạy được trên DB mới: in mật khẩu admin lần đầu, lần sau giữ nguyên; tham số lạ → mã thoát 2', () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-seed-cli-'));
    const run = (...args: string[]): { code: number; stdout: string } => {
      try {
        const stdout = execFileSync('npx', ['tsx', 'src/cli.ts', ...args], {
          cwd: path.join(__dirname, '..'),
          env: { ...process.env, DATA_DIR: dataDir, SESSION_SECRET: 'x'.repeat(40), LOG_LEVEL: 'silent' },
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return { code: 0, stdout };
      } catch (error) {
        const e = error as { status: number; stdout: string };
        return { code: e.status, stdout: e.stdout ?? '' };
      }
    };
    try {
      const first = run('seed');
      expect(first.code).toBe(0);
      expect(first.stdout).toMatch(/Đã tạo tài khoản admin, mật khẩu: \S{12}/);
      expect(first.stdout).toContain('chức năng mặc định: thêm 9');
      const second = run('seed', 'demo');
      expect(second.code).toBe(0);
      expect(second.stdout).toContain('Tài khoản admin đã có');
      expect(second.stdout).toContain('thêm 50 nhân sự');
      expect(run('seed', 'khac').code).toBe(2);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  }, 120_000);
});
