import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { AppError } from '../../lib/errors';
import { formatDateVN } from '../../lib/excel';
import type { ImportCounts, ImportWriteContext } from '../../lib/import-safety';
import { RowWriteError } from '../../lib/import-safety';
import { normalize } from '../../lib/normalize';
import type { Tx } from '../../lib/soft-delete';
import type { ForeignContent } from '../training-reports/constants';
import { foreignDurationOf } from '../training-reports/facts';
import { createCourseInTx } from '../training/service';
import { isLinkTypeCode, resolveTarget } from '../training/link-target';
import { prepareSync, type SyncPrepared } from '../training/sync';
import { assertDateOrder, createCourseSchema, CLASS_NAME_MAX, SCHOOL_NAME_MAX, NOTE_MAX, COST_MAX, LOOKUP_TYPE_TRAINING } from '../training/validation';
import type { CreateCourseInput } from '../training/validation';
import type { CellResult, RawCell } from './cells';
import { convertDate, convertNumber, convertStaffCode, convertText, isEmptyCell } from './cells';
import type { ImportColumn } from './columns';
import { DuplicateDetector } from './duplicates';
import { describeRecordError } from './function-importer';
import {
  assertNhapTtColumns, DEGREE_GROUPS, DURATION_BY_TEXT, DURATION_LABEL, FOREIGN_CONTENT_BY_TEXT, NAME_MAX, NHAP_TT_CODE, NHAP_TT_COLUMNS,
  NHAP_TT_DEFINITION_HASH, NT, SCOPE_BY_TEXT, TYPE_ALIASES,
} from './nhaptt-columns';
import { columnLetter, rawToText } from './row-utils';
import { loadStaffByCode } from './staff-lookup';
import type { BeforeRowHook, ImportActorInfo, PreviewRow, RowIssue, TargetHandler, ValidateInput, Validation } from './types';
import type { SheetColumn, SheetRow } from './xlsx-reader';

const PREVIEW_ROWS = 20;
const CHUNK = 500;
const MAX_ROW_WARNINGS = 100;
const SUGGESTED = ' (suy từ tên lớp)';

/** Hậu tố năm cuối họ tên ("-1980", " - 1992"): chỉ 19xx/20xx đứng cuối chuỗi. Không dùng làm năm sinh (Q4). */
const YEAR_SUFFIX = /\s*-\s*(19|20)\d{2}\s*$/;
export const stripYearSuffix = (name: string): string => name.replace(YEAR_SUFFIX, '').trim();

/** Khóa so khớp họ tên: giữ dấu, bỏ phân biệt hoa/thường và khoảng trắng thừa. */
const nameKey = (name: string): string => name.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

interface Person { id: number; staffCode: string; fullName: string; dateOfBirth: string | null }
interface TypeItem { id: number; code: string; name: string; active: boolean }
interface DegreeChoices { fieldKey: string; items: { id: number; code: string; name: string }[] }

interface Context {
  byCode: Map<string, Person>;
  byName: Map<string, Person[]>;
  deletedCodes: Set<string>;
  types: { byName: Map<string, TypeItem>; byCode: Map<string, TypeItem> };
  degree: DegreeChoices | null;
  detector: DuplicateDetector;
}

interface PlannedRow {
  rowNumber: number;
  input: CreateCourseInput;
  type: TypeItem;
  duplicate: boolean;
}

interface RowOutcome {
  issues: RowIssue[];
  shown: Record<string, string | null>;
  warnings: string[];
  planned: Omit<PlannedRow, 'duplicate'> | null;
}

async function loadPeople(): Promise<Pick<Context, 'byCode' | 'byName'>> {
  const { rows } = await sql<{ id: number; staff_code: string; full_name: string; date_of_birth: string | null }>`
    SELECT id, staff_code, full_name, date_of_birth FROM employees WHERE deleted_at IS NULL`.execute(getDb());
  const byCode = new Map<string, Person>();
  const byName = new Map<string, Person[]>();
  for (const r of rows) {
    const person: Person = { id: r.id, staffCode: r.staff_code, fullName: r.full_name, dateOfBirth: r.date_of_birth };
    byCode.set(person.staffCode, person);
    const key = nameKey(person.fullName);
    byName.set(key, [...(byName.get(key) ?? []), person]);
  }
  return { byCode, byName };
}

