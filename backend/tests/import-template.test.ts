import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import { LOOKUP_TYPES } from '../src/modules/lookups/types';
import { EMPLOYEE_IMPORT_KEYS } from '../src/modules/import/columns-employee';
import { readXlsxUpload } from '../src/modules/import/xlsx-reader';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let seq = 0;

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
});
afterAll(async () => {
  await ctx.cleanup();
});

async function download(path: string, agent = user.agent) {
  return agent.get(path).buffer(true).parse((r, cb) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
}

async function open(path: string) {
  const res = await download(path);
  expect(res.status, res.status === 200 ? '' : res.body.toString()).toBe(200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(res.body as Buffer);
  return { workbook, res, buffer: res.body as Buffer };
}

const rowValues = (sheet: ExcelJS.Worksheet, row: number): string[] => {
  const out: string[] = [];
  sheet.getRow(row).eachCell({ includeEmpty: false }, (cell) => out.push(String(cell.value)));
  return out;
};

const metaOf = (workbook: ExcelJS.Workbook): Record<string, string> => {
  const meta: Record<string, string> = {};
  workbook.getWorksheet('_meta')!.eachRow((row) => {
    meta[String(row.getCell(1).value)] = String(row.getCell(2).value ?? '');
  });
  return meta;
};

async function createFunction(extraFields: Record<string, unknown>[] = []) {
  seq += 1;
  const fn = (await admin.agent.post('/api/functions').send({ name: `Bằng cấp ${seq}`, code: `bang_cap_${seq}` })).body;
  const cat = (await admin.agent.post('/api/lookup-catalogs').send({ name: seq === 1 ? 'Loại bằng' : `Loại bằng ${seq}` })).body;
  const item = (code: string, name: string, extra: Record<string, unknown> = {}) =>
    admin.agent.post(`/api/lookups/${cat.code}`).send({ code, name, ...extra });
  await item('THACSI', 'Thạc sĩ', { sortOrder: 2 });
  await item('DAIHOC', 'Đại học', { sortOrder: 1 });
  const hidden = (await item('AN', 'Mục ẩn', { sortOrder: 3 })).body;
  await admin.agent.patch(`/api/lookups/${cat.code}/${hidden.id}`).send({ isActive: false });
  const removed = (await item('XOA', 'Mục xóa', { sortOrder: 4 })).body;
  const token = (await admin.agent.post('/api/delete-requests').send({ entity: 'lookup', id: removed.id })).body;
  await admin.agent.delete(`/api/lookups/${cat.code}/${removed.id}`).send({ confirmToken: token.token, confirmText: token.confirmText });
  await item('=CMD', '=HYPERLINK("http://x")', { sortOrder: 5 });
  const mk = async (body: Record<string, unknown>) => {
    const res = await admin.agent.post(`/api/functions/${fn.id}/fields`).send(body);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body;
  };
  const fields = {
    loai: await mk({ label: 'Loại bằng', key: 'loai', type: 'lookup', options: { lookupType: cat.code }, required: true }),
    nganh: await mk({ label: 'Chuyên ngành', key: 'nganh', type: 'text', required: true, options: { maxLength: 100 } }),
    noi: await mk({ label: 'Nơi đào tạo', key: 'noi', type: 'text', options: { multiline: true } }),
    nam: await mk({ label: 'Năm tốt nghiệp', key: 'nam', type: 'number', options: { integer: true, min: 1950, max: 2100 } }),
    ngay: await mk({ label: 'Ngày cấp', key: 'ngay', type: 'date' }),
    chinh: await mk({ label: 'Bản chính', key: 'chinh', type: 'checkbox' }),
  };
  for (const extra of extraFields) await mk(extra);
  return { fn, cat, fields };
}

describe('B15 biểu mẫu chức năng (US-17)', () => {
  it('6 trường nhập được → 7 cột đúng thứ tự, hàng 1 nhãn có " *" cho bắt buộc, hàng 2 là key', async () => {
    const { fn } = await createFunction([{ label: 'Đính kèm tùy chọn', key: 'dinhkem', type: 'file' }]);
    const { workbook, res } = await open(`/api/imports/templates/functions/${fn.id}`);
    expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(res.headers['content-disposition']).toMatch(new RegExp(`mau-nhap-bang_cap_${seq}-\\d{8}\\.xlsx`));
    const sheet = workbook.getWorksheet('Dữ liệu')!;
    expect(rowValues(sheet, 1)).toEqual([
      'Mã CBVC *', 'Loại bằng *', 'Chuyên ngành *', 'Nơi đào tạo', 'Năm tốt nghiệp', 'Ngày cấp', 'Bản chính',
    ]);
    expect(rowValues(sheet, 2)).toEqual(['staffCode', 'loai', 'nganh', 'noi', 'nam', 'ngay', 'chinh']);
    expect(sheet.getRow(1).font?.bold).toBe(true);
    expect(sheet.getRow(2).font?.italic).toBe(true);
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 2 });
    expect(workbook.worksheets.map((w) => w.name)).toEqual(['Dữ liệu', 'Hướng dẫn', 'Danh mục', '_meta']);
    expect(workbook.getWorksheet('_meta')!.state).toBe('hidden');
  });

  it('trường đã xóa và trường file không bắt buộc không có cột; ADMIN thêm trường → biểu mẫu mới có cột và băm đổi', async () => {
    const { fn, fields } = await createFunction([{ label: 'Tệp', key: 'tep', type: 'file' }]);
    const before = await open(`/api/imports/templates/functions/${fn.id}`);
    const removed = (await admin.agent.post('/api/delete-requests').send({ entity: 'field', id: fields.chinh.id })).body;
    expect((await admin.agent.delete(`/api/fields/${fields.chinh.id}`).send({ confirmToken: removed.token, confirmText: removed.confirmText })).status).toBe(200);
    const afterDelete = await open(`/api/imports/templates/functions/${fn.id}`);
    expect(rowValues(afterDelete.workbook.getWorksheet('Dữ liệu')!, 2)).toEqual(['staffCode', 'loai', 'nganh', 'noi', 'nam', 'ngay']);
    expect(metaOf(afterDelete.workbook).definitionHash).not.toBe(metaOf(before.workbook).definitionHash);

    expect((await admin.agent.post(`/api/functions/${fn.id}/fields`).send({ label: 'Xếp loại', key: 'xeploai', type: 'text' })).status).toBe(201);
    const afterAdd = await open(`/api/imports/templates/functions/${fn.id}`);
    expect(rowValues(afterAdd.workbook.getWorksheet('Dữ liệu')!, 2)).toEqual(['staffCode', 'loai', 'nganh', 'noi', 'nam', 'ngay', 'xeploai']);
    expect(metaOf(afterAdd.workbook).definitionHash).not.toBe(metaOf(afterDelete.workbook).definitionHash);
  });

  it('_meta có target, functionCode, definitionHash ổn định giữa 2 lần tải khi định nghĩa không đổi', async () => {
    const { fn } = await createFunction();
    const a = metaOf((await open(`/api/imports/templates/functions/${fn.id}`)).workbook);
    const b = metaOf((await open(`/api/imports/templates/functions/${fn.id}`)).workbook);
    expect(a).toMatchObject({ target: 'function', functionCode: `bang_cap_${seq}` });
    expect(a.definitionHash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.definitionHash).toBe(b.definitionHash);
    expect(a.createdAt).toBeTruthy();
  });

  it('sheet "Danh mục" chỉ có mục hoạt động, chưa xóa, theo sort_order; tên bắt đầu "=" được thoát', async () => {
    const { fn } = await createFunction();
    const { workbook } = await open(`/api/imports/templates/functions/${fn.id}`);
    const sheet = workbook.getWorksheet('Danh mục')!;
    expect(sheet.getCell('A1').value).toBe('Loại bằng');
    expect([sheet.getCell('A2').value, sheet.getCell('B2').value]).toEqual(['Mã', 'Tên']);
    const codes: string[] = [];
    const names: string[] = [];
    for (let r = 3; r <= sheet.rowCount; r += 1) {
      codes.push(String(sheet.getCell(r, 1).value));
      names.push(String(sheet.getCell(r, 2).value));
    }
    expect(codes).toEqual(['DAIHOC', 'THACSI', "'=CMD"]);
    expect(names).toEqual(['Đại học', 'Thạc sĩ', `'=HYPERLINK("http://x")`]);
    expect(codes).not.toContain('AN');
    expect(codes).not.toContain('XOA');
  });

  it('định dạng Text cho Mã CBVC/cột mã, ngày dd/mm/yyyy; có data validation danh sách trỏ sheet Danh mục', async () => {
    const { fn } = await createFunction();
    const { workbook } = await open(`/api/imports/templates/functions/${fn.id}`);
    const sheet = workbook.getWorksheet('Dữ liệu')!;
    expect(sheet.getColumn(1).numFmt).toBe('@');
    expect(sheet.getColumn(5).numFmt).not.toBe('@'); // số
    expect(sheet.getColumn(6).numFmt).toBe('dd/mm/yyyy');
    const rule = (address: string) => sheet.getCell(address).dataValidation;
    expect(rule('B3')).toMatchObject({ type: 'list', allowBlank: true });
    expect(rule('B3').formulae[0]).toBe("'Danh mục'!$A$3:$A$5");
    expect(rule('B10002').formulae[0]).toBe("'Danh mục'!$A$3:$A$5");
    expect(rule('B10003')).toBeUndefined(); // đúng IMPORT_MAX_ROWS dòng
    expect(rule('B2')).toBeUndefined(); // không phủ hàng tiêu đề
    expect(rule('G3').formulae[0]).toBe('"Có,Không"');
    expect(rule('C3')).toBeUndefined();
  });

  it('sheet "Hướng dẫn": quy tắc chung (.xlsx, sao lưu + khóa ghi) và đủ mỗi cột với ràng buộc/ví dụ', async () => {
    const { fn } = await createFunction();
    const { workbook } = await open(`/api/imports/templates/functions/${fn.id}`);
    const sheet = workbook.getWorksheet('Hướng dẫn')!;
    const text: string[] = [];
    sheet.eachRow((row) => row.eachCell((cell) => text.push(String(cell.value))));
    const all = text.join('\n');
    expect(all).toContain('Chỉ nhận tệp Excel định dạng .xlsx');
    expect(all).toContain('sao lưu');
    expect(all).toContain('tạm khóa ghi');
    expect(all).toContain('10.000 dòng');
    const header = text.indexOf('Cột');
    expect(text.slice(header, header + 7)).toEqual(['Cột', 'Tên trường', 'Mã kỹ thuật', 'Kiểu', 'Bắt buộc', 'Ràng buộc', 'Ví dụ']);
    const rows: string[][] = [];
    sheet.eachRow((row) => {
      if (String(row.getCell(1).value).length === 1 && row.cellCount >= 7) {
        rows.push([1, 2, 3, 4, 5, 6, 7].map((c) => String(row.getCell(c).value ?? '')));
      }
    });
    expect(rows.map((r) => r[0])).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(rows[2]).toEqual(['C', 'Chuyên ngành', 'nganh', 'Văn bản', 'Có', 'Tối đa 100 ký tự', 'Văn bản']);
    expect(rows[3][5]).toBe('Tối đa 4000 ký tự; Được nhiều dòng');
    expect(rows[4][5]).toBe('Số nguyên; Tối thiểu 1950; Tối đa 2100');
    expect(rows[1][5]).toContain('Loại bằng');
    expect(rows[1][6]).toBe('DAIHOC');
    expect(rows[5][6]).toBe('31/12/2020');
  });

  it('tệp mẫu điền dữ liệu đọc lại được bằng xlsx-reader (cột, _meta, số hàng)', async () => {
    const { fn } = await createFunction();
    const { workbook } = await open(`/api/imports/templates/functions/${fn.id}`);
    const sheet = workbook.getWorksheet('Dữ liệu')!;
    sheet.getCell('A3').value = 'cb001';
    sheet.getCell('B3').value = 'DAIHOC';
    sheet.getCell('C3').value = 'Nội khoa';
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const parsed = await readXlsxUpload({ originalname: 'mau.xlsx', buffer }, { maxRows: 10000, maxBytes: 10 * 1024 * 1024 });
    expect(parsed.hasTechnicalRow).toBe(true);
    expect(parsed.columns.map((c) => c.key)).toEqual(['staffCode', 'loai', 'nganh', 'noi', 'nam', 'ngay', 'chinh']);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({ rowNumber: 3, cells: { staffCode: 'cb001', loai: 'DAIHOC', nganh: 'Nội khoa' } });
    expect(parsed.meta.target).toBe('function');
  });

  it('404 chức năng không tồn tại/đã xóa; 400 id sai; 409 trường file bắt buộc; 409 không còn trường nhập được; 409 chức năng tắt', async () => {
    expect((await download('/api/imports/templates/functions/999999')).status).toBe(404);
    expect((await download('/api/imports/templates/functions/abc')).status).toBe(400);

    const { fn } = await createFunction();
    const token = (await admin.agent.post('/api/delete-requests').send({ entity: 'function', id: fn.id })).body;
    expect((await admin.agent.delete(`/api/functions/${fn.id}`).send({ confirmToken: token.token, confirmText: token.confirmText })).status).toBe(200);
    expect((await download(`/api/imports/templates/functions/${fn.id}`)).status).toBe(404);

    seq += 1;
    const attach = (await admin.agent.post('/api/functions').send({ name: `Tập tin đính kèm ${seq}` })).body;
    await admin.agent.post(`/api/functions/${attach.id}/fields`).send({ label: 'Tệp', key: 'tep', type: 'file', required: true });
    await admin.agent.post(`/api/functions/${attach.id}/fields`).send({ label: 'Mô tả', key: 'mota', type: 'text' });
    const required = await download(`/api/imports/templates/functions/${attach.id}`);
    expect(required.status).toBe(409);
    expect(JSON.parse(required.body.toString()).error.code).toBe('IMPORT_NOT_SUPPORTED');

    seq += 1;
    const onlyFile = (await admin.agent.post('/api/functions').send({ name: `Chỉ tệp ${seq}` })).body;
    await admin.agent.post(`/api/functions/${onlyFile.id}/fields`).send({ label: 'Tệp', key: 'tep', type: 'file' });
    expect((await download(`/api/imports/templates/functions/${onlyFile.id}`)).status).toBe(409);
    const empty = (await admin.agent.post('/api/functions').send({ name: `Rỗng ${seq}` })).body;
    expect((await download(`/api/imports/templates/functions/${empty.id}`)).status).toBe(409);

    const { fn: off } = await createFunction();
    await admin.agent.patch(`/api/functions/${off.id}`).send({ isActive: false, version: off.version });
    expect((await download(`/api/imports/templates/functions/${off.id}`)).status).toBe(409);
  });

  it('401 khi chưa đăng nhập', async () => {
    expect((await ctx.anonymous().get('/api/imports/templates/employees')).status).toBe(401);
    expect((await ctx.anonymous().get('/api/imports/templates/functions/1')).status).toBe(401);
  });
});

