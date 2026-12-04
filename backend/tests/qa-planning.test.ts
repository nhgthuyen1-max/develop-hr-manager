import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import {
  evaluateCandidate, type CandidateFacts, type ExperienceRow, type PositionInfo, type ReviewRules, type StandardRule,
} from '../src/modules/appointment/review';
import { createTestContext, TestContext } from './helpers';

/*
 * Bổ sung của QA cho QH-B01..B13. Các test dùng `it.fails` ghi nhận lỗi ĐÃ BIẾT (xem docs/REVIEW.md, mục QH backend):
 * khi coder sửa xong, test sẽ "đỏ" và phải đổi `it.fails` thành `it`.
 */

const POS_DEPUTY = 3;
const POS_HEAD = 4;
const POSITIONS = new Map<number, PositionInfo>([
  [POS_DEPUTY, { name: 'Phó trưởng khoa', rankLevel: 2 }],
  [POS_HEAD, { name: 'Trưởng khoa', rankLevel: 3 }],
]);
const STANDARD: StandardRule = { minProItemId: null, minPoliticalItemId: null, certMode: 'NONE', certItemIds: [], requireLowerExperience: true, minLowerYears: 2 };
const rules = (standard: Partial<StandardRule> = {}): ReviewRules => ({
  rankLevel: 3, today: '2026-06-01', standard: { ...STANDARD, ...standard },
  pro: { usable: true, ranks: new Map() }, political: { usable: true, ranks: new Map() }, cert: { usable: true, ranks: new Map() },
  experience: { usable: true, excludedTypeItemIds: new Set() }, itemNames: new Map(), positions: POSITIONS,
});
const row = (positionId: number | null, from: string | null, to: string | null): ExperienceRow => ({ positionId, from, to, typeItemId: null });
const experience = (rows: ExperienceRow[], standard: Partial<StandardRule> = {}) => {
  const facts: CandidateFacts = { proItemIds: [], politicalItemIds: [], certItemIds: [], currentPositionId: null, experienceRows: rows };
  return evaluateCandidate(facts, rules(standard)).criteria.find((c) => c.key === 'EXPERIENCE')!;
};

describe('QA: kinh nghiệm — biên ngày', () => {
  it.fails('khoảng hoàn toàn ở tương lai (từ > hôm nay) KHÔNG được tính là kinh nghiệm (G7)', () => {
    expect(experience([row(POS_DEPUTY, '2030-01-01', '2035-01-01')]).status).not.toBe('PASS');
  });

  it.fails('khoảng bắt đầu quá khứ, kết thúc tương lai: chỉ tính đến hôm nay', () => {
    // 2025-06-01 → 2040-01-01: đến hôm nay (2026-06-01) mới 1,0 năm < 2 năm.
    expect(experience([row(POS_DEPUTY, '2025-06-01', '2040-01-01')]).status).not.toBe('PASS');
  });

  it.fails('2 năm tròn tính theo ngày đầu–ngày cuối (2020-01-01..2021-12-31) phải ĐẠT yêu cầu 2 năm', () => {
    expect(experience([row(POS_DEPUTY, '2020-01-01', '2021-12-31')]).status).toBe('PASS');
  });

  it.fails('thông báo FAIL không tự mâu thuẫn ("tổng 2,0 năm, yêu cầu 2 năm")', () => {
    const c = experience([row(POS_DEPUTY, '2020-01-01', '2021-12-31')]);
    if (c.status === 'FAIL') expect(c.reason).not.toMatch(/tổng 2,0 năm, yêu cầu 2 năm/);
  });

  it('đủ đúng 2 năm theo lịch (2020-01-01..2022-01-01) → PASS', () => {
    expect(experience([row(POS_DEPUTY, '2020-01-01', '2022-01-01')]).status).toBe('PASS');
  });
});