async function loadTypes(): Promise<Context['types']> {
  const { rows } = await sql<{ id: number; code: string; name: string; is_active: number }>`
    SELECT id, code, name, is_active FROM lookup_items WHERE type = ${LOOKUP_TYPE_TRAINING} AND deleted_at IS NULL`.execute(getDb());
  const items = rows.map((r): TypeItem => ({ id: r.id, code: r.code, name: r.name, active: r.is_active === 1 }));
  return { byName: new Map(items.map((i) => [normalize(i.name), i])), byCode: new Map(items.map((i) => [i.code.toUpperCase(), i])) };
}

/** Mục Loại bằng của lớp đào tạo chuyên môn (để điền trình độ); không có nơi nhận hoặc trường mức không phải danh mục chung → null. */
async function loadDegreeChoices(): Promise<DegreeChoices | null> {
  const resolution = await resolveTarget(getDb() as unknown as Tx, 'CHUYEN_MON');
  if (!resolution.target) return null;
  const { target } = resolution;
  const field = target.fields.find((f) => f.id === target.levelFieldId);
  if (!field || field.type !== 'lookup') return null;
  const { rows } = await sql<{ id: number; code: string; name: string }>`
    SELECT id, code, name FROM lookup_items
    WHERE type = ${String(field.options.lookupType)} AND deleted_at IS NULL AND is_active = 1 ORDER BY sort_order, id`.execute(getDb());
  return { fieldKey: target.levelFieldKey, items: rows };
}

const duplicateKey = (typeItemId: number, className: string, startDate: string | null): string => JSON.stringify([typeItemId, normalize(className), startDate]);

/** Lớp đã có (chưa xóa, mọi loại hình) của các nhân sự, theo khóa so trùng. */
async function loadExistingCourses(employeeIds: readonly number[]): Promise<Map<number, Set<string>>> {
  const byEmployee = new Map<number, Set<string>>();
  for (let start = 0; start < employeeIds.length; start += CHUNK) {
    const ids = employeeIds.slice(start, start + CHUNK);
    const { rows } = await sql<{ employee_id: number; type_item_id: number; class_name: string; start_date: string | null }>`
      SELECT employee_id, type_item_id, class_name, start_date FROM training_courses
      WHERE deleted_at IS NULL AND employee_id IN (${sql.join(ids)})`.execute(getDb());
    for (const row of rows) {
      const set = byEmployee.get(row.employee_id) ?? new Set<string>();
      set.add(duplicateKey(row.type_item_id, row.class_name, row.start_date));
      byEmployee.set(row.employee_id, set);
    }
  }
  return byEmployee;
}

/** Tìm mục Loại bằng theo tên trình độ của Excel (Tiến sĩ, CKII, Thạc sĩ, CKI, Đại học…) so với tên hoặc mã mục. */
function matchDegreeItem(text: string, choices: DegreeChoices) {
  const wanted = normalize(text);
  const keys = DEGREE_GROUPS.find((g) => g.keys.includes(wanted))?.keys ?? [wanted];
  return choices.items.find((i) => keys.includes(normalize(i.name)) || keys.includes(normalize(i.code)));
}

/** Gợi ý trình độ từ tên lớp, theo thứ tự tìm của Excel (Tiến sĩ → CKII → Thạc sĩ → CKI → Cử nhân). */
function suggestDegreeItem(className: string, choices: DegreeChoices) {
  const name = normalize(className);
  const group = DEGREE_GROUPS.find((g) => g.inClassName.test(name));
  return group ? matchDegreeItem(group.keys[0], choices) : undefined;
}

/** Một dòng tệp → lỗi, giá trị xem trước, cảnh báo và (nếu hợp lệ) lớp sẽ tạo. */
class RowEvaluator {
  readonly issues: RowIssue[] = [];
  readonly shown: Record<string, string | null> = {};
  readonly warnings: string[] = [];
  private readonly failed = new Set<string>();

  constructor(
    private readonly row: SheetRow,
    private readonly ctx: Context,
    private readonly letters: Map<string, string>,
    private readonly labels: Map<string, string>,
  ) {}

  private cell(key: string): RawCell | undefined { return this.row.cells[key]; }

  private add(key: string, message: string): void {
    this.failed.add(key);
    this.issues.push({
      row: this.row.rowNumber, column: this.letters.get(key) ?? '', key, label: this.labels.get(key) ?? key, value: rawToText(this.cell(key)), message,
    });
  }

