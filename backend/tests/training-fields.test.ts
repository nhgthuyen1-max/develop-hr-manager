import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { releaseImport, tryAcquireImport } from '../src/lib/write-gate';
import { createTestContext, TestContext } from './helpers';
import { liveRecords, setupTrainingWorld, TrainingWorld } from './training-helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let w: TrainingWorld;

const base = (over: Record<string, unknown> = {}) => ({
  employeeId: w.employeeA, typeItemId: w.type.CHUNG_CHI_KHAC, className: 'Bồi dưỡng nước ngoài', startDate: '2026-03-01', ...over,
});
const errors = (res: { body: { error: { details?: Record<string, string> } } }) => res.body.error.details ?? {};
const courseCount = async () => Number((await getDb().selectFrom('training_courses').select((eb) => eb.fn.countAll().as('n')).executeTakeFirstOrThrow()).n);

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  w = await setupTrainingWorld(admin);
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('EX-US1 trường mới của lớp', () => {
  it('201 trả lại đủ scope, foreignContent, costOther, note; GET và audit CREATE có các khóa đó', async () => {
    const res = await user.agent.post('/api/training-courses').send(base({
      scope: 'FOREIGN', foreignContent: 'PHUONG_PHAP_GIANG_DAY', costOther: 12000000, note: '  Học tại Nhật  ',
    }));
    expect(res.status, res.text).toBe(201);
    expect(res.body).toMatchObject({ scope: 'FOREIGN', foreignContent: 'PHUONG_PHAP_GIANG_DAY', costOther: 12000000, note: 'Học tại Nhật', version: 1 });
    expect((await admin.agent.get(`/api/training-courses/${res.body.id}`)).body).toEqual(res.body);
    const log = await getDb().selectFrom('audit_logs').select('after').where('entity', '=', 'trainingCourse').where('action', '=', 'CREATE').where('entity_id', '=', res.body.id).executeTakeFirstOrThrow();
    expect(JSON.parse(log.after as string)).toMatchObject({ scope: 'FOREIGN', foreignContent: 'PHUONG_PHAP_GIANG_DAY', costOther: 12000000, note: 'Học tại Nhật' });
  });

  it('không gửi các trường mới → trả null (lớp cũ không đổi hành vi)', async () => {
    const res = await user.agent.post('/api/training-courses').send(base());
    expect(res.status, res.text).toBe(201);
    expect(res.body).toMatchObject({ scope: null, foreignContent: null, costOther: null, note: null });
  });

  it('400 theo khóa: scope, foreignContent, costOther, note', async () => {
    const post = (over: object) => user.agent.post('/api/training-courses').send(base(over));
    expect(Object.keys(errors(await post({ scope: 'ABROAD' })))).toEqual(['scope']);
    expect(Object.keys(errors(await post({ scope: 'FOREIGN', foreignContent: 'XYZ' })))).toEqual(['foreignContent']);
    const wrongScope = await post({ scope: 'DOMESTIC', foreignContent: 'NGOAI_NGU' });
    expect(wrongScope.status).toBe(400);
    expect(errors(wrongScope)).toEqual({ foreignContent: 'Chỉ nhập khi học ở nước ngoài' });
    expect((await post({ foreignContent: 'NGOAI_NGU' })).status).toBe(400);
    for (const costOther of [-1, 1.5, 1_000_000_000_001, '5']) {
      expect(Object.keys(errors(await post({ costOther }))), String(costOther)).toEqual(['costOther']);
    }
    expect((await post({ costOther: 1_000_000_000_000 })).status).toBe(201);
    expect(Object.keys(errors(await post({ note: 'x'.repeat(1001) })))).toEqual(['note']);
    expect((await post({ note: 'x'.repeat(1000) })).status).toBe(201);
  });

  it('PATCH: đổi/xóa trường mới; gửi lại giá trị cũ → 200 không tăng version; bỏ scope khi còn nội dung → 400', async () => {
    const c = (await user.agent.post('/api/training-courses').send(base({ scope: 'FOREIGN', foreignContent: 'NGOAI_NGU', costOther: 100, note: 'a' }))).body;
    const same = await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 1, scope: 'FOREIGN', foreignContent: 'NGOAI_NGU', costOther: 100, note: 'a' });
    expect(same.status, same.text).toBe(200);
    expect(same.body.version).toBe(1);

    const bad = await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 1, scope: 'DOMESTIC' });
    expect(bad.status).toBe(400);
    expect(Object.keys(errors(bad))).toEqual(['foreignContent']);

    const changed = await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 1, scope: 'DOMESTIC', foreignContent: null, costOther: null, note: '' });
    expect(changed.status, changed.text).toBe(200);
    expect(changed.body).toMatchObject({ scope: 'DOMESTIC', foreignContent: null, costOther: null, note: null, version: 2 });
    const log = await getDb().selectFrom('audit_logs').select(['before', 'after']).where('entity', '=', 'trainingCourse').where('action', '=', 'UPDATE').where('entity_id', '=', c.id).executeTakeFirstOrThrow();
    expect(JSON.parse(log.before as string)).toMatchObject({ scope: 'FOREIGN', foreignContent: 'NGOAI_NGU', costOther: 100, note: 'a' });
  });

  it('search_text có ghi chú: tra theo từ trong ghi chú tìm ra lớp', async () => {
    const c = (await user.agent.post('/api/training-courses').send(base({ className: 'Lớp X', note: 'Học bổng Fulbright' }))).body;
    const found = (await user.agent.get('/api/training-courses?q=fulbright')).body;
    expect(found.data.map((r: { id: number }) => r.id)).toEqual([c.id]);
  });
});

