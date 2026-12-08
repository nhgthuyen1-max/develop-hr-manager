import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { notFound } from '../../lib/errors';
import { todayVN } from '../../lib/age';
import { normalize } from '../../lib/normalize';
import type { Tx } from '../../lib/soft-delete';
import type { RecordData } from '../records/dynamic-validator';
import { findGroupFor, getStandard, type GroupDto } from '../position-standards/service';
import { findCertSource } from '../planning/cert-source';
import { findMajorSource } from '../planning/major-source';
import { itemNamesIn, itemSourceOf, type ItemSource } from '../planning/item-source';
import type { ExperienceFieldMap } from '../planning/criteria';
import {
  evaluateCandidate, type CandidateFacts, type CandidateVerdict, type CatalogSourceState, type CriterionResult,
  type ExperienceRow, type ExperienceSourceState, type OverallStatus, type PositionInfo, type ProRecord, type ReviewRules, type StandardRule,
} from './review';

const BATCH_SIZE = 500;

/** Tiêu chí lấy giá trị từ danh mục riêng của bản ghi chức năng. */
type CatalogCriterion = 'PRO' | 'POLITICAL' | 'MGMT_CERT';

export interface ReviewOptions {
  positionId: number;
  departmentId: number;
  includeExpired: boolean;
  includeLeft: boolean;
}

export interface ReviewEntryDto {
  id: number;
  slot: number;
  positionId: number;
  positionName: string;
  departmentId: number;
  departmentName: string;
  termStartYear: number;
  termEndYear: number;
  decisionNo: string | null;
}

export interface ReviewPersonDto {
  employeeId: number;
  staffCode: string;
  fullName: string;
  employeeStatus: 'WORKING' | 'LEFT';
  departmentId: number;
  departmentName: string;
  entries: ReviewEntryDto[];
  overall: OverallStatus;
  criteria: CriterionResult[];
}

export interface ReviewResult {
  position: { id: number; code: string; name: string; rankLevel: number };
  department: { id: number; name: string };
  /** Nhóm tiêu chuẩn áp dụng cho khoa/phòng được rà soát (nhóm tự đặt chứa khoa/phòng, nếu không có thì nhóm mặc định). */
  standard: GroupDto;
  standardConfigured: boolean;
  qualified: { sameDepartment: ReviewPersonDto[]; equivalentElsewhere: ReviewPersonDto[] };
  notQualified: ReviewPersonDto[];
  warnings: { pendingRows: number; invalidRows: number };
}

interface CandidateRow {
  entry_id: number; employee_id: number; slot: number; position_id: number; position_name: string;
  department_id: number; department_name: string; term_start_year: number; term_end_year: number; decision_no: string | null;
  staff_code: string; full_name: string; status: 'WORKING' | 'LEFT';
  employee_department_id: number; employee_department_name: string; current_position_id: number | null;
}

interface Candidate {
  row: CandidateRow;
  sameDepartment: boolean;
  entries: ReviewEntryDto[];
}

interface FieldRef { id: number; key: string; function_id: number; type: string; options: string; deleted_at: string | null }

/** Nguồn tiêu chí đã giải quyết: trường (khóa JSON) cần đọc trong từng chức năng. */
interface ResolvedSources {
  rules: Pick<ReviewRules, 'pro' | 'major' | 'political' | 'cert' | 'experience'>;
  catalogKeys: Partial<Record<CatalogCriterion, { functionId: number; key: string }>>;
  /** Khóa trường Chuyên ngành trong bản ghi của chức năng PRO; null khi nguồn chuyên ngành không dùng được. */
  majorKey: string | null;
  /** Nguồn mục (danh mục riêng cũ hoặc danh mục thống nhất) của các trường nguồn — để đọc tên mục. */
  itemSources: ItemSource[];
  experience: { functionId: number; map: ExperienceFieldMap; keys: { from: string; to: string; position: string; type: string | null } } | null;
}

const idValue = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) ? value : null);
const asDateText = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const parseData = (raw: string): RecordData => JSON.parse(raw || '{}') as RecordData;
const unusable = (): CatalogSourceState => ({ usable: false, ranks: new Map() });

