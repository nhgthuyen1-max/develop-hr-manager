import { sql, type Kysely } from 'kysely';
import { normalize } from '../../lib/normalize';
import type { DbRow } from '../../lib/soft-delete';
import {
  RANK_MAX, RANK_MIN, type JobGroup, type ReportConfigData, type ReportGroup, type TitleConfig, type TitleMarker,
} from './constants';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- dùng được cả trong migration (lược đồ chưa có kiểu) lẫn seed
type Executor = Kysely<any>;

const TRAINING_CATALOG = 'LOAI_HINH_DAO_TAO';

interface ReportTypeSpec { code: string; name: string; sortOrder: number; group: ReportGroup }

/** Loại hình mới (quyết định 10.3: ANQP đối tượng 2, 3, 4 + Bồi dưỡng + Bồi dưỡng theo tiêu chuẩn CDNN; không có ANQP đối tượng 1). */
export const NEW_TRAINING_TYPES: readonly ReportTypeSpec[] = [
  { code: 'BOI_DUONG', name: 'Bồi dưỡng', sortOrder: 50, group: 'VTVL' },
  { code: 'ANQP_DT2', name: 'ANQP đối tượng 2', sortOrder: 60, group: 'ANQP_2' },
  { code: 'ANQP_DT3', name: 'ANQP đối tượng 3', sortOrder: 70, group: 'ANQP_3' },
  { code: 'ANQP_DT4', name: 'ANQP đối tượng 4', sortOrder: 80, group: 'ANQP_4' },
  { code: 'BD_CDNN', name: 'Bồi dưỡng theo tiêu chuẩn CDNN', sortOrder: 90, group: 'CDNN' },
];

/** Xếp mặc định của 4 loại hình cũ (Q3). */
const OLD_TYPE_GROUPS: Record<string, ReportGroup> = {
  CHUYEN_MON: 'DT', LY_LUAN_CHINH_TRI: 'LLCT', CHUNG_CHI_QUAN_LY: 'VTVL', CHUNG_CHI_KHAC: 'VTVL',
};

/**
 * Thêm loại hình mới (idempotent): đã có mã → khôi phục/bật; chưa có mã nhưng có mục cùng tên (không dấu, không phân biệt hoa/thường) → dùng mục đó.
 * Trả `mã mới → id mục` để xếp nhóm mặc định.
 */
export async function ensureNewTrainingTypes(tx: Executor): Promise<Map<string, number>> {
  const { rows } = await sql<DbRow>`
    SELECT id, code, name FROM lookup_items WHERE type = ${TRAINING_CATALOG} AND deleted_at IS NULL`.execute(tx);
  const ids = new Map<string, number>();
  for (const spec of NEW_TRAINING_TYPES) {
    const sameName = rows.find((r) => normalize(r.name) === normalize(spec.name));
    if (sameName) { ids.set(spec.code, sameName.id); continue; }
    const sameCode = await sql<DbRow>`SELECT id FROM lookup_items WHERE type = ${TRAINING_CATALOG} AND code = ${spec.code}`.execute(tx);
    if (sameCode.rows.length > 0) {
      const id = sameCode.rows[0].id as number;
      await sql`UPDATE lookup_items SET deleted_at = NULL, deleted_by = NULL, is_active = 1 WHERE id = ${id}`.execute(tx);
      ids.set(spec.code, id);
      continue;
    }
    const inserted = await sql<DbRow>`
      INSERT INTO lookup_items (type, code, name, sort_order, search_text)
      VALUES (${TRAINING_CATALOG}, ${spec.code}, ${spec.name}, ${spec.sortOrder}, ${normalize(`${spec.code} ${spec.name}`)})
      RETURNING id`.execute(tx);
    ids.set(spec.code, inserted.rows[0].id as number);
  }
  return ids;
}

const ROMAN_RANK: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 };

/** Hạng suy từ tên CDNN (GA6): "…cao cấp" → I, "…chính" → II, "…hạng III" → III, "Bác sĩ"/"Dược sĩ" → III; không suy ra được → undefined. */
export function inferRank(name: string): number | undefined {
  const n = normalize(name);
  if (/\bcao cap\b/.test(n)) return 1;
  if (/\bchinh\b/.test(n)) return 2;
  const grade = /\bhang\s*(iv|iii|ii|i|v|[1-5])\b/.exec(n);
  if (grade) {
    const rank = ROMAN_RANK[grade[1]] ?? Number(grade[1]);
    return rank >= RANK_MIN && rank <= RANK_MAX ? rank : undefined;
  }
  return n === 'bac si' || n === 'duoc si' ? 3 : undefined;
}

/** Nhóm vị trí việc làm suy từ tên CDNN: nhóm chuyên môn y tế → CM, chuyên viên/kế toán → HC; còn lại để trống. */
export function inferJobGroup(name: string): JobGroup | undefined {
  const n = normalize(name);
  if (/^(bac si|duoc si|dieu duong|ky thuat y|ky thuat vien|ho sinh)\b/.test(n)) return 'CM';
  if (/^(chuyen vien|ke toan)\b/.test(n)) return 'HC';
  return undefined;
}

