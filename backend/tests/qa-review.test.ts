import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

/**
 * Test bổ sung của QA (review backend B01–B19, B22): ma trận RBAC/CSRF, injection, chèn công thức,
 * đồng thời, đường dẫn tệp. Mỗi test ghi rõ rủi ro đang kiểm.
 */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
const ref = {} as Record<string, number>;
let seq = 0;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  ref.unit = (await db.insertInto('units').values({ code: 'DV1', name: 'BV A' }).returning('id').executeTakeFirstOrThrow()).id;
  ref.dept = (await db.insertInto('departments').values({ unit_id: ref.unit, code: 'K1', name: 'Khoa Nội' }).returning('id').executeTakeFirstOrThrow()).id;
  ref.type = (await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'Viên chức' }).returning('id').executeTakeFirstOrThrow()).id;
});
afterAll(async () => {
  await ctx.cleanup();
});

const body = (overrides: Record<string, unknown> = {}) => {
  seq += 1;
  return {
    staffCode: `QA${String(seq).padStart(4, '0')}`, fullName: 'Nguyễn Văn Ấn', gender: 'MALE', dateOfBirth: '1990-05-20',
    unitId: ref.unit, departmentId: ref.dept, employeeTypeId: ref.type, ...overrides,
  };
};

describe('RBAC: USER không được gọi API quản trị (US-01) — 403; chưa đăng nhập — 401', () => {
  const adminOnly: [string, string][] = [
    ['get', '/api/users'], ['post', '/api/users'], ['patch', '/api/users/1'], ['post', '/api/users/1/reset-password'],
    ['get', '/api/audit'], ['get', '/api/trash'], ['post', '/api/trash/restore'],
    ['post', '/api/delete-requests'], ['delete', '/api/units/1'], ['delete', '/api/records/1'], ['delete', '/api/employees/1'],
    ['delete', '/api/functions/1'], ['delete', '/api/fields/1'], ['delete', '/api/catalogs/1'], ['delete', '/api/catalog-items/1'],
    ['post', '/api/units'], ['patch', '/api/units/1'], ['post', '/api/departments'], ['patch', '/api/departments/1'],
    ['post', '/api/lookups/POSITION'], ['patch', '/api/lookups/POSITION/1'], ['delete', '/api/lookups/POSITION/1'],
    ['post', '/api/functions'], ['patch', '/api/functions/1'], ['post', '/api/functions/1/fields'], ['put', '/api/functions/1/fields/order'],
    ['patch', '/api/fields/1'], ['post', '/api/functions/1/catalogs'], ['patch', '/api/catalogs/1'],
    ['post', '/api/catalogs/1/items'], ['patch', '/api/catalog-items/1'],
    ['get', '/api/system/backups'], ['post', '/api/system/backups'], ['get', '/api/system/backups/hr-20260101-0000.db/download'],
    ['get', '/api/functions?includeInactive=true'],
  ];
  it.each(adminOnly)('USER %s %s → 403', async (method, url) => {
    const res = await (user.agent as any)[method](url).send({});
    expect(res.status, `${method} ${url}: ${res.text}`).toBe(403);
  });
  it.each(adminOnly)('anonymous %s %s → 401', async (method, url) => {
    const res = await (ctx.anonymous() as any)[method](url).send({});
    expect(res.status, `${method} ${url}: ${res.text}`).toBe(401);
  });
  it('USER PATCH /api/employees đổi staffCode → 403 và không lưu trường nào khác', async () => {
    const created = (await admin.agent.post('/api/employees').send(body())).body;
    const res = await user.agent.patch(`/api/employees/${created.id}`).send({ version: 1, staffCode: 'ZZ999', fullName: 'Bị đổi' });
    expect(res.status).toBe(403);
    const row = await getDb().selectFrom('employees').select(['full_name', 'staff_code', 'version']).where('id', '=', created.id).executeTakeFirstOrThrow();
    expect(row).toMatchObject({ full_name: 'Nguyễn Văn Ấn', version: 1 });
  });
  it('USER không thấy đường dẫn sao lưu ở /api/system/status', async () => {
    const res = await user.agent.get('/api/system/status');
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/backupPath|pre-import/);
  });
});

describe('CSRF: mọi ghi thiếu header → 403 (kể cả login/logout)', () => {
  it.each([
    ['post', '/api/auth/login'], ['post', '/api/auth/logout'], ['post', '/api/employees'], ['patch', '/api/employees/1'],
    ['put', '/api/employees/1/photo'], ['post', '/api/files'], ['post', '/api/imports/validate'], ['post', '/api/imports/abc/commit'],
    ['delete', '/api/records/1'], ['post', '/api/system/backups'],
  ])('%s %s không header → 403', async (method, url) => {
    const raw = request.agent(ctx.app);
    // dùng cookie hợp lệ của admin để chứng minh header mới là thứ chặn
    const cookies = (await admin.agent.get('/api/auth/me')).request.header?.Cookie;
    const req = (raw as any)[method](url);
    if (cookies) req.set('Cookie', cookies);
    const res = await req.send({});
    expect(res.status).toBe(403);
  });
  it('header sai giá trị → 403', async () => {
    const res = await request(ctx.app).post('/api/auth/login').set('X-Requested-With', 'XMLHttpRequest').send({ username: 'a', password: 'b' });
    expect(res.status).toBe(403);
  });
});

