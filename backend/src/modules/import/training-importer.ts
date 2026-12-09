import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { AppError, badRequest } from '../../lib/errors';
import { formatDateVN } from '../../lib/excel';
import type { ImportCounts, ImportWriteContext } from '../../lib/import-safety';
import { RowWriteError } from '../../lib/import-safety';
import { normalize } from '../../lib/normalize';
import { filterRelationErrors } from '../catalogs/values';
import type { ValueField } from '../catalogs/values';
import { validateRecordData } from '../records/dynamic-validator';
import type { RecordData } from '../records/dynamic-validator';
import type { Tx } from '../../lib/soft-delete';
import { createCourseInTx } from '../training/service';
import { desiredData, prepareSync, relaxContext, remapErrors, type SyncInput } from '../training/sync';
import { assertDateOrder, createCourseSchema } from '../training/validation';
import type { CreateCourseInput } from '../training/validation';
import { CellResult, convertDate, convertNumber, convertStaffCode, convertText, RawCell } from './cells';
import type { ImportColumn } from './columns';
import { COURSE_KEYS, loadTrainingDefinition } from './columns-training';
import type { TrainingDefinition } from './columns-training';
import { catalogChoicesOf, convertColumnCell, describeRecordError, displayColumnValue } from './function-importer';
import type { ChoicePools } from './function-importer';
import { DuplicateDetector } from './duplicates';
import { columnLetter, rawToText } from './row-utils';
import { loadStaffByCode } from './staff-lookup';
import type { BeforeRowHook, ImportActorInfo, PreviewRow, RowIssue, TargetHandler, ValidateInput, Validation } from './types';
import { STAFF_CODE_KEY } from './xlsx-reader';
import type { SheetColumn } from './xlsx-reader';

const PREVIEW_ROWS = 20;
const CHUNK = 500;

interface PlannedRow {
  rowNumber: number;
  input: CreateCourseInput;
  duplicate: boolean;
}

/** Ô "Đã hoàn thành": C/K không phân biệt hoa/thường; trống = C. */
function convertCompleted(raw: RawCell | undefined): CellResult<boolean> {
  const text = convertText(raw, { maxLength: 20 });
  if (!text.ok) return text;
  if (text.value === null) return { ok: true, value: true };
  const flag = text.value.trim().toUpperCase();
  if (flag === 'C') return { ok: true, value: true };
  if (flag === 'K') return { ok: true, value: false };
  return { ok: false, error: `Giá trị "${text.value}" không hợp lệ (chỉ nhập C hoặc K, để trống là C)` };
}

/** Khóa so trùng trong một nhân sự: Tên lớp (không dấu, gộp khoảng trắng) + Ngày bắt đầu. */
const duplicateKey = (className: string, startDate: string | null): string => JSON.stringify([normalize(className), startDate]);

/** Lớp đã có (chưa xóa) cùng loại hình của các nhân sự, theo khóa so trùng. */
async function loadExistingCourses(typeItemId: number, employeeIds: readonly number[]): Promise<Map<number, Set<string>>> {
  const byEmployee = new Map<number, Set<string>>();
  for (let start = 0; start < employeeIds.length; start += CHUNK) {
    const ids = employeeIds.slice(start, start + CHUNK);
    const { rows } = await sql<{ employee_id: number; class_name: string; start_date: string | null }>`
      SELECT employee_id, class_name, start_date FROM training_courses
      WHERE type_item_id = ${typeItemId} AND deleted_at IS NULL AND employee_id IN (${sql.join(ids)})`.execute(getDb());
    for (const row of rows) {
      const set = byEmployee.get(row.employee_id) ?? new Set<string>();
      set.add(duplicateKey(row.class_name, row.start_date));
      byEmployee.set(row.employee_id, set);
    }
  }
  return byEmployee;
}

class TrainingHandler implements TargetHandler {
  readonly mode = 'CREATE' as const;
  readonly metaTarget = 'training' as const;
  readonly columns: ImportColumn[];
  readonly definitionHash: string;
  readonly trainingType: string;
  private readonly pools: ChoicePools;

  constructor(private readonly def: TrainingDefinition, private readonly duplicatePolicy: 'SKIP' | 'ALLOW') {
    this.columns = def.columns;
    this.definitionHash = def.definitionHash;
    this.trainingType = def.type.code;
    this.pools = { lookupChoices: def.lookupChoices, choicesByCatalog: def.definition ? catalogChoicesOf(def.definition) : new Map() };
  }

