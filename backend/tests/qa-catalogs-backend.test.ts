import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { getSqlite } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

/** QA backend danh mục tùy biến (DM-B00..B09): phân quyền, CSRF, injection, tự tham chiếu, dữ liệu mồ côi. */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
type Body = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ok = async (p: PromiseLike<{ status: number; text: string; body: Body }>, status = 201): Promise<Body> => {
  const r = await p; expect(r.status, r.text).toBe(status); return r.body;
};
let cat: { id: number; code: string }; let a1: number; let a2: number;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN'); user = await ctx.loginAs('USER');
  cat = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: 'QA Xep loai' }))) as typeof cat;
  a1 = (await ok(admin.agent.post(`/api/lookups/${cat.code}`).send({ code: 'A1', name: 'A1' }))).id;
  a2 = (await ok(admin.agent.post(`/api/lookups/${cat.code}`).send({ code: 'A2', name: 'A2' }))).id;
}, 30000);
afterAll(async () => ctx.cleanup());

describe('phân quyền / CSRF', () => {
  const writes: [string, string, () => object][] = [
    ['post', '/api/lookup-catalogs', () => ({ name: 'X' })],
    ['patch', '/api/lookup-catalogs/1', () => ({ name: 'X' })],
    ['post', '/api/lookup-catalogs/1/fields', () => ({ label: 'x', type: 'text' })],
    ['put', '/api/lookup-catalogs/1/fields/order', () => ({ ids: [] })],
    ['patch', '/api/lookup-fields/1', () => ({ label: 'x' })],
    ['post', '/api/lookups/POSITION', () => ({ code: 'Z', name: 'Z' })],
    ['patch', '/api/lookups/POSITION/1', () => ({ name: 'Z' })],
  ];
  it('USER ghi -> 403, anon -> 401, thiếu CSRF -> 403', async () => {
    for (const [m, url, body] of writes) {
      const u = await (user.agent as any)[m](url).send(body());
      expect(u.status, `${m} ${url} USER`).toBe(403);
      const a = await (ctx.anonymous() as any)[m](url).send(body());
      expect(a.status, `${m} ${url} anon`).toBe(401);
      const c = await (request.agent(ctx.app) as any)[m](url).send(body());
      expect(c.status, `${m} ${url} csrf`).toBe(403);
    }
  });
  it('USER không đọc được usages, tải mẫu', async () => {
    expect((await user.agent.get(`/api/lookup-catalogs/${cat.id}/usages`)).status).toBe(403);
    expect((await user.agent.get(`/api/imports/templates/catalogs/${cat.id}`)).status).toBe(403);
  });
});

describe('injection / tham số lạ', () => {
  it('q, filterField, type không gây lỗi 500', async () => {
    for (const q of ["'; DROP TABLE lookup_items;--", '%', '_', '\\', '"', '$.a']) {
      const r = await admin.agent.get(`/api/lookups/${cat.code}`).query({ q });
      expect(r.status, q).toBeLessThan(500);
    }
    for (const ff of ["x'--", 'a.b', '$.a', 'name']) {
      const r = await admin.agent.get(`/api/lookups/${cat.code}`).query({ filterField: ff, filterValue: '1' });
      expect(r.status, ff).toBeLessThan(500);
    }
    for (const t of ["A'--", '../x', 'a%20b']) {
      expect((await admin.agent.get(`/api/lookups/${encodeURIComponent(t)}`)).status, t).toBeLessThan(500);
    }
    expect((getSqlite().prepare("SELECT COUNT(*) n FROM lookup_items").get() as any).n).toBeGreaterThan(0);
  });
  it('khóa trường độc hại (key tay)', async () => {
    for (const key of ["a'b", 'a.b', '$x', 'a"b', "a]b"]) {
      const r = await admin.agent.post(`/api/lookup-catalogs/${cat.id}/fields`).send({ label: 'Z', key, type: 'text' });
      expect(r.status, key).toBeLessThan(500);
    }
  });
});

