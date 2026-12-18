import { z } from 'zod';
import { getDb } from '../../db/connection';
import { conflict } from '../../lib/errors';
import type { Tx } from '../../lib/soft-delete';
import { COLUMNS, PARENT_CHECKS, ROWS, type BnvRowDef } from './bnv-0208b';
import { CONFIG_INCOMPLETE_MESSAGE, configGaps, type ReportConfigData } from './constants';
import { loadFacts, reportYearSchema, type Fact } from './facts';

type Db = Tx | ReturnType<typeof getDb>;

export const bnvQuerySchema = reportYearSchema.extend({ draft: z.enum(['0', '1']).optional() });
export type BnvQuery = z.infer<typeof bnvQuerySchema>;

export interface BnvRowResult {
  code: string;
  label: string;
  indent: number;
  /** Dòng kinh phí (triệu đồng, 3 chữ số thập phân) — khác với dòng đếm lượt. */
  isCost: boolean;
  /** 12 ô theo `columns`; dòng tiêu đề nhóm không có số (null). */
  cells: (number | null)[];
}

export type BalanceRule = 'LEADERSHIP_RANKS' | 'AGE_GROUPS' | 'PARENT_CHILDREN';

/** Một phép kiểm cân đối; `ok` = hai vế bằng nhau (sai số kinh phí < 0,001 triệu đồng). */
export interface BalanceItem {
  rule: BalanceRule;
  code: string;
  label: string;
  expected: number;
  actual: number;
  ok: boolean;
}

export interface BnvResult {
  year: number;
  /** `OK` = đủ dữ liệu, xuất chính thức được; `INCOMPLETE` = còn lượt thiếu (chỉ xuất bản nháp). */
  status: 'OK' | 'INCOMPLETE';
  blockingCount: number;
  /** Cấu hình báo cáo chưa đủ (thiếu loại nhân viên Viên chức hoặc dân tộc đa số): biểu có thể sai nên chặn xuất chính thức. */
  configIncomplete: boolean;
  configReasons: string[];
  columns: { code: string; label: string }[];
  rows: BnvRowResult[];
  balance: BalanceItem[];
  balanced: boolean;
}

const TOLERANCE = 0.001;
const COST_MEASURE: Record<string, (f: Fact) => number> = {
  costNsnn: (f) => f.costNsnn,
  costOther: (f) => f.costOther,
  costTotal: (f) => f.costNsnn + f.costOther,
};

/** Đồng → triệu đồng, làm tròn 3 chữ số thập phân (GA3). */
const toMillions = (dong: number): number => Math.round(dong / 1000) / 1000;

const emptyCells = (): number[] => COLUMNS.map(() => 0);

/** Cộng từng lượt vào các dòng/cột nó thuộc về; mỗi lượt được đếm tối đa một lần trong mỗi dòng, mỗi cột. */
function accumulate(facts: readonly Fact[]): Map<string, number[]> {
  const sums = new Map<string, number[]>(ROWS.map((r) => [r.key, emptyCells()]));
  const measured = ROWS.filter((r) => r.where !== undefined);
  for (const fact of facts) {
    for (const row of measured) {
      if (!row.where!(fact)) continue;
      const value = row.measure === 'count' ? 1 : COST_MEASURE[row.measure](fact);
      const cells = sums.get(row.key)!;
      COLUMNS.forEach((col, i) => { if (col.where(fact)) cells[i] += value; });
    }
  }
  return sums;
}

function cellsOf(row: BnvRowDef, sums: Map<string, number[]>): (number | null)[] {
  if (row.measure === 'none') return COLUMNS.map(() => null);
  if (row.measure === 'sum') {
    return COLUMNS.map((_, i) => row.sumOf!.reduce((total, key) => total + sums.get(key)![i], 0));
  }
  const raw = sums.get(row.key)!;
  return row.measure === 'count' ? raw : raw.map(toMillions);
}