  private take<T>(key: string, result: CellResult<T>): T | undefined {
    if (result.ok) return result.value;
    this.add(key, result.error);
    return undefined;
  }

  /** Q4: có Mã CBVC thì dùng mã; không thì họ tên sau khi bỏ hậu tố năm; trùng tên là lỗi, không đoán. */
  private matchPerson(): Person | null {
    if (!isEmptyCell(this.cell(NT.staffCode))) {
      const code = convertStaffCode(this.cell(NT.staffCode));
      if (!code.ok) { this.add(NT.staffCode, code.error); return null; }
      this.shown[NT.staffCode] = code.value;
      const person = this.ctx.byCode.get(code.value);
      if (person) return person;
      this.add(NT.staffCode, this.ctx.deletedCodes.has(code.value)
        ? `Mã CBVC '${code.value}' thuộc hồ sơ đã xóa, hãy khôi phục từ Thùng rác` : `Mã CBVC '${code.value}' không tồn tại`);
      return null;
    }
    const text = this.take(NT.fullName, convertText(this.cell(NT.fullName), { maxLength: NAME_MAX }));
    if (text === undefined) return null;
    if (text === null) { this.add(NT.fullName, 'Thiếu Họ tên (hoặc Mã CBVC)'); return null; }
    const name = stripYearSuffix(text);
    const people = this.ctx.byName.get(nameKey(name)) ?? [];
    if (name === '' || people.length === 0) { this.add(NT.fullName, `Không tìm thấy '${name || text}'`); return null; }
    if (people.length > 1) {
      const codes = people.map((p) => p.staffCode).sort().join(', ');
      this.add(NT.fullName, `Trùng tên '${name}': ${people.length} người (${codes}) — thêm cột Mã CBVC để phân biệt`);
      return null;
    }
    return people[0];
  }

  private resolveType(): TypeItem | null {
    const text = this.take(NT.typeName, convertText(this.cell(NT.typeName), { maxLength: 100 }));
    if (text === undefined) return null;
    if (text === null) { this.add(NT.typeName, 'Thiếu Loại hình'); return null; }
    const { types } = this.ctx;
    const wanted = normalize(text);
    const item = types.byName.get(wanted) ?? types.byCode.get(TYPE_ALIASES[wanted] ?? text.trim().toUpperCase());
    if (!item) { this.add(NT.typeName, `Loại hình '${text}' không có trong danh mục`); return null; }
    if (!item.active) { this.add(NT.typeName, `Loại hình '${item.name}' đang ẩn nên không nhập được`); return null; }
    return item;
  }

  /** Phạm vi: Trong nước / Nước ngoài; trống hoặc "Chưa xác định" → chưa có (biểu BNV sẽ báo thiếu); giá trị khác → lỗi. */
  private resolveScope(): 'DOMESTIC' | 'FOREIGN' | null | undefined {
    const text = this.take(NT.scope, convertText(this.cell(NT.scope), { maxLength: 50 }));
    if (text === undefined) return undefined;
    if (text === null) return null;
    const scope = SCOPE_BY_TEXT[normalize(text)];
    if (scope === undefined) { this.add(NT.scope, `Phạm vi '${text}' không hợp lệ (chỉ Trong nước hoặc Nước ngoài)`); return undefined; }
    return scope;
  }

  private resolveForeignContent(): ForeignContent | null | undefined {
    const text = this.take(NT.foreignContent, convertText(this.cell(NT.foreignContent), { maxLength: 100 }));
    if (text === undefined) return undefined;
    if (text === null) return null;
    const content = FOREIGN_CONTENT_BY_TEXT.get(normalize(text));
    if (!content) this.add(NT.foreignContent, `Nội dung BD nước ngoài '${text}' không khớp 8 mục của biểu`);
    return content;
  }

  /** Nhóm thời gian trong tệp không dùng để tính (Q5 tự tính từ ngày); lệch với giá trị tự tính thì cảnh báo. */
  private checkDuration(scope: string | null | undefined, start: string | null | undefined, end: string | null | undefined): void {
    const text = this.take(NT.foreignDuration, convertText(this.cell(NT.foreignDuration), { maxLength: 100 }));
    if (!text || scope !== 'FOREIGN' || !start || !end) return;
    const given = DURATION_BY_TEXT[normalize(text)];
    const computed = foreignDurationOf(start, end);
    if (given !== computed) {
      this.warnings.push(`Dòng ${this.row.rowNumber}: nhóm thời gian trong tệp "${text}" khác nhóm tự tính từ ngày "${DURATION_LABEL[computed]}" — dùng nhóm tự tính`);
    }
  }

