import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dryRunQtctConversion, formatConversionReport, runQtctConversion } from '../src/conversions/qtct-chuc-vu';
import { getDb, getSqlite } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let fnId: number;
let employeeId: number;
let userId: number;
const pos: Record<string, number> = {};

beforeEach(async () => {
  ctx = await createTestContext();
  userId = (await ctx.insertUser('USER')).id;
  const db = getDb();
  const unit = await db.insertInto('units').values({ code: 'DV', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow();
  const dept = await db.insertInto('departments').values({ unit_id: unit.id, code: 'K', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow();
  const type = await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'VCX', name: 'VC' }).returning('id').executeTakeFirstOrThrow();
  employeeId = (await db.insertInto('employees').values({
    full_name: 'Nhân sự', staff_code: 'N1', search_text: 'nhan su n1', gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: unit.id, department_id: dept.id, employee_type_id: type.id,
  }).returning('id').executeTakeFirstOrThrow()).id;
  for (const [code, name] of [['KHONG', 'Không'], ['TRUONGKHOA', 'Trưởng khoa'], ['PHOTRUONGKHOA', 'Phó trưởng khoa'], ['PHOTRUONGPHONG', 'Phó trưởng phòng'], ['TRUONGPHONG', 'Trưởng phòng']]) {
    pos[code] = (await db.insertInto('lookup_items').values({ type: 'POSITION', code, name }).returning('id').executeTakeFirstOrThrow()).id;
  }
});
afterEach(async () => {
  await ctx.cleanup();
});

/** Chức năng cũ: `chuc_vu` là văn bản (lọc được), có loại (danh mục riêng, gồm "Nghỉ việc"), từ/đến ngày. */
async function createLegacyFunction(options: { chucVuType?: 'text' | 'number'; extraFields?: string[] } = {}) {
  const db = getDb();
  fnId = (await db.insertInto('functions').values({ code: 'qua_trinh_cong_tac', name: 'Quá trình công tác' }).returning('id').executeTakeFirstOrThrow()).id;
  const catalog = await db.insertInto('function_catalogs').values({ function_id: fnId, name: 'Loại' }).returning('id').executeTakeFirstOrThrow();
  const items = await db.insertInto('function_catalog_items').values([
    { catalog_id: catalog.id, code: 'BONHIEM', name: 'Bổ nhiệm' },
    { catalog_id: catalog.id, code: 'NGHIVIEC', name: 'Nghỉ việc' },
  ]).returning(['id', 'code']).execute();
  const fields: [string, string, string, number, string][] = [
    ['loai', 'Loại', 'catalog', 0, JSON.stringify({ catalogId: catalog.id })],
    ['tu_ngay', 'Từ ngày', 'date', 0, '{}'],
    ['den_ngay', 'Đến ngày', 'date', 0, '{}'],
    ['chuc_vu', 'Chức vụ', options.chucVuType ?? 'text', 1, '{}'],
    ['so_qd', 'Số QĐ', 'text', 0, '{}'],
  ];
  const ids: Record<string, number> = {};
  for (const [index, [key, label, type, filterable, opts]] of fields.entries()) {
    ids[key] = (await db.insertInto('function_fields').values({
      function_id: fnId, key, label, type: type as 'text', filterable: filterable as 0, sort_order: (index + 1) * 10, options: opts,
    }).returning('id').executeTakeFirstOrThrow()).id;
  }
  return { ids, items, catalogId: catalog.id };
}

async function addRecord(data: object, deleted = false): Promise<number> {
  const row = await getDb().insertInto('function_records').values({
    function_id: fnId, employee_id: employeeId, data: JSON.stringify(data), search_text: 'cu', created_by: userId, updated_by: userId,
    ...(deleted ? { deleted_at: new Date().toISOString(), deleted_by: userId } : {}),
  }).returning('id').executeTakeFirstOrThrow();
  if (!deleted) {
    const field = await getDb().selectFrom('function_fields').select('id').where('function_id', '=', fnId).where('key', '=', 'chuc_vu').executeTakeFirstOrThrow();
    const text = (data as { chuc_vu?: string }).chuc_vu;
    if (text) await getDb().insertInto('record_filter_values').values({ record_id: row.id, field_id: field.id, employee_id: employeeId, v_text: text.toLowerCase(), v_num: null, v_date: null }).execute();
  }
  return row.id;
}

const recordOf = (id: number) => getDb().selectFrom('function_records').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
const dataOf = async (id: number) => JSON.parse((await recordOf(id)).data) as Record<string, unknown>;
const fieldsOf = async () => getDb().selectFrom('function_fields').selectAll().where('function_id', '=', fnId).orderBy('sort_order').orderBy('id').execute();
const conversion = () => getDb().selectFrom('data_conversions').selectAll().where('name', '=', 'QTCT_CHUC_VU_V1').executeTakeFirst();
const snapshot = async () => ({
  records: await getDb().selectFrom('function_records').selectAll().orderBy('id').execute(),
  fields: await getDb().selectFrom('function_fields').selectAll().orderBy('id').execute(),
  filters: await getDb().selectFrom('record_filter_values').selectAll().orderBy('id').execute(),
  audits: await getDb().selectFrom('audit_logs').select('id').execute(),
  conversions: await getDb().selectFrom('data_conversions').selectAll().execute(),
  sources: await getDb().selectFrom('criteria_sources').selectAll().execute(),
});

async function addSampleRows() {
  return {
    a: await addRecord({ chuc_vu: '  TRƯỞNG   khoa ', so_qd: '12' }),
    b: await addRecord({ chuc_vu: 'Phó khoa' }),
    c: await addRecord({ chuc_vu: 'Trưởng khoa Nội' }),
    d: await addRecord({ chuc_vu: '' }),
    e: await addRecord({ so_qd: 'x' }),
    deleted: await addRecord({ chuc_vu: 'ĐDT hay phó phòng' }, true),
    deletedMatch: await addRecord({ chuc_vu: 'Phó phòng' }, true),
  };
}

describe('QH-B05 chuyển đổi Quá trình công tác', () => {
  it('4 dòng mẫu + dòng đã xóa mềm: khớp, G10, chờ, gán "Không", giữ văn bản gốc', async () => {
    const { ids, items } = await createLegacyFunction();
    const r = await addSampleRows();
    const before = await recordOf(r.a);

    const report = await runQtctConversion();
    expect(report.status).toBe('DONE');
    expect(report.stats).toEqual({ total: 7, matched: 3, assignedNone: 2, pending: 2 });

    const khong = (await getDb().selectFrom('lookup_items').select('id').where('type', '=', 'POSITION').where('code', '=', 'KHONG').executeTakeFirstOrThrow()).id;
    expect(await dataOf(r.a)).toEqual({ chuc_vu: pos.TRUONGKHOA, chuc_vu_ghi_cu: '  TRƯỞNG   khoa ', so_qd: '12' });
    expect(await dataOf(r.b)).toEqual({ chuc_vu: pos.PHOTRUONGKHOA, chuc_vu_ghi_cu: 'Phó khoa' });
    expect(await dataOf(r.c)).toEqual({ chuc_vu_ghi_cu: 'Trưởng khoa Nội' });
    expect(await dataOf(r.d)).toEqual({ chuc_vu: khong });
    expect(await dataOf(r.e)).toEqual({ chuc_vu: khong, so_qd: 'x' });
    expect(await dataOf(r.deleted)).toEqual({ chuc_vu_ghi_cu: 'ĐDT hay phó phòng' });
    expect(await dataOf(r.deletedMatch)).toEqual({ chuc_vu: pos.PHOTRUONGPHONG, chuc_vu_ghi_cu: 'Phó phòng' });
    const after = await recordOf(r.a);
    expect(after.version).toBe(before.version);
    expect(after.updated_by).toBe(before.updated_by);
    expect(after.updated_at).toBe(before.updated_at);
    expect(after.deleted_at).toBeNull();
    expect((await recordOf(r.deleted)).deleted_at).not.toBeNull();

    const fields = await fieldsOf();
    expect(fields.map((f) => f.key)).toEqual(['loai', 'tu_ngay', 'den_ngay', 'chuc_vu', 'chuc_vu_ghi_cu', 'chuc_danh', 'so_qd']);
    const byKey = Object.fromEntries(fields.map((f) => [f.key, f]));
    expect(byKey.chuc_vu).toMatchObject({ type: 'lookup', required: 1, filterable: 1, id: ids.chuc_vu });
    expect(JSON.parse(byKey.chuc_vu.options)).toEqual({ lookupType: 'POSITION' });
    expect(byKey.chuc_vu_ghi_cu).toMatchObject({ type: 'text', required: 0, filterable: 0, show_in_list: 1, label: 'Chức vụ (ghi cũ)' });
    expect(byKey.chuc_danh).toMatchObject({ type: 'lookup', required: 0, label: 'Chức danh' });
    expect(JSON.parse(byKey.chuc_danh.options)).toEqual({ lookupType: 'PROFESSIONAL_TITLE' });

    // search_text: tên chức vụ + văn bản ghi cũ + giá trị khác, không dấu; chỉ mục lọc dùng id.
    expect((await recordOf(r.a)).search_text).toBe('truong khoa truong khoa 12');
    expect((await recordOf(r.c)).search_text).toBe('truong khoa noi');
    const filters = await getDb().selectFrom('record_filter_values').selectAll().where('field_id', '=', ids.chuc_vu).execute();
    expect(filters.every((f) => f.v_text === null)).toBe(true);
    expect(filters.map((f) => `${f.record_id}:${f.v_num}`).sort()).toEqual([
      `${r.a}:${pos.TRUONGKHOA}`, `${r.b}:${pos.PHOTRUONGKHOA}`, `${r.d}:${khong}`, `${r.e}:${khong}`,
    ].sort());

    const row = await conversion();
    expect(row?.status).toBe('DONE');
    expect(JSON.parse(row?.details ?? '{}')).toMatchObject({ total: 7, matched: 3, assignedNone: 2, pending: 2, legacyFieldKey: 'chuc_vu_ghi_cu', titleFieldKey: 'chuc_danh', experienceSource: true });

    const source = await getDb().selectFrom('criteria_sources').selectAll().where('criterion', '=', 'EXPERIENCE').executeTakeFirstOrThrow();
    expect(source.function_id).toBe(fnId);
    expect(JSON.parse(source.field_map ?? '{}')).toEqual({
      fromFieldId: ids.tu_ngay, toFieldId: ids.den_ngay, positionFieldId: ids.chuc_vu, typeFieldId: ids.loai,
      excludedTypeItemIds: [items.find((i) => i.code === 'NGHIVIEC')?.id],
    });

    const audits = await getDb().selectFrom('audit_logs').selectAll().where('entity', 'in', ['field', 'dataConversion']).execute();
    expect(audits.filter((a) => a.entity === 'field')).toHaveLength(3);
    expect(audits.filter((a) => a.entity === 'dataConversion')).toHaveLength(1);
    expect(audits.every((a) => a.action === 'UPDATE' && a.user_id === null)).toBe(true);
  });

  it('chạy lại không đổi gì (kể cả sau khi ADMIN sửa dữ liệu)', async () => {
    await createLegacyFunction();
    await addSampleRows();
    await runQtctConversion();
    const first = await snapshot();
    const again = await runQtctConversion();
    expect(again.status).toBe('DONE');
    expect(await snapshot()).toEqual(first);
  });

  it('khóa trường trùng (kể cả trường đã xóa) → hậu tố _2, _3', async () => {
    await createLegacyFunction();
    await getDb().insertInto('function_fields').values([
      { function_id: fnId, key: 'chuc_vu_ghi_cu', label: 'Cũ', type: 'text', deleted_at: new Date().toISOString() },
      { function_id: fnId, key: 'chuc_danh', label: 'Danh', type: 'text' },
      { function_id: fnId, key: 'chuc_danh_2', label: 'Danh 2', type: 'text' },
    ]).execute();
    const id = await addRecord({ chuc_vu: 'Trưởng khoa' });
    expect((await runQtctConversion()).status).toBe('DONE');
    expect(await dataOf(id)).toEqual({ chuc_vu: pos.TRUONGKHOA, chuc_vu_ghi_cu_2: 'Trưởng khoa' });
    const keys = (await fieldsOf()).map((f) => f.key);
    expect(keys).toEqual(expect.arrayContaining(['chuc_vu_ghi_cu_2', 'chuc_danh_3']));
    expect(JSON.parse((await conversion())?.details ?? '{}')).toMatchObject({ legacyFieldKey: 'chuc_vu_ghi_cu_2', titleFieldKey: 'chuc_danh_3' });
  });

  it('chức vụ trùng tên/mã sau chuẩn hóa → chờ; tên gọi phổ biến chỉ áp dụng khi mã đích tồn tại', async () => {
    await createLegacyFunction();
    await getDb().insertInto('lookup_items').values({ type: 'POSITION', code: 'TK2', name: 'TRƯỞNG KHOA' }).execute();
    await getDb().updateTable('lookup_items').set({ deleted_at: new Date().toISOString() }).where('code', '=', 'PHOTRUONGPHONG').execute();
    const dup = await addRecord({ chuc_vu: 'truong khoa' });
    const gone = await addRecord({ chuc_vu: 'Phó phòng' });
    const code = await addRecord({ chuc_vu: 'photruongkhoa' });
    await runQtctConversion();
    expect(await dataOf(dup)).toEqual({ chuc_vu_ghi_cu: 'truong khoa' });
    expect(await dataOf(gone)).toEqual({ chuc_vu_ghi_cu: 'Phó phòng' });
    expect(await dataOf(code)).toMatchObject({ chuc_vu: pos.PHOTRUONGKHOA });
  });

  it('không đặt nguồn EXPERIENCE nếu đã có hoặc thiếu trường ngày', async () => {
    await createLegacyFunction();
    await getDb().insertInto('criteria_sources').values({ criterion: 'EXPERIENCE', function_id: fnId, field_id: null, field_map: '{"giu":"nguyen"}', updated_by: null }).execute();
    await runQtctConversion();
    const source = await getDb().selectFrom('criteria_sources').select('field_map').where('criterion', '=', 'EXPERIENCE').executeTakeFirstOrThrow();
    expect(source.field_map).toBe('{"giu":"nguyen"}');
    expect(JSON.parse((await conversion())?.details ?? '{}').experienceSource).toBe(false);
  });

  it('NOT_NEEDED khi trường đã là lookup POSITION (cài mới)', async () => {
    await createLegacyFunction();
    await getDb().updateTable('function_fields').set({ type: 'lookup', options: '{"lookupType":"POSITION"}' }).where('function_id', '=', fnId).where('key', '=', 'chuc_vu').execute();
    const before = await fieldsOf();
    expect((await runQtctConversion()).status).toBe('NOT_NEEDED');
    expect((await conversion())?.status).toBe('NOT_NEEDED');
    expect(await fieldsOf()).toEqual(before);
  });

  it.each([
    ['không có chức năng', async () => undefined],
    ['trường chuc_vu đã xóa', async () => {
      await getDb().updateTable('function_fields').set({ deleted_at: new Date().toISOString() }).where('key', '=', 'chuc_vu').execute();
    }],
    ['chức năng đã xóa', async () => {
      await getDb().updateTable('functions').set({ deleted_at: new Date().toISOString() }).where('id', '=', fnId).execute();
    }],
    ['trường chuc_vu đổi sang kiểu khác', async () => {
      await getDb().updateTable('function_fields').set({ type: 'number' }).where('key', '=', 'chuc_vu').execute();
    }],
  ])('SKIPPED + lý do, không đổi dữ liệu: %s', async (name, mutate) => {
    if (name !== 'không có chức năng') await createLegacyFunction();
    if (name !== 'không có chức năng') await addRecord({ chuc_vu: 'Trưởng khoa' });
    await mutate();
    const before = await snapshot();
    const report = await runQtctConversion();
    expect(report.status).toBe('SKIPPED');
    const row = await conversion();
    expect(row?.status).toBe('SKIPPED');
    expect(JSON.parse(row?.details ?? '{}').reason).toBeTruthy();
    const after = await snapshot();
    expect({ ...after, conversions: [] }).toEqual({ ...before, conversions: [] });
    expect(await getDb().selectFrom('criteria_sources').select('criterion').where('criterion', '=', 'EXPERIENCE').execute()).toHaveLength(0);
  });

  it('lỗi giữa chừng: ROLLBACK toàn bộ, ghi FAILED, không ném lỗi; lần sau thử lại và DONE', async () => {
    await createLegacyFunction();
    const id = await addRecord({ chuc_vu: 'Trưởng khoa' });
    const before = await snapshot();
    getSqlite().exec(`CREATE TRIGGER fail_conv BEFORE INSERT ON audit_logs WHEN NEW.entity = 'dataConversion'
      BEGIN SELECT RAISE(ABORT, 'giả lập lỗi'); END`);

    const report = await runQtctConversion();
    expect(report.status).toBe('FAILED');
    expect(report.reason).toMatch(/giả lập lỗi/);
    const failed = await conversion();
    expect(failed?.status).toBe('FAILED');
    expect(JSON.parse(failed?.details ?? '{}').reason).toMatch(/giả lập lỗi/);
    const after = await snapshot();
    expect({ ...after, conversions: [] }).toEqual({ ...before, conversions: [] });
    expect(await dataOf(id)).toEqual({ chuc_vu: 'Trưởng khoa' });

    getSqlite().exec('DROP TRIGGER fail_conv');
    expect((await runQtctConversion()).status).toBe('DONE');
    expect((await conversion())?.status).toBe('DONE');
    expect(await dataOf(id)).toEqual({ chuc_vu: pos.TRUONGKHOA, chuc_vu_ghi_cu: 'Trưởng khoa' });
  });

  it('dry-run: báo cáo đúng, 20 chuỗi chờ nhiều nhất, không ghi gì', async () => {
    await createLegacyFunction();
    await addSampleRows();
    for (let i = 0; i < 25; i += 1) await addRecord({ chuc_vu: `Chức lạ ${String(i).padStart(2, '0')}` });
    await addRecord({ chuc_vu: ' CHỨC   lạ 00' });
    const before = await snapshot();

    const report = await dryRunQtctConversion();
    expect(report.status).toBe('PENDING');
    expect(report.stats).toEqual({ total: 33, matched: 3, assignedNone: 2, pending: 28 });
    expect(report.topPending).toHaveLength(20);
    expect(report.topPending?.[0]).toEqual({ text: 'Chức lạ 00', count: 2 });
    expect(formatConversionReport(report).join('\n')).toContain('Chờ chuẩn hóa: 28');
    expect(await snapshot()).toEqual(before);
    expect(await conversion()).toBeUndefined();
  });

  it('dry-run khi đã chuyển → báo trạng thái hiện có', async () => {
    await createLegacyFunction();
    await runQtctConversion();
    expect(await dryRunQtctConversion()).toMatchObject({ status: 'DONE' });
  });

  it('GET /api/planning/conversions: ADMIN thấy trạng thái, USER bị 403, chưa đăng nhập 401', async () => {
    await createLegacyFunction();
    await addRecord({ chuc_vu: 'Trưởng khoa' });
    await runQtctConversion();
    const admin = await ctx.loginAs('ADMIN');
    const res = await admin.agent.get('/api/planning/conversions');
    expect(res.status).toBe(200);
    // Có thêm CATALOG_UNIFY_V1 (migration 009) và TRAINING_FROM_RECORDS_V1 (migration 010), cài mới → NOT_NEEDED.
    expect(res.body.data.map((c: { name: string }) => c.name).sort()).toEqual(['CATALOG_UNIFY_V1', 'QTCT_CHUC_VU_V1', 'TRAINING_FROM_RECORDS_V1']);
    expect(res.body.data.find((c: { name: string }) => c.name === 'QTCT_CHUC_VU_V1')).toMatchObject({ status: 'DONE', details: { total: 1, matched: 1 } });
    expect(res.body.data.find((c: { name: string }) => c.name === 'CATALOG_UNIFY_V1')).toMatchObject({ status: 'NOT_NEEDED' });
    expect((await (await ctx.loginAs('USER')).agent.get('/api/planning/conversions')).status).toBe(403);
    expect((await ctx.anonymous().get('/api/planning/conversions')).status).toBe(401);
  });

  it('30.000 dòng chuyển đổi trong ≤ 15 giây', async () => {
    await createLegacyFunction();
    const sqlite = getSqlite();
    const insert = sqlite.prepare('INSERT INTO function_records (function_id, employee_id, data, search_text, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?)');
    const texts = ['Trưởng khoa', 'Phó khoa', 'Trưởng phòng', '', 'Chức lạ'];
    sqlite.transaction(() => {
      for (let i = 0; i < 30000; i += 1) insert.run(fnId, employeeId, JSON.stringify({ chuc_vu: texts[i % texts.length], so_qd: String(i) }), 'cu', userId, userId);
    })();

    const started = Date.now();
    const report = await runQtctConversion();
    const elapsed = Date.now() - started;
    expect(report.status).toBe('DONE');
    expect(report.stats).toEqual({ total: 30000, matched: 18000, assignedNone: 6000, pending: 6000 });
    expect(elapsed).toBeLessThan(15000);
  }, 60000);
});
