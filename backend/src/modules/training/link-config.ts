import { z } from 'zod';
import { getDb } from '../../db/connection';
import { audit } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import type { Tx } from '../../lib/soft-delete';
import {
  effectiveFieldMap, fieldFitsMapKey, isLinkTypeCode, linkedCountOf, LINK_TYPE_CODES, LINK_TYPE_NAMES, MAP_KEYS, MAP_KEY_FIELD_TYPE,
  resolveTarget, type FieldMap, type LinkTarget, type LinkTypeCode, type MapKey,
} from './link-target';
import { listDefinitions, type FunctionDefinition } from '../functions/service';
import { findCertSource } from '../planning/cert-source';
import { resyncType, type ResyncResult } from './sync';

const mapValue = z.string({ error: 'Khóa trường phải là chuỗi' }).trim().min(1, 'Khóa trường không được để trống').nullish();

export const putLinkConfigSchema = z.object({
  fieldMap: z.object(Object.fromEntries(MAP_KEYS.map((k) => [k, mapValue])) as Record<MapKey, typeof mapValue>, { error: 'fieldMap phải là đối tượng' }).strict(),
}, { error: 'Thiếu fieldMap' });

export interface LinkConfigItem {
  typeCode: LinkTypeCode;
  typeName: string;
  status: 'OK' | 'NO_TARGET';
  reason: string | null;
  warnings: string[];
  target: { functionId: number; functionName: string; levelFieldKey: string; levelFieldLabel: string } | null;
  fieldMap: FieldMap;
  isDefault: boolean;
  formFields: { key: string; label: string; type: string; required: boolean; isLevel: boolean }[];
  linkedCount: number;
  /** Định nghĩa đầy đủ của chức năng đích, kể cả khi đang tắt (để form lớp vẫn dựng được khối văn bằng). */
  targetDefinition: FunctionDefinition | null;
}

/** Các trường đích sẽ hiện ở phần văn bằng: trừ Tệp, `lookup_attr` và trường đang được ánh xạ; trường mức luôn đứng đầu. */
function formFieldsOf(target: LinkTarget, fieldMap: FieldMap) {
  const mapped = new Set(Object.values(fieldMap));
  const shown = target.fields.filter((f) => f.type !== 'file' && f.type !== 'lookup_attr' && !mapped.has(f.key));
  const level = shown.filter((f) => f.id === target.levelFieldId);
  const rest = shown.filter((f) => f.id !== target.levelFieldId);
  return [...level, ...rest].map((f) => ({ key: f.key, label: f.label, type: f.type, required: f.required, isLevel: f.id === target.levelFieldId }));
}

async function loadItem(tx: Tx, typeCode: LinkTypeCode): Promise<LinkConfigItem> {
  const resolution = await resolveTarget(tx, typeCode);
  const target = resolution.target;
  const map = await effectiveFieldMap(tx, typeCode, target);
  return {
    typeCode,
    typeName: LINK_TYPE_NAMES[typeCode],
    status: target ? 'OK' : 'NO_TARGET',
    reason: target ? null : (resolution as { reason: string }).reason,
    warnings: map.warnings,
    target: target ? { functionId: target.functionId, functionName: target.functionName, levelFieldKey: target.levelFieldKey, levelFieldLabel: target.levelFieldLabel } : null,
    fieldMap: map.fieldMap,
    isDefault: map.isDefault,
    formFields: target ? formFieldsOf(target, map.fieldMap) : [],
    linkedCount: await linkedCountOf(tx, typeCode),
    targetDefinition: null,
  };
}

export async function getLinkConfig(): Promise<LinkConfigItem[]> {
  const items = await getDb().transaction().execute(async (tx) => {
    const loaded: LinkConfigItem[] = [];
    for (const code of LINK_TYPE_CODES) loaded.push(await loadItem(tx, code));
    return loaded;
  });
  for (const item of items) {
    if (!item.target) continue;
    const [definition] = await listDefinitions({ includeInactive: true, functionId: item.target.functionId });
    item.targetDefinition = definition ?? null;
  }
  return items;
}

const fieldError = (key: MapKey, message: string) => badRequest(message, { [`fieldMap.${key}`]: message });

/** Kiểm tra ánh xạ mới: trường thuộc chức năng đích, chưa xóa, đúng kiểu, mỗi trường đích một nguồn, không phải trường mức. */
function assertFieldMapValid(target: LinkTarget, fieldMap: FieldMap): void {
  const used = new Map<string, MapKey>();
  for (const key of MAP_KEYS) {
    const fieldKey = fieldMap[key];
    if (fieldKey === undefined) continue;
    const field = target.fields.find((f) => f.key === fieldKey);
    if (!field) throw fieldError(key, `Trường "${fieldKey}" không thuộc chức năng "${target.functionName}" hoặc đã bị xóa`);
    if (field.id === target.levelFieldId) throw fieldError(key, 'Không ánh xạ vào trường mức (trường nguồn tiêu chí)');
    if (!fieldFitsMapKey(field, key)) throw fieldError(key, `Trường đích phải là ${MAP_KEY_FIELD_TYPE[key].label}`);
    const other = used.get(fieldKey);
    if (other) throw fieldError(key, `Trường "${fieldKey}" đã nhận dữ liệu của ${other}, mỗi trường chỉ nhận một nguồn`);
    used.set(fieldKey, key);
  }
}

