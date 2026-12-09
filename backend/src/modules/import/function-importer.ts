import type { Transaction } from 'kysely';
import { getDb } from '../../db/connection';
import type { Database } from '../../db/schema';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors';
import { formatDateVN } from '../../lib/excel';
import type { ImportCounts, ImportWriteContext } from '../../lib/import-safety';
import { RowWriteError } from '../../lib/import-safety';
import { listDefinitions } from '../functions/service';
import { FUNCTION_MANAGED_BY_TRAINING } from '../training/managed';
import type { FunctionDefinition } from '../functions/service';
import { filterRelationErrors } from '../catalogs/values';
import type { ValueField } from '../catalogs/values';
import { validateRecordData } from '../records/dynamic-validator';
import type { RecordData, ValidatorContext } from '../records/dynamic-validator';
import { createRecordInTx, loadRecordContext } from '../records/service';
import {
  CellResult, convertCheckbox, convertCode, convertDate, convertNumber, convertStaffCode, convertText, RawCell,
  resolveCatalogCode,
} from './cells';
import { definitionHash, ImportColumn } from './columns';
import { buildFunctionColumns, loadLookupChoices } from './columns-function';
import type { LookupChoice } from './columns-function';
import { canonicalRecord, DuplicateDetector, loadExistingCanonicals } from './duplicates';
import { columnLetter, rawToText } from './row-utils';
import { loadStaffByCode } from './staff-lookup';
import type {
  BeforeRowHook, ImportActorInfo, PreviewRow, RowIssue, TargetHandler, ValidateInput, Validation,
} from './types';
import { STAFF_CODE_KEY } from './xlsx-reader';
import type { SheetColumn } from './xlsx-reader';

const PREVIEW_ROWS = 20;

export interface CatalogChoice {
  id: number;
  code: string;
  name: string;
}

interface PlannedRow {
  rowNumber: number;
  employeeId: number;
  data: RecordData;
  duplicate: boolean;
}

/** Lỗi mà `createRecordInTx` ném (400/409) gói thành lỗi dòng: gộp mọi thông điệp theo trường. */
export function describeRecordError(error: AppError): string {
  const parts = error.details ? Object.values(error.details).filter((v): v is string => typeof v === 'string') : [];
  return parts.length > 0 ? parts.join('; ') : error.message;
}

/** Mục chọn được theo cột `lookup` (chung) và `catalog` (riêng chức năng). */
export interface ChoicePools {
  lookupChoices: readonly LookupChoice[];
  choicesByCatalog: ReadonlyMap<number, CatalogChoice[]>;
}

/** Chuyển giá trị ô theo kiểu cột của trường chức năng; danh mục nhập bằng mã → id. */
export function convertColumnCell(column: ImportColumn, raw: RawCell | undefined, pools: ChoicePools): CellResult<unknown> {
  switch (column.kind) {
    case 'text': return convertText(raw, { maxLength: column.maxLength });
    case 'number': return convertNumber(raw, { integer: column.integer, min: column.min, max: column.max });
    case 'date': return convertDate(raw);
    case 'checkbox': return convertCheckbox(raw);
    default: {
      const code = convertCode(raw);
      if (!code.ok || code.value === null) return code;
      const items = column.kind === 'lookup'
        ? pools.lookupChoices.filter((l) => l.type === column.lookupType)
        : (pools.choicesByCatalog.get(column.catalogId as number) ?? []);
      const item = resolveCatalogCode(code.value, items, column.catalogName ?? column.label);
      return item.ok ? { ok: true, value: item.value.id } : item;
    }
  }
}

/** Giá trị hiển thị ở xem trước (danh mục hiện "mã — tên"). */
export function displayColumnValue(column: ImportColumn, value: unknown, pools: ChoicePools): string | null {
  if (value === undefined || value === null) return null;
  if (column.kind === 'date') return formatDateVN(String(value));
  if (column.kind === 'checkbox') return value === true ? 'Có' : 'Không';
  if (column.kind === 'catalog' || column.kind === 'lookup') {
    const pool = column.kind === 'lookup' ? pools.lookupChoices : (pools.choicesByCatalog.get(column.catalogId as number) ?? []);
    const item = pool.find((c) => c.id === value);
    return item ? `${item.code} — ${item.name}` : String(value);
  }
  return String(value);
}

/** Mục danh mục riêng của chức năng, chỉ mục đang hoạt động chưa xóa. */
export function catalogChoicesOf(definition: FunctionDefinition): Map<number, CatalogChoice[]> {
  const byCatalog = new Map<number, CatalogChoice[]>();
  for (const catalog of definition.catalogs) {
    byCatalog.set(catalog.id, catalog.items.filter((i) => i.isActive && !i.deleted).map((i) => ({ id: i.id, code: i.code, name: i.name })));
  }
  return byCatalog;
}