describe('EX-US3 thêm 1 lớp cho nhiều người', () => {
  const bulk = (body: object, agent = user.agent) => agent.post('/api/training-courses/bulk').send(body);
  const shared = (over: Record<string, unknown> = {}) => ({
    typeItemId: w.type.CHUNG_CHI_KHAC, className: 'Tập huấn nhóm', startDate: '2026-05-01', scope: 'DOMESTIC', note: 'Cử cả nhóm', ...over,
  });

  it('201 {created:[id…]}: mỗi người một lớp, mỗi lớp một audit CREATE; thứ tự theo employeeIds', async () => {
    const res = await bulk({ employeeIds: [w.employeeB, w.employeeA], ...shared() });
    expect(res.status, res.text).toBe(201);
    expect(res.body.created).toHaveLength(2);
    const rows = await getDb().selectFrom('training_courses').select(['id', 'employee_id', 'class_name', 'scope', 'note', 'link_status']).where('id', 'in', res.body.created).orderBy('id').execute();
    expect(rows.map((r) => r.employee_id)).toEqual([w.employeeB, w.employeeA]);
    expect(rows.every((r) => r.class_name === 'Tập huấn nhóm' && r.scope === 'DOMESTIC' && r.note === 'Cử cả nhóm' && r.link_status === 'NO_LINK')).toBe(true);
    const logs = await getDb().selectFrom('audit_logs').select('entity_id').where('entity', '=', 'trainingCourse').where('action', '=', 'CREATE').where('entity_id', 'in', res.body.created).execute();
    expect(logs).toHaveLength(2);
  });

  it('loại hình có liên kết hồ sơ: mỗi người một bản ghi liên kết như tạo từng lớp', async () => {
    const res = await bulk({
      employeeIds: [w.employeeA, w.employeeB], ...shared({ typeItemId: w.type.CHUYEN_MON, linkData: { loai_bang: w.item.THS, chuyen_nganh: 'Quản lý' } }),
    });
    expect(res.status, res.text).toBe(201);
    for (const employeeId of [w.employeeA, w.employeeB]) {
      expect((await liveRecords(employeeId, w.proFn)).some((r) => r.data.chuyen_nganh === 'Quản lý')).toBe(true);
    }
  });

  it('400: 0 người, > 200 người, trùng id', async () => {
    expect((await bulk({ employeeIds: [], ...shared() })).status).toBe(400);
    expect((await bulk({ employeeIds: Array.from({ length: 201 }, (_, i) => i + 1), ...shared() })).status).toBe(400);
    const dup = await bulk({ employeeIds: [w.employeeA, w.employeeB, w.employeeA], ...shared() });
    expect(dup.status).toBe(400);
    expect(Object.keys(errors(dup))).toEqual(['employeeIds.2']);
  });

  it('1 người lỗi → 400 employeeIds.<i> / linkData.<key>, không tạo lớp nào', async () => {
    const before = await courseCount();
    const missing = await bulk({ employeeIds: [w.employeeA, 999999], ...shared() });
    expect(missing.status).toBe(400);
    expect(Object.keys(errors(missing))).toEqual(['employeeIds.1']);
    const noLink = await bulk({ employeeIds: [w.employeeA, w.employeeB], ...shared({ typeItemId: w.type.CHUYEN_MON, linkData: { loai_bang: w.item.THS } }) });
    expect(noLink.status).toBe(400);
    expect(Object.keys(errors(noLink)).every((k) => k.startsWith('linkData.'))).toBe(true);
    const bothFields = await bulk({ employeeIds: [w.employeeA], ...shared({ scope: 'DOMESTIC', foreignContent: 'KHAC' }) });
    expect(Object.keys(errors(bothFields))).toEqual(['foreignContent']);
    expect(await courseCount()).toBe(before);
  });

  it('cổng ghi đóng → 503; chưa đăng nhập → 401', async () => {
    expect((await bulk({ employeeIds: [w.employeeA], ...shared() }, ctx.anonymous())).status).toBe(401);
    expect(tryAcquireImport({ userId: admin.userId, importedBy: 'test', importJobId: 'job' }).ok).toBe(true);
    try {
      expect((await bulk({ employeeIds: [w.employeeA], ...shared() })).status).toBe(503);
    } finally {
      releaseImport();
    }
  });
});
