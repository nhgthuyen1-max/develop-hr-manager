import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { backup } from '../src/lib/backup';
import { cleanupTemporaryFiles, MB, ORPHAN_MAX_AGE_MS } from '../src/lib/files';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let counter = 0;

const pdf = (text: string): Buffer => Buffer.from(`%PDF-1.4 ${text}`);
const libraryDir = (): string => path.join(ctx.config.uploadsDir, 'library');
const upload = (agent: typeof admin.agent, buf: Buffer, name: string) => agent.post('/api/library').attach('file', buf, name);
const binary = (r: NodeJS.ReadableStream, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  r.on('data', (c: Buffer) => chunks.push(c));
  r.on('end', () => cb(null, Buffer.concat(chunks)));
};
const newFile = async (name = 'qd.pdf'): Promise<number> => {
  counter += 1;
  return (await upload(user.agent, pdf(`mau ${counter}`), name)).body.id;
};
const deleteFile = async (id: number) => {
  const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'libraryFile', id });
  if (step1.status !== 200) return step1;
  return admin.agent.delete(`/api/library/${id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
};

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('QH-US4 tải lên', () => {
  it('PDF hợp lệ → 201, tệp nằm trong uploads/library với tên UUID, audit CREATE', async () => {
    const res = await upload(user.agent, pdf('a'), 'Quyết định 01.pdf');
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(Number), duplicate: false });
    const row = await getDb().selectFrom('library_files').selectAll().where('id', '=', res.body.id).executeTakeFirstOrThrow();
    expect(row.original_name).toBe('Quyết định 01.pdf');
    expect(row.mime).toBe('application/pdf');
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(fs.existsSync(path.join(libraryDir(), row.uuid))).toBe(true);
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'libraryFile').where('entity_id', '=', res.body.id).executeTakeFirstOrThrow();
    expect(log.action).toBe('CREATE');
  });

  it('cùng nội dung → 200 duplicate, trả id cũ, không ghi thêm tệp', async () => {
    const first = await upload(user.agent, pdf('trung'), 'a.pdf');
    const before = fs.readdirSync(libraryDir()).length;
    const second = await upload(admin.agent, pdf('trung'), 'ten-khac.pdf');
    expect(second.status).toBe(200);
    expect(second.body).toEqual({ id: first.body.id, duplicate: true });
    expect(fs.readdirSync(libraryDir()).length).toBe(before);
  });

  it('tên chứa đường dẫn → chỉ giữ x.pdf; tệp vẫn trong thư mục library', async () => {
    const before = new Set(fs.readdirSync(libraryDir()));
    const res = await upload(user.agent, pdf('traversal'), '..\\..\\x.pdf');
    expect(res.status).toBe(201);
    const row = await getDb().selectFrom('library_files').select(['original_name', 'uuid']).where('id', '=', res.body.id).executeTakeFirstOrThrow();
    expect(row.original_name).toBe('x.pdf');
    const added = fs.readdirSync(libraryDir()).filter((n) => !before.has(n));
    expect(added).toEqual([row.uuid]);
    const res2 = await upload(user.agent, pdf('traversal2'), '../../etc/y.pdf');
    expect(res2.status).toBe(201);
    expect((await user.agent.get('/api/library?q=y.pdf')).body.data[0].originalName).toBe('y.pdf');
  });

  it('sai đuôi, sai chữ ký, rỗng, > 10 MB, thiếu tệp → 400', async () => {
    expect((await upload(user.agent, pdf('x'), 'a.exe')).status).toBe(400);
    expect((await upload(user.agent, Buffer.from('khong phai pdf'), 'a.pdf')).status).toBe(400);
    expect((await upload(user.agent, Buffer.alloc(0), 'a.pdf')).status).toBe(400);
    const big = Buffer.concat([pdf('big'), Buffer.alloc(10 * MB)]);
    expect((await upload(user.agent, big, 'big.pdf')).status).toBe(400);
    expect((await user.agent.post('/api/library')).status).toBe(400);
  });

  it('chưa đăng nhập → 401', async () => {
    expect((await ctx.anonymous().post('/api/library').attach('file', pdf('z'), 'z.pdf')).status).toBe(401);
    expect((await ctx.anonymous().get('/api/library')).status).toBe(401);
  });
});

describe('QH-US4 tìm, phân trang, tải xuống', () => {
  it('tìm không dấu; phân trang giới hạn 100', async () => {
    const id = (await upload(user.agent, pdf('tim'), 'Quyết định bổ nhiệm Đặng.pdf')).body.id;
    const found = await user.agent.get('/api/library').query({ q: 'quyet dinh bo nhiem dang' });
    expect(found.status).toBe(200);
    expect(found.body.data.map((i: { id: number }) => i.id)).toEqual([id]);
    expect(found.body.total).toBe(1);
    expect((await user.agent.get('/api/library').query({ q: '%' })).body.total).toBe(0); // % không phải ký tự đại diện
    const big = await user.agent.get('/api/library?pageSize=500');
    expect(big.body.pageSize).toBe(100);
    const paged = await user.agent.get('/api/library?page=1&pageSize=1');
    expect(paged.body.data).toHaveLength(1);
    expect(paged.body.total).toBeGreaterThan(1);
  });

  it('tải xuống đúng nội dung, tên tiếng Việt; 404 khi không có/id sai', async () => {
    const content = pdf('noi dung that');
    const id = (await upload(user.agent, content, 'Biên bản.pdf')).body.id;
    const res = await user.agent.get(`/api/library/${id}/download`).buffer(true).parse(binary);
    expect(res.status).toBe(200);
    expect((res.body as Buffer).equals(content)).toBe(true);
    expect(decodeURIComponent(res.headers['content-disposition'])).toContain('Biên bản.pdf');
    expect((await user.agent.get('/api/library/999999/download')).status).toBe(404);
    expect((await user.agent.get('/api/library/abc/download')).status).toBe(400);
    expect((await ctx.anonymous().get(`/api/library/${id}/download`)).status).toBe(401);
  });

  it('tệp mất trên đĩa → 404', async () => {
    const id = await newFile();
    const row = await getDb().selectFrom('library_files').select('uuid').where('id', '=', id).executeTakeFirstOrThrow();
    fs.rmSync(path.join(libraryDir(), row.uuid));
    expect((await user.agent.get(`/api/library/${id}/download`)).status).toBe(404);
  });
});

describe('QH-US4 đổi tên (ADMIN)', () => {
  it('đổi tên hiển thị → tìm theo tên mới, tải về dùng tên mới; version cũ → 409; USER → 403', async () => {
    const id = await newFile('goc.pdf');
    expect((await user.agent.patch(`/api/library/${id}`).send({ displayName: 'x', version: 1 })).status).toBe(403);
    const res = await admin.agent.patch(`/api/library/${id}`).send({ displayName: 'Quy hoạch nhiệm kỳ', version: 1 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, name: 'Quy hoạch nhiệm kỳ', displayName: 'Quy hoạch nhiệm kỳ', originalName: 'goc.pdf', version: 2 });
    expect((await user.agent.get('/api/library?q=nhiem ky')).body.data.map((i: { id: number }) => i.id)).toContain(id);
    const dl = await user.agent.get(`/api/library/${id}/download`);
    expect(decodeURIComponent(dl.headers['content-disposition'])).toContain('Quy hoạch nhiệm kỳ.pdf');
    expect((await admin.agent.patch(`/api/library/${id}`).send({ displayName: 'b', version: 1 })).status).toBe(409);
    expect((await admin.agent.patch(`/api/library/${id}`).send({ displayName: 'b' })).status).toBe(400);
    const reset = await admin.agent.patch(`/api/library/${id}`).send({ displayName: null, version: 2 });
    expect(reset.body).toMatchObject({ name: 'goc.pdf', displayName: null });
    expect((await admin.agent.patch('/api/library/999999').send({ displayName: 'b', version: 1 })).status).toBe(404);
  });
});

describe('QH-US4 xóa 2 bước', () => {
  const makeEntry = async (libraryFileId: number): Promise<number> => {
    const db = getDb();
    counter += 1;
    const unit = await db.insertInto('units').values({ code: `DVL${counter}`, name: 'DV' }).returning('id').executeTakeFirstOrThrow();
    const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: `KL${counter}`, name: 'K' }).returning('id').executeTakeFirstOrThrow();
    const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: `VCL${counter}`, name: 'VC' }).returning('id').executeTakeFirstOrThrow();
    const pos = await db.insertInto('lookup_items').values({ type: 'POSITION', code: `CVL${counter}`, name: 'CV', rank_level: 1 }).returning('id').executeTakeFirstOrThrow();
    const emp = await db.insertInto('employees').values({
      staff_code: `L${counter}`, full_name: 'Nguyễn A', gender: 'MALE', date_of_birth: '1990-01-01',
      unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
    } as never).returning('id').executeTakeFirstOrThrow();
    const entry = await db.insertInto('planning_entries').values({
      employee_id: emp.id, slot: 1, position_id: pos.id, department_id: dept.id,
      term_start_year: 2025, term_end_year: 2030, library_file_id: libraryFileId,
    }).returning('id').executeTakeFirstOrThrow();
    return entry.id;
  };

  it('USER → 403', async () => {
    const id = await newFile();
    expect((await user.agent.post('/api/delete-requests').send({ entity: 'libraryFile', id })).status).toBe(403);
    expect((await user.agent.delete(`/api/library/${id}`).send({ confirmToken: 'x', confirmText: 'x' })).status).toBe(403);
  });

  it('đang được mục quy hoạch dùng → 409 ở cả hai bước, tệp còn nguyên', async () => {
    const id = await newFile();
    await makeEntry(id);
    const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'libraryFile', id });
    expect(step1.status).toBe(200);
    expect(step1.body.impact).toContain('1 mục quy hoạch');
    const res = await admin.agent.delete(`/api/library/${id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
    expect(res.status).toBe(409);
    expect((await user.agent.get(`/api/library/${id}/download`)).status).toBe(200);
  });

  it('không dùng → xóa mềm (ẩn khỏi danh sách, tệp vật lý còn), khôi phục được; mục quy hoạch đã xóa không chặn', async () => {
    const id = await newFile();
    const entryId = await makeEntry(id);
    await getDb().updateTable('planning_entries').set({ deleted_at: new Date().toISOString() }).where('id', '=', entryId).execute();
    const res = await deleteFile(id);
    expect(res.status).toBe(200);
    const row = await getDb().selectFrom('library_files').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
    expect(row.deleted_at).not.toBeNull();
    expect(fs.existsSync(path.join(libraryDir(), row.uuid))).toBe(true);
    expect((await user.agent.get(`/api/library/${id}/download`)).status).toBe(404);
    expect((await admin.agent.get('/api/trash?entity=libraryFile')).body.data.some((i: { id: number }) => i.id === id)).toBe(true);
    const restore = await admin.agent.post(`/api/trash/libraryFile/${id}/restore`);
    expect(restore.status).toBe(200);
    expect((await user.agent.get(`/api/library/${id}/download`)).status).toBe(200);
  });

  it('sau khi xóa, tải lại cùng nội dung → tệp mới (201); khôi phục tệp cũ → 409', async () => {
    const content = pdf('xoa roi tai lai');
    const oldId = (await upload(user.agent, content, 'cu.pdf')).body.id;
    expect((await deleteFile(oldId)).status).toBe(200);
    const again = await upload(user.agent, content, 'moi.pdf');
    expect(again.status).toBe(201);
    expect(again.body.id).not.toBe(oldId);
    expect((await admin.agent.post(`/api/trash/libraryFile/${oldId}/restore`)).status).toBe(409);
  });
});

describe('QH-US4 job dọn và sao lưu', () => {
  it('job dọn 24 giờ không xóa tệp thư viện', async () => {
    const id = await newFile();
    const row = await getDb().selectFrom('library_files').select('uuid').where('id', '=', id).executeTakeFirstOrThrow();
    await cleanupTemporaryFiles(ctx.config, Date.now() + 3 * ORPHAN_MAX_AGE_MS);
    expect(fs.existsSync(path.join(libraryDir(), row.uuid))).toBe(true);
    expect((await getDb().selectFrom('library_files').select('id').where('id', '=', id).executeTakeFirst())?.id).toBe(id);
  });

  it('sao lưu chép cả uploads/library', async () => {
    const id = await newFile();
    const row = await getDb().selectFrom('library_files').select('uuid').where('id', '=', id).executeTakeFirstOrThrow();
    await backup(ctx.config, { kind: 'MANUAL' });
    expect(fs.existsSync(path.join(ctx.config.backupsDir, 'uploads', 'library', row.uuid))).toBe(true);
  });
});
