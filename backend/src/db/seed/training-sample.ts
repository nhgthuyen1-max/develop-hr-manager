import { getDb } from '../connection';
import type { Tx } from '../../lib/soft-delete';
import { isLinkTypeCode, type LinkTarget, type LinkTypeCode } from '../../modules/training/link-target';
import { createCourseInTx } from '../../modules/training/service';
import { prepareSync, type SyncPrepared } from '../../modules/training/sync';
import { LOOKUP_TYPE_TRAINING, loadTrainingType, type CreateCourseInput, type LookupTypeItem } from '../../modules/training/validation';
import { ADMIN_USERNAME } from './base';
import { createRng, Rng } from './rng';

export interface TrainingSampleOptions {
  /** Tiền tố Mã CBVC của nhân sự mẫu (`DM`, `LG`). */
  prefix: string;
  /** Số lớp mỗi nhân sự (dao động ±30%). */
  coursesPerEmployee: number;
  seed: number;
}

export interface TrainingSampleResult {
  coursesAdded: number;
  /** Số lớp đã tạo bản ghi liên kết ở chức năng đích. */
  linkedAdded: number;
  incompleteAdded: number;
}

/** Tỉ lệ loại hình (tổng 100): chuyên môn, lý luận chính trị, chứng chỉ quản lý, chứng chỉ khác. */
const TYPE_WEIGHTS: [string, number][] = [['CHUYEN_MON', 35], ['LY_LUAN_CHINH_TRI', 15], ['CHUNG_CHI_QUAN_LY', 20], ['CHUNG_CHI_KHAC', 30]];
const INCOMPLETE_RATE = 0.12;
const SUBJECTS = ['Quản lý bệnh viện', 'Y đa khoa', 'Điều dưỡng', 'Y học dự phòng', 'Dược lâm sàng', 'Chẩn đoán hình ảnh', 'Hồi sức cấp cứu', 'Quản lý nhà nước'];
const SCHOOLS = ['Đại học Y Hà Nội', 'Đại học Y Dược TP.HCM', 'Học viện Chính trị Quốc gia', 'Trường Cán bộ quản lý y tế', 'Bệnh viện Bạch Mai', 'Trường Cao đẳng Y tế'];

interface TypeContext {
  type: LookupTypeItem;
  prepared: SyncPrepared | null;
  /** Mục chọn được của trường mức (mục danh mục chung đang dùng). */
  levelItemIds: number[];
}

const pad = (n: number): string => String(n).padStart(2, '0');
const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * 86_400_000);
const isoDate = (date: Date): string => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

function pickType(rng: Rng): string {
  let roll = rng.int(1, 100);
  for (const [code, weight] of TYPE_WEIGHTS) {
    if (roll <= weight) return code;
    roll -= weight;
  }
  return TYPE_WEIGHTS[0][0];
}

async function loadTypeContexts(tx: Tx): Promise<Map<string, TypeContext>> {
  const rows = await tx.selectFrom('lookup_items').select('id').where('type', '=', LOOKUP_TYPE_TRAINING).where('is_active', '=', 1).where('deleted_at', 'is', null).execute();
  const result = new Map<string, TypeContext>();
  for (const row of rows) {
    const type = await loadTrainingType(tx, row.id);
    const prepared = isLinkTypeCode(type.code) ? await prepareSync(tx, type.code as LinkTypeCode) : null;
    const target = prepared?.resolution.target ?? null;
    result.set(type.code, { type, prepared, levelItemIds: target ? await levelItems(tx, target) : [] });
  }
  return result;
}

async function levelItems(tx: Tx, target: LinkTarget): Promise<number[]> {
  const level = target.fields.find((f) => f.id === target.levelFieldId);
  const lookupType = level?.options.lookupType;
  if (typeof lookupType !== 'string') return [];
  const rows = await tx.selectFrom('lookup_items').select('id').where('type', '=', lookupType).where('is_active', '=', 1).where('deleted_at', 'is', null).orderBy('id').execute();
  return rows.map((r) => r.id);
}

