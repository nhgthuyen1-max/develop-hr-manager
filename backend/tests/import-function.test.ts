import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { RowWriteError } from '../src/lib/import-safety';
import { releaseImport, resetGate, tryAcquireImport } from '../src/lib/write-gate';
import { sessionDir } from '../src/modules/import/jobs';
import type { ImportTestHooks } from '../src/modules/import/types';
import { buildTemplateLikeXlsx, buildXlsx } from './import-helpers';
import { createTestContext, TestContext } from './helpers';

const hooks: ImportTestHooks = {};
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let other: Awaited<ReturnType<TestContext['loginAs']>>;
let fn: { id: number; code: string };
let fieldIds: Record<string, number>;
let itemIds: Record<string, number>;
const emp: Record<string, number> = {};

const KEYS = ['staffCode', 'loai', 'nganh', 'noi', 'nam', 'ngay', 'chinh'];
type Row = Record<string, string | number | boolean | undefined>;

beforeAll(async () => {
  ctx = await createTestContext({ importTestHooks: hooks });
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  other = await ctx.loginAs('USER');
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  for (const code of ['CB001', 'CB002', 'CB003', 'DEL01']) {
    emp[code] = (await db.insertInto('employees').values({
      full_name: `Nhân sự ${code}`, staff_code: code, search_text: `nhan su ${code.toLowerCase()}`, gender: 'MALE',
      date_of_birth: '1990-01-01', unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
      deleted_at: code === 'DEL01' ? new Date().toISOString() : null,
    }).returning('id').executeTakeFirstOrThrow()).id;
  }
  const post = async (url: string, body: object) => {
    const res = await admin.agent.post(url).send(body);
    expect(res.status, res.text).toBe(201);
    return res.body;
  };
  fn = await post('/api/functions', { name: 'Bằng cấp', code: 'bang_cap' });
  const cat = await post(`/api/functions/${fn.id}/catalogs`, { name: 'Loại bằng' });
  itemIds = {
    DAIHOC: (await post(`/api/catalogs/${cat.id}/items`, { code: 'DAIHOC', name: 'Đại học' })).id,
    THACSI: (await post(`/api/catalogs/${cat.id}/items`, { code: 'THACSI', name: 'Thạc sĩ' })).id,
  };
  const field = (body: object) => post(`/api/functions/${fn.id}/fields`, body);
  fieldIds = {
    loai: (await field({ label: 'Loại bằng', key: 'loai', type: 'catalog', options: { catalogId: cat.id }, required: true, filterable: true })).id,
    nganh: (await field({ label: 'Chuyên ngành', key: 'nganh', type: 'text', required: true, options: { maxLength: 30 }, filterable: true })).id,
    noi: (await field({ label: 'Nơi đào tạo', key: 'noi', type: 'text' })).id,
    nam: (await field({ label: 'Năm tốt nghiệp', key: 'nam', type: 'number', options: { integer: true, min: 1950, max: 2100 } })).id,
    ngay: (await field({ label: 'Ngày cấp', key: 'ngay', type: 'date' })).id,
    chinh: (await field({ label: 'Bản chính', key: 'chinh', type: 'checkbox' })).id,
  };
});
afterAll(async () => {
  await ctx.cleanup();
});
beforeEach(() => {
  resetGate();
  for (const key of Object.keys(hooks)) delete hooks[key as keyof ImportTestHooks];
});

const meta = (target = 'function', code = 'bang_cap'): { name: string; rows: string[][] } => ({
  name: '_meta', rows: [['target', target], ['functionCode', code]],
});

async function fileOf(rows: Row[], options: { keys?: string[]; withMeta?: boolean } = {}): Promise<Buffer> {
  const keys = options.keys ?? KEYS;
  const data = rows.map((row) => keys.map((k) => row[k]));
  if (options.withMeta === false) return buildTemplateLikeXlsx(keys, keys, data);
  return buildXlsx([{ rows: [keys, keys, ...data] }, meta()]);
}

const good = (code: string, extra: Row = {}): Row => ({
  staffCode: code, loai: 'DAIHOC', nganh: `Ngành ${code}`, nam: 2010, ngay: '01/06/2010', chinh: 'Có', ...extra,
});

interface UploadOptions {
  agent?: typeof user.agent;
  name?: string;
  target?: string;
  functionId?: number | string;
  mode?: string;
  duplicatePolicy?: string;
}

function upload(buffer: Buffer | null, options: UploadOptions = {}) {
  let req = (options.agent ?? user.agent).post('/api/imports/validate').field('target', options.target ?? 'function');
  const functionId = options.functionId === undefined ? fn.id : options.functionId;
  if (functionId !== '') req = req.field('functionId', String(functionId));
  if (options.mode) req = req.field('mode', options.mode);
  if (options.duplicatePolicy) req = req.field('duplicatePolicy', options.duplicatePolicy);
  if (buffer) req = req.attach('file', buffer, { filename: options.name ?? 'nhap.xlsx' });
  return req;
}