async function loadPositions(tx: Tx): Promise<Map<number, PositionInfo>> {
  const rows = await tx.selectFrom('lookup_items').select(['id', 'name', 'rank_level']).where('type', '=', 'POSITION').where('deleted_at', 'is', null).execute();
  return new Map(rows.map((r) => [r.id, { name: r.name, rankLevel: r.rank_level }]));
}

async function loadFields(tx: Tx, ids: number[]): Promise<Map<number, FieldRef>> {
  if (ids.length === 0) return new Map();
  const rows = await tx.selectFrom('function_fields').select(['id', 'key', 'function_id', 'type', 'options', 'deleted_at']).where('id', 'in', ids).execute() as FieldRef[];
  return new Map(rows.map((f) => [f.id, f]));
}

async function liveFunctionIds(tx: Tx, ids: number[]): Promise<Set<number>> {
  if (ids.length === 0) return new Set();
  const rows = await tx.selectFrom('functions').select('id').where('id', 'in', ids).where('deleted_at', 'is', null).execute();
  return new Set(rows.map((r) => r.id));
}

/** Trường danh mục dùng làm nguồn: `catalog` (cũ) hoặc `lookup` trỏ danh mục thống nhất. */
const isLiveSourceField = (f: FieldRef | undefined, functionId: number): f is FieldRef =>
  f !== undefined && f.deleted_at === null && f.function_id === functionId && itemSourceOf(f.type, f.options) !== null;

const isLiveField = (f: FieldRef | undefined, functionId: number, type: string, lookupType?: string): f is FieldRef => {
  if (!f || f.deleted_at !== null || f.function_id !== functionId || f.type !== type) return false;
  return lookupType === undefined || (JSON.parse(f.options || '{}') as { lookupType?: string }).lookupType === lookupType;
};

/** Giải quyết 4 nguồn tiêu chí (chứng chỉ lấy từ chức năng "Chứng chỉ quản lý", xem `findCertSource`); nguồn chưa đặt hoặc hỏng → `usable=false` (tiêu chí tương ứng thành NO_DATA, không làm hỏng cả rà soát). */
async function resolveSources(tx: Tx): Promise<ResolvedSources> {
  const sources = await tx.selectFrom('criteria_sources').selectAll().execute();
  const ranks = await tx.selectFrom('criteria_item_ranks').selectAll().execute();
  const maps = sources.map((s) => (s.field_map ? JSON.parse(s.field_map) as ExperienceFieldMap : null));
  const fieldIds = sources.flatMap((s, i) => {
    const m = maps[i];
    return m ? [m.fromFieldId, m.toFieldId, m.positionFieldId, ...(m.typeFieldId ? [m.typeFieldId] : [])] : s.field_id === null ? [] : [s.field_id];
  });
  const fields = await loadFields(tx, fieldIds);
  const liveFunctions = await liveFunctionIds(tx, sources.map((s) => s.function_id));

  const rules: ResolvedSources['rules'] = { pro: unusable(), major: { usable: false }, political: unusable(), cert: unusable(), experience: { usable: false, excludedTypeItemIds: new Set() } };
  const out: ResolvedSources = { rules, catalogKeys: {}, majorKey: null, itemSources: [], experience: null };
  const slot = { PRO: 'pro', POLITICAL: 'political' } as const;

  sources.forEach((s, i) => {
    if (!liveFunctions.has(s.function_id)) return;
    if (s.criterion === 'EXPERIENCE') {
      const m = maps[i];
      if (!m) return;
      const from = fields.get(m.fromFieldId); const to = fields.get(m.toFieldId); const pos = fields.get(m.positionFieldId);
      const type = m.typeFieldId ? fields.get(m.typeFieldId) : undefined;
      const ok = isLiveField(from, s.function_id, 'date') && isLiveField(to, s.function_id, 'date')
        && isLiveField(pos, s.function_id, 'lookup', 'POSITION') && (m.typeFieldId === null || isLiveSourceField(type, s.function_id));
      if (!ok) return;
      rules.experience = { usable: true, excludedTypeItemIds: new Set(m.excludedTypeItemIds) };
      out.experience = { functionId: s.function_id, map: m, keys: { from: from.key, to: to.key, position: pos.key, type: type?.key ?? null } };
      return;
    }
    const field = s.field_id === null ? undefined : fields.get(s.field_id);
    if (!isLiveSourceField(field, s.function_id)) return;
    out.itemSources.push(itemSourceOf(field.type, field.options) as ItemSource);
    rules[slot[s.criterion]] = { usable: true, ranks: new Map(ranks.filter((r) => r.criterion === s.criterion).map((r) => [r.catalog_item_id, r.rank_value])) };
    out.catalogKeys[s.criterion] = { functionId: s.function_id, key: field.key };
  });
  const major = await findMajorSource(tx);
  if (major.status === 'OK' && out.catalogKeys.PRO?.functionId === major.functionId) {
    rules.major = { usable: true };
    if (major.itemSource) out.itemSources.push(major.itemSource);
    out.majorKey = major.fieldKey;
  }
  const cert = await findCertSource(tx);
  if (cert) {
    rules.cert = { usable: true, ranks: new Map() };
    out.itemSources.push(cert.itemSource);
    out.catalogKeys.MGMT_CERT = { functionId: cert.functionId, key: cert.fieldKey };
  }
  return out;
}

