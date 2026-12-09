import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { cleanupTemporaryFiles, ORPHAN_MAX_AGE_MS, storedPath } from '../src/lib/files';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let employeeId: number;
let employeeTypeId: number;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('png-data')]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpg-data')]);
const PDF = Buffer.from('%PDF-1.4 noi dung');
const DOC = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.from('doc')]);
const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('zip')]);

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'A' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'K' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  employeeTypeId = type.id; // id không còn là 1 vì migration 010 đã chèn 4 mục "Loại hình đào tạo"
  const res = await admin.agent.post('/api/employees').send({
    staffCode: 'F1', fullName: 'Nguyễn Thị Ánh', gender: 'FEMALE', dateOfBirth: '1990-01-01',
    unitId: unit.id, departmentId: dept.id, employeeTypeId: type.id,
  });
  employeeId = res.body.id;
});
afterAll(async () => {
  await ctx.cleanup();
});

const putPhoto = (agent: typeof admin.agent, buf: Buffer, name: string, id = employeeId) =>
  agent.put(`/api/employees/${id}/photo`).attach('file', buf, name);
const uploadFile = (agent: typeof admin.agent, buf: Buffer, name: string) => agent.post('/api/files').attach('file', buf, name);
const filesOnDisk = (sub: string): string[] => {
  const dir = path.join(ctx.config.uploadsDir, sub);
  return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
};

describe('US-05 ảnh đại diện', () => {
  it('JPG/PNG ≤ 2 MB → 200, GET trả đúng ảnh, hồ sơ có photoUrl, audit UPDATE', async () => {
    const res = await putPhoto(user.agent, PNG, 'anh.png');
    expect(res.status).toBe(200);
    expect(res.body.photoUrl).toBe(`/api/employees/${employeeId}/photo`);
    const get = await user.agent.get(res.body.photoUrl).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(get.status).toBe(200);
    expect(get.headers['content-type']).toContain('image/png');
    expect((get.body as Buffer).equals(PNG)).toBe(true);
    const detail = await user.agent.get(`/api/employees/${employeeId}`);
    expect(detail.body.photoUrl).toBe(res.body.photoUrl);
    const log = await getDb().selectFrom('audit_logs').selectAll().where('employee_id', '=', employeeId).where('action', '=', 'UPDATE').orderBy('id', 'desc').executeTakeFirstOrThrow();
    expect(JSON.parse(log.after as string)).toEqual({ photoFileId: res.body.photoFileId });
  });

  it('ảnh mới thay ảnh cũ: tệp cũ và dòng files cũ bị xóa; version hồ sơ không đổi', async () => {
    const before = (await user.agent.get(`/api/employees/${employeeId}`)).body;
    const oldRow = await getDb().selectFrom('files').select('uuid').where('id', '=', before.photoFileId).executeTakeFirstOrThrow();
    const res = await putPhoto(user.agent, JPG, 'moi.jpg');
    expect(res.status).toBe(200);
    expect(fs.existsSync(storedPath(ctx.config, 'PHOTO', oldRow.uuid))).toBe(false);
    expect(await getDb().selectFrom('files').select('id').where('id', '=', before.photoFileId).executeTakeFirst()).toBeUndefined();
    expect(filesOnDisk('photos')).toHaveLength(1);
    const after = (await user.agent.get(`/api/employees/${employeeId}`)).body;
    expect(after.version).toBe(before.version);
    expect(after.photoFileId).toBe(res.body.photoFileId);
  });

  it('sai loại, sai chữ ký, rỗng, quá 2 MB, thiếu tệp → 400; hồ sơ không có → 404; chưa đăng nhập → 401', async () => {
    expect((await putPhoto(user.agent, PDF, 'a.pdf')).status).toBe(400);
    expect((await putPhoto(user.agent, PDF, 'gia.png')).status).toBe(400); // đuôi png nhưng nội dung PDF
    expect((await putPhoto(user.agent, Buffer.alloc(0), 'rong.png')).status).toBe(400);
    const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
    expect((await putPhoto(user.agent, big, 'to.png')).status).toBe(400);
    expect((await user.agent.put(`/api/employees/${employeeId}/photo`)).status).toBe(400);
    expect((await putPhoto(user.agent, PNG, 'a.png', 999999)).status).toBe(404);
    expect((await ctx.anonymous().put(`/api/employees/${employeeId}/photo`).attach('file', PNG, 'a.png')).status).toBe(401);
    expect((await ctx.anonymous().get(`/api/employees/${employeeId}/photo`)).status).toBe(401);
    expect(filesOnDisk('photos')).toHaveLength(1); // lần tải lỗi không để lại tệp
  });

  it('hồ sơ chưa có ảnh → GET 404', async () => {
    const other = await admin.agent.post('/api/employees').send({
      staffCode: 'F2', fullName: 'Không Ảnh', gender: 'MALE', dateOfBirth: '1990-01-01',
      unitId: 1, departmentId: 1, employeeTypeId,
    });
    expect(other.status).toBe(201);
    expect((await user.agent.get(`/api/employees/${other.body.id}/photo`)).status).toBe(404);
  });
});