/** Trường văn bằng/chứng chỉ: mức + các trường bắt buộc khác của chức năng đích mà lớp không tự điền. */
async function linkDataFor(tx: Tx, rng: Rng, context: TypeContext): Promise<Record<string, unknown>> {
  const target = context.prepared?.resolution.target;
  if (!target || context.levelItemIds.length === 0) return {};
  const mapped = new Set(Object.values(context.prepared?.fieldMap ?? {}));
  const data: Record<string, unknown> = { [target.levelFieldKey]: rng.pick(context.levelItemIds) };
  for (const field of target.fields) {
    if (!field.required || field.id === target.levelFieldId || mapped.has(field.key)) continue;
    if (field.type === 'text') data[field.key] = rng.pick(SUBJECTS).slice(0, typeof field.options.maxLength === 'number' ? field.options.maxLength : 200);
    else if (field.type === 'lookup' && typeof field.options.lookupType === 'string') {
      const ids = await tx.selectFrom('lookup_items').select('id').where('type', '=', field.options.lookupType).where('is_active', '=', 1).where('deleted_at', 'is', null).execute();
      if (ids.length > 0) data[field.key] = rng.pick(ids).id;
    }
  }
  return data;
}

async function courseInput(tx: Tx, rng: Rng, employeeId: number, index: number, context: TypeContext): Promise<{ input: CreateCourseInput; incomplete: boolean }> {
  const start = addDays(new Date(Date.UTC(2005, 0, 1)), rng.int(0, 6900));
  const end = addDays(start, rng.int(30, 1100));
  const linkable = context.prepared?.resolution.target != null && context.levelItemIds.length > 0;
  const incomplete = (linkable && rng.chance(INCOMPLETE_RATE)) || (isLinkTypeCode(context.type.code) && !linkable);
  const subject = rng.pick(SUBJECTS);
  const input: CreateCourseInput = {
    employeeId, typeItemId: context.type.id, className: `${context.type.name} ${subject} (${employeeId}-${index})`,
    startDate: isoDate(start), endDate: isoDate(end), schoolName: rng.pick(SCHOOLS), cost: rng.int(0, 40) * 500_000,
    dossierDate: rng.chance(0.5) ? isoDate(addDays(start, -rng.int(10, 60))) : null,
    completed: !incomplete, linkData: await linkDataFor(tx, rng, context),
  };
  return { input, incomplete };
}

/**
 * Lớp đào tạo mẫu cho nhân sự mẫu theo `prefix`, tạo qua đường chính thức (`createCourseInTx`): có bản ghi liên kết ở chức năng đích,
 * audit và chỉ mục như dữ liệu thật. Nhân sự đã có lớp thì bỏ qua (chạy lại không trùng). Một transaction.
 */
export async function seedTrainingSample(options: TrainingSampleOptions): Promise<TrainingSampleResult> {
  const result: TrainingSampleResult = { coursesAdded: 0, linkedAdded: 0, incompleteAdded: 0 };
  const db = getDb();
  const admin = await db.selectFrom('users').select('id').where('username', '=', ADMIN_USERNAME).executeTakeFirst();
  if (!admin) throw new Error('Chưa có tài khoản admin: chạy seed cơ bản trước khi sinh lớp đào tạo mẫu');
  await db.transaction().execute(async (tx) => {
    const contexts = await loadTypeContexts(tx);
    if (contexts.size === 0) return;
    const employees = await tx.selectFrom('employees as e').select('e.id')
      .where('e.staff_code', 'like', `${options.prefix}%`)
      .where((eb) => eb.not(eb.exists(eb.selectFrom('training_courses as c').select('c.id').whereRef('c.employee_id', '=', 'e.id'))))
      .orderBy('e.id').execute();
    for (const { id: employeeId } of employees) {
      const rng = createRng(options.seed * 1_000_003 + employeeId);
      const count = Math.max(1, Math.round(options.coursesPerEmployee * (0.7 + rng.next() * 0.6)));
      for (let index = 1; index <= count; index += 1) {
        const context = contexts.get(pickType(rng));
        if (!context) continue;
        const { input, incomplete } = await courseInput(tx, rng, employeeId, index, context);
        await createCourseInTx(tx, admin.id, input, { type: context.type, prepared: context.prepared ?? undefined });
        result.coursesAdded += 1;
        if (incomplete) result.incompleteAdded += 1;
        else if (context.prepared?.resolution.target) result.linkedAdded += 1;
      }
    }
  });
  return result;
}