describe('QA: API quy hoạch / thư viện / tiêu chuẩn', () => {
  let ctx: TestContext;
  let admin: Awaited<ReturnType<TestContext['loginAs']>>;
  let user: Awaited<ReturnType<TestContext['loginAs']>>;
  let deptId: number;
  let positionId: number;
  let empA: number;
  let empB: number;
  let counter = 0;
  const pdf = (text: string): Buffer => Buffer.from(`%PDF-1.4 ${text}`);
  const newEmployee = async (): Promise<number> => {
    counter += 1;
    const unitId = (await getDb().selectFrom('departments').select('unit_id').where('id', '=', deptId).executeTakeFirstOrThrow()).unit_id;
    const typeId = (await getDb().selectFrom('lookup_items').select('id').where('type', '=', 'EMPLOYEE_TYPE').executeTakeFirstOrThrow()).id;
    return (await getDb().insertInto('employees').values({
      full_name: `QA ${counter}`, staff_code: `QA${counter}`, search_text: `qa ${counter}`, gender: 'MALE', date_of_birth: '1990-01-01',
      unit_id: unitId, department_id: deptId, employee_type_id: typeId, status: 'WORKING',
    }).returning('id').executeTakeFirstOrThrow()).id;
  };
  const payload = (extra: Record<string, unknown> = {}) => ({ positionId, departmentId: deptId, termStartYear: 2025, termEndYear: 2030, ...extra });

  beforeAll(async () => {
    ctx = await createTestContext();
    admin = await ctx.loginAs('ADMIN');
    user = await ctx.loginAs('USER');
    const db = getDb();
    const unitId = (await db.insertInto('units').values({ code: 'QU', name: 'Đơn vị QA' }).returning('id').executeTakeFirstOrThrow()).id;
    deptId = (await db.insertInto('departments').values({ unit_id: unitId, code: 'QD', name: 'Khoa QA' }).returning('id').executeTakeFirstOrThrow()).id;
    await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'QT', name: 'VC' }).execute();
    positionId = (await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'QP', name: 'Chức vụ QA', rank_level: 3 }).returning('id').executeTakeFirstOrThrow()).id;
    empA = await newEmployee();
    empB = await newEmployee();
  });
  afterAll(async () => {
    await ctx.cleanup();
  });

  it('IDOR: sửa mục quy hoạch của nhân sự A qua đường dẫn nhân sự B → 404', async () => {
    const created = await user.agent.post(`/api/employees/${empA}/planning-entries`).send(payload());
    expect(created.status).toBe(201);
    const res = await user.agent.patch(`/api/employees/${empB}/planning-entries/${created.body.id}`).send({ version: 1, decisionNo: 'x' });
    expect(res.status).toBe(404);
  });

  it('không đăng nhập → 401 cho mọi endpoint mới', async () => {
    const anon = supertest(ctx.app);
    const calls = [
      anon.get('/api/library'), anon.get('/api/planning-entries'), anon.get('/api/position-standards'),
      anon.get(`/api/appointment/review?positionId=${positionId}&departmentId=${deptId}`),
      anon.get(`/api/appointment/review/export?positionId=${positionId}&departmentId=${deptId}`),
      anon.get('/api/planning/work-history/pending'), anon.get('/api/planning/criteria-sources'), anon.get(`/api/employees/${empA}/planning-entries`),
    ];
    for (const res of await Promise.all(calls)) expect(res.status).toBe(401);
  });

  it('USER bị 403 ở mọi thao tác ADMIN (rà soát tiêu chuẩn, nguồn, gán hàng loạt, chuyển đổi, đổi tên tệp, cấp bậc)', async () => {
    const file = await user.agent.post('/api/library').attach('file', pdf('qa-403'), 'a.pdf');
    const std = { minProItemId: null, minPoliticalItemId: null, certMode: 'NONE', certItemIds: [], requireLowerExperience: false, minLowerYears: 0 };
    const results = await Promise.all([
      user.agent.put(`/api/position-standards/${positionId}`).send(std),
      user.agent.put('/api/planning/criteria-sources/PRO').send({ functionId: 1, fieldId: 1, ranks: [] }),
      user.agent.post('/api/planning/work-history/bulk-assign').send({ text: '', positionId, expectedCount: 1 }),
      user.agent.get('/api/planning/conversions'),
      user.agent.patch(`/api/library/${file.body.id}`).send({ displayName: 'x', version: 1 }),
      user.agent.patch(`/api/lookups/POSITION/${positionId}`).send({ rankLevel: 2 }),
    ]);
    expect(results.map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403]);
  });

  it('tên hiển thị tệp thư viện chứa đường dẫn bị rút về tên cuối; tải xuống không lộ đường dẫn', async () => {
    const file = await user.agent.post('/api/library').attach('file', pdf('qa-traversal'), '..\\..\\etc\\x.pdf');
    expect(file.status).toBe(201);
    const renamed = await admin.agent.patch(`/api/library/${file.body.id}`).send({ displayName: '../../etc/passwd', version: 1 });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe('passwd');
    const dl = await user.agent.get(`/api/library/${file.body.id}/download`);
    expect(dl.status).toBe(200);
    expect(String(dl.headers['content-disposition'])).not.toMatch(/\.\.|\//);
  });

  it('libraryFileId không tồn tại / số âm / chuỗi → 400', async () => {
    const emp = await newEmployee();
    for (const bad of [999999, -1, 'abc', 1.5]) {
      const res = await admin.agent.post(`/api/employees/${emp}/planning-entries`).send(payload({ libraryFileId: bad }));
      expect(res.status, String(bad)).toBe(400);
    }
  });

  it.fails('Số QĐ tối đa 50 ký tự (PLAN Đ11) — hiện cho phép tới 100', async () => {
    const emp = await newEmployee();
    const res = await admin.agent.post(`/api/employees/${emp}/planning-entries`).send(payload({ decisionNo: 'x'.repeat(51) }));
    expect(res.status).toBe(400);
  });

  it.fails('nhiệm kỳ tối đa 10 năm (PLAN Đ11) — hiện cho phép 2000–2100', async () => {
    const emp = await newEmployee();
    const res = await admin.agent.post(`/api/employees/${emp}/planning-entries`).send(payload({ termStartYear: 2000, termEndYear: 2100 }));
    expect(res.status).toBe(400);
  });

  it('thiếu tham số rà soát → 400; chức vụ/khoa không tồn tại → 404', async () => {
    expect((await user.agent.get('/api/appointment/review')).status).toBe(400);
    expect((await user.agent.get(`/api/appointment/review?positionId=${positionId}`)).status).toBe(400);
    expect((await user.agent.get(`/api/appointment/review?positionId=999999&departmentId=${deptId}`)).status).toBe(404);
    expect((await user.agent.get(`/api/appointment/review?positionId=${positionId}&departmentId=999999`)).status).toBe(404);
  });

  it('q chứa ký tự LIKE/SQL không gây lỗi và không khớp tràn', async () => {
    for (const q of ["%", "_", "'; DROP TABLE employees;--", '\\']) {
      const res = await user.agent.get('/api/planning-entries').query({ q });
      expect(res.status, q).toBe(200);
    }
    const lib = await user.agent.get('/api/library').query({ q: '%' });
    expect(lib.status).toBe(200);
    expect(await getDb().selectFrom('employees').select('id').execute()).not.toHaveLength(0);
  });
});
