/** Hàm thuần của rà soát tiêu chuẩn quy hoạch (PLAN-QUY-HOACH 4.3, bước 5–6): không đụng DB. */

export type CriterionStatus = 'PASS' | 'FAIL' | 'NO_DATA' | 'NOT_REQUIRED';
export type OverallStatus = 'QUALIFIED' | 'NOT_QUALIFIED' | 'INSUFFICIENT_DATA';
export type CriterionKey = 'PRO' | 'POLITICAL' | 'MGMT_CERT' | 'EXPERIENCE';

export interface CriterionResult {
  key: CriterionKey;
  label: string;
  status: CriterionStatus;
  reason: string | null;
  warnings: string[];
}

/** Một phương án trình độ chuyên môn: trình độ tối thiểu + tập chuyên ngành (rỗng = không yêu cầu chuyên ngành). */
export interface ProOptionRule {
  minItemId: number;
  majorItemIds: number[];
}

export interface StandardRule {
  /** 0–2 phương án thay thế nhau; có dữ liệu của cả 2 thì đạt 1 trong 2 là đạt. */
  proOptions: ProOptionRule[];
  minPoliticalItemId: number | null;
  /** Nhóm 1: có ít nhất 1 mục (rỗng = tắt). */
  certAnyItemIds: number[];
  /** Nhóm 2: có đủ mọi mục (rỗng = tắt). */
  certAllItemIds: number[];
  requireLowerExperience: boolean;
  minLowerYears: number;
}

/** Nguồn tiêu chí dạng danh mục: `usable=false` khi chưa đặt hoặc đã hỏng (chức năng/trường bị xóa, đổi kiểu). */
export interface CatalogSourceState {
  usable: boolean;
  /** mục danh mục → bậc */
  ranks: ReadonlyMap<number, number>;
}

export interface ExperienceSourceState {
  usable: boolean;
  excludedTypeItemIds: ReadonlySet<number>;
}

export interface PositionInfo { name: string; rankLevel: number | null }

/** Một dòng Quá trình công tác đã lấy giá trị theo ánh xạ nguồn. */
export interface ExperienceRow {
  positionId: number | null;
  from: string | null;
  to: string | null;
  typeItemId: number | null;
}

/** Một văn bằng: trình độ và chuyên ngành lấy từ CÙNG một bản ghi của chức năng nguồn. */
export interface ProRecord {
  levelItemId: number | null;
  majorItemId: number | null;
}

export interface CandidateFacts {
  proRecords: ProRecord[];
  politicalItemIds: number[];
  certItemIds: number[];
  currentPositionId: number | null;
  experienceRows: ExperienceRow[];
}

export interface ReviewRules {
  /** Cấp của chức vụ được rà soát. */
  rankLevel: number;
  today: string;
  /** null = chưa khai báo tiêu chuẩn. */
  standard: StandardRule | null;
  pro: CatalogSourceState;
  /** Nguồn chuyên ngành dùng được (có trường Danh mục "Chuyên ngành"); không ảnh hưởng PA không chọn chuyên ngành. */
  major: { usable: boolean };
  political: CatalogSourceState;
  cert: CatalogSourceState;
  experience: ExperienceSourceState;
  itemNames: ReadonlyMap<number, string>;
  positions: ReadonlyMap<number, PositionInfo>;
}

export interface CandidateVerdict {
  overall: OverallStatus;
  criteria: CriterionResult[];
  pendingRows: number;
  invalidRows: number;
}

export const CRITERION_LABELS: Record<CriterionKey, string> = {
  PRO: 'Trình độ chuyên môn',
  POLITICAL: 'Lý luận chính trị',
  MGMT_CERT: 'Chứng chỉ quản lý',
  EXPERIENCE: 'Kinh nghiệm cấp liền kề',
};

const DAY_MS = 86_400_000;
const DAYS_PER_YEAR = 365.25;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const SOURCE_MISSING = 'Chưa cấu hình nguồn dữ liệu';

const result = (key: CriterionKey, label: string, status: CriterionStatus, reason: string | null = null, warnings: string[] = []): CriterionResult =>
  ({ key, label, status, reason, warnings });

/** Số ngày kể từ epoch của ngày YYYY-MM-DD hợp lệ (đúng lịch), ngược lại null. */
export function dayNumber(value: string | null): number | null {
  const m = value === null ? null : DATE_PATTERN.exec(value);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return ms / DAY_MS;
}

/** Tổng số ngày của các khoảng [bắt đầu, kết thúc] (gồm cả hai đầu) sau khi gộp chồng lấn và liền kề. */
export function mergedDays(intervals: [number, number][]): number {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let total = 0;
  let current: [number, number] | null = null;
  for (const [start, end] of sorted) {
    if (current !== null && start <= current[1] + 1) current[1] = Math.max(current[1], end);
    else {
      if (current !== null) total += current[1] - current[0] + 1;
      current = [start, end];
    }
  }
  return current === null ? total : total + current[1] - current[0] + 1;
}