  /** Trình độ của lớp đào tạo chuyên môn: lấy từ cột, trống thì gợi ý từ tên lớp (đánh dấu ở xem trước). */
  private resolveDegree(type: TypeItem, className: string | null | undefined): { fieldKey: string; itemId: number } | null {
    const text = this.take(NT.degree, convertText(this.cell(NT.degree), { maxLength: 100 }));
    const { degree } = this.ctx;
    if (type.code !== 'CHUYEN_MON' || !degree) return null;
    const given = text && normalize(text) !== 'chua xac dinh' ? text : null;
    if (given) {
      const item = matchDegreeItem(given, degree);
      if (!item) { this.warnings.push(`Dòng ${this.row.rowNumber}: trình độ "${given}" không có trong danh mục Loại bằng — bỏ qua, bổ sung ở form lớp`); return null; }
      this.shown[NT.degree] = item.name;
      return { fieldKey: degree.fieldKey, itemId: item.id };
    }
    const suggested = className ? suggestDegreeItem(className, degree) : undefined;
    if (!suggested) return null;
    this.shown[NT.degree] = `${suggested.name}${SUGGESTED}`;
    return { fieldKey: degree.fieldKey, itemId: suggested.id };
  }

  evaluate(): RowOutcome {
    const person = this.matchPerson();
    if (person) this.shown.matched = `${person.staffCode} — ${person.fullName}${person.dateOfBirth ? ` — ${formatDateVN(person.dateOfBirth)}` : ''}`;
    const type = this.resolveType();
    const className = this.take(NT.className, convertText(this.cell(NT.className), { maxLength: CLASS_NAME_MAX }));
    const startDate = this.take(NT.startDate, convertDate(this.cell(NT.startDate)));
    const endDate = this.take(NT.endDate, convertDate(this.cell(NT.endDate)));
    const schoolName = this.take(NT.schoolName, convertText(this.cell(NT.schoolName), { maxLength: SCHOOL_NAME_MAX }));
    const cost = this.take(NT.cost, convertNumber(this.cell(NT.cost), { integer: true, min: 0, max: COST_MAX }));
    const costOther = this.take(NT.costOther, convertNumber(this.cell(NT.costOther), { integer: true, min: 0, max: COST_MAX }));
    const dossierDate = this.take(NT.dossierDate, convertDate(this.cell(NT.dossierDate)));
    const note = this.take(NT.note, convertText(this.cell(NT.note), { maxLength: NOTE_MAX }));
    const scope = this.resolveScope();
    const foreignContent = this.resolveForeignContent();
    this.checkDuration(scope, startDate, endDate);
    const degree = type ? this.resolveDegree(type, className) : null;
    Object.assign(this.shown, {
      [NT.className]: className ?? null, [NT.typeName]: type?.name ?? null, [NT.startDate]: startDate ? formatDateVN(startDate) : null,
      [NT.endDate]: endDate ? formatDateVN(endDate) : null, [NT.schoolName]: schoolName ?? null,
      [NT.cost]: cost == null ? null : String(cost), [NT.costOther]: costOther == null ? null : String(costOther),
      [NT.dossierDate]: dossierDate ? formatDateVN(dossierDate) : null, [NT.note]: note ?? null,
      [NT.scope]: scope === 'DOMESTIC' ? 'Trong nước' : scope === 'FOREIGN' ? 'Nước ngoài' : null,
    });
    this.validateAsCourse({ className, startDate, endDate, schoolName, cost, costOther, dossierDate, note, scope, foreignContent });
    if (this.issues.length > 0 || !person || !type) return { issues: this.issues, shown: this.shown, warnings: this.warnings, planned: null };
    const linkType = isLinkTypeCode(type.code);
    return {
      issues: this.issues, shown: this.shown, warnings: this.warnings,
      planned: {
        rowNumber: this.row.rowNumber, type,
        input: {
          employeeId: person.id, typeItemId: type.id, className: className as string, startDate, endDate, schoolName, cost: cost ?? undefined,
          costOther: costOther ?? undefined, note, scope: scope ?? undefined, foreignContent: foreignContent ?? undefined, dossierDate,
          // Loại hình có liên kết hồ sơ: NHAP TT không có Chuyên ngành/Loại bằng bắt buộc nên ghi "chưa hoàn thành", xác nhận sau ở form.
          completed: !linkType, linkData: degree ? { [degree.fieldKey]: degree.itemId } : {},
        },
      },
    };
  }