describe('tự tham chiếu / dữ liệu', () => {
  it('trường lookup trỏ chính danh mục; biểu ghi trỏ chính nó 400; xóa danh mục tự tham chiếu', async () => {
    const c2 = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: 'QA Tu tham chieu' }))) as any;
    await ok(admin.agent.post(`/api/lookup-catalogs/${c2.id}/fields`).send({ label: 'Cha', type: 'lookup', options: { lookupType: c2.code } }));
    const p = (await ok(admin.agent.post(`/api/lookups/${c2.code}`).send({ code: 'P', name: 'P' }))).id;
    const c = (await ok(admin.agent.post(`/api/lookups/${c2.code}`).send({ code: 'C', name: 'C', data: { cha: p } }))).id;
    const self = await admin.agent.patch(`/api/lookups/${c2.code}/${p}`).send({ data: { cha: p } });
    expect(self.status).toBe(400);
    // xóa danh mục: có tham chiếu chéo nội bộ
    const s1 = await admin.agent.post('/api/delete-requests').send({ entity: 'lookupCatalog', id: c2.id });
    // ghi nhận (không assert cứng): hành vi thực tế
    console.log('QA self-ref delete step1', s1.status, JSON.stringify(s1.body).slice(0, 200), c);
  });
  it('PATCH data một phần xóa giá trị các trường khác (mất dữ liệu im lặng)', async () => {
    const c = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: 'QA Patch' }))) as any;
    await ok(admin.agent.post(`/api/lookup-catalogs/${c.id}/fields`).send({ label: 'Ten1', type: 'text' }));
    await ok(admin.agent.post(`/api/lookup-catalogs/${c.id}/fields`).send({ label: 'Ten2', type: 'text' }));
    const id = (await ok(admin.agent.post(`/api/lookups/${c.code}`).send({ code: 'X', name: 'X', data: { ten1: 'a', ten2: 'b' } }))).id;
    const r = await ok(admin.agent.patch(`/api/lookups/${c.code}/${id}`).send({ data: { ten1: 'z' } }), 200);
    console.log('QA patch partial ->', JSON.stringify(r.data));
  });
  it('PATCH không version vẫn ghi đè (lost update) - ghi nhận', async () => {
    const r = await admin.agent.patch(`/api/lookups/${cat.code}/${a1}`).send({ name: 'A1 moi' });
    expect(r.status).toBe(200);
  });
  it('xóa biểu ghi đã bị biểu ghi đã-xóa-mềm tham chiếu rồi khôi phục biểu ghi đó -> dangling?', async () => {
    const c = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: 'QA Dangling' }))) as any;
    await ok(admin.agent.post(`/api/lookup-catalogs/${c.id}/fields`).send({ label: 'XL', type: 'lookup', options: { lookupType: cat.code } }));
    const x = (await ok(admin.agent.post(`/api/lookups/${c.code}`).send({ code: 'X', name: 'X', data: { xl: a2 } }))).id;
    const d1 = await ok(admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: x }), 200);
    await ok(admin.agent.delete(`/api/lookups/${c.code}/${x}`).send({ confirmToken: d1.token, confirmText: d1.confirmText }), 200);
    const d2 = await admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: a2 });
    console.log('QA delete a2 while ref by soft-deleted item ->', d2.status);
    if (d2.status === 200) {
      await ok(admin.agent.delete(`/api/lookups/${cat.code}/${a2}`).send({ confirmToken: d2.body.token, confirmText: d2.body.confirmText }), 200);
      const rs = await admin.agent.post(`/api/trash/lookup/${x}/restore`);
      console.log('QA restore X with ref to deleted a2 ->', rs.status, rs.text.slice(0, 150));
    }
  });
});

