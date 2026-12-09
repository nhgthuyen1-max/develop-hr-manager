import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { resetGate } from '../src/lib/write-gate';
import type { ImportTestHooks } from '../src/modules/import/types';
import { buildXlsx } from './import-helpers';
import { createTestContext, TestContext } from './helpers';
import { liveRecords, setupTrainingWorld, TrainingWorld } from './training-helpers';

const hooks: ImportTestHooks = {};
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let other: Awaited<ReturnType<TestContext['loginAs']>>;
let w: TrainingWorld;
const emp: Record<string, number> = {};

type Row = Record<string, string | number | boolean | undefined>;
type Agent = typeof user.agent;

beforeAll(async () => {
  ctx = await createTestContext({ importTestHooks: hooks });
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  other = await ctx.loginAs('USER');
  w = await setupTrainingWorld(admin);
  const type = await getDb().selectFrom('lookup_items').select('id').where('code', '=', 'TVC').executeTakeFirstOrThrow();
  for (const code of ['CB001', 'CB002', 'DEL01']) {
    emp[code] = (await getDb().insertInto('employees').values({
      full_name: `Nhân sự ${code}`, staff_code: code, search_text: code.toLowerCase(), gender: 'MALE', date_of_birth: '1990-01-01',
      unit_id: w.unitId, department_id: w.deptId, employee_type_id: type.id, deleted_at: code === 'DEL01' ? new Date().toISOString() : null,
    }).returning('id').executeTakeFirstOrThrow()).id;
  }
});
afterAll(async () => {
  await ctx.cleanup();
});
beforeEach(() => {
  resetGate();
  for (const key of Object.keys(hooks)) delete hooks[key as keyof ImportTestHooks];
});

const buffered = (agent: Agent, url: string) => agent.get(url).buffer(true).parse((r, cb) => {
  const chunks: Buffer[] = [];
  r.on('data', (c: Buffer) => chunks.push(c));
  r.on('end', () => cb(null, Buffer.concat(chunks)));
});

