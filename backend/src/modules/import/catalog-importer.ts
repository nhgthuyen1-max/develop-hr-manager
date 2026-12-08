import { getDb } from '../../db/connection';
import { audit } from '../../lib/audit';
import { AppError, badRequest } from '../../lib/errors';
import type { ImportCounts, ImportWriteContext } from '../../lib/import-safety';
import { normalize } from '../../lib/normalize';
import { untyped } from '../../lib/untyped-db';
import { convertText } from './cells';
import type { CellResult } from './cells';
import { definitionHash } from './columns';
import { CATALOG_COLUMNS, CATALOG_NAME_KEY, requireCatalogById } from './columns-catalog';
import { columnLetter, rawToText } from './row-utils';
import type {
  BeforeRowHook, ImportActorInfo, PreviewRow, RowIssue, TargetHandler, ValidateInput, Validation,
} from './types';
import { CATALOG_CODE_KEY } from './xlsx-reader';
import type { SheetColumn } from './xlsx-reader';

const PREVIEW_ROWS = 20;
const SORT_STEP = 10;
const INSERT_CHUNK = 500;

interface PlannedItem {
  rowNumber: number;
  code: string;
  name: string;
}

/** Mã trong DB (chưa lọc xóa) theo dạng so khớp không phân biệt hoa/thường; giá trị = đã xóa mềm. */
async function loadExistingCodes(type: string): Promise<Map<string, boolean>> {
  const rows = await getDb().selectFrom('lookup_items').select(['code', 'deleted_at']).where('type', '=', type).execute();
  return new Map(rows.map((r) => [r.code.toLowerCase(), r.deleted_at !== null]));
}

class CatalogHandler implements TargetHandler {
  readonly mode = 'CREATE' as const;
  readonly metaTarget = 'catalog' as const;
  readonly columns = CATALOG_COLUMNS;
  readonly definitionHash = definitionHash(CATALOG_COLUMNS);

  constructor(readonly catalogCode: string) {}

  checkStructure(columns: SheetColumn[]): void {
    const known = new Set(CATALOG_COLUMNS.map((c) => c.key));
    const present = new Set(columns.map((c) => c.key));
    const unknown = columns.filter((c) => !known.has(c.key));
    if (unknown.length > 0) {
      const names = unknown.map((c) => c.label || c.key).join(', ');
      throw new AppError(400, 'UNKNOWN_COLUMN', `Tệp có cột không thuộc biểu mẫu nhập danh mục (chỉ có Mã và Tên): ${names}`, {
        columns: unknown.map((c) => c.label || c.key),
      });
    }
    const missing = CATALOG_COLUMNS.filter((c) => !present.has(c.key));
    if (missing.length > 0) {
      const names = missing.map((c) => c.label).join(', ');
      throw new AppError(400, 'MISSING_REQUIRED_COLUMN', `Thiếu cột bắt buộc: ${names}`, { columns: missing.map((c) => c.label) });
    }
  }

  async validate(input: ValidateInput): Promise<Validation> {
    const existing = await loadExistingCodes(this.catalogCode);
    const letters = new Map(input.columns.map((c) => [c.key, columnLetter(c.index)]));
    const seenInFile = new Map<string, number>();
    const errors: RowIssue[] = [];
    const planned: PlannedItem[] = [];
    const preview: PreviewRow[] = [];
    const duplicateRowNumbers: number[] = [];
    const duplicateReasons: Record<string, string> = {};
    let errorRows = 0;

    for (const row of input.rows) {
      const issues: RowIssue[] = [];
      const check = (column: (typeof CATALOG_COLUMNS)[number]): string | null => {
        const raw = row.cells[column.key];
        const result: CellResult<string | null> = convertText(raw, { maxLength: column.maxLength });
        const message = !result.ok ? result.error : result.value === null ? `${column.label} là bắt buộc` : null;
        if (message) {
          issues.push({ row: row.rowNumber, column: letters.get(column.key) ?? '', key: column.key, label: column.label, value: rawToText(raw), message });
          return null;
        }
        return (result as { ok: true; value: string }).value;
      };
      const code = check(CATALOG_COLUMNS[0]);
      const name = check(CATALOG_COLUMNS[1]);
      const shown: Record<string, string | null> = { [CATALOG_CODE_KEY]: code, [CATALOG_NAME_KEY]: name };

      if (issues.length > 0 || code === null || name === null) {
        errorRows += 1;
        errors.push(...issues);
        if (preview.length < PREVIEW_ROWS) preview.push({ row: row.rowNumber, status: 'ERROR', values: shown, errors: issues.map((i) => i.message) });
        continue;
      }
      const key = code.toLowerCase();
      let reason: string | null = null;
      if (existing.has(key)) {
        reason = existing.get(key) ? 'Mã đã có (đã xóa — khôi phục từ Thùng rác)' : 'Mã đã có trong danh mục';
      } else if (seenInFile.has(key)) {
        reason = `Mã lặp lại trong tệp (trùng dòng ${seenInFile.get(key)})`;
      } else {
        seenInFile.set(key, row.rowNumber);
      }
      if (reason) {
        duplicateRowNumbers.push(row.rowNumber);
        duplicateReasons[String(row.rowNumber)] = reason;
        if (preview.length < PREVIEW_ROWS) preview.push({ row: row.rowNumber, status: 'DUPLICATE', values: shown, errors: [reason] });
        continue;
      }
      planned.push({ rowNumber: row.rowNumber, code, name });
      if (preview.length < PREVIEW_ROWS) preview.push({ row: row.rowNumber, status: 'OK', values: shown, errors: [] });
    }

    return this.buildValidation(input.rows.length, errorRows, errors, planned, duplicateRowNumbers, duplicateReasons, preview);
  }