/** Nguồn mục của các tiêu chí đang dùng được (để đọc tên mục trong tiêu chuẩn khi xuất báo cáo). */
export async function loadCriteriaItemSources(tx: Tx): Promise<ItemSource[]> {
  return (await resolveSources(tx)).itemSources;
}

async function loadItemNames(tx: Tx, standard: GroupDto, resolved: ResolvedSources): Promise<Map<number, string>> {
  const { rules } = resolved;
  const proIds = standard.proOptions.flatMap((o) => [o.minItemId, ...o.majorItemIds]);
  const ids = new Set<number>([...proIds, ...(standard.minPoliticalItemId ? [standard.minPoliticalItemId] : []), ...standard.certAnyItemIds, ...standard.certAllItemIds]);
  for (const source of [rules.pro, rules.political, rules.cert]) for (const id of source.ranks.keys()) ids.add(id);
  return itemNamesIn(tx, resolved.itemSources, [...ids]);
}

/** Chứng chỉ và chuyên ngành không có bậc nên tên của mục nhân sự đang có phải được nạp riêng. */
async function addMissingNames(tx: Tx, names: Map<number, string>, itemIds: number[], itemSources: readonly ItemSource[]): Promise<void> {
  const missing = [...new Set(itemIds)].filter((id) => !names.has(id));
  if (missing.length === 0) return;
  for (const [id, name] of await itemNamesIn(tx, itemSources, missing)) names.set(id, name);
}

async function loadCandidateRows(tx: Tx, opts: ReviewOptions, rankLevel: number, year: number): Promise<CandidateRow[]> {
  const { positionId, departmentId } = opts;
  const { rows } = await sql<CandidateRow>`
    SELECT x.id AS entry_id, x.employee_id, x.slot, x.position_id, p.name AS position_name,
      x.department_id, d.name AS department_name, x.term_start_year, x.term_end_year, x.decision_no,
      e.staff_code, e.full_name, e.status, e.department_id AS employee_department_id, ed.name AS employee_department_name,
      e.position_id AS current_position_id
    FROM planning_entries x
    JOIN employees e ON e.id = x.employee_id AND e.deleted_at IS NULL
    JOIN lookup_items p ON p.id = x.position_id AND p.deleted_at IS NULL
    JOIN departments d ON d.id = x.department_id
    JOIN departments ed ON ed.id = e.department_id
    WHERE x.deleted_at IS NULL
      AND ((x.position_id = ${positionId} AND x.department_id = ${departmentId})
        OR (p.rank_level = ${rankLevel} AND x.department_id <> ${departmentId}))
      ${opts.includeLeft ? sql`` : sql`AND e.status = 'WORKING'`}
      ${opts.includeExpired ? sql`` : sql`AND x.term_end_year >= ${year}`}
    ORDER BY x.employee_id, x.slot`.execute(tx);
  return rows;
}