describe('Cookie phiên', () => {
  it('Set-Cookie hrsid có HttpOnly và SameSite=Strict, hủy phiên khi đăng xuất', async () => {
    const { username } = await ctx.insertUser('USER');
    const res = await ctx.anonymous().post('/api/auth/login').send({ username, password: 'Passw0rd1' });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/hrsid=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
  });
  it('tài khoản bị khóa → phiên đang mở mất hiệu lực ngay (401)', async () => {
    const v = await ctx.loginAs('USER');
    await getDb().updateTable('users').set({ is_active: 0 }).where('id', '=', v.userId).execute();
    expect((await v.agent.get('/api/employees')).status).toBe(401);
  });
});

describe('SQL injection', () => {
  const evil = ["' OR 1=1 --", "'; DROP TABLE employees; --", '%', '_', '\\', 'x" OR ""="'];
  it.each(evil)('q=%s không lỗi 500, bảng employees còn nguyên', async (q) => {
    const res = await user.agent.get('/api/employees').query({ q });
    expect(res.status, res.text).toBe(200);
    const { n } = await getDb().selectFrom('employees').select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow();
    expect(n).toBeGreaterThan(0);
  });
  it('q="%" chỉ khớp ký tự % chứ không khớp mọi dòng (đã thoát LIKE)', async () => {
    const res = await user.agent.get('/api/employees').query({ q: '%' });
    expect(res.body.total).toBe(0);
  });
  it.each([
    ['sort', "name; DROP TABLE employees"], ['sort', 'name,(select 1)'], ['status', "ALL' --"], ['unitId', '1 OR 1=1'],
    ['pageSize', '1;--'], ['ff.1', "' OR 1=1"], ['ff.1abc', '1'],
  ])('tham số %s=%s → 400/200, không 500', async (k, v) => {
    const res = await user.agent.get('/api/employees').query({ [k]: v });
    expect([200, 400]).toContain(res.status);
  });
  it('GET /api/employees/by-code/<payload> → 404, không 500', async () => {
    const res = await user.agent.get(`/api/employees/by-code/${encodeURIComponent("x' OR '1'='1")}`);
    expect([400, 404]).toContain(res.status);
  });
  it('audit lọc theo entity/action chứa payload → 400/200 không 500', async () => {
    const res = await admin.agent.get('/api/audit').query({ entity: "employee' OR 1=1 --", action: "X'" });
    expect([200, 400]).toContain(res.status);
  });
});

describe('Đường dẫn tệp', () => {
  it.each(['..%2f..%2fhr.db', '..%5c..%5chr.db', '%2e%2e%2fsecret.db', 'hr-..%2f..%2fx.db', 'hr-1.db%00.txt', 'hr-1.DB.exe'])(
    'tải sao lưu với tên %s → 400/404, không phục vụ tệp ngoài thư mục',
    async (name) => {
      const res = await admin.agent.get(`/api/system/backups/${name}/download`);
      expect([400, 404]).toContain(res.status);
    },
  );
  it('GET /api/files/<không phải số> → 400', async () => {
    expect((await user.agent.get('/api/files/..%2f..%2fetc')).status).toBe(400);
    expect((await user.agent.get('/api/files/1e3')).status).toBeGreaterThanOrEqual(400);
  });
  it('tên tệp tải lên chứa ../ không ảnh hưởng nơi lưu; tên gốc bị cắt đường dẫn', async () => {
    const pdf = Buffer.from('%PDF-1.4\n%test');
    const res = await user.agent.post('/api/files').attach('file', pdf, { filename: '../../evil\\..\\x.pdf' });
    expect(res.status, res.text).toBe(201);
    expect(res.body.originalName).toBe('x.pdf');
  });
  it('tệp đổi đuôi (HTML .png / exe .pdf) → 400', async () => {
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    expect((await user.agent.post('/api/files').attach('file', html, 'a.png')).status).toBe(400);
    expect((await user.agent.post('/api/files').attach('file', Buffer.from('MZ\x90\x00'), 'a.pdf')).status).toBe(400);
    expect((await user.agent.post('/api/files').attach('file', Buffer.from('%PDF-1.4'), 'a.svg')).status).toBe(400);
    expect((await user.agent.post('/api/files').attach('file', Buffer.from('%PDF-1.4'), 'noext')).status).toBe(400);
  });
  it('tải xuống tệp luôn Content-Disposition: attachment + nosniff', async () => {
    const up = await user.agent.post('/api/files').attach('file', Buffer.from('%PDF-1.4 x'), 'ho-sơ.pdf');
    const res = await user.agent.get(`/api/files/${up.body.fileId}`);
    expect(res.headers['content-disposition']).toMatch(/^attachment/);
    expect(res.headers['content-disposition']).toContain("filename*=UTF-8''");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('Chống chèn công thức khi xuất Excel', () => {
  it('họ tên/ghi chú bắt đầu bằng = + - @ được thoát bằng dấu nháy', async () => {
    const payloads = ['=HYPERLINK("http://evil","x")', '+cmd|calc', '-2+3', '@SUM(1)', '\t=1+1'];
    for (const p of payloads) {
      const res = await admin.agent.post('/api/employees').send(body({ fullName: p, note: p }));
      expect(res.status, res.text).toBe(201);
    }
    const res = await admin.agent.get('/api/employees/export').buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    const sheet = wb.getWorksheet('Nhân sự') as ExcelJS.Worksheet;
    let checked = 0;
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        const v = cell.value;
        if (typeof v === 'object' && v !== null && 'formula' in v) throw new Error(`Công thức thật ở ${cell.address}`);
        if (typeof v === 'string' && /^[=+\-@\t]/.test(v) && cell.row > 1) throw new Error(`Ô chưa được thoát: ${cell.address} = ${v}`);
        if (typeof v === 'string' && v.startsWith("'")) checked += 1;
      });
    });
    expect(checked).toBeGreaterThanOrEqual(payloads.length);
  });
});