  private buildValidation(
    totalRows: number,
    errorRows: number,
    errors: RowIssue[],
    planned: PlannedItem[],
    duplicateRowNumbers: number[],
    duplicateReasons: Record<string, string>,
    preview: PreviewRow[],
  ): Validation {
    const type = this.catalogCode;
    return {
      errors,
      duplicateRowNumbers,
      duplicateReasons,
      warnings: [],
      preview,
      counts: {
        totalRows, validRows: totalRows - errorRows, errorRows, duplicateRows: duplicateRowNumbers.length,
        toCreate: planned.length, toUpdate: 0, unchanged: 0,
      },
      write: async (tx, context: ImportWriteContext, actor: ImportActorInfo, importJobId: number, beforeRow?: BeforeRowHook): Promise<ImportCounts> => {
        const maxRow = await tx.selectFrom('lookup_items').select((eb) => eb.fn.max('sort_order').as('max')).where('type', '=', type).executeTakeFirst();
        const base = Number(maxRow?.max ?? 0);
        const pending: Record<string, string | number | null>[] = [];
        const flush = async (): Promise<void> => {
          if (pending.length === 0) return;
          const rows = pending.splice(0, pending.length);
          const inserted = await untyped(tx).insertInto('lookup_items').values(rows).returning(['id', 'code', 'sort_order']).execute();
          const idByCode = new Map(inserted.map((r) => [String(r.code), Number(r.id)]));
          for (const row of rows) {
            await audit(tx, {
              userId: actor.id, action: 'CREATE', entity: 'lookup', entityId: idByCode.get(String(row.code)) ?? null, importJobId,
              after: { code: row.code, name: row.name, sortOrder: row.sort_order, isActive: true, type, data: {} },
            });
          }
        };
        let index = 0;
        for (const item of planned) {
          index += 1;
          context.markRow(item.rowNumber);
          await beforeRow?.({ index, rowNumber: item.rowNumber });
          pending.push({
            type, code: item.code, name: item.name, sort_order: base + SORT_STEP * index, is_active: 1,
            data: '{}', search_text: normalize(`${item.code} ${item.name}`), version: 1,
            created_by: actor.id, updated_by: actor.id,
          });
          if (pending.length >= INSERT_CHUNK) await flush();
        }
        await flush();
        return { created: planned.length, updated: 0, unchanged: 0, skipped: duplicateRowNumbers.length };
      },
    };
  }
}

/** Nạp danh mục hiện hành: 404 nếu không có/đã xóa. */
export async function createCatalogHandler(catalogId: number): Promise<TargetHandler> {
  const catalog = await requireCatalogById(catalogId);
  return new CatalogHandler(catalog.code);
}

export const requireCatalogImportMode = (mode: string, duplicatePolicy: string): void => {
  if (mode !== 'CREATE') throw badRequest('Nhập biểu ghi danh mục chỉ hỗ trợ thêm mới', { mode: 'Chỉ hỗ trợ CREATE' });
  if (duplicatePolicy !== 'SKIP') throw badRequest('Nhập biểu ghi danh mục luôn bỏ qua mã trùng', { duplicatePolicy: 'Chỉ hỗ trợ SKIP' });
};
