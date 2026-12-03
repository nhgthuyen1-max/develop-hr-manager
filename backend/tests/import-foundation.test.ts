import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { migrateToLatest } from '../src/db/migrations';
import { AppError } from '../src/lib/errors';
import { cleanupTemporaryFiles } from '../src/lib/files';
import {
  convertCheckbox,
  convertDate,
  convertNumber,
  convertStaffCode,
  convertText,
  isEmptyCell,
  resolveCatalogCode,
  RawCell,
} from '../src/modules/import/cells';
import {
  createImportJob,
  IMPORT_SESSION_TTL_MS,
  readSessionResult,
  readSessionRows,
  requireActiveJob,
  sessionDir,
  updateImportJob,
} from '../src/modules/import/jobs';
import { readXlsxUpload } from '../src/modules/import/xlsx-reader';
import { buildTemplateLikeXlsx, buildXlsx, withZipEntries } from './import-helpers';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.cleanup();
});

const limits = { maxRows: 10000, maxBytes: 10 * 1024 * 1024 };
const KEYS = ['staffCode', 'fullName', 'dateOfBirth', 'phone'];
const LABELS = ['Mã CBVC *', 'Họ tên *', 'Ngày sinh *', 'Điện thoại'];

async function expectAppError(promise: Promise<unknown>, status: number, code: string): Promise<AppError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).status).toBe(status);
  expect((error as AppError).code).toBe(code);
  return error as AppError;
}

const upload = (buffer: Buffer, originalname = 'nhan-su.xlsx') => ({ buffer, originalname });

