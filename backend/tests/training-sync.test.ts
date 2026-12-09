import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';
import { liveRecords, setupTrainingWorld, TrainingWorld } from './training-helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let w: TrainingWorld;
let counter = 0;

const makeEmployee = async (): Promise<number> => {
  counter += 1;
  const type = await getDb().selectFrom('lookup_items').select('id').where('code', '=', 'TVC').executeTakeFirstOrThrow();
  return (await getDb().insertInto('employees').values({
    full_name: `Người S${counter}`, staff_code: `S${counter}`, search_text: `s${counter}`, gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: w.unitId, department_id: w.deptId, employee_type_id: type.id,
  }).returning('id').executeTakeFirstOrThrow()).id;
};

const body = (employeeId: number, typeCode: string, linkData: object, over: Record<string, unknown> = {}) => ({
  employeeId, typeItemId: w.type[typeCode], className: `Lớp ${typeCode}`, startDate: '2022-09-01', endDate: '2024-06-30', schoolName: 'ĐH Y tế công cộng', completed: true, linkData, ...over,
});
const THS = () => ({ loai_bang: w.item.THS, chuyen_nganh: 'Quản lý bệnh viện' });
const create = async (b: object) => {
  const res = await user.agent.post('/api/training-courses').send(b);
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const patch = async (id: number, version: number, b: object, status = 200) => {
  const res = await user.agent.patch(`/api/training-courses/${id}`).send({ version, ...b });
  expect(res.status, res.text).toBe(status);
  return res.body;
};
const records = (employeeId: number, fn: number) => liveRecords(employeeId, fn);
const putMap = (code: string, fieldMap: object) => admin.agent.put(`/api/training/link-config/${code}`).send({ fieldMap });
const fieldId = async (fnId: number, key: string) =>
  (await getDb().selectFrom('function_fields').select('id').where('function_id', '=', fnId).where('key', '=', key).executeTakeFirstOrThrow()).id;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  w = await setupTrainingWorld(admin);
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('DT-US4: loại hình → bản ghi liên kết', () => {
  it('CHUYEN_MON → bản ghi chức năng PRO với data đầy đủ (G5: nơi đào tạo, năm tốt nghiệp từ lớp); API bản ghi thấy được', async () => {
    const e = await makeEmployee();
    const c = await create(body(e, 'CHUYEN_MON', THS()));
    expect(c.linkStatus).toBe('LINKED');
    const [r] = await records(e, w.proFn);
    expect(r.data).toEqual({ loai_bang: w.item.THS, chuyen_nganh: 'Quản lý bệnh viện', noi_dao_tao: 'ĐH Y tế công cộng', nam_tot_nghiep: 2024 });
    expect(c.linkedRecord.id).toBe(r.id);
    const api = await user.agent.get(`/api/employees/${e}/records?functionId=${w.proFn}`);
    expect(api.body.data).toHaveLength(1);
    expect(api.body.data[0].data.nam_tot_nghiep).toBe(2024);
    const stored = await getDb().selectFrom('function_records').select('search_text').where('id', '=', r.id).executeTakeFirstOrThrow();
    expect(stored.search_text).toContain('quan ly benh vien');
  });

  it('LY_LUAN_CHINH_TRI → bản ghi chức năng POLITICAL; CHUNG_CHI_QUAN_LY → "Chứng chỉ quản lý" (ngay_cap = endDate); CHUNG_CHI_KHAC → không bản ghi', async () => {
    const e = await makeEmployee();
    await create(body(e, 'LY_LUAN_CHINH_TRI', { trinh_do: w.item.TRUNG_CAP }));
    expect((await records(e, w.politicalFn))[0].data).toEqual({ trinh_do: w.item.TRUNG_CAP, noi_dao_tao: 'ĐH Y tế công cộng', nam_tot_nghiep: 2024 });
    await create(body(e, 'CHUNG_CHI_QUAN_LY', { loai_chung_chi: w.item.QLNN_CV }));
    expect((await records(e, w.certFn))[0].data).toEqual({ loai_chung_chi: w.item.QLNN_CV, noi_cap: 'ĐH Y tế công cộng', ngay_cap: '2024-06-30' });
    const other = await create(body(e, 'CHUNG_CHI_KHAC', {}));
    expect(other).toMatchObject({ linkStatus: 'NO_LINK', linkedRecord: null });
    expect(await records(e, w.proFn)).toHaveLength(0);
  });

  it('2 lớp chuyên môn → 2 bản ghi', async () => {
    const e = await makeEmployee();
    await create(body(e, 'CHUYEN_MON', { loai_bang: w.item.DAIHOC, chuyen_nganh: 'Y đa khoa' }, { className: 'Đại học' }));
    await create(body(e, 'CHUYEN_MON', THS(), { className: 'Thạc sĩ' }));
    const list = await records(e, w.proFn);
    expect(list.map((r) => r.data.loai_bang)).toEqual([w.item.DAIHOC, w.item.THS]);
  });

  it('sửa lớp → cập nhật bản ghi (version + 1), giữ giá trị Tệp; sửa trường không liên quan → bản ghi không đổi', async () => {
    const e = await makeEmployee();
    const c = await create(body(e, 'CHUYEN_MON', THS()));
    const [r] = await records(e, w.proFn);
    const file = await getDb().insertInto('files').values({ uuid: 'u-sync-1', original_name: 'bang.pdf', mime: 'application/pdf', size: 3, kind: 'ATTACHMENT', record_id: r.id }).returning('id').executeTakeFirstOrThrow();
    await getDb().updateTable('function_records').set({ data: JSON.stringify({ ...r.data, tep: file.id }) }).where('id', '=', r.id).execute();

    const edited = await patch(c.id, 1, { schoolName: 'ĐH Dược', linkData: { loai_bang: w.item.DAIHOC, chuyen_nganh: 'Dược' } });
    const [after] = await records(e, w.proFn);
    expect(after).toMatchObject({ id: r.id, version: 2 });
    expect(after.data).toEqual({ loai_bang: w.item.DAIHOC, chuyen_nganh: 'Dược', noi_dao_tao: 'ĐH Dược', nam_tot_nghiep: 2024, tep: file.id });
    expect(edited.linkedRecord.id).toBe(r.id);

    await patch(c.id, 2, { cost: 10 });
    expect((await records(e, w.proFn))[0].version).toBe(2);
    const audited = await getDb().selectFrom('audit_logs').select('after').where('entity', '=', 'record').where('action', '=', 'UPDATE').where('entity_id', '=', r.id).executeTakeFirstOrThrow();
    expect(JSON.parse(audited.after as string).trainingCourseId).toBe(c.id);
  });

  it('đổi loại hình CHUYEN_MON → LY_LUAN_CHINH_TRI: xóa mềm bản ghi cũ (audit lý do), tạo bản ghi mới; → CHUNG_CHI_KHAC chỉ xóa mềm', async () => {
    const e = await makeEmployee();
    const c = await create(body(e, 'CHUYEN_MON', THS()));
    const oldId = c.linkedRecord.id;
    const moved = await patch(c.id, 1, { typeItemId: w.type.LY_LUAN_CHINH_TRI, linkData: { trinh_do: w.item.CAO_CAP } });
    expect(moved.linkedRecord).toMatchObject({ functionId: w.politicalFn });
    expect(moved.linkedRecord.id).not.toBe(oldId);
    expect(await records(e, w.proFn)).toHaveLength(0);
    const old = await getDb().selectFrom('function_records').select('deleted_at').where('id', '=', oldId).executeTakeFirstOrThrow();
    expect(old.deleted_at).not.toBeNull();
    const log = await getDb().selectFrom('audit_logs').select('after').where('entity', '=', 'record').where('action', '=', 'DELETE').where('entity_id', '=', oldId).executeTakeFirstOrThrow();
    expect(JSON.parse(log.after as string)).toMatchObject({ reason: 'đổi loại hình lớp đào tạo', trainingCourseId: c.id });

    const none = await patch(c.id, 2, { typeItemId: w.type.CHUNG_CHI_KHAC, linkData: {} });
    expect(none).toMatchObject({ linkStatus: 'NO_LINK', linkedRecord: null });
    expect(await records(e, w.politicalFn)).toHaveLength(0);
  });

  it('completed tắt → xóa mềm bản ghi (NOT_COMPLETED); bật lại → tạo bản ghi mới', async () => {
    const e = await makeEmployee();
    const c = await create(body(e, 'CHUYEN_MON', THS()));
    const off = await patch(c.id, 1, { completed: false });
    expect(off).toMatchObject({ linkStatus: 'NOT_COMPLETED', linkedRecord: null });
    expect(await records(e, w.proFn)).toHaveLength(0);
    const on = await patch(c.id, 2, { completed: true });
    expect(on.linkStatus).toBe('LINKED');
    expect(await records(e, w.proFn)).toHaveLength(1);
    expect((await patch(c.id, 3, { completed: true, linkData: {} }, 400)).error.details['linkData.loai_bang']).toBeDefined();
  });

  it('G5: ngày kết thúc trống → giữ nam_tot_nghiep từ linkData; có ngày kết thúc → giá trị của lớp thắng; tên trường lớp trống → giữ noi_dao_tao nhập tay', async () => {
    const e = await makeEmployee();
    await create(body(e, 'CHUYEN_MON', { ...THS(), nam_tot_nghiep: 2010, noi_dao_tao: 'Nhập tay' }, { endDate: null, schoolName: null, className: 'a' }));
    await create(body(e, 'CHUYEN_MON', { ...THS(), nam_tot_nghiep: 2010, noi_dao_tao: 'Nhập tay' }, { className: 'b' }));
    const [first, second] = await records(e, w.proFn);
    expect(first.data).toMatchObject({ nam_tot_nghiep: 2010, noi_dao_tao: 'Nhập tay' });
    expect(second.data).toMatchObject({ nam_tot_nghiep: 2024, noi_dao_tao: 'ĐH Y tế công cộng' });
  });

  it('chức năng đích đang tắt vẫn nhận bản ghi liên kết', async () => {
    const e = await makeEmployee();
    await getDb().updateTable('functions').set({ is_active: 0 }).where('id', '=', w.proFn).execute();
    try {
      await create(body(e, 'CHUYEN_MON', THS()));
    } finally {
      await getDb().updateTable('functions').set({ is_active: 1 }).where('id', '=', w.proFn).execute();
    }
    expect(await records(e, w.proFn)).toHaveLength(1);
  });

  it('NO_TARGET + lớp đã hoàn thành → 409 TRAINING_LINK_UNAVAILABLE, không ghi gì; chưa hoàn thành vẫn lưu được', async () => {
    const e = await makeEmployee();
    const saved = await getDb().selectFrom('criteria_sources').selectAll().where('criterion', '=', 'PRO').executeTakeFirstOrThrow();
    await getDb().deleteFrom('criteria_sources').where('criterion', '=', 'PRO').execute();
    try {
      const res = await user.agent.post('/api/training-courses').send(body(e, 'CHUYEN_MON', THS(), { className: 'Không đích' }));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('TRAINING_LINK_UNAVAILABLE');
      expect(res.body.error.message).toContain("Chưa cấu hình nơi nhận cho loại hình 'Đào tạo chuyên môn'");
      expect(await getDb().selectFrom('training_courses').select('id').where('class_name', '=', 'Không đích').execute()).toHaveLength(0);
      const draft = await create(body(e, 'CHUYEN_MON', {}, { className: 'Nháp', completed: false }));
      expect(draft.linkStatus).toBe('NOT_COMPLETED');
    } finally {
      await getDb().insertInto('criteria_sources').values(saved).execute();
    }
  });

  it('lỗi bản ghi → ROLLBACK cả lớp và bản ghi đã tạo trước đó trong lệnh; UNIQUE liên kết: 2 lớp không cùng trỏ 1 bản ghi', async () => {
    const e = await makeEmployee();
    const c = await create(body(e, 'CHUYEN_MON', THS()));
    const before = await getDb().selectFrom('audit_logs').select('id').execute();
    const bad = await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 1, linkData: { loai_bang: w.item.THS, chuyen_nganh: 'x'.repeat(600) } });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details['linkData.chuyen_nganh']).toBeDefined();
    expect((await getDb().selectFrom('audit_logs').select('id').execute()).length).toBe(before.length);
    expect((await records(e, w.proFn))[0].version).toBe(1);

    const second = await create(body(e, 'CHUNG_CHI_KHAC', {}, { employeeId: e }));
    await expect(getDb().updateTable('training_courses').set({ linked_record_id: c.linkedRecord.id }).where('id', '=', second.id).execute()).rejects.toThrow(/UNIQUE/);
  });
});

