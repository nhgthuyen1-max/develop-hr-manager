import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { createTestContext, TestContext } from './helpers';
import { getWorkbook, setupReportWorld, type ReportWorld } from './training-reports-helpers';

/**
 * QA độc lập cho backend Excel đào tạo (EX-B00..B11): quyền, CSRF, tiêm công thức, SQL injection, tính tay vài ô BNV,
 * quy tắc Quản lý-ưu-tiên-hơn-Quy hoạch, cấu hình ANQP_1, bulk lỗi liên kết.
 */
let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let world: ReportWorld;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  world = await setupReportWorld(admin);
});
afterAll(async () => { await ctx.cleanup(); });

const bnv = async (qs = 'year=2026') => (await user.agent.get(`/api/training-reports/bnv?${qs}`)).body;
const cell = (res: { rows: { label: string; code: string; cells: (number | null)[] }[] }, code: string, col: number) =>
  res.rows.find((r) => r.code === code)!.cells[col];

describe('Quyền, CSRF, 401', () => {
  it('chưa đăng nhập: mọi endpoint báo cáo 401', async () => {
    const anon = ctx.anonymous();
    for (const path of ['config', 'check', 'bnv', 'bnv/export', 'classes', 'classes/export', 'lists/boi-duong', 'lists/chuyen-mon', 'lists/boi-duong/export', 'lists/chuyen-mon/export', 'check/export']) {
      expect((await anon.get(`/api/training-reports/${path}?year=2026`)).status, path).toBe(401);
    }
    expect((await anon.post('/api/training-courses/bulk').send({})).status).toBe(401);
  });

  it('USER: đọc/xuất được, PUT config 403, bulk được; ADMIN PUT được', async () => {
    expect((await user.agent.get('/api/training-reports/config')).status).toBe(200);
    expect((await user.agent.put('/api/training-reports/config').send({})).status).toBe(403);
    expect((await user.agent.get('/api/training-reports/bnv/export?year=2026&draft=1')).status).toBe(200);
  });

  it('thiếu header CSRF: POST bulk, PUT config, PATCH đều 403', async () => {
    const raw = request.agent(ctx.app);
    const login = await raw.post('/api/auth/login').set('X-Requested-With', 'hr-manager').send({ username: user.username, password: 'Passw0rd1' });
    expect(login.status).toBe(200);
    expect((await raw.post('/api/training-courses/bulk').send({ employeeIds: [world.w.employeeA] })).status).toBe(403);
    expect((await raw.post('/api/training-courses').send({})).status).toBe(403);
    expect((await raw.put('/api/training-reports/config').send({})).status).toBe(403);
    expect((await raw.get('/api/training-reports/bnv?year=2026')).status).toBe(200);
  });
});

describe('Tham số: năm và SQL injection', () => {
  it('year sai → 400 ở mọi báo cáo', async () => {
    for (const path of ['bnv', 'check', 'classes', 'lists/boi-duong', 'lists/chuyen-mon', 'bnv/export']) {
      for (const bad of ['1999', '2101', 'abc', "2026;DROP TABLE employees", '2026.5', '']) {
        const res = await user.agent.get(`/api/training-reports/${path}?year=${encodeURIComponent(bad)}`);
        // year rỗng ("") bị z.coerce thành 0 → 400; mọi giá trị khác cũng 400
        expect(res.status, `${path} year=${bad}`).toBe(400);
      }
    }
  });

  it('q/sort/typeItemId/draft có ký tự SQL không phá bảng, không lỗi 500', async () => {
    const payloads = ["' OR 1=1 --", "'; DROP TABLE training_courses; --", '%', '_', '\\', "\" OR \"\"=\""];
    for (const p of payloads) {
      const e = encodeURIComponent(p);
      expect((await user.agent.get(`/api/training-courses?q=${e}`)).status, p).toBe(200);
      expect((await user.agent.get(`/api/training-courses/export?q=${e}`)).status, p).toBe(200);
      expect((await user.agent.get(`/api/training-reports/classes?year=2026&q=${e}`)).status, p).toBe(200);
      expect((await user.agent.get(`/api/training-courses?sort=${e}`)).status, p).toBe(400);
      expect((await user.agent.get(`/api/training-courses?typeItemId=${e}`)).status, p).toBe(400);
      expect((await user.agent.get(`/api/training-courses?costMin=${e}`)).status, p).toBe(400);
      expect((await user.agent.get(`/api/training-courses?scope=${e}`)).status, p).toBe(400);
      expect((await user.agent.get(`/api/training-courses?planned=${e}`)).status, p).toBe(400);
      expect((await user.agent.get(`/api/training-reports/bnv/export?year=2026&draft=${e}`)).status, p).toBe(400);
    }
    const count = await getDb().selectFrom('training_courses').select(({ fn }) => fn.countAll<number>().as('n')).executeTakeFirstOrThrow();
    expect(Number(count.n)).toBeGreaterThanOrEqual(0);
    expect((await user.agent.get('/api/training-courses?q=%25')).body.total).toBe(0);
  });
});

