import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { resetGate } from '../src/lib/write-gate';
import type { ImportTestHooks } from '../src/modules/import/types';
import { buildXlsx } from './import-helpers';
import { createTestContext, TestContext } from './helpers';

const hooks: ImportTestHooks = {};
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
const emp: Record<string, number> = {};

const REQUIRED = ['staffCode', 'fullName', 'gender', 'dateOfBirth', 'unitCode', 'departmentCode', 'employeeTypeCode'];
type Row = Record<string, string | number | undefined>;

beforeAll(async () => {
  ctx = await createTestContext({ importTestHooks: hooks });
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  const u1 = await db.insertInto('units').values({ code: 'U1', name: 'Đơn vị 1' }).returning('id').executeTakeFirstOrThrow();
  const u2 = await db.insertInto('units').values({ code: 'U2', name: 'Đơn vị 2' }).returning('id').executeTakeFirstOrThrow();
  const d1 = await db.insertInto('departments').values({ unit_id: u1.id, code: 'D1', name: 'Khoa 1' }).returning('id').executeTakeFirstOrThrow();
  await db.insertInto('departments').values({ unit_id: u1.id, code: 'D1B', name: 'Khoa 1B' }).execute();
  await db.insertInto('departments').values({ unit_id: u2.id, code: 'D2', name: 'Khoa 2' }).execute();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'Viên chức' }).returning('id').executeTakeFirstOrThrow();
  await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'AN', name: 'Ẩn', is_active: 0 }).execute();
  await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'GD', name: 'Giám đốc' }).execute();
  await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'PGD', name: 'Phó giám đốc' }).execute();
  const insert = async (code: string, extra: Record<string, unknown> = {}) => {
    emp[code] = (await db.insertInto('employees').values({
      full_name: `Họ tên ${code}`, staff_code: code, search_text: `ho ten ${code.toLowerCase()}`, gender: 'MALE', date_of_birth: '1990-01-01',
      unit_id: u1.id, department_id: d1.id, employee_type_id: type.id, ...extra,
    }).returning('id').executeTakeFirstOrThrow()).id;
  };
  await insert('CB001', { id_number: '111111111111', phone: '0900000001', email: 'cu@x.vn' });
  await insert('CB002');
  await insert('DEL01', { deleted_at: new Date().toISOString() });
  await insert('CB003', { id_number: '333333333' });
  await db.insertInto('staff_code_history').values({ employee_id: emp.CB002, old_code: 'CBOLD', new_code: 'CB002', changed_by: admin.userId }).execute();
});
afterAll(async () => {
  await ctx.cleanup();
});
beforeEach(() => {
  resetGate();
  for (const key of Object.keys(hooks)) delete hooks[key as keyof ImportTestHooks];
});

const meta = (): { name: string; rows: string[][] } => ({ name: '_meta', rows: [['target', 'employees'], ['functionCode', '']] });

async function fileOf(rows: Row[], keys: string[] = REQUIRED): Promise<Buffer> {
  return buildXlsx([{ rows: [keys, keys, ...rows.map((r) => keys.map((k) => r[k]))] }, meta()]);
}

const newRow = (code: string, extra: Row = {}): Row => ({
  staffCode: code, fullName: `Người ${code}`, gender: 'NAM', dateOfBirth: '15/05/1990', unitCode: 'U1', departmentCode: 'D1', employeeTypeCode: 'VC', ...extra,
});

function upload(buffer: Buffer, options: { agent?: typeof user.agent; mode?: string } = {}) {
  let req = (options.agent ?? admin.agent).post('/api/imports/validate').field('target', 'employees');
  if (options.mode) req = req.field('mode', options.mode);
  return req.attach('file', buffer, { filename: 'hoso.xlsx' });
}

async function validated(rows: Row[], mode: string, keys?: string[], agent = admin.agent) {
  const res = await upload(await fileOf(rows, keys), { mode, agent });
  expect(res.status, res.text).toBe(200);
  return res.body;
}

