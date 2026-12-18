import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { resetGate } from '../src/lib/write-gate';
import { stripYearSuffix } from '../src/modules/import/nhaptt-importer';
import type { ImportTestHooks } from '../src/modules/import/types';
import { createTestContext, TestContext } from './helpers';
import { buildXlsx } from './import-helpers';
import { setupReportWorld, type ReportWorld } from './training-reports-helpers';

const hooks: ImportTestHooks = {};
let ctx: TestContext;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let world: ReportWorld;
const emp: Record<string, number> = {};

const FIXTURE = join(__dirname, 'fixtures', 'nhap-tt-mau.xlsx');
const PEOPLE: [string, string][] = [
  ['GIA001', 'Nguyễn Văn Giả Một'], ['GIA002', 'Lê Thị Giả Hai'], ['GIA003', 'Phạm Văn Giả Ba'], ['GIA004', 'Phạm Văn Giả Ba'],
  ['GIA005', 'Trần Thị Giả Bốn'], ['GIA006', 'Hoàng Văn Giả Năm'], ['GIA007', 'Đỗ Thị Giả Sáu'], ['GIA008', 'Vũ Văn Giả Bảy'],
  ['GIA009', 'Bùi Thị Giả Tám'], ['GIA010', 'Đặng Văn Giả Chín'], ['GIA011', 'Ngô Thị Giả Mười'], ['GIA012', 'Dương Văn Giả Mười Một'],
  ['GIA013', 'Lý Thị Giả Mười Hai'], ['GIA014', 'Trịnh Văn Giả Mười Ba'], ['GIA015', 'Mai Thị Giả Mười Bốn'], ['GIA016', 'Tô Văn Giả Mười Lăm'],
  ['GIA017', 'Cao Thị Giả Mười Sáu'], ['GIA018', 'Phan Văn Giả Mười Bảy'], ['GIA019', 'Võ Thị Giả Mười Tám'], ['GIA020', 'Châu Văn Giả Mười Chín'],
  ['GIA021', 'Hồ Thị Giả Hai Mươi'],
];

beforeAll(async () => {
  ctx = await createTestContext({ importTestHooks: hooks });
  user = await ctx.loginAs('USER');
  world = await setupReportWorld(await ctx.loginAs('ADMIN'));
  for (const [code, name] of PEOPLE) emp[code] = await world.person(code, { full_name: name });
  const bangType = (await getDb().selectFrom('lookup_items').select('type').where('id', '=', world.w.item.THS).executeTakeFirstOrThrow()).type;
  await world.insertItem(bangType, 'CKII', 'Chuyên khoa II');
});
afterAll(async () => {
  await ctx.cleanup();
});
beforeEach(() => {
  resetGate();
  for (const key of Object.keys(hooks)) delete hooks[key as keyof ImportTestHooks];
});