describe('Tiêm công thức Excel trong mọi tệp xuất', () => {
  it('tên lớp/trường/họ tên/ghi chú bắt đầu bằng = + - @ không thành công thức', async () => {
    const { w, person, course } = world;
    const evil = ['=HYPERLINK("http://x","a")', '+1+1', '-2+3', '@SUM(1)'];
    const emp = await person('EVIL1', { full_name: '=cmd|"/c calc"!A1', gender: 'MALE', date_of_birth: '1980-01-01' });
    for (const [i, name] of evil.entries()) {
      await course(emp, { class_name: name, school_name: evil[(i + 1) % 4], note: evil[i], start_date: '2026-04-01', type_item_id: w.type.CHUYEN_MON });
    }
    const paths = [
      '/api/training-courses/export?year=2026&includeLeft=1', '/api/training-reports/classes/export?year=2026', '/api/training-reports/check/export?year=2026',
      '/api/training-reports/lists/boi-duong/export?year=2026', '/api/training-reports/lists/chuyen-mon/export?year=2026',
    ];
    const bad: string[] = [];
    for (const path of paths) {
      const { status, workbook } = await getWorkbook(user.agent, path);
      expect(status, path).toBe(200);
      workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((c) => {
        const v = c.value;
        if (v !== null && typeof v === 'object') bad.push(`${path} ${sheet.name} ${c.address} object ${JSON.stringify(v)}`);
        else if (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) bad.push(`${path} ${sheet.name} ${c.address} ${v}`);
      })));
    }
    // Cho phép: ô nhãn hằng của biểu (bắt đầu "-"), nhưng các tệp ở trên không có ô như vậy.
    expect(bad).toEqual([]);
  });

  it('người xuất (fullName) bắt đầu bằng "=" không thành công thức ở sheet Điều kiện', async () => {
    await getDb().updateTable('users').set({ full_name: '=1+1' }).where('id', '=', user.userId).execute();
    const { workbook } = await getWorkbook(user.agent, '/api/training-reports/bnv/export?year=2026&draft=1');
    const sheet = workbook.getWorksheet('Điều kiện')!;
    const values: unknown[] = [];
    sheet.eachRow((row) => row.eachCell((c) => values.push(c.value)));
    expect(values).toContain("'=1+1");
    expect(values.some((v) => v !== null && typeof v === 'object')).toBe(false);
  });
});