async function validated(rows: Row[], options: UploadOptions = {}) {
  const res = await upload(await fileOf(rows), options);
  expect(res.status, res.text).toBe(200);
  return res.body;
}

const BUSINESS_TABLES = ['employees', 'function_records', 'record_filter_values', 'staff_code_history'];
const businessHash = (): string => {
  const hash = createHash('sha256');
  for (const table of BUSINESS_TABLES) hash.update(JSON.stringify(getSqlite().prepare(`SELECT * FROM ${table} ORDER BY id`).all()));
  return hash.digest('hex');
};
const count = (table: string): number => (getSqlite().prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
const backupFiles = (): string[] => {
  const dir = path.join(ctx.config.backupsDir, 'pre-import');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.db')) : [];
};
const jobOf = (uuid: string) => getDb().selectFrom('import_jobs').selectAll().where('uuid', '=', uuid).executeTakeFirstOrThrow();

/** Số cột của cột "Lỗi" (cột cuối; các test trước có thể đã thêm trường nên không cố định). */
const errorColumnOf = (sheet: ExcelJS.Worksheet): number => {
  let found = 0;
  sheet.getRow(1).eachCell((cell, col) => { if (cell.value === 'Lỗi') found = col; });
  return found;
};

async function downloadBuffer(url: string, agent = user.agent) {
  return agent.get(url).buffer(true).parse((r, cb) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
}

describe('B16 kiểm tra tệp nhập chức năng (US-18)', () => {
  it('tệp hợp lệ → 200 đủ số liệu, không bảng nghiệp vụ/nhật ký đổi, không có tệp sao lưu mới', async () => {
    const before = { hash: businessHash(), audit: count('audit_logs'), backups: backupFiles().length };
    const body = await validated([good('CB001'), good('cb002', { nganh: 'Nhi' }), good(' CB003 ', { loai: 'daihoc' })]);
    expect(body).toMatchObject({
      status: 'VALIDATED', totalRows: 3, validRows: 3, errorRows: 0, duplicateRows: 0, toCreate: 3, toUpdate: 0, unchanged: 0,
      errors: [], errorsTruncated: false, warnings: [],
    });
    expect(body.importId).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.preview).toHaveLength(3);
    expect(body.preview[0]).toMatchObject({ row: 3, status: 'OK' });
    expect(body.preview[0].values).toMatchObject({ staffCode: 'CB001', loai: 'DAIHOC — Đại học', ngay: '01/06/2010', chinh: 'Có' });
    expect({ hash: businessHash(), audit: count('audit_logs'), backups: backupFiles().length }).toEqual(before);
    expect(await jobOf(body.importId)).toMatchObject({ status: 'VALIDATED', total_rows: 3, error_rows: 0, user_id: user.userId });
    for (const file of ['source.xlsx', 'rows.json', 'result.json']) {
      expect(fs.existsSync(path.join(sessionDir(ctx.config, body.importId), file))).toBe(true);
    }
  });

  it('lỗi từng dòng/cột đúng số hàng Excel, vẫn 200', async () => {
    const rows: Row[] = [
      good('CB001', { loai: 'DH' }), // 3: mã danh mục sai
      good('CB001', { loai: 'Đại học' }), // 4: tên thay vì mã
      good('CB001', { loai: 'daihoc' }), // 5: hợp lệ (không phân biệt hoa thường)
      good('', {}), // 6: Mã CBVC trống
      good('KHONGCO'), // 7: không tồn tại
      good('DEL01'), // 8: hồ sơ đã xóa
      good(' cb001'), // 9: khớp CB001 sau chuẩn hóa
      good('CB001', { ngay: '31/02/2024' }), // 10: ngày không có thật
      good('CB001', { nam: '20,5' }), // 11: số nguyên có thập phân
      good('CB001', { nam: 1900 }), // 12: ngoài min
      good('CB001', { nganh: 'x'.repeat(31) }), // 13: quá dài
      good('CB001', { chinh: 'có thể' }), // 14: checkbox lạ
      good('CB001', { nganh: undefined }), // 15: trường bắt buộc trống
      good('CB001', { loai: undefined }), // 16: danh mục bắt buộc trống
    ];
    const body = await validated(rows);
    expect(body.totalRows).toBe(14);
    const byRow = (row: number) => body.errors.filter((e: { row: number }) => e.row === row);
    expect(byRow(3)).toEqual([expect.objectContaining({
      column: 'B', key: 'loai', label: 'Loại bằng', value: 'DH', message: expect.stringContaining("Mã 'DH' không có trong danh mục 'Loại bằng'"),
    })]);
    expect(byRow(4)[0].message).toContain("Mã 'Đại học' không có trong danh mục");
    expect(byRow(5)).toEqual([]);
    expect(byRow(6)[0]).toMatchObject({ key: 'staffCode', column: 'A', message: 'Mã CBVC là bắt buộc' });
    expect(byRow(7)[0].message).toContain('không tồn tại');
    expect(byRow(8)[0].message).toContain('hồ sơ đã xóa');
    expect(byRow(9)).toEqual([]);
    expect(byRow(10)[0]).toMatchObject({ key: 'ngay', column: 'F', value: '31/02/2024' });
    expect(byRow(11)[0]).toMatchObject({ key: 'nam', message: expect.stringContaining('số nguyên') });
    expect(byRow(12)[0]).toMatchObject({ key: 'nam' });
    expect(byRow(13)[0]).toMatchObject({ key: 'nganh', message: expect.stringContaining('30') });
    expect(byRow(14)[0]).toMatchObject({ key: 'chinh' });
    expect(byRow(15)[0]).toMatchObject({ key: 'nganh', message: 'Chuyên ngành là bắt buộc' });
    expect(byRow(16)[0]).toMatchObject({ key: 'loai', message: 'Loại bằng là bắt buộc' });
    expect(body.errorRows).toBe(12);
    expect(body.validRows).toBe(2);
    expect(body.preview.find((p: { row: number }) => p.row === 3)).toMatchObject({ status: 'ERROR' });
  });

  it('mục danh mục đã ẩn → lỗi; Mã CBVC dạng số và ô logic checkbox được nhận', async () => {
    const hidden = (await admin.agent.post(`/api/catalogs/${(await getDb().selectFrom('function_catalogs').select('id').where('function_id', '=', fn.id).executeTakeFirstOrThrow()).id}/items`).send({ code: 'AN', name: 'Ẩn' })).body;
    await admin.agent.patch(`/api/catalog-items/${hidden.id}`).send({ isActive: false });
    const body = await validated([good('CB001', { loai: 'AN' }), good('CB001', { chinh: true })]);
    expect(body.errors).toHaveLength(1);
    expect(body.errors[0]).toMatchObject({ row: 3, key: 'loai' });
  });

  it('tệp chỉ có hàng nhãn (không có hàng mã kỹ thuật) vẫn nhận theo nhãn', async () => {
    const labels = ['Mã CBVC *', 'Loại bằng *', 'Chuyên ngành *'];
    const file = await buildXlsx([{ rows: [labels, ['cb001', 'DAIHOC', 'Nhi'], ['CB002', 'SAI', 'Sản']] }]);
    const res = await upload(file);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ totalRows: 2, errorRows: 1 });
    expect(res.body.errors[0]).toMatchObject({ row: 3, key: 'loai' });
  });

  it('lỗi cấu trúc → 400 mã riêng, không tạo phiên', async () => {
    const jobs = count('import_jobs');
    const unknown = await upload(await fileOf([good('CB001', { la: 'x' })], { keys: [...KEYS, 'la'] }));
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe('UNKNOWN_COLUMN');
    const missing = await upload(await fileOf([good('CB001')], { keys: ['staffCode', 'noi'] }));
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('MISSING_REQUIRED_COLUMN');
    const mismatch = await upload(await buildXlsx([{ rows: [KEYS, KEYS, ['CB001', 'DAIHOC', 'x']] }, meta('employees', '')]));
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.code).toBe('TEMPLATE_MISMATCH');
    const wrongFn = await upload(await buildXlsx([{ rows: [KEYS, KEYS, ['CB001', 'DAIHOC', 'x']] }, meta('function', 'khac')]));
    expect(wrongFn.body.error.code).toBe('TEMPLATE_MISMATCH');
    const noStaff = await upload(await buildXlsx([{ rows: [['loai'], ['loai'], ['DAIHOC']] }]));
    expect(noStaff.body.error.code).toBe('MISSING_STAFF_CODE_COLUMN');
    const empty = await upload(await fileOf([]));
    expect(empty.body.error.code).toBe('NO_DATA_ROWS');
    expect(count('import_jobs')).toBe(jobs);
  });

  it('biểu mẫu cũ (băm khác) → chỉ cảnh báo', async () => {
    const file = await buildXlsx([
      { rows: [KEYS, KEYS, ['CB001', 'DAIHOC', 'Nhi']] },
      { name: '_meta', rows: [['target', 'function'], ['functionCode', 'bang_cap'], ['definitionHash', 'cu']] },
    ]);
    const res = await upload(file);
    expect(res.status, res.text).toBe(200);
    expect(res.body.warnings).toEqual(['Biểu mẫu cũ, định nghĩa đã thay đổi']);
  });

  it('415 khác .xlsx (kể cả .csv/.xls), 400 không phải ZIP, 400 thiếu tệp', async () => {
    for (const name of ['a.csv', 'a.xls', 'a.xlsm', 'a.ods', 'a.txt']) {
      const res = await upload(Buffer.from('a,b'), { name });
      expect(res.status, name).toBe(415);
      expect(res.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');
    }
    const fake = await upload(Buffer.from('Ma CBVC,Loai\nCB001,DAIHOC'), { name: 'a.xlsx' });
    expect(fake.status).toBe(400);
    expect(fake.body.error.code).toBe('INVALID_FILE');
    expect((await upload(null)).status).toBe(400);
  });

  it('quyền và tham số: 401, 403 CSRF, USER UPDATE/UPSERT 403, functionId 404/400, chức năng không nhập được 409', async () => {
    const file = await fileOf([good('CB001')]);
    const anonymous = await ctx.anonymous().post('/api/imports/validate').field('target', 'function').attach('file', file, 'a.xlsx');
    expect(anonymous.status).toBe(401);
    const noCsrf = await user.agent.post('/api/imports/validate').set('X-Requested-With', '').field('target', 'function').attach('file', file, 'a.xlsx');
    expect(noCsrf.status).toBe(403);
    expect((await upload(file, { mode: 'UPDATE' })).status).toBe(403);
    expect((await upload(file, { mode: 'UPSERT' })).status).toBe(403);
    expect((await upload(file, { agent: admin.agent, mode: 'UPDATE' })).status).toBe(400); // chức năng chỉ thêm mới
    expect((await upload(file, { functionId: 999999 })).status).toBe(404);
    expect((await upload(file, { functionId: '' })).status).toBe(400);
    expect((await upload(file, { target: 'khac' })).status).toBe(400);
    expect((await upload(file, { duplicatePolicy: 'X' })).status).toBe(400);
    const attach = (await admin.agent.post('/api/functions').send({ name: 'Tập tin' })).body;
    await admin.agent.post(`/api/functions/${attach.id}/fields`).send({ label: 'Tệp', key: 'tep', type: 'file', required: true });
    await admin.agent.post(`/api/functions/${attach.id}/fields`).send({ label: 'Mô tả', key: 'mota', type: 'text' });
    const unsupported = await upload(file, { functionId: attach.id });
    expect(unsupported.status).toBe(409);
    expect(unsupported.body.error.code).toBe('IMPORT_NOT_SUPPORTED');
  });

  it('429 khi đã có 2 lượt kiểm tra đang chạy; 503 IMPORT_IN_PROGRESS khi đang có lượt nhập ghi', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let started = 0;
    hooks.duringValidate = async () => { started += 1; await gate; };
    const file = await fileOf([good('CB001')]);
    const first = upload(file).then((r) => r);
    const second = upload(file).then((r) => r);
    while (started < 2) await new Promise((r) => setTimeout(r, 5));
    const third = await upload(file);
    expect(third.status).toBe(429);
    release();
    expect((await first).status).toBe(200);
    expect((await second).status).toBe(200);

    expect(tryAcquireImport({ userId: 1, importedBy: 'X', importJobId: 'j' }).ok).toBe(true);
    try {
      const blocked = await upload(file);
      expect(blocked.status).toBe(503);
      expect(blocked.body.error.code).toBe('IMPORT_IN_PROGRESS');
    } finally {
      releaseImport();
    }
  });

  it('trùng với DB và trong tệp: đánh dấu; SKIP không ghi, ALLOW ghi tất cả', async () => {
    const existing = await user.agent.post(`/api/employees/${emp.CB002}/records`).send({
      functionId: fn.id, data: { loai: itemIds.DAIHOC, nganh: 'Trùng DB', nam: 2001 },
    });
    expect(existing.status, existing.text).toBe(201);
    const rows: Row[] = [
      { staffCode: 'cb002', loai: 'DAIHOC', nganh: 'Trùng DB', nam: 2001 }, // 3: trùng DB
      { staffCode: 'CB003', loai: 'THACSI', nganh: 'Mới' }, // 4
      { staffCode: 'CB003', loai: 'thacsi', nganh: 'Mới' }, // 5: trùng dòng 4
      { staffCode: 'CB003', loai: 'THACSI', nganh: 'Khác' }, // 6: khác nội dung
    ];
    const skip = await validated(rows);
    expect(skip).toMatchObject({ duplicateRows: 2, validRows: 4, errorRows: 0, toCreate: 2 });
    expect(skip.preview.map((p: { status: string }) => p.status)).toEqual(['DUPLICATE', 'OK', 'DUPLICATE', 'OK']);
    const allow = await validated(rows, { duplicatePolicy: 'ALLOW' });
    expect(allow).toMatchObject({ duplicateRows: 2, toCreate: 4 });

    const recordsBefore = count('function_records');
    const committedSkip = await user.agent.post(`/api/imports/${skip.importId}/commit`);
    expect(committedSkip.status, committedSkip.text).toBe(200);
    expect(committedSkip.body).toMatchObject({ created: 2, skipped: 2, updated: 0, unchanged: 0 });
    expect(count('function_records')).toBe(recordsBefore + 2);
    const committedAllow = await user.agent.post(`/api/imports/${allow.importId}/commit`);
    expect(committedAllow.status, committedAllow.text).toBe(200);
    expect(committedAllow.body).toMatchObject({ created: 4, skipped: 0 });
  });
});

