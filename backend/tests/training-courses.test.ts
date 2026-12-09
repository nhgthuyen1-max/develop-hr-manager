import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { releaseImport, tryAcquireImport } from '../src/lib/write-gate';
import { createTestContext, TestContext } from './helpers';
import { liveRecords, setupTrainingWorld, TrainingWorld } from './training-helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let w: TrainingWorld;

const valid = (over: Record<string, unknown> = {}) => ({
  employeeId: w.employeeA, typeItemId: w.type.CHUYEN_MON, className: 'Cao học Quản lý bệnh viện', startDate: '2022-09-01', endDate: '2024-06-30',
  schoolName: 'ĐH Y tế công cộng', cost: 45000000, dossierDate: '2022-07-15', completed: true,
  linkData: { loai_bang: w.item.THS, chuyen_nganh: 'Quản lý bệnh viện' }, ...over,
});
const create = (body: object, agent = user.agent) => agent.post('/api/training-courses').send(body);
const created = async (over: Record<string, unknown> = {}) => {
  const res = await create(valid(over));
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const errorKeys = (res: { body: { error: { details?: object } } }) => Object.keys(res.body.error.details ?? {});

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  w = await setupTrainingWorld(admin);
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('DT-US3: POST /api/training-courses', () => {
  it('201 trả đủ trường, linkStatus LINKED, bản ghi liên kết; USER cũng thêm được', async () => {
    const body = await created();
    expect(body).toMatchObject({
      employeeId: w.employeeA, staffCode: 'T001', fullName: 'Người T001', type: { id: w.type.CHUYEN_MON, code: 'CHUYEN_MON', name: 'Đào tạo chuyên môn' },
      className: 'Cao học Quản lý bệnh viện', startDate: '2022-09-01', endDate: '2024-06-30', schoolName: 'ĐH Y tế công cộng', cost: 45000000,
      dossierDate: '2022-07-15', completed: true, linkStatus: 'LINKED', version: 1,
      linkData: { loai_bang: w.item.THS, chuyen_nganh: 'Quản lý bệnh viện' },
      linkedRecord: { id: expect.any(Number), functionId: w.proFn, functionName: 'Trình độ chuyên môn' },
    });
    expect((await admin.agent.get(`/api/training-courses/${body.id}`)).body).toEqual(body);
  });

  it('chỉ trường bắt buộc: className + typeItemId + employeeId (loại không liên kết) → 201 NO_LINK, completed mặc định true', async () => {
    const res = await create({ employeeId: w.employeeB, typeItemId: w.type.CHUNG_CHI_KHAC, className: 'Tiếng Anh B1' }, admin.agent);
    expect(res.status, res.text).toBe(201);
    expect(res.body).toMatchObject({ completed: true, linkStatus: 'NO_LINK', linkedRecord: null, startDate: null, cost: null, linkData: {} });
  });

  it('400 theo khóa: thiếu trường bắt buộc', async () => {
    const res = await create({});
    expect(res.status).toBe(400);
    expect(errorKeys(res)).toEqual(expect.arrayContaining(['employeeId', 'typeItemId', 'className']));
  });

  it('400 theo khóa: độ dài, chi phí, ngày', async () => {
    const bad = async (over: Record<string, unknown>, key: string) => {
      const res = await create(valid(over));
      expect(res.status, JSON.stringify(over)).toBe(400);
      expect(errorKeys(res), res.text).toContain(key);
    };
    await bad({ className: 'a'.repeat(301) }, 'className');
    await bad({ className: '   ' }, 'className');
    await bad({ schoolName: 'a'.repeat(301) }, 'schoolName');
    await bad({ cost: -1 }, 'cost');
    await bad({ cost: 1.5 }, 'cost');
    await bad({ cost: 10 ** 12 + 1 }, 'cost');
    await bad({ startDate: '2022-13-01' }, 'startDate');
    await bad({ startDate: '2023-02-29' }, 'startDate');
    await bad({ startDate: '1949-12-31' }, 'startDate');
    await bad({ endDate: '2101-01-01' }, 'endDate');
    await bad({ dossierDate: '01/07/2022' }, 'dossierDate');
    await bad({ endDate: '2022-08-31' }, 'endDate'); // trước ngày bắt đầu 2022-09-01
    await bad({ completed: 'yes' }, 'completed');
  });

  it('ngày kết thúc bằng ngày bắt đầu hợp lệ; ngày kết thúc thông báo đúng lý do', async () => {
    expect((await create(valid({ endDate: '2022-09-01', linkData: { loai_bang: w.item.DAIHOC, chuyen_nganh: 'Y' } }))).status).toBe(201);
    const res = await create(valid({ endDate: '2022-08-31' }));
    expect(res.body.error.details.endDate).toBe('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu');
  });

  it('400 typeItemId: không thuộc LOAI_HINH_DAO_TAO / đang ẩn / đã xóa', async () => {
    const hidden = (await getDb().insertInto('lookup_items').values({ type: 'LOAI_HINH_DAO_TAO', code: 'AN', name: 'Ẩn', is_active: 0 }).returning('id').executeTakeFirstOrThrow()).id;
    const removed = (await getDb().insertInto('lookup_items').values({ type: 'LOAI_HINH_DAO_TAO', code: 'XOA', name: 'Xóa', deleted_at: '2026-01-01T00:00:00Z' }).returning('id').executeTakeFirstOrThrow()).id;
    for (const id of [w.item.THS, hidden, removed, 999999]) {
      const res = await create(valid({ typeItemId: id }));
      expect(res.status, String(id)).toBe(400);
      expect(errorKeys(res)).toContain('typeItemId');
    }
  });

  it('404: nhân sự không tồn tại hoặc đã xóa', async () => {
    expect((await create(valid({ employeeId: 999999 }))).status).toBe(404);
    const gone = (await getDb().insertInto('employees').values({
      full_name: 'Đã xóa', staff_code: 'T999', gender: 'MALE', date_of_birth: '1990-01-01', unit_id: w.unitId, department_id: w.deptId,
      employee_type_id: (await getDb().selectFrom('lookup_items').select('id').where('code', '=', 'TVC').executeTakeFirstOrThrow()).id, deleted_at: '2026-01-01T00:00:00Z',
    }).returning('id').executeTakeFirstOrThrow()).id;
    expect((await create(valid({ employeeId: gone }))).status).toBe(404);
  });

  it('linkData: lỗi theo linkData.<key> (bắt buộc, mục sai danh mục, khóa lạ, tệp)', async () => {
    const bad = async (linkData: object, key: string, over: Record<string, unknown> = {}) => {
      const res = await create(valid({ linkData, ...over }));
      expect(res.status, JSON.stringify(linkData)).toBe(400);
      expect(errorKeys(res), res.text).toContain(key);
      return res;
    };
    const missing = await bad({ chuyen_nganh: 'Y' }, 'linkData.loai_bang');
    expect(missing.body.error.details['linkData.loai_bang']).toBe('Loại bằng là bắt buộc');
    await bad({ loai_bang: w.item.TRUNG_CAP, chuyen_nganh: 'Y' }, 'linkData.loai_bang'); // mục của danh mục khác
    await bad({ loai_bang: w.item.THS }, 'linkData.chuyen_nganh');
    await bad({ loai_bang: w.item.THS, chuyen_nganh: 'Y', so_van_bang: 5 }, 'linkData.so_van_bang');
    await bad({ loai_bang: w.item.THS, chuyen_nganh: 'Y', khong_co: 'x' }, 'linkData.khong_co');
    await bad({ loai_bang: w.item.THS, chuyen_nganh: 'Y', tep: 1 }, 'linkData.tep');
    // Năm tốt nghiệp là trường ánh xạ (END_YEAR): lỗi hiện ở khóa của lớp khi ngày kết thúc trống; có ngày kết thúc thì giá trị của lớp thắng.
    await bad({ loai_bang: w.item.THS, chuyen_nganh: 'Y', nam_tot_nghiep: 2020.5 }, 'endDate', { endDate: null });
    expect((await create(valid({ linkData: { loai_bang: w.item.THS, chuyen_nganh: 'Y', nam_tot_nghiep: 2020.5 } }))).status).toBe(201);
    expect((await create(valid({ linkData: 'x' }))).status).toBe(400);
  });

  it('lỗi ở trường ánh xạ (số văn bằng... bắt buộc ở trường mapped) trả về khóa của lớp', async () => {
    // Nơi đào tạo (noi_dao_tao) là trường ánh xạ SCHOOL; đặt bắt buộc rồi bỏ trống ở cả lớp và linkData.
    const field = await getDb().selectFrom('function_fields').select('id').where('function_id', '=', w.proFn).where('key', '=', 'noi_dao_tao').executeTakeFirstOrThrow();
    await getDb().updateTable('function_fields').set({ required: 1 }).where('id', '=', field.id).execute();
    const res = await create(valid({ schoolName: null }));
    await getDb().updateTable('function_fields').set({ required: 0 }).where('id', '=', field.id).execute();
    expect(res.status, res.text).toBe(400);
    expect(errorKeys(res)).toContain('schoolName');
  });

  it('lớp chưa hoàn thành: không bắt buộc linkData nhưng vẫn kiểm tra kiểu; không sinh bản ghi', async () => {
    const before = (await liveRecords(w.employeeB, w.proFn)).length;
    const res = await create(valid({ employeeId: w.employeeB, completed: false, linkData: {} }), admin.agent);
    expect(res.status, res.text).toBe(201);
    expect(res.body).toMatchObject({ completed: false, linkStatus: 'NOT_COMPLETED', linkedRecord: null });
    expect((await liveRecords(w.employeeB, w.proFn)).length).toBe(before);
    const wrongType = await create(valid({ completed: false, linkData: { so_van_bang: 5 } }));
    expect(wrongType.status).toBe(400);
    expect(errorKeys(wrongType)).toContain('linkData.so_van_bang');
  });

  it('loại không liên kết mà gửi linkData khác {} → 400 linkData', async () => {
    const res = await create(valid({ typeItemId: w.type.CHUNG_CHI_KHAC }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.linkData).toBe('Loại hình này không liên kết sang hồ sơ');
    expect((await create(valid({ typeItemId: w.type.CHUNG_CHI_KHAC, linkData: {} }))).status).toBe(201);
    // Loại do ADMIN thêm (J1) cũng không liên kết.
    const extra = await admin.agent.post('/api/lookups/LOAI_HINH_DAO_TAO').send({ code: 'NGOAI_NGU', name: 'Ngoại ngữ' });
    expect(extra.status, extra.text).toBe(201);
    expect((await create(valid({ typeItemId: extra.body.id, linkData: { x: 1 } }))).status).toBe(400);
    expect((await create(valid({ typeItemId: extra.body.id, linkData: {} }))).body.linkStatus).toBe('NO_LINK');
  });

  it('401 chưa đăng nhập; 403 thiếu CSRF; 503 khi cổng ghi đóng', async () => {
    expect((await create(valid(), ctx.anonymous())).status).toBe(401);
    expect((await user.agent.post('/api/training-courses').set('X-Requested-With', '').send(valid())).status).toBe(403);
    expect(tryAcquireImport({ userId: admin.userId, importedBy: 'test', importJobId: 'job' }).ok).toBe(true);
    try {
      const res = await create(valid());
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('IMPORT_IN_PROGRESS');
    } finally {
      releaseImport();
    }
  });

  it('audit: CREATE entity trainingCourse kèm employee_id; bản ghi liên kết audit entity record kèm trainingCourseId', async () => {
    const body = await created({ className: 'Lớp audit' });
    const logs = await getDb().selectFrom('audit_logs').select(['entity', 'action', 'employee_id', 'after', 'entity_id']).orderBy('id').execute();
    const course = logs.find((l) => l.entity === 'trainingCourse' && l.entity_id === body.id)!;
    expect(course).toMatchObject({ action: 'CREATE', employee_id: w.employeeA });
    const record = logs.find((l) => l.entity === 'record' && l.entity_id === body.linkedRecord.id)!;
    expect(record.action).toBe('CREATE');
    expect(JSON.parse(record.after as string).trainingCourseId).toBe(body.id);
  });
});

describe('DT-US3: PATCH /api/training-courses/:id', () => {
  it('200: sửa trường, version + 1; USER sửa được; audit UPDATE chỉ trường đổi', async () => {
    const c = await created({ className: 'Lớp sửa' });
    const res = await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 1, className: 'Lớp sửa 2', cost: 100 });
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({ className: 'Lớp sửa 2', cost: 100, version: 2, schoolName: 'ĐH Y tế công cộng', linkStatus: 'LINKED' });
    const log = await getDb().selectFrom('audit_logs').select(['before', 'after']).where('entity', '=', 'trainingCourse').where('action', '=', 'UPDATE').where('entity_id', '=', c.id).executeTakeFirstOrThrow();
    expect(Object.keys(JSON.parse(log.after as string)).sort()).toEqual(['className', 'cost']);
  });

  it('không có thay đổi → 200, không tăng version, không audit', async () => {
    const c = await created({ className: 'Lớp không đổi' });
    const logsBefore = (await getDb().selectFrom('audit_logs').select('id').execute()).length;
    const res = await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 1, className: c.className, linkData: c.linkData, completed: true });
    expect(res.status, res.text).toBe(200);
    expect(res.body.version).toBe(1);
    expect((await getDb().selectFrom('audit_logs').select('id').execute()).length).toBe(logsBefore);
  });

  it('409 VERSION_CONFLICT khi version cũ; 404 lớp không có/đã xóa; 400 lỗi theo khóa; không đổi nhân sự', async () => {
    const c = await created({ className: 'Lớp xung đột' });
    expect((await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 1, cost: 5 })).status).toBe(200);
    const stale = await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 1, cost: 6 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    expect((await user.agent.patch('/api/training-courses/999999').send({ version: 1, cost: 6 })).status).toBe(404);
    await getDb().updateTable('training_courses').set({ deleted_at: '2026-01-01T00:00:00Z' }).where('id', '=', (await created({ className: 'Sẽ xóa' })).id).execute();
    const bad = await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 2, endDate: '2000-01-01' });
    expect(bad.status).toBe(400);
    expect(errorKeys(bad)).toContain('endDate');
    expect((await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 2, cost: -3 })).status).toBe(400);
    expect((await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 2 , employeeId: w.employeeB })).status).toBe(400);
    expect((await user.agent.patch(`/api/training-courses/${c.id}`).send({ cost: 1 })).status).toBe(400); // thiếu version
    expect((await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 2, typeItemId: w.item.THS })).status).toBe(400);
  });

  it('linkData khi sửa: lỗi theo linkData.<key>, 400 không làm đổi gì (ROLLBACK)', async () => {
    const c = await created({ className: 'Lớp rollback' });
    const res = await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: 1, className: 'Đổi tên', linkData: { loai_bang: w.item.THS } });
    expect(res.status).toBe(400);
    expect(errorKeys(res)).toContain('linkData.chuyen_nganh');
    const after = (await admin.agent.get(`/api/training-courses/${c.id}`)).body;
    expect(after).toMatchObject({ className: 'Lớp rollback', version: 1 });
  });
});

