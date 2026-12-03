import { sql } from 'kysely';
import type { Transaction } from 'kysely';
import { ZodError } from 'zod';
import { getDb } from '../../db/connection';
import type { Database, ImportMode } from '../../db/schema';
import { AppError } from '../../lib/errors';
import { formatDateVN } from '../../lib/excel';
import { RowWriteError } from '../../lib/import-safety';
import type { ImportCounts, ImportWriteContext } from '../../lib/import-safety';
import type { DbRow, Tx } from '../../lib/soft-delete';
import {
  createEmployeeInTx, rowToValues, updateEmployeeInTx, validateEmployeeRules, withDefaults,
} from '../employees/service';
import { createEmployeeSchema, EmployeeInput, EmployeeValue, EmployeeValues, updateEmployeeSchema } from '../employees/schemas';
import type { LookupType } from '../lookups/types';
import { CellResult, convertCode, convertDate, convertStaffCode, convertText, RawCell } from './cells';
import { definitionHash, ImportColumn } from './columns';
import { buildEmployeeColumns, LOOKUP_BY_CODE_KEY } from './columns-employee';
import { columnLetter, rawToText } from './row-utils';
import type {
  BeforeRowHook, ImportActorInfo, PreviewRow, RowIssue, TargetHandler, ValidateInput, Validation,
} from './types';
import { STAFF_CODE_KEY } from './xlsx-reader';
import type { SheetColumn, SheetRow } from './xlsx-reader';

const PREVIEW_ROWS = 20;
const CHUNK = 500;
const ID_NUMBER_KEY = 'idNumber';
const ID_NUMBER_DUPLICATE_MESSAGE = 'Số CCCD/CMND đã thuộc hồ sơ khác';

interface Ref {
  id: number;
  code: string;
  name: string;
}

interface References {
  units: Map<string, Ref>;
  departments: Map<string, Ref>;
  lookups: Map<LookupType, Map<string, Ref>>;
}

interface PlannedEmployee {
  rowNumber: number;
  kind: 'CREATE' | 'UPDATE' | 'UNCHANGED';
  staffCode: string;
  /** CREATE: toàn bộ giá trị; UPDATE: chỉ trường đổi. */
  values: EmployeeValues;
  employeeId?: number;
  version?: number;
}

const byLowerCode = (items: Ref[]): Map<string, Ref> => {
  const map = new Map<string, Ref>();
  for (const item of items) if (!map.has(item.code.toLowerCase())) map.set(item.code.toLowerCase(), item);
  return map;
};

/** Mục đang hoạt động, chưa xóa, tra theo mã không phân biệt hoa/thường. */
async function loadReferences(): Promise<References> {
  const db = getDb();
  const units = await db.selectFrom('units').select(['id', 'code', 'name']).where('deleted_at', 'is', null).where('is_active', '=', 1).execute();
  const departments = await db.selectFrom('departments').select(['id', 'code', 'name']).where('deleted_at', 'is', null).where('is_active', '=', 1).execute();
  const lookupRows = await db.selectFrom('lookup_items').select(['id', 'type', 'code', 'name']).where('deleted_at', 'is', null).where('is_active', '=', 1).execute();
  const lookups = new Map<LookupType, Map<string, Ref>>();
  for (const type of new Set(lookupRows.map((r) => r.type))) {
    lookups.set(type as LookupType, byLowerCode(lookupRows.filter((r) => r.type === type)));
  }
  return { units: byLowerCode(units), departments: byLowerCode(departments), lookups };
}

async function loadEmployeesByCode(codes: readonly string[]): Promise<Map<string, DbRow>> {
  const found = new Map<string, DbRow>();
  const unique = [...new Set(codes)];
  for (let start = 0; start < unique.length; start += CHUNK) {
    const { rows } = await sql<DbRow>`SELECT * FROM employees WHERE staff_code IN (${sql.join(unique.slice(start, start + CHUNK))})`.execute(getDb());
    for (const row of rows) found.set(row.staff_code, row);
  }
  return found;
}

