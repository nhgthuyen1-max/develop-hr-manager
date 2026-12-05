import { getDb } from '../connection';
import { normalize } from '../../lib/normalize';
import { createRng } from './rng';

export const SALARY_CLASS_CODE = 'XEP_LOAI_LUONG';
export const SALARY_STEP_CODE = 'BAC_LUONG';
export const SALARY_FUNCTION_CODE = 'dien_bien_luong';
const TITLE_CODE = 'PROFESSIONAL_TITLE';
const TITLE_FIELD_KEY = 'xep_loai_luong';
const SAMPLE_RECORD_OWNERS = 20;

/** Xếp loại lương mẫu và hệ số các bậc (chỉ để minh họa; hệ số thật do quản trị viên nhập theo quy định). */
const SALARY_CLASSES: { code: string; name: string; coefficients: number[] }[] = [
  { code: 'A1', name: 'Viên chức loại A1', coefficients: [2.34, 2.67, 3.0] },
  { code: 'A2.1', name: 'Viên chức loại A2, nhóm 1', coefficients: [4.4, 4.74, 5.08] },
  { code: 'A2.2', name: 'Viên chức loại A2, nhóm 2', coefficients: [4.0, 4.34, 4.68] },
  { code: 'A3.1', name: 'Viên chức loại A3, nhóm 1', coefficients: [6.2, 6.56, 6.92] },
];

/** Chức danh nghề nghiệp mẫu → xếp loại lương (giá trị trường mới của danh mục CDNN). */
const TITLE_CLASS: Record<string, string> = { BACSICAOCAP: 'A3.1', BACSICHINH: 'A2.2', BACSI: 'A1', DUOCSICAOCAP: 'A3.1', DUOCSICHINH: 'A2.2', DUOCSI: 'A1' };

export interface SalarySampleResult {
  catalogsAdded: number;
  itemsAdded: number;
  recordsAdded: number;
}

const NOTHING: SalarySampleResult = { catalogsAdded: 0, itemsAdded: 0, recordsAdded: 0 };

type Db = ReturnType<typeof getDb>;

async function insertCatalog(db: Db, code: string, name: string, sortOrder: number): Promise<number> {
  const row = await db.insertInto('lookup_catalogs')
    .values({ code, name, sort_order: sortOrder, is_active: 1, is_system: 0, employee_column: null, description: null, origin: 'CUSTOM', origin_function_id: null })
    .returning('id').executeTakeFirstOrThrow();
  return row.id;
}

async function insertCatalogField(db: Db, catalogId: number, order: number, field: { key: string; label: string; type: 'number' | 'lookup'; options: object }): Promise<void> {
  await db.insertInto('lookup_catalog_fields')
    .values({ catalog_id: catalogId, key: field.key, label: field.label, type: field.type, sort_order: order, show_in_list: 1, options: JSON.stringify(field.options) })
    .execute();
}