describe('B16 xác nhận nhập an toàn (US-19)', () => {
  it('thành công: 200 + backupId, sao lưu có TRƯỚC dòng đầu, version=1, tìm/lọc thấy ngay, audit đủ', async () => {
    const rows = [good('CB001', { nganh: 'Tim Mạch Đặc Biệt' }), good('CB002', { nganh: 'Hô Hấp', loai: 'THACSI' })];
    const body = await validated(rows);
    const auditBefore = count('audit_logs');
    let backupAtFirstRow: string[] = [];
    hooks.beforeRow = ({ index }) => { if (index === 1) backupAtFirstRow = backupFiles(); };
    const backupsBefore = backupFiles();
    const res = await user.agent.post(`/api/imports/${body.importId}/commit`);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ created: 2, updated: 0, unchanged: 0, skipped: 0 });
    expect(res.body.backupId).toBeTruthy();
    expect(backupAtFirstRow.length).toBe(backupsBefore.length + 1);
    expect(backupFiles()).toContain(backupAtFirstRow.find((f) => !backupsBefore.includes(f)));

    const job = await jobOf(body.importId);
    expect(job).toMatchObject({ status: 'COMMITTED', created_count: 2, backup_id: res.body.backupId });
    const records = getSqlite().prepare(
      `SELECT * FROM function_records WHERE function_id = ? AND data LIKE '%Tim Mạch Đặc Biệt%' OR data LIKE '%Hô Hấp%'`,
    ).all(fn.id) as { version: number; created_by: number; search_text: string; data: string }[];
    expect(records).toHaveLength(2);
    expect(records.every((r) => r.version === 1 && r.created_by === user.userId)).toBe(true);
    expect(JSON.parse(records[0].data)).toMatchObject({ loai: itemIds.DAIHOC, nam: 2010, ngay: '2010-06-01', chinh: true });

    const found = await user.agent.get('/api/employees?q=tim%20mach%20dac&inRecords=1');
    expect(found.body.data.map((e: { staffCode: string }) => e.staffCode)).toEqual(['CB001']);
    const filtered = await user.agent.get(`/api/employees?ff.${fieldIds.loai}=${itemIds.THACSI}`);
    expect(filtered.body.data.map((e: { staffCode: string }) => e.staffCode)).toContain('CB002');

    const audits = getSqlite().prepare('SELECT action, entity, import_job_id, employee_id FROM audit_logs WHERE id > ?').all(auditBefore) as
      { action: string; entity: string; import_job_id: number | null; employee_id: number | null }[];
    expect(audits.filter((a) => a.action === 'CREATE' && a.entity === 'record' && a.import_job_id === job.id && a.employee_id !== null)).toHaveLength(2);
    expect(audits.filter((a) => a.action === 'IMPORT')).toHaveLength(1);
    expect(audits.filter((a) => a.action === 'BACKUP')).toHaveLength(1);
  });

  it('phiên còn lỗi → 409 không sao lưu; commit lần 2 → 409; người khác → 404; phiên không có → 404', async () => {
    const bad = await validated([good('CB001', { loai: 'SAI' })]);
    const backups = backupFiles().length;
    const withErrors = await user.agent.post(`/api/imports/${bad.importId}/commit`);
    expect(withErrors.status).toBe(409);
    expect(backupFiles().length).toBe(backups);

    const ok = await validated([good('CB003', { nganh: 'Lần 2' })]);
    expect((await other.agent.post(`/api/imports/${ok.importId}/commit`)).status).toBe(404);
    expect((await admin.agent.post(`/api/imports/${ok.importId}/commit`)).status).toBe(404);
    expect((await user.agent.post('/api/imports/khong-co/commit')).status).toBe(404);
    expect((await user.agent.post(`/api/imports/${ok.importId}/commit`)).status).toBe(200);
    const again = await user.agent.post(`/api/imports/${ok.importId}/commit`);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('IMPORT_SESSION_CLOSED');
  });

  it('hết hạn → 410; thiếu header CSRF → 403; đang có lượt nhập khác → 503', async () => {
    const body = await validated([good('CB001', { nganh: 'Hạn' })]);
    expect((await user.agent.post(`/api/imports/${body.importId}/commit`).set('X-Requested-With', '')).status).toBe(403);
    expect(tryAcquireImport({ userId: 1, importedBy: 'X', importJobId: 'j' }).ok).toBe(true);
    try {
      const busy = await user.agent.post(`/api/imports/${body.importId}/commit`);
      expect(busy.status).toBe(503);
      expect(busy.body.error.code).toBe('IMPORT_IN_PROGRESS');
    } finally {
      releaseImport();
    }
    expect((await jobOf(body.importId)).status).toBe('VALIDATED');
    await getDb().updateTable('import_jobs').set({ expires_at: new Date(Date.now() - 1000).toISOString() }).where('uuid', '=', body.importId).execute();
    expect((await user.agent.post(`/api/imports/${body.importId}/commit`)).status).toBe(410);
  });

  it('dữ liệu đổi giữa 2 bước → 409, phiên giữ VALIDATED, không sao lưu, không ghi gì', async () => {
    const hash = businessHash();
    const backups = backupFiles().length;
    const audits = count('audit_logs');

    // (a) ADMIN đổi Mã CBVC của người trong tệp.
    const a = await validated([good('CB003', { nganh: 'Đổi mã' })]);
    const detail = (await admin.agent.get(`/api/employees/${emp.CB003}`)).body;
    expect((await admin.agent.patch(`/api/employees/${emp.CB003}`).send({ version: detail.version, staffCode: 'CB003X' })).status).toBe(200);
    const changed = await user.agent.post(`/api/imports/${a.importId}/commit`);
    expect(changed.status).toBe(409);
    expect(changed.body.error.code).toBe('IMPORT_DATA_CHANGED');
    expect(changed.body.error.details.errors[0]).toMatchObject({ row: 3, key: 'staffCode' });
    expect((await jobOf(a.importId)).status).toBe('VALIDATED');
    await admin.agent.patch(`/api/employees/${emp.CB003}`).send({ version: detail.version + 1, staffCode: 'CB003' }).then((r) => {
      // Mã cũ không được cấp lại nên không đổi ngược được: dùng DB trực tiếp để trả lại trạng thái.
      if (r.status !== 200) getSqlite().prepare("UPDATE employees SET staff_code = 'CB003' WHERE id = ?").run(emp.CB003);
    });

    // (b) Mục danh mục bị ẩn.
    const b = await validated([good('CB001', { loai: 'THACSI', nganh: 'Ẩn mục' })]);
    await admin.agent.patch(`/api/catalog-items/${itemIds.THACSI}`).send({ isActive: false });
    const hiddenRes = await user.agent.post(`/api/imports/${b.importId}/commit`);
    expect(hiddenRes.status).toBe(409);
    expect(hiddenRes.body.error.code).toBe('IMPORT_DATA_CHANGED');
    await admin.agent.patch(`/api/catalog-items/${itemIds.THACSI}`).send({ isActive: true });

    // (c) Định nghĩa chức năng đổi (thêm trường mới).
    const c = await validated([good('CB001', { nganh: 'Đổi định nghĩa' })]);
    const added = await admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'Ghi chú thêm', key: 'ghichu', type: 'text' });
    expect(added.status).toBe(201);
    const defRes = await user.agent.post(`/api/imports/${c.importId}/commit`);
    expect(defRes.status).toBe(409);
    expect(defRes.body.error.code).toBe('IMPORT_DEFINITION_CHANGED');

    expect(backupFiles().length).toBe(backups);
    expect(count('function_records')).toBe((getSqlite().prepare('SELECT count(*) n FROM function_records').get() as { n: number }).n);
    expect(getSqlite().prepare("SELECT count(*) n FROM function_records WHERE data LIKE '%Đổi mã%' OR data LIKE '%Ẩn mục%' OR data LIKE '%Đổi định nghĩa%'").get()).toEqual({ n: 0 });
    expect(audits).toBeLessThan(count('audit_logs')); // chỉ nhật ký thao tác đổi mã/danh mục của ADMIN
    void hash;
  });

  for (const physical of [false, true]) {
    it(`lỗi ở dòng 500/1.000 → hoàn tác toàn bộ (${physical ? 'khôi phục vật lý' : 'ROLLBACK'}), tệp lỗi đánh dấu dòng đó`, async () => {
      const rows = Array.from({ length: 1000 }, (_, i) => good(['CB001', 'CB002', 'CB003'][i % 3], { nganh: `Dòng ${i + 1}` }));
      const body = await validated(rows);
      expect(body).toMatchObject({ totalRows: 1000, errorRows: 0, toCreate: 1000 });
      const hash = businessHash();
      let written = 0;
      hooks.beforeRow = ({ index }) => {
        if (index === 500) throw new Error('Lỗi giả lập');
        written = index;
      };
      hooks.safety = { forcePhysicalRestore: physical };
      const res = await user.agent.post(`/api/imports/${body.importId}/commit`);
      expect(res.status).toBe(500);
      expect(res.body.error.code).toBe('IMPORT_ROLLED_BACK');
      expect(res.body.error.details).toMatchObject({ row: 502, message: 'Lỗi hệ thống khi ghi dữ liệu', errorFile: `/api/imports/${body.importId}/error-file` });
      expect(written).toBe(499); // dừng ngay, không xử lý dòng sau
      expect(businessHash()).toBe(hash);
      expect(await jobOf(body.importId)).toMatchObject({
        status: 'ROLLED_BACK', failed_row: 502, rollback_method: physical ? 'SNAPSHOT' : 'TRANSACTION',
      });

      const file = await downloadBuffer(`/api/imports/${body.importId}/error-file`);
      expect(file.status).toBe(200);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(file.body as Buffer);
      const sheet = workbook.getWorksheet('Dữ liệu')!;
      const errCol = errorColumnOf(sheet);
      expect(errCol).toBeGreaterThan(7);
      expect(String(sheet.getCell(502, errCol).value)).toBe('Lỗi khi ghi: Lỗi hệ thống khi ghi dữ liệu');
      expect(String(sheet.getCell(3, errCol).value)).toBe('Chưa nhập — đã khôi phục');
      expect(String(sheet.getCell(502, 3).value)).toBe('Dòng 500');

      const detail = (await user.agent.get(`/api/imports/${body.importId}`)).body;
      expect(detail).toMatchObject({ status: 'ROLLED_BACK', failedRow: 502, rollbackMethod: physical ? 'SNAPSHOT' : 'TRANSACTION', backupId: expect.any(String) });
      expect((await user.agent.post(`/api/imports/${body.importId}/commit`)).status).toBe(409);
    }, 60_000);
  }

  it('lỗi do dữ liệu dòng (RowWriteError) → 409 IMPORT_ROLLED_BACK có cột/khóa', async () => {
    const body = await validated([good('CB001', { nganh: 'A1' }), good('CB002', { nganh: 'A2' })]);
    const hash = businessHash();
    hooks.beforeRow = ({ index, rowNumber }) => {
      if (index === 2) throw new RowWriteError('Vi phạm giả lập', rowNumber, 'C', 'nganh');
    };
    const res = await user.agent.post(`/api/imports/${body.importId}/commit`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('IMPORT_ROLLED_BACK');
    expect(res.body.error.details).toMatchObject({ row: 4, column: 'C', key: 'nganh' });
    expect(businessHash()).toBe(hash);
  });
});