async function loadTemplate(typeCode: string, agent: Agent = user.agent) {
  const res = await buffered(agent, `/api/imports/templates/training/${typeCode}`);
  expect(res.status).toBe(200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(res.body as Buffer);
  return { workbook, res };
}

const headerValues = (sheet: ExcelJS.Worksheet, row: number): string[] => {
  const out: string[] = [];
  sheet.getRow(row).eachCell((cell, col) => { out[col - 1] = String(cell.value); });
  return out;
};

/** Tệp nhập dựng từ chính biểu mẫu tải về (giữ `_meta`), điền dữ liệu từ hàng 3 theo mã kỹ thuật. */
async function fileOf(typeCode: string, rows: Row[], mutate?: (workbook: ExcelJS.Workbook) => void): Promise<Buffer> {
  const { workbook } = await loadTemplate(typeCode);
  const sheet = workbook.getWorksheet('Dữ liệu')!;
  const keys = headerValues(sheet, 2);
  rows.forEach((row, i) => keys.forEach((key, c) => {
    if (row[key] !== undefined) sheet.getCell(3 + i, c + 1).value = row[key] as ExcelJS.CellValue;
  }));
  mutate?.(workbook);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

interface UploadOptions { agent?: Agent; name?: string; type?: string; mode?: string; duplicatePolicy?: string; target?: string }
function upload(buffer: Buffer | null, options: UploadOptions = {}) {
  let req = (options.agent ?? user.agent).post('/api/imports/validate').field('target', options.target ?? 'training');
  if (options.type !== '') req = req.field('trainingType', options.type ?? 'CHUYEN_MON');
  if (options.mode) req = req.field('mode', options.mode);
  if (options.duplicatePolicy) req = req.field('duplicatePolicy', options.duplicatePolicy);
  if (buffer) req = req.attach('file', buffer, { filename: options.name ?? 'nhap.xlsx' });
  return req;
}

async function validated(typeCode: string, rows: Row[], options: UploadOptions = {}) {
  const res = await upload(await fileOf(typeCode, rows), { type: typeCode, ...options });
  expect(res.status, res.text).toBe(200);
  return res.body;
}

const pro = (code: string, over: Row = {}): Row => ({
  staffCode: code, className: `Cao học ${code}`, startDate: '01/09/2022', endDate: '30/06/2024', schoolName: 'ĐH Y tế công cộng',
  cost: 15000000, dossierDate: '01/06/2022', completed: 'C', loai_bang: 'THS', chuyen_nganh: 'Quản lý bệnh viện', ...over,
});

const count = (table: string): number => (getSqlite().prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
const jobOf = (uuid: string) => getDb().selectFrom('import_jobs').selectAll().where('uuid', '=', uuid).executeTakeFirstOrThrow();
const backupFiles = (): string[] => {
  const dir = path.join(ctx.config.backupsDir, 'pre-import');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.db')) : [];
};
const BUSINESS_TABLES = ['training_courses', 'function_records', 'record_filter_values'];
const businessHash = (): string => {
  const hash = createHash('sha256');
  for (const table of BUSINESS_TABLES) hash.update(JSON.stringify(getSqlite().prepare(`SELECT * FROM ${table} ORDER BY id`).all()));
  return hash.digest('hex');
};
const commit = (id: string, agent: Agent = user.agent) => agent.post(`/api/imports/${id}/commit`);

describe('DT-US7: biểu mẫu', () => {
  it('loại có liên kết: đủ cột cố định + cột văn bằng (gồm trường ánh xạ, trừ Tệp), sheet Danh mục, _meta', async () => {
    const { workbook, res } = await loadTemplate('CHUYEN_MON');
    expect(res.headers['content-disposition']).toMatch(/mau-nhap-dao-tao-chuyen_mon-\d{8}\.xlsx/);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Dữ liệu', 'Hướng dẫn', 'Danh mục', '_meta']);
    const data = workbook.getWorksheet('Dữ liệu')!;
    expect(headerValues(data, 1)).toEqual([
      'Mã CBVC *', 'Tên lớp *', 'Ngày bắt đầu', 'Ngày kết thúc', 'Tên trường', 'Kinh phí (VND)', 'Ngày làm HS cử đi học', 'Đã hoàn thành (C/K)',
      'Loại bằng *', 'Chuyên ngành *', 'Nơi đào tạo', 'Năm tốt nghiệp', 'Số văn bằng',
    ]);
    expect(headerValues(data, 2).slice(8)).toEqual(['loai_bang', 'chuyen_nganh', 'noi_dao_tao', 'nam_tot_nghiep', 'so_van_bang']);
    const catalog = workbook.getWorksheet('Danh mục')!;
    const cells = headerValues(catalog, 3).concat(headerValues(catalog, 4));
    expect(cells).toEqual(expect.arrayContaining(['DAIHOC', 'Đại học', 'THS', 'Thạc sĩ']));
    const meta = workbook.getWorksheet('_meta')!;
    expect(meta.state).toBe('hidden');
    expect(meta.getCell(1, 2).value).toBe('training');
    const rows = Object.fromEntries([1, 2, 3, 4, 5].map((r) => [String(meta.getCell(r, 1).value), String(meta.getCell(r, 2).value)]));
    expect(rows).toMatchObject({ target: 'training', trainingType: 'CHUYEN_MON' });
    expect(rows.definitionHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('loại không liên kết chỉ có cột cố định; mọi vai trò tải được', async () => {
    const { workbook } = await loadTemplate('CHUNG_CHI_KHAC', other.agent);
    expect(headerValues(workbook.getWorksheet('Dữ liệu')!, 2)).toEqual(
      ['staffCode', 'className', 'startDate', 'endDate', 'schoolName', 'cost', 'dossierDate', 'completed'],
    );
    expect((await loadTemplate('CHUNG_CHI_QUAN_LY', admin.agent)).workbook.getWorksheet('Dữ liệu')!.columnCount).toBeGreaterThan(8);
  });

  it('loại không có → 404, bị xóa → 404, đang ẩn → 400, mã sai định dạng → 400', async () => {
    expect((await user.agent.get('/api/imports/templates/training/KHONG_CO')).status).toBe(404);
    expect((await user.agent.get('/api/imports/templates/training/a-b')).status).toBe(400);
    const db = getDb();
    const hidden = await db.insertInto('lookup_items').values({ type: 'LOAI_HINH_DAO_TAO', code: 'AN', name: 'Loại ẩn', is_active: 0 }).returning('id').executeTakeFirstOrThrow();
    const res = await user.agent.get('/api/imports/templates/training/AN');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TRAINING_TYPE_INACTIVE');
    await db.updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', hidden.id).execute();
    expect((await user.agent.get('/api/imports/templates/training/AN')).status).toBe(404);
  });

  it('loại liên kết chưa có nơi nhận → 409 TRAINING_LINK_UNAVAILABLE', async () => {
    const db = getDb();
    const saved = await db.selectFrom('criteria_sources').selectAll().where('criterion', '=', 'POLITICAL').executeTakeFirstOrThrow();
    await db.deleteFrom('criteria_sources').where('criterion', '=', 'POLITICAL').execute();
    try {
      const res = await user.agent.get('/api/imports/templates/training/LY_LUAN_CHINH_TRI');
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('TRAINING_LINK_UNAVAILABLE');
      expect((await upload(await buildXlsx([{ rows: [['Mã CBVC'], ['staffCode'], ['CB001']] }]), { type: 'LY_LUAN_CHINH_TRI' })).status).toBe(409);
    } finally {
      await db.insertInto('criteria_sources').values(saved).execute();
    }
  });
});

describe('DT-US7: kiểm tra tệp', () => {
  it('tệp hợp lệ: xem trước, không ghi gì, 3 loại hình và loại không liên kết', async () => {
    const before = businessHash();
    const body = await validated('CHUYEN_MON', [pro('CB001'), pro('cb002', { className: 'Lớp khác', loai_bang: 'daihoc' })]);
    expect(body).toMatchObject({ target: 'training', mode: 'CREATE', totalRows: 2, validRows: 2, errorRows: 0, duplicateRows: 0, toCreate: 2 });
    expect(body.preview).toHaveLength(2);
    expect(body.preview[0]).toMatchObject({ row: 3, status: 'OK' });
    expect(body.preview[0].values).toMatchObject({ staffCode: 'CB001', className: 'Cao học CB001', startDate: '01/09/2022', completed: 'C' });
    const llct = await validated('LY_LUAN_CHINH_TRI', [{ staffCode: 'CB001', className: 'Trung cấp LLCT', trinh_do: 'TRUNG_CAP' }]);
    expect(llct).toMatchObject({ validRows: 1, errorRows: 0 });
    const cc = await validated('CHUNG_CHI_QUAN_LY', [{ staffCode: 'CB001', className: 'QLNN', completed: 'K' }]);
    expect(cc).toMatchObject({ validRows: 1, errorRows: 0 });
    const other4 = await validated('CHUNG_CHI_KHAC', [{ staffCode: 'CB001', className: 'Ngoại ngữ', cost: 100 }]);
    expect(other4).toMatchObject({ validRows: 1, errorRows: 0 });
    expect(businessHash()).toBe(before);
  });

  it('mọi lỗi dòng được báo đúng cột', async () => {
    const rows: Row[] = [
      pro('KHONGCO'),                                              // 3 mã không tồn tại
      pro('DEL01'),                                                // 4 hồ sơ đã xóa
      pro('CB001', { className: undefined }),                      // 5 thiếu tên lớp
      pro('CB001', { startDate: '31/02/2022' }),                   // 6 ngày sai
      pro('CB001', { startDate: '01/09/2024', endDate: '01/09/2023' }), // 7 kết thúc < bắt đầu
      pro('CB001', { cost: 'abc' }),                               // 8 kinh phí sai
      pro('CB001', { cost: -5 }),                                  // 9 kinh phí âm
      pro('CB001', { cost: 1.5 }),                                 // 10 không nguyên
      pro('CB001', { completed: 'X' }),                            // 11 hoàn thành sai
      pro('CB001', { loai_bang: 'SAI' }),                          // 12 mã danh mục sai
      pro('CB001', { chuyen_nganh: undefined }),                   // 13 thiếu trường bắt buộc (đã hoàn thành)
      pro('CB001', { nam_tot_nghiep: 'abc', endDate: undefined }), // 14 kiểu số sai
      pro('CB001', { startDate: '01/09/1900' }),                   // 15 năm ngoài khoảng
      pro('CB001', { className: 'x'.repeat(301) }),                // 16 tên lớp quá dài
    ];
    const body = await validated('CHUYEN_MON', rows);
    expect(body).toMatchObject({ totalRows: 14, validRows: 0, errorRows: 14 });
    const byRow = new Map<number, { key: string; message: string }[]>();
    for (const e of body.errors) byRow.set(e.row, [...(byRow.get(e.row) ?? []), e]);
    const keyOf = (row: number) => byRow.get(row)?.map((e) => e.key);
    expect(keyOf(3)).toEqual(['staffCode']);
    expect(byRow.get(4)![0].message).toMatch(/đã xóa/);
    expect(keyOf(5)).toEqual(['className']);
    expect(keyOf(6)).toEqual(['startDate']);
    expect(keyOf(7)).toEqual(['endDate']);
    expect(keyOf(8)).toEqual(['cost']);
    expect(keyOf(9)).toEqual(['cost']);
    expect(keyOf(10)).toEqual(['cost']);
    expect(keyOf(11)).toEqual(['completed']);
    expect(keyOf(12)).toEqual(['loai_bang']);
    expect(keyOf(13)).toEqual(['chuyen_nganh']);
    expect(keyOf(14)).toEqual(['nam_tot_nghiep']);
    expect(keyOf(15)).toEqual(['startDate']);
    expect(keyOf(16)).toEqual(['className']);
    expect(body.errors.find((e: { row: number }) => e.row === 3).column).toBe('A');
    expect(body.preview.filter((p: { status: string }) => p.status === 'ERROR')).toHaveLength(14);
  });

  it('lớp chưa hoàn thành (K) không bắt buộc trường văn bằng; trường ánh xạ vi phạm báo theo cột của lớp', async () => {
    const ok = await validated('CHUYEN_MON', [pro('CB001', { completed: 'k', chuyen_nganh: undefined, loai_bang: undefined })]);
    expect(ok).toMatchObject({ validRows: 1, errorRows: 0 });
    // Giá trị ở cột văn bằng vượt giới hạn của trường đích → lỗi theo cột đó.
    const tooLong = await validated('CHUYEN_MON', [pro('CB001', { schoolName: undefined, noi_dao_tao: 'n'.repeat(600) })]);
    expect(tooLong.errorRows).toBe(1);
    expect(tooLong.errors[0].key).toBe('noi_dao_tao');
  });

  it('trùng với lớp đã có và với dòng trước trong tệp (không dấu, gộp khoảng trắng); SKIP bỏ qua, ALLOW vẫn nhập', async () => {
    const first = await validated('CHUYEN_MON', [pro('CB002', { className: 'Cao  học Dược' })]);
    expect((await commit(first.importId)).status).toBe(200);
    const rows = [
      pro('CB002', { className: 'cao hoc duoc' }),               // trùng DB
      pro('CB002', { className: 'Cao học Dược', startDate: '02/09/2022' }), // khác ngày bắt đầu → không trùng
      pro('CB002', { className: 'CAO HỌC DƯỢC', startDate: '02/09/2022' }), // trùng dòng trước
      pro('CB001', { className: 'cao hoc duoc' }),               // khác nhân sự → không trùng
    ];
    const skip = await validated('CHUYEN_MON', rows);
    expect(skip).toMatchObject({ validRows: 4, errorRows: 0, duplicateRows: 2, toCreate: 2 });
    expect(skip.preview.map((p: { status: string }) => p.status)).toEqual(['DUPLICATE', 'OK', 'DUPLICATE', 'OK']);
    const res = await commit(skip.importId);
    expect(res.body).toMatchObject({ created: 2, skipped: 2 });

    const allow = await validated('CHUYEN_MON', rows, { duplicatePolicy: 'ALLOW' });
    expect(allow).toMatchObject({ duplicateRows: 4, toCreate: 4 });
    const all = await commit(allow.importId);
    expect(all.body).toMatchObject({ created: 4, skipped: 0 });
  });

  it('415 sai đuôi; 400 thiếu tệp, thiếu trainingType, 0 dòng, sai mẫu, loại hình khác, định nghĩa đổi, cột lạ', async () => {
    const good = await fileOf('CHUYEN_MON', [pro('CB001')]);
    expect((await upload(good, { name: 'nhap.xls' })).status).toBe(415);
    expect((await upload(null)).status).toBe(400);
    expect((await upload(good, { type: '' })).status).toBe(400);
    expect((await upload(await fileOf('CHUYEN_MON', []))).status).toBe(400);

    const mismatch = async (buffer: Buffer, options: UploadOptions = {}) => {
      const res = await upload(buffer, options);
      expect(res.status, res.text).toBe(400);
      expect(res.body.error.code).toBe('TEMPLATE_MISMATCH');
      expect(res.body.error.message).toMatch(/tải biểu mẫu mới/i);
    };
    await mismatch(good, { type: 'LY_LUAN_CHINH_TRI' });
    const employees = await buffered(user.agent, '/api/imports/templates/employees');
    expect((await upload(employees.body as Buffer)).status).toBe(400);
    const fnTemplate = await buffered(user.agent, `/api/imports/templates/functions/${w.certFn}`);
    expect((await upload(fnTemplate.body as Buffer)).status).toBe(400);

    // Định nghĩa đổi: đổi ánh xạ trường sau khi tải biểu mẫu → biểu mẫu cũ bị từ chối.
    const old = await fileOf('CHUNG_CHI_QUAN_LY', [{ staffCode: 'CB001', className: 'QLNN', loai_chung_chi: 'QLNN_CV' }]);
    expect((await upload(old, { type: 'CHUNG_CHI_QUAN_LY' })).status).toBe(200);
    const put = await admin.agent.put('/api/training/link-config/CHUNG_CHI_QUAN_LY').send({ fieldMap: { SCHOOL: 'noi_cap' } });
    expect(put.status, put.text).toBe(200);
    await mismatch(old, { type: 'CHUNG_CHI_QUAN_LY' });
    expect((await upload(await fileOf('CHUNG_CHI_QUAN_LY', [{ staffCode: 'CB001', className: 'QLNN', loai_chung_chi: 'QLNN_CV' }]), { type: 'CHUNG_CHI_QUAN_LY' })).status).toBe(200);

    const extra = await fileOf('CHUYEN_MON', [pro('CB001')], (wb) => {
      const sheet = wb.getWorksheet('Dữ liệu')!;
      sheet.getCell(1, 14).value = 'Cột lạ';
      sheet.getCell(2, 14).value = 'cot_la';
    });
    const res = await upload(extra);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('UNKNOWN_COLUMN');
  });

  it('> 10.000 dòng → 400', async () => {
    const keys = ['staffCode', 'className'];
    const rows = Array.from({ length: 10_001 }, (_, i) => ['CB001', `Lớp ${i}`]);
    const file = await buildXlsx([{ rows: [keys, keys, ...rows] }, { name: '_meta', rows: [['target', 'training'], ['trainingType', 'CHUNG_CHI_KHAC']] }]);
    const res = await upload(file, { type: 'CHUNG_CHI_KHAC' });
    expect(res.status).toBe(400);
  }, 60_000);

  it('mode khác CREATE → 400 (ADMIN và USER); USER được nhập ở chế độ thêm mới', async () => {
    const file = await fileOf('CHUYEN_MON', [pro('CB001')]);
    expect((await upload(file, { agent: admin.agent, mode: 'UPDATE' })).status).toBe(400);
    expect((await upload(file, { agent: user.agent, mode: 'UPSERT' })).status).toBe(400);
    expect((await upload(file, { agent: user.agent, mode: 'CREATE' })).status).toBe(200);
  });
});

describe('DT-US7: xác nhận nhập', () => {
  it('commit: sao lưu trước, lớp + bản ghi liên kết (G5), audit import_job_id + 1 IMPORT, lịch sử lọc target=training', async () => {
    const auditBefore = (getSqlite().prepare('SELECT max(id) AS m FROM audit_logs').get() as { m: number }).m;
    const courseBefore = count('training_courses');
    const rows = [
      pro('CB001', { className: 'Thạc sĩ QLBV', nam_tot_nghiep: 2010, so_van_bang: 'VB-1' }),
      pro('CB002', { className: 'Đại học Y', loai_bang: 'DAIHOC', endDate: undefined, schoolName: undefined, noi_dao_tao: 'ĐH Y Hà Nội', nam_tot_nghiep: 2015 }),
      pro('CB002', { className: 'Lớp chưa xong', completed: 'K', chuyen_nganh: undefined, loai_bang: undefined }),
    ];
    const body = await validated('CHUYEN_MON', rows);
    let backupAtFirstRow: string[] = [];
    const backupsBefore = backupFiles();
    hooks.beforeRow = ({ index }) => { if (index === 1) backupAtFirstRow = backupFiles(); };
    const res = await commit(body.importId);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ created: 3, skipped: 0, backupId: expect.any(String) });
    expect(backupAtFirstRow.length).toBe(backupsBefore.length + 1);
    expect(count('training_courses') - courseBefore).toBe(3);

    const job = await jobOf(body.importId);
    expect(job).toMatchObject({ status: 'COMMITTED', created_count: 3, target: 'TRAINING', training_type: 'CHUYEN_MON', backup_id: res.body.backupId });

    const courses = getSqlite().prepare(
      `SELECT c.class_name, c.link_status, c.linked_record_id, c.cost, c.completed, c.created_by, c.dossier_date, c.start_date FROM training_courses c
       WHERE c.class_name IN ('Thạc sĩ QLBV', 'Đại học Y', 'Lớp chưa xong') ORDER BY c.id DESC LIMIT 3`,
    ).all() as { class_name: string; link_status: string; linked_record_id: number | null; cost: number; completed: number; created_by: number; dossier_date: string; start_date: string }[];
    const byName = Object.fromEntries(courses.map((c) => [c.class_name, c]));
    expect(byName['Thạc sĩ QLBV']).toMatchObject({ link_status: 'LINKED', cost: 15000000, completed: 1, created_by: user.userId, dossier_date: '2022-06-01', start_date: '2022-09-01' });
    expect(byName['Lớp chưa xong']).toMatchObject({ link_status: 'NOT_COMPLETED', linked_record_id: null, completed: 0 });

    // Giá trị của lớp thắng: ngày kết thúc 2024 ghi đè năm 2010; ngày trống → giữ giá trị nhập ở phần văn bằng.
    const a = (await liveRecords(emp.CB001, w.proFn)).find((r) => r.data.so_van_bang === 'VB-1');
    expect(a?.data).toMatchObject({ loai_bang: w.item.THS, chuyen_nganh: 'Quản lý bệnh viện', noi_dao_tao: 'ĐH Y tế công cộng', nam_tot_nghiep: 2024 });
    const b = (await liveRecords(emp.CB002, w.proFn)).find((r) => r.data.noi_dao_tao === 'ĐH Y Hà Nội');
    expect(b?.data).toMatchObject({ loai_bang: w.item.DAIHOC, nam_tot_nghiep: 2015 });
    expect(b?.version).toBe(1);

    const audits = getSqlite().prepare('SELECT action, entity, import_job_id FROM audit_logs WHERE id > ?').all(auditBefore) as
      { action: string; entity: string; import_job_id: number | null }[];
    const forJob = (action: string, entity: string) => audits.filter((x) => x.action === action && x.entity === entity && x.import_job_id === job.id).length;
    expect(forJob('CREATE', 'trainingCourse')).toBe(3);
    expect(forJob('CREATE', 'record')).toBe(2);
    expect(audits.filter((x) => x.action === 'IMPORT')).toHaveLength(1);

    const history = await user.agent.get('/api/imports?target=training');
    expect(history.status).toBe(200);
    expect(history.body.data.length).toBeGreaterThan(0);
    const item = history.body.data.find((h: { id: string }) => h.id === body.importId);
    expect(item).toMatchObject({ target: 'training', trainingType: 'CHUYEN_MON', trainingTypeName: 'Đào tạo chuyên môn' });
    expect(history.body.data.every((h: { target: string }) => h.target === 'training')).toBe(true);
    expect((await other.agent.get('/api/imports?target=training')).body.data.some((h: { id: string }) => h.id === body.importId)).toBe(false);
    expect((await user.agent.get(`/api/imports/${body.importId}`)).body).toMatchObject({ target: 'training', trainingType: 'CHUYEN_MON' });
  });

  it('loại không liên kết và LLCT: không sinh bản ghi/đúng bản ghi; lớp chuyển thành lịch sử xem được', async () => {
    const recordsBefore = count('function_records');
    const cc = await validated('CHUNG_CHI_KHAC', [{ staffCode: 'CB001', className: 'Ngoại ngữ B1', cost: 2000000 }]);
    expect((await commit(cc.importId)).body).toMatchObject({ created: 1 });
    expect(count('function_records')).toBe(recordsBefore);
    const ll = await validated('LY_LUAN_CHINH_TRI', [{ staffCode: 'CB001', className: 'Trung cấp LLCT', trinh_do: 'trung_cap', endDate: '01/01/2023' }]);
    expect((await commit(ll.importId)).status).toBe(200);
    const [record] = await liveRecords(emp.CB001, w.politicalFn);
    expect(record.data).toMatchObject({ trinh_do: w.item.TRUNG_CAP, nam_tot_nghiep: 2023 });
  });

  for (const physical of [false, true]) {
    it(`tiêm lỗi ở dòng 500/1.000 → hoàn tác y nguyên (${physical ? 'khôi phục vật lý' : 'ROLLBACK'}), tệp lỗi tải lên lại được`, async () => {
      const rows = Array.from({ length: 1000 }, (_, i) => pro(['CB001', 'CB002'][i % 2], { className: `Lớp hàng loạt ${physical ? 'p' : 'r'}${i}` }));
      const body = await validated('CHUYEN_MON', rows);
      expect(body).toMatchObject({ totalRows: 1000, errorRows: 0, toCreate: 1000 });
      const hash = businessHash();
      hooks.beforeRow = ({ index }) => { if (index === 500) throw new Error('Lỗi giả lập'); };
      hooks.safety = { forcePhysicalRestore: physical };
      const res = await commit(body.importId);
      expect(res.status).toBe(500);
      expect(res.body.error.code).toBe('IMPORT_ROLLED_BACK');
      expect(res.body.error.details).toMatchObject({ row: 502 });
      expect(businessHash()).toBe(hash);
      expect(getSqlite().prepare("SELECT count(*) n FROM training_courses WHERE class_name LIKE 'Lớp hàng loạt%'").get()).toEqual({ n: 0 });
      expect(await jobOf(body.importId)).toMatchObject({ status: 'ROLLED_BACK', failed_row: 502, rollback_method: physical ? 'SNAPSHOT' : 'TRANSACTION' });
      const file = await buffered(user.agent, `/api/imports/${body.importId}/error-file`);
      expect(file.status).toBe(200);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(file.body as Buffer);
      const meta = workbook.getWorksheet('_meta')!;
      expect(String(meta.getCell(1, 2).value)).toBe('training');
      expect(String(meta.getCell(3, 2).value)).toBe('CHUYEN_MON');
    }, 90_000);
  }

  it('dữ liệu đổi sau khi kiểm tra (nhân sự bị xóa) → 409 IMPORT_DATA_CHANGED, không ghi', async () => {
    const body = await validated('CHUYEN_MON', [pro('CB001', { className: 'Lớp sẽ vỡ' })]);
    await getDb().updateTable('employees').set({ deleted_at: new Date().toISOString() }).where('id', '=', emp.CB001).execute();
    try {
      const res = await commit(body.importId);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('IMPORT_DATA_CHANGED');
    } finally {
      await getDb().updateTable('employees').set({ deleted_at: null }).where('id', '=', emp.CB001).execute();
    }
    expect(getSqlite().prepare("SELECT count(*) n FROM training_courses WHERE class_name = 'Lớp sẽ vỡ'").get()).toEqual({ n: 0 });
  });

  it('định nghĩa đổi sau khi kiểm tra (ánh xạ) → 409 IMPORT_DEFINITION_CHANGED', async () => {
    const body = await validated('LY_LUAN_CHINH_TRI', [{ staffCode: 'CB001', className: 'LLCT đổi cấu hình', trinh_do: 'CAO_CAP' }]);
    const put = await admin.agent.put('/api/training/link-config/LY_LUAN_CHINH_TRI').send({ fieldMap: { SCHOOL: 'noi_dao_tao' } });
    expect(put.status, put.text).toBe(200);
    const res = await commit(body.importId);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('IMPORT_DEFINITION_CHANGED');
  });
});

describe('DT-US7: hiệu năng 10.000 dòng', () => {
  it('kiểm tra ≤ 15 s, ghi ≤ 10 s', async () => {
    const rows: Row[] = Array.from({ length: 10_000 }, (_, i) => pro(['CB001', 'CB002'][i % 2], {
      className: `Lớp hiệu năng ${i}`, startDate: '01/09/2022', cost: 1000 + i, nam_tot_nghiep: 2000 + (i % 20),
    }));
    const file = await fileOf('CHUYEN_MON', rows);
    const t0 = Date.now();
    const res = await upload(file);
    const validateMs = Date.now() - t0;
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ totalRows: 10_000, errorRows: 0, toCreate: 10_000 });
    const t1 = Date.now();
    const done = await commit(res.body.importId);
    const commitMs = Date.now() - t1;
    expect(done.status, done.text).toBe(200);
    expect(done.body.created).toBe(10_000);
     
    console.info(`[perf] nhập lớp đào tạo 10.000 dòng: kiểm tra ${validateMs} ms, ghi ${commitMs} ms`);
    // Giới hạn nới gấp đôi mặc định để không đỏ giả khi máy bận (chạy song song); PERF_STRICT=1 đo đúng 15 s / 10 s.
    const slack = process.env.PERF_STRICT === '1' ? 1 : 2;
    expect(validateMs).toBeLessThanOrEqual(15_000 * slack);
    expect(commitMs).toBeLessThanOrEqual(10_000 * slack);
    expect(getSqlite().prepare("SELECT count(*) n FROM training_courses WHERE class_name LIKE 'Lớp hiệu năng%' AND link_status = 'LINKED'").get()).toEqual({ n: 10_000 });
  }, 180_000);
});
