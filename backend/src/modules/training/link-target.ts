import type { Tx } from '../../lib/soft-delete';
import { findCertSource } from '../planning/cert-source';

export const LINK_TYPE_CODES = ['CHUYEN_MON', 'LY_LUAN_CHINH_TRI', 'CHUNG_CHI_QUAN_LY'] as const;
export type LinkTypeCode = (typeof LINK_TYPE_CODES)[number];

export const LINK_TYPE_NAMES: Record<LinkTypeCode, string> = {
  CHUYEN_MON: 'Đào tạo chuyên môn',
  LY_LUAN_CHINH_TRI: 'Lý luận chính trị',
  CHUNG_CHI_QUAN_LY: 'Chứng chỉ quản lý',
};

export const MAP_KEYS = ['SCHOOL', 'END_DATE', 'END_YEAR', 'START_DATE', 'CLASS_NAME'] as const;
export type MapKey = (typeof MAP_KEYS)[number];
export type FieldMap = Partial<Record<MapKey, string>>;

/** Kiểu trường đích mà mỗi nguồn dữ liệu của lớp được phép ánh xạ tới. */
export const MAP_KEY_FIELD_TYPE: Record<MapKey, { type: 'text' | 'date' | 'number'; label: string }> = {
  SCHOOL: { type: 'text', label: 'trường văn bản (text)' },
  CLASS_NAME: { type: 'text', label: 'trường văn bản (text)' },
  START_DATE: { type: 'date', label: 'trường ngày (date)' },
  END_DATE: { type: 'date', label: 'trường ngày (date)' },
  END_YEAR: { type: 'number', label: 'trường số nguyên (number, nguyên)' },
};

/** Khóa trường mặc định (G5) theo thứ tự ưu tiên; khóa không có trong bảng = không ánh xạ mặc định. */
const DEFAULT_KEYS: Record<LinkTypeCode, Partial<Record<MapKey, string[]>>> = {
  CHUYEN_MON: { SCHOOL: ['noi_dao_tao', 'noi_cap', 'ten_truong'], END_YEAR: ['nam_tot_nghiep'] },
  LY_LUAN_CHINH_TRI: { SCHOOL: ['noi_dao_tao', 'noi_cap', 'ten_truong'], END_YEAR: ['nam_tot_nghiep'] },
  CHUNG_CHI_QUAN_LY: { SCHOOL: ['noi_dao_tao', 'noi_cap', 'ten_truong'], END_YEAR: ['nam_tot_nghiep'], END_DATE: ['ngay_cap'] },
};

export interface TargetField { id: number; key: string; label: string; type: string; required: boolean; options: Record<string, unknown> }

export interface LinkTarget {
  functionId: number;
  functionName: string;
  levelFieldId: number;
  levelFieldKey: string;
  levelFieldLabel: string;
  fields: TargetField[];
}

export type TargetResolution = { target: LinkTarget } | { target: null; reason: string };

export const isLinkTypeCode = (code: string): code is LinkTypeCode => (LINK_TYPE_CODES as readonly string[]).includes(code);

const NO_SOURCE_REASON: Record<'PRO' | 'POLITICAL', string> = {
  PRO: "Chưa cấu hình nguồn Trình độ chuyên môn (Quản trị › Nguồn dữ liệu tiêu chí)",
  POLITICAL: "Chưa cấu hình nguồn Lý luận chính trị (Quản trị › Nguồn dữ liệu tiêu chí)",
};

async function loadFields(tx: Tx, functionId: number): Promise<TargetField[]> {
  const rows = await tx.selectFrom('function_fields').select(['id', 'key', 'label', 'type', 'required', 'options'])
    .where('function_id', '=', functionId).where('deleted_at', 'is', null).orderBy('sort_order').orderBy('id').execute();
  return rows.map((r) => ({ id: r.id, key: r.key, label: r.label, type: r.type, required: r.required === 1, options: JSON.parse(r.options || '{}') as Record<string, unknown> }));
}

async function buildTarget(tx: Tx, functionId: number, levelFieldId: number | null, noSourceReason: string): Promise<TargetResolution> {
  if (levelFieldId === null) return { target: null, reason: noSourceReason };
  const fn = await tx.selectFrom('functions').select(['id', 'name']).where('id', '=', functionId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!fn) return { target: null, reason: 'Chức năng nguồn đã bị xóa — hãy cấu hình lại nguồn dữ liệu tiêu chí' };
  const fields = await loadFields(tx, functionId);
  const level = fields.find((f) => f.id === levelFieldId);
  if (!level) return { target: null, reason: 'Trường mức của chức năng nguồn đã bị xóa — hãy cấu hình lại nguồn dữ liệu tiêu chí' };
  return { target: { functionId: fn.id, functionName: fn.name, levelFieldId: level.id, levelFieldKey: level.key, levelFieldLabel: level.label, fields } };
}