/** Hai danh mục lương, các biểu ghi, trường Xếp loại lương của CDNN; trả id Xếp loại và Bậc theo mã. */
async function seedSalaryCatalogs(db: Db): Promise<{ classIds: Map<string, number>; steps: { id: number; classCode: string; name: string }[]; items: number }> {
  const sortBase = (await db.selectFrom('lookup_catalogs').select((eb) => eb.fn.max('sort_order').as('max')).executeTakeFirst())?.max ?? 0;
  const classCatalog = await insertCatalog(db, SALARY_CLASS_CODE, 'Xếp loại lương', Number(sortBase) + 10);
  const stepCatalog = await insertCatalog(db, SALARY_STEP_CODE, 'Bậc lương', Number(sortBase) + 20);
  const classIds = new Map<string, number>();
  for (const [index, c] of SALARY_CLASSES.entries()) {
    const row = await db.insertInto('lookup_items')
      .values({ type: SALARY_CLASS_CODE, code: c.code, name: c.name, sort_order: (index + 1) * 10, search_text: normalize(`${c.code} ${c.name}`) })
      .returning('id').executeTakeFirstOrThrow();
    classIds.set(c.code, row.id);
  }
  await insertCatalogField(db, stepCatalog, 1, { key: 'xep_loai', label: 'Xếp loại', type: 'lookup', options: { lookupType: SALARY_CLASS_CODE } });
  await insertCatalogField(db, stepCatalog, 2, { key: 'bac', label: 'Bậc', type: 'number', options: { integer: true, min: 1, max: 20 } });
  await insertCatalogField(db, stepCatalog, 3, { key: 'he_so', label: 'Hệ số', type: 'number', options: { min: 0, max: 20 } });
  const steps: { id: number; classCode: string; name: string }[] = [];
  for (const c of SALARY_CLASSES) {
    for (const [index, coefficient] of c.coefficients.entries()) {
      const code = `${c.code}-${index + 1}`;
      const name = `${c.code} bậc ${index + 1}`;
      const row = await db.insertInto('lookup_items')
        .values({
          type: SALARY_STEP_CODE, code, name, sort_order: steps.length * 10 + 10, search_text: normalize(`${code} ${name} ${c.name}`),
          data: JSON.stringify({ xep_loai: classIds.get(c.code), bac: index + 1, he_so: coefficient }),
        })
        .returning('id').executeTakeFirstOrThrow();
      steps.push({ id: row.id, classCode: c.code, name });
    }
  }
  await seedTitleField(db, classIds);
  return { classIds, steps, items: SALARY_CLASSES.length + steps.length };
}

/** Thêm trường "Xếp loại lương" vào danh mục hệ thống CDNN và điền cho vài chức danh mẫu. */
async function seedTitleField(db: Db, classIds: Map<string, number>): Promise<void> {
  const title = await db.selectFrom('lookup_catalogs').select('id').where('code', '=', TITLE_CODE).executeTakeFirst();
  if (!title) return;
  const exists = await db.selectFrom('lookup_catalog_fields').select('id').where('catalog_id', '=', title.id).where('key', '=', TITLE_FIELD_KEY).executeTakeFirst();
  if (exists) return;
  const maxOrder = (await db.selectFrom('lookup_catalog_fields').select((eb) => eb.fn.max('sort_order').as('max')).where('catalog_id', '=', title.id).executeTakeFirst())?.max ?? 0;
  await insertCatalogField(db, title.id, Number(maxOrder) + 1, { key: TITLE_FIELD_KEY, label: 'Xếp loại lương', type: 'lookup', options: { lookupType: SALARY_CLASS_CODE } });
  for (const [titleItemCode, classCode] of Object.entries(TITLE_CLASS)) {
    const item = await db.selectFrom('lookup_items').select(['id', 'name']).where('type', '=', TITLE_CODE).where('code', '=', titleItemCode).where('deleted_at', 'is', null).executeTakeFirst();
    if (!item) continue;
    const className = SALARY_CLASSES.find((c) => c.code === classCode)?.name ?? '';
    await db.updateTable('lookup_items')
      .set({ data: JSON.stringify({ [TITLE_FIELD_KEY]: classIds.get(classCode) }), search_text: normalize(`${titleItemCode} ${item.name} ${className}`) })
      .where('id', '=', item.id).execute();
  }
}

