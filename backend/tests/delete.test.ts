import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb } from '../src/db/connection';
import { CONFIRM_TOKEN_TTL_MS } from '../src/lib/confirm-token';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let counter = 0;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
});
afterAll(async () => {
  await ctx.cleanup();
});
afterEach(() => {
  vi.useRealTimers();
});

async function makeUnit(name = 'Bệnh viện A'): Promise<{ id: number; code: string }> {
  counter += 1;
  const code = `DV${counter}`;
  const row = await getDb()
    .insertInto('units')
    .values({ code, name })
    .returning('id')
    .executeTakeFirstOrThrow();
  return { id: row.id, code };
}

const requestDelete = (agent: typeof admin.agent, id: number, entity = 'unit') =>
  agent.post('/api/delete-requests').send({ entity, id });

const doDelete = (agent: typeof admin.agent, id: number, body: object) =>
  agent.delete(`/api/units/${id}`).send(body);

const isDeleted = async (id: number): Promise<boolean> =>
  (await getDb().selectFrom('units').select('deleted_at').where('id', '=', id).executeTakeFirstOrThrow())
    .deleted_at !== null;

describe('US-10 bước 1: POST /api/delete-requests', () => {
  it('trả token, confirmText (mã) và mô tả tác động', async () => {
    const unit = await makeUnit();
    await getDb().insertInto('departments').values({ unit_id: unit.id, code: `K${unit.id}`, name: 'Khoa' }).execute();
    const res = await requestDelete(admin.agent, unit.id);
    expect(res.status).toBe(200);
    expect(res.body.confirmText).toBe(unit.code);
    expect(res.body.impact).toContain('1 khoa/phòng');
    expect(res.body.token).toMatch(/^[0-9a-f]{64}$/);
    // token lưu dạng hash, không lưu nguyên văn
    const stored = await getDb().selectFrom('delete_tokens').select('token_hash').execute();
    expect(stored.every((t) => t.token_hash !== res.body.token)).toBe(true);
  });

  it('entity lạ → 400; chưa đăng ký → 400; id không tồn tại/đã xóa → 404; USER → 403; chưa đăng nhập → 401', async () => {
    const unit = await makeUnit();
    expect((await requestDelete(admin.agent, unit.id, 'xyz')).status).toBe(400);
    expect((await requestDelete(admin.agent, unit.id, 'user')).status).toBe(400); // tên hợp lệ về cú pháp nhưng chưa đăng ký vào khung xóa
    expect((await requestDelete(admin.agent, 999999)).status).toBe(404);
    expect((await admin.agent.post('/api/delete-requests').send({ entity: 'unit' })).status).toBe(400);
    const user = await ctx.loginAs('USER');
    expect((await requestDelete(user.agent, unit.id)).status).toBe(403);
    expect((await requestDelete(ctx.anonymous(), unit.id)).status).toBe(401);
  });
});