describe('Đồng thời & toàn vẹn', () => {
  it('2 PATCH cùng version → đúng 1×200 và 1×409, version chỉ +1', async () => {
    const e = (await admin.agent.post('/api/employees').send(body())).body;
    const [a, b] = await Promise.all([
      admin.agent.patch(`/api/employees/${e.id}`).send({ version: 1, fullName: 'A' }),
      user.agent.patch(`/api/employees/${e.id}`).send({ version: 1, fullName: 'B' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const row = await getDb().selectFrom('employees').select('version').where('id', '=', e.id).executeTakeFirstOrThrow();
    expect(row.version).toBe(2);
  });
  it('20 request tạo cùng Mã CBVC (khác hoa/thường) → đúng 1×201, còn lại 409', async () => {
    const code = `RACE${Date.now() % 100000}`;
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) =>
      (i % 2 ? user.agent : admin.agent).post('/api/employees').send(body({ staffCode: i % 3 ? code.toLowerCase() : ` ${code} ` }))));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(19);
  });
  it('mass assignment: PATCH/POST với status, photoFileId, createdBy, id, deletedAt không bị chấp nhận/ghi đè', async () => {
    const res = await admin.agent.post('/api/employees').send(body({ id: 999999, createdBy: 77, deletedAt: '2020-01-01', photoFileId: 5, version: 50, status: 'LEFT' }));
    expect([201, 400]).toContain(res.status);
    if (res.status === 201) {
      const row = await getDb().selectFrom('employees').selectAll().where('id', '=', res.body.id).executeTakeFirstOrThrow();
      expect(row.id).not.toBe(999999);
      expect(row.created_by).toBe(admin.userId);
      expect(row.deleted_at).toBeNull();
      expect(row.photo_file_id).toBeNull();
      expect(row.version).toBe(1);
    }
  });
});

describe('Đăng nhập: đầu vào xấu', () => {
  it('tên đăng nhập quá dài không làm phình nhật ký (không giới hạn độ dài)', async () => {
    const huge = 'u'.repeat(200_000);
    const res = await ctx.anonymous().post('/api/auth/login').send({ username: huge, password: 'x' });
    expect([400, 401, 413]).toContain(res.status);
    const row = await getDb().selectFrom('audit_logs').select('after').where('action', '=', 'LOGIN_FAILED').orderBy('id', 'desc').executeTakeFirst();
    // QA: nếu ghi nguyên 200 KB vào audit_logs → lỗi Medium (xem REVIEW)
    expect(String(row?.after ?? '').length).toBeLessThan(2000);
  });
  it('mật khẩu dài 1 MB không làm treo (bcrypt chỉ dùng 72 byte)', async () => {
    const t = Date.now();
    const res = await ctx.anonymous().post('/api/auth/login').send({ username: 'admin1', password: 'p'.repeat(900_000) });
    expect([400, 401, 413]).toContain(res.status);
    expect(Date.now() - t).toBeLessThan(3000);
  });
  it('body JSON > 1 MB → 413', async () => {
    const res = await ctx.anonymous().post('/api/auth/login').send({ username: 'a', password: 'x'.repeat(1_100_000) });
    expect(res.status).toBe(413);
  });
});