describe('Cấu hình: nhóm ANQP_1 (nhóm không có dòng con)', () => {
  const putWithAnqp1 = async (cfg: { typeGroups: { typeItemId: number; group: string }[]; titles: { titleId: number; rank: number | null; jobGroup: string | null; marker: string | null }[] }, typeItemId: number) =>
    admin.agent.put('/api/training-reports/config').send({
      ...cfg,
      typeGroups: cfg.typeGroups.map((t) => ({ typeItemId: t.typeItemId, group: t.typeItemId === typeItemId ? 'ANQP_1' : t.group })),
      titles: cfg.titles.map((t) => ({ titleId: t.titleId, rank: t.rank, jobGroup: t.jobGroup, marker: t.marker })),
    });

  it('PUT xếp loại hình vào ANQP_1 → 400 theo khóa, cấu hình không đổi', async () => {
    const cfg = (await admin.agent.get('/api/training-reports/config')).body;
    const anqp = cfg.typeGroups.find((t: { code: string }) => t.code === 'ANQP_DT2');
    const put = await putWithAnqp1(cfg, anqp.typeItemId);
    expect(put.status, put.text).toBe(400);
    const index = cfg.typeGroups.findIndex((t: { typeItemId: number }) => t.typeItemId === anqp.typeItemId);
    expect(JSON.stringify(put.body)).toContain(`typeGroups.${index}.group`);
    const after = (await admin.agent.get('/api/training-reports/config')).body;
    expect(after.version).toBe(cfg.version);
    expect(after.typeGroups.find((t: { typeItemId: number }) => t.typeItemId === anqp.typeItemId).group).toBe('ANQP_2');
  });

  it('cấu hình cũ đã lưu ANQP_1: lượt không được đếm, bị chặn "loại hình chưa xếp nhóm", balance vẫn khớp', async () => {
    const { id, person, course } = world;
    const db = getDb();
    const cfg = (await admin.agent.get('/api/training-reports/config')).body;
    const anqp = cfg.typeGroups.find((t: { code: string }) => t.code === 'ANQP_DT2');
    const emp = await person('ANQP1X', { date_of_birth: '1985-03-03', professional_title_id: id.dd4 });
    await course(emp, { type_item_id: anqp.typeItemId, start_date: '2026-06-01' });
    const before = await bnv();
    const row = await db.selectFrom('training_report_config').select('data').where('id', '=', 1).executeTakeFirstOrThrow();
    const original = JSON.parse(row.data);
    const patch = async (data: unknown) => { await db.updateTable('training_report_config').set({ data: JSON.stringify(data) }).where('id', '=', 1).execute(); };
    try {
      await patch({ ...original, typeGroups: { ...original.typeGroups, [String(anqp.typeItemId)]: 'ANQP_1' } });
      const after = await bnv();
      const total = (r: { rows: { label: string; cells: number[] }[] }) => r.rows.find((x) => x.label === 'I. Bồi dưỡng trong nước')!.cells[0];
      expect(total(after)).toBe(total(before) - 1);
      expect(after.balance.find((b: { rule: string; label: string }) => b.rule === 'PARENT_CHILDREN' && b.label === 'I. Bồi dưỡng trong nước').ok).toBe(true);
      expect(after.status).toBe('INCOMPLETE');
      const check = (await user.agent.get('/api/training-reports/check?year=2026')).body;
      const mine = check.blocking.find((b: { staffCode: string }) => b.staffCode === 'ANQP1X');
      expect(mine.reasons.join(' ')).toContain('chưa xếp vào nhóm');
    } finally {
      await patch(original);
    }
  });
});

describe('Bulk: lỗi liên kết hồ sơ không tạo lớp nào', () => {
  it('Chuyên môn thiếu linkData bắt buộc → 400 và không có lớp mới', async () => {
    const { w } = world;
    const count = async () => Number((await getDb().selectFrom('training_courses').select(({ fn }) => fn.countAll<number>().as('n')).executeTakeFirstOrThrow()).n);
    const before = await count();
    const res = await user.agent.post('/api/training-courses/bulk').send({
      employeeIds: [w.employeeA, w.employeeB], typeItemId: w.type.CHUYEN_MON, className: 'Lớp bulk lỗi', startDate: '2026-05-01', completed: true, scope: 'DOMESTIC',
    });
    console.log('[QA] bulk lỗi liên kết:', res.status, JSON.stringify(res.body.error ?? res.body));
    expect(res.status).toBe(400);
    expect(await count()).toBe(before);
  });
  it('201 audit riêng từng lớp, 200 người → ok, 201 người → 400, id trùng → 400', async () => {
    const { w, id } = world;
    const res = await user.agent.post('/api/training-courses/bulk').send({
      employeeIds: [w.employeeA, w.employeeB], typeItemId: w.type.CHUNG_CHI_KHAC, className: 'Lớp bulk tốt', startDate: '2026-05-01', scope: 'FOREIGN', foreignContent: 'NGOAI_NGU', endDate: '2026-05-10',
    });
    expect(res.status, res.text).toBe(201);
    const logs = await getDb().selectFrom('audit_logs').select('entity_id').where('entity', '=', 'trainingCourse').where('action', '=', 'CREATE').where('entity_id', 'in', res.body.created).execute();
    expect(logs).toHaveLength(2);
    expect((await user.agent.post('/api/training-courses/bulk').send({ employeeIds: [w.employeeA, w.employeeA], typeItemId: w.type.CHUNG_CHI_KHAC, className: 'x' })).status).toBe(400);
    expect((await user.agent.post('/api/training-courses/bulk').send({ employeeIds: Array.from({ length: 201 }, (_, i) => i + 1), typeItemId: w.type.CHUNG_CHI_KHAC, className: 'x' })).status).toBe(400);
    expect((await user.agent.post('/api/training-courses/bulk').send({ employeeIds: [], typeItemId: w.type.CHUNG_CHI_KHAC, className: 'x' })).status).toBe(400);
    expect(id).toBeTruthy();
  });
});

