import { z } from 'zod';
import { getDb } from '../../db/connection';
import { normalize } from '../../lib/normalize';
import type { Tx } from '../../lib/soft-delete';
import { loadFacts, reportYearSchema, type Fact } from './facts';

type Db = Tx | ReturnType<typeof getDb>;

export const classesQuerySchema = reportYearSchema.extend({
  typeItemId: z.coerce.number().int('Loại hình không hợp lệ').positive('Loại hình không hợp lệ').optional(),
  q: z.string().trim().optional(),
});
export type ClassesQuery = z.infer<typeof classesQuerySchema>;

/** Một dòng thống kê: một lớp (khóa = tên lớp chuẩn hóa + ngày bắt đầu, không gồm loại hình — như sheet THONG KE). */
export interface ClassRow {
  className: string;
  typeName: string;
  startDate: string;
  endDate: string | null;
  schoolName: string | null;
  /** Lượt giữ chức vụ lãnh đạo, quản lý (kể cả người lao động có chức vụ). */
  vcql: number;
  /** Lượt không quản lý, thuộc quy hoạch còn hiệu lực — người đã tính ở `vcql` không tính lại (quyết định 10.5). */
  vcqh: number;
  /** Lượt viên chức không quản lý, không thuộc quy hoạch. */
  vc: number;
  /** Lượt không phải viên chức (kể cả người có chức vụ/quy hoạch, nên có thể trùng với `vcql`/`vcqh`). */
  nld: number;
  /** vcql + vcqh + vc + nld (công thức của Excel). */
  total: number;
  /** Số lượt học thực của lớp (mỗi lượt một lần, không cộng trùng). */
  turns: number;
  /** Tổng kinh phí NSNN (đồng) của lượt viên chức. */
  costVc: number;
}

export interface ClassesResult {
  year: number;
  rows: ClassRow[];
  totals: Omit<ClassRow, 'className' | 'typeName' | 'startDate' | 'endDate' | 'schoolName'>;
}

const classKey = (f: Fact): string => `${f.className.trim().replace(/\s+/g, ' ').toLowerCase()}|${f.startDate}`;

function newRow(f: Fact): ClassRow {
  return {
    className: f.className.trim().replace(/\s+/g, ' '), typeName: f.typeName, startDate: f.startDate, endDate: f.endDate,
    schoolName: f.schoolName, vcql: 0, vcqh: 0, vc: 0, nld: 0, total: 0, turns: 0, costVc: 0,
  };
}

function addFact(row: ClassRow, f: Fact): void {
  row.turns += 1;
  if (f.isManager) row.vcql += 1;
  else if (f.planned) row.vcqh += 1;
  else if (f.isCivilServant) row.vc += 1;
  if (!f.isCivilServant) row.nld += 1;
  else row.costVc += f.costNsnn;
  row.endDate ??= f.endDate;
  row.schoolName ??= f.schoolName;
  row.total = row.vcql + row.vcqh + row.vc + row.nld;
}

/** `GET /api/training-reports/classes`: thống kê số người theo từng lớp trong năm (đọc hồ sơ nhân sự hiện tại). */
export async function classStatistics(query: ClassesQuery, db: Db = getDb()): Promise<ClassesResult> {
  const keyword = query.q ? normalize(query.q) : '';
  const { facts } = await loadFacts(query.year, db);
  const rows = new Map<string, ClassRow>();
  for (const f of facts) {
    if (query.typeItemId !== undefined && f.typeItemId !== query.typeItemId) continue;
    if (keyword && !normalize(f.className).includes(keyword)) continue;
    const key = classKey(f);
    const row = rows.get(key) ?? newRow(f);
    rows.set(key, row);
    addFact(row, f);
  }
  const list = [...rows.values()];
  const sum = (pick: (r: ClassRow) => number): number => list.reduce((s, r) => s + pick(r), 0);
  return {
    year: query.year, rows: list,
    totals: {
      vcql: sum((r) => r.vcql), vcqh: sum((r) => r.vcqh), vc: sum((r) => r.vc), nld: sum((r) => r.nld),
      total: sum((r) => r.total), turns: sum((r) => r.turns), costVc: sum((r) => r.costVc),
    },
  };
}
