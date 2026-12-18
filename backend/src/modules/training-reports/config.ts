import { z } from 'zod';
import { getDb } from '../../db/connection';
import { audit, type AuditData } from '../../lib/audit';
import { badRequest, conflict } from '../../lib/errors';
import type { Tx } from '../../lib/soft-delete';
import { VERSION_CONFLICT } from '../employees/service';
import {
  HEADCOUNT_MAX, JOB_GROUPS, RANK_MAX, RANK_MIN, REPORT_GROUPS, TITLE_MARKERS, UNASSIGNABLE_GROUPS,
  type JobGroup, type ReportConfigData, type ReportGroup, type TitleMarker,
} from './constants';

const CATALOG_TRAINING_TYPE = 'LOAI_HINH_DAO_TAO';
const CATALOG_TITLE = 'PROFESSIONAL_TITLE';
const CATALOG_EMPLOYEE_TYPE = 'EMPLOYEE_TYPE';
const CATALOG_ETHNICITY = 'ETHNICITY';

type Db = Tx | ReturnType<typeof getDb>;
interface CatalogItem { id: number; code: string; name: string }

// ---------- đọc ----------

/** Mục chưa xóa của một danh mục, theo thứ tự hiển thị. */
async function liveItems(db: Db, type: string): Promise<CatalogItem[]> {
  return db.selectFrom('lookup_items').select(['id', 'code', 'name']).where('type', '=', type).where('deleted_at', 'is', null)
    .orderBy('sort_order').orderBy('name').orderBy('id').execute();
}

const idsOf = (items: CatalogItem[]): Set<number> => new Set(items.map((i) => i.id));

/** Cấu hình đã lưu, bỏ qua id đã bị xóa khỏi danh mục (PLAN §3.1). */
export interface LoadedReportConfig { data: ReportConfigData; version: number }

export async function loadReportConfig(db: Db = getDb()): Promise<LoadedReportConfig> {
  const row = await db.selectFrom('training_report_config').select(['data', 'version']).where('id', '=', 1).executeTakeFirstOrThrow();
  const raw = JSON.parse(row.data) as Partial<ReportConfigData>;
  const [types, titles, employeeTypes, ethnicities] = await Promise.all([
    liveItems(db, CATALOG_TRAINING_TYPE), liveItems(db, CATALOG_TITLE), liveItems(db, CATALOG_EMPLOYEE_TYPE), liveItems(db, CATALOG_ETHNICITY),
  ]);
  const keepTypeGroups = (map: Record<string, ReportGroup> | undefined, live: Set<number>): Record<string, ReportGroup> =>
    Object.fromEntries(Object.entries(map ?? {}).filter(([id, group]) => live.has(Number(id)) && !UNASSIGNABLE_GROUPS.includes(group)));
  const keepKeys = <T>(map: Record<string, T> | undefined, live: Set<number>): Record<string, T> =>
    Object.fromEntries(Object.entries(map ?? {}).filter(([id]) => live.has(Number(id))));
  const keepIds = (list: number[] | undefined, live: Set<number>): number[] => (list ?? []).filter((id) => live.has(id));
  return {
    version: row.version,
    data: {
      typeGroups: keepTypeGroups(raw.typeGroups, idsOf(types)),
      titles: keepKeys(raw.titles, idsOf(titles)),
      civilServantTypeIds: keepIds(raw.civilServantTypeIds, idsOf(employeeTypes)),
      majorityEthnicityIds: keepIds(raw.majorityEthnicityIds, idsOf(ethnicities)),
      totalDoctors: raw.totalDoctors ?? null,
      totalNurses: raw.totalNurses ?? null,
    },
  };
}

export interface TypeGroupDto { typeItemId: number; code: string; name: string; group: ReportGroup }
export interface TitleConfigDto { titleId: number; name: string; rank: number | null; jobGroup: JobGroup | null; marker: TitleMarker | null }

export interface ReportConfigDto {
  typeGroups: TypeGroupDto[];
  titles: TitleConfigDto[];
  civilServantTypeIds: number[];
  majorityEthnicityIds: number[];
  totalDoctors: number | null;
  totalNurses: number | null;
  version: number;
  /** Mục chưa cấu hình: ADMIN cần bổ sung để biểu không bị chặn. */
  unconfigured: {
    typeGroups: { typeItemId: number; name: string }[];
    titlesWithoutRank: { titleId: number; name: string }[];
    titlesWithoutJobGroup: { titleId: number; name: string }[];
    civilServantTypes: boolean;
    majorityEthnicities: boolean;
  };
}