type Agent = typeof user.agent;
const upload = (buffer: Buffer | null, options: { name?: string; type?: string; duplicatePolicy?: string } = {}) => {
  let req = user.agent.post('/api/imports/validate').field('target', 'training').field('trainingType', options.type ?? 'NHAP_TT');
  if (options.duplicatePolicy) req = req.field('duplicatePolicy', options.duplicatePolicy);
  if (buffer) req = req.attach('file', buffer, { filename: options.name ?? 'nhap-tt.xlsx' });
  return req;
};
const validated = async (buffer: Buffer, options: Parameters<typeof upload>[1] = {}) => {
  const res = await upload(buffer, options);
  expect(res.status, res.text).toBe(200);
  return res.body;
};
const commit = (id: string, agent: Agent = user.agent) => agent.post(`/api/imports/${id}/commit`);
const jobOf = (uuid: string) => getDb().selectFrom('import_jobs').selectAll().where('uuid', '=', uuid).executeTakeFirstOrThrow();
const count = (table: string): number => (getSqlite().prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
const businessHash = (): string => {
  const hash = createHash('sha256');
  for (const table of ['training_courses', 'function_records', 'record_filter_values']) hash.update(JSON.stringify(getSqlite().prepare(`SELECT * FROM ${table} ORDER BY id`).all()));
  return hash.digest('hex');
};

/** Tệp mẫu NHAP TT đã sửa cho sạch lỗi: thêm cột Mã CBVC cho hai dòng trùng tên, sửa kinh phí "-", bỏ dòng người không tồn tại. */
async function cleanFixture(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(FIXTURE);
  const sheet = workbook.getWorksheet('NHAP TT')!;
  sheet.getCell(1, 59).value = 'Mã CBVC';
  sheet.getCell(4, 59).value = 'GIA003';
  sheet.getCell(5, 59).value = 'gia004';
  sheet.getCell(26, 11).value = 1_000_000;
  sheet.spliceRows(28, 1);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

describe('stripYearSuffix', () => {
  it('bỏ hậu tố 19xx/20xx cuối tên (kể cả khoảng trắng quanh dấu "-"); không bỏ nhầm', () => {
    expect(stripYearSuffix('Nguyễn Văn A-1980')).toBe('Nguyễn Văn A');
    expect(stripYearSuffix('Nguyễn Văn A - 1980')).toBe('Nguyễn Văn A');
    expect(stripYearSuffix('Nguyễn Văn A -2005  ')).toBe('Nguyễn Văn A');
    expect(stripYearSuffix('Trần B-1980x')).toBe('Trần B-1980x');
    expect(stripYearSuffix('Trần B-1899')).toBe('Trần B-1899');
    expect(stripYearSuffix('Trần B-19801')).toBe('Trần B-19801');
    expect(stripYearSuffix('Trần-Văn B')).toBe('Trần-Văn B');
    expect(stripYearSuffix('Nguyễn Văn A')).toBe('Nguyễn Văn A');
  });
});

describe('EX-US9: kiểm tra tệp NHAP TT (fixtures/nhap-tt-mau.xlsx)', () => {
  it('đúng 4 dòng lỗi: trùng tên liệt kê Mã CBVC, kinh phí "-", người không tồn tại; cảnh báo nhóm thời gian lệch và lớp cần xác nhận', async () => {
    const body = await validated(readFileSync(FIXTURE));
    expect(body).toMatchObject({ target: 'training', totalRows: 27, errorRows: 4, validRows: 23, duplicateRows: 0, toCreate: 23 });
    const byRow = new Map<number, { column: string; label: string; message: string }[]>();
    for (const e of body.errors) byRow.set(e.row, [...(byRow.get(e.row) ?? []), e]);
    expect([...byRow.keys()].sort((a, b) => a - b)).toEqual([4, 5, 26, 28]);
    for (const row of [4, 5]) {
      expect(byRow.get(row)![0].message).toBe("Trùng tên 'Phạm Văn Giả Ba': 2 người (GIA003, GIA004) — thêm cột Mã CBVC để phân biệt");
    }
    expect(byRow.get(4)![0]).toMatchObject({ column: 'D', label: 'Họ tên' });
    expect(byRow.get(26)![0]).toMatchObject({ column: 'K', label: 'Kinh phí' });
    expect(byRow.get(28)![0].message).toBe("Không tìm thấy 'Người Không Tồn Tại'");
    expect(body.warnings.some((w: string) => w.startsWith('Dòng 22:') && w.includes('Dưới 1 tháng') && w.includes('Từ 1 tháng đến 12 tháng'))).toBe(true);
    expect(body.warnings.some((w: string) => w.startsWith('Dòng 21:') || w.startsWith('Dòng 23:'))).toBe(false);
    expect(body.warnings).toContain('9 lớp cần xác nhận hoàn thành (loại hình có liên kết hồ sơ được nhập với "Đã hoàn thành = Không"; bổ sung Chuyên ngành/Loại bằng ở form lớp)');
  });

  it('xem trước: cột "Khớp với", trình độ suy từ tên lớp, tên viết hoa/hậu tố khớp người', async () => {
    const body = await validated(readFileSync(FIXTURE));
    const byRow = new Map<number, { status: string; values: Record<string, string | null> }>(body.preview.map((p: { row: number }) => [p.row, p]));
    expect(byRow.get(2)).toMatchObject({ status: 'OK', values: { matched: 'GIA001 — Nguyễn Văn Giả Một — 01/01/1990', typeName: 'Bồi dưỡng', scope: 'Trong nước' } });
    expect(byRow.get(3)!.values.matched).toContain('GIA002');
    expect(byRow.get(6)!.values.matched).toContain('GIA005');
    expect(byRow.get(5)!.status).toBe('ERROR');
    expect(byRow.get(11)!.values).toMatchObject({ degree: 'Thạc sĩ (suy từ tên lớp)', typeName: 'Đào tạo chuyên môn', cost: '45000000' });
    expect(byRow.get(12)!.values).toMatchObject({ degree: 'Chuyên khoa II (suy từ tên lớp)', costOther: '5000000' });
    expect(byRow.get(13)!.values.degree).toBe('Tiến sĩ (suy từ tên lớp)');
    expect(byRow.get(14)!.values.degree).toBe('Đại học (suy từ tên lớp)');
    expect(byRow.get(16)!.values.typeName).toBe('ANQP đối tượng 3');
    expect(byRow.get(19)!.values.typeName).toBe('Bồi dưỡng theo tiêu chuẩn CDNN');
  });

  it('tệp lỗi do hệ thống xuất ra tải lên lại được (dòng mã kỹ thuật bị bỏ qua) và cho cùng kết quả', async () => {
    const first = await validated(readFileSync(FIXTURE));
    const res = await user.agent.get(`/api/imports/${first.importId}/error-file`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    const again = await validated(res.body as Buffer);
    expect(again).toMatchObject({ totalRows: 27, errorRows: 4, toCreate: 23 });
  });

  it('thiếu cột Họ tên hoặc Tên lớp → 400 TEMPLATE_MISMATCH nêu cột thiếu; sai đuôi → 415; không có tệp → 400', async () => {
    const noName = await upload(await buildXlsx([{ name: 'NHAP TT', rows: [['STT', 'TÊN LỚP', 'Loại hình'], [1, 'Lớp A', 'Bồi dưỡng']] }]));
    expect(noName.status).toBe(400);
    expect(noName.body.error.code).toBe('TEMPLATE_MISMATCH');
    expect(noName.body.error.message).toContain('"Họ tên"');
    expect(noName.body.error.message).not.toContain('"Tên lớp"');
    const noClass = await upload(await buildXlsx([{ rows: [['HỌ VÀ TÊN', 'Loại hình'], ['Nguyễn Văn Giả Một', 'Bồi dưỡng']] }]));
    expect(noClass.body.error).toMatchObject({ code: 'TEMPLATE_MISMATCH', details: { columns: ['Tên lớp'] } });
    const neither = await upload(await buildXlsx([{ rows: [['A', 'B'], [1, 2]] }]));
    expect(neither.body.error).toMatchObject({ code: 'TEMPLATE_MISMATCH', details: { columns: ['Họ tên', 'Tên lớp'] } });
    expect((await upload(Buffer.from('x'), { name: 'nhap.csv' })).status).toBe(415);
    expect((await upload(null)).status).toBe(400);
  });

  it('tiêu đề nằm sau các dòng đầu, tiêu đề lặp lấy lần đầu, ô công thức lấy kết quả, dòng trống bị bỏ qua', async () => {
    const file = await buildXlsx([{ name: 'NHAP TT', rows: [
      ['BẢNG THỐNG KÊ ĐÀO TẠO'], [],
      ['STT', 'HỌ VÀ TÊN ', 'TÊN LỚP', 'Họ và tên', 'TÊN LỚP', 'Loại hình', 'KINH PHÍ', 'KINH PHÍ', 'Phạm vi học'],
      [1, 'Nguyễn Văn Giả Một', { formula: 'A1&"x"', result: 'Lớp từ công thức' }, 'Tên khác', 'Cột lặp bị bỏ', 'Bồi dưỡng', 2_500_000, 99, 'Trong nước'],
      [], [2, 'Lê Thị Giả Hai', 'Lớp hai', undefined, undefined, 'Bồi dưỡng', { formula: 'B1*1', result: 1_000_000 }, undefined, 'Nước ngoài'],
    ] }]);
    const body = await validated(file);
    expect(body).toMatchObject({ totalRows: 2, errorRows: 0, toCreate: 2 });
    expect(body.preview[0]).toMatchObject({ row: 4, values: { className: 'Lớp từ công thức', cost: '2500000' } });
    expect(body.preview[1]).toMatchObject({ row: 6, values: { className: 'Lớp hai', cost: '1000000', scope: 'Nước ngoài' } });
  });

  it('mã CBVC ưu tiên hơn họ tên; mã không tồn tại, họ tên không khớp, loại hình lạ, ngày/kinh phí/phạm vi/nội dung sai đều thành lỗi cụ thể', async () => {
    const head = ['Mã CBVC', 'HỌ VÀ TÊN', 'TÊN LỚP', 'NGÀY BẮT ĐẦU', 'NGÀY KẾT THÚC', 'KINH PHÍ', 'Loại hình', 'Phạm vi học', 'Nội dung BD nước ngoài'];
    const file = await buildXlsx([{ rows: [head,
      ['gia002', 'Tên không liên quan', 'Lớp 1', '01/03/2026', '05/03/2026', 100, 'Bồi dưỡng', 'Trong nước'],
      ['NV999', 'Nguyễn Văn Giả Một', 'Lớp 2', undefined, undefined, undefined, 'Bồi dưỡng', 'Trong nước'],
      [undefined, 'nguyễn  văn giả  một - 1980', 'Lớp 3', undefined, undefined, undefined, 'Bồi dưỡng', 'Trong nước'],
      [undefined, 'Nguyễn Văn Giả Một-1899', 'Lớp 4', undefined, undefined, undefined, 'Bồi dưỡng', 'Trong nước'],
      [undefined, 'Lê Thị Giả Hai', 'Lớp 5', undefined, undefined, undefined, 'XYZ', 'Trong nước'],
      [undefined, 'Lê Thị Giả Hai', 'Lớp 6', undefined, undefined, undefined, 'ANQP ĐT 1', 'Trong nước'],
      [undefined, 'Lê Thị Giả Hai', 'Lớp 7', '31/02/2026', undefined, undefined, 'Bồi dưỡng', 'Trong nước'],
      [undefined, 'Lê Thị Giả Hai', 'Lớp 8', undefined, undefined, 'abc', 'Bồi dưỡng', 'Trong nước'],
      [undefined, 'Lê Thị Giả Hai', 'Lớp 9', undefined, undefined, undefined, 'Bồi dưỡng', 'Ở đâu đó'],
      [undefined, 'Lê Thị Giả Hai', 'Lớp 10', undefined, undefined, undefined, 'Bồi dưỡng', 'Nước ngoài', 'Không có mục này'],
      [undefined, 'Lê Thị Giả Hai', 'Lớp 11', undefined, undefined, undefined, 'Bồi dưỡng', 'Trong nước', 'Ngoại ngữ'],
      [undefined, 'Lê Thị Giả Hai', 'Lớp 12', '10/03/2026', '01/03/2026', undefined, 'Bồi dưỡng', 'Trong nước'],
      [undefined, undefined, 'Lớp 13', undefined, undefined, undefined, 'Bồi dưỡng', 'Trong nước'],
      [], [undefined, undefined, undefined],
    ] }]);
    const body = await validated(file);
    const message = (row: number) => body.errors.filter((e: { row: number }) => e.row === row).map((e: { message: string }) => e.message);
    expect(body).toMatchObject({ totalRows: 13, errorRows: 11, toCreate: 2 });
    expect(body.preview[0]).toMatchObject({ row: 2, status: 'OK', values: { matched: expect.stringContaining('GIA002') } });
    expect(message(3)).toEqual(["Mã CBVC 'NV999' không tồn tại"]);
    expect(body.preview.find((p: { row: number }) => p.row === 4)).toMatchObject({ status: 'OK', values: { matched: expect.stringContaining('GIA001') } });
    expect(message(4)).toEqual([]);
    expect(message(5)).toEqual(["Không tìm thấy 'Nguyễn Văn Giả Một-1899'"]);
    expect(message(6)).toEqual(["Loại hình 'XYZ' không có trong danh mục"]);
    expect(message(7)).toEqual(["Loại hình 'ANQP ĐT 1' không có trong danh mục"]);
    expect(message(8)).toEqual(['Ngày không hợp lệ (dùng dd/MM/yyyy)']);
    expect(message(9)[0]).toContain('Không phải số hợp lệ');
    expect(message(10)).toEqual(["Phạm vi 'Ở đâu đó' không hợp lệ (chỉ Trong nước hoặc Nước ngoài)"]);
    expect(message(11)).toEqual(["Nội dung BD nước ngoài 'Không có mục này' không khớp 8 mục của biểu"]);
    expect(message(12)).toEqual(['Chỉ nhập khi học ở nước ngoài']);
    expect(message(13)).toEqual(['Ngày kết thúc phải sau hoặc bằng ngày bắt đầu']);
    expect(message(14)).toEqual(['Thiếu Họ tên (hoặc Mã CBVC)']);
  });

  it('người đã xóa thì không khớp theo tên; mã của hồ sơ đã xóa báo riêng', async () => {
    const gone = await world.person('GONE01', { full_name: 'Người Đã Xóa Giả', deleted_at: new Date().toISOString() });
    expect(gone).toBeGreaterThan(0);
    const file = await buildXlsx([{ rows: [['Mã CBVC', 'HỌ VÀ TÊN', 'TÊN LỚP', 'Loại hình'],
      [undefined, 'Người Đã Xóa Giả', 'Lớp x', 'Bồi dưỡng'], ['GONE01', undefined, 'Lớp y', 'Bồi dưỡng']] }]);
    const body = await validated(file);
    expect(body.errors.map((e: { message: string }) => e.message)).toEqual([
      "Không tìm thấy 'Người Đã Xóa Giả'", "Mã CBVC 'GONE01' thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác",
    ]);
  });

  it('hiệu năng: 2.000 dòng kiểm tra trong ≤ 5 giây', async () => {
    const rows = Array.from({ length: 2000 }, (_, i) => [PEOPLE[i % PEOPLE.length][1], `Lớp hiệu năng ${i}`, 'Bồi dưỡng', '01/03/2026', 1_000_000]);
    const file = await buildXlsx([{ rows: [['HỌ VÀ TÊN', 'TÊN LỚP', 'Loại hình', 'NGÀY BẮT ĐẦU', 'KINH PHÍ'], ...rows] }]);
    const started = Date.now();
    const res = await upload(file);
    const elapsed = Date.now() - started;
    expect(res.status, res.text).toBe(200);
    expect(res.body.totalRows).toBe(2000);
    // Hai cặp trùng tên (GIA003/GIA004) bị báo lỗi: 2000 dòng, 1/21 mỗi nhóm.
    expect(res.body.errorRows).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(5000);
  }, 30_000);

  it('quá số dòng tối đa → 400 TOO_MANY_ROWS', async () => {
    const rows = Array.from({ length: ctx.config.importMaxRows + 1 }, (_, i) => ['Nguyễn Văn Giả Một', `Lớp ${i}`]);
    const res = await upload(await buildXlsx([{ rows: [['HỌ VÀ TÊN', 'TÊN LỚP'], ...rows] }]));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TOO_MANY_ROWS');
  }, 60_000);
});

describe('EX-US9: xác nhận nhập', () => {
  it('lỗi giữa chừng → hoàn tác y nguyên, không lớp nào được ghi', async () => {
    const body = await validated(await cleanFixture());
    expect(body).toMatchObject({ totalRows: 26, errorRows: 0, toCreate: 26 });
    const hash = businessHash();
    hooks.beforeRow = ({ index }) => { if (index === 10) throw new Error('Lỗi giả lập'); };
    const res = await commit(body.importId);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('IMPORT_ROLLED_BACK');
    expect(businessHash()).toBe(hash);
    expect(await jobOf(body.importId)).toMatchObject({ status: 'ROLLED_BACK', training_type: 'NHAP_TT', target: 'TRAINING' });
  }, 30_000);

  it('commit: sao lưu, 26 lớp đúng dữ liệu, lớp loại liên kết ghi "chưa hoàn thành", lịch sử hiện "NHAP TT"; nhập lại → toàn bộ trùng, bỏ qua', async () => {
    const body = await validated(await cleanFixture());
    const before = count('training_courses');
    const res = await commit(body.importId);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ created: 26, skipped: 0, backupId: expect.any(String) });
    expect(count('training_courses') - before).toBe(26);
    expect(await jobOf(body.importId)).toMatchObject({ status: 'COMMITTED', created_count: 26, training_type: 'NHAP_TT' });

    const rows = getSqlite().prepare(`
      SELECT c.*, e.staff_code, t.code AS type_code FROM training_courses c JOIN employees e ON e.id = c.employee_id
      JOIN lookup_items t ON t.id = c.type_item_id WHERE e.staff_code LIKE 'GIA%'`).all() as Record<string, unknown>[];
    expect(rows).toHaveLength(26);
    const find = (className: string, staffCode: string) => rows.find((r) => r.class_name === className && r.staff_code === staffCode)!;
    expect(find('Lớp bồi dưỡng mẫu A', 'GIA003')).toMatchObject({ type_code: 'BOI_DUONG', scope: 'DOMESTIC', completed: 1, cost: 3_500_000, start_date: '2026-02-02', end_date: '2026-02-06', dossier_date: '2026-01-15', note: 'Trùng tên sau khi bỏ hậu tố (với dòng bên dưới)' });
    expect(find('Lớp bồi dưỡng mẫu B', 'GIA004').staff_code).toBe('GIA004');
    expect(find('Chuyên khoa II Nhãn khoa (lớp mẫu)', 'GIA009')).toMatchObject({ type_code: 'CHUYEN_MON', completed: 0, link_status: 'NOT_COMPLETED', cost: 30_000_000, cost_other: 5_000_000 });
    expect(find('Lớp bồi dưỡng mẫu B', 'GIA001')).toMatchObject({ cost: null });
    expect(find('Bồi dưỡng quản lý nhà nước tại nước ngoài (lớp mẫu)', 'GIA018')).toMatchObject({ scope: 'FOREIGN', foreign_content: 'QLNN_CHUYEN_NGANH', cost_other: 20_000_000 });
    expect(find('Bồi dưỡng quốc phòng an ninh đối tượng 3 (mẫu)', 'GIA013').type_code).toBe('ANQP_DT3');
    expect(find('Bồi dưỡng theo tiêu chuẩn chức danh nghề nghiệp (mẫu)', 'GIA016').type_code).toBe('BD_CDNN');
    expect(find('Cao cấp lý luận chính trị', 'GIA002')).toMatchObject({ type_code: 'LY_LUAN_CHINH_TRI', completed: 0 });
    const thacSi = find('Thạc sĩ Nhãn khoa (lớp mẫu)', 'GIA001');
    expect(JSON.parse(String(thacSi.link_data))).toEqual({ loai_bang: world.w.item.THS });
    expect(thacSi).toMatchObject({ completed: 0, link_status: 'NOT_COMPLETED' });
    expect(rows.filter((r) => r.completed === 0)).toHaveLength(9);
    // GIA002 học 3 lớp trong tệp (hậu tố năm không làm tách thành người khác).
    expect(rows.filter((r) => r.staff_code === 'GIA002')).toHaveLength(3);

    const history = await user.agent.get('/api/imports?target=training');
    expect(history.body.data.find((h: { id: string }) => h.id === body.importId)).toMatchObject({ trainingType: 'NHAP_TT', trainingTypeName: 'NHAP TT' });

    const again = await validated(await cleanFixture());
    expect(again).toMatchObject({ errorRows: 0, duplicateRows: 26, toCreate: 0 });
    const second = await commit(again.importId);
    expect(second.body).toMatchObject({ created: 0, skipped: 26 });
    expect(count('training_courses') - before).toBe(26);
  }, 60_000);
});