describe('migration 003_import', () => {
  it('có bảng import_jobs đủ cột 5.4.4 và audit_logs.import_job_id; chạy lại không áp thêm', async () => {
    const columns = (table: string) =>
      (getSqlite().prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    expect(columns('import_jobs')).toEqual(
      expect.arrayContaining([
        'uuid', 'user_id', 'target', 'function_id', 'mode', 'duplicate_policy', 'original_name', 'size', 'status',
        'total_rows', 'valid_rows', 'error_rows', 'duplicate_rows', 'created_count', 'updated_count',
        'unchanged_count', 'skipped_count', 'definition_hash', 'backup_id', 'backup_path', 'pre_fingerprint',
        'failed_row', 'rollback_method', 'message', 'created_at', 'expires_at', 'commit_started_at',
        'committed_at', 'finished_at',
      ]),
    );
    expect(columns('audit_logs')).toContain('import_job_id');
    expect(await migrateToLatest(getDb())).toEqual([]);
  });

  it('chấp nhận các trạng thái mới và action IMPORT/IMPORT_ROLLBACK, từ chối giá trị lạ', async () => {
    const { id: userId } = await ctx.insertUser('ADMIN');
    const insertJob = (uuid: string, status: string) =>
      getSqlite()
        .prepare(
          `INSERT INTO import_jobs (uuid, user_id, target, original_name, size, status, expires_at)
           VALUES (?, ?, 'EMPLOYEE', 'a.xlsx', 1, ?, '2099-01-01T00:00:00.000Z')`,
        )
        .run(uuid, userId, status);
    for (const status of ['COMMITTING', 'ROLLED_BACK', 'RESTORE_FAILED']) {
      expect(() => insertJob(`u-${status}`, status)).not.toThrow();
    }
    expect(() => insertJob('u-bad', 'LẠ')).toThrow();
    const insertAudit = (action: string) =>
      getSqlite().prepare(`INSERT INTO audit_logs (action, entity, import_job_id) VALUES (?, 'import', 1)`).run(action);
    expect(() => insertAudit('IMPORT')).not.toThrow();
    expect(() => insertAudit('IMPORT_ROLLBACK')).not.toThrow();
  });
});

/** Vá `uncompressedSize` của một mục ở cả central directory (+24) lẫn local header (+22). */
function forgeDeclaredSize(zip: Buffer, entryName: string, size: number): Buffer {
  const forged = Buffer.from(zip);
  const name = Buffer.from(entryName);
  const patch = (signature: number, nameOffset: number, sizeOffset: number) => {
    const sig = Buffer.alloc(4);
    sig.writeUInt32LE(signature);
    for (let at = forged.indexOf(sig); at !== -1; at = forged.indexOf(sig, at + 4)) {
      if (forged.subarray(at + nameOffset, at + nameOffset + name.length).equals(name)) {
        forged.writeUInt32LE(size, at + sizeOffset);
      }
    }
  };
  patch(0x02014b50, 46, 24);
  patch(0x04034b50, 30, 22);
  return forged;
}

describe('xlsx-reader', () => {
  it('đọc bảng tiếng Việt: nhận diện hàng mã kỹ thuật, bỏ dòng trống, giữ số hàng thật', async () => {
    const buffer = await buildTemplateLikeXlsx(LABELS, KEYS, [
      ['cb001', 'Nguyễn Văn Ấn', new Date(Date.UTC(1990, 4, 15)), '0912345678'],
      [],
      ['CB002', 'Trần Thị Đức', '20/02/1985', '00123'],
      [undefined, undefined, undefined, undefined],
      ['CB003', { richText: [{ text: 'Lê ' }, { text: 'Văn' }] }, 33000, undefined],
    ]);
    const sheet = await readXlsxUpload(upload(buffer), limits);
    expect(sheet.hasTechnicalRow).toBe(true);
    expect(sheet.columns.map((c) => c.key)).toEqual(KEYS);
    expect(sheet.rows.map((r) => r.rowNumber)).toEqual([3, 5, 7]);
    expect(sheet.rows[0].cells.fullName).toBe('Nguyễn Văn Ấn');
    expect(sheet.rows[0].cells.dateOfBirth).toEqual({ type: 'date', iso: '1990-05-15T00:00:00.000Z' });
    expect(sheet.rows[1].cells.phone).toBe('00123');
    expect(sheet.rows[2].cells.fullName).toBe('Lê Văn');
    expect(sheet.rows[2].cells.dateOfBirth).toBe(33000);
  });

  it('dự phòng theo nhãn hàng 1 khi không có hàng mã kỹ thuật; Mã CBVC ánh xạ thành staffCode', async () => {
    const buffer = await buildXlsx([
      { rows: [['Mã CBVC *', 'Họ tên *'], ['CB001', 'An'], ['CB002', 'Bình']] },
    ]);
    const sheet = await readXlsxUpload(upload(buffer), limits);
    expect(sheet.hasTechnicalRow).toBe(false);
    expect(sheet.columns.map((c) => c.key)).toEqual(['staffCode', 'ho ten']);
    expect(sheet.rows.map((r) => r.rowNumber)).toEqual([2, 3]);
  });

  it('chọn sheet "Dữ liệu", không có thì sheet đầu; đọc sheet _meta', async () => {
    const buffer = await buildXlsx([
      { name: 'Khác', rows: [['x']] },
      { name: 'Dữ liệu', rows: [['Mã CBVC'], ['CB1']] },
      { name: '_meta', rows: [['target', 'employees'], ['definitionHash', 'abc']] },
    ]);
    const sheet = await readXlsxUpload(upload(buffer), limits);
    expect(sheet.sheetName).toBe('Dữ liệu');
    expect(sheet.meta).toEqual({ target: 'employees', definitionHash: 'abc' });
    const first = await readXlsxUpload(
      upload(await buildXlsx([{ name: 'Sheet1', rows: [['Mã CBVC'], ['CB1']] }])),
      limits,
    );
    expect(first.sheetName).toBe('Sheet1');
  });

  it('bỏ qua cột _errors của tệp lỗi', async () => {
    const buffer = await buildTemplateLikeXlsx(['Mã CBVC *', 'Lỗi'], ['staffCode', '_errors'], [['CB1', 'Dòng sai']]);
    const sheet = await readXlsxUpload(upload(buffer), limits);
    expect(sheet.columns.map((c) => c.key)).toEqual(['staffCode']);
    expect(sheet.rows[0].cells).toEqual({ staffCode: 'CB1' });
  });

  it.each(['a.xls', 'a.csv', 'a.xlsm', 'a.ods', 'a.txt', 'a'])('tên tệp %s → 415 UNSUPPORTED_FILE_TYPE', async (name) => {
    const buffer = await buildTemplateLikeXlsx(LABELS, KEYS, [['CB1', 'A', '01/01/1990', '']]);
    await expectAppError(readXlsxUpload(upload(buffer, name), limits), 415, 'UNSUPPORTED_FILE_TYPE');
  });

  it('đuôi .XLSX viết hoa vẫn nhận', async () => {
    const buffer = await buildTemplateLikeXlsx(LABELS, KEYS, [['CB1', 'A', '01/01/1990', '']]);
    await expect(readXlsxUpload(upload(buffer, 'A.XLSX'), limits)).resolves.toBeTruthy();
  });

  it('CSV đổi tên .xlsx → 400 INVALID_FILE; tệp quá lớn → 400', async () => {
    await expectAppError(readXlsxUpload(upload(Buffer.from('a,b\n1,2\n'), 'x.xlsx'), limits), 400, 'INVALID_FILE');
    const big = Buffer.alloc(1024);
    await expectAppError(readXlsxUpload(upload(big), { ...limits, maxBytes: 512 }), 400, 'FILE_TOO_LARGE');
  });

  it('ZIP không có xl/workbook.xml → 400; workbook có vbaProject.bin → 400', async () => {
    const good = await buildTemplateLikeXlsx(LABELS, KEYS, [['CB1', 'A', '01/01/1990', '']]);
    const noWorkbook = await withZipEntries(good, { 'xl/workbook.xml': null });
    await expectAppError(readXlsxUpload(upload(noWorkbook), limits), 400, 'INVALID_FILE');
    const withMacro = await withZipEntries(good, { 'xl/vbaProject.bin': Buffer.from('macro') });
    const error = await expectAppError(readXlsxUpload(upload(withMacro), limits), 400, 'INVALID_FILE');
    expect(error.message).toContain('macro');
  });

  it('zip bomb (> 100 MB giải nén) hoặc > 1.000 mục → 400 trước khi gọi exceljs', async () => {
    const good = await buildTemplateLikeXlsx(LABELS, KEYS, [['CB1', 'A', '01/01/1990', '']]);
    const bomb = await withZipEntries(good, { 'xl/media/bomb.bin': Buffer.alloc(101 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(limits.maxBytes);
    await expectAppError(readXlsxUpload(upload(bomb), limits), 400, 'INVALID_FILE');
    const extra: Record<string, string> = {};
    for (let i = 0; i < 1001; i += 1) extra[`xl/extra/${i}.txt`] = 'x';
    const many = await withZipEntries(good, extra);
    await expectAppError(readXlsxUpload(upload(many), limits), 400, 'INVALID_FILE');
  });

  it('zip bomb khai báo sai kích thước giải nén → 400 nhanh, không phình bộ nhớ', async () => {
    const good = await buildTemplateLikeXlsx(LABELS, KEYS, [['CB1', 'A', '01/01/1990', '']]);
    const bomb = forgeDeclaredSize(
      await withZipEntries(good, { 'xl/worksheets/sheet1.xml': ' '.repeat(300 * 1024 * 1024) }),
      'xl/worksheets/sheet1.xml',
      2000,
    );
    expect(bomb.length).toBeLessThan(limits.maxBytes);
    const rssBefore = process.memoryUsage().rss;
    const started = Date.now();
    await expectAppError(readXlsxUpload(upload(bomb), limits), 400, 'INVALID_FILE');
    expect(Date.now() - started).toBeLessThan(2000);
    expect(process.memoryUsage().rss - rssBefore).toBeLessThan(200 * 1024 * 1024);
  });

  it('mục có kích thước khai báo nhỏ hơn byte thật (vài byte) vẫn bị từ chối', async () => {
    const good = await buildTemplateLikeXlsx(LABELS, KEYS, [['CB1', 'A', '01/01/1990', '']]);
    const forged = forgeDeclaredSize(
      await withZipEntries(good, { 'xl/extra.txt': 'x'.repeat(5000) }),
      'xl/extra.txt',
      10,
    );
    await expectAppError(readXlsxUpload(upload(forged), limits), 400, 'INVALID_FILE');
  });

  it('tệp .xlsx hỏng sau chữ ký ZIP → 400 INVALID_FILE', async () => {
    const garbage = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('rubbish-rubbish')]);
    await expectAppError(readXlsxUpload(upload(garbage), limits), 400, 'INVALID_FILE');
  });

  it('lỗi cấu trúc: 0 dòng, thiếu cột Mã CBVC, cột trùng, mã cấm, > 60 cột, > số dòng tối đa', async () => {
    await expectAppError(
      readXlsxUpload(upload(await buildTemplateLikeXlsx(LABELS, KEYS, [[], []])), limits), 400, 'NO_DATA_ROWS');
    await expectAppError(
      readXlsxUpload(upload(await buildTemplateLikeXlsx(['Họ tên'], ['fullName'], [['A']])), limits),
      400, 'MISSING_STAFF_CODE_COLUMN');
    await expectAppError(
      readXlsxUpload(upload(await buildTemplateLikeXlsx(['Mã', 'Tên', 'Tên 2'], ['staffCode', 'fullName', 'fullName'], [['A', 'B', 'C']])), limits),
      400, 'DUPLICATE_COLUMN');
    await expectAppError(
      readXlsxUpload(upload(await buildTemplateLikeXlsx(['Mã', 'X'], ['staffCode', '__proto__'], [['A', 'B']])), limits),
      400, 'INVALID_COLUMNS');
    const keys = ['staffCode', ...Array.from({ length: 60 }, (_, i) => `f${i}`)];
    await expectAppError(
      readXlsxUpload(upload(await buildTemplateLikeXlsx(keys, keys, [keys.map(() => 'x')])), limits),
      400, 'TOO_MANY_COLUMNS');
    const rows = Array.from({ length: 6 }, (_, i) => [`CB${i}`]);
    await expectAppError(
      readXlsxUpload(upload(await buildTemplateLikeXlsx(['Mã CBVC'], ['staffCode'], rows)), { ...limits, maxRows: 5 }),
      400, 'TOO_MANY_ROWS');
  });

  it('đúng 60 cột và đúng số dòng tối đa vẫn được nhận', async () => {
    const keys = ['staffCode', ...Array.from({ length: 59 }, (_, i) => `f${i}`)];
    const sheet = await readXlsxUpload(
      upload(await buildTemplateLikeXlsx(keys, keys, [keys.map(() => 'x'), keys.map(() => 'y')])),
      { ...limits, maxRows: 2 },
    );
    expect(sheet.columns).toHaveLength(60);
    expect(sheet.rows).toHaveLength(2);
  });

  it('ô công thức: lấy kết quả đã lưu; chưa tính thì giữ undefined', async () => {
    const buffer = await buildTemplateLikeXlsx(['Mã CBVC', 'Tên'], ['staffCode', 'fullName'], [
      ['CB1', { formula: '1+1', result: 2 }],
      ['CB2', { formula: '1+1' }],
    ]);
    const sheet = await readXlsxUpload(upload(buffer), limits);
    expect(sheet.rows[0].cells.fullName).toEqual({ type: 'formula', result: 2 });
    expect(sheet.rows[1].cells.fullName).toEqual({ type: 'formula', result: undefined });
  });
});

describe('cells — bảng chuyển đổi 5.9.2', () => {
  const date = (y: number, m: number, d: number): RawCell => ({ type: 'date', iso: new Date(Date.UTC(y, m - 1, d)).toISOString() });

  it('văn bản: trim, số → chuỗi không .0, rich text đã nối, giữ "00123", độ dài tối đa', () => {
    expect(convertText('  Nguyễn Văn A  ')).toEqual({ ok: true, value: 'Nguyễn Văn A' });
    expect(convertText(123)).toEqual({ ok: true, value: '123' });
    expect(convertText(5.5)).toEqual({ ok: true, value: '5.5' });
    expect(convertText('00123')).toEqual({ ok: true, value: '00123' });
    expect(convertText('   ')).toEqual({ ok: true, value: null });
    expect(convertText(null)).toEqual({ ok: true, value: null });
    expect(convertText('abcdef', { maxLength: 5 }).ok).toBe(false);
    expect(convertText('abcde', { maxLength: 5 }).ok).toBe(true);
    expect(convertText(date(2020, 3, 4))).toEqual({ ok: true, value: '04/03/2020' });
  });

  it('số: ô số, chuỗi số với , hoặc . thập phân, từ chối hàng nghìn, min/max, số nguyên', () => {
    expect(convertNumber(12)).toEqual({ ok: true, value: 12 });
    expect(convertNumber('-12,5')).toEqual({ ok: true, value: -12.5 });
    expect(convertNumber('3.25')).toEqual({ ok: true, value: 3.25 });
    expect(convertNumber('1.000.000').ok).toBe(false);
    expect(convertNumber('abc').ok).toBe(false);
    expect(convertNumber('1.000', { integer: true }).ok).toBe(false);
    expect(convertNumber('1,5', { integer: true }).ok).toBe(false);
    expect(convertNumber(2.5, { integer: true }).ok).toBe(false);
    expect(convertNumber('2000', { integer: true, min: 1950, max: 2100 })).toEqual({ ok: true, value: 2000 });
    expect(convertNumber(1900, { min: 1950 }).ok).toBe(false);
    expect(convertNumber(2200, { max: 2100 }).ok).toBe(false);
    expect(convertNumber(true).ok).toBe(false);
    expect(convertNumber('')).toEqual({ ok: true, value: null });
  });

  it('ngày: ô ngày UTC không lệch múi giờ, chuỗi d/M/yyyy, serial, 31/02 lỗi', () => {
    expect(convertDate(date(1990, 1, 1))).toEqual({ ok: true, value: '1990-01-01' });
    expect(convertDate(date(2024, 12, 31))).toEqual({ ok: true, value: '2024-12-31' });
    expect(convertDate('5/3/1990')).toEqual({ ok: true, value: '1990-03-05' });
    expect(convertDate('05/03/1990')).toEqual({ ok: true, value: '1990-03-05' });
    expect(convertDate('29/02/2024')).toEqual({ ok: true, value: '2024-02-29' });
    expect(convertDate('31/02/2024').ok).toBe(false);
    expect(convertDate('29/02/2023').ok).toBe(false);
    expect(convertDate('1990-01-01').ok).toBe(false);
    expect(convertDate(45000)).toEqual({ ok: true, value: '2023-03-15' });
    expect(convertDate(33000.75)).toEqual({ ok: true, value: '1990-05-07' });
    expect(convertDate(-5).ok).toBe(false);
    expect(convertDate(true).ok).toBe(false);
    expect(convertDate('')).toEqual({ ok: true, value: null });
  });

  it('checkbox: Có/Không, x, 1/0, TRUE/FALSE, ô logic, trống = không, giá trị khác lỗi', () => {
    for (const yes of ['Có', 'có', 'CO', 'x', 'X', '1', 1, 'TRUE', true]) {
      expect(convertCheckbox(yes as RawCell)).toEqual({ ok: true, value: true });
    }
    for (const no of ['Không', 'khong', '0', 0, 'false', false, null, '']) {
      expect(convertCheckbox(no as RawCell)).toEqual({ ok: true, value: false });
    }
    expect(convertCheckbox('có thể').ok).toBe(false);
    expect(convertCheckbox(2).ok).toBe(false);
  });

  it('công thức: lấy kết quả; chưa tính → lỗi; ô lỗi → lỗi', () => {
    expect(convertNumber({ type: 'formula', result: 7 })).toEqual({ ok: true, value: 7 });
    expect(convertText({ type: 'formula', result: 'abc' })).toEqual({ ok: true, value: 'abc' });
    const pending = convertText({ type: 'formula', result: undefined });
    expect(pending).toEqual({ ok: false, error: 'Ô chứa công thức chưa tính' });
    expect(convertDate({ type: 'error', error: '#N/A' }).ok).toBe(false);
  });

  it('isEmptyCell', () => {
    expect(isEmptyCell(null)).toBe(true);
    expect(isEmptyCell('  ')).toBe(true);
    expect(isEmptyCell(0)).toBe(false);
    expect(isEmptyCell({ type: 'formula', result: undefined })).toBe(false);
  });

  it('Mã CBVC: trống lỗi bắt buộc, " cb001" → CB001, số không .0, > 20 ký tự lỗi', () => {
    expect(convertStaffCode(' cb001')).toEqual({ ok: true, value: 'CB001' });
    expect(convertStaffCode(1234)).toEqual({ ok: true, value: '1234' });
    expect(convertStaffCode(null)).toEqual({ ok: false, error: 'Mã CBVC là bắt buộc' });
    expect(convertStaffCode('   ')).toEqual({ ok: false, error: 'Mã CBVC là bắt buộc' });
    expect(convertStaffCode('A'.repeat(21)).ok).toBe(false);
    expect(convertStaffCode('a'.repeat(20)).ok).toBe(true);
  });

  it('mã danh mục: không phân biệt hoa/thường, giữ dấu, thông báo có tên danh mục', () => {
    const items = [{ id: 1, code: 'DAIHOC', name: 'Đại học' }];
    expect(resolveCatalogCode('daihoc', items, 'Loại bằng')).toEqual({ ok: true, value: items[0] });
    expect(resolveCatalogCode(' DAIHOC ', items, 'Loại bằng').ok).toBe(true);
    const bad = resolveCatalogCode('DH', items, 'Loại bằng');
    expect(bad).toEqual({
      ok: false,
      error: "Mã 'DH' không có trong danh mục 'Loại bằng' (xem sheet Danh mục)",
    });
    expect(resolveCatalogCode('Đại học', items, 'Loại bằng').ok).toBe(false);
  });
});

describe('jobs', () => {
  const sheet = { columns: [{ index: 1, key: 'staffCode', label: 'Mã CBVC' }], rows: [{ rowNumber: 3, cells: { staffCode: 'CB1' } }] };

  async function newJob(now?: number) {
    const { id: userId } = await ctx.insertUser('USER');
    return createImportJob(ctx.config, {
      userId,
      target: 'EMPLOYEE',
      originalName: 'nhân sự.xlsx',
      source: Buffer.from('zip'),
      sheet,
      result: { errors: [] },
      counts: { total_rows: 1, valid_rows: 1 },
      now,
    });
  }

  it('tạo phiên: dòng VALIDATED, hết hạn sau 30 phút, tệp phiên đọc lại được', async () => {
    const now = Date.parse('2026-01-01T00:00:00.000Z');
    const job = await newJob(now);
    expect(job.status).toBe('VALIDATED');
    expect(job.mode).toBe('CREATE');
    expect(job.duplicate_policy).toBe('SKIP');
    expect(job.total_rows).toBe(1);
    expect(Date.parse(job.expires_at) - now).toBe(IMPORT_SESSION_TTL_MS);
    const dir = sessionDir(ctx.config, job.uuid);
    expect(fs.readdirSync(dir).sort()).toEqual(['result.json', 'rows.json', 'source.xlsx']);
    expect(readSessionRows(ctx.config, job.uuid)).toEqual(sheet);
    expect(readSessionResult(ctx.config, job.uuid)).toEqual({ errors: [] });
    await expect(requireActiveJob(job.uuid, now + 1000)).resolves.toMatchObject({ uuid: job.uuid });
  });

  it('quá 30 phút → 410 và phiên chuyển EXPIRED; phiên lạ → 404', async () => {
    const now = Date.parse('2026-01-01T00:00:00.000Z');
    const job = await newJob(now);
    await expectAppError(requireActiveJob(job.uuid, now + IMPORT_SESSION_TTL_MS + 1), 410, 'IMPORT_EXPIRED');
    const stored = await getDb().selectFrom('import_jobs').select('status').where('uuid', '=', job.uuid).executeTakeFirst();
    expect(stored?.status).toBe('EXPIRED');
    await expectAppError(requireActiveJob(job.uuid, now), 410, 'IMPORT_EXPIRED');
    await expectAppError(requireActiveJob('khong-co'), 404, 'NOT_FOUND');
  });

  it('phiên đã COMMITTED không bị coi là hết hạn; updateImportJob đổi trạng thái', async () => {
    const now = Date.parse('2026-01-01T00:00:00.000Z');
    const job = await newJob(now);
    await updateImportJob(job.uuid, { status: 'COMMITTED', created_count: 1 });
    const later = await requireActiveJob(job.uuid, now + 10 * IMPORT_SESSION_TTL_MS);
    expect(later).toMatchObject({ status: 'COMMITTED', created_count: 1 });
  });

  it('thư mục phiên bị job dọn tệp (B08) xóa sau 24 giờ', async () => {
    const job = await newJob();
    const dir = sessionDir(ctx.config, job.uuid);
    const result = await cleanupTemporaryFiles(ctx.config, Date.now() + 25 * 60 * 60 * 1000);
    expect(result.importDirs).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(dir)).toBe(false);
    await expectAppError(Promise.resolve().then(() => readSessionRows(ctx.config, job.uuid)), 410, 'IMPORT_FILES_GONE');
  });

  it('không để lại thư mục mồ côi khi chèn DB lỗi (user không tồn tại)', async () => {
    const before = fs.existsSync(ctx.config.importsDir) ? fs.readdirSync(ctx.config.importsDir).length : 0;
    await expect(
      createImportJob(ctx.config, { userId: 999999, target: 'EMPLOYEE', originalName: 'a.xlsx', source: Buffer.from('z'), sheet, result: {} }),
    ).rejects.toThrow();
    const after = fs.existsSync(ctx.config.importsDir) ? fs.readdirSync(ctx.config.importsDir).length : 0;
    expect(after).toBe(before);
  });
});

describe('phụ thuộc', () => {
  it('backend/package.json không có xlsx hay csv-parse, có exceljs và yauzl', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(all).not.toHaveProperty('xlsx');
    expect(all).not.toHaveProperty('csv-parse');
    expect(pkg.dependencies).toHaveProperty('exceljs');
    expect(pkg.dependencies).toHaveProperty('yauzl');
  });
});