/**
 * Nơi nhận bản ghi liên kết của loại hình (PLAN-DAO-TAO 3.2): PRO/POLITICAL lấy từ `criteria_sources`, `CHUNG_CHI_QUAN_LY` từ `findCertSource`.
 * Chức năng ẩn (`is_active = 0`) vẫn nhận; chức năng/trường đã xóa hoặc chưa cấu hình → `target: null` kèm lý do.
 */
export async function resolveTarget(tx: Tx, typeCode: LinkTypeCode): Promise<TargetResolution> {
  if (typeCode === 'CHUNG_CHI_QUAN_LY') {
    const cert = await findCertSource(tx);
    if (!cert) return { target: null, reason: "Không có chức năng 'Chứng chỉ quản lý' (hoặc chức năng chưa có trường danh mục)" };
    return buildTarget(tx, cert.functionId, cert.fieldId, '');
  }
  const criterion = typeCode === 'CHUYEN_MON' ? 'PRO' : 'POLITICAL';
  const source = await tx.selectFrom('criteria_sources').select(['function_id', 'field_id']).where('criterion', '=', criterion).executeTakeFirst();
  if (!source) return { target: null, reason: NO_SOURCE_REASON[criterion] };
  return buildTarget(tx, source.function_id, source.field_id, NO_SOURCE_REASON[criterion]);
}

/** Trường đích đúng kiểu cho khóa ánh xạ (số: phải là số nguyên). */
export function fieldFitsMapKey(field: TargetField, key: MapKey): boolean {
  const wanted = MAP_KEY_FIELD_TYPE[key].type;
  if (field.type !== wanted) return false;
  return wanted !== 'number' || field.options.integer === true;
}

export interface EffectiveFieldMap { fieldMap: FieldMap; isDefault: boolean; warnings: string[] }

function parseStoredMap(raw: string): FieldMap {
  const parsed = JSON.parse(raw || '{}') as Record<string, unknown>;
  const map: FieldMap = {};
  for (const key of MAP_KEYS) if (typeof parsed[key] === 'string') map[key] = parsed[key] as string;
  return map;
}

/**
 * Ánh xạ hiệu lực: dòng `training_link_config` nếu có (khóa trỏ trường đã xóa/sai kiểu bị bỏ và ghi cảnh báo), nếu không là mặc định G5
 * (chỉ chọn trường còn, đúng kiểu, đúng khóa). Không có đích → rỗng.
 */
export async function effectiveFieldMap(tx: Tx, typeCode: LinkTypeCode, target: LinkTarget | null): Promise<EffectiveFieldMap> {
  const stored = await tx.selectFrom('training_link_config').select('field_map').where('type_code', '=', typeCode).executeTakeFirst();
  const fieldMap: FieldMap = {};
  const warnings: string[] = [];
  if (!target) return { fieldMap, isDefault: stored === undefined, warnings };
  if (stored) {
    for (const [key, fieldKey] of Object.entries(parseStoredMap(stored.field_map)) as [MapKey, string][]) {
      const field = target.fields.find((f) => f.key === fieldKey);
      if (field && fieldFitsMapKey(field, key) && field.id !== target.levelFieldId) fieldMap[key] = fieldKey;
      else warnings.push(`Trường "${fieldKey}" ánh xạ cho ${key} không còn dùng được — coi như chưa ánh xạ`);
    }
    return { fieldMap, isDefault: false, warnings };
  }
  for (const key of MAP_KEYS) {
    const candidates = DEFAULT_KEYS[typeCode][key] ?? [];
    const field = candidates.map((k) => target.fields.find((f) => f.key === k)).find((f) => f && fieldFitsMapKey(f, key) && f.id !== target.levelFieldId);
    if (field) fieldMap[key] = field.key;
  }
  return { fieldMap, isDefault: true, warnings };
}

/** Số bản ghi liên kết còn hiệu lực (lớp chưa xóa đang trỏ tới bản ghi chức năng chưa xóa) của loại hình. */
export async function linkedCountOf(tx: Tx, typeCode: LinkTypeCode): Promise<number> {
  const row = await tx.selectFrom('training_courses as c')
    .innerJoin('lookup_items as it', 'it.id', 'c.type_item_id')
    .innerJoin('function_records as r', 'r.id', 'c.linked_record_id')
    .select((eb) => eb.fn.countAll<number>().as('n'))
    .where('it.type', '=', 'LOAI_HINH_DAO_TAO').where('it.code', '=', typeCode)
    .where('c.deleted_at', 'is', null).where('r.deleted_at', 'is', null).executeTakeFirstOrThrow();
  return Number(row.n);
}