/** Chức năng "Diễn biến lương": Xếp loại → Bậc (lọc theo Xếp loại) → Hệ số (chỉ đọc). */
async function seedSalaryFunction(db: Db): Promise<number> {
  const sortBase = (await db.selectFrom('functions').select((eb) => eb.fn.max('sort_order').as('max')).executeTakeFirst())?.max ?? 0;
  const fn = await db.insertInto('functions')
    .values({ code: SALARY_FUNCTION_CODE, name: 'Diễn biến lương', description: 'Xếp loại, bậc và hệ số lương theo thời gian', sort_order: Number(sortBase) + 1 })
    .returning('id').executeTakeFirstOrThrow();
  const fields: { key: string; label: string; type: 'lookup' | 'lookup_attr' | 'date'; showInList: number; options: object }[] = [
    { key: 'xep_loai_luong', label: 'Xếp loại lương', type: 'lookup', showInList: 1, options: { lookupType: SALARY_CLASS_CODE } },
    {
      key: 'bac_luong', label: 'Bậc lương', type: 'lookup', showInList: 1,
      options: { lookupType: SALARY_STEP_CODE, filter: { sourceFieldKey: 'xep_loai_luong', targetFieldKey: 'xep_loai' } },
    },
    { key: 'he_so', label: 'Hệ số', type: 'lookup_attr', showInList: 1, options: { sourceFieldKey: 'bac_luong', targetFieldKey: 'he_so' } },
    { key: 'ngay_huong', label: 'Ngày hưởng', type: 'date', showInList: 1, options: {} },
  ];
  for (const [index, f] of fields.entries()) {
    await db.insertInto('function_fields')
      .values({ function_id: fn.id, key: f.key, label: f.label, type: f.type, required: 0, sort_order: index + 1, filterable: 0, show_in_list: f.showInList, options: JSON.stringify(f.options) })
      .execute();
  }
  return fn.id;
}

/** 1–2 bản ghi mẫu cho vài nhân sự đầu (Mã CBVC bắt đầu bằng `prefix`); bậc luôn thuộc xếp loại đã chọn. */
async function seedSalaryRecords(db: Db, functionId: number, prefix: string, classIds: Map<string, number>, steps: { id: number; classCode: string; name: string }[]): Promise<number> {
  const owners = await db.selectFrom('employees').select('id').where('staff_code', 'like', `${prefix}%`).where('deleted_at', 'is', null).orderBy('id').limit(SAMPLE_RECORD_OWNERS).execute();
  const rng = createRng(4242);
  let added = 0;
  for (const owner of owners) {
    const count = rng.int(1, 2);
    for (let i = 0; i < count; i += 1) {
      const classCode = rng.pick(SALARY_CLASSES).code;
      const step = rng.pick(steps.filter((s) => s.classCode === classCode));
      const className = SALARY_CLASSES.find((c) => c.code === classCode)?.name ?? '';
      await db.insertInto('function_records')
        .values({
          function_id: functionId, employee_id: owner.id, search_text: normalize(`${className} ${step.name}`),
          data: JSON.stringify({ xep_loai_luong: classIds.get(classCode), bac_luong: step.id, ngay_huong: `${2018 + i * 3}-0${rng.int(1, 9)}-01` }),
        })
        .execute();
      added += 1;
    }
  }
  return added;
}

/**
 * Ví dụ lương cho `seed:demo`/E2E (kế hoạch P3: không có trong bản cài thật): danh mục Xếp loại lương + Bậc lương, trường
 * "Xếp loại lương" ở CDNN, chức năng "Diễn biến lương" kèm bản ghi mẫu cho nhân sự có Mã CBVC bắt đầu bằng `prefix`.
 * Chạy lại không thêm (đã có danh mục mã `XEP_LOAI_LUONG` hoặc chức năng `dien_bien_luong` thì bỏ qua).
 */
export async function seedSalarySample(options: { prefix: string }): Promise<SalarySampleResult> {
  const db = getDb();
  const taken = await db.selectFrom('lookup_catalogs').select('id').where('code', 'in', [SALARY_CLASS_CODE, SALARY_STEP_CODE]).executeTakeFirst();
  const fnTaken = await db.selectFrom('functions').select('id').where('code', '=', SALARY_FUNCTION_CODE).executeTakeFirst();
  if (taken || fnTaken) return NOTHING;
  return db.transaction().execute(async (tx) => {
    const { classIds, steps, items } = await seedSalaryCatalogs(tx as unknown as Db);
    const functionId = await seedSalaryFunction(tx as unknown as Db);
    const recordsAdded = await seedSalaryRecords(tx as unknown as Db, functionId, options.prefix, classIds, steps);
    return { catalogsAdded: 2, itemsAdded: items, recordsAdded };
  });
}