async function loadHistoryCodes(codes: readonly string[]): Promise<Set<string>> {
  const found = new Set<string>();
  const unique = [...new Set(codes)];
  for (let start = 0; start < unique.length; start += CHUNK) {
    const { rows } = await sql<{ old_code: string }>`
      SELECT old_code FROM staff_code_history WHERE old_code IN (${sql.join(unique.slice(start, start + CHUNK))})`.execute(getDb());
    for (const row of rows) found.add(row.old_code);
  }
  return found;
}

/** Số CCCD → id các hồ sơ chưa xóa đang dùng. */
async function loadIdNumberOwners(idNumbers: readonly string[]): Promise<Map<string, number[]>> {
  const owners = new Map<string, number[]>();
  const unique = [...new Set(idNumbers)];
  for (let start = 0; start < unique.length; start += CHUNK) {
    const { rows } = await sql<{ id: number; id_number: string }>`
      SELECT id, id_number FROM employees WHERE deleted_at IS NULL AND id_number IN (${sql.join(unique.slice(start, start + CHUNK))})`.execute(getDb());
    for (const row of rows) owners.set(row.id_number, [...(owners.get(row.id_number) ?? []), row.id]);
  }
  return owners;
}

const fieldKeyOf = (column: ImportColumn): string => (column.kind === 'catalog' ? column.key.replace(/Code$/, 'Id') : column.key);

function describeRuleError(error: AppError): Record<string, string> {
  const details: Record<string, string> = {};
  for (const [key, value] of Object.entries(error.details ?? {})) if (typeof value === 'string') details[key] = value;
  return Object.keys(details).length > 0 ? details : { _: error.message };
}

class EmployeeHandler implements TargetHandler {
  readonly metaTarget = 'employees' as const;
  readonly definitionHash: string;
  private readonly columnByField: Map<string, ImportColumn>;

  constructor(readonly columns: ImportColumn[], readonly mode: ImportMode) {
    this.definitionHash = definitionHash(columns);
    this.columnByField = new Map(columns.map((c) => [fieldKeyOf(c), c]));
  }

  checkStructure(columns: SheetColumn[]): void {
    const known = new Set(this.columns.map((c) => c.key));
    const present = new Set(columns.map((c) => c.key));
    const unknown = columns.filter((c) => !known.has(c.key));
    if (unknown.length > 0) {
      const names = unknown.map((c) => c.label || c.key).join(', ');
      throw new AppError(400, 'UNKNOWN_COLUMN', `Tệp có cột không thuộc biểu mẫu hồ sơ: ${names}`, { columns: unknown.map((c) => c.label || c.key) });
    }
    if (this.mode === 'UPDATE') return;
    const missing = this.columns.filter((c) => c.required && !present.has(c.key));
    if (missing.length > 0) {
      const names = missing.map((c) => c.label).join(', ');
      throw new AppError(400, 'MISSING_REQUIRED_COLUMN', `Thiếu cột bắt buộc: ${names}`, { columns: missing.map((c) => c.label) });
    }
  }

