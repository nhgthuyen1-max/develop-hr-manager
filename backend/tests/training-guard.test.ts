import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { buildTemplateLikeXlsx } from './import-helpers';
import { createTestContext, TestContext } from './helpers';
import { setupTrainingWorld, TrainingWorld } from './training-helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let w: TrainingWorld;

const PDF = Buffer.from('%PDF-1.4 noi dung');
const recordsUrl = (employeeId = w.employeeA, tail = '') => `/api/employees/${employeeId}/records${tail}`;
const course = async (over: Record<string, unknown> = {}) => {
  const res = await user.agent.post('/api/training-courses').send({
    employeeId: w.employeeA, typeItemId: w.type.CHUYEN_MON, className: 'Cao học', schoolName: 'ĐH Y',
    linkData: { loai_bang: w.item.THS, chuyen_nganh: 'QLBV' }, ...over,
  });
  expect(res.status, res.text).toBe(201);
  return res.body;
};

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  w = await setupTrainingWorld(admin);
});
afterAll(async () => {
  await ctx.cleanup();
});

describe('DT-US5: managedBy', () => {
  it('GET /functions: 3 chức năng đích có managedBy TRAINING, chức năng khác null', async () => {
    const other = (await admin.agent.post('/api/functions').send({ name: 'Khen thưởng' })).body.id;
    const { body } = await user.agent.get('/api/functions');
    const by = (id: number) => body.data.find((f: { id: number }) => f.id === id).managedBy;
    expect(by(w.proFn)).toEqual({ kind: 'TRAINING', typeCode: 'CHUYEN_MON', typeName: 'Đào tạo chuyên môn' });
    expect(by(w.politicalFn)).toEqual({ kind: 'TRAINING', typeCode: 'LY_LUAN_CHINH_TRI', typeName: 'Lý luận chính trị' });
    expect(by(w.certFn)).toEqual({ kind: 'TRAINING', typeCode: 'CHUNG_CHI_QUAN_LY', typeName: 'Chứng chỉ quản lý' });
    expect(by(other)).toBeNull();
  });
});