function cleanedMap(input: Partial<Record<MapKey, string | null | undefined>>): FieldMap {
  const map: FieldMap = {};
  for (const key of MAP_KEYS) if (input[key]) map[key] = input[key] as string;
  return map;
}

/**
 * Lưu ánh xạ trường của một loại hình rồi đồng bộ lại các lớp đã hoàn thành trong cùng transaction
 * (lỗi → 409 `TRAINING_RESYNC_FAILED`, không đổi gì).
 */
export function putLinkConfig(actorId: number, rawCode: string, input: z.infer<typeof putLinkConfigSchema>): Promise<ResyncResult> {
  if (!isLinkTypeCode(rawCode)) throw notFound('Loại hình này không có liên kết');
  const typeCode = rawCode;
  return getDb().transaction().execute(async (tx) => {
    const resolution = await resolveTarget(tx, typeCode);
    if (!resolution.target) throw conflict(`Chưa có nơi nhận cho loại hình "${LINK_TYPE_NAMES[typeCode]}": ${resolution.reason}`, undefined, 'TRAINING_LINK_UNAVAILABLE');
    const fieldMap = cleanedMap(input.fieldMap);
    assertFieldMapValid(resolution.target, fieldMap);
    const before = await effectiveFieldMap(tx, typeCode, resolution.target);
    const json = JSON.stringify(fieldMap);
    await tx.insertInto('training_link_config')
      .values({ type_code: typeCode, field_map: json, updated_by: actorId, updated_at: new Date().toISOString() })
      .onConflict((oc) => oc.column('type_code').doUpdateSet({ field_map: json, updated_by: actorId, updated_at: new Date().toISOString() }))
      .execute();
    await audit(tx, { userId: actorId, action: 'UPDATE', entity: 'trainingLinkConfig', entityId: null, before: { typeCode, fieldMap: before.fieldMap }, after: { typeCode, fieldMap }, alwaysKeys: ['typeCode'] });
    return resyncType(tx, actorId, typeCode);
  });
}

// ---------- chặn thay đổi làm vỡ liên kết (DT-US6) ----------

const linksExist = (count: number) => conflict(`Còn ${count} bản ghi lấy từ Đào tạo, bồi dưỡng`, { linkedCount: count }, 'TRAINING_LINKS_EXIST');

/** Đổi tên chức năng "Chứng chỉ quản lý" khi đang nhận dữ liệu từ Đào tạo → 409 (nguồn chứng chỉ tìm theo tên). */
export async function assertCertFunctionRenameAllowed(tx: Tx, functionId: number): Promise<void> {
  const cert = await findCertSource(tx);
  if (!cert || cert.functionId !== functionId) return;
  if ((await linkedCountOf(tx, 'CHUNG_CHI_QUAN_LY')) > 0) {
    throw conflict('Chức năng đang nhận dữ liệu từ Đào tạo, bồi dưỡng — không đổi tên được', undefined, 'TRAINING_LINKS_EXIST');
  }
}

/**
 * Xóa chức năng/trường đích của liên kết: trường đang được ánh xạ → 409 `FIELD_IN_USE`; chức năng hoặc trường mức của
 * chức năng đang có bản ghi liên kết → 409 `TRAINING_LINKS_EXIST`.
 */
export async function assertNotTrainingLinkTarget(tx: Tx, target: { functionId: number; fieldId?: number }): Promise<void> {
  for (const typeCode of LINK_TYPE_CODES) {
    const { target: resolved } = await resolveTarget(tx, typeCode);
    if (!resolved || resolved.functionId !== target.functionId) continue;
    if (target.fieldId !== undefined) {
      const field = resolved.fields.find((f) => f.id === target.fieldId);
      const map = (await effectiveFieldMap(tx, typeCode, resolved)).fieldMap;
      if (field && Object.values(map).includes(field.key)) {
        throw conflict('Đang được ánh xạ trong Liên kết đào tạo', { typeCode }, 'FIELD_IN_USE');
      }
      if (target.fieldId !== resolved.levelFieldId) continue;
    }
    const count = await linkedCountOf(tx, typeCode);
    if (count > 0) throw linksExist(count);
  }
}

/** Đổi nguồn PRO/POLITICAL sang chức năng khác khi loại hình tương ứng còn bản ghi liên kết → 409; cùng chức năng hoặc chưa có liên kết → cho phép. */
export async function assertCriterionSourceChangeAllowed(tx: Tx, criterion: 'PRO' | 'POLITICAL', newFunctionId: number): Promise<void> {
  const current = await tx.selectFrom('criteria_sources').select('function_id').where('criterion', '=', criterion).executeTakeFirst();
  if (!current || current.function_id === newFunctionId) return;
  const count = await linkedCountOf(tx, criterion === 'PRO' ? 'CHUYEN_MON' : 'LY_LUAN_CHINH_TRI');
  if (count > 0) throw linksExist(count);
}