const nameOf = (names: ReadonlyMap<number, string>, id: number): string => names.get(id) ?? `#${id}`;
const decimal = (n: number | string): string => String(n).replace('.', ',');
const oneDecimal = (n: number): string => decimal(n.toFixed(1));

function evaluateLevel(key: 'POLITICAL', label: string, minItemId: number | null, source: CatalogSourceState, held: number[], names: ReadonlyMap<number, string>): CriterionResult {
  if (minItemId === null) return result(key, label, 'NOT_REQUIRED');
  if (!source.usable) return result(key, label, 'NO_DATA', SOURCE_MISSING);
  const minRank = source.ranks.get(minItemId);
  if (minRank === undefined) return result(key, label, 'NO_DATA', `Mục tối thiểu của ${label} chưa được xếp bậc`);
  let best: { id: number; rank: number } | null = null;
  for (const id of held) {
    const rank = source.ranks.get(id);
    if (rank !== undefined && (best === null || rank > best.rank)) best = { id, rank };
  }
  if (best === null) return result(key, label, 'NO_DATA', `Chưa có dữ liệu ${label}`);
  if (best.rank >= minRank) return result(key, label, 'PASS');
  return result(key, label, 'FAIL', `${label}: ${nameOf(names, best.id)}, yêu cầu tối thiểu ${nameOf(names, minItemId)}`);
}

interface OptionOutcome { status: 'PASS' | 'FAIL' | 'NO_DATA'; reason: string | null }

const MAX_LISTED_DEGREES = 5;
const NO_MAJOR_CATALOG = 'Chưa có danh mục Chuyên ngành';

interface RankedDegree { levelItemId: number; rank: number; majorItemId: number | null }

const degreeText = (d: RankedDegree, names: ReadonlyMap<number, string>): string =>
  `${nameOf(names, d.levelItemId)} – ${d.majorItemId === null ? 'chưa nhập chuyên ngành' : nameOf(names, d.majorItemId)}`;

function failReason(option: ProOptionRule, degrees: RankedDegree[], names: ReadonlyMap<number, string>): string {
  const minName = nameOf(names, option.minItemId);
  if (option.majorItemIds.length === 0) {
    const best = degrees.reduce((a, b) => (b.rank > a.rank ? b : a));
    return `${CRITERION_LABELS.PRO}: ${nameOf(names, best.levelItemId)}, yêu cầu tối thiểu ${minName}`;
  }
  const majors = option.majorItemIds.map((id) => nameOf(names, id)).join(', ');
  const listed = degrees.slice(0, MAX_LISTED_DEGREES).map((d) => degreeText(d, names)).join(', ');
  return `Chưa có bằng từ ${minName} trở lên thuộc chuyên ngành ${majors}; đang có: ${listed}${degrees.length > MAX_LISTED_DEGREES ? ', …' : ''}`;
}

/** Kết quả của 1 phương án (PLAN-QUY-HOACH 11.4); trình độ và chuyên ngành phải đúng trên cùng 1 văn bằng. */
function evaluateProOption(option: ProOptionRule, facts: CandidateFacts, rules: ReviewRules): OptionOutcome {
  const noData = (reason: string): OptionOutcome => ({ status: 'NO_DATA', reason });
  const label = CRITERION_LABELS.PRO;
  if (!rules.pro.usable) return noData(SOURCE_MISSING);
  const minRank = rules.pro.ranks.get(option.minItemId);
  if (minRank === undefined) return noData(`Mục tối thiểu của ${label} chưa được xếp bậc`);
  const needMajor = option.majorItemIds.length > 0;
  if (needMajor && !rules.major.usable) return noData(NO_MAJOR_CATALOG);
  const degrees: RankedDegree[] = [];
  for (const record of facts.proRecords) {
    const rank = record.levelItemId === null ? undefined : rules.pro.ranks.get(record.levelItemId);
    if (record.levelItemId !== null && rank !== undefined) degrees.push({ levelItemId: record.levelItemId, rank, majorItemId: record.majorItemId });
  }
  const meets = (d: RankedDegree): boolean => d.rank >= minRank && (!needMajor || (d.majorItemId !== null && option.majorItemIds.includes(d.majorItemId)));
  if (degrees.some(meets)) return { status: 'PASS', reason: null };
  if (degrees.length === 0) return noData(`Chưa có dữ liệu ${label}`);
  const unknownMajor = needMajor ? degrees.filter((d) => d.rank >= minRank && d.majorItemId === null).sort((a, b) => b.rank - a.rank)[0] : undefined;
  if (unknownMajor) return noData(`${nameOf(rules.itemNames, unknownMajor.levelItemId)} chưa nhập chuyên ngành`);
  return { status: 'FAIL', reason: failReason(option, degrees, rules.itemNames) };
}