describe('đầu vào biên (không được 500)', () => {
  let c: { id: number; code: string };
  beforeAll(async () => {
    c = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: 'QA Bien' }))) as typeof c;
    for (const f of [{ label: 'So', type: 'number', options: { min: 0, max: 20 } }, { label: 'Ngay', type: 'date' }, { label: 'Tick', type: 'checkbox' },
      { label: 'Van', type: 'text' }, { label: 'XL', type: 'lookup', options: { lookupType: cat.code } }]) {
      await ok(admin.agent.post(`/api/lookup-catalogs/${c.id}/fields`).send(f));
    }
  });
  const datas: unknown[] = [null, [], 'x', 5, { __proto__: { a: 1 } }, JSON.parse('{"__proto__":{"so":1}}'), { so: 1e308 }, { so: '1e3' }, { so: NaN }, { so: Infinity }, { so: [1] }, { so: {} },
    { ngay: '2024-02-30' }, { ngay: 20240101 }, { tick: 'true' }, { tick: 1 }, { van: 'x'.repeat(501) }, { van: { a: 1 } }, { xl: '1' }, { xl: 1.5 }, { xl: -1 }, { xl: 99999999999999999999 },
    { xl: [a1] }, { xl: true }, { xl: 0 }, { constructor: 1 }, { toString: 1 }];
  it('data lạ -> 4xx, không 500', async () => {
    for (const d of datas) {
      const r = await admin.agent.post(`/api/lookups/${c.code}`).send({ code: `K${Math.random().toString(36).slice(2, 8)}`, name: 'n', data: d });
      expect(r.status, JSON.stringify(d)).toBeLessThan(500);
    }
  });
  it('code/name/sortOrder lạ', async () => {
    const cases: object[] = [{ code: '', name: 'x' }, { code: ' ', name: 'x' }, { code: 'a'.repeat(51), name: 'x' }, { code: 'ok1', name: 'x'.repeat(201) },
      { code: 'ok2', name: 'x', sortOrder: -1 }, { code: 'ok3', name: 'x', sortOrder: 1e20 }, { code: 'ok4', name: 'x', sortOrder: 1.5 }, { code: 'ok5', name: 'x', isActive: 'no' }, { code: 5, name: 'x' }, { code: '<script>', name: '<img onerror=1>' }];
    for (const b of cases) {
      const r = await admin.agent.post(`/api/lookups/${c.code}`).send(b);
      expect(r.status, JSON.stringify(b)).toBeLessThan(500);
    }
    for (const b of [{ name: '' }, { name: 'x'.repeat(101) }, { name: 5 }, { code: '1A' }, { code: 'a b' }, { name: 'ok', description: 'x'.repeat(100000) }, { name: 'ok', sortOrder: 1e30 }]) {
      const r = await admin.agent.post('/api/lookup-catalogs').send(b);
      expect(r.status, JSON.stringify(b)).toBeLessThan(500);
    }
  });
  it('id params lạ', async () => {
    for (const id of ['0', '-1', '1e3', 'abc', '99999999999999999999', '1.5']) {
      for (const u of [`/api/lookup-catalogs/${id}`, `/api/lookup-catalogs/${id}/usages`, `/api/imports/templates/catalogs/${id}`]) {
        const r = await admin.agent.get(u); expect(r.status, u).toBeLessThan(500);
      }
      const r = await admin.agent.patch(`/api/lookups/${c.code}/${id}`).send({ name: 'x' }); expect(r.status, id).toBeLessThan(500);
    }
  });
  it('USER không gọi được delete-requests / trash cho entity mới', async () => {
    for (const entity of ['lookupCatalog', 'lookupField', 'lookup']) {
      const r = await user.agent.post('/api/delete-requests').send({ entity, id: c.id });
      expect(r.status, entity).toBe(403);
      const t = await user.agent.post(`/api/trash/${entity}/${c.id}/purge-request`).send({});
      expect(t.status, entity).toBe(403);
      const rs = await user.agent.post(`/api/trash/${entity}/${c.id}/restore`);
      expect(rs.status, entity).toBe(403);
    }
  });
  it('khôi phục danh mục khi tên đã bị dùng lại; token bước 2 không dùng chéo', async () => {
    const x = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: 'QA Restore' }))) as any;
    const d = await ok(admin.agent.post('/api/delete-requests').send({ entity: 'lookupCatalog', id: x.id }), 200);
    const y = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: 'QA Other' }))) as any;
    const bad = await admin.agent.delete(`/api/lookup-catalogs/${y.id}`).send({ confirmToken: d.token, confirmText: d.confirmText });
    expect(bad.status, 'token chéo').toBeGreaterThanOrEqual(400);
    await ok(admin.agent.delete(`/api/lookup-catalogs/${x.id}`).send({ confirmToken: d.token, confirmText: d.confirmText }), 200);
    const dup = await admin.agent.post('/api/lookup-catalogs').send({ name: 'QA Restore' });
    expect(dup.status).toBe(409);
    // items của danh mục đã xóa
    expect((await admin.agent.get(`/api/lookups/${x.code}`)).status).toBe(404);
    expect((await admin.agent.post(`/api/lookups/${x.code}`).send({ code: 'Q', name: 'Q' })).status).toBe(404);
  });
});

