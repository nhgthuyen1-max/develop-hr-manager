import { sql } from 'kysely';
import { z } from 'zod';
import { getDb } from '../../db/connection';
import { todayVN } from '../../lib/age';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { resolveTarget } from '../training/link-target';
import { loadReportConfig } from './config';
import type { CourseScope, ForeignContent, JobGroup, ReportConfigData, ReportGroup, TitleMarker } from './constants';

type Db = Tx | ReturnType<typeof getDb>;

export const REPORT_YEAR_MIN = 2000;
export const REPORT_YEAR_MAX = 2100;

/** Tham số `year` của mọi báo cáo năm; không gửi → năm hiện tại (giờ VN, GA1). */
export const reportYearSchema = z.object({
  year: z.coerce.number({ error: 'Năm không hợp lệ' }).int('Năm không hợp lệ')
    .min(REPORT_YEAR_MIN, `Năm từ ${REPORT_YEAR_MIN} đến ${REPORT_YEAR_MAX}`).max(REPORT_YEAR_MAX, `Năm từ ${REPORT_YEAR_MIN} đến ${REPORT_YEAR_MAX}`)
    .default(() => Number(todayVN().slice(0, 4))),
});

/** Nhóm trình độ đào tạo (GA4). */
export type DegreeLevel = 'TS_CKII' | 'THS_CKI' | 'DAI_HOC' | 'KHAC';
/** Cấp lý luận chính trị (GA4). */
export type PoliticalLevel = 'CAO_CAP' | 'TRUNG_CAP' | 'SO_CAP';
/** Nhóm thời gian bồi dưỡng nước ngoài (Q5). */
export type ForeignDuration = 'UNDER_1_MONTH' | 'FROM_1_TO_12_MONTHS' | 'OVER_1_YEAR';
/** Nhóm tuổi của biểu BNV. */
export type AgeGroup = 'LE_30' | 'FROM_31_TO_40' | 'FROM_41_TO_50' | 'FROM_51_TO_60' | 'OVER_60';

/** Lý do thiếu dữ liệu (chặn xuất biểu chính thức) và cảnh báo — dùng chung cho kiểm tra, xuất, kiểm thử. */
export const REASON = {
  scope: 'Thiếu phạm vi học (trong nước/nước ngoài)',
  group: 'Loại hình chưa xếp vào nhóm của biểu (Cấu hình báo cáo)',
  rank: 'Chức danh nghề nghiệp chưa có hạng (hồ sơ nhân sự hoặc Cấu hình báo cáo)',
  ethnicity: 'Thiếu dân tộc trong hồ sơ nhân sự',
  birth: 'Ngày sinh không hợp lệ trong hồ sơ nhân sự',
  degree: 'Thiếu loại bằng của lớp đào tạo chuyên môn',
  degreeRank: 'Loại bằng chưa có bậc ở Nguồn tiêu chí trình độ chuyên môn',
  political: 'Thiếu trình độ lý luận chính trị của lớp',
  politicalRank: 'Trình độ lý luận chính trị chưa có bậc 1–3 ở Nguồn tiêu chí',
  jobGroup: 'Chức danh nghề nghiệp chưa có nhóm vị trí việc làm (Cấu hình báo cáo)',
  foreignContent: 'Thiếu nội dung bồi dưỡng ở nước ngoài',
  foreignEnd: 'Thiếu ngày kết thúc (cần để tính nhóm thời gian bồi dưỡng nước ngoài)',
} as const;
export const WARNING = {
  noCost: 'Chưa nhập kinh phí (cả nguồn NSNN và nguồn khác) — tính bằng 0',
  noStartDate: 'Lớp tạo trong năm nhưng chưa có ngày bắt đầu — không thuộc năm nào',
} as const;

/** Một lượt học của một người trong lớp, kèm thông tin nhân sự theo hồ sơ hiện tại (Q1) và đã quy về nhóm của biểu. */
export interface Fact {
  courseId: number;
  employeeId: number;
  staffCode: string;
  fullName: string;
  departmentName: string;
  positionName: string | null;
  titleName: string | null;
  typeItemId: number;
  typeName: string;
  className: string;
  startDate: string;
  endDate: string | null;
  schoolName: string | null;
  isCivilServant: boolean;
  isManager: boolean;
  rank: number | null;
  /** Tuổi tại 31/12 của năm báo cáo; null khi ngày sinh không hợp lệ. */
  age: number | null;
  ageGroup: AgeGroup | null;
  female: boolean;
  /** null = hồ sơ chưa có dân tộc. */
  minority: boolean | null;
  scope: CourseScope | null;
  group: ReportGroup;
  level: DegreeLevel | null;
  politicalLevel: PoliticalLevel | null;
  jobGroup: JobGroup | null;
  foreignContent: ForeignContent | null;
  foreignDuration: ForeignDuration | null;
  costNsnn: number;
  costOther: number;
  hasCost: boolean;
  planned: boolean;
  marker: TitleMarker | null;
  reasons: string[];
  warnings: string[];
}