/** Ghép lý do của các phương án: bỏ câu trùng; còn ≥ 2 câu khác nhau thì gắn "PA1:", "PA2:". */
function joinOptionReasons(outcomes: { slot: number; reason: string | null }[]): string | null {
  const distinct = outcomes.filter((o, i) => o.reason !== null && outcomes.findIndex((p) => p.reason === o.reason) === i);
  if (distinct.length === 0) return null;
  return distinct.map((o) => (distinct.length > 1 ? `PA${o.slot}: ${o.reason}` : o.reason)).join('; ');
}

/** Tiêu chí Trình độ chuyên môn: 0 PA → không yêu cầu; 1 PA → kết quả PA đó; 2 PA → có PA đạt thì đạt, rồi có PA trượt thì trượt (CS3-Q1). */
function evaluatePro(standard: StandardRule, facts: CandidateFacts, rules: ReviewRules): CriterionResult {
  const label = CRITERION_LABELS.PRO;
  const outcomes = standard.proOptions.map((option, i) => ({ slot: i + 1, ...evaluateProOption(option, facts, rules) }));
  if (outcomes.length === 0) return result('PRO', label, 'NOT_REQUIRED');
  if (outcomes.length === 1) return result('PRO', label, outcomes[0].status, outcomes[0].reason);
  if (outcomes.some((o) => o.status === 'PASS')) return result('PRO', label, 'PASS');
  const failed = outcomes.filter((o) => o.status === 'FAIL');
  if (failed.length > 0) {
    const warnings = outcomes.filter((o) => o.status === 'NO_DATA').map((o) => `PA${o.slot}: ${o.reason}`);
    return result('PRO', label, 'FAIL', joinOptionReasons(failed), warnings);
  }
  return result('PRO', label, 'NO_DATA', joinOptionReasons(outcomes));
}

/** Đạt khi (nhóm 1 tắt hoặc có ≥ 1 mục) VÀ (nhóm 2 tắt hoặc có đủ mọi mục); lý do của các nhóm trượt được ghép lại. */
function evaluateCert(standard: StandardRule, source: CatalogSourceState, held: number[], names: ReadonlyMap<number, string>): CriterionResult {
  const label = CRITERION_LABELS.MGMT_CERT;
  const { certAnyItemIds: any, certAllItemIds: all } = standard;
  if (any.length === 0 && all.length === 0) return result('MGMT_CERT', label, 'NOT_REQUIRED');
  if (!source.usable) return result('MGMT_CERT', label, 'NO_DATA', SOURCE_MISSING);
  if (held.length === 0) return result('MGMT_CERT', label, 'NO_DATA', `Chưa có dữ liệu ${label}`);
  const list = (ids: number[]): string => ids.map((id) => nameOf(names, id)).join(', ');
  const failures: string[] = [];
  if (any.length > 0 && !any.some((id) => held.includes(id))) failures.push(`1 trong các chứng chỉ: ${list(any)}`);
  const missingAll = all.filter((id) => !held.includes(id));
  if (missingAll.length > 0) failures.push(`chứng chỉ bắt buộc: ${list(missingAll)}`);
  if (failures.length === 0) return result('MGMT_CERT', label, 'PASS');
  const reasons = failures.map((f, i) => `${i === 0 ? 'Thiếu' : 'thiếu'} ${f}`).join('; ');
  return result('MGMT_CERT', label, 'FAIL', `${reasons}; đang có: ${list([...new Set(held)])}`);
}

interface ExperienceScan {
  intervals: [number, number][];
  pending: number;
  invalid: number;
  currentDated: boolean;
}

function scanExperience(rows: ExperienceRow[], lowerRank: number, rules: ReviewRules, currentPositionId: number | null): ExperienceScan {
  const scan: ExperienceScan = { intervals: [], pending: 0, invalid: 0, currentDated: false };
  const todayNumber = dayNumber(rules.today) as number;
  for (const row of rows) {
    if (row.typeItemId !== null && rules.experience.excludedTypeItemIds.has(row.typeItemId)) continue;
    if (row.positionId === null) { scan.pending += 1; continue; }
    const rank = rules.positions.get(row.positionId)?.rankLevel ?? null;
    if (rank === null || rank < lowerRank) continue;
    const from = dayNumber(row.from);
    const rawTo = row.to === null || row.to === '' ? todayNumber : dayNumber(row.to);
    if (from === null || rawTo === null || rawTo < from || from > todayNumber) { scan.invalid += 1; continue; }
    scan.intervals.push([from, Math.min(rawTo, todayNumber)]);
    if (currentPositionId !== null && row.positionId === currentPositionId && (row.to === null || row.to === '')) scan.currentDated = true;
  }
  return scan;
}