/** `GET /api/training-reports/config`: mọi loại hình và mọi chức danh hiện có kèm cấu hình; chưa cấu hình → `NONE`/`null`. */
export async function getReportConfig(db: Db = getDb()): Promise<ReportConfigDto> {
  const { data, version } = await loadReportConfig(db);
  const [types, titles] = await Promise.all([liveItems(db, CATALOG_TRAINING_TYPE), liveItems(db, CATALOG_TITLE)]);
  const typeGroups = types.map((t): TypeGroupDto => ({ typeItemId: t.id, code: t.code, name: t.name, group: data.typeGroups[String(t.id)] ?? 'NONE' }));
  const titleRows = titles.map((t): TitleConfigDto => {
    const entry = data.titles[String(t.id)] ?? {};
    return { titleId: t.id, name: t.name, rank: entry.rank ?? null, jobGroup: entry.jobGroup ?? null, marker: entry.marker ?? null };
  });
  return {
    typeGroups, titles: titleRows,
    civilServantTypeIds: data.civilServantTypeIds, majorityEthnicityIds: data.majorityEthnicityIds,
    totalDoctors: data.totalDoctors, totalNurses: data.totalNurses, version,
    unconfigured: {
      typeGroups: typeGroups.filter((t) => t.group === 'NONE').map((t) => ({ typeItemId: t.typeItemId, name: t.name })),
      titlesWithoutRank: titleRows.filter((t) => t.rank === null).map((t) => ({ titleId: t.titleId, name: t.name })),
      titlesWithoutJobGroup: titleRows.filter((t) => t.jobGroup === null).map((t) => ({ titleId: t.titleId, name: t.name })),
      civilServantTypes: data.civilServantTypeIds.length === 0,
      majorityEthnicities: data.majorityEthnicityIds.length === 0,
    },
  };
}

// ---------- ghi ----------

const itemId = (label: string) => z.number({ error: `${label} là bắt buộc` }).int(`${label} không hợp lệ`).positive(`${label} không hợp lệ`);
const idList = (label: string) => z.array(itemId(label), { error: `${label} phải là danh sách` });
const headcount = (label: string) =>
  z.number({ error: `${label} phải là số` }).int(`${label} phải là số nguyên`).min(0, `${label} không được âm`)
    .max(HEADCOUNT_MAX, `${label} tối đa ${HEADCOUNT_MAX}`).nullable();

export const putReportConfigSchema = z.object({
  typeGroups: z.array(z.object({
    typeItemId: itemId('Loại hình'),
    group: z.enum(REPORT_GROUPS, { error: 'Nhóm biểu không hợp lệ' }),
  }), { error: 'typeGroups phải là danh sách' }),
  titles: z.array(z.object({
    titleId: itemId('Chức danh nghề nghiệp'),
    rank: z.number({ error: 'Hạng phải là số' }).int('Hạng phải là số nguyên').min(RANK_MIN, `Hạng từ ${RANK_MIN} đến ${RANK_MAX}`)
      .max(RANK_MAX, `Hạng từ ${RANK_MIN} đến ${RANK_MAX}`).nullable(),
    jobGroup: z.enum(JOB_GROUPS, { error: 'Nhóm vị trí việc làm không hợp lệ' }).nullable(),
    marker: z.enum(TITLE_MARKERS, { error: 'Đánh dấu phải là DOCTOR hoặc NURSE' }).nullable(),
  }), { error: 'titles phải là danh sách' }),
  civilServantTypeIds: idList('Loại nhân viên'),
  majorityEthnicityIds: idList('Dân tộc'),
  totalDoctors: headcount('Tổng số bác sĩ'),
  totalNurses: headcount('Tổng số điều dưỡng'),
  version: z.number({ error: 'version là bắt buộc' }).int('version không hợp lệ').positive('version không hợp lệ'),
});
export type PutReportConfigInput = z.infer<typeof putReportConfigSchema>;

/** Mỗi id phải thuộc đúng danh mục và chưa bị xóa; không trùng. Lỗi theo `<khóa>.<vị trí>[.<trường>]`. */
function checkIds(errors: Record<string, string>, key: string, ids: number[], live: Set<number>, label: string, field?: string): void {
  const seen = new Set<number>();
  ids.forEach((id, index) => {
    const path = field ? `${key}.${index}.${field}` : `${key}.${index}`;
    if (!live.has(id)) errors[path] = `${label} không thuộc danh mục hoặc đã bị xóa`;
    else if (seen.has(id)) errors[path] = `${label} bị trùng`;
    seen.add(id);
  });
}

