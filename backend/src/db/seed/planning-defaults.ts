import type { Kysely } from 'kysely';
import type { CriterionCode, Database } from '../schema';
import { insertFunctionSpec, type CatalogMode } from './function-insert';
import { PLANNING_FUNCTIONS } from './functions';
import { DEFAULT_POSITION_RANKS } from './lookups-data';

const NO_POSITION_CODE = 'KHONG';

/** Nguồn tiêu chí mặc định (chức năng, trường) và bậc theo mã mục danh mục — PLAN-QUY-HOACH Đ2. */
const DEFAULT_SOURCES: { criterion: CriterionCode; functionCode: string; fieldKey: string; ranks: Record<string, number> }[] = [
  { criterion: 'PRO', functionCode: 'trinh_do_chuyen_mon', fieldKey: 'loai_bang', ranks: { TRUNGCAP: 1, CAODANG: 2, DAIHOC: 3, CKI: 4, THS: 4, CKII: 5, TS: 5 } },
  { criterion: 'POLITICAL', functionCode: 'ly_luan_chinh_tri', fieldKey: 'trinh_do', ranks: { SO_CAP: 1, TRUNG_CAP: 2, CAO_CAP: 3, CU_NHAN: 3 } },
];

/** Mục "Không" (G4): có đúng 1, hiện, không có cấp; khôi phục nếu đã xóa mềm. */
async function ensureNoPosition(db: Kysely<Database>): Promise<void> {
  const existing = await db.selectFrom('lookup_items').select('id').where('type', '=', 'POSITION').where('code', '=', NO_POSITION_CODE).executeTakeFirst();
  if (!existing) {
    await db.insertInto('lookup_items').values({ type: 'POSITION', code: NO_POSITION_CODE, name: 'Không', sort_order: 0 }).execute();
    return;
  }
  await db.updateTable('lookup_items')
    .set({ rank_level: null, is_active: 1, deleted_at: null, deleted_by: null })
    .where('id', '=', existing.id)
    .execute();
}

/** Cấp bậc mặc định cho mã seed, chỉ khi mục chưa có cấp (không ghi đè chỉnh sửa của ADMIN). */
async function applyDefaultRanks(db: Kysely<Database>): Promise<void> {
  for (const [code, rank] of Object.entries(DEFAULT_POSITION_RANKS)) {
    await db.updateTable('lookup_items').set({ rank_level: rank })
      .where('type', '=', 'POSITION').where('code', '=', code).where('rank_level', 'is', null)
      .execute();
  }
}

async function addPlanningFunctions(db: Kysely<Database>, mode: CatalogMode): Promise<void> {
  const existing = await db.selectFrom('functions').select(['code', 'name', 'sort_order']).execute();
  const codes = new Set(existing.map((f) => f.code));
  const names = new Set(existing.map((f) => f.name));
  let sortOrder = existing.reduce((max, f) => Math.max(max, f.sort_order), 0);
  for (const spec of PLANNING_FUNCTIONS) {
    if (codes.has(spec.code) || names.has(spec.name)) continue;
    sortOrder += 1;
    await insertFunctionSpec(db, spec, sortOrder, mode);
  }
}

/** Đặt nguồn tiêu chí còn trống nếu chức năng/trường mặc định còn tồn tại; không ghi đè nguồn đã có. */
async function addCriteriaSources(db: Kysely<Database>, mode: CatalogMode): Promise<void> {
  for (const source of DEFAULT_SOURCES) {
    const current = await db.selectFrom('criteria_sources').select('criterion').where('criterion', '=', source.criterion).executeTakeFirst();
    if (current) continue;
    const field = await db.selectFrom('function_fields as ff')
      .innerJoin('functions as f', 'f.id', 'ff.function_id')
      .select(['ff.id as fieldId', 'ff.function_id as functionId', 'ff.options'])
      .where('f.code', '=', source.functionCode).where('f.deleted_at', 'is', null)
      .where('ff.key', '=', source.fieldKey).where('ff.deleted_at', 'is', null).where('ff.type', '=', mode === 'UNIFIED' ? 'lookup' : 'catalog')
      .executeTakeFirst();
    if (!field) continue;
    await db.insertInto('criteria_sources').values({ criterion: source.criterion, function_id: field.functionId, field_id: field.fieldId }).execute();
    const options = JSON.parse(field.options) as { catalogId?: number; lookupType?: string };
    const items = mode === 'UNIFIED'
      ? options.lookupType === undefined ? [] : await db.selectFrom('lookup_items').select(['id', 'code']).where('type', '=', options.lookupType).where('deleted_at', 'is', null).execute()
      : options.catalogId === undefined ? [] : await db.selectFrom('function_catalog_items').select(['id', 'code']).where('catalog_id', '=', options.catalogId).where('deleted_at', 'is', null).execute();
    const rows = items.filter((i) => i.code in source.ranks)
      .map((i) => ({ criterion: source.criterion, catalog_item_id: i.id, rank_value: source.ranks[i.code] }));
    if (rows.length > 0) await db.insertInto('criteria_item_ranks').values(rows).execute();
  }
}

/**
 * Mặc định của Quy hoạch (idempotent): mục "Không", cấp bậc chức vụ seed, 2 chức năng LLCT/Chứng chỉ quản lý,
 * nguồn tiêu chí PRO/POLITICAL (chứng chỉ lấy theo tên chức năng, không có nguồn riêng). Gọi trong `005_planning` (DB cũ, mode LEGACY) và seed cơ bản (cài mới, mode UNIFIED).
 */
export async function applyPlanningDefaults(db: Kysely<Database>, mode: CatalogMode = 'LEGACY'): Promise<void> {
  await ensureNoPosition(db);
  await applyDefaultRanks(db);
  await addPlanningFunctions(db, mode);
  await addCriteriaSources(db, mode);
}
