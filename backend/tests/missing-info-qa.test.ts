import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>['agent'];

beforeAll(async () => {
  ctx = await createTestContext();
  admin = (await ctx.loginAs('ADMIN')).agent;
});
afterAll(async () => ctx.cleanup?.());

describe('QA missing-info: bảo mật & biên', () => {
  it('SQL injection qua fields -> 400, bảng employees còn nguyên', async () => {
    for (const f of ["emp.email'; DROP TABLE employees;--", 'ff.1 OR 1=1', "photo,emp.email) OR (1=1"]) {
      const res = await admin.get('/api/missing-info').query({ fields: f });
      expect(res.status, f).toBe(400);
    }
    await getDb().selectFrom('employees').select('id').execute();
  });
  it('q chứa ký tự SQL/LIKE không gây lỗi 500', async () => {
    for (const q of ["' OR 1=1 --", '%', '_', '\\', '"; DROP TABLE employees;--', 'a'.repeat(5000)]) {
      const res = await admin.get('/api/missing-info').query({ fields: 'photo', q });
      expect(res.status, q.slice(0, 20)).toBe(200);
    }
  });
  it('tham số lạ: unitId/page/pageSize/includeLeft', async () => {
    for (const qs of ['unitId=abc', 'unitId=-1', 'unitId=1;DROP', 'includeLeft=yes', 'page=-5', 'pageSize=99999', 'page=abc', 'fields[]=photo']) {
      const res = await admin.get(`/api/missing-info?fields=photo&${qs}`);
      expect(res.status, `${qs} -> ${res.status} ${res.text.slice(0, 120)}`).toBeLessThan(500);
    }
  });
  // BUG L1 (REVIEW.md): tiêu đề cột chưa qua safeCell; đổi thành it() khi coder sửa.
  it.fails('xuất: nhãn chức năng bắt đầu bằng "=" không thành công thức ở tiêu đề cột', async () => {
    const fn = await admin.post('/api/functions').send({ name: '=HYPERLINK("http://x")' });
    expect(fn.status, fn.text).toBe(201);
    const fld = await admin.post(`/api/functions/${fn.body.id}/fields`).send({ label: '=1+1', type: 'text' });
    expect(fld.status, fld.text).toBe(201);
    const res = await admin.get('/api/missing-info/export').query({ fields: `fn.${fn.body.id},ff.${fld.body.id}` }).buffer().parse((r, cb) => {
      const c: Buffer[] = []; r.on('data', (d: Buffer) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c)));
    });
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body as Buffer);
    const headerCells = (wb.getWorksheet('Danh sách')!.getRow(1).values as unknown[]).filter((v) => typeof v === 'string') as string[];
    for (const h of headerCells) expect(/^[=+\-@]/.test(h), `header: ${h}`).toBe(false);
  });
});