/** Một người một dòng: nhóm 1 nếu có mục (P, D) — khi đó chỉ liệt kê mục đó; còn lại là nhóm 2. */
function groupCandidates(rows: CandidateRow[], opts: ReviewOptions): Candidate[] {
  const byEmployee = new Map<number, CandidateRow[]>();
  for (const row of rows) byEmployee.set(row.employee_id, [...(byEmployee.get(row.employee_id) ?? []), row]);
  const isSame = (r: CandidateRow) => r.position_id === opts.positionId && r.department_id === opts.departmentId;
  return [...byEmployee.values()].map((list) => {
    const sameDepartment = list.some(isSame);
    const shown = sameDepartment ? list.filter(isSame) : list;
    const entries = shown.map((r): ReviewEntryDto => ({
      id: r.entry_id, slot: r.slot, positionId: r.position_id, positionName: r.position_name, departmentId: r.department_id,
      departmentName: r.department_name, termStartYear: r.term_start_year, termEndYear: r.term_end_year, decisionNo: r.decision_no,
    }));
    return { row: list[0], sameDepartment, entries };
  });
}

type RecordsByFunction = Map<number, Map<number, RecordData[]>>;

/** Nạp theo lô ≤ 500 nhân sự: bản ghi chưa xóa của các chức năng nguồn → `function → employee → bản ghi`. */
async function loadSourceRecords(tx: Tx, employeeIds: number[], functionIds: number[]): Promise<RecordsByFunction> {
  const byFunction: RecordsByFunction = new Map(functionIds.map((f) => [f, new Map()]));
  if (functionIds.length === 0) return byFunction;
  for (let i = 0; i < employeeIds.length; i += BATCH_SIZE) {
    const chunk = employeeIds.slice(i, i + BATCH_SIZE);
    const rows = await tx.selectFrom('function_records').select(['function_id', 'employee_id', 'data'])
      .where('function_id', 'in', functionIds).where('employee_id', 'in', chunk).where('deleted_at', 'is', null).orderBy('id').execute();
    for (const r of rows) {
      const perEmployee = byFunction.get(r.function_id) as Map<number, RecordData[]>;
      perEmployee.set(r.employee_id, [...(perEmployee.get(r.employee_id) ?? []), parseData(r.data)]);
    }
  }
  return byFunction;
}

function catalogValues(sources: ResolvedSources, records: RecordsByFunction, criterion: CatalogCriterion, employeeId: number): number[] {
  const ref = sources.catalogKeys[criterion];
  if (!ref) return [];
  const list = records.get(ref.functionId)?.get(employeeId) ?? [];
  return list.map((d) => idValue(d[ref.key])).filter((v): v is number => v !== null);
}

/** Văn bằng của nhân sự: trình độ và chuyên ngành đọc từ cùng 1 bản ghi nguồn PRO. */
function proRecords(sources: ResolvedSources, records: RecordsByFunction, employeeId: number): ProRecord[] {
  const ref = sources.catalogKeys.PRO;
  if (!ref) return [];
  const { majorKey } = sources;
  return (records.get(ref.functionId)?.get(employeeId) ?? []).map((d) => ({
    levelItemId: idValue(d[ref.key]), majorItemId: majorKey === null ? null : idValue(d[majorKey]),
  }));
}

function experienceRows(sources: ResolvedSources, records: RecordsByFunction, employeeId: number): ExperienceRow[] {
  const exp = sources.experience;
  if (!exp) return [];
  return (records.get(exp.functionId)?.get(employeeId) ?? []).map((d) => ({
    positionId: idValue(d[exp.keys.position]),
    from: asDateText(d[exp.keys.from]),
    to: asDateText(d[exp.keys.to]),
    typeItemId: exp.keys.type === null ? null : idValue(d[exp.keys.type]),
  }));
}