function balanceItems(rows: BnvRowResult[]): BalanceItem[] {
  const byKey = new Map(ROWS.map((def, i) => [def.key, rows[i]]));
  const items: BalanceItem[] = [];
  const add = (rule: BalanceRule, row: BnvRowResult, expected: number, actual: number): void => {
    items.push({ rule, code: row.code, label: row.label, expected, actual, ok: Math.abs(expected - actual) < TOLERANCE });
  };
  const sumRange = (cells: (number | null)[], from: number, to: number): number => cells.slice(from, to).reduce<number>((s, c) => s + (c ?? 0), 0);
  ROWS.forEach((def, i) => {
    if (def.measure !== 'count' && def.measure !== 'sum') return;
    const cells = rows[i].cells as number[];
    add('LEADERSHIP_RANKS', rows[i], cells[0], sumRange(cells, 1, 7));
    add('AGE_GROUPS', rows[i], cells[0], sumRange(cells, 7, 12));
  });
  for (const { parent, children } of PARENT_CHECKS) {
    const parentRow = byKey.get(parent)!;
    add('PARENT_CHILDREN', parentRow, parentRow.cells[0] as number, children.reduce((s, key) => s + (byKey.get(key)!.cells[0] as number), 0));
  }
  return items;
}

/** Tính biểu BNV từ tập lượt (hàm thuần: chỉ lượt của viên chức vào biểu; lượt thiếu dữ liệu vẫn được tính vào ô nào đủ điều kiện). */
export function buildBnv(year: number, facts: readonly Fact[], config?: Pick<ReportConfigData, 'civilServantTypeIds' | 'majorityEthnicityIds'>): BnvResult {
  const sums = accumulate(facts);
  const rows: BnvRowResult[] = ROWS.map((def) => ({ code: def.code, label: def.label, indent: def.indent, isCost: def.measure.startsWith('cost'), cells: cellsOf(def, sums) }));
  const blockingCount = facts.filter((f) => f.reasons.length > 0).length;
  const balance = balanceItems(rows);
  const configReasons = config ? configGaps(config) : [];
  const configIncomplete = configReasons.length > 0;
  return {
    year, status: blockingCount === 0 && !configIncomplete ? 'OK' : 'INCOMPLETE', blockingCount, configIncomplete, configReasons,
    columns: COLUMNS.map((c) => ({ code: c.code, label: c.label })),
    rows, balance, balanced: balance.every((b) => b.ok),
  };
}

/** `GET /api/training-reports/bnv`: biểu 0208b của năm; xem trước luôn có số, `blockingCount` là số lượt còn thiếu (đọc hồ sơ nhân sự hiện tại). */
export async function bnvReport(year: number, db: Db = getDb()): Promise<BnvResult> {
  const { facts, config } = await loadFacts(year, db);
  return buildBnv(year, facts, config);
}

/** `draft=1` chỉ có nghĩa khi biểu chưa đủ (thiếu dữ liệu hoặc cấu hình); đủ cả hai thì bỏ qua và xuất chính thức. */
export const effectiveDraft = (result: BnvResult, draft: boolean): boolean => draft && result.status === 'INCOMPLETE';

/** Xuất chính thức chỉ khi đủ dữ liệu và đủ cấu hình (Q2); bản nháp (`draft=1`) luôn xuất được. */
export function assertExportable(result: BnvResult, draft: boolean): void {
  if (result.status === 'INCOMPLETE' && !draft) {
    if (result.configIncomplete) throw conflict(CONFIG_INCOMPLETE_MESSAGE, { configReasons: result.configReasons, blockingCount: result.blockingCount }, 'TRAINING_REPORT_INCOMPLETE');
    throw conflict(`Còn ${result.blockingCount} lượt thiếu thông tin — xem Kiểm tra dữ liệu`, { blockingCount: result.blockingCount }, 'TRAINING_REPORT_INCOMPLETE');
  }
}
