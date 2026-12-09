import type ExcelJS from 'exceljs';
import { safeCell, workbookToBuffer } from '../../lib/excel';
import type { RawCell } from './cells';
import { ImportColumn } from './columns';
import { buildTemplateWorkbook, DATE_FORMAT } from './template';
import type { RowIssue, StoredResult } from './types';
import type { SheetRow } from './xlsx-reader';
import { ERRORS_COLUMN_KEY } from './xlsx-reader';

export const ERRORS_COLUMN_LABEL = 'Lỗi';
const HEADER_ROWS = 2;
const ERROR_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } };
const RED_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFC00000' } },
  bottom: { style: 'thin', color: { argb: 'FFC00000' } },
  left: { style: 'thin', color: { argb: 'FFC00000' } },
  right: { style: 'thin', color: { argb: 'FFC00000' } },
};

export interface ErrorFileInput {
  target: 'employees' | 'function' | 'catalog' | 'training';
  functionCode?: string;
  catalogCode?: string;
  trainingType?: string;
  /** Băm định nghĩa của bộ xử lý (lớp đào tạo) để tệp lỗi tải lên lại được. */
  definitionHash?: string;
  columns: ImportColumn[];
  maxRows: number;
  rows: SheetRow[];
  result: StoredResult;
  duplicatePolicy: 'SKIP' | 'ALLOW';
  /** Phiên đã hoàn tác: các dòng không lỗi ghi "Chưa nhập — đã khôi phục". */
  rolledBack: boolean;
}

/** Giá trị ô để ghi lại: chuỗi qua `safeCell` (chống chèn công thức), ngày thành Date, công thức lấy kết quả. */
function toCellValue(raw: RawCell | undefined): ExcelJS.CellValue {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'object') {
    if (raw.type === 'date') return new Date(raw.iso);
    if (raw.type === 'formula') return toCellValue(raw.result);
    return `#${raw.error}`;
  }
  return typeof raw === 'string' ? safeCell(raw) : raw;
}

const describeIssue = (issue: RowIssue): string => `Cột ${issue.column} (${issue.label}): ${issue.message}`;

function groupByRow(errors: RowIssue[]): Map<number, string[]> {
  const byRow = new Map<number, string[]>();
  for (const issue of errors) byRow.set(issue.row, [...(byRow.get(issue.row) ?? []), describeIssue(issue)]);
  return byRow;
}

/** Tệp lỗi: biểu mẫu hiện hành + mọi dòng của tệp gốc (đúng số hàng) + cột "Lỗi" cuối. Tải lên lại được (cột "Lỗi" bị bỏ qua). */
export async function buildErrorFile(input: ErrorFileInput): Promise<Buffer> {
  const { workbook, dataSheet } = buildTemplateWorkbook({
    target: input.target, functionCode: input.functionCode, catalogCode: input.catalogCode,
    trainingType: input.trainingType, definitionHash: input.definitionHash, columns: input.columns, maxRows: input.maxRows,
  });
  const errorColumn = input.columns.length + 1;
  dataSheet.getCell(1, errorColumn).value = ERRORS_COLUMN_LABEL;
  dataSheet.getCell(1, errorColumn).font = { bold: true };
  const keyCell = dataSheet.getCell(2, errorColumn);
  keyCell.value = ERRORS_COLUMN_KEY;
  keyCell.font = { italic: true, color: { argb: 'FF808080' } };
  dataSheet.getColumn(errorColumn).width = 60;

  const issues = groupByRow(input.result.errors);
  const duplicates = new Set(input.result.duplicateRows);
  const commitError = input.result.commitError;
  // Tệp gốc không có hàng mã kỹ thuật (dữ liệu từ hàng 2) thì lệch 1 hàng so với bố cục biểu mẫu.
  const shift = input.result.hasTechnicalRow ? 0 : 1;

  for (const row of input.rows) {
    const excelRow = Math.max(row.rowNumber + shift, HEADER_ROWS + 1);
    const messages = [...(issues.get(row.rowNumber) ?? [])];
    if (commitError?.row === row.rowNumber) messages.push(`Lỗi khi ghi: ${commitError.message}`);
    const isError = messages.length > 0;
    if (!isError && input.rolledBack) messages.push('Chưa nhập — đã khôi phục');
    else if (!isError && duplicates.has(row.rowNumber)) {
      const reason = input.result.duplicateReasons?.[String(row.rowNumber)];
      messages.push(reason ? `Trùng — bỏ qua (${reason})` : input.duplicatePolicy === 'SKIP' ? 'Trùng — bỏ qua' : 'Trùng — vẫn nhập');
    }

    const target = dataSheet.getRow(excelRow);
    input.columns.forEach((column, i) => {
      const cell = target.getCell(i + 1);
      cell.value = toCellValue(row.cells[column.key]);
      if (column.kind === 'date') cell.numFmt = DATE_FORMAT;
      else if (column.textFormat) cell.numFmt = '@';
    });
    const messageCell = target.getCell(errorColumn);
    messageCell.value = messages.length > 0 ? safeCell(messages.join('; ')) : null;
    if (isError) {
      for (let c = 1; c <= errorColumn; c += 1) target.getCell(c).fill = ERROR_FILL;
      messageCell.border = RED_BORDER;
    }
  }
  return workbookToBuffer(workbook);
}