  /** Cùng bộ kiểm tra với API tạo lớp, chỉ với ô đã chuyển đổi được (lỗi của ô đã báo thì không báo lại). */
  private validateAsCourse(values: {
    className: string | null | undefined; startDate: string | null | undefined; endDate: string | null | undefined; schoolName: string | null | undefined;
    cost: number | null | undefined; costOther: number | null | undefined; dossierDate: string | null | undefined; note: string | null | undefined;
    scope: 'DOMESTIC' | 'FOREIGN' | null | undefined; foreignContent: string | null | undefined;
  }): void {
    const schema = createCourseSchema.omit({ employeeId: true, typeItemId: true });
    const parsed = schema.safeParse({ ...values, className: values.className ?? '', completed: true });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!this.failed.has(key)) this.add(key, issue.message);
      }
      return;
    }
    if (!this.failed.has(NT.endDate)) {
      try { assertDateOrder({ startDate: values.startDate ?? null, endDate: values.endDate ?? null }); } catch (error) {
        this.add(NT.endDate, describeRecordError(error as AppError));
      }
    }
    if (values.foreignContent && values.scope !== 'FOREIGN' && !this.failed.has(NT.foreignContent)) {
      this.add(NT.foreignContent, 'Chỉ nhập khi học ở nước ngoài');
    }
  }
}

class NhapTtHandler implements TargetHandler {
  readonly mode = 'CREATE' as const;
  readonly metaTarget = 'training' as const;
  readonly trainingType = NHAP_TT_CODE;
  readonly columns: ImportColumn[] = NHAP_TT_COLUMNS;
  readonly definitionHash = NHAP_TT_DEFINITION_HASH;

  constructor(private readonly duplicatePolicy: 'SKIP' | 'ALLOW') {}

  checkStructure(columns: SheetColumn[]): void {
    assertNhapTtColumns(columns.map((c) => c.key));
  }

  /** Nhân sự mà các dòng có thể khớp (theo mã hoặc họ tên) — chỉ nạp lớp đã có của những người này để so trùng. */
  private candidateIds(rows: SheetRow[], people: Pick<Context, 'byCode' | 'byName'>): number[] {
    const ids = new Set<number>();
    for (const row of rows) {
      const code = convertStaffCode(row.cells[NT.staffCode]);
      const byCode = code.ok ? people.byCode.get(code.value) : undefined;
      if (byCode) { ids.add(byCode.id); continue; }
      const name = convertText(row.cells[NT.fullName], { maxLength: NAME_MAX });
      if (name.ok && name.value) for (const p of people.byName.get(nameKey(stripYearSuffix(name.value))) ?? []) ids.add(p.id);
    }
    return [...ids];
  }

  private async loadContext(rows: SheetRow[]): Promise<Context> {
    const people = await loadPeople();
    const missingCodes = rows.map((r) => convertStaffCode(r.cells[NT.staffCode])).flatMap((c) => (c.ok && !people.byCode.has(c.value) ? [c.value] : []));
    const deleted = missingCodes.length > 0 ? await loadStaffByCode(missingCodes) : new Map();
    const deletedCodes = new Set<string>([...deleted].filter(([, ref]) => ref.deleted).map(([code]) => code));
    return {
      ...people, deletedCodes, types: await loadTypes(), degree: await loadDegreeChoices(),
      detector: new DuplicateDetector(await loadExistingCourses(this.candidateIds(rows, people))),
    };
  }

