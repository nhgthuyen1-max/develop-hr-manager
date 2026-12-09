import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';
import { liveRecords, setupTrainingWorld, TrainingWorld } from './training-helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let w: TrainingWorld;

const course = async (over: Record<string, unknown> = {}) => {
  const res = await user.agent.post('/api/training-courses').send({
    employeeId: w.employeeA, typeItemId: w.type.CHUYEN_MON, className: 'Cao học QLBV', schoolName: 'ĐH Y',
    linkData: { loai_bang: w.item.THS, chuyen_nganh: 'QLBV' }, ...over,
  });
  expect(res.status, res.text).toBe(201);
  return res.body as { id: number; employeeId: number; linkedRecord: { id: number } | null };
};
const step1 = (entity: string, id: number, agent = admin.agent) => agent.post('/api/delete-requests').send({ entity, id });
async function softDelete(entity: string, route: string, id: number, text?: string) {
  const s = await step1(entity, id);
  expect(s.status, s.text).toBe(200);
  return admin.agent.delete(`/api/${route}/${id}`).send({ confirmToken: s.body.token, confirmText: text ?? s.body.confirmText });
}
async function purge(entity: string, id: number) {
  const s = await admin.agent.post(`/api/trash/${entity}/${id}/purge-request`).send({});
  expect(s.status, s.text).toBe(200);
  return admin.agent.delete(`/api/trash/${entity}/${id}`).send({ confirmToken: s.body.token, confirmText: s.body.confirmText });
}
const deletedAt = async (table: 'training_courses' | 'function_records', id: number) =>
  (await getDb().selectFrom(table).select('deleted_at').where('id', '=', id).executeTakeFirst())?.deleted_at;
const auditActions = async (entity: string, id: number) =>
  (await getDb().selectFrom('audit_logs').select('action').where('entity', '=', entity).where('entity_id', '=', id).orderBy('id').execute()).map((r) => r.action);

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  w = await setupTrainingWorld(admin);
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('DT-US9: xóa lớp đào tạo 2 bước', () => {
  it('USER 403 ở cả 2 bước; xác nhận sai → 400; lớp không tồn tại → 404', async () => {
    const c = await course();
    expect((await step1('trainingCourse', c.id, user.agent)).status).toBe(403);
    const s = await step1('trainingCourse', c.id);
    expect(s.body.confirmText).toBe('XOA');
    expect(s.body.impact).toContain('Cao học QLBV');
    expect((await user.agent.delete(`/api/training-courses/${c.id}`).send({ confirmToken: s.body.token, confirmText: 'XOA' })).status).toBe(403);
    expect((await admin.agent.delete(`/api/training-courses/${c.id}`).send({ confirmToken: s.body.token, confirmText: 'sai' })).status).toBe(400);
    expect(await deletedAt('training_courses', c.id)).toBeNull();
    expect((await step1('trainingCourse', 999999)).status).toBe(404);
  });

  it('xóa mềm lớp kèm bản ghi liên kết (audit cả hai); lớp biến khỏi API; Thùng rác có nhãn "Đào tạo: <Mã> — <Tên lớp>"', async () => {
    const c = await course({ className: 'Lớp để xóa' });
    const rec = c.linkedRecord!.id;
    const res = await softDelete('trainingCourse', 'training-courses', c.id);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toEqual({ id: c.id, deleted: true });
    expect(await deletedAt('training_courses', c.id)).not.toBeNull();
    expect(await deletedAt('function_records', rec)).not.toBeNull();
    expect(await auditActions('trainingCourse', c.id)).toEqual(['CREATE', 'DELETE']);
    expect(await auditActions('record', rec)).toEqual(['CREATE', 'DELETE']);
    expect((await user.agent.get(`/api/training-courses/${c.id}`)).status).toBe(404);
    const trash = await admin.agent.get('/api/trash?entity=trainingCourse');
    expect(trash.body.data.find((i: { id: number }) => i.id === c.id).label).toBe('Đào tạo: T001 — Lớp để xóa');
    expect((await admin.agent.get(`/api/employees/${w.employeeA}/training-courses`)).body.data.some((x: { id: number }) => x.id === c.id)).toBe(false);
  });

  it('lớp không liên kết (loại khác) xóa được, không có bản ghi nào bị đụng', async () => {
    const c = await course({ typeItemId: w.type.CHUNG_CHI_KHAC, linkData: {}, className: 'Tiếng Anh' });
    expect((await softDelete('trainingCourse', 'training-courses', c.id)).status).toBe(200);
  });
});