const toStandardRule = (s: GroupDto): StandardRule => ({
  proOptions: s.proOptions.map((o) => ({ minItemId: o.minItemId, majorItemIds: o.majorItemIds })), minPoliticalItemId: s.minPoliticalItemId, certAnyItemIds: s.certAnyItemIds, certAllItemIds: s.certAllItemIds,
  requireLowerExperience: s.requireLowerExperience, minLowerYears: s.minLowerYears,
});

const toPerson = (c: Candidate, verdict: CandidateVerdict): ReviewPersonDto => ({
  employeeId: c.row.employee_id, staffCode: c.row.staff_code, fullName: c.row.full_name, employeeStatus: c.row.status,
  departmentId: c.row.employee_department_id, departmentName: c.row.employee_department_name,
  entries: c.entries, overall: verdict.overall, criteria: verdict.criteria,
});

const sortPeople = (people: ReviewPersonDto[]): ReviewPersonDto[] =>
  people.sort((a, b) => normalize(a.fullName).localeCompare(normalize(b.fullName)) || a.staffCode.localeCompare(b.staffCode));

/** Rà soát: chức vụ không có cấp → 409 (POSITION_NO_RANK), chức vụ/khoa-phòng không có → 404. */
export async function reviewPlanning(opts: ReviewOptions): Promise<ReviewResult> {
  const position = await getStandard(opts.positionId);
  const today = todayVN();
  const year = Number(today.slice(0, 4));
  return getDb().transaction().execute(async (tx) => {
    const department = await tx.selectFrom('departments').select(['id', 'name']).where('id', '=', opts.departmentId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!department) throw notFound('Không tìm thấy khoa/phòng');
    const standard = await findGroupFor(tx, opts.positionId, opts.departmentId);
    const positions = await loadPositions(tx);
    const sources = await resolveSources(tx);
    const itemNames = await loadItemNames(tx, standard, sources);
    const rules: ReviewRules = {
      rankLevel: position.rankLevel, today, standard: standard.configured ? toStandardRule(standard) : null, ...sources.rules,
      itemNames, positions,
    };
    const candidates = groupCandidates(await loadCandidateRows(tx, opts, position.rankLevel, year), opts);
    const functionIds = [...new Set([...Object.values(sources.catalogKeys).map((k) => k.functionId), ...(sources.experience ? [sources.experience.functionId] : [])])];
    const records = await loadSourceRecords(tx, candidates.map((c) => c.row.employee_id), functionIds);

    const result: ReviewResult = {
      position: { id: position.positionId, code: position.code, name: position.name, rankLevel: position.rankLevel },
      department, standard, standardConfigured: standard.configured,
      qualified: { sameDepartment: [], equivalentElsewhere: [] }, notQualified: [], warnings: { pendingRows: 0, invalidRows: 0 },
    };
    const factsOf = (employeeId: number, currentPositionId: number | null): CandidateFacts => ({
      proRecords: proRecords(sources, records, employeeId), politicalItemIds: catalogValues(sources, records, 'POLITICAL', employeeId),
      certItemIds: catalogValues(sources, records, 'MGMT_CERT', employeeId), currentPositionId,
      experienceRows: experienceRows(sources, records, employeeId),
    });
    const candidateFacts = candidates.map((c) => factsOf(c.row.employee_id, c.row.current_position_id));
    await addMissingNames(tx, itemNames, candidateFacts.flatMap((f) => [...f.certItemIds, ...f.proRecords.flatMap((r) => (r.majorItemId === null ? [] : [r.majorItemId]))]), sources.itemSources);
    for (const [index, c] of candidates.entries()) {
      const facts = candidateFacts[index];
      const verdict = evaluateCandidate(facts, rules);
      result.warnings.pendingRows += verdict.pendingRows;
      result.warnings.invalidRows += verdict.invalidRows;
      const person = toPerson(c, verdict);
      if (verdict.overall === 'QUALIFIED') (c.sameDepartment ? result.qualified.sameDepartment : result.qualified.equivalentElsewhere).push(person);
      else if (c.sameDepartment) result.notQualified.push(person);
    }
    sortPeople(result.qualified.sameDepartment); sortPeople(result.qualified.equivalentElsewhere); sortPeople(result.notQualified);
    return result;
  });
}
