import { expect } from 'vitest';
import { getDb } from '../src/db/connection';
import type { TestContext } from './helpers';

type Session = Awaited<ReturnType<TestContext['loginAs']>>;

export interface TrainingWorld {
  employeeA: number;
  employeeB: number;
  unitId: number;
  deptId: number;
  proFn: number;
  politicalFn: number;
  certFn: number;
  /** Mục loại hình theo mã (CHUYEN_MON, LY_LUAN_CHINH_TRI, CHUNG_CHI_QUAN_LY, CHUNG_CHI_KHAC). */
  type: Record<string, number>;
  /** Mục danh mục: DAIHOC, THS, TRUNG_CAP, CAO_CAP, QLNN_CV, QLNN_KHAC. */
  item: Record<string, number>;
  fileFieldKey: string;
}

const must = async (res: PromiseLike<{ status: number; text: string; body: any }>, status: number) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = await res;
  expect(r.status, r.text).toBe(status);
  return r.body;
};

/**
 * Dựng 3 chức năng đích (Trình độ chuyên môn / Lý luận chính trị / Chứng chỉ quản lý) theo mẫu seed, nguồn tiêu chí
 * PRO/POLITICAL, 2 nhân sự và các mục loại hình hệ thống (migration 010).
 */
export async function setupTrainingWorld(admin: Session): Promise<TrainingWorld> {
  const db = getDb();
  const post = (path: string, body: object) => must(admin.agent.post(path).send(body), 201);
  const unitId = (await db.insertInto('units').values({ code: 'TU', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow()).id;
  const deptId = (await db.insertInto('departments').values({ unit_id: unitId, code: 'TK', name: 'Khoa' }).returning('id').executeTakeFirstOrThrow()).id;
  const typeId = (await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'TVC', name: 'VC' }).returning('id').executeTakeFirstOrThrow()).id;
  const employee = async (code: string) => (await db.insertInto('employees').values({
    full_name: `Người ${code}`, staff_code: code, search_text: code.toLowerCase(), gender: 'MALE', date_of_birth: '1990-01-01',
    unit_id: unitId, department_id: deptId, employee_type_id: typeId,
  }).returning('id').executeTakeFirstOrThrow()).id;

  const item: Record<string, number> = {};
  const catalog = async (name: string, items: [string, string][]) => {
    const cat = await post('/api/lookup-catalogs', { name });
    for (const [code, label] of items) item[code] = (await post(`/api/lookups/${cat.code}`, { code, name: label })).id;
    return cat.code as string;
  };
  const field = (fnId: number, key: string, label: string, type: string, options?: object, required = false) =>
    post(`/api/functions/${fnId}/fields`, { key, label, type, options, required });

  const bang = await catalog('Loại bằng', [['DAIHOC', 'Đại học'], ['THS', 'Thạc sĩ']]);
  const llct = await catalog('Trình độ LLCT', [['TRUNG_CAP', 'Trung cấp'], ['CAO_CAP', 'Cao cấp']]);
  const chungChi = await catalog('Loại chứng chỉ', [['QLNN_CV', 'QLNN ngạch chuyên viên'], ['QLNN_KHAC', 'QLNN khác']]);

  const proFn = (await post('/api/functions', { name: 'Trình độ chuyên môn' })).id as number;
  const pro = await field(proFn, 'loai_bang', 'Loại bằng', 'lookup', { lookupType: bang }, true);
  await field(proFn, 'chuyen_nganh', 'Chuyên ngành', 'text', undefined, true);
  await field(proFn, 'noi_dao_tao', 'Nơi đào tạo', 'text');
  await field(proFn, 'nam_tot_nghiep', 'Năm tốt nghiệp', 'number', { integer: true });
  await field(proFn, 'so_van_bang', 'Số văn bằng', 'text');
  await field(proFn, 'tep', 'Tệp', 'file');

  const politicalFn = (await post('/api/functions', { name: 'Lý luận chính trị' })).id as number;
  const political = await field(politicalFn, 'trinh_do', 'Trình độ', 'lookup', { lookupType: llct }, true);
  await field(politicalFn, 'noi_dao_tao', 'Nơi đào tạo', 'text');
  await field(politicalFn, 'nam_tot_nghiep', 'Năm tốt nghiệp', 'number', { integer: true });

  const certFn = (await post('/api/functions', { name: 'Chứng chỉ quản lý' })).id as number;
  await field(certFn, 'loai_chung_chi', 'Loại chứng chỉ', 'lookup', { lookupType: chungChi }, true);
  await field(certFn, 'noi_cap', 'Nơi cấp', 'text');
  await field(certFn, 'ngay_cap', 'Ngày cấp', 'date');

  const source = (criterion: string, functionId: number, f: { id: number }, ranks: [string, number][]) =>
    must(admin.agent.put(`/api/planning/criteria-sources/${criterion}`).send({ functionId, fieldId: f.id, ranks: ranks.map(([c, r]) => ({ catalogItemId: item[c], rankValue: r })) }), 200);
  await source('PRO', proFn, pro, [['DAIHOC', 1], ['THS', 2]]);
  await source('POLITICAL', politicalFn, political, [['TRUNG_CAP', 1], ['CAO_CAP', 2]]);

  const types = await db.selectFrom('lookup_items').select(['id', 'code']).where('type', '=', 'LOAI_HINH_DAO_TAO').execute();
  return {
    employeeA: await employee('T001'), employeeB: await employee('T002'), unitId, deptId, proFn, politicalFn, certFn,
    type: Object.fromEntries(types.map((t) => [t.code, t.id])), item, fileFieldKey: 'tep',
  };
}

/** Bản ghi chưa xóa của một nhân sự trong một chức năng (đọc thẳng DB), sắp theo id. */
export async function liveRecords(employeeId: number, functionId: number): Promise<{ id: number; version: number; data: Record<string, unknown> }[]> {
  const rows = await getDb().selectFrom('function_records').select(['id', 'version', 'data'])
    .where('employee_id', '=', employeeId).where('function_id', '=', functionId).where('deleted_at', 'is', null).orderBy('id').execute();
  return rows.map((r) => ({ id: r.id, version: r.version, data: JSON.parse(r.data) }));
}