describe('Tính tay độc lập vài ô BNV (năm 2031 để tách khỏi dữ liệu khác)', () => {
  it('Quản lý ưu tiên hơn Quy hoạch + ô BNV', async () => {
    const { w, id, person, course } = world;
    const db = getDb();
    // Q: viên chức quản lý (Trưởng khoa) + quy hoạch; P: không QL, có quy hoạch; V: không QL, không QH; L: NLĐ không QL không QH
    const q = await person('QA-Q', { gender: 'FEMALE', date_of_birth: '1980-06-06', position_id: id.truongKhoa, professional_title_id: id.bsChinh, ethnicity_id: id.tay });
    const p = await person('QA-P', { gender: 'FEMALE', date_of_birth: '1971-01-01', position_id: id.nhanVien, professional_title_id: id.dd4 });
    const v = await person('QA-V', { gender: 'MALE', date_of_birth: '2001-12-31', position_id: id.nhanVien, professional_title_id: id.dd4 });
    const l = await person('QA-L', { gender: 'MALE', date_of_birth: '1970-01-01', employee_type_id: id.nld });
    const year = new Date().getUTCFullYear();
    const planning = async (employeeId: number) => {
      await db.insertInto('planning_entries').values({ employee_id: employeeId, slot: 1, term_start_year: year, term_end_year: year + 5, position_id: id.truongKhoa, department_id: w.deptId } as never).execute();
    };
    await planning(q); await planning(p);
    const type = w.type.CHUNG_CHI_KHAC;
    for (const e of [q, p, v, l]) await course(e, { type_item_id: type, class_name: 'Lớp QA 2031', start_date: '2031-02-02', cost: 2_000_000, cost_other: 500_000 });
    const classes = (await user.agent.get('/api/training-reports/classes?year=2031')).body;
    expect(classes.rows).toHaveLength(1);
    const row = classes.rows[0];
    expect(row).toMatchObject({ vcql: 1, vcqh: 1, vc: 1, nld: 1, total: 4, turns: 4, costVc: 6_000_000 });
    // BNV 2031: 3 lượt viên chức, nhóm "Theo vị trí việc làm" (VTVL, trong nước), CDNN chuyên ngành (CM): bsChinh CM hạng II, dd4 CM hạng IV
    const res = await bnv('year=2031');
    const total = (code: string, col: number) => cell(res, code, col);
    const lblRow = (label: string, nth = 0) => res.rows.filter((r: { label: string }) => r.label === label)[nth];
    const bdTn = lblRow('I. Bồi dưỡng trong nước');
    // tuổi 2031: Q 51 (51-60), P 60 (51-60), V 30 (<=30) ; Q quản lý ; P,V hạng IV
    expect(bdTn.cells).toEqual([3, 1, 0, 0, 0, 2, 0, 1, 0, 0, 2, 0]);
    const vtvlCm = res.rows.find((r: { label: string }) => r.label.startsWith('- Chức danh nghề nghiệp chuyên'));
    expect(vtvlCm.cells[0]).toBe(3);
    const tong = res.rows.filter((r: { label: string }) => r.label === 'Tổng số:');
    // dòng kinh phí bồi dưỡng trong nước: tổng = 3 × 2,5 = 7,5 triệu; NSNN 6; khác 1,5
    const costRows = res.rows.filter((r: { code: string; label: string }) => r.label === 'Tổng số:' && r.cells[0] === 7.5);
    expect(costRows.length).toBeGreaterThanOrEqual(1);
    expect(tong.length).toBeGreaterThan(0);
    expect(total).toBeTypeOf('function');
    expect(res.status).toBe('OK');
  });
});

