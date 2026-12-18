import ExcelJS from 'exceljs';
import { getDb } from '../src/db/connection';
import type { TestContext } from './helpers';
import { setupTrainingWorld, TrainingWorld } from './training-helpers';

type Session = Awaited<ReturnType<TestContext['loginAs']>>;

export interface ReportWorld {
  w: TrainingWorld;
  /** Id mục danh mục: bsChinh, dd4, noRank, nld, kinh, tay, truongKhoa, nhanVien, vc, tienSi, trungCapBang, bangChuaBac. */
  id: Record<string, number>;
  insertItem: (type: string, code: string, name: string) => Promise<number>;
  person: (code: string, over?: Record<string, unknown>) => Promise<number>;
  course: (employeeId: number, over?: Record<string, unknown>) => Promise<number>;
}

/**
 * Thế giới thử cho báo cáo đào tạo: 2 nhân sự (A: nữ, Tày, sinh 1990, Trưởng khoa (có cấp bậc), "Bác sĩ chính" hạng II;
 * B: nam, Kinh, sinh 1960, Nhân viên, "Điều dưỡng hạng IV" hạng IV), bậc loại bằng/LLCT và cấu hình báo cáo.
 */
export async function setupReportWorld(admin: Session): Promise<ReportWorld> {
  const w = await setupTrainingWorld(admin);
  const db = getDb();
  const id: Record<string, number> = {};
  const insertItem = async (type: string, code: string, name: string): Promise<number> =>
    (await db.insertInto('lookup_items').values({ type, code, name, search_text: name.toLowerCase() }).returning('id').executeTakeFirstOrThrow()).id;
  const person = async (code: string, over: Record<string, unknown> = {}): Promise<number> =>
    (await db.insertInto('employees').values({
      full_name: `Người ${code}`, staff_code: code, search_text: code.toLowerCase(), gender: 'MALE', date_of_birth: '1990-01-01',
      unit_id: w.unitId, department_id: w.deptId, employee_type_id: id.vc, ethnicity_id: id.kinh, ...over,
    } as never).returning('id').executeTakeFirstOrThrow()).id;
  let seq = 0;
  const course = async (employeeId: number, over: Record<string, unknown> = {}): Promise<number> => {
    seq += 1;
    return (await db.insertInto('training_courses').values({
      employee_id: employeeId, type_item_id: w.type.CHUNG_CHI_KHAC, class_name: `Lớp ${seq}`, start_date: '2026-03-01', scope: 'DOMESTIC',
      cost: 1_000_000, ...over,
    } as never).returning('id').executeTakeFirstOrThrow()).id;
  };

  id.bsChinh = await insertItem('PROFESSIONAL_TITLE', 'BSC', 'Bác sĩ chính');
  id.dd4 = await insertItem('PROFESSIONAL_TITLE', 'DD4', 'Điều dưỡng hạng IV');
  id.noRank = await insertItem('PROFESSIONAL_TITLE', 'CHUAHANG', 'Chức danh chưa hạng');
  id.nld = await insertItem('EMPLOYEE_TYPE', 'NLD', 'Hợp đồng lao động');
  id.kinh = await insertItem('ETHNICITY', 'KINH', 'Kinh');
  id.tay = await insertItem('ETHNICITY', 'TAY', 'Tày');
  id.truongKhoa = await insertItem('POSITION', 'TK', 'Trưởng khoa');
  id.nhanVien = await insertItem('POSITION', 'NV', 'Nhân viên');
  await db.updateTable('lookup_items').set({ rank_level: 3 }).where('id', '=', id.truongKhoa).execute();
  id.vc = (await db.selectFrom('employees').select('employee_type_id').where('id', '=', w.employeeA).executeTakeFirstOrThrow()).employee_type_id;

  const bangType = (await db.selectFrom('lookup_items').select('type').where('id', '=', w.item.DAIHOC).executeTakeFirstOrThrow()).type;
  id.tienSi = await insertItem(bangType, 'TS', 'Tiến sĩ');
  id.trungCapBang = await insertItem(bangType, 'TCB', 'Trung cấp');
  id.bangChuaBac = await insertItem(bangType, 'CB', 'Bằng chưa có bậc');
  await db.deleteFrom('criteria_item_ranks').execute();
  await db.insertInto('criteria_item_ranks').values([
    { criterion: 'PRO', catalog_item_id: id.tienSi, rank_value: 5 }, { criterion: 'PRO', catalog_item_id: w.item.THS, rank_value: 4 },
    { criterion: 'PRO', catalog_item_id: w.item.DAIHOC, rank_value: 3 }, { criterion: 'PRO', catalog_item_id: id.trungCapBang, rank_value: 2 },
    { criterion: 'POLITICAL', catalog_item_id: w.item.CAO_CAP, rank_value: 3 }, { criterion: 'POLITICAL', catalog_item_id: w.item.TRUNG_CAP, rank_value: 2 },
  ] as never).execute();

  const row = await db.selectFrom('training_report_config').select('data').where('id', '=', 1).executeTakeFirstOrThrow();
  const data = JSON.parse(row.data);
  data.civilServantTypeIds = [id.vc];
  data.majorityEthnicityIds = [id.kinh];
  data.titles = {
    [id.bsChinh]: { rank: 2, jobGroup: 'CM', marker: 'DOCTOR' },
    [id.dd4]: { rank: 4, jobGroup: 'CM', marker: 'NURSE' },
    [id.noRank]: {},
  };
  await db.updateTable('training_report_config').set({ data: JSON.stringify(data) }).where('id', '=', 1).execute();

  await db.updateTable('employees').set({
    gender: 'FEMALE', date_of_birth: '1990-05-05', ethnicity_id: id.tay, position_id: id.truongKhoa, professional_title_id: id.bsChinh,
  }).where('id', '=', w.employeeA).execute();
  await db.updateTable('employees').set({
    gender: 'MALE', date_of_birth: '1960-02-02', ethnicity_id: id.kinh, position_id: id.nhanVien, professional_title_id: id.dd4,
  }).where('id', '=', w.employeeB).execute();
  return { w, id, insertItem, person, course };
}

/** Tải `GET path` và đọc tệp `.xlsx` trả về. */
export async function getWorkbook(agent: Session['agent'], path: string): Promise<{ status: number; workbook: ExcelJS.Workbook; disposition: string }> {
  const res = await agent.get(path).buffer(true).parse((r, cb) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  const workbook = new ExcelJS.Workbook();
  if (res.status === 200) await workbook.xlsx.load(res.body as Buffer);
  return { status: res.status, workbook, disposition: String(res.headers['content-disposition'] ?? '') };
}

/** Giá trị các ô của một dòng (bỏ ô 0). */
export const rowValues = (sheet: ExcelJS.Worksheet, row: number): unknown[] => (sheet.getRow(row).values as unknown[]).slice(1);
