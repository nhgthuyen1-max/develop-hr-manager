import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let employeeId: number;

interface Fn { id: number; level: number; school: number; year: number; yearFloat: number; date: number; file: number; attr: number; other: number }
let pro: Fn;
let political: Fn;
let cert: Fn;
let spare: Fn;

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const field = async (fnId: number, key: string, label: string, type: string, options?: object) => (await post(`/api/functions/${fnId}/fields`, { key, label, type, options })).id as number;
const putMap = (code: string, fieldMap: object, agent = admin.agent) => agent.put(`/api/training/link-config/${code}`).send({ fieldMap });
const getConfig = async (agent = admin.agent) => {
  const res = await agent.get('/api/training/link-config');
  expect(res.status, res.text).toBe(200);
  return Object.fromEntries((res.body.data as { typeCode: string }[]).map((r) => [r.typeCode, r])) as Record<string, any>;
};
const putSource = (criterion: string, f: Fn) => admin.agent.put(`/api/planning/criteria-sources/${criterion}`).send({ functionId: f.id, fieldId: f.level, ranks: [] });
const remove = async (entity: 'field' | 'function', id: number) => {
  const step1 = await admin.agent.post('/api/delete-requests').send({ entity, id });
  expect(step1.status, step1.text).toBe(200);
  return admin.agent.delete(`/api/${entity === 'field' ? 'fields' : 'functions'}/${id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
};

/** Tạo chức năng đích: trường mức (danh mục), nơi đào tạo (text), năm (số nguyên), số thực, ngày, tệp, thông tin theo liên kết. */
async function makeTarget(name: string, keys: { school: string; year: string; date: string }): Promise<Fn> {
  const id = (await post('/api/functions', { name })).id as number;
  const catalog = await post('/api/lookup-catalogs', { name: `Loại ${name}` });
  await post(`/api/lookups/${catalog.code}`, { code: 'A', name: 'A' });
  const level = await field(id, 'muc', 'Mức', 'lookup', { lookupType: catalog.code });
  return {
    id, level,
    school: await field(id, keys.school, 'Nơi', 'text'),
    year: await field(id, keys.year, 'Năm', 'number', { integer: true }),
    yearFloat: await field(id, 'diem', 'Điểm', 'number'),
    date: await field(id, keys.date, 'Ngày', 'date'),
    file: await field(id, 'tep', 'Tệp', 'file'),
    attr: 0,
    other: await field(id, 'ghi_chu', 'Ghi chú', 'text'),
  };
}

/** Bản ghi liên kết giả: bản ghi chức năng + lớp đào tạo trỏ tới nó. */
async function link(typeCode: string, fnId: number): Promise<{ courseId: number; recordId: number }> {
  const db = getDb();
  const record = await db.insertInto('function_records').values({ function_id: fnId, employee_id: employeeId, data: '{}' }).returning('id').executeTakeFirstOrThrow();
  const typeItem = await db.selectFrom('lookup_items').select('id').where('type', '=', 'LOAI_HINH_DAO_TAO').where('code', '=', typeCode).executeTakeFirstOrThrow();
  const course = await db.insertInto('training_courses').values({
    employee_id: employeeId, type_item_id: typeItem.id, class_name: 'Lớp', linked_record_id: record.id, link_status: 'LINKED',
  }).returning('id').executeTakeFirstOrThrow();
  return { courseId: course.id, recordId: record.id };
}
const unlink = (courseId: number) => getDb().updateTable('training_courses').set({ deleted_at: '2026-01-01T00:00:00Z' }).where('id', '=', courseId).execute();

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'A' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'K' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  employeeId = (await db.insertInto('employees').values({
    full_name: 'Người A', staff_code: 'L1', gender: 'MALE', date_of_birth: '1990-01-01', unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
  }).returning('id').executeTakeFirstOrThrow()).id;
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('DT-B04: GET /api/training/link-config', () => {
  it('chưa cấu hình: 3 dòng NO_TARGET kèm lý do; mọi vai trò đọc được; chưa đăng nhập → 401', async () => {
    const config = await getConfig(user.agent);
    expect(Object.keys(config)).toEqual(['CHUYEN_MON', 'LY_LUAN_CHINH_TRI', 'CHUNG_CHI_QUAN_LY']);
    expect(config.CHUYEN_MON).toMatchObject({ status: 'NO_TARGET', target: null, targetDefinition: null, formFields: [], linkedCount: 0, isDefault: true, fieldMap: {} });
    expect(config.CHUYEN_MON.reason).toContain('Trình độ chuyên môn');
    expect(config.LY_LUAN_CHINH_TRI.reason).toContain('Lý luận chính trị');
    expect(config.CHUNG_CHI_QUAN_LY.reason).toContain('Chứng chỉ quản lý');
    expect((await ctx.anonymous().get('/api/training/link-config')).status).toBe(401);
  });

  it('PUT khi loại hình chưa có đích → 409 TRAINING_LINK_UNAVAILABLE', async () => {
    const res = await putMap('CHUYEN_MON', {});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TRAINING_LINK_UNAVAILABLE');
  });

  it('đích lấy từ PRO/POLITICAL/chức năng "Chứng chỉ quản lý"; ánh xạ mặc định G5 isDefault; formFields bỏ tệp/trường ánh xạ, trường mức đứng đầu', async () => {
    pro = await makeTarget('Trình độ chuyên môn', { school: 'noi_dao_tao', year: 'nam_tot_nghiep', date: 'ngay_cap' });
    political = await makeTarget('Lý luận', { school: 'noi_dao_tao', year: 'nam_tot_nghiep', date: 'ngay_cap' });
    cert = await makeTarget('Chứng chỉ quản lý', { school: 'noi_cap', year: 'nam', date: 'ngay_cap' });
    spare = await makeTarget('Chức năng khác', { school: 'noi_dao_tao', year: 'nam_tot_nghiep', date: 'ngay' });
    expect((await putSource('PRO', pro)).status).toBe(200);
    expect((await putSource('POLITICAL', political)).status).toBe(200);
    const config = await getConfig();
    expect(config.CHUYEN_MON).toMatchObject({
      status: 'OK', reason: null, isDefault: true, linkedCount: 0,
      target: { functionId: pro.id, functionName: 'Trình độ chuyên môn', levelFieldKey: 'muc', levelFieldLabel: 'Mức' },
      fieldMap: { SCHOOL: 'noi_dao_tao', END_YEAR: 'nam_tot_nghiep' },
    });
    expect(config.CHUYEN_MON.formFields.map((f: { key: string }) => f.key)).toEqual(['muc', 'diem', 'ngay_cap', 'ghi_chu']);
    expect(config.CHUYEN_MON.formFields[0].isLevel).toBe(true);
    expect(config.LY_LUAN_CHINH_TRI.target.functionId).toBe(political.id);
    expect(config.CHUNG_CHI_QUAN_LY).toMatchObject({ status: 'OK', target: { functionId: cert.id }, fieldMap: { SCHOOL: 'noi_cap', END_DATE: 'ngay_cap' } });
    expect(config.CHUNG_CHI_QUAN_LY.fieldMap.END_YEAR).toBeUndefined(); // trường "nam" không phải khóa mặc định
  });

  it('khóa mặc định trỏ trường sai kiểu thì bị bỏ qua', async () => {
    const typo = await makeTarget('Bằng nhầm kiểu', { school: 'noi_dao_tao', year: 'nam_tot_nghiep', date: 'ngay_cap' });
    await getDb().updateTable('function_fields').set({ options: '{}' }).where('id', '=', typo.year).execute(); // số thực, không phải số nguyên
    await getDb().updateTable('criteria_sources').set({ function_id: typo.id, field_id: typo.level }).where('criterion', '=', 'POLITICAL').execute();
    expect((await getConfig()).LY_LUAN_CHINH_TRI.fieldMap).toEqual({ SCHOOL: 'noi_dao_tao' });
    await getDb().updateTable('criteria_sources').set({ function_id: political.id, field_id: political.level }).where('criterion', '=', 'POLITICAL').execute();
  });

  it('chức năng ẩn vẫn là đích; chức năng bị xóa → NO_TARGET', async () => {
    await getDb().updateTable('functions').set({ is_active: 0 }).where('id', '=', cert.id).execute();
    const hidden = (await getConfig(user.agent)).CHUNG_CHI_QUAN_LY;
    expect(hidden.status).toBe('OK');
    expect(hidden.targetDefinition).toMatchObject({ id: cert.id, isActive: false });
    expect(hidden.targetDefinition.fields.map((f: { key: string }) => f.key)).toContain('noi_cap');
    expect((await getConfig()).CHUNG_CHI_QUAN_LY.targetDefinition.id).toBe(cert.id);
    await getDb().updateTable('functions').set({ is_active: 1, name: 'Đổi tạm' }).where('id', '=', cert.id).execute();
    const lost = (await getConfig()).CHUNG_CHI_QUAN_LY;
    expect(lost.status).toBe('NO_TARGET');
    await getDb().updateTable('functions').set({ name: 'Chứng chỉ quản lý' }).where('id', '=', cert.id).execute();
  });
});

describe('DT-B04: PUT /api/training/link-config/:typeCode', () => {
  const bad = async (fieldMap: object, key: string) => {
    const res = await putMap('CHUYEN_MON', fieldMap);
    expect(res.status, res.text).toBe(400);
    expect(Object.keys(res.body.error.details ?? {}), res.text).toContain(key);
  };

  it('USER → 403; chưa đăng nhập → 401; loại hình không liên kết → 404; thiếu fieldMap → 400', async () => {
    expect((await putMap('CHUYEN_MON', {}, user.agent)).status).toBe(403);
    expect((await putMap('CHUYEN_MON', {}, ctx.anonymous())).status).toBe(401);
    expect((await putMap('CHUNG_CHI_KHAC', {})).status).toBe(404);
    expect((await admin.agent.put('/api/training/link-config/CHUYEN_MON').send({})).status).toBe(400);
    expect((await putMap('CHUYEN_MON', { LA: 'x' })).status).toBe(400);
  });

  it('400 theo khóa: không tồn tại / chức năng khác / đã xóa / sai kiểu / số không nguyên / trùng đích / trường mức', async () => {
    await bad({ SCHOOL: 'khong_co' }, 'fieldMap.SCHOOL');
    await bad({ SCHOOL: 'ghi_chu_khac' }, 'fieldMap.SCHOOL');
    await getDb().updateTable('function_fields').set({ deleted_at: '2026-01-01T00:00:00Z' }).where('id', '=', pro.other).execute();
    await bad({ CLASS_NAME: 'ghi_chu' }, 'fieldMap.CLASS_NAME');
    await getDb().updateTable('function_fields').set({ deleted_at: null }).where('id', '=', pro.other).execute();
    await bad({ START_DATE: 'noi_dao_tao' }, 'fieldMap.START_DATE');
    await bad({ SCHOOL: 'ngay_cap' }, 'fieldMap.SCHOOL');
    await bad({ END_YEAR: 'diem' }, 'fieldMap.END_YEAR');
    await bad({ END_YEAR: 'noi_dao_tao' }, 'fieldMap.END_YEAR');
    await bad({ SCHOOL: 'noi_dao_tao', CLASS_NAME: 'noi_dao_tao' }, 'fieldMap.CLASS_NAME');
    await bad({ SCHOOL: 'muc' }, 'fieldMap.SCHOOL');
    expect((await getConfig()).CHUYEN_MON.isDefault).toBe(true); // lỗi không lưu gì
  });

  it('200: lưu ánh xạ (audit, resynced 0); GET phản ánh isDefault=false, formFields bỏ trường đã ánh xạ; {} = bỏ mọi ánh xạ', async () => {
    const res = await putMap('CHUYEN_MON', { SCHOOL: 'ghi_chu', START_DATE: 'ngay_cap', END_YEAR: null });
    expect(res.status, res.text).toBe(200);
    expect(res.body).toEqual({ resynced: 0, unchanged: 0 });
    const item = (await getConfig()).CHUYEN_MON;
    expect(item).toMatchObject({ isDefault: false, fieldMap: { SCHOOL: 'ghi_chu', START_DATE: 'ngay_cap' } });
    expect(item.formFields.map((f: { key: string }) => f.key)).toEqual(['muc', 'noi_dao_tao', 'nam_tot_nghiep', 'diem']);
    const logs = await getDb().selectFrom('audit_logs').select(['entity', 'after']).where('entity', '=', 'trainingLinkConfig').execute();
    expect(logs).toHaveLength(1);
    expect((await putMap('CHUYEN_MON', {})).status).toBe(200);
    expect((await getConfig()).CHUYEN_MON).toMatchObject({ isDefault: false, fieldMap: {} });
  });

  it('khóa ánh xạ trỏ trường đã xóa về sau → bỏ khóa đó và có cảnh báo', async () => {
    expect((await putMap('CHUNG_CHI_QUAN_LY', { SCHOOL: 'ghi_chu', CLASS_NAME: 'noi_cap' })).status).toBe(200);
    await getDb().updateTable('function_fields').set({ deleted_at: '2026-01-01T00:00:00Z' }).where('id', '=', cert.other).execute();
    const item = (await getConfig()).CHUNG_CHI_QUAN_LY;
    expect(item.fieldMap).toEqual({ CLASS_NAME: 'noi_cap' });
    expect(item.warnings).toHaveLength(1);
    await getDb().updateTable('function_fields').set({ deleted_at: null }).where('id', '=', cert.other).execute();
    expect((await putMap('CHUNG_CHI_QUAN_LY', { SCHOOL: 'noi_cap', END_DATE: 'ngay_cap' })).status).toBe(200);
  });
});

describe('DT-B04: chặn thay đổi làm vỡ liên kết', () => {
  it('xóa (2 bước) trường đang được ánh xạ → 409 FIELD_IN_USE; trường không ánh xạ xóa được', async () => {
    expect((await putMap('CHUYEN_MON', { SCHOOL: 'noi_dao_tao' })).status).toBe(200);
    const blocked = await remove('field', pro.school);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('FIELD_IN_USE');
    expect(blocked.body.error.message).toContain('Liên kết đào tạo');
    expect((await remove('field', pro.other)).status).toBe(200);
  });

  it('trường ánh xạ mặc định (chưa lưu cấu hình) cũng bị chặn xóa', async () => {
    const blocked = await remove('field', political.school);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('FIELD_IN_USE');
  });

  it('đổi tên "Chứng chỉ quản lý": chưa có liên kết → 200; có liên kết → 409; lớp đã xóa không tính', async () => {
    const rename = (name: string) => admin.agent.patch(`/api/functions/${cert.id}`).send({ name });
    expect((await rename('Chứng chỉ quản lý (cũ)')).status).toBe(200);
    // sau đổi tên chức năng không còn là nguồn chứng chỉ → đổi lại để tiếp tục
    expect((await rename('Chứng chỉ quản lý')).status).toBe(200);
    const { courseId } = await link('CHUNG_CHI_QUAN_LY', cert.id);
    expect((await getConfig()).CHUNG_CHI_QUAN_LY.linkedCount).toBe(1);
    const blocked = await rename('Chứng chỉ ABC');
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toContain('không đổi tên được');
    expect((await admin.agent.patch(`/api/functions/${cert.id}`).send({ description: 'mô tả mới' })).status).toBe(200);
    await unlink(courseId);
    expect((await getConfig()).CHUNG_CHI_QUAN_LY.linkedCount).toBe(0);
    expect((await rename('Chứng chỉ quản lý')).status).toBe(200);
  });

  it('có liên kết: không xóa được chức năng/trường mức của chức năng "Chứng chỉ quản lý" (409 TRAINING_LINKS_EXIST)', async () => {
    const { courseId } = await link('CHUNG_CHI_QUAN_LY', cert.id);
    const fn = await remove('function', cert.id);
    expect(fn.status).toBe(409);
    expect(fn.body.error.code).toBe('TRAINING_LINKS_EXIST');
    const lvl = await remove('field', cert.level);
    expect(lvl.status).toBe(409);
    expect(lvl.body.error.code).toBe('TRAINING_LINKS_EXIST');
    await unlink(courseId);
  });

  it('đổi nguồn PRO sang chức năng khác: có liên kết → 409 TRAINING_LINKS_EXIST; cùng chức năng đổi trường → 200; chưa có liên kết → 200', async () => {
    const { courseId } = await link('CHUYEN_MON', pro.id);
    const blocked = await putSource('PRO', spare);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('TRAINING_LINKS_EXIST');
    expect(blocked.body.error.message).toBe('Còn 1 bản ghi lấy từ Đào tạo, bồi dưỡng');
    expect((await admin.agent.get('/api/planning/criteria-sources/PRO')).body.functionId).toBe(pro.id);

    const catalog = await post('/api/lookup-catalogs', { name: 'Loại phụ' });
    const level2 = await field(pro.id, 'muc2', 'Mức 2', 'lookup', { lookupType: catalog.code });
    const same = await admin.agent.put('/api/planning/criteria-sources/PRO').send({ functionId: pro.id, fieldId: level2, ranks: [] });
    expect(same.status, same.text).toBe(200);
    expect((await getConfig()).CHUYEN_MON.target.levelFieldKey).toBe('muc2');

    // POLITICAL chưa có bản ghi liên kết → đổi sang chức năng khác được
    expect((await putSource('POLITICAL', spare)).status).toBe(200);
    await unlink(courseId);
    expect((await putSource('PRO', spare)).status).toBe(200);
  });
});
