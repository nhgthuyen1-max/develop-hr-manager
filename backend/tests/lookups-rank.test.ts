import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let khongId: number;
let positionId: number;
let titleId: number;

const patch = (who: typeof admin, type: string, id: number, body: object) => who.agent.patch(`/api/lookups/${type}/${id}`).send(body);
const requestDelete = (entity: string, id: number) => admin.agent.post('/api/delete-requests').send({ entity, id });

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  khongId = (await getDb().insertInto('lookup_items').values({ type: 'POSITION', code: 'KHONG', name: 'Không' }).returning('id').executeTakeFirstOrThrow()).id;
  positionId = (await admin.agent.post('/api/lookups/POSITION').send({ code: 'RK_TK', name: 'Trưởng khoa thử' })).body.id;
  titleId = (await admin.agent.post('/api/lookups/PROFESSIONAL_TITLE').send({ code: 'RK_CD', name: 'Chức danh thử' })).body.id;
});
afterAll(async () => ctx.cleanup());

describe('QH-US1 cấp bậc chức vụ', () => {
  it('gán cấp 3: 200, GET trả rankLevel, audit có rankLevel', async () => {
    const res = await patch(admin, 'POSITION', positionId, { rankLevel: 3 });
    expect(res.status, res.text).toBe(200);
    expect(res.body.rankLevel).toBe(3);
    expect(res.body.isSystem).toBe(false);
    const item = (await user.agent.get('/api/lookups/POSITION')).body.data.find((i: { id: number }) => i.id === positionId);
    expect(item.rankLevel).toBe(3);
    const log = await getDb().selectFrom('audit_logs').selectAll().where('entity', '=', 'lookup').where('entity_id', '=', positionId).where('action', '=', 'UPDATE').executeTakeFirstOrThrow();
    expect(String(log.after)).toContain('"rankLevel":3');
  });

  it('ngoài 1–20 hoặc không phải số nguyên: 400', async () => {
    for (const rankLevel of [0, 21, 1.5, 'x']) {
      expect((await patch(admin, 'POSITION', positionId, { rankLevel })).status).toBe(400);
    }
  });

  it('loại khác POSITION: 400; null bỏ cấp; USER 403', async () => {
    expect((await patch(admin, 'PROFESSIONAL_TITLE', titleId, { rankLevel: 2 })).status).toBe(400);
    expect((await patch(user, 'POSITION', positionId, { rankLevel: 2 })).status).toBe(403);
    const res = await patch(admin, 'POSITION', positionId, { rankLevel: null });
    expect(res.status).toBe(200);
    expect(res.body.rankLevel).toBeNull();
  });
});

describe('QH-US1 mục hệ thống "Không"', () => {
  it('có đúng 1 mục, không cấp, isSystem = true', async () => {
    const items = (await admin.agent.get('/api/lookups/POSITION')).body.data as { code: string; rankLevel: number | null; isSystem: boolean }[];
    const khong = items.filter((i) => i.code === 'KHONG');
    expect(khong).toHaveLength(1);
    expect(khong[0].rankLevel).toBeNull();
    expect(khong[0].isSystem).toBe(true);
  });

  it('gán cấp 400, ẩn 409, xóa 409, đổi tên 200', async () => {
    expect((await patch(admin, 'POSITION', khongId, { rankLevel: 2 })).status).toBe(400);
    expect((await patch(admin, 'POSITION', khongId, { isActive: false })).status).toBe(409);
    const del = await requestDelete('lookup', khongId);
    expect(del.status).toBe(409);
    expect(del.body.error.message).toContain('Mục hệ thống');
    const renamed = await patch(admin, 'POSITION', khongId, { name: 'Không có' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe('Không có');
  });
});

describe('impact có số mục quy hoạch', () => {
  it('chức vụ đang có mục quy hoạch bị chặn xóa (P1); khoa/phòng vẫn có impact', async () => {
    const db = getDb();
    const unit = await db.insertInto('units').values({ code: 'RKU', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
    const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'RKD', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow();
    const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'RKT', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
    const emp = await db.insertInto('employees').values({
      full_name: 'Nhân sự RK', staff_code: 'RK1', search_text: 'nhan su rk rk1', gender: 'MALE',
      date_of_birth: '1990-01-01', unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
    }).returning('id').executeTakeFirstOrThrow();
    await db.insertInto('planning_entries').values({
      employee_id: emp.id, slot: 1, position_id: positionId, department_id: dept.id, term_start_year: 2025, term_end_year: 2030,
    }).execute();
    const pos = await requestDelete('lookup', positionId);
    expect(pos.status, pos.text).toBe(409);
    expect(pos.body.error.code).toBe('CATALOG_ITEM_IN_USE');
    expect(pos.body.error.message).toContain('1 mục quy hoạch');
    const dep = await requestDelete('department', dept.id);
    expect(dep.status, dep.text).toBe(200);
    expect(dep.body.impact).toContain('1 mục quy hoạch');
  });
});