async function validateInput(tx: Tx, input: PutReportConfigInput): Promise<void> {
  const [types, titles, employeeTypes, ethnicities] = await Promise.all([
    liveItems(tx, CATALOG_TRAINING_TYPE), liveItems(tx, CATALOG_TITLE), liveItems(tx, CATALOG_EMPLOYEE_TYPE), liveItems(tx, CATALOG_ETHNICITY),
  ]);
  const errors: Record<string, string> = {};
  input.typeGroups.forEach((g, index) => {
    if (UNASSIGNABLE_GROUPS.includes(g.group)) errors[`typeGroups.${index}.group`] = 'Nhóm ANQP đối tượng 1 không có loại hình nào — không xếp loại hình vào nhóm này';
  });
  checkIds(errors, 'typeGroups', input.typeGroups.map((g) => g.typeItemId), idsOf(types), 'Loại hình', 'typeItemId');
  checkIds(errors, 'titles', input.titles.map((t) => t.titleId), idsOf(titles), 'Chức danh nghề nghiệp', 'titleId');
  checkIds(errors, 'civilServantTypeIds', input.civilServantTypeIds, idsOf(employeeTypes), 'Loại nhân viên');
  checkIds(errors, 'majorityEthnicityIds', input.majorityEthnicityIds, idsOf(ethnicities), 'Dân tộc');
  if (Object.keys(errors).length > 0) throw badRequest('Dữ liệu không hợp lệ', errors);
}

/** Dạng lưu: loại hình `NONE` = chưa xếp nên không lưu; chức danh không có giá trị nào thì không lưu. */
function toConfigData(input: PutReportConfigInput): ReportConfigData {
  const typeGroups: ReportConfigData['typeGroups'] = {};
  for (const g of input.typeGroups) if (g.group !== 'NONE') typeGroups[String(g.typeItemId)] = g.group;
  const titles: ReportConfigData['titles'] = {};
  for (const t of input.titles) {
    const entry: ReportConfigData['titles'][string] = {};
    if (t.rank !== null) entry.rank = t.rank;
    if (t.jobGroup !== null) entry.jobGroup = t.jobGroup;
    if (t.marker !== null) entry.marker = t.marker;
    if (Object.keys(entry).length > 0) titles[String(t.titleId)] = entry;
  }
  const sortedIds = (ids: number[]): number[] => [...ids].sort((a, b) => a - b);
  return {
    typeGroups, titles,
    civilServantTypeIds: sortedIds(input.civilServantTypeIds), majorityEthnicityIds: sortedIds(input.majorityEthnicityIds),
    totalDoctors: input.totalDoctors, totalNurses: input.totalNurses,
  };
}

const sortKeys = (data: ReportConfigData): ReportConfigData => ({
  ...data,
  typeGroups: Object.fromEntries(Object.entries(data.typeGroups).sort(([a], [b]) => Number(a) - Number(b))),
  titles: Object.fromEntries(Object.entries(data.titles).sort(([a], [b]) => Number(a) - Number(b))),
  civilServantTypeIds: [...data.civilServantTypeIds].sort((a, b) => a - b),
  majorityEthnicityIds: [...data.majorityEthnicityIds].sort((a, b) => a - b),
});

const auditView = (data: ReportConfigData): AuditData => ({ ...sortKeys(data) });

/**
 * `PUT /api/training-reports/config` (ADMIN): thay toàn bộ cấu hình. `version` cũ → 409; id sai danh mục → 400 theo khóa;
 * không có thay đổi → 200, không tăng version, không audit. Audit `UPDATE` entity `trainingReportConfig`.
 */
export async function putReportConfig(actorId: number, input: PutReportConfigInput): Promise<ReportConfigDto> {
  return getDb().transaction().execute(async (tx) => {
    const current = await loadReportConfig(tx);
    if (input.version !== current.version) {
      throw conflict('Cấu hình báo cáo đã được người khác cập nhật, vui lòng tải lại', undefined, VERSION_CONFLICT);
    }
    await validateInput(tx, input);
    const next = sortKeys(toConfigData(input));
    const before = sortKeys(current.data);
    if (JSON.stringify(next) === JSON.stringify(before)) return getReportConfig(tx);
    const updated = await tx.updateTable('training_report_config')
      .set({ data: JSON.stringify(next), version: current.version + 1, updated_by: actorId, updated_at: new Date().toISOString() })
      .where('id', '=', 1).where('version', '=', current.version).returning('id').executeTakeFirst();
    if (!updated) throw conflict('Cấu hình báo cáo đã được người khác cập nhật, vui lòng tải lại', undefined, VERSION_CONFLICT);
    await audit(tx, { userId: actorId, action: 'UPDATE', entity: 'trainingReportConfig', entityId: 1, before: auditView(before), after: auditView(next) });
    return getReportConfig(tx);
  });
}
