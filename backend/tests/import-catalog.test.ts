import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { resetGate } from '../src/lib/write-gate';
import type { ImportTestHooks } from '../src/modules/import/types';
import { buildXlsx } from './import-helpers';
import { createTestContext, TestContext } from './helpers';

/** DM-B08 (DM-US7): nhập Excel biểu ghi (Mã, Tên) theo danh mục; kiểm tra lọc phụ thuộc khi nhập chức năng. */
const hooks: ImportTestHooks = {};
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let catalog: { id: number; code: string };
let other: { id: number; code: string };

type Body = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const created = async (promise: PromiseLike<{ status: number; text: string; body: Body }>): Promise<Body> => {
  const res = await promise;
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const newCatalog = (name: string) => created(admin.agent.post('/api/lookup-catalogs').send({ name })) as Promise<{ id: number; code: string }>;
const newItem = async (type: string, body: object): Promise<number> => (await created(admin.agent.post(`/api/lookups/${type}`).send(body))).id;

const catalogMeta = (code = () => catalog.code, target = 'catalog') => ({ name: '_meta', rows: [['target', target], ['catalogCode', code()]] });
const sheetOf = (data: (string | number | undefined)[][], keys = ['code', 'name'], labels = ['Mã *', 'Tên *']) => ({ rows: [labels, keys, ...data] });

async function upload(rows: (string | number | undefined)[][], options: { filename?: string; meta?: object | null; catalogId?: number; agent?: typeof admin.agent; keys?: string[]; labels?: string[] } = {}) {
  const file = await buildXlsx([sheetOf(rows, options.keys, options.labels), ...(options.meta === null ? [] : [options.meta ?? catalogMeta()])]);
  return (options.agent ?? admin.agent).post('/api/imports/validate').field('target', 'catalog').field('catalogId', String(options.catalogId ?? catalog.id))
    .attach('file', file, { filename: options.filename ?? 'nhap.xlsx' });
}
async function validated(rows: (string | number | undefined)[][]): Promise<Body> {
  const res = await upload(rows);
  expect(res.status, res.text).toBe(200);
  return res.body;
}
const itemsOf = (type: string) => getSqlite().prepare('SELECT * FROM lookup_items WHERE type = ? ORDER BY id').all(type) as Body[];
const count = (table: string): number => (getSqlite().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

beforeAll(async () => {
  ctx = await createTestContext({ importTestHooks: hooks });
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  catalog = await newCatalog('Xếp loại lương');
  other = await newCatalog('Loại bằng');
  await newItem(catalog.code, { code: 'A1', name: 'Viên chức loại A1', sortOrder: 40 });
  const gone = await newItem(catalog.code, { code: 'CU', name: 'Mục cũ' });
  getSqlite().prepare('UPDATE lookup_items SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), gone);
}, 30000);
afterAll(async () => ctx.cleanup());
beforeEach(() => {
  resetGate();
  for (const key of Object.keys(hooks)) delete hooks[key as keyof ImportTestHooks];
});

describe('DM-US7 biểu mẫu', () => {
  it('2 cột Mã/Tên (Mã định dạng Text), sheet Hướng dẫn, _meta có mã danh mục, tên tệp theo mã thường', async () => {
    const res = await admin.agent.get(`/api/imports/templates/catalogs/${catalog.id}`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(new RegExp(`mau-nhap-danh-muc-${catalog.code.toLowerCase()}-\\d{8}\\.xlsx`));
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as Buffer);
    expect(workbook.worksheets.map((w) => w.name)).toEqual(['Dữ liệu', 'Hướng dẫn', '_meta']);
    const data = workbook.getWorksheet('Dữ liệu')!;
    expect([data.getCell(1, 1).value, data.getCell(1, 2).value, data.getCell(1, 3).value]).toEqual(['Mã *', 'Tên *', null]);
    expect([data.getCell(2, 1).value, data.getCell(2, 2).value]).toEqual(['code', 'name']);
    expect(data.getColumn(1).numFmt).toBe('@');
    const meta: Record<string, string> = {};
    workbook.getWorksheet('_meta')!.eachRow((row) => { meta[String(row.getCell(1).value)] = String(row.getCell(2).value ?? ''); });
    expect(meta).toMatchObject({ target: 'catalog', catalogCode: catalog.code });
    const guide: string[] = [];
    workbook.getWorksheet('Hướng dẫn')!.eachRow((row) => guide.push(String(row.getCell(1).value ?? '')));
    expect(guide.join('\n')).toContain('bỏ qua');
  });

  it('danh mục đã xóa/không có → 404; USER → 403; chưa đăng nhập → 401', async () => {
    const dead = await newCatalog('Danh mục sẽ xóa');
    getSqlite().prepare('UPDATE lookup_catalogs SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), dead.id);
    expect((await admin.agent.get(`/api/imports/templates/catalogs/${dead.id}`)).status).toBe(404);
    expect((await admin.agent.get('/api/imports/templates/catalogs/999999')).status).toBe(404);
    expect((await user.agent.get(`/api/imports/templates/catalogs/${catalog.id}`)).status).toBe(403);
    expect((await ctx.anonymous().get(`/api/imports/templates/catalogs/${catalog.id}`)).status).toBe(401);
  });
});

describe('DM-US7 kiểm tra tệp (không ghi gì)', () => {
  it('xem trước: dòng mới, trùng DB (hoa/thường, khoảng trắng), trùng mục đã xóa, trùng trong tệp, lỗi Mã/Tên', async () => {
    const before = { items: count('lookup_items'), audit: count('audit_logs') };
    const body = await validated([
      ['A2.1', 'Viên chức loại A2, nhóm 1'], // 3 mới
      [' a1 ', 'Trùng DB'], // trùng DB (không phân biệt hoa/thường, trim)
      ['cu', 'Mục đã xóa'], // trùng mục đã xóa
      ['a2.1', 'Lặp trong tệp'], // lặp trong tệp (dòng sau bỏ qua)
      [undefined, 'Thiếu mã'], // lỗi
      ['B1', undefined], // lỗi
      ['X'.repeat(51), 'Mã quá dài'], // lỗi
      ['B2', 'N'.repeat(201)], // lỗi
      ['B3', 'Hợp lệ'], // mới
      [undefined, undefined], // dòng trống: bỏ qua hẳn
    ]);
    expect(body).toMatchObject({ target: 'catalog', mode: 'CREATE', totalRows: 9, errorRows: 4, validRows: 5, duplicateRows: 3, toCreate: 2 });
    const reasonOf = (row: number) => body.preview.find((p: Body) => p.row === row);
    expect(reasonOf(4)).toMatchObject({ status: 'DUPLICATE' }); // dòng Excel 4 = dữ liệu thứ 2
    expect(reasonOf(4).errors[0]).toContain('đã có');
    expect(reasonOf(5).errors[0]).toContain('Thùng rác');
    expect(reasonOf(6).errors[0]).toContain('lặp lại trong tệp');
    expect(body.errors.map((e: Body) => [e.row, e.key])).toEqual([[7, 'code'], [8, 'name'], [9, 'code'], [10, 'name']]);
    expect(body.errors.find((e: Body) => e.row === 7).message).toBe('Mã là bắt buộc');
    expect(body.errors.find((e: Body) => e.row === 9).message).toContain('50');
    expect(count('lookup_items')).toBe(before.items);
    expect(count('audit_logs')).toBe(before.audit);
  });

  it('415 khi không phải .xlsx; 400 khi sai biểu mẫu (đối tượng/danh mục khác, cột lạ, thiếu cột, 0 dòng)', async () => {
    expect((await upload([['A', 'B']], { filename: 'nhap.xls' })).status).toBe(415);
    const wrongTarget = await upload([['A', 'B']], { meta: { name: '_meta', rows: [['target', 'function'], ['functionCode', 'x']] } });
    expect(wrongTarget.status).toBe(400);
    expect(wrongTarget.body.error.code).toBe('TEMPLATE_MISMATCH');
    const wrongCatalog = await upload([['A', 'B']], { meta: catalogMeta(() => other.code) });
    expect(wrongCatalog.status).toBe(400);
    expect(wrongCatalog.body.error.code).toBe('TEMPLATE_MISMATCH');
    const unknown = await upload([['A', 'B', 'C']], { keys: ['code', 'name', 'extra'], labels: ['Mã', 'Tên', 'Thêm'] });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe('UNKNOWN_COLUMN');
    const missing = await upload([['A']], { keys: ['code'], labels: ['Mã'] });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('MISSING_REQUIRED_COLUMN');
    const noCode = await upload([['B']], { keys: ['name'], labels: ['Tên'] });
    expect(noCode.status).toBe(400);
    const empty = await upload([]);
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('NO_DATA_ROWS');
  });

  it('tệp chỉ có hàng nhãn (không hàng mã kỹ thuật) vẫn đọc được', async () => {
    const file = await buildXlsx([{ rows: [['Mã', 'Tên'], ['L1', 'Dòng 1']] }]);
    const res = await admin.agent.post('/api/imports/validate').field('target', 'catalog').field('catalogId', String(catalog.id)).attach('file', file, { filename: 'a.xlsx' });
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ totalRows: 1, toCreate: 1 });
  });

  it('> 10.000 dòng → 400 TOO_MANY_ROWS', async () => {
    const rows = Array.from({ length: 10_001 }, (_, i) => [`M${i}`, `Tên ${i}`]);
    const res = await upload(rows);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TOO_MANY_ROWS');
  }, 60_000);

  it('mode khác CREATE hoặc duplicatePolicy=ALLOW → 400; thiếu/sai catalogId → 400/404; USER → 403', async () => {
    const file = await buildXlsx([sheetOf([['A', 'B']]), catalogMeta()]);
    const post = (fields: Record<string, string>, agent = admin.agent) => {
      let req = agent.post('/api/imports/validate').field('target', 'catalog');
      for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
      return req.attach('file', file, { filename: 'a.xlsx' });
    };
    const id = String(catalog.id);
    expect((await post({ catalogId: id, mode: 'UPDATE' })).status).toBe(400);
    expect((await post({ catalogId: id, mode: 'UPSERT' })).status).toBe(400);
    expect((await post({ catalogId: id, duplicatePolicy: 'ALLOW' })).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect((await post({ catalogId: '999999' })).status).toBe(404);
    expect((await post({ catalogId: id }, user.agent)).status).toBe(403);
  });
});

describe('DM-US7 xác nhận nhập', () => {
  it('ghi biểu ghi mới (data rỗng, sort_order nối tiếp), bỏ qua trùng, sao lưu, audit có import_job_id, lịch sử lọc catalog', async () => {
    const body = await validated([['N1', 'Mới 1'], ['A1', 'Trùng'], ['n2', 'Mới 2'], ['N1', 'Lặp']]);
    expect(body).toMatchObject({ totalRows: 4, duplicateRows: 2, toCreate: 2, errorRows: 0 });
    const maxSort = (getSqlite().prepare('SELECT MAX(sort_order) AS m FROM lookup_items WHERE type = ?').get(catalog.code) as { m: number }).m;
    const res = await admin.agent.post(`/api/imports/${body.importId}/commit`);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ created: 2, skipped: 2, updated: 0 });
    expect(res.body.backupId).toBeTruthy();

    const rows = itemsOf(catalog.code).filter((r) => ['N1', 'n2'].includes(r.code));
    expect(rows.map((r) => [r.code, r.name, r.is_active, r.data, r.version, r.sort_order])).toEqual([
      ['N1', 'Mới 1', 1, '{}', 1, maxSort + 10],
      ['n2', 'Mới 2', 1, '{}', 1, maxSort + 20],
    ]);
    expect(rows[0].search_text).toBe('n1 moi 1');
    const job = getSqlite().prepare('SELECT * FROM import_jobs WHERE uuid = ?').get(body.importId) as Body;
    expect(job).toMatchObject({ target: 'CATALOG', catalog_id: catalog.id, status: 'COMMITTED', created_count: 2, skipped_count: 2 });
    const creates = getSqlite().prepare("SELECT entity, entity_id, after FROM audit_logs WHERE import_job_id = ? AND action = 'CREATE'").all(job.id) as Body[];
    expect(creates.map((a) => a.entity)).toEqual(['lookup', 'lookup']);
    expect(creates.map((a) => a.entity_id).sort()).toEqual(rows.map((r) => r.id).sort());
    expect(JSON.parse(creates[0].after)).toMatchObject({ code: 'N1', type: catalog.code });
    expect(getSqlite().prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE import_job_id = ? AND action = 'IMPORT'").get(job.id)).toEqual({ n: 1 });

    const history = await admin.agent.get('/api/imports?target=catalog');
    expect(history.status).toBe(200);
    expect(history.body.data.length).toBeGreaterThan(0);
    expect(history.body.data[0]).toMatchObject({ target: 'catalog', catalogId: catalog.id, catalogName: 'Xếp loại lương' });
    expect((await admin.agent.get('/api/imports?target=function')).body.data).toHaveLength(0);
  });

  it('nhập lại cùng tệp → toàn bộ bỏ qua, không thêm biểu ghi', async () => {
    const before = itemsOf(catalog.code).length;
    const body = await validated([['N1', 'Mới 1'], ['N2', 'Mới 2']]);
    expect(body).toMatchObject({ duplicateRows: 2, toCreate: 0 });
    const res = await admin.agent.post(`/api/imports/${body.importId}/commit`);
    expect(res.body).toMatchObject({ created: 0, skipped: 2 });
    expect(itemsOf(catalog.code).length).toBe(before);
  });

  it('dữ liệu đổi giữa kiểm tra và xác nhận: mã vừa được thêm → vẫn bỏ qua, không tạo trùng', async () => {
    const body = await validated([['RACE1', 'Đua 1'], ['RACE2', 'Đua 2']]);
    await newItem(catalog.code, { code: 'RACE1', name: 'Thêm tay' });
    const res = await admin.agent.post(`/api/imports/${body.importId}/commit`);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ created: 1, skipped: 1 });
    expect(itemsOf(catalog.code).filter((r) => r.code === 'RACE1')).toHaveLength(1);
  });

  it('lỗi giữa chừng (dòng 3) → hoàn tác y nguyên, phiên ROLLED_BACK, tệp lỗi tải được', async () => {
    const body = await validated([['R1', 'a'], ['R2', 'b'], ['R3', 'c']]);
    const before = { items: count('lookup_items'), audit: count('audit_logs') };
    hooks.beforeRow = ({ index }) => { if (index === 3) throw new Error('Lỗi giả lập'); };
    const res = await admin.agent.post(`/api/imports/${body.importId}/commit`);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('IMPORT_ROLLED_BACK');
    expect(count('lookup_items')).toBe(before.items);
    expect(itemsOf(catalog.code).some((r) => r.code === 'R1')).toBe(false);
    // audit: chỉ thêm dòng sao lưu/hoàn tác, không có CREATE nào của phiên
    const job = getSqlite().prepare('SELECT id, status FROM import_jobs WHERE uuid = ?').get(body.importId) as Body;
    expect(job.status).toBe('ROLLED_BACK');
    expect(getSqlite().prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE import_job_id = ? AND action = 'CREATE'").get(job.id)).toEqual({ n: 0 });
    expect(count('audit_logs')).toBeGreaterThanOrEqual(before.audit);
    const errorFile = await admin.agent.get(`/api/imports/${body.importId}/error-file`);
    expect(errorFile.status).toBe(200);
  });

  it('danh mục bị xóa trước khi xác nhận → 409; USER không xác nhận được phiên của ADMIN', async () => {
    const tmp = await newCatalog('Danh mục tạm');
    const file = await buildXlsx([sheetOf([['T1', 'Tạm']]), catalogMeta(() => tmp.code)]);
    const v = await admin.agent.post('/api/imports/validate').field('target', 'catalog').field('catalogId', String(tmp.id)).attach('file', file, { filename: 'a.xlsx' });
    expect(v.status, v.text).toBe(200);
    expect((await user.agent.post(`/api/imports/${v.body.importId}/commit`)).status).toBe(404);
    getSqlite().prepare('UPDATE lookup_catalogs SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), tmp.id);
    const res = await admin.agent.post(`/api/imports/${v.body.importId}/commit`);
    expect(res.status).toBe(409);
    expect(itemsOf(tmp.code)).toHaveLength(0);
  });

  it('nhập vào danh mục hệ thống (CDNN) cũng được; mã cùng nội dung ở danh mục khác không bị coi là trùng', async () => {
    const sys = getSqlite().prepare("SELECT id, code FROM lookup_catalogs WHERE code = 'PROFESSIONAL_TITLE'").get() as { id: number; code: string };
    const file = await buildXlsx([sheetOf([['A1', 'Bác sĩ']]), catalogMeta(() => sys.code)]);
    const v = await admin.agent.post('/api/imports/validate').field('target', 'catalog').field('catalogId', String(sys.id)).attach('file', file, { filename: 'a.xlsx' });
    expect(v.body).toMatchObject({ toCreate: 1, duplicateRows: 0 });
    expect((await admin.agent.post(`/api/imports/${v.body.importId}/commit`)).body).toMatchObject({ created: 1 });
    expect(itemsOf('PROFESSIONAL_TITLE').some((r) => r.code === 'A1')).toBe(true);
  });
});

describe('DM-B08 nhập chức năng: kiểm tra lọc phụ thuộc, không có cột lookup_attr', () => {
  let xepLoai: { id: number; code: string };
  let bacLuong: { id: number; code: string };
  let fn: { id: number; code: string };

  beforeAll(async () => {
    xepLoai = await newCatalog('Xếp loại lương mẫu');
    const a1 = await newItem(xepLoai.code, { code: 'A1', name: 'Loại A1' });
    const a2 = await newItem(xepLoai.code, { code: 'A2', name: 'Loại A2' });
    bacLuong = await newCatalog('Bậc lương mẫu');
    await created(admin.agent.post(`/api/lookup-catalogs/${bacLuong.id}/fields`).send({ label: 'Xếp loại', type: 'lookup', options: { lookupType: xepLoai.code } }));
    await newItem(bacLuong.code, { code: 'A1-1', name: 'A1 bậc 1', data: { xep_loai: a1 } });
    await newItem(bacLuong.code, { code: 'A2-1', name: 'A2 bậc 1', data: { xep_loai: a2 } });
    fn = await created(admin.agent.post('/api/functions').send({ name: 'Diễn biến lương nhập', code: 'dien_bien_luong_nhap' })) as { id: number; code: string };
    const field = (body: object) => created(admin.agent.post(`/api/functions/${fn.id}/fields`).send(body));
    await field({ label: 'Xếp loại lương', type: 'lookup', options: { lookupType: xepLoai.code } });
    await field({ label: 'Bậc lương', type: 'lookup', options: { lookupType: bacLuong.code, filter: { sourceFieldKey: 'xep_loai_luong', targetFieldKey: 'xep_loai' } } });
    await field({ label: 'Hệ số', type: 'lookup_attr', options: { sourceFieldKey: 'bac_luong', targetFieldKey: 'xep_loai' } });
    const db = getDb();
    const unit = await db.insertInto('units').values({ code: 'DV', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
    const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow();
    const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
    await db.insertInto('employees').values({
      full_name: 'Nhân sự L', staff_code: 'CBL01', search_text: 'nhan su l', gender: 'MALE', date_of_birth: '1990-01-01',
      unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
    }).execute();
  });

  const importRows = (rows: (string | undefined)[][], keys = ['staffCode', 'xep_loai_luong', 'bac_luong']) =>
    buildXlsx([{ rows: [keys, keys, ...rows] }, { name: '_meta', rows: [['target', 'function'], ['functionCode', fn.code]] }])
      .then((file) => user.agent.post('/api/imports/validate').field('target', 'function').field('functionId', String(fn.id)).attach('file', file, { filename: 'a.xlsx' }));

  it('biểu mẫu không có cột lookup_attr (Hệ số)', async () => {
    const res = await admin.agent.get(`/api/imports/templates/functions/${fn.id}`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as Buffer);
    const keys = workbook.getWorksheet('Dữ liệu')!.getRow(2).values as unknown[];
    expect(keys.slice(1)).toEqual(['staffCode', 'xep_loai_luong', 'bac_luong']);
  });

  it('bậc không thuộc xếp loại → lỗi dòng ở cột Bậc; thiếu xếp loại → lỗi; khớp → hợp lệ', async () => {
    const res = await importRows([['CBL01', 'A1', 'A1-1'], ['CBL01', 'A1', 'A2-1'], ['CBL01', undefined, 'A1-1'], ['CBL01', 'A2', 'A2-1']]);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ totalRows: 4, errorRows: 2, validRows: 2 });
    const byRow = Object.fromEntries(res.body.errors.map((e: Body) => [e.row, e]));
    expect(byRow[4]).toMatchObject({ key: 'bac_luong' });
    expect(byRow[4].message).toContain('không thuộc');
    expect(byRow[5]).toMatchObject({ key: 'bac_luong' });
    expect(byRow[5].message).toContain('Hãy chọn');
    expect(byRow[3]).toBeUndefined();
  });

  it('cột Hệ số (lookup_attr) có trong tệp → 400 UNKNOWN_COLUMN', async () => {
    const res = await importRows([['CBL01', 'A1', 'A1-1', 'x']], ['staffCode', 'xep_loai_luong', 'bac_luong', 'he_so']);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('UNKNOWN_COLUMN');
  });
});