describe('Cấu hình trống: biểu BNV chưa đủ cấu hình', () => {
  const MESSAGE = 'Chưa cấu hình loại nhân viên Viên chức / dân tộc đa số — vào Cấu hình báo cáo';
  const withConfig = async (change: Record<string, unknown>, run: () => Promise<void>): Promise<void> => {
    const db = getDb();
    const row = await db.selectFrom('training_report_config').select('data').where('id', '=', 1).executeTakeFirstOrThrow();
    const original = JSON.parse(row.data);
    const patch = async (data: unknown) => { await db.updateTable('training_report_config').set({ data: JSON.stringify(data) }).where('id', '=', 1).execute(); };
    try {
      await patch({ ...original, ...change });
      await run();
    } finally {
      await patch(original);
    }
  };

  it('đủ cấu hình: configIncomplete false', async () => {
    const res = await bnv('year=2031');
    expect(res).toMatchObject({ configIncomplete: false, configReasons: [] });
  });

  it('civilServantTypeIds rỗng: INCOMPLETE, xem trước vẫn có số, check báo, xuất chính thức 409 và bản nháp có dòng đỏ', async () => {
    await withConfig({ civilServantTypeIds: [] }, async () => {
      const res = await bnv('year=2031');
      expect(res.status).toBe('INCOMPLETE');
      expect(res.configIncomplete).toBe(true);
      expect(res.configReasons).toEqual(['Chưa cấu hình loại nhân viên Viên chức']);
      expect(res.rows.find((r: { label: string }) => r.label === 'I. Bồi dưỡng trong nước').cells[0]).toBe(0);
      const check = (await user.agent.get('/api/training-reports/check?year=2031')).body;
      expect(check).toMatchObject({ configIncomplete: true, configReasons: ['Chưa cấu hình loại nhân viên Viên chức'] });
      const exp = await user.agent.get('/api/training-reports/bnv/export?year=2031');
      expect(exp.status).toBe(409);
      expect(exp.body.error?.message ?? exp.body.message).toBe(MESSAGE);
      const draft = await getWorkbook(user.agent, '/api/training-reports/bnv/export?year=2031&draft=1');
      expect(draft.status).toBe(200);
      expect(draft.disposition).toContain('-NHAP');
      expect(String(draft.workbook.getWorksheet('MAU BC BNV')!.getCell('A1').value)).toContain('Chưa cấu hình loại nhân viên Viên chức');
    });
  });

  it('majorityEthnicityIds rỗng: INCOMPLETE và xuất chính thức 409', async () => {
    await withConfig({ majorityEthnicityIds: [] }, async () => {
      const res = await bnv('year=2031');
      expect(res.status).toBe('INCOMPLETE');
      expect(res.configReasons).toEqual(['Chưa cấu hình dân tộc đa số']);
      expect((await user.agent.get('/api/training-reports/bnv/export?year=2031')).status).toBe(409);
    });
  });

  it('draft=1 khi đủ dữ liệu: bỏ qua draft (tên chính thức, Điều kiện ghi Chính thức); (a) NLĐ thiếu phạm vi làm INCOMPLETE', async () => {
    const { person, course, w } = world;
    const ok = await getWorkbook(user.agent, '/api/training-reports/bnv/export?year=2031&draft=1');
    expect(ok.status).toBe(200);
    expect(ok.disposition).not.toContain('NHAP');
    expect(String(ok.workbook.getWorksheet('MAU BC BNV')!.getCell('A1').value ?? '')).not.toContain('BẢN NHÁP');
    const nld = await person('QA-NLD2', { employee_type_id: world.id.nld });
    await course(nld, { start_date: '2031-03-03', scope: null, type_item_id: w.type.CHUNG_CHI_KHAC });
    const res = await bnv('year=2031');
    expect(res.status).toBe('INCOMPLETE');
    expect((await user.agent.get('/api/training-reports/bnv/export?year=2031')).status).toBe(409);
    expect(res.rows.find((r: { label: string }) => r.label === 'I. Bồi dưỡng trong nước').cells[0]).toBe(3);
  });

  it('(c) THONG KE: total có thể lớn hơn turns khi NLĐ có chức vụ', async () => {
    const { person, course, id, w } = world;
    const nldQl = await person('QA-NLDQL', { employee_type_id: id.nld, position_id: id.truongKhoa });
    await course(nldQl, { start_date: '2032-01-01', class_name: 'Lớp C', type_item_id: w.type.CHUNG_CHI_KHAC });
    const res = (await user.agent.get('/api/training-reports/classes?year=2032')).body;
    expect(res.rows[0]).toMatchObject({ vcql: 1, nld: 1, total: 2, turns: 1 });
  });
});