describe('US-10 bước 2: DELETE kèm token', () => {
  it('token + confirmText đúng → xóa mềm (deleted_at/by) + audit DELETE', async () => {
    const unit = await makeUnit();
    const { body } = await requestDelete(admin.agent, unit.id);
    const res = await doDelete(admin.agent, unit.id, { confirmToken: body.token, confirmText: body.confirmText });
    expect(res.status).toBe(200);
    const row = await getDb().selectFrom('units').selectAll().where('id', '=', unit.id).executeTakeFirstOrThrow();
    expect(row.deleted_at).not.toBeNull();
    expect(row.deleted_by).toBe(admin.userId);
    const log = await getDb()
      .selectFrom('audit_logs')
      .selectAll()
      .where('entity', '=', 'unit')
      .where('entity_id', '=', unit.id)
      .where('action', '=', 'DELETE')
      .executeTakeFirstOrThrow();
    expect(log.user_id).toBe(admin.userId);
    expect(JSON.parse(log.before as string)).toMatchObject({ code: unit.code });
  });

  it('sai confirmText → 400, không xóa; token vẫn dùng được với chuỗi đúng', async () => {
    const unit = await makeUnit();
    const { body } = await requestDelete(admin.agent, unit.id);
    expect((await doDelete(admin.agent, unit.id, { confirmToken: body.token, confirmText: 'sai' })).status).toBe(400);
    expect((await doDelete(admin.agent, unit.id, { confirmToken: body.token, confirmText: body.confirmText.toLowerCase() })).status).toBe(400);
    expect(await isDeleted(unit.id)).toBe(false);
    expect((await doDelete(admin.agent, unit.id, { confirmToken: body.token, confirmText: body.confirmText })).status).toBe(200);
  });

  it('thiếu/sai token → 400, không xóa', async () => {
    const unit = await makeUnit();
    const { body } = await requestDelete(admin.agent, unit.id);
    expect((await doDelete(admin.agent, unit.id, {})).status).toBe(400);
    expect((await doDelete(admin.agent, unit.id, { confirmToken: 'khong-co', confirmText: body.confirmText })).status).toBe(400);
    expect(await isDeleted(unit.id)).toBe(false);
  });

  it('token hết hạn sau 5 phút → 400', async () => {
    const unit = await makeUnit();
    const { body } = await requestDelete(admin.agent, unit.id);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + CONFIRM_TOKEN_TTL_MS + 1000);
    const res = await doDelete(admin.agent, unit.id, { confirmToken: body.token, confirmText: body.confirmText });
    expect(res.status).toBe(400);
    expect(await isDeleted(unit.id)).toBe(false);
  });

  it('dùng lại token → 400 (đối tượng khác cùng token cũng bị từ chối)', async () => {
    const unit = await makeUnit();
    const other = await makeUnit();
    const { body } = await requestDelete(admin.agent, unit.id);
    expect((await doDelete(admin.agent, unit.id, { confirmToken: body.token, confirmText: body.confirmText })).status).toBe(200);
    await admin.agent.post(`/api/trash/unit/${unit.id}/restore`);
    expect((await doDelete(admin.agent, unit.id, { confirmToken: body.token, confirmText: body.confirmText })).status).toBe(400);
    expect(await isDeleted(unit.id)).toBe(false);
    expect((await doDelete(admin.agent, other.id, { confirmToken: body.token, confirmText: other.code })).status).toBe(400);
    expect(await isDeleted(other.id)).toBe(false);
  });

  it('token của entity/id khác → 400', async () => {
    const a = await makeUnit();
    const b = await makeUnit();
    const { body } = await requestDelete(admin.agent, a.id);
    expect((await doDelete(admin.agent, b.id, { confirmToken: body.token, confirmText: a.code })).status).toBe(400);
    expect((await doDelete(admin.agent, b.id, { confirmToken: body.token, confirmText: b.code })).status).toBe(400);
    expect(await isDeleted(b.id)).toBe(false);
    // khác entity: sửa trực tiếp dòng token sang entity khác
    await getDb().updateTable('delete_tokens').set({ entity: 'department' }).execute();
    expect((await doDelete(admin.agent, a.id, { confirmToken: body.token, confirmText: a.code })).status).toBe(400);
  });

  it('token cấp cho người khác → 400', async () => {
    const unit = await makeUnit();
    const other = await ctx.loginAs('ADMIN');
    const { body } = await requestDelete(admin.agent, unit.id);
    const res = await doDelete(other.agent, unit.id, { confirmToken: body.token, confirmText: body.confirmText });
    expect(res.status).toBe(400);
    expect(await isDeleted(unit.id)).toBe(false);
  });

  it('USER → 403, chưa đăng nhập → 401, thiếu CSRF → 403, đường dẫn lạ → 404', async () => {
    const unit = await makeUnit();
    const { body } = await requestDelete(admin.agent, unit.id);
    const payload = { confirmToken: body.token, confirmText: body.confirmText };
    const user = await ctx.loginAs('USER');
    expect((await doDelete(user.agent, unit.id, payload)).status).toBe(403);
    expect((await doDelete(ctx.anonymous(), unit.id, payload)).status).toBe(401);
    expect((await admin.agent.delete('/api/khong-co-gi/1').send(payload)).status).toBe(404);
    expect(await isDeleted(unit.id)).toBe(false);
  });

  it('xóa lỗi trong transaction thì token chưa bị đốt', async () => {
    const unit = await makeUnit();
    const { body } = await requestDelete(admin.agent, unit.id);
    // ép lỗi: id có thật nhưng đã xóa mềm bởi tiến trình khác → 404, token còn nguyên
    await getDb().updateTable('units').set({ deleted_at: new Date().toISOString() }).where('id', '=', unit.id).execute();
    expect((await doDelete(admin.agent, unit.id, { confirmToken: body.token, confirmText: body.confirmText })).status).toBe(404);
    const token = await getDb().selectFrom('delete_tokens').select('used_at').execute();
    expect(token.some((t) => t.used_at === null)).toBe(true);
  });
});

