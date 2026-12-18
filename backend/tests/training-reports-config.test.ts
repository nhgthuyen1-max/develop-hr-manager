import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { releaseImport, tryAcquireImport } from '../src/lib/write-gate';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
const ids: Record<string, number> = {};

const item = async (type: string, code: string, name: string): Promise<number> =>
  (await getDb().insertInto('lookup_items').values({ type, code, name, search_text: name.toLowerCase() }).returning('id').executeTakeFirstOrThrow()).id;
const typeId = async (code: string): Promise<number> =>
  (await getDb().selectFrom('lookup_items').select('id').where('type', '=', 'LOAI_HINH_DAO_TAO').where('code', '=', code).executeTakeFirstOrThrow()).id;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  ids.bsChinh = await item('PROFESSIONAL_TITLE', 'BSC', 'Bác sĩ chính');
  ids.dd4 = await item('PROFESSIONAL_TITLE', 'DD4', 'Điều dưỡng hạng IV');
  ids.vc = await item('EMPLOYEE_TYPE', 'VC', 'Viên chức');
  ids.nld = await item('EMPLOYEE_TYPE', 'NLD', 'Hợp đồng lao động');
  ids.kinh = await item('ETHNICITY', 'KINH', 'Kinh');
  ids.tay = await item('ETHNICITY', 'TAY', 'Tày');
  ids.cm = await typeId('CHUYEN_MON');
  ids.bd = await typeId('BOI_DUONG');
  ids.anqp3 = await typeId('ANQP_DT3');
});
afterAll(async () => {
  await ctx.cleanup();
});

const get = (agent = user.agent) => agent.get('/api/training-reports/config');
const put = (body: object, agent = admin.agent) => agent.put('/api/training-reports/config').send(body);
const details = (res: { body: { error: { details?: Record<string, string> } } }) => res.body.error.details ?? {};

/** Body PUT hợp lệ dựng từ GET hiện tại, có thể ghi đè từng khóa. */
async function bodyFromCurrent(over: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const c = (await get()).body;
  return {
    typeGroups: c.typeGroups.map((t: { typeItemId: number; group: string }) => ({ typeItemId: t.typeItemId, group: t.group })),
    titles: c.titles.map((t: { titleId: number; rank: number | null; jobGroup: string | null; marker: string | null }) => ({ titleId: t.titleId, rank: t.rank, jobGroup: t.jobGroup, marker: t.marker })),
    civilServantTypeIds: c.civilServantTypeIds, majorityEthnicityIds: c.majorityEthnicityIds,
    totalDoctors: c.totalDoctors, totalNurses: c.totalNurses, version: c.version, ...over,
  };
}

describe('EX-US2 GET /api/training-reports/config', () => {
  it('mọi vai trò đọc được: loại hình (cả 5 loại mới) kèm nhóm mặc định, chức danh chưa cấu hình, danh sách mục chưa cấu hình', async () => {
    const res = await get();
    expect(res.status, res.text).toBe(200);
    const groupOf = (code: string) => res.body.typeGroups.find((t: { code: string }) => t.code === code).group;
    expect(groupOf('CHUYEN_MON')).toBe('DT');
    expect(groupOf('CHUNG_CHI_QUAN_LY')).toBe('VTVL');
    expect(groupOf('BOI_DUONG')).toBe('VTVL');
    expect(groupOf('ANQP_DT3')).toBe('ANQP_3');
    expect(groupOf('BD_CDNN')).toBe('CDNN');
    expect(res.body.typeGroups).toHaveLength(9);
    // Chức danh thêm sau migration: chưa có hạng/nhóm.
    expect(res.body.titles.find((t: { titleId: number }) => t.titleId === ids.bsChinh)).toEqual({ titleId: ids.bsChinh, name: 'Bác sĩ chính', rank: null, jobGroup: null, marker: null });
    expect(res.body.unconfigured.titlesWithoutRank.map((t: { titleId: number }) => t.titleId)).toEqual(expect.arrayContaining([ids.bsChinh, ids.dd4]));
    expect(res.body.unconfigured).toMatchObject({ typeGroups: [], civilServantTypes: true, majorityEthnicities: true });
    expect(res.body).toMatchObject({ totalDoctors: null, totalNurses: null, version: 1, civilServantTypeIds: [], majorityEthnicityIds: [] });
    expect((await get(admin.agent)).status).toBe(200);
    expect((await get(ctx.anonymous())).status).toBe(401);
  });

  it('loại hình chưa xếp nhóm được liệt kê ở unconfigured.typeGroups', async () => {
    const custom = await getDb().insertInto('lookup_items').values({ type: 'LOAI_HINH_DAO_TAO', code: 'TU_THEM', name: 'Loại tự thêm', search_text: 'loai tu them' }).returning('id').executeTakeFirstOrThrow();
    const res = await get();
    expect(res.body.unconfigured.typeGroups).toEqual([{ typeItemId: custom.id, name: 'Loại tự thêm' }]);
    await getDb().updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', custom.id).execute();
    expect((await get()).body.unconfigured.typeGroups).toEqual([]);
  });
});

