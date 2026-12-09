import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import type { DbRow } from '../../lib/soft-delete';
import { EMPLOYEE_FIELDS, EmployeeFieldDef } from '../employees/schemas';

/** Số trường tối đa chọn trong một lần rà soát. */
export const MAX_MISSING_FIELDS = 30;

/** Cột thông tin chung không đưa vào rà soát: `status`/`leftDate` không phải thông tin "còn thiếu" (DT-US1). */
const EXCLUDED_EMPLOYEE_KEYS: ReadonlySet<string> = new Set(['leftDate', 'status']);
/** Kiểu trường chức năng không rà soát: có/không không phân biệt "chưa nhập" với "không"; `lookup_attr` không lưu giá trị. */
const EXCLUDED_FIELD_TYPES = ['checkbox', 'lookup_attr'];

const TRAINING_TYPE_CATALOG = 'LOAI_HINH_DAO_TAO';

export type MissingGroup = 'general' | 'photo' | 'functions' | 'training';

/** Mục hiển thị trong hộp chọn trường. */
export interface MissingFieldItem {
  key: string;
  label: string;
  group: MissingGroup;
}

export interface MissingFunctionGroup {
  functionId: number;
  name: string;
  items: MissingFieldItem[];
}

export interface MissingFieldCatalog {
  general: MissingFieldItem[];
  photo: MissingFieldItem[];
  functions: MissingFunctionGroup[];
  /** Mỗi mục Loại hình đào tạo đang hoạt động (khóa `tr.<id>`). */
  training: MissingFieldItem[];
}

/** Định nghĩa đầy đủ của một khóa rà soát: đủ thông tin để dựng biểu thức "thiếu". */
export type MissingFieldDef = MissingFieldItem &
  (
    | { kind: 'emp'; def: EmployeeFieldDef }
    | { kind: 'photo' }
    | { kind: 'fn'; functionId: number }
    | { kind: 'ff'; functionId: number; fieldKey: string }
    | { kind: 'tr'; typeItemId: number }
  );

export interface LoadedMissingFields {
  catalog: MissingFieldCatalog;
  /** Khóa → định nghĩa, cho phần kiểm tra tham số và dựng truy vấn. */
  byKey: Map<string, MissingFieldDef>;
}

function generalDefs(): MissingFieldDef[] {
  return EMPLOYEE_FIELDS.filter((f) => !f.required && !EXCLUDED_EMPLOYEE_KEYS.has(f.key)).map((def) => ({
    key: `emp.${def.key}`, label: def.label, group: 'general', kind: 'emp', def,
  }));
}

const PHOTO_DEF: MissingFieldDef = { key: 'photo', label: 'Ảnh', group: 'photo', kind: 'photo' };

async function loadFunctionDefs(): Promise<{ groups: MissingFunctionGroup[]; defs: MissingFieldDef[] }> {
  const functions = (await sql<DbRow>`
    SELECT id, name FROM functions WHERE deleted_at IS NULL AND is_active = 1 ORDER BY sort_order, name, id`.execute(getDb())).rows;
  const fields = (await sql<DbRow>`
    SELECT ff.id, ff.function_id, ff.key, ff.label FROM function_fields ff
    JOIN functions f ON f.id = ff.function_id AND f.deleted_at IS NULL AND f.is_active = 1
    WHERE ff.deleted_at IS NULL AND ff.type NOT IN (${sql.join(EXCLUDED_FIELD_TYPES)})
    ORDER BY ff.sort_order, ff.id`.execute(getDb())).rows;
  const defs: MissingFieldDef[] = [];
  const groups = functions.map((fn): MissingFunctionGroup => {
    const functionId = fn.id as number;
    const items: MissingFieldItem[] = [{ key: `fn.${functionId}`, label: 'Chưa có bản ghi', group: 'functions' }];
    defs.push({ ...items[0], kind: 'fn', functionId });
    for (const field of fields.filter((f) => f.function_id === functionId)) {
      const item: MissingFieldItem = { key: `ff.${field.id}`, label: field.label, group: 'functions' };
      items.push(item);
      defs.push({ ...item, kind: 'ff', functionId, fieldKey: field.key });
    }
    return { functionId, name: fn.name, items };
  });
  return { groups, defs };
}

/** Loại hình đào tạo đang hoạt động, theo thứ tự danh mục (`tr.<id>` = "chưa có lớp loại này"). */
async function loadTrainingDefs(): Promise<MissingFieldDef[]> {
  const { rows } = await sql<DbRow>`
    SELECT id, name FROM lookup_items
    WHERE type = ${TRAINING_TYPE_CATALOG} AND deleted_at IS NULL AND is_active = 1 ORDER BY sort_order, name, id`.execute(getDb());
  return rows.map((r) => ({ key: `tr.${r.id}`, label: r.name as string, group: 'training', kind: 'tr', typeItemId: r.id as number }));
}

/** Nhãn đầy đủ của khóa trong danh sách/xuất Excel: kèm tên chức năng cho khóa `fn.`/`ff.`. */
export function fullLabel(def: MissingFieldDef, functionNames: ReadonlyMap<number, string>): string {
  if (def.kind === 'fn' || def.kind === 'ff') return `${functionNames.get(def.functionId) ?? ''} › ${def.label}`;
  if (def.kind === 'tr') return `Đào tạo › ${def.label}`;
  return def.label;
}

/** Danh sách trường có thể rà soát (DT-US1 ý 1) và bảng tra khóa → định nghĩa. */
export async function loadMissingFields(): Promise<LoadedMissingFields> {
  const general = generalDefs();
  const { groups, defs: functionDefs } = await loadFunctionDefs();
  const trainingDefs = await loadTrainingDefs();
  const all = [...general, PHOTO_DEF, ...functionDefs, ...trainingDefs];
  const toItem = ({ key, label, group }: MissingFieldDef): MissingFieldItem => ({ key, label, group });
  return {
    catalog: { general: general.map(toItem), photo: [toItem(PHOTO_DEF)], functions: groups, training: trainingDefs.map(toItem) },
    byKey: new Map(all.map((d) => [d.key, d])),
  };
}