/** Đánh dấu bác sĩ/điều dưỡng theo tên bắt đầu "Bác sĩ"/"Điều dưỡng" (Q7). */
export function inferMarker(name: string): TitleMarker | undefined {
  const n = normalize(name);
  if (/^bac si\b/.test(n)) return 'DOCTOR';
  if (/^dieu duong\b/.test(n)) return 'NURSE';
  return undefined;
}

interface LiveItem { id: number; code: string; name: string }

async function liveItems(tx: Executor, type: string): Promise<LiveItem[]> {
  const { rows } = await sql<DbRow>`
    SELECT id, code, name FROM lookup_items WHERE type = ${type} AND deleted_at IS NULL ORDER BY id`.execute(tx);
  return rows.map((r) => ({ id: r.id as number, code: r.code as string, name: r.name as string }));
}

const idsNamed = (items: LiveItem[], name: string): number[] =>
  items.filter((i) => normalize(i.name) === normalize(name)).map((i) => i.id);

/** Cấu hình mặc định theo Q3 (loại hình), Q7 (viên chức = "Viên chức", đa số = "Kinh") và GA6 (hạng/nhóm/đánh dấu theo tên CDNN). */
export async function buildDefaultConfig(tx: Executor, newTypeIds: ReadonlyMap<string, number>): Promise<ReportConfigData> {
  const typeGroups: Record<string, ReportGroup> = {};
  for (const item of await liveItems(tx, TRAINING_CATALOG)) {
    const group = OLD_TYPE_GROUPS[item.code];
    if (group) typeGroups[String(item.id)] = group;
  }
  for (const spec of NEW_TRAINING_TYPES) {
    const id = newTypeIds.get(spec.code);
    if (id !== undefined) typeGroups[String(id)] = spec.group;
  }
  const titles: Record<string, TitleConfig> = {};
  for (const item of await liveItems(tx, 'PROFESSIONAL_TITLE')) {
    const entry: TitleConfig = {};
    const rank = inferRank(item.name);
    const jobGroup = inferJobGroup(item.name);
    const marker = inferMarker(item.name);
    if (rank !== undefined) entry.rank = rank;
    if (jobGroup !== undefined) entry.jobGroup = jobGroup;
    if (marker !== undefined) entry.marker = marker;
    if (Object.keys(entry).length > 0) titles[String(item.id)] = entry;
  }
  return {
    typeGroups, titles,
    civilServantTypeIds: idsNamed(await liveItems(tx, 'EMPLOYEE_TYPE'), 'Viên chức'),
    majorityEthnicityIds: idsNamed(await liveItems(tx, 'ETHNICITY'), 'Kinh'),
    totalDoctors: null, totalNurses: null,
  };
}

/**
 * Dựng cấu hình mặc định: chưa có dòng → tạo (version 1); đã có và ADMIN chưa lưu lần nào (version 1) → cập nhật lại mặc định
 * (cài mới: danh mục chung được seed sau migration) nhưng giữ tổng bác sĩ/điều dưỡng; ADMIN đã lưu → giữ nguyên.
 */
export async function ensureDefaultReportConfig(tx: Executor, newTypeIds: ReadonlyMap<string, number>): Promise<void> {
  const existing = await sql<DbRow>`SELECT data, version FROM training_report_config WHERE id = 1`.execute(tx);
  if (existing.rows.length > 0 && existing.rows[0].version !== 1) return;
  const defaults = await buildDefaultConfig(tx, newTypeIds);
  if (existing.rows.length === 0) {
    await sql`INSERT INTO training_report_config (id, data) VALUES (1, ${JSON.stringify(defaults)})`.execute(tx);
    return;
  }
  const current = JSON.parse(existing.rows[0].data as string) as Partial<ReportConfigData>;
  const next = { ...defaults, totalDoctors: current.totalDoctors ?? null, totalNurses: current.totalNurses ?? null };
  if (JSON.stringify(next) !== JSON.stringify(current)) {
    await sql`UPDATE training_report_config SET data = ${JSON.stringify(next)} WHERE id = 1`.execute(tx);
  }
}

/** Dùng khi seed: chỉ tra id loại hình mới (không thêm/khôi phục mục), rồi dựng cấu hình mặc định nếu ADMIN chưa lưu. */
export async function applyDefaultReportConfig(tx: Executor): Promise<void> {
  const { rows } = await sql<DbRow>`
    SELECT id, code, name FROM lookup_items WHERE type = ${TRAINING_CATALOG} AND deleted_at IS NULL`.execute(tx);
  const ids = new Map<string, number>();
  for (const spec of NEW_TRAINING_TYPES) {
    const found = rows.find((r) => r.code === spec.code) ?? rows.find((r) => normalize(r.name) === normalize(spec.name));
    if (found) ids.set(spec.code, found.id as number);
  }
  await ensureDefaultReportConfig(tx, ids);
}