describe('DT-US3: GET', () => {
  it('GET /api/employees/:id/training-courses: lớp chưa xóa, ngày bắt đầu giảm dần (trống cuối), rồi id; 404; 401', async () => {
    const owner = (await getDb().insertInto('employees').values({
      full_name: 'Người C', staff_code: 'T003', gender: 'MALE', date_of_birth: '1990-01-01', unit_id: w.unitId, department_id: w.deptId,
      employee_type_id: (await getDb().selectFrom('lookup_items').select('id').where('code', '=', 'TVC').executeTakeFirstOrThrow()).id,
    }).returning('id').executeTakeFirstOrThrow()).id;
    const other = (id: number, name: string, startDate: string | null) =>
      create({ employeeId: owner, typeItemId: w.type.CHUNG_CHI_KHAC, className: name, startDate, endDate: null }, admin.agent).then((r) => { expect(r.status, r.text).toBe(201); return r.body.id as number; });
    const old = await other(owner, 'Cũ', '2020-01-01');
    const blank1 = await other(owner, 'Trống 1', null);
    const recent = await other(owner, 'Mới', '2023-05-01');
    const blank2 = await other(owner, 'Trống 2', null);
    const deleted = await other(owner, 'Đã xóa', '2024-01-01');
    await getDb().updateTable('training_courses').set({ deleted_at: '2026-01-01T00:00:00Z' }).where('id', '=', deleted).execute();
    const res = await user.agent.get(`/api/employees/${owner}/training-courses`);
    expect(res.status, res.text).toBe(200);
    expect(res.body.data.map((c: { id: number }) => c.id)).toEqual([recent, old, blank1, blank2]);
    expect((await user.agent.get('/api/employees/999999/training-courses')).status).toBe(404);
    expect((await ctx.anonymous().get(`/api/employees/${owner}/training-courses`)).status).toBe(401);
    expect((await user.agent.get(`/api/training-courses/${deleted}`)).status).toBe(404);
  });
});