  checkStructure(columns: SheetColumn[]): void {
    const known = new Set(this.columns.map((c) => c.key));
    const present = new Set(columns.map((c) => c.key));
    const unknown = columns.filter((c) => !known.has(c.key));
    if (unknown.length > 0) {
      const names = unknown.map((c) => c.label || c.key).join(', ');
      throw new AppError(400, 'UNKNOWN_COLUMN', `Tệp có cột không thuộc biểu mẫu loại hình "${this.def.type.name}" (hoặc của trường đã xóa/kiểu tệp): ${names}`, {
        columns: unknown.map((c) => c.label || c.key),
      });
    }
    const missing = this.columns.filter((c) => c.required && !present.has(c.key));
    if (missing.length > 0) {
      const names = missing.map((c) => c.label).join(', ');
      throw new AppError(400, 'MISSING_REQUIRED_COLUMN', `Thiếu cột bắt buộc: ${names}`, { columns: missing.map((c) => c.label) });
    }
  }

  async validate(input: ValidateInput): Promise<Validation> {
    const { def } = this;
    const letters = new Map(input.columns.map((c) => [c.key, columnLetter(c.index)]));
    const labelOf = new Map(this.columns.map((c) => [c.key, c.label]));
    const columnOfFieldKey = new Map(def.formColumns.map((f) => [f.fieldKey, f.column.key]));
    const presentForm = def.formColumns.filter((f) => letters.has(f.column.key));
    const prepared = def.linkType ? await prepareSync(getDb() as unknown as Tx, def.linkType) : null;
    const filterFields: ValueField[] = (prepared?.context?.fields ?? [])
      .filter((f) => !f.deleted && f.type === 'lookup')
      .map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options as Record<string, unknown> }));

    const codes = input.rows.map((row) => convertStaffCode(row.cells[STAFF_CODE_KEY])).flatMap((r) => (r.ok ? [r.value] : []));
    const staff = await loadStaffByCode(codes);
    const liveIds = [...new Set([...staff.values()].filter((s) => !s.deleted).map((s) => s.id))];
    const detector = new DuplicateDetector(await loadExistingCourses(def.type.id, liveIds));
    const courseSchema = createCourseSchema.omit({ employeeId: true, typeItemId: true });

    const errors: RowIssue[] = [];
    const planned: PlannedRow[] = [];
    const preview: PreviewRow[] = [];
    const duplicateRowNumbers: number[] = [];
    let errorRows = 0;

    for (const row of input.rows) {
      const issues: RowIssue[] = [];
      const shown: Record<string, string | null> = {};
      const failedKeys = new Set<string>();
      const addIssue = (key: string, message: string) => {
        failedKeys.add(key);
        issues.push({ row: row.rowNumber, column: letters.get(key) ?? '', key, label: labelOf.get(key) ?? key, value: rawToText(row.cells[key]), message });
      };
      const cell = (key: string): RawCell | undefined => row.cells[key];
      /** Chuyển một ô; lỗi ghi vào danh sách lỗi dòng và trả `undefined`. */
      const convert = <T>(key: string, result: CellResult<T>): T | undefined => {
        if (result.ok) return result.value;
        addIssue(key, result.error);
        return undefined;
      };

      let employeeId: number | null = null;
      const code = convertStaffCode(cell(STAFF_CODE_KEY));
      if (!code.ok) addIssue(STAFF_CODE_KEY, code.error);
      else {
        shown[STAFF_CODE_KEY] = code.value;
        const ref = staff.get(code.value);
        if (!ref) addIssue(STAFF_CODE_KEY, `Mã CBVC '${code.value}' không tồn tại`);
        else if (ref.deleted) addIssue(STAFF_CODE_KEY, `Mã CBVC '${code.value}' thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác`);
        else employeeId = ref.id;
      }

      const className = convert(COURSE_KEYS.className, convertText(cell(COURSE_KEYS.className), { maxLength: this.columnMax(COURSE_KEYS.className) }));
      const startDate = convert(COURSE_KEYS.startDate, convertDate(cell(COURSE_KEYS.startDate)));
      const endDate = convert(COURSE_KEYS.endDate, convertDate(cell(COURSE_KEYS.endDate)));
      const schoolName = convert(COURSE_KEYS.schoolName, convertText(cell(COURSE_KEYS.schoolName), { maxLength: this.columnMax(COURSE_KEYS.schoolName) }));
      const cost = convert(COURSE_KEYS.cost, convertNumber(cell(COURSE_KEYS.cost), { integer: true, min: 0 }));
      const dossierDate = convert(COURSE_KEYS.dossierDate, convertDate(cell(COURSE_KEYS.dossierDate)));
      const completed = convert(COURSE_KEYS.completed, convertCompleted(cell(COURSE_KEYS.completed)));
      Object.assign(shown, {
        [COURSE_KEYS.className]: className ?? null, [COURSE_KEYS.startDate]: startDate ? formatDateVN(startDate) : null,
        [COURSE_KEYS.endDate]: endDate ? formatDateVN(endDate) : null, [COURSE_KEYS.schoolName]: schoolName ?? null,
        [COURSE_KEYS.cost]: cost === undefined || cost === null ? null : String(cost),
        [COURSE_KEYS.dossierDate]: dossierDate ? formatDateVN(dossierDate) : null,
        [COURSE_KEYS.completed]: completed === undefined ? null : completed ? 'C' : 'K',
      });

      const linkData: RecordData = {};
      for (const { column, fieldKey } of presentForm) {
        const value = convert(column.key, convertColumnCell(column, cell(column.key), this.pools));
        if (value === undefined) continue;
        shown[column.key] = displayColumnValue(column, value, this.pools);
        if (value !== null) linkData[fieldKey] = value;
      }

      // Cùng bộ kiểm tra với API tạo lớp (DT-US3), chỉ với ô đã chuyển đổi được.
      const fixed = {
        className: className ?? '', startDate, endDate, schoolName, cost, dossierDate, completed: completed ?? true,
      };
      const parsed = courseSchema.safeParse(fixed);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0]);
          if (!failedKeys.has(key)) addIssue(key, issue.message);
        }
      }
      if (parsed.success && !failedKeys.has(COURSE_KEYS.endDate)) {
        try { assertDateOrder({ startDate: startDate ?? null, endDate: endDate ?? null }); } catch (error) {
          addIssue(COURSE_KEYS.endDate, describeRecordError(error as AppError));
        }
      }

      if (prepared?.context && issues.length === 0) {
        const syncInput: SyncInput = {
          id: 0, employeeId: employeeId as number, typeCode: def.type.code, completed: completed as boolean, className: className as string,
          startDate: startDate ?? null, endDate: endDate ?? null, schoolName: schoolName ?? null, linkData, linkedRecordId: null,
        };
        const data = desiredData(syncInput, prepared.fieldMap);
        const ctx = relaxContext(prepared.context, completed === false);
        const fieldErrors: Record<string, string> = validateRecordData(ctx, data).errors;
        if (Object.keys(fieldErrors).length === 0 && completed !== false && filterFields.length > 0) {
          Object.assign(fieldErrors, await filterRelationErrors(getDb(), filterFields, data, {}));
        }
        for (const [key, message] of Object.entries(remapErrors(fieldErrors, prepared.fieldMap))) {
          const columnKey = key.startsWith('linkData.') ? columnOfFieldKey.get(key.slice('linkData.'.length)) ?? key : key;
          if (!failedKeys.has(columnKey)) addIssue(columnKey, message);
        }
      }

      if (issues.length > 0) {
        errorRows += 1;
        errors.push(...issues);
        if (preview.length < PREVIEW_ROWS) preview.push({ row: row.rowNumber, status: 'ERROR', values: shown, errors: issues.map((i) => i.message) });
        continue;
      }
      const duplicate = detector.checkAndRemember(employeeId as number, duplicateKey(className as string, startDate ?? null));
      if (duplicate) duplicateRowNumbers.push(row.rowNumber);
      planned.push({
        rowNumber: row.rowNumber, duplicate,
        input: {
          employeeId: employeeId as number, typeItemId: def.type.id, className: className as string, startDate, endDate, schoolName,
          cost: cost ?? undefined, dossierDate, completed: completed as boolean, linkData,
        },
      });
      if (preview.length < PREVIEW_ROWS) preview.push({ row: row.rowNumber, status: duplicate ? 'DUPLICATE' : 'OK', values: shown, errors: [] });
    }
    return this.buildValidation(input.rows.length, errorRows, errors, planned, duplicateRowNumbers, preview);
  }

  private columnMax(key: string): number | undefined {
    return this.columns.find((c) => c.key === key)?.maxLength;
  }

  private buildValidation(
    totalRows: number,
    errorRows: number,
    errors: RowIssue[],
    planned: PlannedRow[],
    duplicateRowNumbers: number[],
    preview: PreviewRow[],
  ): Validation {
    const toWrite = planned.filter((p) => !(this.duplicatePolicy === 'SKIP' && p.duplicate));
    const { def } = this;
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
        const prepared = def.linkType ? await prepareSync(tx, def.linkType) : undefined;
        let index = 0;
        for (const row of toWrite) {
          index += 1;
          context.markRow(row.rowNumber);
          await beforeRow?.({ index, rowNumber: row.rowNumber });
          try {
            await createCourseInTx(tx, actor.id, row.input, { importJobId, prepared, type: def.type });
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

export const requireTrainingImportMode = (mode: string): void => {
  if (mode !== 'CREATE') throw badRequest('Nhập lớp đào tạo chỉ hỗ trợ thêm mới', { mode: 'Chỉ hỗ trợ CREATE' });
};

/** Nạp định nghĩa hiện hành của loại hình (404 không có, 400 ẩn, 409 chưa có nơi nhận) rồi dựng bộ xử lý. */
export async function createTrainingHandler(trainingType: string, duplicatePolicy: 'SKIP' | 'ALLOW'): Promise<TargetHandler> {
  return new TrainingHandler(await loadTrainingDefinition(trainingType), duplicatePolicy);
}