import ExcelJS from 'exceljs';
import { buildXlsx } from './import-helpers';
describe('nhập Excel danh mục (QA)', () => {
  const up = (catalogId: number, code: string, rows: any[][], agent = admin.agent) =>
    buildXlsx([{ rows: [['Mã *', 'Tên *'], ['code', 'name'], ...rows] }, { name: '_meta', rows: [['target', 'catalog'], ['catalogCode', code]] }]).then((file) =>
      agent.post('/api/imports/validate').field('target', 'catalog').field('catalogId', String(catalogId)).attach('file', file, { filename: 'a.xlsx' }));
  it('tên danh mục bắt đầu bằng "=" trong mẫu tải về', async () => {
    const c = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: '=HYPERLINK("http://x","y")' }))) as any;
    const res = await admin.agent.get(`/api/imports/templates/catalogs/${c.id}`).buffer(true).parse((r, cb) => { const ch: Buffer[] = []; r.on('data', (d: Buffer) => ch.push(d)); r.on('end', () => cb(null, Buffer.concat(ch))); });
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(res.body as Buffer);
    const formulas: string[] = [];
    wb.eachSheet((s) => s.eachRow((r) => r.eachCell((cell) => { if (cell.type === ExcelJS.ValueType.Formula || (typeof cell.value === 'string' && /^[=+\-@]/.test(cell.value))) formulas.push(`${s.name}!${cell.address}:${String(cell.value)}`); })));
    console.log('QA template formulas', JSON.stringify(formulas));
  });
  it('nhập vào danh mục hệ thống POSITION + ô công thức; commit', async () => {
    const pos = (await admin.agent.get('/api/lookup-catalogs')).body.data.find((c: any) => c.code === 'POSITION');
    const v = await up(pos.id, 'POSITION', [['QAP1', 'Chuc vu QA'], [{ formula: '1+1', result: 2 }, 'ten'], ['=cmd', '=1+1']]);
    console.log('QA validate POSITION', v.status, JSON.stringify(v.body).slice(0, 300));
    if (v.status === 200) {
      const cm = await admin.agent.post(`/api/imports/${v.body.id ?? v.body.importId}/commit`).send({});
      console.log('QA commit POSITION', cm.status, cm.text.slice(0, 200));
      const rows = getSqlite().prepare("SELECT code,name,rank_level FROM lookup_items WHERE type='POSITION' AND code LIKE 'QAP%' OR code LIKE '=%'").all();
      console.log('QA POSITION rows', JSON.stringify(rows));
    }
  });
  it('danh mục bị xóa giữa validate và commit', async () => {
    const c = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: 'QA Race' }))) as any;
    const v = await up(c.id, c.code, [['R1', 'r1']]);
    expect(v.status, v.text).toBe(200);
    const d = await ok(admin.agent.post('/api/delete-requests').send({ entity: 'lookupCatalog', id: c.id }), 200);
    await ok(admin.agent.delete(`/api/lookup-catalogs/${c.id}`).send({ confirmToken: d.token, confirmText: d.confirmText }), 200);
    const cm = await admin.agent.post(`/api/imports/${v.body.id ?? v.body.importId}/commit`).send({});
    console.log('QA commit into deleted catalog', cm.status, cm.text.slice(0, 200));
    console.log('QA items now', JSON.stringify(getSqlite().prepare('SELECT code FROM lookup_items WHERE type=?').all(c.code)));
  });
  it('USER không validate được', async () => {
    const r = await up(cat.id, cat.code, [['U1', 'u']], user.agent);
    expect(r.status).toBe(403);
  });
});

