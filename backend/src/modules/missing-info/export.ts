import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { todayVN } from '../../lib/age';
import { addTableSheet, CellValue, createWorkbook, workbookToBuffer } from '../../lib/excel';
import type { DbRow } from '../../lib/soft-delete';
import { fullLabel, loadMissingFields, MissingFieldDef } from './fields';
import { listAllMissingInfo, MissingInfoQuery, resolveFields } from './service';

/** Tối đa số dòng xuất, như xuất danh sách nhân sự. */
export const MISSING_EXPORT_MAX_ROWS = 5000;

export const missingInfoExportName = (today = todayVN()): string => `ra-soat-thong-tin-thieu-${today.replace(/-/g, '')}.xlsx`;

const STATUS_LABEL: Record<string, string> = { WORKING: 'Đang làm việc', LEFT: 'Đã nghỉ việc' };
const MISSING_MARK = 'Thiếu';

async function nameOf(table: 'units' | 'departments' | 'lookup_items', id: number | undefined): Promise<string | null> {
  if (id === undefined) return null;
  const { rows } = await sql<DbRow>`SELECT name FROM ${sql.table(table)} WHERE id = ${id}`.execute(getDb());
  return rows[0]?.name ?? `#${id}`;
}

async function conditionRows(query: MissingInfoQuery, labels: string[], actorName: string): Promise<CellValue[][]> {
  const filters: [string, CellValue][] = [
    ['Đơn vị', await nameOf('units', query.unitId)],
    ['Khoa/phòng', await nameOf('departments', query.departmentId)],
    ['Loại nhân viên', await nameOf('lookup_items', query.employeeTypeId)],
    ['Gồm cả người đã nghỉ việc', query.includeLeft ? 'Có' : 'Không'],
    ['Từ khóa', query.q || null],
  ];
  return [
    ['Trường đã chọn', labels.join('; ')],
    ...filters.filter(([, value]) => value !== null),
    ['Người xuất', actorName],
    ['Thời điểm', new Date().toISOString()],
  ];
}

/** Xuất `.xlsx` (DT-US1): sheet "Danh sách" và sheet "Điều kiện". */
export async function buildMissingInfoExport(query: MissingInfoQuery, actorName: string): Promise<Buffer> {
  const loaded = await loadMissingFields();
  const defs = resolveFields(query.fields, loaded);
  const people = await listAllMissingInfo(query, defs, MISSING_EXPORT_MAX_ROWS);
  const functionNames = new Map(loaded.catalog.functions.map((f) => [f.functionId, f.name]));
  const labelOf = (def: MissingFieldDef): string => fullLabel(def, functionNames);
  const labels = defs.map(labelOf);

  const workbook = createWorkbook();
  const headers = ['STT', 'Mã CBVC', 'Họ tên', 'Đơn vị', 'Khoa/phòng', 'Trạng thái', 'Số trường thiếu', 'Các trường thiếu', ...labels];
  const rows = people.map((p, i): CellValue[] => {
    const missing = new Set(p.missing);
    const missingLabels = defs.filter((d) => missing.has(d.key)).map(labelOf);
    return [
      i + 1, p.staffCode, p.fullName, p.unit.name, p.department.name, STATUS_LABEL[p.status] ?? p.status,
      p.missingCount, missingLabels.join('; '), ...defs.map((d) => (missing.has(d.key) ? MISSING_MARK : null)),
    ];
  });
  addTableSheet(workbook, 'Danh sách', headers, rows);
  addTableSheet(workbook, 'Điều kiện', ['Mục', 'Giá trị'], await conditionRows(query, labels, actorName));
  return workbookToBuffer(workbook);
}
