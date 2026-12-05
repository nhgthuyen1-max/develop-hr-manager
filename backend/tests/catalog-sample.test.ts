import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb, getSqlite } from '../src/db/connection';
import { seedBase } from '../src/db/seed/base';
import { seedDemo, seedDemoSalary } from '../src/db/seed/demo';
import { seedSampleEmployees } from '../src/db/seed/sample-data';
import { listDefinitions } from '../src/modules/functions/service';
import { validateRecordData } from '../src/modules/records/dynamic-validator';
import { loadRecordContext } from '../src/modules/records/service';
import { createTestContext, TestContext } from './helpers';

/** DM-B09: dữ liệu mẫu ví dụ lương của `seed:demo` (Xếp loại lương → Bậc lương → Hệ số chỉ đọc). */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
type Body = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  await seedBase();
  await seedDemo();
}, 60_000);
afterAll(async () => ctx.cleanup());

describe('DM-B09 seed ví dụ lương', () => {
  it('không có trong seed cơ bản (P3); seed:demo thêm 2 danh mục, trường CDNN, chức năng và bản ghi mẫu; chạy lại không thêm', async () => {
    expect(getSqlite().prepare("SELECT COUNT(*) AS n FROM lookup_catalogs WHERE code IN ('XEP_LOAI_LUONG','BAC_LUONG')").get()).toEqual({ n: 0 });
    const first = await seedDemoSalary();
    expect(first.catalogsAdded).toBe(2);
    expect(first.itemsAdded).toBe(4 + 12);
    expect(first.recordsAdded).toBeGreaterThanOrEqual(20);
    expect(await seedDemoSalary()).toEqual({ catalogsAdded: 0, itemsAdded: 0, recordsAdded: 0 });

    const steps = await admin.agent.get('/api/lookups/BAC_LUONG');
    expect(steps.status, steps.text).toBe(200);
    expect(steps.body.data).toHaveLength(12);
    const a12 = steps.body.data.find((s: Body) => s.code === 'A1-2');
    expect(a12.data).toMatchObject({ bac: 2, he_so: 2.67 });
    expect(a12.refs.xep_loai).toMatchObject({ code: 'A1', display: 'Viên chức loại A1' });

    const classes = (await admin.agent.get('/api/lookups/XEP_LOAI_LUONG')).body.data as Body[];
    const a1 = classes.find((c) => c.code === 'A1')!;
    const filtered = await admin.agent.get(`/api/lookups/BAC_LUONG?active=true&filterField=xep_loai&filterValue=${a1.id}`);
    expect(filtered.body.data.map((s: Body) => s.code)).toEqual(['A1-1', 'A1-2', 'A1-3']);
  });

  it('CDNN có trường "Xếp loại lương" (liên kết) và chức danh mẫu đã điền; hồ sơ không bị đổi', async () => {
    const detail = (await admin.agent.get('/api/lookup-catalogs')).body.data.find((c: Body) => c.code === 'PROFESSIONAL_TITLE') as Body;
    const catalog = (await admin.agent.get(`/api/lookup-catalogs/${detail.id}`)).body;
    expect(catalog.fields.map((f: Body) => [f.key, f.type])).toContainEqual(['xep_loai_luong', 'lookup']);
    const titles = (await admin.agent.get('/api/lookups/PROFESSIONAL_TITLE')).body.data as Body[];
    expect(titles.find((t) => t.code === 'BACSI')!.refs.xep_loai_luong).toMatchObject({ code: 'A1' });
    expect(titles.find((t) => t.code === 'CHUYENVIEN')!.data).toEqual({});
  });

  it('chức năng "Diễn biến lương" có bản ghi mẫu hợp lệ: bậc thuộc xếp loại đã chọn, hệ số suy ra từ bậc', async () => {
    const [fn] = await listDefinitions({ includeInactive: false, functionId: (await getDb().selectFrom('functions').select('id').where('code', '=', 'dien_bien_luong').executeTakeFirstOrThrow()).id });
    expect(fn.fields.map((f) => f.key)).toEqual(['xep_loai_luong', 'bac_luong', 'he_so', 'ngay_huong']);
    const context = await loadRecordContext(getDb() as never, fn.id);
    const records = getSqlite().prepare('SELECT employee_id, data FROM function_records WHERE function_id = ?').all(fn.id) as { employee_id: number; data: string }[];
    expect(records.length).toBeGreaterThanOrEqual(20);
    for (const record of records) expect(validateRecordData(context, JSON.parse(record.data)).errors).toEqual({});
    const listed = await admin.agent.get(`/api/employees/${records[0].employee_id}/records?functionId=${fn.id}`);
    expect(listed.status, listed.text).toBe(200);
    const row = (listed.body.data ?? listed.body)[0] as Body;
    expect(typeof row.attrs.he_so).toBe('number');
    expect(row.data.he_so).toBeUndefined();
  });

  it('sample-data bỏ qua chức năng có trường lookup_attr khi sinh bản ghi ngẫu nhiên', async () => {
    const fnId = (await getDb().selectFrom('functions').select('id').where('code', '=', 'dien_bien_luong').executeTakeFirstOrThrow()).id;
    const before = (getSqlite().prepare('SELECT COUNT(*) AS n FROM function_records WHERE function_id = ?').get(fnId) as { n: number }).n;
    await seedSampleEmployees({ employees: 60, recordsPerEmployee: 4, prefix: 'DM', idPrefix: '079', seed: 11 });
    expect((getSqlite().prepare('SELECT COUNT(*) AS n FROM function_records WHERE function_id = ?').get(fnId) as { n: number }).n).toBe(before);
  });
});