describe('US-09 tệp đính kèm', () => {
  it('PDF/DOC/DOCX/XLS/XLSX/JPG/PNG → 201 trả fileId; tải xuống đúng nội dung và tên gốc tiếng Việt', async () => {
    const cases: [Buffer, string][] = [
      [PDF, 'hop-dong.pdf'], [DOC, 'a.doc'], [ZIP, 'b.docx'], [DOC, 'c.xls'], [ZIP, 'd.xlsx'], [JPG, 'e.jpeg'], [PNG, 'F.PNG'],
    ];
    for (const [buf, name] of cases) {
      const res = await uploadFile(user.agent, buf, name);
      expect(res.status, name).toBe(201);
      expect(res.body).toMatchObject({ originalName: name, size: buf.length });
      expect(res.body.fileId).toBeTypeOf('number');
    }
    const vietnamese = 'Quyết định khen thưởng — Nguyễn Văn Ấn.pdf';
    const up = await uploadFile(user.agent, PDF, vietnamese);
    expect(up.status).toBe(201);
    expect(up.body.originalName).toBe(vietnamese);
    const down = await admin.agent.get(`/api/files/${up.body.fileId}`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(down.status).toBe(200);
    expect((down.body as Buffer).equals(PDF)).toBe(true);
    expect(down.headers['content-type']).toContain('application/pdf');
    const disposition = down.headers['content-disposition'] as string;
    expect(disposition).toContain('attachment');
    expect(decodeURIComponent(disposition.split("filename*=UTF-8''")[1])).toBe(vietnamese);
  });

  it('tệp lưu bằng tên UUID, ngoài DB không lộ đường dẫn', async () => {
    const res = await uploadFile(user.agent, PDF, '../../etc/passwd.pdf');
    expect(res.status).toBe(201);
    expect(res.body.originalName).toBe('passwd.pdf');
    const row = await getDb().selectFrom('files').select(['uuid', 'kind']).where('id', '=', res.body.fileId).executeTakeFirstOrThrow();
    expect(row.kind).toBe('ATTACHMENT');
    expect(fs.existsSync(path.join(ctx.config.uploadsDir, 'files', row.uuid))).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain(row.uuid);
  });

  it('sai loại, sai chữ ký, rỗng, quá 10 MB → 400; chưa đăng nhập → 401', async () => {
    expect((await uploadFile(user.agent, PDF, 'tool.exe')).status).toBe(400);
    expect((await uploadFile(user.agent, PDF, 'khong-duoi')).status).toBe(400);
    expect((await uploadFile(user.agent, PNG, 'gia.pdf')).status).toBe(400);
    expect((await uploadFile(user.agent, PDF, 'gia.docx')).status).toBe(400);
    expect((await uploadFile(user.agent, Buffer.alloc(0), 'rong.pdf')).status).toBe(400);
    const big = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]);
    const tooBig = await uploadFile(user.agent, big, 'to.pdf');
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.error.details.file).toContain('10 MB');
    expect((await user.agent.post('/api/files')).status).toBe(400);
    expect((await ctx.anonymous().post('/api/files').attach('file', PDF, 'a.pdf')).status).toBe(401);
  });

  it('GET: không có → 404, id sai → 400, chưa đăng nhập → 401', async () => {
    expect((await user.agent.get('/api/files/999999')).status).toBe(404);
    expect((await user.agent.get('/api/files/abc')).status).toBe(400);
    expect((await ctx.anonymous().get('/api/files/1')).status).toBe(401);
  });

  it('thiếu header CSRF → 403', async () => {
    const res = await user.agent.post('/api/files').set('X-Requested-With', 'khac').attach('file', PDF, 'a.pdf');
    expect(res.status).toBe(403);
  });
});

describe('job dọn tệp tạm', () => {
  it('xóa tệp mồ côi > 24 giờ; giữ tệp mới, tệp đã gắn bản ghi và ảnh', async () => {
    const orphan = (await uploadFile(user.agent, PDF, 'mo-coi.pdf')).body.fileId as number;
    const fresh = (await uploadFile(user.agent, PDF, 'moi.pdf')).body.fileId as number;
    const attached = (await uploadFile(user.agent, PDF, 'da-gan.pdf')).body.fileId as number;
    const old = new Date(Date.now() - ORPHAN_MAX_AGE_MS - 60_000).toISOString();
    await getDb().updateTable('files').set({ created_at: old }).where('id', 'in', [orphan, attached]).execute();
    await getDb().updateTable('files').set({ record_id: 1 }).where('id', '=', attached).execute();
    const orphanUuid = (await getDb().selectFrom('files').select('uuid').where('id', '=', orphan).executeTakeFirstOrThrow()).uuid;
    const photoCount = filesOnDisk('photos').length;

    const result = await cleanupTemporaryFiles(ctx.config);
    expect(result.orphanFiles).toBe(1);
    expect(await getDb().selectFrom('files').select('id').where('id', '=', orphan).executeTakeFirst()).toBeUndefined();
    expect(fs.existsSync(path.join(ctx.config.uploadsDir, 'files', orphanUuid))).toBe(false);
    for (const id of [fresh, attached]) {
      expect(await getDb().selectFrom('files').select('id').where('id', '=', id).executeTakeFirst()).toBeDefined();
    }
    expect(filesOnDisk('photos')).toHaveLength(photoCount);
  });

  it('xóa thư mục phiên nhập > 24 giờ, giữ thư mục mới', async () => {
    const oldDir = path.join(ctx.config.importsDir, 'cu');
    const newDir = path.join(ctx.config.importsDir, 'moi');
    fs.mkdirSync(oldDir, { recursive: true });
    fs.mkdirSync(newDir, { recursive: true });
    fs.writeFileSync(path.join(oldDir, 'source.xlsx'), 'x');
    const past = new Date(Date.now() - ORPHAN_MAX_AGE_MS - 60_000);
    fs.utimesSync(oldDir, past, past);
    const result = await cleanupTemporaryFiles(ctx.config);
    expect(result.importDirs).toBe(1);
    expect(fs.existsSync(oldDir)).toBe(false);
    expect(fs.existsSync(newDir)).toBe(true);
    expect((await cleanupTemporaryFiles(ctx.config, Date.now() + 2 * ORPHAN_MAX_AGE_MS)).importDirs).toBe(1);
  });
});