const errorsOf = (body: { errors: { row: number }[] }, row: number) => body.errors.filter((e) => e.row === row);
const employeeOf = (code: string) => getSqlite().prepare('SELECT * FROM employees WHERE staff_code = ?').get(code) as Record<string, unknown> | undefined;
const count = (table: string): number => (getSqlite().prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
const hashTables = (tables: string[]): string => {
  const hash = createHash('sha256');
  for (const table of tables) hash.update(JSON.stringify(getSqlite().prepare(`SELECT * FROM ${table} ORDER BY id`).all()));
  return hash.digest('hex');
};
const jobOf = (uuid: string) => getDb().selectFrom('import_jobs').selectAll().where('uuid', '=', uuid).executeTakeFirstOrThrow();

describe('B17 nhập hồ sơ — CREATE', () => {
  it('tạo hồ sơ WORKING với mã đã chuẩn hóa, version 1, audit có import_job_id; tìm theo search_text được', async () => {
    const body = await validated([newRow(' cb100 ', { fullName: 'Nguyễn Thị Ánh', alias: undefined }), newRow('CB101')], 'CREATE', [...REQUIRED, 'alias']);
    expect(body).toMatchObject({ totalRows: 2, errorRows: 0, toCreate: 2, toUpdate: 0, unchanged: 0, duplicateRows: 0 });
    expect(body.preview[0]).toMatchObject({ status: 'CREATE', values: { staffCode: 'CB100', gender: 'NAM — Nam', unitCode: 'U1 — Đơn vị 1' } });
    const before = count('employees');
    const res = await user.agent.post('/api/imports/x/commit');
    expect(res.status).toBe(404);
    const committed = await admin.agent.post(`/api/imports/${body.importId}/commit`);
    expect(committed.status, committed.text).toBe(200);
    expect(committed.body).toMatchObject({ created: 2, updated: 0, unchanged: 0, skipped: 0 });
    expect(count('employees')).toBe(before + 2);
    const row = employeeOf('CB100')!;
    expect(row).toMatchObject({ status: 'WORKING', version: 1, full_name: 'Nguyễn Thị Ánh', gender: 'MALE', date_of_birth: '1990-05-15', created_by: admin.userId });
    expect(String(row.search_text)).toContain('nguyen thi anh');
    const job = await jobOf(body.importId);
    const audit = getSqlite().prepare("SELECT count(*) n FROM audit_logs WHERE import_job_id = ? AND action = 'CREATE' AND entity = 'employee'").get(job.id) as { n: number };
    expect(audit.n).toBe(2);
    expect((await admin.agent.get('/api/employees?q=nguyen%20thi%20anh')).body.data[0].staffCode).toBe('CB100');
  });

  it('mã đã có (kể cả khác hoa/thường), hồ sơ đã xóa, mã cũ trong lịch sử, trùng trong tệp → lỗi dòng', async () => {
    const body = await validated([
      newRow('cb001'), // 3
      newRow('DEL01'), // 4
      newRow('CBOLD'), // 5
      newRow('cb200'), // 6 trùng 7
      newRow('CB200 '), // 7
      newRow('CB201'), // 8 hợp lệ
    ], 'CREATE');
    expect(errorsOf(body, 3)[0]).toMatchObject({ key: 'staffCode', message: 'Mã CBVC đã tồn tại' });
    expect(errorsOf(body, 4)[0].message).toContain('Thùng rác');
    expect(errorsOf(body, 5)[0].message).toContain('đã từng được sử dụng');
    expect(errorsOf(body, 6)[0].message).toContain('dòng 7');
    expect(errorsOf(body, 7)[0].message).toContain('dòng 6');
    expect(errorsOf(body, 8)).toEqual([]);
    expect(body).toMatchObject({ errorRows: 5, validRows: 1, toCreate: 1 });
  });

  it('mã đơn vị/khoa/danh mục/giới tính đúng và sai, khoa không thuộc đơn vị, mọi quy tắc US-04', async () => {
    const keys = [...REQUIRED, 'positionCode', 'email', 'phone', 'idNumber'];
    const body = await validated([
      newRow('N01', { positionCode: 'gd' }), // 3 ok (không phân biệt hoa thường)
      newRow('N02', { unitCode: 'U9' }), // 4
      newRow('N03', { departmentCode: 'D9' }), // 5
      newRow('N04', { departmentCode: 'D2' }), // 6 khoa không thuộc đơn vị
      newRow('N05', { employeeTypeCode: 'AN' }), // 7 mục ẩn
      newRow('N06', { employeeTypeCode: 'Viên chức' }), // 8 tên thay vì mã
      newRow('N07', { gender: 'MALE' }), // 9
      newRow('N08', { positionCode: 'XX' }), // 10
      newRow('N09', { dateOfBirth: '31/02/2000' }), // 11
      newRow('N10', { dateOfBirth: '01/01/2015' }), // 12 dưới 18 tuổi
      newRow('N11', { dateOfBirth: '01/01/2999' }), // 13 tương lai
      newRow('N12', { email: 'khong-hop-le' }), // 14
      newRow('N13', { phone: '12345' }), // 15
      newRow('N14', { idNumber: '12345' }), // 16
      newRow('N15', { fullName: '' }), // 17 bắt buộc
      newRow('N16', { idNumber: '111111111111' }), // 18 trùng DB
      newRow('N17', { idNumber: '222222222222' }), // 19 trùng 20
      newRow('N18', { idNumber: '222222222222' }), // 20
      newRow('N19', { unitCode: '', departmentCode: '' }), // 21 thiếu đơn vị/khoa
    ], 'CREATE', keys);
    expect(errorsOf(body, 3)).toEqual([]);
    expect(errorsOf(body, 4)[0]).toMatchObject({ key: 'unitCode', message: expect.stringContaining("Mã 'U9' không có trong danh mục 'Đơn vị'") });
    expect(errorsOf(body, 5)[0]).toMatchObject({ key: 'departmentCode' });
    expect(errorsOf(body, 6)[0]).toMatchObject({ key: 'departmentCode', message: 'Khoa/phòng không thuộc đơn vị đã chọn' });
    expect(errorsOf(body, 7)[0]).toMatchObject({ key: 'employeeTypeCode' });
    expect(errorsOf(body, 8)[0]).toMatchObject({ key: 'employeeTypeCode' });
    expect(errorsOf(body, 9)[0]).toMatchObject({ key: 'gender', message: expect.stringContaining('NAM hoặc NU') });
    expect(errorsOf(body, 10)[0]).toMatchObject({ key: 'positionCode' });
    expect(errorsOf(body, 11)[0]).toMatchObject({ key: 'dateOfBirth' });
    expect(errorsOf(body, 12)[0]).toMatchObject({ key: 'dateOfBirth', message: 'Nhân sự phải đủ 18 tuổi' });
    expect(errorsOf(body, 13)[0]).toMatchObject({ key: 'dateOfBirth' });
    expect(errorsOf(body, 14)[0]).toMatchObject({ key: 'email', message: 'Email không hợp lệ' });
    expect(errorsOf(body, 15)[0]).toMatchObject({ key: 'phone' });
    expect(errorsOf(body, 16)[0]).toMatchObject({ key: 'idNumber' });
    expect(errorsOf(body, 17)[0]).toMatchObject({ key: 'fullName', message: 'Họ tên là bắt buộc' });
    expect(errorsOf(body, 18)[0]).toMatchObject({ key: 'idNumber', message: 'Số CCCD/CMND đã thuộc hồ sơ khác' });
    expect(errorsOf(body, 19)[0].message).toContain('dòng 20');
    expect(errorsOf(body, 20)[0].message).toContain('dòng 19');
    expect(errorsOf(body, 21).map((e: { key: string }) => e.key).sort()).toEqual(['departmentCode', 'unitCode']);
  });

  it('lỗi cấu trúc: thiếu cột bắt buộc khi CREATE/UPSERT, cột lạ → 400; UPDATE không cần cột bắt buộc', async () => {
    const missing = await upload(await fileOf([{ staffCode: 'X', fullName: 'A' }], ['staffCode', 'fullName']), { mode: 'CREATE' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('MISSING_REQUIRED_COLUMN');
    expect((await upload(await fileOf([{ staffCode: 'X', fullName: 'A' }], ['staffCode', 'fullName']), { mode: 'UPSERT' })).status).toBe(400);
    const unknown = await upload(await fileOf([{ staffCode: 'X', la: 'A' }], ['staffCode', 'la']), { mode: 'UPDATE' });
    expect(unknown.body.error.code).toBe('UNKNOWN_COLUMN');
    const ok = await upload(await fileOf([{ staffCode: 'CB002', fullName: 'A' }], ['staffCode', 'fullName']), { mode: 'UPDATE' });
    expect(ok.status, ok.text).toBe(200);
  });
});

describe('B17 nhập hồ sơ — UPDATE / UPSERT', () => {
  it('UPDATE: mã chưa có lỗi, ô trống/cột vắng giữ nguyên, chỉ trường đổi được ghi, version+1, audit chỉ trường đổi, dòng không đổi → unchanged', async () => {
    const keys = ['staffCode', 'fullName', 'email', 'phone', 'positionCode', 'departmentCode'];
    const body = await validated([
      { staffCode: 'cb001', fullName: 'Tên mới', email: '', phone: '0900000001', positionCode: 'GD', departmentCode: 'D1B' }, // 3: đổi tên, chức vụ, khoa; phone y nguyên; email trống = giữ
      { staffCode: 'CB002', fullName: 'Họ tên CB002' }, // 4: không đổi
      { staffCode: 'KHONGCO', fullName: 'X' }, // 5: lỗi
      { staffCode: 'DEL01', fullName: 'X' }, // 6: đã xóa
    ], 'UPDATE', keys);
    expect(errorsOf(body, 5)[0].message).toContain('chưa có hồ sơ');
    expect(errorsOf(body, 6)[0].message).toContain('Thùng rác');
    expect(body).toMatchObject({ errorRows: 2, toUpdate: 1, unchanged: 1, toCreate: 0 });

    const ok = await validated([
      { staffCode: 'cb001', fullName: 'Tên mới', email: '', phone: '0900000001', positionCode: 'GD', departmentCode: 'D1B' },
      { staffCode: 'CB002', fullName: 'Họ tên CB002' },
    ], 'UPDATE', keys);
    expect(ok).toMatchObject({ errorRows: 0, toUpdate: 1, unchanged: 1 });
    expect(ok.preview.map((p: { status: string }) => p.status)).toEqual(['UPDATE', 'UNCHANGED']);
    const versionBefore = (employeeOf('CB002')!.version as number);
    const auditBefore = count('audit_logs');
    const res = await admin.agent.post(`/api/imports/${ok.importId}/commit`);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ created: 0, updated: 1, unchanged: 1 });
    const cb001 = employeeOf('CB001')!;
    expect(cb001).toMatchObject({ full_name: 'Tên mới', email: 'cu@x.vn', phone: '0900000001', version: 2, staff_code: 'CB001', updated_by: admin.userId });
    expect(String(cb001.search_text)).toContain('ten moi');
    expect(employeeOf('CB002')!.version).toBe(versionBefore);
    const job = await jobOf(ok.importId);
    const audits = getSqlite().prepare("SELECT before, after, action, employee_id FROM audit_logs WHERE import_job_id = ? AND entity = 'employee'").all(job.id) as
      { before: string; after: string; action: string; employee_id: number }[];
    expect(audits).toHaveLength(1);
    expect(audits[0].action).toBe('UPDATE');
    expect(Object.keys(JSON.parse(audits[0].after)).sort()).toEqual(['departmentId', 'fullName', 'positionId']);
    expect(count('audit_logs')).toBeGreaterThan(auditBefore);
    expect(count('staff_code_history')).toBe(1);
  });

  it('khoa không thuộc đơn vị khi cập nhật chỉ đổi khoa, hoặc chỉ đổi đơn vị', async () => {
    const keys = ['staffCode', 'unitCode', 'departmentCode'];
    const onlyDept = await validated([{ staffCode: 'CB002', departmentCode: 'D2' }], 'UPDATE', ['staffCode', 'departmentCode']);
    expect(errorsOf(onlyDept, 3)[0]).toMatchObject({ key: 'departmentCode', message: 'Khoa/phòng không thuộc đơn vị đã chọn' });
    const onlyUnit = await validated([{ staffCode: 'CB002', unitCode: 'U2' }], 'UPDATE', ['staffCode', 'unitCode']);
    expect(errorsOf(onlyUnit, 3)[0]).toMatchObject({ key: 'departmentCode' });
    const both = await validated([{ staffCode: 'CB002', unitCode: 'U2', departmentCode: 'D2' }], 'UPDATE', keys);
    expect(both).toMatchObject({ errorRows: 0, toUpdate: 1 });
  });

  it('không đổi được Mã CBVC qua nhập; CCCD đổi sang CCCD của hồ sơ khác lỗi, giữ CCCD của chính mình hợp lệ', async () => {
    const body = await validated([
      { staffCode: 'CB001', idNumber: '111111111111' }, // 3 chính mình: không đổi
      { staffCode: 'CB002', idNumber: '333333333' }, // 4 của CB003
    ], 'UPDATE', ['staffCode', 'idNumber']);
    expect(errorsOf(body, 3)).toEqual([]);
    expect(errorsOf(body, 4)[0]).toMatchObject({ key: 'idNumber', message: 'Số CCCD/CMND đã thuộc hồ sơ khác' });
    expect(body.unchanged).toBe(1);
  });

  it('UPSERT: toCreate/toUpdate/unchanged đúng; commit tạo + cập nhật', async () => {
    const keys = [...REQUIRED, 'note'];
    const rows = [
      newRow('CB003', { note: 'ghi chú mới' }), // update
      newRow('CB003', { note: 'x' }), // trùng mã trong tệp → lỗi (xem dưới)
    ];
    const dup = await validated(rows, 'UPSERT', keys);
    expect(dup.errorRows).toBe(2);
    const body = await validated([
      newRow('CB003', { note: 'ghi chú mới', fullName: 'Họ tên CB003' }), // 3 update (đổi note)
      newRow('UP01'), // 4 tạo
      newRow('CB002', { fullName: 'Họ tên CB002', dateOfBirth: '01/01/1990' }), // 5 không đổi? (note trống → giữ; các trường khác bằng) có thể đổi unit...
    ], 'UPSERT', keys);
    expect(body.errorRows).toBe(0);
    expect(body).toMatchObject({ toCreate: 1, toUpdate: 1, unchanged: 1 });
    const res = await admin.agent.post(`/api/imports/${body.importId}/commit`);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ created: 1, updated: 1, unchanged: 1 });
    expect(employeeOf('UP01')).toMatchObject({ status: 'WORKING', version: 1 });
    expect(employeeOf('CB003')).toMatchObject({ note: 'ghi chú mới', version: 2 });
  });

  it('USER gửi UPDATE/UPSERT → 403 ở bước kiểm tra và ở bước xác nhận', async () => {
    const file = await fileOf([newRow('CB002')]);
    expect((await upload(file, { agent: user.agent, mode: 'UPDATE' })).status).toBe(403);
    expect((await upload(file, { agent: user.agent, mode: 'UPSERT' })).status).toBe(403);
    expect((await upload(file, { agent: user.agent, mode: 'CREATE' })).status).toBe(200);
    // Phiên UPDATE của USER (tạo thẳng vào DB) không commit được.
    const uuid = `job-user-${Date.now()}`;
    await getDb().insertInto('import_jobs').values({
      uuid, user_id: user.userId, target: 'EMPLOYEE', mode: 'UPDATE', original_name: 'a.xlsx', size: 1, status: 'VALIDATED',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    }).execute();
    expect((await user.agent.post(`/api/imports/${uuid}/commit`)).status).toBe(403);
  });

  it('USER nhập CREATE thành công (không có quyền cập nhật nhưng tạo mới được)', async () => {
    const body = await validated([newRow('USR01')], 'CREATE', undefined, user.agent);
    const res = await user.agent.post(`/api/imports/${body.importId}/commit`);
    expect(res.status, res.text).toBe(200);
    expect(employeeOf('USR01')).toMatchObject({ created_by: user.userId });
  });

  for (const failIndex of [300, 600]) {
    it(`lỗi giữa chừng ở chế độ UPSERT (dòng ${failIndex}) → hồ sơ trở về giá trị và version cũ, hồ sơ mới biến mất`, async () => {
      const insert = getSqlite().prepare(
        `INSERT INTO employees (full_name, staff_code, search_text, gender, date_of_birth, unit_id, department_id, employee_type_id)
         VALUES (?, ?, ?, 'MALE', '1990-01-01', (SELECT id FROM units WHERE code = 'U1'), (SELECT id FROM departments WHERE code = 'D1'),
                 (SELECT id FROM lookup_items WHERE code = 'VC'))`,
      );
      const prefix = `R${failIndex}`;
      getSqlite().transaction(() => {
        for (let i = 0; i < 400; i += 1) insert.run(`Cũ ${i}`, `${prefix}-${i}`, `cu ${i}`);
      })();
      const rows: Row[] = [];
      for (let i = 0; i < 400; i += 1) rows.push(newRow(`${prefix}-${i}`, { fullName: `Mới ${i}` })); // 400 cập nhật
      for (let i = 0; i < 300; i += 1) rows.push(newRow(`${prefix}-NEW-${i}`)); // 300 tạo
      const body = await validated(rows, 'UPSERT');
      expect(body).toMatchObject({ toCreate: 300, toUpdate: 400, errorRows: 0 });
      const tables = ['employees', 'staff_code_history'];
      const hash = hashTables(tables);
      let reached = 0;
      hooks.beforeRow = ({ index }) => {
        reached = index;
        if (index === failIndex) throw new Error('Lỗi giả lập');
      };
      const res = await admin.agent.post(`/api/imports/${body.importId}/commit`);
      expect(res.status).toBe(500);
      expect(res.body.error.code).toBe('IMPORT_ROLLED_BACK');
      expect(reached).toBe(failIndex);
      expect(res.body.error.details.row).toBe(2 + failIndex);
      expect(hashTables(tables)).toBe(hash);
      expect(await jobOf(body.importId)).toMatchObject({ status: 'ROLLED_BACK', failed_row: 2 + failIndex, rollback_method: 'TRANSACTION' });
      expect(employeeOf(`${prefix}-0`)).toMatchObject({ full_name: 'Cũ 0', version: 1 });
      expect(employeeOf(`${prefix}-NEW-0`)).toBeUndefined();
      expect(getSqlite().prepare("SELECT count(*) n FROM employees WHERE staff_code LIKE ? AND deleted_at IS NOT NULL").get(`${prefix}%`)).toEqual({ n: 0 });
    }, 60_000);
  }

  it('tệp lỗi của hồ sơ tải lên lại được (cột "Lỗi" bị bỏ qua)', async () => {
    const body = await validated([newRow('cb001'), newRow('EF01')], 'CREATE');
    expect(body.errorRows).toBe(1);
    const file = await admin.agent.get(`/api/imports/${body.importId}/error-file`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(file.status).toBe(200);
    const again = await upload(file.body as Buffer, { mode: 'CREATE' });
    expect(again.status, again.text).toBe(200);
    expect(again.body).toMatchObject({ totalRows: 2, errorRows: 1 });
    expect(again.body.errors[0]).toMatchObject({ row: 3, key: 'staffCode', message: 'Mã CBVC đã tồn tại' });
  });
});