describe('chặn xóa trường bị tham chiếu (QA)', () => {
  it('trường danh mục là đích của lookup_attr chức năng / displayFieldKey / lookup_attr cùng danh mục', async () => {
    const t = Math.random().toString(36).slice(2, 6);
    const target = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: `QA T ${t}` }))) as any;
    const f1 = await ok(admin.agent.post(`/api/lookup-catalogs/${target.id}/fields`).send({ label: 'He so', type: 'number' }));
    const f2 = await ok(admin.agent.post(`/api/lookup-catalogs/${target.id}/fields`).send({ label: 'Nhan', type: 'text' }));
    const f3 = await ok(admin.agent.post(`/api/lookup-catalogs/${target.id}/fields`).send({ label: 'Ma phu', type: 'text' }));
    const src = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: `QA S ${t}` }))) as any;
    await ok(admin.agent.post(`/api/lookup-catalogs/${src.id}/fields`).send({ label: 'Lk', type: 'lookup', options: { lookupType: target.code, displayFieldKey: f2.key } }));
    await ok(admin.agent.post(`/api/lookup-catalogs/${src.id}/fields`).send({ label: 'Attr', type: 'lookup_attr', options: { sourceFieldKey: 'lk', targetFieldKey: f1.key } }));
    const fn = await ok(admin.agent.post('/api/functions').send({ name: `QA Fn ${t}` }));
    await ok(admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'L', key: 'l', type: 'lookup', options: { lookupType: target.code, displayFieldKey: f3.key } }));
    await ok(admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'A', key: 'a', type: 'lookup_attr', options: { sourceFieldKey: 'l', targetFieldKey: f1.key } }));
    for (const f of [f1, f2, f3]) {
      const r = await admin.agent.post('/api/delete-requests').send({ entity: 'lookupField', id: f.id });
      console.log('QA delete target field', f.key, r.status, JSON.stringify(r.body).slice(0, 160));
    }
  });
  it('đổi lookupType/kiểu trường khi có giá trị; xóa danh mục đích khi trường chức năng đang trỏ', async () => {
    const t = Math.random().toString(36).slice(2, 6);
    const tg = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: `QA D ${t}` }))) as any;
    const fn = await ok(admin.agent.post('/api/functions').send({ name: `QA Fn2 ${t}` }));
    await ok(admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'L', key: 'l', type: 'lookup', options: { lookupType: tg.code } }));
    const r = await admin.agent.post('/api/delete-requests').send({ entity: 'lookupCatalog', id: tg.id });
    expect(r.status).toBe(409);
    const hide = await admin.agent.patch(`/api/lookup-catalogs/${tg.id}`).send({ isActive: false });
    expect(hide.status).toBe(200);
    // trường chức năng vẫn tạo bản ghi được với mục của danh mục ẩn?
    const it1 = (await admin.agent.post(`/api/lookups/${tg.code}`).send({ code: 'H1', name: 'h1' })).body.id;
    console.log('QA item in hidden catalog id', it1);
  });
});

describe('USER xem mục đã xóa/ẩn', () => {
  it('includeDeleted bởi USER; GET :id đã xóa', async () => {
    const c = (await ok(admin.agent.post('/api/lookup-catalogs').send({ name: 'QA Gone' }))) as any;
    const d = await ok(admin.agent.post('/api/delete-requests').send({ entity: 'lookupCatalog', id: c.id }), 200);
    await ok(admin.agent.delete(`/api/lookup-catalogs/${c.id}`).send({ confirmToken: d.token, confirmText: d.confirmText }), 200);
    const l = await user.agent.get('/api/lookup-catalogs?includeDeleted=true');
    console.log('QA USER includeDeleted', l.status, (l.body.data ?? []).some((x: any) => x.id === c.id));
    const g = await user.agent.get(`/api/lookup-catalogs/${c.id}`);
    console.log('QA USER GET deleted', g.status);
    const it = await user.agent.get(`/api/lookups/${cat.code}?includeDeleted=true`);
    console.log('QA USER items includeDeleted', it.status);
  });
});