  private convertColumn(column: ImportColumn, raw: RawCell | undefined, refs: References): CellResult<{ value: EmployeeValue; shown: string | null }> {
    const done = (value: EmployeeValue, shown: string | null = null): CellResult<{ value: EmployeeValue; shown: string | null }> => ({
      ok: true, value: { value, shown: shown ?? (value === null ? null : String(value)) },
    });
    if (column.kind === 'date') {
      const result = convertDate(raw);
      return result.ok ? done(result.value, result.value ? formatDateVN(result.value) : null) : { ok: false, error: result.error };
    }
    if (column.kind === 'text') {
      const result = convertText(raw, { maxLength: column.maxLength });
      return result.ok ? done(result.value) : { ok: false, error: result.error };
    }
    const code = convertCode(raw);
    if (!code.ok) return { ok: false, error: code.error };
    if (code.value === null) return done(null);
    const wanted = code.value.toLowerCase();
    if (column.kind === 'gender') {
      if (wanted === 'nam') return done('MALE', 'NAM — Nam');
      if (wanted === 'nu') return done('FEMALE', 'NU — Nữ');
      return { ok: false, error: `Mã '${code.value}' không có trong danh mục 'Giới tính' (NAM hoặc NU)` };
    }
    const items = column.key === 'unitCode' ? refs.units
      : column.key === 'departmentCode' ? refs.departments
        : refs.lookups.get(LOOKUP_BY_CODE_KEY.get(column.key)?.type as LookupType);
    const item = items?.get(wanted);
    if (!item) return { ok: false, error: `Mã '${code.value}' không có trong danh mục '${column.catalogName ?? column.label}' (xem sheet Danh mục)` };
    return done(item.id, `${item.code} — ${item.name}`);
  }

  async validate(input: ValidateInput): Promise<Validation> {
    const refs = await loadReferences();
    const letters = new Map(input.columns.map((c) => [c.key, columnLetter(c.index)]));
    const presentColumns = this.columns.filter((c) => c.key !== STAFF_CODE_KEY && letters.has(c.key));

    const codes = input.rows.map((row) => convertStaffCode(row.cells[STAFF_CODE_KEY]));
    const validCodes = codes.flatMap((r) => (r.ok ? [r.value] : []));
    const existing = await loadEmployeesByCode(validCodes);
    const history = this.mode === 'UPDATE' ? new Set<string>() : await loadHistoryCodes(validCodes);
    const codeRows = groupRows(input.rows, (row, i) => { const c = codes[i]; return c.ok ? c.value : null; });
    const idNumbers = input.rows.map((row) => {
      const result = convertText(row.cells[ID_NUMBER_KEY]);
      return result.ok ? result.value : null;
    });
    const idRows = groupRows(input.rows, (_row, i) => idNumbers[i]);
    const idOwners = await loadIdNumberOwners(idNumbers.flatMap((v) => (v ? [v] : [])));
    const tx = getDb() as unknown as Tx;

    const errors: RowIssue[] = [];
    const planned: PlannedEmployee[] = [];
    const preview: PreviewRow[] = [];
    let errorRows = 0;
    const counts = { toCreate: 0, toUpdate: 0, unchanged: 0 };

    for (const [index, row] of input.rows.entries()) {
      const issues: RowIssue[] = [];
      const addIssue = (key: string, label: string, message: string) =>
        issues.push({ row: row.rowNumber, column: letters.get(key) ?? '', key, label, value: rawToText(row.cells[key]), message });
      const issueForField = (fieldKey: string, message: string) => {
        const column = this.columnByField.get(fieldKey);
        if (column) addIssue(column.key, column.label, message);
        else addIssue(STAFF_CODE_KEY, 'Mã CBVC', message);
      };
      const shown: Record<string, string | null> = {};
      const code = codes[index];
      let existingRow: DbRow | undefined;
      let kind: 'CREATE' | 'UPDATE' | null = null;

      if (!code.ok) addIssue(STAFF_CODE_KEY, 'Mã CBVC', code.error);
      else {
        shown[STAFF_CODE_KEY] = code.value;
        existingRow = existing.get(code.value);
        kind = this.decideKind(code.value, existingRow, history, (message) => addIssue(STAFF_CODE_KEY, 'Mã CBVC', message));
        const sameCode = codeRows.get(code.value) ?? [];
        if (sameCode.length > 1) {
          addIssue(STAFF_CODE_KEY, 'Mã CBVC', `Mã CBVC trùng với dòng ${sameCode.filter((n) => n !== row.rowNumber).join(', ')} trong tệp`);
        }
      }

      const provided: EmployeeInput = {};
      const failedFields = new Set<string>();
      for (const column of presentColumns) {
        const result = this.convertColumn(column, row.cells[column.key], refs);
        if (!result.ok) {
          failedFields.add(fieldKeyOf(column));
          addIssue(column.key, column.label, result.error);
          continue;
        }
        shown[column.key] = result.value.shown;
        if (result.value.value !== null) provided[fieldKeyOf(column)] = result.value.value;
      }

      let plan: PlannedEmployee | null = null;
      if (code.ok && kind !== null) {
        const fieldIssues = new Map<string, string>();
        plan = await this.planRow(tx, { rowNumber: row.rowNumber, code: code.value, kind, existingRow, provided }, fieldIssues);
        for (const [fieldKey, message] of fieldIssues) if (!failedFields.has(fieldKey)) issueForField(fieldKey, message);
        const idNumber = idNumbers[index];
        if (idNumber) {
          const sameId = idRows.get(idNumber) ?? [];
          if (sameId.length > 1) {
            addIssue(ID_NUMBER_KEY, 'Số CCCD/CMND', `Số CCCD/CMND trùng với dòng ${sameId.filter((n) => n !== row.rowNumber).join(', ')} trong tệp`);
          } else if ((idOwners.get(idNumber) ?? []).some((id) => id !== existingRow?.id) && (kind === 'CREATE' || 'idNumber' in (plan?.values ?? {}))) {
            addIssue(ID_NUMBER_KEY, 'Số CCCD/CMND', ID_NUMBER_DUPLICATE_MESSAGE);
          }
        }
      }

      if (issues.length > 0 || plan === null) {
        errorRows += 1;
        errors.push(...issues);
        if (preview.length < PREVIEW_ROWS) preview.push({ row: row.rowNumber, status: 'ERROR', values: shown, errors: issues.map((i) => i.message) });
        continue;
      }
      planned.push(plan);
      if (plan.kind === 'CREATE') counts.toCreate += 1;
      else if (plan.kind === 'UPDATE') counts.toUpdate += 1;
      else counts.unchanged += 1;
      if (preview.length < PREVIEW_ROWS) preview.push({ row: row.rowNumber, status: plan.kind, values: shown, errors: [] });
    }
    return this.buildValidation(input.rows.length, errorRows, errors, planned, counts, preview);
  }