describe('B15 biểu mẫu hồ sơ', () => {
  const EXPECTED_KEYS = [
    'staffCode', 'fullName', 'code2', 'alias', 'gender', 'dateOfBirth', 'unitCode', 'departmentCode', 'positionCode',
    'professionalTitleCode', 'employeeTypeCode', 'laborTypeCode', 'mainJobCode', 'officialDate', 'startDate', 'email',
    'phone', 'ethnicityCode', 'nationalityCode', 'religionCode', 'idNumber', 'idIssueDate', 'idIssuePlaceCode',
    'socialInsuranceNo', 'socialInsuranceDate', 'healthInsuranceNo', 'maritalStatusCode', 'educationLevelCode',
    'permanentAddress', 'temporaryAddress', 'hometown', 'birthPlace', 'medicalSpecialtyTypeCode', 'specialtyGroupCode',
    'stateMgmtGroupCode', 'leadershipGroupCode', 'note', 'evaluation',
  ];

  it('đúng danh sách cột 5.9.2, bắt buộc đúng 7 cột, mọi USER tải được', async () => {
    const { workbook, res } = await open('/api/imports/templates/employees');
    expect(res.headers['content-disposition']).toMatch(/mau-nhap-ho-so-\d{8}\.xlsx/);
    const sheet = workbook.getWorksheet('Dữ liệu')!;
    expect(rowValues(sheet, 2)).toEqual(EXPECTED_KEYS);
    expect(EMPLOYEE_IMPORT_KEYS).toEqual(EXPECTED_KEYS);
    const required = rowValues(sheet, 1).filter((label) => label.endsWith(' *'));
    expect(required).toEqual(['Mã CBVC *', 'Họ tên *', 'Giới tính *', 'Ngày sinh *', 'Mã đơn vị *', 'Mã khoa/phòng *', 'Mã loại nhân viên *']);
    expect(metaOf(workbook)).toMatchObject({ target: 'employees', functionCode: '' });
    expect(sheet.getColumn(1).numFmt).toBe('@');
    expect(sheet.getColumn(6).numFmt).toBe('dd/mm/yyyy');
    expect(sheet.getColumn(17).numFmt).toBe('@'); // phone
    expect(sheet.getColumn(21).numFmt).toBe('@'); // idNumber
  });

  it('Danh mục: giới tính, đơn vị, khoa/phòng và mọi loại danh mục chung; chỉ mục hoạt động', async () => {
    const db = getDb();
    const unit = await db.insertInto('units').values({ code: 'DV1', name: 'Đơn vị 1', sort_order: 1 }).returning('id').executeTakeFirstOrThrow();
    await db.insertInto('units').values({ code: 'DVAN', name: 'Đơn vị ẩn', is_active: 0 }).execute();
    await db.insertInto('departments').values({ unit_id: unit.id, code: 'KHOA1', name: 'Khoa Nội' }).execute();
    await db.insertInto('lookup_items').values([
      { type: 'POSITION', code: 'GD', name: 'Giám đốc', is_active: 1 },
      { type: 'POSITION', code: 'PGD', name: 'Phó giám đốc', is_active: 0 },
      { type: 'EMPLOYEE_TYPE', code: 'VC', name: 'Viên chức', is_active: 1 },
    ]).execute();
    const { workbook } = await open('/api/imports/templates/employees');
    const sheet = workbook.getWorksheet('Danh mục')!;
    const titles: Record<string, number> = {};
    for (let c = 1; c <= sheet.columnCount; c += 2) titles[String(sheet.getCell(1, c).value)] = c;
    expect(Object.keys(titles)).toHaveLength(3 + LOOKUP_TYPES.length); // giới tính, đơn vị, khoa/phòng + danh mục chung
    const list = (title: string) => {
      const c = titles[title];
      const out: string[] = [];
      for (let r = 3; r <= sheet.rowCount; r += 1) if (sheet.getCell(r, c).value) out.push(String(sheet.getCell(r, c).value));
      return out;
    };
    expect(list('Đơn vị')).toEqual(['DV1']);
    expect(list('Khoa/phòng')).toEqual(['KHOA1']);
    expect(list('Chức vụ')).toEqual(['GD']);
    expect(list('Loại nhân viên')).toEqual(['VC']);
    expect(Object.keys(titles)).toContain('Giới tính');
    expect(list('Giới tính')).toEqual(['NAM', 'NU']);
    const data = workbook.getWorksheet('Dữ liệu')!;
    expect(data.getCell('E3').dataValidation.formulae[0]).toMatch(/^'Danh mục'!\$[A-Z]+\$3:\$[A-Z]+\$4$/);
    expect(data.getCell('G3').dataValidation.formulae[0]).toMatch(/^'Danh mục'!\$[A-Z]+\$3:\$[A-Z]+\$3$/); // 1 đơn vị
  });

  it('Hướng dẫn có đủ 38 cột; hồ sơ KHÔNG có ảnh/status/leftDate', async () => {
    const { workbook } = await open('/api/imports/templates/employees');
    const guide = workbook.getWorksheet('Hướng dẫn')!;
    const keys: string[] = [];
    guide.eachRow((row) => {
      if (String(row.getCell(1).value).length <= 2 && row.cellCount >= 7 && row.getCell(1).value !== 'Cột') {
        keys.push(String(row.getCell(3).value));
      }
    });
    expect(keys).toEqual(EXPECTED_KEYS);
    for (const banned of ['photo', 'status', 'leftDate']) expect(keys).not.toContain(banned);
  });
});