describe('DT-US9: khôi phục', () => {
  it('khôi phục lớp → khôi phục cả bản ghi liên kết (audit RESTORE), lớp vẫn LINKED', async () => {
    const c = await course({ className: 'Lớp khôi phục' });
    const rec = c.linkedRecord!.id;
    await softDelete('trainingCourse', 'training-courses', c.id);
    expect((await user.agent.post(`/api/trash/trainingCourse/${c.id}/restore`)).status).toBe(403);
    const res = await admin.agent.post(`/api/trash/trainingCourse/${c.id}/restore`);
    expect(res.status, res.text).toBe(200);
    expect(await deletedAt('training_courses', c.id)).toBeNull();
    expect(await deletedAt('function_records', rec)).toBeNull();
    expect(await auditActions('record', rec)).toEqual(['CREATE', 'DELETE', 'RESTORE']);
    const view = await user.agent.get(`/api/training-courses/${c.id}`);
    expect(view.body).toMatchObject({ linkStatus: 'LINKED', linkedRecord: { id: rec } });
  });

  it('bản ghi liên kết đã xóa theo lớp không khôi phục riêng được (409), phải khôi phục lớp', async () => {
    const c = await course({ className: 'Lớp riêng' });
    await softDelete('trainingCourse', 'training-courses', c.id);
    const res = await admin.agent.post(`/api/trash/record/${c.linkedRecord!.id}/restore`);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('khôi phục lớp đào tạo');
  });

  it('chức năng đích đã xóa → khôi phục lớp 409 "Hãy khôi phục chức năng"; khôi phục chức năng rồi lớp khôi phục được', async () => {
    const fn = (await admin.agent.post('/api/functions').send({ name: 'Chức năng tạm' })).body.id as number;
    // Lớp trỏ vào bản ghi của chức năng đã xóa: dựng trực tiếp (chức năng đích thật không xóa được khi là nguồn tiêu chí).
    const db = getDb();
    const rec = await db.insertInto('function_records').values({ function_id: fn, employee_id: w.employeeB, data: '{}', deleted_at: '2026-01-01T00:00:00.000Z' }).returning('id').executeTakeFirstOrThrow();
    const row = await db.insertInto('training_courses').values({
      employee_id: w.employeeB, type_item_id: w.type.CHUYEN_MON, class_name: 'Lớp mồ côi', search_text: 'lop mo coi', link_status: 'LINKED',
      linked_record_id: rec.id, deleted_at: '2026-01-01T00:00:00.000Z',
    }).returning('id').executeTakeFirstOrThrow();
    expect((await softDelete('function', 'functions', fn)).status).toBe(200);
    const blocked = await admin.agent.post(`/api/trash/trainingCourse/${row.id}/restore`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toContain('khôi phục chức năng');
    expect(await deletedAt('training_courses', row.id)).not.toBeNull();
    expect((await admin.agent.post(`/api/trash/function/${fn}/restore`)).status).toBe(200);
    expect((await admin.agent.post(`/api/trash/trainingCourse/${row.id}/restore`)).status).toBe(200);
    expect(await deletedAt('function_records', rec.id)).toBeNull();
  });
});

describe('DT-US9: xóa vĩnh viễn', () => {
  it('xóa vĩnh viễn lớp → xóa cứng lớp và bản ghi liên kết (kèm giá trị lọc, tệp)', async () => {
    const c = await course({ className: 'Lớp purge' });
    const rec = c.linkedRecord!.id;
    await softDelete('trainingCourse', 'training-courses', c.id);
    const res = await purge('trainingCourse', c.id);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toEqual({ id: c.id, purged: true });
    expect(await getDb().selectFrom('training_courses').select('id').where('id', '=', c.id).executeTakeFirst()).toBeUndefined();
    expect(await getDb().selectFrom('function_records').select('id').where('id', '=', rec).executeTakeFirst()).toBeUndefined();
    expect(await auditActions('trainingCourse', c.id)).toContain('PURGE');
  });

  it('xóa vĩnh viễn nhân sự → xóa cứng lớp của người đó, lớp người khác còn', async () => {
    const mine = await course({ employeeId: w.employeeB, className: 'Của B' });
    const other = await course({ employeeId: w.employeeA, className: 'Của A' });
    expect((await softDelete('employee', 'employees', w.employeeB, 'T002')).status).toBe(200);
    const preview = await admin.agent.post(`/api/trash/employee/${w.employeeB}/purge-request`).send({});
    expect(preview.body.impact).toContain('lớp đào tạo');
    const res = await purge('employee', w.employeeB);
    expect(res.status, res.text).toBe(200);
    const db = getDb();
    expect(await db.selectFrom('training_courses').select('id').where('id', '=', mine.id).executeTakeFirst()).toBeUndefined();
    expect(await db.selectFrom('training_courses').select('id').where('id', '=', other.id).executeTakeFirst()).toBeDefined();
    expect(await liveRecords(w.employeeB, w.proFn)).toEqual([]);
  });
});