  async validate(input: ValidateInput): Promise<Validation> {
    const ctx = await this.loadContext(input.rows);
    const letters = new Map(input.columns.map((c) => [c.key, columnLetter(c.index)]));
    const labels = new Map(this.columns.map((c) => [c.key, c.label]));
    const errors: RowIssue[] = [];
    const planned: PlannedRow[] = [];
    const preview: PreviewRow[] = [];
    const warnings: string[] = [];
    const duplicateRowNumbers: number[] = [];
    let errorRows = 0;
    let noScopeRows = 0;

    for (const row of input.rows) {
      const outcome = new RowEvaluator(row, ctx, letters, labels).evaluate();
      warnings.push(...outcome.warnings);
      if (outcome.issues.length > 0 || !outcome.planned) {
        errorRows += 1;
        errors.push(...outcome.issues);
        if (preview.length < PREVIEW_ROWS) preview.push({ row: row.rowNumber, status: 'ERROR', values: outcome.shown, errors: outcome.issues.map((i) => i.message) });
        continue;
      }
      const { input: course } = outcome.planned;
      const duplicate = ctx.detector.checkAndRemember(course.employeeId, duplicateKey(course.typeItemId, course.className, course.startDate ?? null));
      if (duplicate) duplicateRowNumbers.push(row.rowNumber);
      if (course.scope === undefined) noScopeRows += 1;
      planned.push({ ...outcome.planned, duplicate });
      if (preview.length < PREVIEW_ROWS) preview.push({ row: row.rowNumber, status: duplicate ? 'DUPLICATE' : 'OK', values: outcome.shown, errors: [] });
    }
    return this.buildValidation(input.rows.length, errorRows, errors, planned, duplicateRowNumbers, preview, this.summarize(warnings, planned, noScopeRows));
  }

  /** Cảnh báo từng dòng (tối đa `MAX_ROW_WARNINGS`) và hai dòng tổng hợp: lớp cần xác nhận hoàn thành, lớp chưa có phạm vi. */
  private summarize(rowWarnings: string[], planned: PlannedRow[], noScopeRows: number): string[] {
    const toWrite = planned.filter((p) => !(this.duplicatePolicy === 'SKIP' && p.duplicate));
    const needConfirm = toWrite.filter((p) => !p.input.completed).length;
    const lines = rowWarnings.slice(0, MAX_ROW_WARNINGS);
    if (rowWarnings.length > MAX_ROW_WARNINGS) lines.push(`… và ${rowWarnings.length - MAX_ROW_WARNINGS} cảnh báo khác`);
    if (needConfirm > 0) lines.push(`${needConfirm} lớp cần xác nhận hoàn thành (loại hình có liên kết hồ sơ được nhập với "Đã hoàn thành = Không"; bổ sung Chuyên ngành/Loại bằng ở form lớp)`);
    if (noScopeRows > 0) lines.push(`${noScopeRows} dòng chưa có Phạm vi học — sẽ báo thiếu ở Kiểm tra dữ liệu báo cáo năm`);
    return lines;
  }

  private buildValidation(
    totalRows: number, errorRows: number, errors: RowIssue[], planned: PlannedRow[], duplicateRowNumbers: number[], preview: PreviewRow[], warnings: string[],
  ): Validation {
    const toWrite = planned.filter((p) => !(this.duplicatePolicy === 'SKIP' && p.duplicate));
    return {
      errors, duplicateRowNumbers, warnings, preview,
      counts: {
        totalRows, validRows: totalRows - errorRows, errorRows, duplicateRows: duplicateRowNumbers.length,
        toCreate: toWrite.length, toUpdate: 0, unchanged: 0,
      },
      write: async (tx, context: ImportWriteContext, actor: ImportActorInfo, importJobId: number, beforeRow?: BeforeRowHook): Promise<ImportCounts> => {
        const prepared = new Map<string, SyncPrepared>();
        let index = 0;
        for (const row of toWrite) {
          index += 1;
          context.markRow(row.rowNumber);
          await beforeRow?.({ index, rowNumber: row.rowNumber });
          try {
            if (isLinkTypeCode(row.type.code) && !prepared.has(row.type.code)) prepared.set(row.type.code, await prepareSync(tx, row.type.code));
            await createCourseInTx(tx, actor.id, row.input, { importJobId, prepared: prepared.get(row.type.code), type: row.type });
          } catch (error) {
            if (error instanceof AppError && error.status < 500) throw new RowWriteError(describeRecordError(error), row.rowNumber, undefined, undefined, 'DATA');
            throw error;
          }
        }
        return { created: toWrite.length, updated: 0, unchanged: 0, skipped: planned.length - toWrite.length };
      },
    };
  }
}

/** Bộ xử lý nhập tệp Excel thống kê đào tạo cũ (NHAP TT); chỉ thêm mới (như nhập lớp theo biểu mẫu). */
export const createNhapTtHandler = (duplicatePolicy: 'SKIP' | 'ALLOW'): TargetHandler => new NhapTtHandler(duplicatePolicy);