describe('EX-US2 PUT /api/training-reports/config', () => {
  it('USER → 403; chưa đăng nhập → 401; version thiếu → 400', async () => {
    const body = await bodyFromCurrent();
    expect((await put(body, user.agent)).status).toBe(403);
    expect((await put(body, ctx.anonymous())).status).toBe(401);
    const noVersion = { ...body, version: undefined };
    expect(Object.keys(details(await put(noVersion)))).toEqual(['version']);
  });

  it('400 theo khóa: id sai danh mục, nhóm/hạng/đánh dấu ngoài danh sách, tổng bác sĩ/điều dưỡng sai, id trùng', async () => {
    const res = await put(await bodyFromCurrent({
      typeGroups: [{ typeItemId: ids.vc, group: 'DT' }, { typeItemId: ids.cm, group: 'KHAC' }],
      titles: [{ titleId: ids.kinh, rank: 3, jobGroup: null, marker: null }, { titleId: ids.bsChinh, rank: 6, jobGroup: 'XX', marker: 'OTHER' }],
      civilServantTypeIds: [ids.kinh], majorityEthnicityIds: [ids.vc, ids.vc], totalDoctors: -1, totalNurses: 1.5,
    }));
    expect(res.status).toBe(400);
    expect(details(res)).toMatchObject({
      'typeGroups.1.group': expect.any(String), 'titles.1.rank': expect.any(String), 'titles.1.jobGroup': expect.any(String),
      'titles.1.marker': expect.any(String), totalDoctors: expect.any(String), totalNurses: expect.any(String),
    });
    // Lỗi theo danh mục chỉ xuất hiện khi dạng dữ liệu đã đúng.
    const wrongCatalog = await put(await bodyFromCurrent({
      typeGroups: [{ typeItemId: ids.vc, group: 'DT' }], titles: [{ titleId: ids.kinh, rank: 3, jobGroup: null, marker: null }],
      civilServantTypeIds: [ids.kinh], majorityEthnicityIds: [ids.vc, ids.vc],
    }));
    expect(wrongCatalog.status).toBe(400);
    expect(Object.keys(details(wrongCatalog)).sort()).toEqual(
      ['civilServantTypeIds.0', 'majorityEthnicityIds.0', 'majorityEthnicityIds.1', 'titles.0.titleId', 'typeGroups.0.typeItemId']);
    const dup = await put(await bodyFromCurrent({ civilServantTypeIds: [ids.vc, ids.vc] }));
    expect(Object.keys(details(dup))).toEqual(['civilServantTypeIds.1']);
  });

  it('200: lưu, tăng version, GET trả đúng; audit UPDATE entity trainingReportConfig; NONE = bỏ xếp', async () => {
    const res = await put(await bodyFromCurrent({
      typeGroups: [{ typeItemId: ids.cm, group: 'DT' }, { typeItemId: ids.bd, group: 'NONE' }, { typeItemId: ids.anqp3, group: 'ANQP_3' }],
      titles: [
        { titleId: ids.bsChinh, rank: 2, jobGroup: 'CM', marker: 'DOCTOR' },
        { titleId: ids.dd4, rank: 4, jobGroup: 'CM', marker: 'NURSE' },
      ],
      civilServantTypeIds: [ids.vc], majorityEthnicityIds: [ids.kinh], totalDoctors: 154, totalNurses: 451,
    }));
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ version: 2, civilServantTypeIds: [ids.vc], majorityEthnicityIds: [ids.kinh], totalDoctors: 154, totalNurses: 451 });
    const groupOf = (code: string) => res.body.typeGroups.find((t: { code: string }) => t.code === code).group;
    expect([groupOf('CHUYEN_MON'), groupOf('BOI_DUONG'), groupOf('ANQP_DT3'), groupOf('LY_LUAN_CHINH_TRI')]).toEqual(['DT', 'NONE', 'ANQP_3', 'NONE']);
    expect(res.body.titles.find((t: { titleId: number }) => t.titleId === ids.bsChinh)).toMatchObject({ rank: 2, jobGroup: 'CM', marker: 'DOCTOR' });
    expect(res.body.unconfigured.civilServantTypes).toBe(false);
    expect((await get(admin.agent)).body).toEqual(res.body);

    const log = await getDb().selectFrom('audit_logs').select(['action', 'entity', 'user_id', 'before', 'after']).where('entity', '=', 'trainingReportConfig').executeTakeFirstOrThrow();
    expect(log).toMatchObject({ action: 'UPDATE', entity: 'trainingReportConfig', user_id: admin.userId });
    expect(JSON.parse(log.after as string)).toMatchObject({ totalDoctors: 154, totalNurses: 451, civilServantTypeIds: [ids.vc] });
    expect(JSON.parse(log.before as string)).toMatchObject({ totalDoctors: null, civilServantTypeIds: [] });
  });

  it('không đổi gì → 200, version giữ nguyên, không thêm audit', async () => {
    const logs = async () => (await getDb().selectFrom('audit_logs').select('id').where('entity', '=', 'trainingReportConfig').execute()).length;
    const before = await logs();
    const res = await put(await bodyFromCurrent());
    expect(res.status, res.text).toBe(200);
    expect(res.body.version).toBe(2);
    expect(await logs()).toBe(before);
  });

  it('version cũ → 409 VERSION_CONFLICT, dữ liệu không đổi', async () => {
    const body = await bodyFromCurrent({ totalDoctors: 1 });
    const stale = await put({ ...body, version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    expect((await get()).body.totalDoctors).toBe(154);
  });

  it('cổng ghi đóng → 503', async () => {
    const body = await bodyFromCurrent({ totalDoctors: 7 });
    expect(tryAcquireImport({ userId: admin.userId, importedBy: 'test', importJobId: 'job' }).ok).toBe(true);
    try {
      expect((await put(body)).status).toBe(503);
    } finally {
      releaseImport();
    }
    expect((await get()).body.totalDoctors).toBe(154);
  });

  it('id đã xóa khỏi danh mục bị bỏ qua khi đọc; xóa hết dân tộc đa số → báo chưa cấu hình', async () => {
    await getDb().updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('id', '=', ids.kinh).execute();
    const res = await get();
    expect(res.body.majorityEthnicityIds).toEqual([]);
    expect(res.body.unconfigured.majorityEthnicities).toBe(true);
  });
});
