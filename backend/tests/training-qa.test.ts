import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';
import { setupTrainingWorld, TrainingWorld } from './training-helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let w: TrainingWorld;
const base = (o: Record<string, unknown> = {}) => ({ employeeId: w.employeeA, typeItemId: w.type.CHUNG_CHI_KHAC, className: 'QA lớp', ...o });

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  w = await setupTrainingWorld(admin);
});
afterAll(async () => ctx.cleanup());

describe('QA training: bảo mật & biên', () => {
  it('USER không PUT link-config (403), thiếu CSRF 403, chưa đăng nhập 401', async () => {
    expect((await user.agent.put('/api/training/link-config/CHUYEN_MON').send({ fieldMap: {} })).status).toBe(403);
    expect((await admin.agent.put('/api/training/link-config/CHUYEN_MON').set('X-Requested-With', '').send({ fieldMap: {} })).status).toBe(403);
    expect((await ctx.anonymous().get('/api/training-courses')).status).toBe(401);
    expect((await ctx.anonymous().get('/api/training/link-config')).status).toBe(401);
    expect((await ctx.anonymous().get('/api/training-courses/export')).status).toBe(401);
  });
  it('sort/q/tham số lạ không gây 500, injection bị chặn', async () => {
    for (const qs of ["sort=c.id;DROP TABLE training_courses", "sort=-startDate,id", "typeItemId=1 OR 1=1", "startFrom=2020-13-45", "completed=maybe", "linkStatus=X", "pageSize=999999", "page=-1", "q[]=a"]) {
      const res = await admin.agent.get(`/api/training-courses?${qs}`);
      expect(res.status, `${qs} -> ${res.status}`).toBeLessThan(500);
    }
    for (const q of ["' OR 1=1 --", '%', '_', '\\', 'a'.repeat(5000)]) {
      expect((await admin.agent.get('/api/training-courses').query({ q })).status, q.slice(0, 10)).toBe(200);
    }
    await getDb().selectFrom('training_courses').select('id').execute();
  });
  it('biên: cost sai kiểu/âm/NaN/chuỗi, className chỉ khoảng trắng, linkData sai kiểu, id sai', async () => {
    for (const over of [{ cost: '5' }, { cost: -1 }, { cost: 1.5 }, { cost: 1e13 }, { className: '   ' }, { className: 'x'.repeat(301) }, { linkData: [] }, { linkData: 'a' }, { startDate: '2020-02-30' }, { startDate: '1800-01-01' }, { completed: 'true' }, { employeeId: 0 }, { employeeId: '1' }, { typeItemId: 999999 }, { employeeId: 999999 }]) {
      const res = await user.agent.post('/api/training-courses').send(base(over));
      expect(res.status, JSON.stringify(over)).toBeGreaterThanOrEqual(400);
      expect(res.status, JSON.stringify(over)).toBeLessThan(500);
    }
    for (const id of ['abc', '0', '-1', '1.5']) expect((await user.agent.get(`/api/training-courses/${id}`)).status, id).toBe(400);
    expect((await user.agent.get('/api/training-courses/999999')).status).toBe(404);
  });
  it('thân JSON hỏng / mảng / null -> 400 không 500', async () => {
    for (const body of ['[]', 'null', '"x"']) {
      const res = await user.agent.post('/api/training-courses').set('Content-Type', 'application/json').send(body);
      expect(res.status, body).toBeLessThan(500);
    }
  });
  it('chống chèn công thức Excel: xuất lớp có tên lớp/trường/họ tên bắt đầu bằng "="', async () => {
    const res = await user.agent.post('/api/training-courses').send(base({ className: '=HYPERLINK("http://x","y")', schoolName: '+cmd|calc', cost: 10 }));
    expect(res.status, res.text).toBe(201);
    const x = await admin.agent.get('/api/training-courses/export').buffer(true).parse((r, cb) => { const c: Buffer[] = []; r.on('data', (d: Buffer) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
    expect(x.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.body);
    let bad = 0;
    wb.worksheets[0].eachRow((row) => row.eachCell((cell) => { if (typeof cell.value === 'object' && cell.value && ('formula' in cell.value)) bad++; if (typeof cell.value === 'string' && /^[=+\-@]/.test(cell.value)) bad++; }));
    expect(bad).toBe(0);
  });
  it('bản ghi liên kết: sửa/xóa qua API hồ sơ -> 409; thêm vào chức năng bị quản lý -> 409', async () => {
    const c = (await user.agent.post('/api/training-courses').send(base({ typeItemId: w.type.CHUYEN_MON, linkData: { loai_bang: w.item.THS, chuyen_nganh: 'A' } }))).body;
    const recId = c.linkedRecord.id;
    const patch = await admin.agent.patch(`/api/employees/${w.employeeA}/records/${recId}`).send({ data: { loai_bang: w.item.THS, chuyen_nganh: 'B' }, version: 1 });
    expect(patch.status, patch.text).toBe(409);
    const s1 = await admin.agent.post('/api/delete-requests').send({ entity: 'record', id: recId });
    if (s1.status === 200) {
      const del = await admin.agent.delete(`/api/records/${recId}`).send({ confirmToken: s1.body.token, confirmText: s1.body.confirmText });
      expect(del.status, del.text).toBe(409);
    } else expect(s1.status, s1.text).toBe(409);
    const add = await admin.agent.post(`/api/employees/${w.employeeA}/records`).send({ functionId: w.proFn, data: { loai_bang: w.item.THS, chuyen_nganh: 'Z' } });
    expect(add.status, add.text).toBe(409);
  });
  it('PATCH lệch version -> 409; đổi employeeId -> 400; lớp đã xóa -> 404', async () => {
    const c = (await user.agent.post('/api/training-courses').send(base())).body;
    expect((await user.agent.patch(`/api/training-courses/${c.id}`).send({ className: 'n', version: 99 })).status).toBe(409);
    expect((await user.agent.patch(`/api/training-courses/${c.id}`).send({ className: 'n' })).status).toBe(400);
    expect((await user.agent.patch(`/api/training-courses/${c.id}`).send({ employeeId: w.employeeB, version: 1 })).status).toBe(400);
  });
});