describe('DT-US4: PUT link-config đồng bộ lại', () => {
  it('đổi ánh xạ → bản ghi của các lớp đã hoàn thành được ghi lại trong cùng transaction (resynced/unchanged)', async () => {
    const e = await makeEmployee();
    const c = await create(body(e, 'CHUYEN_MON', THS()));
    await create(body(e, 'CHUYEN_MON', THS(), { completed: false, className: 'Chưa xong' }));
    const res = await putMap('CHUYEN_MON', { SCHOOL: 'so_van_bang', END_YEAR: 'nam_tot_nghiep' });
    expect(res.status, res.text).toBe(200);
    expect(res.body.resynced).toBeGreaterThanOrEqual(1);
    const rec = (await records(e, w.proFn)).find((r) => r.id === c.linkedRecord.id)!;
    expect(rec.data).toMatchObject({ so_van_bang: 'ĐH Y tế công cộng', nam_tot_nghiep: 2024 });
    expect(rec.data.noi_dao_tao).toBeUndefined();
    expect(rec.version).toBe(2);
    const again = await putMap('CHUYEN_MON', { SCHOOL: 'so_van_bang', END_YEAR: 'nam_tot_nghiep' });
    expect(again.body.resynced).toBe(0);
    expect(again.body.unchanged).toBeGreaterThanOrEqual(1);
    expect((await putMap('CHUYEN_MON', { SCHOOL: 'noi_dao_tao', END_YEAR: 'nam_tot_nghiep' })).status).toBe(200);
  });

  it('lỗi đồng bộ lại → 409 TRAINING_RESYNC_FAILED, không đổi cấu hình lẫn bản ghi nào', async () => {
    const e = await makeEmployee();
    await create(body(e, 'LY_LUAN_CHINH_TRI', { trinh_do: w.item.TRUNG_CAP }));
    const short = (await user.agent.get('/api/training/link-config')).body.data.find((i: { typeCode: string }) => i.typeCode === 'LY_LUAN_CHINH_TRI');
    const created = await admin.agent.post(`/api/functions/${w.politicalFn}/fields`).send({ key: 'ma', label: 'Mã', type: 'text', options: { maxLength: 5 } });
    expect(created.status, created.text).toBe(201);
    const res = await putMap('LY_LUAN_CHINH_TRI', { SCHOOL: 'ma', END_YEAR: 'nam_tot_nghiep' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TRAINING_RESYNC_FAILED');
    expect(res.body.error.details).toMatchObject({ courseId: expect.any(Number), staffCode: expect.any(String) });
    const config = (await user.agent.get('/api/training/link-config')).body.data.find((i: { typeCode: string }) => i.typeCode === 'LY_LUAN_CHINH_TRI');
    expect(config.fieldMap).toEqual(short.fieldMap);
    expect(config.isDefault).toBe(short.isDefault);
    expect((await records(e, w.politicalFn))[0]).toMatchObject({ version: 1, data: expect.objectContaining({ noi_dao_tao: 'ĐH Y tế công cộng' }) });
    expect(await getDb().selectFrom('audit_logs').select('id').where('entity', '=', 'trainingLinkConfig').where('after', 'like', '%"ma"%').execute()).toHaveLength(0);
    expect(await fieldId(w.politicalFn, 'ma')).toBeGreaterThan(0);
  });
});

describe('DT-US4: rà soát tiêu chuẩn quy hoạch dùng bậc từ lớp đào tạo', () => {
  it('thêm lớp ThS → tiêu chí PRO từ FAIL (Đại học) sang PASS; lớp ThS chuyển chưa hoàn thành → quay lại FAIL', async () => {
    const db = getDb();
    const e = await makeEmployee();
    const position = (await db.insertInto('lookup_items').values({ type: 'POSITION', code: 'TRKHOA', name: 'Trưởng khoa', rank_level: 3 }).returning('id').executeTakeFirstOrThrow()).id;
    await db.insertInto('planning_entries').values({ employee_id: e, slot: 1, position_id: position, department_id: w.deptId, term_start_year: 2000, term_end_year: 2100 }).execute();
    const std = await admin.agent.put(`/api/position-standards/${position}`).send({
      proOptions: [{ minItemId: w.item.THS, majorItemIds: [] }], minPoliticalItemId: null, certAnyItemIds: [], certAllItemIds: [], requireLowerExperience: false, minLowerYears: 0,
    });
    expect(std.status, std.text).toBe(200);
    const pro = async () => {
      const res = await user.agent.get(`/api/appointment/review?positionId=${position}&departmentId=${w.deptId}`);
      expect(res.status, res.text).toBe(200);
      const all = [...res.body.qualified.sameDepartment, ...res.body.qualified.equivalentElsewhere, ...res.body.notQualified] as { staffCode: string; criteria: { key: string; status: string }[] }[];
      return all.find((p) => p.staffCode === `S${counter}`)!.criteria.find((c) => c.key === 'PRO')!.status;
    };
    await create(body(e, 'CHUYEN_MON', { loai_bang: w.item.DAIHOC, chuyen_nganh: 'Y đa khoa' }, { className: 'Đại học' }));
    expect(await pro()).toBe('FAIL');
    const ths = await create(body(e, 'CHUYEN_MON', THS(), { className: 'Thạc sĩ' }));
    expect(await pro()).toBe('PASS');
    await patch(ths.id, 1, { completed: false });
    expect(await pro()).toBe('FAIL');
  });
});
