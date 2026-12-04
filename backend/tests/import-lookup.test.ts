import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { buildXlsx } from './import-helpers';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let fn: { id: number; code: string };
const ids: Record<string, number> = {};

const KEYS = ['staffCode', 'chuc_vu', 'chuc_danh', 'ghi_chu'];
type Row = Record<string, string | undefined>;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  await db.insertInto('employees').values({
    full_name: 'Nhân sự 1', staff_code: 'CB001', search_text: 'nhan su 1', gender: 'MALE',
    date_of_birth: '1990-01-01', unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
  }).execute();
  const item = async (key: string, values: { type: string; code: string; name: string; is_active?: number; deleted_at?: string | null }) => {
    ids[key] = (await db.insertInto('lookup_items').values(values).returning('id').executeTakeFirstOrThrow()).id;
  };
  await item('TP', { type: 'POSITION', code: 'TP', name: 'Trưởng phòng' });
  await item('KHONG', { type: 'POSITION', code: 'KHONG', name: 'Không' });
  await item('HIDDEN', { type: 'POSITION', code: 'AN', name: 'Chức vụ ẩn', is_active: 0 });
  await item('DELETED', { type: 'POSITION', code: 'XOA', name: 'Chức vụ xóa', deleted_at: new Date().toISOString() });
  await item('CDNN', { type: 'PROFESSIONAL_TITLE', code: 'BS', name: 'Bác sĩ' });
  await item('CDNN_HIDDEN', { type: 'PROFESSIONAL_TITLE', code: 'BSAN', name: 'CDNN ẩn', is_active: 0 });

  const create = await admin.agent.post('/api/functions').send({ name: 'Công tác', code: 'cong_tac_lk' });
  expect(create.status, create.text).toBe(201);
  fn = create.body;
  const field = async (body: object) => expect((await admin.agent.post(`/api/functions/${fn.id}/fields`).send(body)).status).toBe(201);
  await field({ label: 'Chức vụ', key: 'chuc_vu', type: 'lookup', options: { lookupType: 'POSITION' }, required: true });
  await field({ label: 'Chức danh', key: 'chuc_danh', type: 'lookup', options: { lookupType: 'PROFESSIONAL_TITLE' } });
  await field({ label: 'Ghi chú', key: 'ghi_chu', type: 'text' });
});
afterAll(async () => {
  await ctx.cleanup();
});

const meta = { name: '_meta', rows: [['target', 'function'], ['functionCode', 'cong_tac_lk']] };

async function validate(rows: Row[]) {
  const data = rows.map((row) => KEYS.map((k) => row[k]));
  const file = await buildXlsx([{ rows: [KEYS, KEYS, ...data] }, meta]);
  const res = await admin.agent.post('/api/imports/validate').field('target', 'function').field('functionId', String(fn.id))
    .attach('file', file, { filename: 'nhap.xlsx' });
  expect(res.status, res.text).toBe(200);
  return res.body;
}

describe('QH-B03 nhập Excel trường lookup', () => {
  it('biểu mẫu có cột " *" và sheet Danh mục chỉ có mục hoạt động', async () => {
    const res = await admin.agent.get(`/api/imports/templates/functions/${fn.id}`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as Buffer);
    const data = workbook.getWorksheet('Dữ liệu')!;
    expect([2, 3, 4].map((c) => data.getCell(1, c).value)).toEqual(['Chức vụ *', 'Chức danh', 'Ghi chú']);
    const cat = workbook.getWorksheet('Danh mục')!;
    const col = (c: number) => { const out: string[] = []; cat.getColumn(c).eachCell((cell, r) => { if (r >= 3) out.push(String(cell.value)); }); return out; };
    expect(cat.getCell(1, 1).value).toBe('Chức vụ');
    expect(col(1)).toEqual(expect.arrayContaining(['TP', 'KHONG']));
    expect(col(1)).not.toContain('AN');
    expect(col(1)).not.toContain('XOA');
    expect(cat.getCell(1, 3).value).toBe('Chức danh nghề nghiệp');
    expect(col(3)).toContain('BS');
    expect(col(3)).not.toContain('BSAN');
  });

  it('mã không phân biệt hoa/thường được nhận, gồm KHONG', async () => {
    const body = await validate([
      { staffCode: 'CB001', chuc_vu: 'tp', chuc_danh: 'bs' },
      { staffCode: 'CB001', chuc_vu: 'Khong' },
    ]);
    expect(body.errors).toEqual([]);
    expect(body.preview[0].values).toMatchObject({ chuc_vu: 'TP — Trưởng phòng', chuc_danh: 'BS — Bác sĩ' });
    expect(body.preview[1].values).toMatchObject({ chuc_vu: 'KHONG — Không' });
  });

  it('tên, mã ẩn, mã xóa, sai loại, trống khi bắt buộc đều là lỗi dòng', async () => {
    const body = await validate([
      { staffCode: 'CB001', chuc_vu: 'Trưởng phòng' },
      { staffCode: 'CB001', chuc_vu: 'AN' },
      { staffCode: 'CB001', chuc_vu: 'XOA' },
      { staffCode: 'CB001', chuc_vu: 'BS' },
      { staffCode: 'CB001', chuc_vu: 'TP', chuc_danh: 'TP' },
      { staffCode: 'CB001', chuc_vu: 'TP', chuc_danh: 'BSAN' },
      { staffCode: 'CB001', chuc_danh: 'BS' },
    ]);
    const errs = body.errors as { row: number; key: string }[];
    expect(errs.map((e) => [e.row, e.key])).toEqual([
      [3, 'chuc_vu'], [4, 'chuc_vu'], [5, 'chuc_vu'], [6, 'chuc_vu'], [7, 'chuc_danh'], [8, 'chuc_danh'], [9, 'chuc_vu'],
    ]);
  });

  it('phát hiện trùng theo giá trị lookup và nhập thành công', async () => {
    const body = await validate([
      { staffCode: 'CB001', chuc_vu: 'TP', ghi_chu: 'a' },
      { staffCode: 'CB001', chuc_vu: 'tp', ghi_chu: 'a' },
      { staffCode: 'CB001', chuc_vu: 'KHONG', ghi_chu: 'a' },
    ]);
    expect(body.errors).toEqual([]);
    expect(body.duplicateRows).toBe(1);
    const commit = await admin.agent.post(`/api/imports/${body.importId}/commit`);
    expect(commit.status, commit.text).toBe(200);
    expect(commit.body).toMatchObject({ created: 2, skipped: 1 });
    const stored = await getDb().selectFrom('function_records').select('data').where('function_id', '=', fn.id).execute();
    expect(stored.map((r) => JSON.parse(r.data).chuc_vu).sort()).toEqual([ids.TP, ids.KHONG].sort());
  });
});