class FunctionHandler implements TargetHandler {
  readonly mode = 'CREATE' as const;
  readonly metaTarget = 'function' as const;
  readonly columns: ImportColumn[];
  readonly definitionHash: string;
  readonly functionCode: string;
  private readonly choicesByCatalog: Map<number, CatalogChoice[]>;

  constructor(
    private readonly definition: FunctionDefinition,
    private readonly duplicatePolicy: 'SKIP' | 'ALLOW',
    private readonly lookupChoices: readonly LookupChoice[],
  ) {
    this.columns = buildFunctionColumns(definition, lookupChoices);
    this.definitionHash = definitionHash(this.columns);
    this.functionCode = definition.code;
    this.choicesByCatalog = catalogChoicesOf(definition);
  }

  checkStructure(columns: SheetColumn[]): void {
    const known = new Set(this.columns.map((c) => c.key));
    const present = new Set(columns.map((c) => c.key));
    const unknown = columns.filter((c) => !known.has(c.key));
    if (unknown.length > 0) {
      const names = unknown.map((c) => c.label || c.key).join(', ');
      throw new AppError(400, 'UNKNOWN_COLUMN', `Tệp có cột không thuộc chức năng này (hoặc của trường đã xóa/kiểu tệp): ${names}`, {
        columns: unknown.map((c) => c.label || c.key),
      });
    }
    const missing = this.columns.filter((c) => c.required && !present.has(c.key));
    if (missing.length > 0) {
      const names = missing.map((c) => c.label).join(', ');
      throw new AppError(400, 'MISSING_REQUIRED_COLUMN', `Thiếu cột của trường bắt buộc: ${names}`, { columns: missing.map((c) => c.label) });
    }
  }

  private convertCell(column: ImportColumn, raw: RawCell | undefined): CellResult<unknown> {
    return convertColumnCell(column, raw, this.pools());
  }

  private display(column: ImportColumn, value: unknown): string | null {
    return displayColumnValue(column, value, this.pools());
  }

  private pools(): ChoicePools {
    return { lookupChoices: this.lookupChoices, choicesByCatalog: this.choicesByCatalog };
  }

