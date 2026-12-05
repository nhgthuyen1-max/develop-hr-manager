import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { CONFIRM_TOKEN_TTL_MS } from '../src/lib/confirm-token';
import { removeStoredFile, writeStoredFile } from '../src/lib/files';
import { resetGate, tryAcquireImport } from '../src/lib/write-gate';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let counter = 0;
const next = (prefix: string): string => `${prefix}${(counter += 1)}`;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
});
afterAll(async () => {
  await ctx.cleanup();
});
afterEach(() => {
  resetGate();
  expect(getSqlite().prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

// ---------------------------------------------------------------- dựng dữ liệu

const db = () => getDb();
const insert = async (table: string, values: Record<string, unknown>): Promise<number> =>
  Number((await (db() as any).insertInto(table).values(values).returning('id').executeTakeFirstOrThrow()).id); // eslint-disable-line @typescript-eslint/no-explicit-any
const count = (table: string, where = '1=1'): number =>
  (getSqlite().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;
const trash = async (table: string, id: number): Promise<number> => {
  await (db() as any).updateTable(table).set({ deleted_at: new Date().toISOString(), deleted_by: admin.userId }).where('id', '=', id).execute(); // eslint-disable-line @typescript-eslint/no-explicit-any
  return id;
};
const exists = (table: string, id: number): boolean => count(table, `id = ${id}`) === 1;

const makeUnit = () => insert('units', { code: next('U'), name: next('Đơn vị ') });
const makeDept = (unitId: number) => insert('departments', { unit_id: unitId, code: next('K'), name: next('Khoa ') });
/** Nhóm mặc định (đồng bộ) của chức vụ; trả id nhóm. */
const makeStandardGroup = (positionId: number, politicalItemId: number | null = null, isDefault = 1, name = 'Các khoa/phòng còn lại'): number =>
  Number(getSqlite().prepare('INSERT INTO position_standard_groups (position_id, is_default, name, min_political_item_id) VALUES (?, ?, ?, ?)')
    .run(positionId, isDefault, name, politicalItemId).lastInsertRowid);
const makeLookup = (type: string, extra: Record<string, unknown> = {}) => insert('lookup_items', { type, code: next(type), name: next('Mục '), ...extra });

interface Base { unitId: number; deptId: number; typeId: number }
let base: Base;
async function getBase(): Promise<Base> {
  if (!base) {
    const unitId = await makeUnit();
    base = { unitId, deptId: await makeDept(unitId), typeId: await makeLookup('EMPLOYEE_TYPE') };
  }
  return base;
}
async function makeEmployee(extra: Record<string, unknown> = {}): Promise<number> {
  const b = await getBase();
  return insert('employees', {
    full_name: next('Nhân sự '), staff_code: next('NS'), gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: b.unitId, department_id: b.deptId, employee_type_id: b.typeId, ...extra,
  });
}
const addRank = (criterion: string, itemId: number, rank: number): void => {
  getSqlite().prepare('INSERT INTO criteria_item_ranks (criterion, catalog_item_id, rank_value) VALUES (?, ?, ?)').run(criterion, itemId, rank);
};
const makeFunction = () => insert('functions', { code: next('chuc_nang_'), name: next('Chức năng ') });
const makeField = (functionId: number, type: string, options: object = {}) =>
  insert('function_fields', { function_id: functionId, key: next('truong_'), label: next('Trường '), type, options: JSON.stringify(options) });
const makeCatalog = (functionId: number) => insert('function_catalogs', { function_id: functionId, name: next('Danh mục ') });
const makeItem = (catalogId: number) => insert('function_catalog_items', { catalog_id: catalogId, code: next('M'), name: next('Mục ') });
const fieldKey = (id: number): string => (getSqlite().prepare('SELECT key FROM function_fields WHERE id = ?').get(id) as { key: string }).key;
const makeRecord = (functionId: number, employeeId: number, data: object = {}) =>
  insert('function_records', { function_id: functionId, employee_id: employeeId, data: JSON.stringify(data) });
const makeFilterValue = (recordId: number, fieldId: number, employeeId: number) =>
  insert('record_filter_values', { record_id: recordId, field_id: fieldId, employee_id: employeeId, v_text: 'x' });

const uploadPath = (kind: 'photos' | 'files' | 'library', uuid: string): string => path.join(ctx.config.uploadsDir, kind, uuid);
/** Ghi tệp thật lên đĩa và chèn dòng `files`; trả [id, uuid]. */
async function makeStoredFile(kind: 'PHOTO' | 'ATTACHMENT', recordId: number | null = null): Promise<{ id: number; uuid: string }> {
  const uuid = writeStoredFile(ctx.config, kind, Buffer.from('noi dung'));
  const id = await insert('files', { uuid, original_name: 'a.pdf', mime: 'application/pdf', size: 8, kind, record_id: recordId });
  return { id, uuid };
}
async function makeLibraryFile(): Promise<{ id: number; uuid: string }> {
  const uuid = writeStoredFile(ctx.config, 'LIBRARY', Buffer.from('thu vien'));
  const id = await insert('library_files', { uuid, original_name: 'q.pdf', mime: 'application/pdf', size: 8, sha256: `h-${uuid}` });
  return { id, uuid };
}
const makePlanning = async (employeeId: number, positionId: number, departmentId: number, extra: Record<string, unknown> = {}) =>
  insert('planning_entries', { employee_id: employeeId, slot: 1, position_id: positionId, department_id: departmentId, term_start_year: 2025, term_end_year: 2030, ...extra });

// ---------------------------------------------------------------- gọi API

const purgeRequest = (id: number, entity: string, agent = admin.agent) => agent.post(`/api/trash/${entity}/${id}/purge-request`).send({});
const purgeDelete = (id: number, entity: string, body: object, agent = admin.agent) => agent.delete(`/api/trash/${entity}/${id}`).send(body);
/** Cả 2 bước; trả về phản hồi của bước 2. */
async function purge(entity: string, id: number) {
  const step1 = await purgeRequest(id, entity);
  expect(step1.status, step1.text).toBe(200);
  return purgeDelete(id, entity, { confirmToken: step1.body.token, confirmText: step1.body.confirmText });
}
async function expectPurged(entity: string, id: number, table: string) {
  const res = await purge(entity, id);
  expect(res.status, res.text).toBe(200);
  expect(res.body).toEqual({ id, purged: true });
  expect(exists(table, id)).toBe(false);
}
/** Bị chặn 409 ở bước 1 và bước 2 (token cấp trước khi dữ liệu tham chiếu xuất hiện không có), dữ liệu không đổi. */
async function expectBlocked(entity: string, id: number, table: string, message: RegExp) {
  const step1 = await purgeRequest(id, entity);
  expect(step1.status, step1.text).toBe(409);
  expect(step1.body.error.message).toMatch(message);
  expect(exists(table, id)).toBe(true);
  expect(count(table, `id = ${id} AND deleted_at IS NOT NULL`)).toBe(1);
}
const purgeAudits = (entity: string, id: number) =>
  db().selectFrom('audit_logs').selectAll().where('action', '=', 'PURGE').where('entity', '=', entity).where('entity_id', '=', id).execute();

// ---------------------------------------------------------------- giao thức 2 bước

describe('CS-B04 giao thức xóa vĩnh viễn', () => {
  it('bước 1 trả token, confirmText (như xóa mềm), impact; không đổi dữ liệu và không ghi nhật ký', async () => {
    const unitId = await trash('units', await makeUnit());
    const code = (getSqlite().prepare('SELECT code FROM units WHERE id = ?').get(unitId) as { code: string }).code;
    const res = await purgeRequest(unitId, 'unit');
    expect(res.status, res.text).toBe(200);
    expect(res.body.token).toMatch(/^[0-9a-f]{64}$/);
    expect(res.body.confirmText).toBe(code);
    expect(typeof res.body.impact).toBe('string');
    expect(exists('units', unitId)).toBe(true);
    expect(await purgeAudits('unit', unitId)).toHaveLength(0);
  });

  it('thành công: 200 {id, purged:true}, dòng biến mất, audit PURGE lọc được bằng ?action=PURGE', async () => {
    const unitId = await trash('units', await makeUnit());
    await expectPurged('unit', unitId, 'units');
    const logs = await purgeAudits('unit', unitId);
    expect(logs).toHaveLength(1);
    expect(logs[0].user_id).toBe(admin.userId);
    expect(JSON.parse(logs[0].before as string)).toMatchObject({ code: expect.any(String) });
    expect(JSON.parse(logs[0].after as string)).toEqual({ children: {}, files: 0 });
    const list = await admin.agent.get('/api/audit?action=PURGE');
    expect(list.status).toBe(200);
    expect(list.body.data.some((r: { entityId: number; action: string }) => r.entityId === unitId && r.action === 'PURGE')).toBe(true);
    expect(list.body.data.every((r: { action: string }) => r.action === 'PURGE')).toBe(true);
  });

  it('token xóa mềm không dùng được cho xóa vĩnh viễn và ngược lại (400, dữ liệu không đổi)', async () => {
    const unitId = await makeUnit();
    const soft = await admin.agent.post('/api/delete-requests').send({ entity: 'unit', id: unitId });
    await trash('units', unitId);
    const wrong = await purgeDelete(unitId, 'unit', { confirmToken: soft.body.token, confirmText: soft.body.confirmText });
    expect(wrong.status).toBe(400);
    expect(exists('units', unitId)).toBe(true);

    const otherId = await makeUnit();
    const step1 = await purgeRequest(await trash('units', otherId), 'unit');
    const reverse = await admin.agent.delete(`/api/units/${otherId}`).send({ confirmToken: step1.body.token, confirmText: step1.body.confirmText });
    expect(reverse.status).toBe(404); // đã nằm trong thùng rác nên xóa mềm không thấy
    const live = await makeUnit();
    const step = await purgeRequest(await trash('units', live), 'unit');
    await db().updateTable('units').set({ deleted_at: null, deleted_by: null }).where('id', '=', live).execute();
    const soft2 = await admin.agent.delete(`/api/units/${live}`).send({ confirmToken: step.body.token, confirmText: step.body.confirmText });
    expect(soft2.status).toBe(400);
  });

  it('gõ sai confirmText, token sai/của mục khác/dùng lại/hết hạn → 400', async () => {
    const id = await trash('units', await makeUnit());
    const step1 = await purgeRequest(id, 'unit');
    expect((await purgeDelete(id, 'unit', { confirmToken: step1.body.token, confirmText: 'sai' })).status).toBe(400);
    expect((await purgeDelete(id, 'unit', { confirmToken: 'x'.repeat(64), confirmText: step1.body.confirmText })).status).toBe(400);
    const other = await trash('units', await makeUnit());
    expect((await purgeDelete(other, 'unit', { confirmToken: step1.body.token, confirmText: step1.body.confirmText })).status).toBe(400);
    expect((await purgeDelete(id, 'unit', { confirmToken: step1.body.token })).status).toBe(400);
    expect(exists('units', id)).toBe(true);
    expect((await purgeDelete(id, 'unit', { confirmToken: step1.body.token, confirmText: step1.body.confirmText })).status).toBe(200);
    expect((await purgeDelete(id, 'unit', { confirmToken: step1.body.token, confirmText: step1.body.confirmText })).status).toBe(404);

    const late = await trash('units', await makeUnit());
    const lateStep = await purgeRequest(late, 'unit');
    await db().updateTable('delete_tokens').set({ expires_at: Date.now() - CONFIRM_TOKEN_TTL_MS }).execute();
    expect((await purgeDelete(late, 'unit', { confirmToken: lateStep.body.token, confirmText: lateStep.body.confirmText })).status).toBe(400);
    expect(exists('units', late)).toBe(true);
  });

  it('mục chưa nằm trong thùng rác hoặc không tồn tại → 404 ở cả 2 bước; loại lạ → 400', async () => {
    const live = await makeUnit();
    expect((await purgeRequest(live, 'unit')).status).toBe(404);
    expect((await purgeDelete(live, 'unit', { confirmToken: 'x', confirmText: 'y' })).status).toBe(404);
    expect((await purgeRequest(999999, 'unit')).status).toBe(404);
    expect((await purgeRequest(live, 'khong-co')).status).toBe(400);
    expect(exists('units', live)).toBe(true);
  });

  it('USER → 403, chưa đăng nhập → 401, thiếu CSRF → 403, cổng ghi đóng → 503', async () => {
    const id = await trash('units', await makeUnit());
    const step1 = await purgeRequest(id, 'unit');
    const body = { confirmToken: step1.body.token, confirmText: step1.body.confirmText };
    const user = await ctx.loginAs('USER');
    expect((await purgeRequest(id, 'unit', user.agent)).status).toBe(403);
    expect((await purgeDelete(id, 'unit', body, user.agent)).status).toBe(403);
    expect((await purgeRequest(id, 'unit', ctx.anonymous())).status).toBe(401);
    expect((await purgeDelete(id, 'unit', body, ctx.anonymous())).status).toBe(401);
    expect((await admin.agent.delete(`/api/trash/unit/${id}`).set('X-Requested-With', '').send(body)).status).toBe(403);
    expect((await admin.agent.post(`/api/trash/unit/${id}/purge-request`).set('X-Requested-With', '').send({})).status).toBe(403);
    expect(tryAcquireImport({ userId: 1, importedBy: 'X', importJobId: 'j' }).ok).toBe(true);
    expect((await purgeDelete(id, 'unit', body)).status).toBe(503);
    expect((await purgeRequest(id, 'unit')).status).toBe(503);
    resetGate();
    expect(exists('units', id)).toBe(true);
    expect((await purgeDelete(id, 'unit', body)).status).toBe(200);
  });

  it('bị chặn 409 ở bước 2 thì token chưa bị đốt và dữ liệu không đổi', async () => {
    const unitId = await trash('units', await makeUnit());
    const step1 = await purgeRequest(unitId, 'unit');
    const deptId = await makeDept(unitId);
    const body = { confirmToken: step1.body.token, confirmText: step1.body.confirmText };
    expect((await purgeDelete(unitId, 'unit', body)).status).toBe(409);
    expect(exists('departments', deptId)).toBe(true);
    await db().deleteFrom('departments').where('id', '=', deptId).execute();
    expect((await purgeDelete(unitId, 'unit', body)).status).toBe(200);
  });
});

// ---------------------------------------------------------------- xóa thành công theo loại

describe('CS-B04 xóa thành công từng loại', () => {
  it('employee: xóa bản ghi chức năng (+ giá trị lọc, tệp đính kèm), mục quy hoạch, lịch sử mã, ảnh; tệp trên đĩa bị xóa', async () => {
    const photo = await makeStoredFile('PHOTO');
    const employeeId = await makeEmployee({ photo_file_id: photo.id });
    const fnId = await makeFunction();
    const fieldId = await makeField(fnId, 'text');
    const recordId = await makeRecord(fnId, employeeId);
    await makeFilterValue(recordId, fieldId, employeeId);
    const attachment = await makeStoredFile('ATTACHMENT', recordId);
    const positionId = await makeLookup('POSITION', { rank_level: 2 });
    await makePlanning(employeeId, positionId, base.deptId);
    await insert('staff_code_history', { employee_id: employeeId, old_code: next('OLD'), new_code: next('NEW') });
    const otherEmployee = await makeEmployee();
    const otherRecord = await makeRecord(fnId, otherEmployee);
    await trash('employees', employeeId);

    const step1 = await purgeRequest(employeeId, 'employee');
    expect(step1.body.impact).toMatch(/1 bản ghi chức năng/);
    expect(step1.body.impact).toMatch(/1 mục quy hoạch/);
    expect(step1.body.impact).toMatch(/2 tệp trên đĩa/);
    expect(count('function_records', `employee_id = ${employeeId}`)).toBe(1);
    expect(fs.existsSync(uploadPath('photos', photo.uuid))).toBe(true);

    const res = await purgeDelete(employeeId, 'employee', { confirmToken: step1.body.token, confirmText: step1.body.confirmText });
    expect(res.status, res.text).toBe(200);
    expect(exists('employees', employeeId)).toBe(false);
    for (const table of ['function_records', 'record_filter_values', 'planning_entries', 'staff_code_history']) {
      expect(count(table, `employee_id = ${employeeId}`), table).toBe(0);
    }
    expect(count('files', `id IN (${photo.id}, ${attachment.id})`)).toBe(0);
    expect(fs.existsSync(uploadPath('photos', photo.uuid))).toBe(false);
    expect(fs.existsSync(uploadPath('files', attachment.uuid))).toBe(false);
    expect(exists('function_records', otherRecord)).toBe(true);
    const [log] = await purgeAudits('employee', employeeId);
    expect(log.employee_id).toBe(employeeId);
    expect(JSON.parse(log.after as string)).toEqual({
      children: { filterValues: 1, attachments: 1, records: 1, planningEntries: 1, staffCodeHistory: 1, photos: 1 }, files: 2,
    });
  });

  it('record: xóa giá trị lọc và tệp đính kèm, giữ nhân sự và bản ghi khác', async () => {
    const employeeId = await makeEmployee();
    const fnId = await makeFunction();
    const fieldId = await makeField(fnId, 'text');
    const recordId = await makeRecord(fnId, employeeId);
    const keepId = await makeRecord(fnId, employeeId);
    await makeFilterValue(recordId, fieldId, employeeId);
    const keepFilter = await makeFilterValue(keepId, fieldId, employeeId);
    const attachment = await makeStoredFile('ATTACHMENT', recordId);
    await trash('function_records', recordId);
    await expectPurged('record', recordId, 'function_records');
    expect(count('record_filter_values', `record_id = ${recordId}`)).toBe(0);
    expect(exists('record_filter_values', keepFilter)).toBe(true);
    expect(exists('files', attachment.id)).toBe(false);
    expect(fs.existsSync(uploadPath('files', attachment.uuid))).toBe(false);
    expect(exists('function_records', keepId)).toBe(true);
    expect(exists('employees', employeeId)).toBe(true);
  });

  it('function: xóa trường, danh mục, mục, bản ghi (+ chỉ mục, tệp); phiên nhập giữ lại và bỏ liên kết', async () => {
    const employeeId = await makeEmployee();
    const fnId = await makeFunction();
    const catalogId = await makeCatalog(fnId);
    const itemId = await makeItem(catalogId);
    const fieldId = await makeField(fnId, 'catalog', { catalogId });
    const recordId = await makeRecord(fnId, employeeId, { [fieldKey(fieldId)]: itemId });
    await makeFilterValue(recordId, fieldId, employeeId);
    const attachment = await makeStoredFile('ATTACHMENT', recordId);
    addRank('MGMT_CERT', itemId, 1);
    const jobId = await insert('import_jobs', {
      uuid: next('job'), user_id: admin.userId, target: 'FUNCTION_RECORD', function_id: fnId, original_name: 'a.xlsx', size: 1, expires_at: '2099-01-01',
    });
    const otherFn = await makeFunction();
    const otherRecord = await makeRecord(otherFn, employeeId);
    await trash('functions', fnId);
    await expectPurged('function', fnId, 'functions');
    for (const [table, column] of [['function_fields', 'function_id'], ['function_catalogs', 'function_id'], ['function_records', 'function_id']]) {
      expect(count(table, `${column} = ${fnId}`), table).toBe(0);
    }
    expect(count('function_catalog_items', `catalog_id = ${catalogId}`)).toBe(0);
    expect(count('criteria_item_ranks', `catalog_item_id = ${itemId}`)).toBe(0);
    expect(count('record_filter_values', `record_id = ${recordId}`)).toBe(0);
    expect(fs.existsSync(uploadPath('files', attachment.uuid))).toBe(false);
    expect((getSqlite().prepare('SELECT function_id FROM import_jobs WHERE id = ?').get(jobId) as { function_id: number | null }).function_id).toBeNull();
    expect(exists('function_records', otherRecord)).toBe(true);
    const [log] = await purgeAudits('function', fnId);
    expect(JSON.parse(log.after as string).children).toMatchObject({ records: 1, fields: 1, catalogs: 1, catalogItems: 1, ranks: 1, attachments: 1 });
  });

  it('field: xóa giá trị lọc của trường, giữ nguyên JSON data của bản ghi', async () => {
    const employeeId = await makeEmployee();
    const fnId = await makeFunction();
    const fieldId = await makeField(fnId, 'text');
    const otherField = await makeField(fnId, 'text');
    const recordId = await makeRecord(fnId, employeeId, { [fieldKey(fieldId)]: 'giữ' });
    await makeFilterValue(recordId, fieldId, employeeId);
    const keep = await makeFilterValue(recordId, otherField, employeeId);
    await trash('function_fields', fieldId);
    await expectPurged('field', fieldId, 'function_fields');
    expect(count('record_filter_values', `field_id = ${fieldId}`)).toBe(0);
    expect(exists('record_filter_values', keep)).toBe(true);
    const data = JSON.parse((getSqlite().prepare('SELECT data FROM function_records WHERE id = ?').get(recordId) as { data: string }).data);
    expect(Object.values(data)).toContain('giữ');
  });

  it('catalog: xóa các mục của danh mục và dòng bậc MGMT_CERT còn sót', async () => {
    const fnId = await makeFunction();
    const catalogId = await makeCatalog(fnId);
    const items = [await makeItem(catalogId), await makeItem(catalogId)];
    addRank('MGMT_CERT', items[0], 1);
    const keepCatalog = await makeCatalog(fnId);
    const keepItem = await makeItem(keepCatalog);
    await trash('function_catalogs', catalogId);
    await expectPurged('catalog', catalogId, 'function_catalogs');
    expect(count('function_catalog_items', `catalog_id = ${catalogId}`)).toBe(0);
    expect(count('criteria_item_ranks', `catalog_item_id IN (${items.join(',')})`)).toBe(0);
    expect(exists('function_catalog_items', keepItem)).toBe(true);
    const [log] = await purgeAudits('catalog', catalogId);
    expect(JSON.parse(log.after as string).children).toEqual({ catalogItems: 2, ranks: 1 });
  });

  it('catalogItem: xóa mục chưa được dùng', async () => {
    const fnId = await makeFunction();
    const catalogId = await makeCatalog(fnId);
    const itemId = await trash('function_catalog_items', await makeItem(catalogId));
    const siblingId = await makeItem(catalogId);
    await expectPurged('catalogItem', itemId, 'function_catalog_items');
    expect(exists('function_catalog_items', siblingId)).toBe(true);
  });

  it('lookup: xóa mục chưa được dùng', async () => {
    const id = await trash('lookup_items', await makeLookup('NATIONALITY'));
    await expectPurged('lookup', id, 'lookup_items');
  });

  it('unit và department: xóa khi không còn tham chiếu', async () => {
    const unitId = await makeUnit();
    const deptId = await trash('departments', await makeDept(unitId));
    await expectPurged('department', deptId, 'departments');
    await expectPurged('unit', await trash('units', unitId), 'units');
  });

  it('libraryFile: xóa dòng và tệp trên đĩa', async () => {
    const file = await makeLibraryFile();
    await trash('library_files', file.id);
    expect(fs.existsSync(uploadPath('library', file.uuid))).toBe(true);
    await expectPurged('libraryFile', file.id, 'library_files');
    expect(fs.existsSync(uploadPath('library', file.uuid))).toBe(false);
    const [log] = await purgeAudits('libraryFile', file.id);
    expect(JSON.parse(log.after as string)).toEqual({ children: {}, files: 1 });
  });

  it('planningEntry: chỉ xóa dòng quy hoạch, giữ tệp thư viện', async () => {
    const file = await makeLibraryFile();
    const employeeId = await makeEmployee();
    const positionId = await makeLookup('POSITION', { rank_level: 2 });
    const entryId = await trash('planning_entries', await makePlanning(employeeId, positionId, base.deptId, { library_file_id: file.id }));
    await expectPurged('planningEntry', entryId, 'planning_entries');
    expect(exists('library_files', file.id)).toBe(true);
    expect(fs.existsSync(uploadPath('library', file.uuid))).toBe(true);
    expect(exists('employees', employeeId)).toBe(true);
  });

  it('xóa tệp trên đĩa lỗi chỉ ghi log, vẫn trả 200 và dữ liệu đã xóa', async () => {
    const file = await makeLibraryFile();
    removeStoredFile(ctx.config, 'LIBRARY', file.uuid);
    fs.mkdirSync(path.join(uploadPath('library', file.uuid), 'con'), { recursive: true }); // rmSync không đệ quy → lỗi
    await trash('library_files', file.id);
    await expectPurged('libraryFile', file.id, 'library_files');
    fs.rmSync(uploadPath('library', file.uuid), { recursive: true, force: true });
  });
});

// ---------------------------------------------------------------- các quy tắc chặn 409

describe('CS-B04 chặn 409 khi còn tham chiếu', () => {
  it('lookup đang được nhân sự dùng (kể cả nhân sự đã xóa mềm)', async () => {
    const id = await trash('lookup_items', await makeLookup('NATIONALITY'));
    const employeeId = await makeEmployee({ nationality_id: id });
    await trash('employees', employeeId);
    await expectBlocked('lookup', id, 'lookup_items', /Mục danh mục .* đang được 1 hồ sơ nhân sự sử dụng/);
    expect(exists('employees', employeeId)).toBe(true);
  });

  it('lookup chức vụ đang được mục quy hoạch hoặc tiêu chuẩn dùng', async () => {
    const employeeId = await makeEmployee();
    const planned = await trash('lookup_items', await makeLookup('POSITION', { rank_level: 3 }));
    const entryId = await trash('planning_entries', await makePlanning(employeeId, planned, base.deptId));
    await expectBlocked('lookup', planned, 'lookup_items', /1 mục quy hoạch/);
    expect(exists('planning_entries', entryId)).toBe(true);

    const standard = await trash('lookup_items', await makeLookup('POSITION', { rank_level: 3 }));
    makeStandardGroup(standard);
    await expectBlocked('lookup', standard, 'lookup_items', /1 nhóm tiêu chuẩn chức vụ/);
  });

  it('lookup đang được bản ghi (qua trường lookup) dùng', async () => {
    const id = await trash('lookup_items', await makeLookup('POSITION', { rank_level: 4 }));
    const fnId = await makeFunction();
    const fieldId = await makeField(fnId, 'lookup', { lookupType: 'POSITION' });
    const recordId = await makeRecord(fnId, await makeEmployee(), { [fieldKey(fieldId)]: id });
    await trash('function_records', recordId);
    await expectBlocked('lookup', id, 'lookup_items', /1 bản ghi/);
  });

  it('mục hệ thống KHONG của chức vụ', async () => {
    const id = await trash('lookup_items', await makeLookup('POSITION', { code: 'KHONG' }));
    await expectBlocked('lookup', id, 'lookup_items', /Mục hệ thống/);
  });

  it('unit còn khoa/phòng (kể cả đã xóa) hoặc nhân sự; department còn nhân sự hoặc mục quy hoạch', async () => {
    const unitId = await trash('units', await makeUnit());
    await trash('departments', await makeDept(unitId));
    await expectBlocked('unit', unitId, 'units', /1 khoa\/phòng/);

    const unit2 = await trash('units', await makeUnit());
    await makeEmployee({ unit_id: unit2 });
    await expectBlocked('unit', unit2, 'units', /1 hồ sơ nhân sự/);

    const dept3 = await trash('departments', await makeDept(base.unitId));
    const employeeId = await makeEmployee({ department_id: dept3 });
    await expectBlocked('department', dept3, 'departments', /1 hồ sơ nhân sự/);
    await db().deleteFrom('employees').where('id', '=', employeeId).execute();

    const dept4 = await trash('departments', await makeDept(base.unitId));
    const positionId = await makeLookup('POSITION', { rank_level: 2 });
    await makePlanning(await makeEmployee(), positionId, dept4);
    await expectBlocked('department', dept4, 'departments', /1 mục quy hoạch/);

    const dept5 = await trash('departments', await makeDept(base.unitId));
    const customGroup = makeStandardGroup(positionId, null, 0, 'Nhóm riêng');
    getSqlite().prepare('INSERT INTO position_standard_group_departments (group_id, position_id, department_id) VALUES (?, ?, ?)').run(customGroup, positionId, dept5);
    await expectBlocked('department', dept5, 'departments', /1 nhóm tiêu chuẩn chức vụ/);
    expect(exists('departments', dept5)).toBe(true);
  });

  it('catalogItem đang nằm trong dữ liệu bản ghi, dòng xếp bậc PRO, tiêu chuẩn hoặc loại trừ kinh nghiệm', async () => {
    const fnId = await makeFunction();
    const catalogId = await makeCatalog(fnId);
    const fieldId = await makeField(fnId, 'catalog', { catalogId });

    const inRecord = await trash('function_catalog_items', await makeItem(catalogId));
    const recordId = await makeRecord(fnId, await makeEmployee(), { [fieldKey(fieldId)]: inRecord });
    await trash('function_records', recordId);
    await expectBlocked('catalogItem', inRecord, 'function_catalog_items', /1 bản ghi/);

    const ranked = await trash('function_catalog_items', await makeItem(catalogId));
    addRank('PRO', ranked, 2);
    await expectBlocked('catalogItem', ranked, 'function_catalog_items', /1 dòng xếp bậc tiêu chí/);

    const inStandard = await trash('function_catalog_items', await makeItem(catalogId));
    const positionId = await makeLookup('POSITION', { rank_level: 2 });
    const proGroup = makeStandardGroup(positionId);
    getSqlite().prepare('INSERT INTO position_standard_pro_options (group_id, slot, min_item_id) VALUES (?, 1, ?)').run(proGroup, inStandard);
    await expectBlocked('catalogItem', inStandard, 'function_catalog_items', /1 nhóm tiêu chuẩn chức vụ/);

    const inMajor = await trash('function_catalog_items', await makeItem(catalogId));
    getSqlite().prepare('INSERT INTO position_standard_pro_majors (group_id, slot, catalog_item_id) VALUES (?, 1, ?)').run(proGroup, inMajor);
    await expectBlocked('catalogItem', inMajor, 'function_catalog_items', /1 nhóm tiêu chuẩn chức vụ/);

    const inCert = await trash('function_catalog_items', await makeItem(catalogId));
    const certPosition = await makeLookup('POSITION', { rank_level: 3 });
    getSqlite().prepare("INSERT INTO position_standard_certs (group_id, cert_group, catalog_item_id) VALUES (?, 'ANY', ?)").run(makeStandardGroup(certPosition), inCert);
    await expectBlocked('catalogItem', inCert, 'function_catalog_items', /1 nhóm tiêu chuẩn chức vụ/);
  });

  it('catalog còn được trường (kể cả đã xóa) gắn, hoặc có mục đang được dùng', async () => {
    const fnId = await makeFunction();
    const attached = await makeCatalog(fnId);
    const fieldId = await makeField(fnId, 'catalog', { catalogId: attached });
    await trash('function_catalogs', attached);
    await expectBlocked('catalog', attached, 'function_catalogs', /1 trường/);
    await trash('function_fields', fieldId);
    await expectBlocked('catalog', attached, 'function_catalogs', /1 trường/);

    const withUsedItem = await makeCatalog(fnId);
    const usedItem = await makeItem(withUsedItem);
    addRank('POLITICAL', usedItem, 1);
    await trash('function_catalogs', withUsedItem);
    await expectBlocked('catalog', withUsedItem, 'function_catalogs', /dòng xếp bậc tiêu chí/);
    expect(exists('function_catalog_items', usedItem)).toBe(true);
  });

  it('field hoặc function đang là nguồn tiêu chí', async () => {
    const fnId = await makeFunction();
    const catalogId = await makeCatalog(fnId);
    const fieldId = await makeField(fnId, 'catalog', { catalogId });
    getSqlite().prepare("INSERT INTO criteria_sources (criterion, function_id, field_id) VALUES ('PRO', ?, ?)").run(fnId, fieldId);
    await trash('function_fields', fieldId);
    await expectBlocked('field', fieldId, 'function_fields', /nguồn tiêu chí/);
    await trash('functions', fnId);
    await expectBlocked('function', fnId, 'functions', /nguồn tiêu chí/);
    expect(count('function_catalogs', `function_id = ${fnId}`)).toBe(1);
    getSqlite().prepare("DELETE FROM criteria_sources WHERE criterion = 'PRO'").run();
  });

  it('function có mục danh mục đang được tiêu chuẩn chức vụ dùng', async () => {
    const fnId = await makeFunction();
    const itemId = await makeItem(await makeCatalog(fnId));
    const positionId = await makeLookup('POSITION', { rank_level: 5 });
    makeStandardGroup(positionId, itemId);
    await trash('functions', fnId);
    await expectBlocked('function', fnId, 'functions', /1 nhóm tiêu chuẩn chức vụ/);
    expect(exists('function_catalog_items', itemId)).toBe(true);
  });

  it('libraryFile đang được mục quy hoạch (kể cả đã xóa) tham chiếu; tệp trên đĩa còn nguyên', async () => {
    const file = await makeLibraryFile();
    const positionId = await makeLookup('POSITION', { rank_level: 2 });
    await trash('planning_entries', await makePlanning(await makeEmployee(), positionId, base.deptId, { library_file_id: file.id }));
    await trash('library_files', file.id);
    await expectBlocked('libraryFile', file.id, 'library_files', /1 mục quy hoạch/);
    expect(fs.existsSync(uploadPath('library', file.uuid))).toBe(true);
  });
});
