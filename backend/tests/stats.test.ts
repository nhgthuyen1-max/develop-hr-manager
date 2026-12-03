import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { todayVN } from '../src/lib/age';
import { getDb } from '../src/db/connection';
import { dobLatestForAgeAtLeast } from '../src/modules/employees/list-query';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;

const addDays = (ymd: string, days: number): string => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
/** Ngày sinh để tuổi hôm nay đúng bằng `years` (ngày sinh nhật là hôm nay) hoặc `years - 1` (ngày mai mới sinh nhật). */
const dobAged = (years: number) => dobLatestForAgeAtLeast(years, todayVN());
const dobAlmost = (years: number) => addDays(dobAged(years), 1);

let seq = 0;
async function insertEmployee(over: Record<string, unknown>) {
  seq += 1;
  return (await getDb().insertInto('employees').values({
    full_name: `NS ${seq}`, staff_code: `ST${seq}`, gender: 'MALE', date_of_birth: dobAged(40), status: 'WORKING',
    ...over,
  } as never).returning('id').executeTakeFirstOrThrow()).id;
}

beforeAll(async () => {
  ctx = await createTestContext();
  user = await ctx.loginAs('USER');
  admin = await ctx.loginAs('ADMIN');
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('B13 thống kê — DB rỗng', () => {
  it('summary: total 0, đủ 2 giới tính và 5 nhóm tuổi đều 0, không lỗi', async () => {
    const res = await user.agent.get('/api/stats/summary');
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ total: 0, byDepartment: [], byEmployeeType: [] });
    expect(res.body.byGender.map((g: { count: number }) => g.count)).toEqual([0, 0]);
    expect(res.body.byAgeGroup.map((g: { label: string; count: number }) => [g.label, g.count])).toEqual([
      ['<30', 0], ['30–39', 0], ['40–49', 0], ['50–59', 0], ['≥60', 0],
    ]);
  });
});