function problemText(scan: ExperienceScan): string {
  const parts: string[] = [];
  if (scan.pending > 0) parts.push(`${scan.pending} dòng Quá trình công tác chưa chọn chức vụ`);
  if (scan.invalid > 0) parts.push(`${scan.invalid} dòng Quá trình công tác sai ngày`);
  return parts.join('; ');
}

/** Cấp lớn nhất nhỏ hơn `rankLevel` trong các chức vụ có cấp ("Không"/chức vụ không cấp bị bỏ); null nếu không có. */
export function lowerAdjacentRank(positions: ReadonlyMap<number, PositionInfo>, rankLevel: number): number | null {
  let best: number | null = null;
  for (const { rankLevel: r } of positions.values()) {
    if (r !== null && r < rankLevel && (best === null || r > best)) best = r;
  }
  return best;
}

function evaluateExperience(standard: StandardRule, facts: CandidateFacts, rules: ReviewRules): { criterion: CriterionResult; pending: number; invalid: number } {
  const label = CRITERION_LABELS.EXPERIENCE;
  const none = (c: CriterionResult) => ({ criterion: c, pending: 0, invalid: 0 });
  if (!standard.requireLowerExperience) return none(result('EXPERIENCE', label, 'NOT_REQUIRED'));
  const lowerRank = lowerAdjacentRank(rules.positions, rules.rankLevel);
  if (lowerRank === null) return none(result('EXPERIENCE', label, 'NOT_REQUIRED'));
  if (!rules.experience.usable) return none(result('EXPERIENCE', label, 'NO_DATA', 'Chưa cấu hình nguồn kinh nghiệm'));

  const scan = scanExperience(facts.experienceRows, lowerRank, rules, facts.currentPositionId);
  const currentRank = facts.currentPositionId === null ? null : rules.positions.get(facts.currentPositionId)?.rankLevel ?? null;
  const currentHeld = currentRank !== null && currentRank >= lowerRank;
  const years = mergedDays(scan.intervals) / DAYS_PER_YEAR;
  const required = standard.minLowerYears;
  const passed = required === 0 ? scan.intervals.length > 0 || currentHeld : years >= required;
  const problems = problemText(scan);
  const base = { pending: scan.pending, invalid: scan.invalid };

  if (passed) return { criterion: result('EXPERIENCE', label, 'PASS', null, problems ? [problems] : []), ...base };
  if (problems) return { criterion: result('EXPERIENCE', label, 'NO_DATA', problems), ...base };
  if (currentHeld && !scan.currentDated) {
    const name = rules.positions.get(facts.currentPositionId as number)?.name ?? '';
    return { criterion: result('EXPERIENCE', label, 'NO_DATA', `Đang giữ ${name} nhưng chưa có ngày bổ nhiệm`), ...base };
  }
  const reason = scan.intervals.length === 0
    ? `Chưa giữ chức vụ cấp ≥ ${lowerRank}`
    : `Đã giữ cấp ≥ ${lowerRank} tổng ${oneDecimal(years)} năm, yêu cầu ${decimal(required)} năm`;
  return { criterion: result('EXPERIENCE', label, 'FAIL', reason), ...base };
}

const overallOf = (criteria: CriterionResult[]): OverallStatus => {
  if (criteria.some((c) => c.status === 'FAIL')) return 'NOT_QUALIFIED';
  if (criteria.some((c) => c.status === 'NO_DATA')) return 'INSUFFICIENT_DATA';
  return 'QUALIFIED';
};

/** Đánh giá 4 tiêu chí cho một ứng viên rồi kết luận. Chưa có tiêu chuẩn → mọi tiêu chí NOT_REQUIRED. */
export function evaluateCandidate(facts: CandidateFacts, rules: ReviewRules): CandidateVerdict {
  const { standard } = rules;
  if (standard === null) {
    const criteria = (['PRO', 'POLITICAL', 'MGMT_CERT', 'EXPERIENCE'] as const).map((key) => result(key, CRITERION_LABELS[key], 'NOT_REQUIRED'));
    return { overall: 'QUALIFIED', criteria, pendingRows: 0, invalidRows: 0 };
  }
  const experience = evaluateExperience(standard, facts, rules);
  const criteria = [
    evaluatePro(standard, facts, rules),
    evaluateLevel('POLITICAL', CRITERION_LABELS.POLITICAL, standard.minPoliticalItemId, rules.political, facts.politicalItemIds, rules.itemNames),
    evaluateCert(standard, rules.cert, facts.certItemIds, rules.itemNames),
    experience.criterion,
  ];
  return { overall: overallOf(criteria), criteria, pendingRows: experience.pending, invalidRows: experience.invalid };
}