describe('DT-US5: bảo vệ bản ghi liên kết', () => {
  it('POST bản ghi vào chức năng bị quản lý → 409 FUNCTION_MANAGED_BY_TRAINING', async () => {
    const res = await user.agent.post(recordsUrl()).send({ functionId: w.proFn, data: { loai_bang: w.item.DAIHOC, chuyen_nganh: 'Y' } });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('FUNCTION_MANAGED_BY_TRAINING');
  });

  it('DTO có trainingCourseId; PATCH đổi trường khác → 409 kèm trainingCourseId; chỉ đổi Tệp → 200; xóa bước 1 → 409', async () => {
    const c = await course();
    const rec = c.linkedRecord.id as number;
    const list = await user.agent.get(recordsUrl(w.employeeA, `?functionId=${w.proFn}`));
    expect(list.body.data.find((r: { id: number }) => r.id === rec).trainingCourseId).toBe(c.id);
    const view = (await user.agent.get(recordsUrl(w.employeeA, `/${rec}`))).body;
    expect(view.trainingCourseId).toBe(c.id);

    const bad = await user.agent.patch(recordsUrl(w.employeeA, `/${rec}`)).send({ data: { ...view.data, chuyen_nganh: 'Khác' }, version: view.version });
    expect(bad.status).toBe(409);
    expect(bad.body.error).toMatchObject({ code: 'RECORD_LINKED_TRAINING', details: { trainingCourseId: c.id } });

    // Dữ liệu thiếu trường bắt buộc trên bản ghi liên kết: vẫn 409 (sửa ở lớp), không phải 400.
    const incomplete = await user.agent.patch(recordsUrl(w.employeeA, `/${rec}`)).send({ data: { chuyen_nganh: '' }, version: view.version });
    expect(incomplete.status, incomplete.text).toBe(409);
    expect(incomplete.body.error.code).toBe('RECORD_LINKED_TRAINING');

    const fileId = (await user.agent.post('/api/files').attach('file', PDF, 'vb.pdf')).body.fileId;
    const ok = await user.agent.patch(recordsUrl(w.employeeA, `/${rec}`)).send({ data: { ...view.data, [w.fileFieldKey]: fileId }, version: view.version });
    expect(ok.status, ok.text).toBe(200);
    expect(ok.body.data[w.fileFieldKey]).toBe(fileId);

    const del = await admin.agent.post('/api/delete-requests').send({ entity: 'record', id: rec });
    expect(del.status).toBe(409);
    expect(del.body.error).toMatchObject({ code: 'RECORD_LINKED_TRAINING', details: { trainingCourseId: c.id } });
  });

  it('bản ghi KHÔNG liên kết trong chức năng bị quản lý: sửa và xóa như cũ; trainingCourseId null', async () => {
    const row = await getDb().insertInto('function_records').values({
      function_id: w.proFn, employee_id: w.employeeB, data: JSON.stringify({ loai_bang: w.item.DAIHOC, chuyen_nganh: 'Cũ' }),
    }).returning('id').executeTakeFirstOrThrow();
    const view = (await user.agent.get(recordsUrl(w.employeeB, `/${row.id}`))).body;
    expect(view.trainingCourseId).toBeNull();
    const patch = await user.agent.patch(recordsUrl(w.employeeB, `/${row.id}`)).send({ data: { ...view.data, chuyen_nganh: 'Mới' }, version: view.version });
    expect(patch.status, patch.text).toBe(200);
    const step1 = await admin.agent.post('/api/delete-requests').send({ entity: 'record', id: row.id });
    expect(step1.status, step1.text).toBe(200);
    const del = await admin.agent.delete(`/api/records/${row.id}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
    expect(del.status, del.text).toBe(200);
  });

  it('đồng bộ nội bộ (bypassTrainingGuard) vẫn sửa được bản ghi liên kết qua lớp', async () => {
    const c = await course({ className: 'Lớp sửa' });
    const res = await user.agent.patch(`/api/training-courses/${c.id}`).send({ version: c.version, linkData: { loai_bang: w.item.DAIHOC, chuyen_nganh: 'Y' } });
    expect(res.status, res.text).toBe(200);
    const view = (await user.agent.get(recordsUrl(w.employeeA, `/${c.linkedRecord.id}`))).body;
    expect(view.data).toMatchObject({ loai_bang: w.item.DAIHOC, chuyen_nganh: 'Y' });
  });
});

describe('DT-US5: nhập Excel chức năng bị quản lý', () => {
  it('tải biểu mẫu → 409 FUNCTION_MANAGED_BY_TRAINING; chức năng thường vẫn 200', async () => {
    const res = await user.agent.get(`/api/imports/templates/functions/${w.proFn}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('FUNCTION_MANAGED_BY_TRAINING');
    const other = (await admin.agent.post('/api/functions').send({ name: 'Chức năng thường' })).body.id;
    await admin.agent.post(`/api/functions/${other}/fields`).send({ key: 'ghi_chu', label: 'Ghi chú', type: 'text' });
    expect((await user.agent.get(`/api/imports/templates/functions/${other}`)).status).toBe(200);
  });

  it('kiểm tra tệp (validate target=function) → 409', async () => {
    const xlsx = await buildTemplateLikeXlsx(['Mã CBVC'], ['staffCode'], [['T001']]);
    const res = await user.agent.post('/api/imports/validate').field('target', 'function').field('functionId', String(w.certFn)).attach('file', xlsx, { filename: 'nhap.xlsx' });
    expect(res.status, res.text).toBe(409);
    expect(res.body.error.code).toBe('FUNCTION_MANAGED_BY_TRAINING');
  });
});

describe('Mục loại hình đang dùng', () => {
  it('xóa mục loại hình tự thêm đang có lớp → 409 "N lớp đào tạo"', async () => {
    const item = (await admin.agent.post('/api/lookups/LOAI_HINH_DAO_TAO').send({ code: 'TAP_HUAN', name: 'Tập huấn' })).body;
    expect(item.id, JSON.stringify(item)).toBeTypeOf('number');
    const c = await user.agent.post('/api/training-courses').send({ employeeId: w.employeeB, typeItemId: item.id, className: 'Tập huấn PCCC' });
    expect(c.status, c.text).toBe(201);
    const res = await admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: item.id });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('1 lớp đào tạo');
  });
});