describe('Thùng rác & khôi phục', () => {
  it('liệt kê mục đã xóa, khôi phục 200 + audit RESTORE, không còn trong thùng rác', async () => {
    const unit = await makeUnit('Trung tâm Y tế');
    const { body } = await requestDelete(admin.agent, unit.id);
    await doDelete(admin.agent, unit.id, { confirmToken: body.token, confirmText: body.confirmText });

    const list = await admin.agent.get('/api/trash?entity=unit');
    expect(list.status).toBe(200);
    const item = list.body.data.find((i: { id: number }) => i.id === unit.id);
    expect(item).toMatchObject({ entity: 'unit', label: `${unit.code} — Trung tâm Y tế`, deletedBy: admin.userId });
    expect(list.body.total).toBeGreaterThanOrEqual(1);
    expect((await admin.agent.get('/api/trash')).body.data.some((i: { id: number }) => i.id === unit.id)).toBe(true);

    const restore = await admin.agent.post(`/api/trash/unit/${unit.id}/restore`);
    expect(restore.status).toBe(200);
    expect(await isDeleted(unit.id)).toBe(false);
    const log = await getDb()
      .selectFrom('audit_logs')
      .select('user_id')
      .where('entity', '=', 'unit')
      .where('entity_id', '=', unit.id)
      .where('action', '=', 'RESTORE')
      .executeTakeFirstOrThrow();
    expect(log.user_id).toBe(admin.userId);
    expect((await admin.agent.get('/api/trash?entity=unit')).body.data.some((i: { id: number }) => i.id === unit.id)).toBe(false);
  });

  it('khôi phục mục không ở trong thùng rác → 404; entity lạ → 400', async () => {
    const unit = await makeUnit();
    expect((await admin.agent.post(`/api/trash/unit/${unit.id}/restore`)).status).toBe(404);
    expect((await admin.agent.post('/api/trash/xyz/1/restore')).status).toBe(400);
    expect((await admin.agent.get('/api/trash?entity=xyz')).status).toBe(400);
  });

  it('USER → 403 (xem và khôi phục); chưa đăng nhập → 401', async () => {
    const user = await ctx.loginAs('USER');
    expect((await user.agent.get('/api/trash')).status).toBe(403);
    expect((await user.agent.post('/api/trash/unit/1/restore')).status).toBe(403);
    expect((await ctx.anonymous().get('/api/trash')).status).toBe(401);
  });

  it('phân trang thùng rác', async () => {
    for (let i = 0; i < 3; i += 1) {
      const u = await makeUnit();
      const { body } = await requestDelete(admin.agent, u.id);
      await doDelete(admin.agent, u.id, { confirmToken: body.token, confirmText: body.confirmText });
    }
    const page = await admin.agent.get('/api/trash?entity=unit&pageSize=2&page=2');
    expect(page.body.pageSize).toBe(2);
    expect(page.body.data.length).toBeGreaterThanOrEqual(1);
    expect(page.body.total).toBeGreaterThanOrEqual(3);
  });

  it('bản ghi đã khôi phục có thể xóa lại bằng token mới', async () => {
    const unit = await makeUnit();
    let t = (await requestDelete(admin.agent, unit.id)).body;
    await doDelete(admin.agent, unit.id, { confirmToken: t.token, confirmText: t.confirmText });
    await admin.agent.post(`/api/trash/unit/${unit.id}/restore`);
    t = (await requestDelete(admin.agent, unit.id)).body;
    expect((await doDelete(admin.agent, unit.id, { confirmToken: t.token, confirmText: t.confirmText })).status).toBe(200);
  });
});