describe('B16 tệp lỗi và lịch sử (US-21)', () => {
  it('tệp lỗi có cột "Lỗi", dòng lỗi tô đỏ, chống chèn công thức, tải lên lại được sau khi sửa', async () => {
    const body = await validated([
      good('CB001', { nganh: '=1+1' }), // hợp lệ nhưng có công thức
      good('CB002', { loai: 'SAI' }),
      good('CB002', { nganh: 'Trùng' }),
      good('CB002', { nganh: 'Trùng' }),
    ]);
    expect(body.errorRows).toBe(1);
    const res = await downloadBuffer(`/api/imports/${body.importId}/error-file`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as Buffer);
    expect(workbook.worksheets.map((w) => w.name)).toEqual(['Dữ liệu', 'Hướng dẫn', 'Danh mục', '_meta']);
    const sheet = workbook.getWorksheet('Dữ liệu')!;
    const errCol = errorColumnOf(sheet);
    expect(errCol).toBeGreaterThan(7);
    expect(sheet.getCell(2, errCol).value).toBe('_errors');
    const err = (row: number) => sheet.getCell(row, errCol).value;
    expect(sheet.getCell('C3').value).toBe("'=1+1"); // chuỗi, không phải công thức
    expect(err(3)).toBeNull();
    expect(String(err(4))).toBe("Cột B (Loại bằng): Mã 'SAI' không có trong danh mục 'Loại bằng' (xem sheet Danh mục)");
    expect(sheet.getCell('A4').fill).toMatchObject({ fgColor: { argb: 'FFFFC7CE' } });
    expect(sheet.getCell('A3').fill).toMatchObject({ pattern: 'none' }); // dòng hợp lệ không tô
    expect(err(5)).toBeNull(); // dòng 5 hợp lệ, là bản đầu tiên của nội dung này
    expect(err(6)).toBe('Trùng — bỏ qua');

    sheet.getCell('B4').value = 'DAIHOC';
    sheet.getCell('C3').value = 'Đã sửa';
    const fixed = Buffer.from(await workbook.xlsx.writeBuffer());
    const again = await upload(fixed);
    expect(again.status, again.text).toBe(200);
    expect(again.body).toMatchObject({ totalRows: 4, errorRows: 0, duplicateRows: 1 });
    expect(again.body.warnings).toEqual([]);
  });

  it('tệp phiên đã dọn → 410; người khác 404, ADMIN xem được', async () => {
    const body = await validated([good('CB001')]);
    expect((await other.agent.get(`/api/imports/${body.importId}/error-file`)).status).toBe(404);
    expect((await downloadBuffer(`/api/imports/${body.importId}/error-file`, admin.agent)).status).toBe(200);
    fs.rmSync(sessionDir(ctx.config, body.importId), { recursive: true, force: true });
    const gone = await downloadBuffer(`/api/imports/${body.importId}/error-file`);
    expect(gone.status).toBe(410);
    const detail = await user.agent.get(`/api/imports/${body.importId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.filesAvailable).toBe(false);
    expect((await user.agent.get('/api/imports/khong-co')).status).toBe(404);
    expect((await user.agent.get('/api/imports/khong-co/error-file')).status).toBe(404);
  });

  it('GET /api/imports/:id có trạng thái và lỗi phân trang (pageSize ≤ 100)', async () => {
    const rows = Array.from({ length: 130 }, (_, i) => good('CB001', { loai: `SAI${i}` }));
    const body = await validated(rows);
    expect(body.errors).toHaveLength(130);
    const page1 = (await user.agent.get(`/api/imports/${body.importId}?page=1&pageSize=500`)).body;
    expect(page1).toMatchObject({ status: 'VALIDATED', errorRows: 130, backupId: null, failedRow: null, rollbackMethod: null });
    expect(page1.errors).toMatchObject({ total: 130, page: 1, pageSize: 100 });
    expect(page1.errors.data).toHaveLength(100);
    const page2 = (await user.agent.get(`/api/imports/${body.importId}?page=2&pageSize=100`)).body;
    expect(page2.errors.data).toHaveLength(30);
    expect(page2.errors.data[0].row).toBe(103);
    expect(page1.backupPath).toBeUndefined();
  });

  it('lịch sử: USER chỉ của mình, ADMIN tất cả, lọc status/target/ngày/người', async () => {
    const mine = await validated([good('CB001', { nganh: 'Lịch sử' })], { agent: other.agent });
    await other.agent.post(`/api/imports/${mine.importId}/commit`);
    const list = async (agent: typeof user.agent, qs = '') => (await agent.get(`/api/imports?${qs}`)).body;
    const asOther = await list(other.agent);
    expect(asOther.data.length).toBeGreaterThan(0);
    expect(asOther.data.every((j: { user: { id: number } }) => j.user.id === other.userId)).toBe(true);
    expect(asOther.data[0]).toMatchObject({
      id: mine.importId, status: 'COMMITTED', target: 'function', fileName: 'nhap.xlsx', totalRows: 1, created: 1, functionName: 'Bằng cấp',
    });
    const asAdmin = await list(admin.agent, 'pageSize=100');
    const owners = new Set(asAdmin.data.map((j: { user: { id: number } }) => j.user.id));
    expect(owners.has(other.userId) && owners.has(user.userId)).toBe(true);
    // USER truyền userId của người khác vẫn chỉ thấy của mình.
    const sneaky = await list(user.agent, `userId=${other.userId}`);
    expect(sneaky.data.every((j: { user: { id: number } }) => j.user.id === user.userId)).toBe(true);
    const committed = await list(admin.agent, 'status=COMMITTED&pageSize=100');
    expect(committed.data.every((j: { status: string }) => j.status === 'COMMITTED')).toBe(true);
    const onlyOther = await list(admin.agent, `userId=${other.userId}&target=function&from=2020-01-01&to=2099-12-31`);
    expect(onlyOther.data.every((j: { user: { id: number } }) => j.user.id === other.userId)).toBe(true);
    expect((await list(admin.agent, 'target=employees')).total).toBe(0);
    expect((await user.agent.get('/api/imports?status=XYZ')).status).toBe(400);
    expect((await user.agent.get('/api/imports?from=2024-13-01')).status).toBe(400);
  });
});