  async validate(input: ValidateInput): Promise<Validation> {
    const context = await loadRecordContext(getDb() as unknown as Transaction<Database>, this.definition.id);
    const fieldColumns = this.columns.filter((c) => c.key !== STAFF_CODE_KEY);
    const letters = new Map(input.columns.map((c) => [c.key, columnLetter(c.index)]));
    const presentFields = fieldColumns.filter((c) => letters.has(c.key));
    const checkboxKeys = new Set(presentFields.filter((c) => c.kind === 'checkbox').map((c) => c.key));
    const keys = presentFields.map((c) => c.key);

    const codes = input.rows.map((row) => convertStaffCode(row.cells[STAFF_CODE_KEY])).flatMap((r) => (r.ok ? [r.value] : []));
    const staff = await loadStaffByCode(codes);
    const existing = await loadExistingCanonicals(
      this.definition.id, [...new Set([...staff.values()].filter((s) => !s.deleted).map((s) => s.id))], keys, checkboxKeys,
    );
    const detector = new DuplicateDetector(existing);
    const filterFields: ValueField[] = context.fields
      .filter((f) => !f.deleted && f.type === 'lookup')
      .map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options as Record<string, unknown> }));

    const errors: RowIssue[] = [];
    const planned: PlannedRow[] = [];
    const preview: PreviewRow[] = [];
    const duplicateRowNumbers: number[] = [];
    let errorRows = 0;

    for (const row of input.rows) {
      const issues: RowIssue[] = [];
      const addIssue = (key: string, label: string, message: string) =>
        issues.push({ row: row.rowNumber, column: letters.get(key) ?? '', key, label, value: rawToText(row.cells[key]), message });

      let employeeId: number | null = null;
      const code = convertStaffCode(row.cells[STAFF_CODE_KEY]);
      const shown: Record<string, string | null> = {};
      if (!code.ok) addIssue(STAFF_CODE_KEY, 'Mã CBVC', code.error);
      else {
        shown[STAFF_CODE_KEY] = code.value;
        const ref = staff.get(code.value);
        if (!ref) addIssue(STAFF_CODE_KEY, 'Mã CBVC', `Mã CBVC '${code.value}' không tồn tại`);
        else if (ref.deleted) addIssue(STAFF_CODE_KEY, 'Mã CBVC', `Mã CBVC '${code.value}' thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác`);
        else employeeId = ref.id;
      }

      const recordInput: RecordData = {};
      const failed = new Set<string>();
      for (const column of presentFields) {
        const result = this.convertCell(column, row.cells[column.key]);
        if (!result.ok) {
          failed.add(column.key);
          addIssue(column.key, column.label, result.error);
          continue;
        }
        shown[column.key] = this.display(column, result.value);
        if (result.value !== null && result.value !== undefined) recordInput[column.key] = result.value;
      }
      const byKey = new Map(fieldColumns.map((c) => [c.key, c]));
      const fieldErrors = validateRecordData(context as ValidatorContext, recordInput).errors;
      if (Object.keys(fieldErrors).length === 0 && filterFields.length > 0) {
        // Lọc phụ thuộc (vd Bậc lương phải thuộc Xếp loại đã chọn) — chỉ kiểm khi các ô đã hợp lệ.
        Object.assign(fieldErrors, await filterRelationErrors(getDb(), filterFields, recordInput, {}));
      }
      for (const [key, message] of Object.entries(fieldErrors)) {
        if (!failed.has(key)) addIssue(key, byKey.get(key)?.label ?? key, message);
      }

      if (issues.length > 0) {
        errorRows += 1;
        errors.push(...issues);
        if (preview.length < PREVIEW_ROWS) preview.push({ row: row.rowNumber, status: 'ERROR', values: shown, errors: issues.map((i) => i.message) });
        continue;
      }
      const duplicate = detector.checkAndRemember(employeeId as number, canonicalRecord(recordInput, keys, checkboxKeys));
      if (duplicate) duplicateRowNumbers.push(row.rowNumber);
      planned.push({ rowNumber: row.rowNumber, employeeId: employeeId as number, data: recordInput, duplicate });
      if (preview.length < PREVIEW_ROWS) {
        preview.push({ row: row.rowNumber, status: duplicate ? 'DUPLICATE' : 'OK', values: shown, errors: [] });
      }
    }

    return this.buildValidation(input.rows.length, errorRows, errors, planned, duplicateRowNumbers, preview);
  }

  private buildValidation(
    totalRows: number,
    errorRows: number,
    errors: RowIssue[],
    planned: PlannedRow[],
    duplicateRowNumbers: number[],
    preview: PreviewRow[],
  ): Validation {
    const skip = this.duplicatePolicy === 'SKIP';
    const toWrite = planned.filter((p) => !(skip && p.duplicate));
    const functionId = this.definition.id;
    return {
      errors,
      duplicateRowNumbers,
      warnings: [],
      preview,
      counts: {
        totalRows, validRows: totalRows - errorRows, errorRows, duplicateRows: duplicateRowNumbers.length,
        toCreate: toWrite.length, toUpdate: 0, unchanged: 0,
      },
      write: async (tx, context: ImportWriteContext, actor: ImportActorInfo, importJobId: number, beforeRow?: BeforeRowHook): Promise<ImportCounts> => {
        const recordContext = await loadRecordContext(tx, functionId);
        let index = 0;
        for (const row of toWrite) {
          index += 1;
          context.markRow(row.rowNumber);
          await beforeRow?.({ index, rowNumber: row.rowNumber });
          try {
            await createRecordInTx(tx, actor.id, row.employeeId, functionId, row.data, { importJobId, context: recordContext });
          } catch (error) {
            if (error instanceof AppError && error.status < 500) {
              throw new RowWriteError(describeRecordError(error), row.rowNumber, undefined, undefined, 'DATA');
            }
            throw error;
          }
        }
        return { created: toWrite.length, updated: 0, unchanged: 0, skipped: planned.length - toWrite.length };
      },
    };
  }
}

/** 409 nếu chức năng tắt hoặc do Đào tạo, bồi dưỡng quản lý (dùng chung cho biểu mẫu và kiểm tra tệp). */
export function assertImportableFunction(definition: FunctionDefinition): void {
  if (definition.managedBy) {
    throw conflict(
      `Chức năng "${definition.name}" được nhập tại Đào tạo, bồi dưỡng — hãy dùng biểu mẫu nhập Đào tạo (loại hình "${definition.managedBy.typeName}")`,
      { functionId: 'Chức năng do Đào tạo, bồi dưỡng quản lý', typeCode: definition.managedBy.typeCode }, FUNCTION_MANAGED_BY_TRAINING,
    );
  }
  if (!definition.isActive) {
    throw conflict(`Chức năng "${definition.name}" đang tắt nên không nhập được`, { functionId: 'Chức năng đang tắt' }, 'IMPORT_NOT_SUPPORTED');
  }
}

/** Nạp định nghĩa hiện hành của chức năng: 404 không có/đã xóa; 409 không nhập được (tắt, trường tệp bắt buộc, không còn trường). */
export async function createFunctionHandler(
  functionId: number,
  duplicatePolicy: 'SKIP' | 'ALLOW',
): Promise<TargetHandler> {
  const [definition] = await listDefinitions({ includeInactive: true, functionId });
  if (!definition) throw notFound('Không tìm thấy chức năng');
  assertImportableFunction(definition);
  return new FunctionHandler(definition, duplicatePolicy, await loadLookupChoices(definition));
}

export const requireFunctionImportMode = (mode: string): void => {
  if (mode !== 'CREATE') throw badRequest('Nhập bản ghi chức năng chỉ hỗ trợ thêm mới', { mode: 'Chỉ hỗ trợ CREATE' });
};