describe('B13 thống kê (US-14)', () => {
  let unitA: number;
  let unitB: number;
  let deptA1: number;
  let deptA2: number;
  let deptB1: number;
  let typeVc: number;
  let typeHd: number;

  beforeAll(async () => {
    const db = getDb();
    const unit = async (code: string) => (await db.insertInto('units').values({ code, name: `Đơn vị ${code}` }).returning('id').executeTakeFirstOrThrow()).id;
    [unitA, unitB] = [await unit('A'), await unit('B')];
    const dept = async (unitId: number, code: string, name: string) => (await db.insertInto('departments').values({ unit_id: unitId, code, name }).returning('id').executeTakeFirstOrThrow()).id;
    deptA1 = await dept(unitA, 'A1', 'Khoa Nội');
    deptA2 = await dept(unitA, 'A2', 'Khoa Ngoại');
    deptB1 = await dept(unitB, 'B1', 'Phòng Kế hoạch');
    const type = async (code: string, name: string) => (await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code, name }).returning('id').executeTakeFirstOrThrow()).id;
    [typeVc, typeHd] = [await type('VC', 'Viên chức'), await type('HD', 'Hợp đồng')];
    const base = { unit_id: unitA, department_id: deptA1, employee_type_id: typeVc };
    // ranh giới tuổi: 29 / 30, 39 / 40, 49 / 50, 59 / 60
    await insertEmployee({ ...base, date_of_birth: dobAlmost(30), gender: 'FEMALE' }); // 29
    await insertEmployee({ ...base, date_of_birth: dobAged(30) }); // 30
    await insertEmployee({ ...base, date_of_birth: dobAlmost(40) }); // 39
    await insertEmployee({ ...base, date_of_birth: dobAged(40), department_id: deptA2, employee_type_id: typeHd }); // 40
    await insertEmployee({ ...base, date_of_birth: dobAlmost(50), department_id: deptA2, gender: 'FEMALE' }); // 49
    await insertEmployee({ ...base, date_of_birth: dobAged(50) }); // 50
    await insertEmployee({ ...base, date_of_birth: dobAlmost(60) }); // 59
    await insertEmployee({ ...base, date_of_birth: dobAged(60), gender: 'FEMALE' }); // 60
    // đơn vị B
    await insertEmployee({ unit_id: unitB, department_id: deptB1, employee_type_id: typeHd, date_of_birth: dobAged(35), gender: 'FEMALE' });
    // không được tính: nghỉ việc, đã xóa
    await insertEmployee({ ...base, status: 'LEFT' });
    await insertEmployee({ ...base, deleted_at: new Date().toISOString() });
  });

  it('summary toàn bộ: chỉ WORKING và chưa xóa; mọi bảng có tổng = total', async () => {
    const res = await user.agent.get('/api/stats/summary');
    expect(res.status).toBe(200);
    const b = res.body;
    expect(b.total).toBe(9);
    const sum = (rows: { count: number }[]) => rows.reduce((s, r) => s + r.count, 0);
    for (const table of [b.byDepartment, b.byEmployeeType, b.byGender, b.byAgeGroup]) expect(sum(table)).toBe(b.total);
    expect(b.byDepartment.map((d: { name: string; count: number }) => [d.name, d.count])).toEqual([
      ['Khoa Ngoại', 2], ['Khoa Nội', 6], ['Phòng Kế hoạch', 1],
    ]);
    expect(b.byEmployeeType.map((d: { name: string; count: number }) => [d.name, d.count])).toEqual([['Hợp đồng', 2], ['Viên chức', 7]]);
    expect(b.byGender.map((g: { gender: string; count: number }) => [g.gender, g.count])).toEqual([['MALE', 5], ['FEMALE', 4]]);
  });

  it('nhóm tuổi: ranh giới 29/30, 39/40, 49/50, 59/60 đúng', async () => {
    const res = await user.agent.get('/api/stats/summary');
    expect(res.body.byAgeGroup.map((g: { label: string; count: number }) => [g.label, g.count])).toEqual([
      ['<30', 1], ['30–39', 3], ['40–49', 2], ['50–59', 2], ['≥60', 1],
    ]);
  });

  it('lọc unitId: chỉ nhân sự của đơn vị; tổng vẫn khớp; đơn vị không có ai → 0', async () => {
    const a = await user.agent.get(`/api/stats/summary?unitId=${unitA}`);
    expect(a.body.total).toBe(8);
    expect(a.body.byDepartment.map((d: { name: string }) => d.name)).toEqual(['Khoa Ngoại', 'Khoa Nội']);
    expect(a.body.byAgeGroup.reduce((s: number, g: { count: number }) => s + g.count, 0)).toBe(8);
    const b = await user.agent.get(`/api/stats/summary?unitId=${unitB}`);
    expect(b.body.total).toBe(1);
    expect(b.body.byGender.map((g: { count: number }) => g.count)).toEqual([0, 1]);
    const none = await user.agent.get('/api/stats/summary?unitId=999999');
    expect(none.body.total).toBe(0);
  });

  it('unitId sai → 400; chưa đăng nhập → 401', async () => {
    expect((await user.agent.get('/api/stats/summary?unitId=abc')).status).toBe(400);
    expect((await ctx.anonymous().get('/api/stats/summary')).status).toBe(401);
    expect((await ctx.anonymous().get('/api/stats/function-field/1')).status).toBe(401);
  });

  describe('function-field', () => {
    let fnId: number;
    let loai: number;
    let nganh: number;
    let khongLoc: number;
    let items: Record<string, number>;
    const emp: number[] = [];

    beforeAll(async () => {
      const post = async (path: string, body: object) => {
        const res = await admin.agent.post(path).send(body);
        expect(res.status, res.text).toBe(201);
        return res.body;
      };
      fnId = (await post('/api/functions', { name: 'Bằng cấp' })).id;
      const cat = await post(`/api/functions/${fnId}/catalogs`, { name: 'Loại' });
      items = {
        ths: (await post(`/api/catalogs/${cat.id}/items`, { code: 'THS', name: 'Thạc sĩ' })).id,
        dh: (await post(`/api/catalogs/${cat.id}/items`, { code: 'DH', name: 'Đại học' })).id,
        ts: (await post(`/api/catalogs/${cat.id}/items`, { code: 'TS', name: 'Tiến sĩ' })).id,
      };
      loai = (await post(`/api/functions/${fnId}/fields`, { label: 'Loại', key: 'loai', type: 'catalog', options: { catalogId: cat.id }, filterable: true })).id;
      nganh = (await post(`/api/functions/${fnId}/fields`, { label: 'Ngành', key: 'nganh', type: 'text', filterable: true })).id;
      khongLoc = (await post(`/api/functions/${fnId}/fields`, { label: 'Loại 2', key: 'loai2', type: 'catalog', options: { catalogId: cat.id } })).id;
      const base = { unit_id: unitA, department_id: deptA1, employee_type_id: typeVc };
      for (let i = 0; i < 4; i += 1) emp.push(await insertEmployee({ ...base }));
      const rec = async (employeeId: number, data: object) => {
        const res = await user.agent.post(`/api/employees/${employeeId}/records`).send({ functionId: fnId, data });
        expect(res.status, res.text).toBe(201);
        return res.body.id as number;
      };
      await rec(emp[0], { loai: items.ths });
      await rec(emp[0], { loai: items.ths }); // trùng mục trong cùng nhân sự → đếm 1 người
      await rec(emp[0], { loai: items.dh });
      await rec(emp[1], { loai: items.ths });
      await rec(emp[2], { loai: items.dh });
      await getDb().updateTable('employees').set({ status: 'LEFT' }).where('id', '=', emp[2]).execute(); // nghỉ việc không tính
      const dead = await rec(emp[3], { loai: items.ts });
      await getDb().updateTable('function_records').set({ deleted_at: new Date().toISOString() }).where('id', '=', dead).execute();
    });

    const countsOf = (body: { items: { code: string; count: number }[] }) => Object.fromEntries(body.items.map((i) => [i.code, i.count]));

    it('đếm số nhân sự (không phải số bản ghi) có ≥1 bản ghi theo mục; WORKING; bỏ bản ghi đã xóa', async () => {
      const res = await user.agent.get(`/api/stats/function-field/${loai}`);
      expect(res.status, res.text).toBe(200);
      expect(res.body.field).toMatchObject({ id: loai, key: 'loai', functionName: 'Bằng cấp' });
      expect(countsOf(res.body)).toEqual({ THS: 2, DH: 1, TS: 0 });
      expect(res.body.items.map((i: { code: string }) => i.code)).toEqual(['THS', 'DH', 'TS']); // theo thứ tự mục
    });

    it('lọc unitId; mục đã xóa chỉ hiện khi còn người dùng', async () => {
      const other = await user.agent.get(`/api/stats/function-field/${loai}?unitId=${unitB}`);
      expect(countsOf(other.body)).toEqual({ THS: 0, DH: 0, TS: 0 });
      expect(other.body.totalEmployees).toBe(1);
      await getDb().updateTable('function_catalog_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', items.ths).execute();
      await getDb().updateTable('function_catalog_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', items.ts).execute();
      const res = await user.agent.get(`/api/stats/function-field/${loai}`);
      expect(countsOf(res.body)).toEqual({ THS: 2, DH: 1 });
      await getDb().updateTable('function_catalog_items').set({ deleted_at: null }).execute();
    });

    it('trường không phải catalog hoặc catalog không filterable → 400; không tồn tại/đã xóa/chức năng đã xóa → 404', async () => {
      expect((await user.agent.get(`/api/stats/function-field/${nganh}`)).status).toBe(400);
      expect((await user.agent.get(`/api/stats/function-field/${khongLoc}`)).status).toBe(400);
      expect((await user.agent.get('/api/stats/function-field/999999')).status).toBe(404);
      expect((await user.agent.get('/api/stats/function-field/abc')).status).toBe(400);
      await getDb().updateTable('functions').set({ deleted_at: new Date().toISOString() }).where('id', '=', fnId).execute();
      expect((await user.agent.get(`/api/stats/function-field/${loai}`)).status).toBe(404);
      await getDb().updateTable('functions').set({ deleted_at: null }).where('id', '=', fnId).execute();
      await getDb().updateTable('function_fields').set({ deleted_at: new Date().toISOString() }).where('id', '=', loai).execute();
      expect((await user.agent.get(`/api/stats/function-field/${loai}`)).status).toBe(404);
      await getDb().updateTable('function_fields').set({ deleted_at: null }).where('id', '=', loai).execute();
    });
  });
});