export interface FactSet { year: number; facts: Fact[]; config: ReportConfigData }

export function ageGroupOf(age: number): AgeGroup | null {
  if (age <= 0) return null;
  if (age <= 30) return 'LE_30';
  if (age <= 40) return 'FROM_31_TO_40';
  if (age <= 50) return 'FROM_41_TO_50';
  if (age <= 60) return 'FROM_51_TO_60';
  return 'OVER_60';
}

/** Cộng `months` tháng vào ngày `YYYY-MM-DD`; ngày vượt cuối tháng được lùi về ngày cuối tháng (31/01 + 1 tháng = 28/02). */
export function addMonths(ymd: string, months: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

/** Nhóm thời gian (Q5): kết thúc trước ngày bắt đầu + 1 tháng → dưới 1 tháng; sau + 12 tháng → trên 1 năm; còn lại 1–12 tháng. */
export function foreignDurationOf(start: string, end: string): ForeignDuration {
  if (end < addMonths(start, 1)) return 'UNDER_1_MONTH';
  if (end > addMonths(start, 12)) return 'OVER_1_YEAR';
  return 'FROM_1_TO_12_MONTHS';
}

const DEGREE_BY_RANK: Record<number, DegreeLevel> = { 5: 'TS_CKII', 4: 'THS_CKI', 3: 'DAI_HOC' };
const POLITICAL_BY_RANK: Record<number, PoliticalLevel> = { 3: 'CAO_CAP', 2: 'TRUNG_CAP', 1: 'SO_CAP' };
const degreeOfRank = (rank: number): DegreeLevel => DEGREE_BY_RANK[rank] ?? 'KHAC';

interface Resolver {
  config: ReportConfigData;
  civilServants: Set<number>;
  majority: Set<number>;
  planned: Set<number>;
  ranks: Map<string, number>;
  proKey: string | null;
  politicalKey: string | null;
  year: number;
}

const rankKey = (criterion: string, itemId: number): string => `${criterion}:${itemId}`;

async function levelFieldKey(db: Db, code: 'CHUYEN_MON' | 'LY_LUAN_CHINH_TRI'): Promise<string | null> {
  const resolved = await resolveTarget(db as Tx, code);
  return resolved.target ? resolved.target.levelFieldKey : null;
}

async function buildResolver(db: Db, year: number, now: Date): Promise<Resolver> {
  const { data: config } = await loadReportConfig(db);
  const planYear = Number(todayVN(now).slice(0, 4));
  const planned = await sql<DbRow>`SELECT DISTINCT employee_id FROM planning_entries WHERE deleted_at IS NULL AND term_end_year >= ${planYear}`.execute(db);
  const rankRows = await sql<DbRow>`SELECT criterion, catalog_item_id, rank_value FROM criteria_item_ranks WHERE criterion IN ('PRO', 'POLITICAL')`.execute(db);
  return {
    config, year,
    civilServants: new Set(config.civilServantTypeIds), majority: new Set(config.majorityEthnicityIds),
    planned: new Set(planned.rows.map((r) => r.employee_id as number)),
    ranks: new Map(rankRows.rows.map((r) => [rankKey(r.criterion, r.catalog_item_id), r.rank_value as number])),
    proKey: await levelFieldKey(db, 'CHUYEN_MON'), politicalKey: await levelFieldKey(db, 'LY_LUAN_CHINH_TRI'),
  };
}

const linkItemId = (linkData: Record<string, unknown>, key: string | null): number | null => {
  const value = key === null ? undefined : linkData[key];
  return typeof value === 'number' ? value : null;
};

/** Gắn lý do thiếu (chặn) theo loại người và nhóm loại hình; NLĐ chỉ kiểm phạm vi + nhóm loại hình (EX-US7). */
function collectReasons(f: Fact, missing: { degree: boolean; degreeRank: boolean; political: boolean; politicalRank: boolean }): string[] {
  const reasons: string[] = [];
  if (f.scope === null) reasons.push(REASON.scope);
  if (f.group === 'NONE') reasons.push(REASON.group);
  if (!f.isCivilServant) return reasons;
  if (!f.isManager && f.rank === null) reasons.push(REASON.rank);
  if (f.minority === null) reasons.push(REASON.ethnicity);
  if (f.ageGroup === null) reasons.push(REASON.birth);
  if (f.group === 'DT') {
    if (missing.degree) reasons.push(REASON.degree);
    else if (missing.degreeRank) reasons.push(REASON.degreeRank);
  }
  if (f.group === 'LLCT') {
    if (missing.political) reasons.push(REASON.political);
    else if (missing.politicalRank) reasons.push(REASON.politicalRank);
  }
  if (f.group === 'VTVL' && f.scope === 'DOMESTIC' && f.jobGroup === null) reasons.push(REASON.jobGroup);
  if (f.group !== 'DT' && f.group !== 'NONE' && f.scope === 'FOREIGN') {
    if (f.foreignContent === null) reasons.push(REASON.foreignContent);
    if (f.endDate === null) reasons.push(REASON.foreignEnd);
  }
  return reasons;
}

function toFact(r: DbRow, rs: Resolver): Fact {
  const title = r.professional_title_id === null ? undefined : rs.config.titles[String(r.professional_title_id)];
  const group: ReportGroup = rs.config.typeGroups[String(r.type_item_id)] ?? 'NONE';
  const linkData = JSON.parse(r.link_data || '{}') as Record<string, unknown>;
  const age = rs.year - Number(String(r.date_of_birth).slice(0, 4));
  const birthValid = Number.isInteger(age) && age > 0;
  const degreeId = linkItemId(linkData, rs.proKey);
  const politicalId = linkItemId(linkData, rs.politicalKey);
  const degreeRank = degreeId === null ? undefined : rs.ranks.get(rankKey('PRO', degreeId));
  const politicalRank = politicalId === null ? undefined : rs.ranks.get(rankKey('POLITICAL', politicalId));
  const politicalLevel = politicalRank === undefined ? undefined : POLITICAL_BY_RANK[politicalRank];
  const scope = (r.scope ?? null) as CourseScope | null;
  const fact: Fact = {
    courseId: r.id, employeeId: r.employee_id, staffCode: r.staff_code, fullName: r.full_name,
    departmentName: r.department_name, positionName: r.position_name, titleName: r.title_name,
    typeItemId: r.type_item_id, typeName: r.type_name, className: r.class_name, startDate: r.start_date, endDate: r.end_date,
    schoolName: r.school_name,
    isCivilServant: rs.civilServants.has(r.employee_type_id),
    isManager: r.position_rank_level !== null,
    rank: title?.rank ?? null,
    age: birthValid ? age : null, ageGroup: birthValid ? ageGroupOf(age) : null,
    female: r.gender === 'FEMALE',
    minority: r.ethnicity_id === null ? null : !rs.majority.has(r.ethnicity_id),
    scope, group,
    level: degreeRank === undefined ? null : degreeOfRank(degreeRank),
    politicalLevel: politicalLevel ?? null,
    jobGroup: title?.jobGroup ?? null,
    foreignContent: (r.foreign_content ?? null) as ForeignContent | null,
    foreignDuration: scope === 'FOREIGN' && r.end_date ? foreignDurationOf(r.start_date, r.end_date) : null,
    costNsnn: r.cost ?? 0, costOther: r.cost_other ?? 0, hasCost: r.cost !== null || r.cost_other !== null,
    planned: rs.planned.has(r.employee_id),
    marker: title?.marker ?? null,
    reasons: [], warnings: [],
  };
  fact.reasons = collectReasons(fact, {
    degree: degreeId === null, degreeRank: degreeId !== null && degreeRank === undefined,
    political: politicalId === null, politicalRank: politicalId !== null && politicalLevel === undefined,
  });
  if (fact.isCivilServant && !fact.hasCost) fact.warnings.push(WARNING.noCost);
  return fact;
}

/**
 * Mọi lượt có ngày bắt đầu trong năm `year` (lớp và nhân sự chưa xóa mềm; gồm người đã nghỉ) — nguồn dữ liệu chung của mọi báo cáo năm,
 * thông tin nhân sự đọc từ hồ sơ hiện tại (Q1). `now` chỉ để kiểm thử quy hoạch "còn hiệu lực" (năm hiện tại theo giờ VN).
 */
export async function loadFacts(year: number, db: Db = getDb(), now: Date = new Date()): Promise<FactSet> {
  const resolver = await buildResolver(db, year, now);
  const { rows } = await sql<DbRow>`
    SELECT c.id, c.employee_id, c.type_item_id, c.class_name, c.start_date, c.end_date, c.school_name, c.cost, c.cost_other,
      c.scope, c.foreign_content, c.link_data,
      e.staff_code, e.full_name, e.gender, e.date_of_birth, e.ethnicity_id, e.employee_type_id, e.professional_title_id,
      d.name AS department_name, pos.name AS position_name, pos.rank_level AS position_rank_level,
      ttl.name AS title_name, it.name AS type_name
    FROM training_courses c
      JOIN employees e ON e.id = c.employee_id
      JOIN departments d ON d.id = e.department_id
      JOIN lookup_items it ON it.id = c.type_item_id
      LEFT JOIN lookup_items pos ON pos.id = e.position_id
      LEFT JOIN lookup_items ttl ON ttl.id = e.professional_title_id
    WHERE c.deleted_at IS NULL AND e.deleted_at IS NULL
      AND c.start_date >= ${`${year}-01-01`} AND c.start_date <= ${`${year}-12-31`}
    ORDER BY c.start_date, c.id`.execute(db);
  return { year, facts: rows.map((r) => toFact(r, resolver)), config: resolver.config };
}