  /** Quyết định tạo hay cập nhật theo chế độ; trả null và báo lỗi khi Mã CBVC không dùng được cho chế độ này. */
  private decideKind(
    code: string,
    existingRow: DbRow | undefined,
    history: Set<string>,
    fail: (message: string) => void,
  ): 'CREATE' | 'UPDATE' | null {
    if (existingRow?.deleted_at) {
      fail('Mã CBVC thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác');
      return null;
    }
    if (this.mode === 'UPDATE') {
      if (!existingRow) {
        fail(`Mã CBVC '${code}' chưa có hồ sơ để cập nhật`);
        return null;
      }
      return 'UPDATE';
    }
    if (existingRow) {
      if (this.mode === 'CREATE') {
        fail('Mã CBVC đã tồn tại');
        return null;
      }
      return 'UPDATE';
    }
    if (history.has(code)) {
      fail('Mã CBVC đã từng được sử dụng, không thể cấp lại');
      return null;
    }
    return 'CREATE';
  }

  /** Kiểm tra bằng đúng schema/quy tắc US-04 của hồ sơ; lỗi theo khóa trường được ghi vào `fieldIssues`. */
  private async planRow(
    tx: Tx,
    input: { rowNumber: number; code: string; kind: 'CREATE' | 'UPDATE'; existingRow?: DbRow; provided: EmployeeInput },
    fieldIssues: Map<string, string>,
  ): Promise<PlannedEmployee | null> {
    const { rowNumber, code, kind, existingRow, provided } = input;
    const parsed = kind === 'CREATE'
      ? createEmployeeSchema.safeParse({ staffCode: code, ...provided })
      : updateEmployeeSchema.safeParse({ version: 1, ...provided });
    if (!parsed.success) {
      collectZodIssues(parsed.error, fieldIssues);
      return null;
    }
    const data = parsed.data as EmployeeInput & { staffCode?: string; version?: number };
    delete data.staffCode;
    delete data.version;
    try {
      if (kind === 'CREATE') {
        const values = withDefaults(data);
        await validateEmployeeRules(tx, values, null);
        return { rowNumber, kind, staffCode: code, values };
      }
      const current = rowToValues(existingRow as DbRow);
      const changes: EmployeeValues = {};
      for (const [key, value] of Object.entries(data)) if (value !== undefined && value !== current[key]) changes[key] = value;
      const base = { rowNumber, staffCode: code, employeeId: existingRow?.id as number, version: existingRow?.version as number };
      if (Object.keys(changes).length === 0) return { ...base, kind: 'UNCHANGED', values: {} };
      await validateEmployeeRules(tx, { ...current, ...changes }, new Set(Object.keys(changes)));
      return { ...base, kind: 'UPDATE', values: changes };
    } catch (error) {
      if (!(error instanceof AppError) || error.status >= 500) throw error;
      for (const [key, message] of Object.entries(describeRuleError(error))) fieldIssues.set(key, message);
      return null;
    }
  }

  private buildValidation(
    totalRows: number,
    errorRows: number,
    errors: RowIssue[],
    planned: PlannedEmployee[],
    counts: { toCreate: number; toUpdate: number; unchanged: number },
    preview: PreviewRow[],
  ): Validation {
    const toWrite = planned.filter((p) => p.kind !== 'UNCHANGED');
    return {
      errors,
      duplicateRowNumbers: [],
      warnings: [],
      preview,
      counts: { totalRows, validRows: totalRows - errorRows, errorRows, duplicateRows: 0, ...counts },
      write: async (tx: Transaction<Database>, context: ImportWriteContext, actor: ImportActorInfo, importJobId: number, beforeRow?: BeforeRowHook): Promise<ImportCounts> => {
        let index = 0;
        for (const row of toWrite) {
          index += 1;
          context.markRow(row.rowNumber);
          await beforeRow?.({ index, rowNumber: row.rowNumber });
          try {
            if (row.kind === 'CREATE') await createEmployeeInTx(tx, actor.id, row.staffCode, row.values, { importJobId });
            else await updateEmployeeInTx(tx, actor, row.employeeId as number, { ...row.values, version: row.version as number }, { importJobId });
          } catch (error) {
            if (error instanceof AppError && error.status < 500) {
              const messages = Object.values(describeRuleError(error));
              throw new RowWriteError(messages.join('; '), row.rowNumber, undefined, undefined, 'DATA');
            }
            throw error;
          }
        }
        return { created: counts.toCreate, updated: counts.toUpdate, unchanged: counts.unchanged, skipped: 0 };
      },
    };
  }
}

/** Gom số hàng Excel theo khóa (bỏ qua khóa null) để phát hiện trùng trong tệp. */
function groupRows(rows: SheetRow[], keyOf: (row: SheetRow, index: number) => string | null): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  rows.forEach((row, index) => {
    const key = keyOf(row, index);
    if (key !== null) groups.set(key, [...(groups.get(key) ?? []), row.rowNumber]);
  });
  return groups;
}

function collectZodIssues(error: ZodError, into: Map<string, string>): void {
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'staffCode');
    if (!into.has(key)) into.set(key, issue.message);
  }
}

/** Bộ xử lý nhập hồ sơ theo chế độ: cột lấy từ định nghĩa hiện hành (danh mục chung, đơn vị, khoa/phòng). */
export async function createEmployeeHandler(mode: ImportMode): Promise<TargetHandler> {
  return new EmployeeHandler(await buildEmployeeColumns(), mode);
}
