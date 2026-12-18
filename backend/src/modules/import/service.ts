import type { AppConfig } from '../../config';
import { getDb } from '../../db/connection';
import type { ImportMode, ImportStatus, ImportTarget } from '../../db/schema';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { ImportActor, ImportAdapter, runImportWithSafety } from '../../lib/import-safety';
import type { ImportOutcome } from '../../lib/import-safety';
import { PageParams, toPage } from '../../lib/pagination';
import type { Logger } from 'pino';
import { buildErrorFile } from './error-file';
import { createEmployeeHandler } from './employee-importer';
import { createCatalogHandler, requireCatalogImportMode } from './catalog-importer';
import { createFunctionHandler, requireFunctionImportMode } from './function-importer';
import { createNhapTtHandler } from './nhaptt-importer';
import { NHAP_TT_CODE, NHAP_TT_NAME } from './nhaptt-columns';
import { readNhapTtUpload } from './nhaptt-reader';
import { createTrainingHandler, requireTrainingImportMode } from './training-importer';
import type { ImportColumn } from './columns';
import {
  createImportJob, findImportJob, ImportJob, readSessionResult, readSessionRows,
} from './jobs';
import type { ImportTestHooks, StoredResult, TargetHandler, ValidateInput, Validation } from './types';
import { CATALOG_IDENTITY, MB, normalizeLabel, readXlsxUpload, STAFF_CODE_KEY, STAFF_IDENTITY } from './xlsx-reader';
import type { ParsedSheet, SheetColumn, UploadedXlsx } from './xlsx-reader';

export type ApiTarget = 'employees' | 'function' | 'catalog' | 'training';
export const MAX_CONCURRENT_VALIDATIONS = 2;
/** Số lỗi trả trong response kiểm tra; toàn bộ (đến giới hạn lưu) nằm trong `result.json`. */
const MAX_RESPONSE_ERRORS = 1000;
const MAX_STORED_ERRORS = 20_000;

const DB_TARGETS: Record<ApiTarget, ImportTarget> = { employees: 'EMPLOYEE', function: 'FUNCTION_RECORD', catalog: 'CATALOG', training: 'TRAINING' };
const API_TARGETS: Record<ImportTarget, ApiTarget> = { EMPLOYEE: 'employees', FUNCTION_RECORD: 'function', CATALOG: 'catalog', TRAINING: 'training' };
export const toDbTarget = (target: ApiTarget): ImportTarget => DB_TARGETS[target];
/** Câu 409 `IMPORT_DEFINITION_CHANGED` theo đối tượng nhập (danh mục không phải "chức năng"). */
const definitionChangedMessage = (job: { target: ImportTarget }): string =>
  toApiTarget(job.target) === 'catalog' ? 'Danh mục đã bị xóa hoặc thay đổi, vui lòng kiểm tra lại' : 'Định nghĩa chức năng đã thay đổi, vui lòng kiểm tra lại';

export const toApiTarget = (target: ImportTarget): ApiTarget => API_TARGETS[target];

export interface ImportParams {
  target: ApiTarget;
  functionId?: number;
  catalogId?: number;
  /** Mã loại hình đào tạo (bắt buộc khi `target = training`). */
  trainingType?: string;
  mode: ImportMode;
  duplicatePolicy: 'SKIP' | 'ALLOW';
}

export interface ImportDeps {
  config: AppConfig;
  logger: Logger;
  testHooks?: ImportTestHooks;
}

const hooksOf = (deps: Pick<ImportDeps, 'testHooks'>): ImportTestHooks =>
  process.env.NODE_ENV === 'test' ? (deps.testHooks ?? {}) : {};

/** Quyền theo chế độ: USER chỉ `CREATE`. */
export function assertModeAllowed(role: string, mode: ImportMode): void {
  if (mode !== 'CREATE' && role !== 'ADMIN') throw forbidden('Chỉ quản trị viên được nhập ở chế độ cập nhật');
}

/** Bộ xử lý theo đối tượng nhập; định nghĩa hiện hành được nạp mỗi lần gọi. */
export async function loadHandler(params: ImportParams): Promise<TargetHandler> {
  if (params.target === 'catalog') {
    requireCatalogImportMode(params.mode, params.duplicatePolicy);
    if (params.catalogId === undefined) throw badRequest('Thiếu catalogId', { catalogId: 'catalogId là bắt buộc khi nhập danh mục' });
    return createCatalogHandler(params.catalogId);
  }
  if (params.target === 'function') {
    requireFunctionImportMode(params.mode);
    if (params.functionId === undefined) throw badRequest('Thiếu functionId', { functionId: 'functionId là bắt buộc khi nhập chức năng' });
    return createFunctionHandler(params.functionId, params.duplicatePolicy);
  }
  if (params.target === 'training') {
    requireTrainingImportMode(params.mode);
    if (params.trainingType === undefined) throw badRequest('Thiếu trainingType', { trainingType: 'trainingType là bắt buộc khi nhập lớp đào tạo' });
    if (params.trainingType === NHAP_TT_CODE) return createNhapTtHandler(params.duplicatePolicy);
    return createTrainingHandler(params.trainingType, params.duplicatePolicy);
  }
  return createEmployeeHandler(params.mode);
}

/** Nhập biểu ghi danh mục chỉ dành cho ADMIN. */
export function assertTargetAllowed(role: string, target: ApiTarget | ImportTarget): void {
  if ((target === 'catalog' || target === 'CATALOG') && role !== 'ADMIN') throw forbidden('Chỉ quản trị viên được nhập biểu ghi danh mục');
}

// ---------------------------------------------------------------- kiểm tra tệp

let activeValidations = 0;

/** Biểu mẫu không đúng đối tượng/chức năng → 400 (không tạo phiên). */
function checkMeta(meta: Record<string, string>, handler: TargetHandler): void {
  if (meta.target && meta.target !== handler.metaTarget) {
    throw new AppError(400, 'TEMPLATE_MISMATCH', 'Biểu mẫu không đúng đối tượng/chức năng đã chọn');
  }
  if (handler.functionCode && meta.functionCode && meta.functionCode !== handler.functionCode) {
    throw new AppError(400, 'TEMPLATE_MISMATCH', 'Biểu mẫu không đúng đối tượng/chức năng đã chọn');
  }
  if (handler.catalogCode && meta.catalogCode && meta.catalogCode !== handler.catalogCode) {
    throw new AppError(400, 'TEMPLATE_MISMATCH', 'Biểu mẫu không đúng danh mục đã chọn');
  }
  if (handler.trainingType !== undefined) checkTrainingMeta(meta, handler);
}

/** Biểu mẫu lớp đào tạo: đúng loại hình và đúng định nghĩa hiện hành (đổi cấu hình liên kết/trường → phải tải mẫu mới). */
function checkTrainingMeta(meta: Record<string, string>, handler: TargetHandler): void {
  if (meta.trainingType && meta.trainingType !== handler.trainingType) {
    throw new AppError(400, 'TEMPLATE_MISMATCH', 'Biểu mẫu không đúng loại hình đào tạo đã chọn. Hãy tải biểu mẫu mới');
  }
  if (meta.definitionHash && meta.definitionHash !== handler.definitionHash) {
    throw new AppError(400, 'TEMPLATE_MISMATCH', 'Định nghĩa biểu mẫu đã thay đổi. Hãy tải biểu mẫu mới');
  }
}

/** Tệp chỉ có hàng nhãn: ánh xạ nhãn (đã chuẩn hóa) về mã kỹ thuật để các bước sau chỉ dùng mã kỹ thuật. */
export function alignColumns(sheet: ParsedSheet, columns: ImportColumn[]): ValidateInput {
  if (sheet.hasTechnicalRow) return { columns: sheet.columns, rows: sheet.rows };
  const byLabel = new Map(columns.map((c) => [normalizeLabel(c.label), c.key]));
  const rename = new Map<string, string>();
  const aligned: SheetColumn[] = sheet.columns.map((column) => {
    const key = byLabel.get(column.key) ?? column.key;
    rename.set(column.key, key);
    return { ...column, key };
  });
  const rows = sheet.rows.map((row) => ({
    rowNumber: row.rowNumber,
    cells: Object.fromEntries(Object.entries(row.cells).map(([key, value]) => [rename.get(key) ?? key, value])),
  }));
  return { columns: aligned, rows };
}

export interface ValidateResponse {
  importId: string;
  status: ImportStatus;
  target: ApiTarget;
  mode: ImportMode;
  duplicatePolicy: 'SKIP' | 'ALLOW';
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  toCreate: number;
  toUpdate: number;
  unchanged: number;
  warnings: string[];
  errors: Validation['errors'];
  errorsTruncated: boolean;
  preview: Validation['preview'];
}

export interface ValidateRequest {
  actor: { id: number; role: string };
  file: UploadedXlsx;
  params: ImportParams;
}

/** `POST /api/imports/validate`: đọc tệp → kiểm tra từng dòng → lưu phiên. Không ghi bảng nghiệp vụ, không sao lưu. */
export async function validateUpload(request: ValidateRequest, deps: ImportDeps): Promise<ValidateResponse> {
  const { actor, file, params } = request;
  const { config } = deps;
  if (params.target === 'training') requireTrainingImportMode(params.mode);
  assertModeAllowed(actor.role, params.mode);
  assertTargetAllowed(actor.role, params.target);
  const handler = await loadHandler(params);
  if (activeValidations >= MAX_CONCURRENT_VALIDATIONS) {
    throw new AppError(429, 'IMPORT_BUSY', 'Hệ thống đang xử lý tệp khác, vui lòng thử lại');
  }
  activeValidations += 1;
  try {
    await hooksOf(deps).duringValidate?.();
    const limits = { maxRows: config.importMaxRows, maxBytes: config.importMaxMb * MB };
    const sheet = params.target === 'training' && params.trainingType === NHAP_TT_CODE
      ? await readNhapTtUpload(file, limits)
      : await readXlsxUpload(file, { ...limits, identity: params.target === 'catalog' ? CATALOG_IDENTITY : STAFF_IDENTITY });
    checkMeta(sheet.meta, handler);
    const aligned = alignColumns(sheet, handler.columns);
    handler.checkStructure(aligned.columns);
    const validation = await handler.validate(aligned);

    const warnings = [...validation.warnings];
    if (sheet.meta.definitionHash && sheet.meta.definitionHash !== handler.definitionHash) {
      warnings.push('Biểu mẫu cũ, định nghĩa đã thay đổi');
    }
    const stored: StoredResult = {
      hasTechnicalRow: sheet.hasTechnicalRow,
      errors: validation.errors.slice(0, MAX_STORED_ERRORS),
      errorsTruncated: validation.errors.length > MAX_STORED_ERRORS,
      duplicateRows: validation.duplicateRowNumbers,
      duplicateReasons: validation.duplicateReasons,
      warnings,
      preview: validation.preview,
    };
    const { counts } = validation;
    const job = await createImportJob(config, {
      userId: actor.id,
      target: toDbTarget(params.target),
      functionId: params.functionId ?? null,
      catalogId: params.catalogId ?? null,
      trainingType: params.trainingType ?? null,
      mode: params.mode,
      duplicatePolicy: params.duplicatePolicy,
      originalName: file.originalname,
      definitionHash: handler.definitionHash,
      source: file.buffer,
      sheet: { columns: aligned.columns, rows: aligned.rows },
      result: stored,
      counts: {
        total_rows: counts.totalRows, valid_rows: counts.validRows, error_rows: counts.errorRows,
        duplicate_rows: counts.duplicateRows,
      },
    });
    return {
      importId: job.uuid,
      status: job.status,
      target: params.target,
      mode: params.mode,
      duplicatePolicy: params.duplicatePolicy,
      ...counts,
      warnings,
      errors: validation.errors.slice(0, MAX_RESPONSE_ERRORS),
      errorsTruncated: validation.errors.length > MAX_RESPONSE_ERRORS,
      preview: validation.preview,
    };
  } finally {
    activeValidations -= 1;
  }
}

// ---------------------------------------------------------------- xác nhận

/** Kiểm tra lại với DB hiện tại rồi ghi đúng kết quả kiểm tra đó (chạy trong transaction của `runImportWithSafety`). */
function createAdapter(config: AppConfig, actor: ImportActor, hooks: ImportTestHooks): ImportAdapter {
  let validation: Validation | undefined;
  return {
    async revalidate(job) {
      const sheet = readSessionRows(config, job.uuid);
      let handler: TargetHandler;
      try {
        handler = await loadHandlerForJob(job);
      } catch (error) {
        if (error instanceof AppError && (error.status === 404 || DEFINITION_GONE_CODES.has(error.code))) {
          throw conflict(definitionChangedMessage(job), undefined, 'IMPORT_DEFINITION_CHANGED');
        }
        throw error;
      }
      if (job.definition_hash && handler.definitionHash !== job.definition_hash) {
        throw conflict(definitionChangedMessage(job), undefined, 'IMPORT_DEFINITION_CHANGED');
      }
      validation = await handler.validate(sheet);
      if (validation.errors.length > 0) {
        throw conflict(
          `Dữ liệu đã thay đổi từ lúc kiểm tra, hiện còn ${validation.counts.errorRows} dòng lỗi, vui lòng kiểm tra lại`,
          { errors: validation.errors.slice(0, 100) },
          'IMPORT_DATA_CHANGED',
        );
      }
    },
    async writeRows(tx, context, job) {
      if (!validation) throw new Error('Chưa kiểm tra lại phiên nhập trước khi ghi');
      return validation.write(tx, context, { id: actor.id, role: actor.role }, job.id, hooks.beforeRow);
    },
  };
}

const DEFINITION_GONE_CODES = new Set(['IMPORT_NOT_SUPPORTED', 'TRAINING_LINK_UNAVAILABLE', 'TRAINING_TYPE_INACTIVE']);

async function loadHandlerForJob(job: ImportJob): Promise<TargetHandler> {
  return loadHandler({
    target: toApiTarget(job.target),
    functionId: job.function_id ?? undefined,
    catalogId: job.catalog_id ?? undefined,
    trainingType: job.training_type ?? undefined,
    mode: job.mode,
    duplicatePolicy: job.duplicate_policy,
  });
}

/** `POST /api/imports/:id/commit`: chỉ người tạo phiên; mọi bước an toàn do `runImportWithSafety`. */
export async function commitImport(uuid: string, actor: ImportActor, deps: ImportDeps): Promise<ImportOutcome> {
  const job = await findImportJob(uuid);
  if (!job || job.user_id !== actor.id) throw notFound('Không tìm thấy phiên nhập');
  assertTargetAllowed(actor.role, job.target);
  const hooks = hooksOf(deps);
  return runImportWithSafety(uuid, actor, createAdapter(deps.config, actor, hooks), {
    config: deps.config, logger: deps.logger, testHooks: hooks.safety,
  });
}

// ---------------------------------------------------------------- xem phiên, lịch sử, tệp lỗi

interface Viewer {
  id: number;
  role: string;
}

/** Phiên của chính người xem, hoặc của người khác khi là ADMIN; còn lại 404. */
export async function requireVisibleJob(uuid: string, viewer: Viewer): Promise<ImportJob> {
  const job = await findImportJob(uuid);
  if (!job || (job.user_id !== viewer.id && viewer.role !== 'ADMIN')) throw notFound('Không tìm thấy phiên nhập');
  return job;
}

function readStoredResult(config: AppConfig, uuid: string): StoredResult | null {
  try {
    return readSessionResult<StoredResult>(config, uuid);
  } catch (error) {
    if (error instanceof AppError && error.code === 'IMPORT_FILES_GONE') return null;
    throw error;
  }
}

const jobSummary = (job: ImportJob) => ({
  id: job.uuid,
  target: toApiTarget(job.target),
  functionId: job.function_id,
  catalogId: job.catalog_id,
  trainingType: job.training_type,
  mode: job.mode,
  duplicatePolicy: job.duplicate_policy,
  fileName: job.original_name,
  status: job.status,
  totalRows: job.total_rows,
  validRows: job.valid_rows,
  errorRows: job.error_rows,
  duplicateRows: job.duplicate_rows,
  created: job.created_count,
  updated: job.updated_count,
  unchanged: job.unchanged_count,
  skipped: job.skipped_count,
  createdAt: job.created_at,
  expiresAt: job.expires_at,
  committedAt: job.committed_at,
  finishedAt: job.finished_at,
});

export async function getImportDetail(config: AppConfig, job: ImportJob, viewer: Viewer, params: PageParams) {
  const stored = readStoredResult(config, job.uuid);
  const errors = [...(stored?.errors ?? [])];
  if (stored?.commitError) {
    const { row, column, key, message } = stored.commitError;
    errors.push({ row: row ?? 0, column: column ?? '', key: key ?? '', label: '', value: null, message: `Lỗi khi ghi: ${message}` });
  }
  return {
    ...jobSummary(job),
    backupId: job.backup_id,
    failedRow: job.failed_row,
    rollbackMethod: job.rollback_method,
    message: job.message,
    // Đường dẫn bản sao lưu chỉ trả cho ADMIN (PLAN 5.9.5).
    ...(viewer.role === 'ADMIN' ? { backupPath: job.backup_path } : {}),
    warnings: stored?.warnings ?? [],
    filesAvailable: stored !== null,
    errors: toPage(errors.slice(params.offset, params.offset + params.pageSize), errors.length, params),
  };
}

export interface HistoryFilter {
  userId?: number;
  target?: ApiTarget;
  status?: ImportStatus;
  /** `YYYY-MM-DD` giờ VN, tính cả ngày đó. */
  from?: string;
  to?: string;
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const vnDayStartIso = (ymd: string, plusDays = 0): string => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + plusDays) - VN_OFFSET_MS).toISOString();
};

export async function listImports(viewer: Viewer, filter: HistoryFilter, params: PageParams) {
  let query = getDb()
    .selectFrom('import_jobs as j')
    .innerJoin('users as u', 'u.id', 'j.user_id')
    .leftJoin('functions as f', 'f.id', 'j.function_id')
    .leftJoin('lookup_catalogs as c', 'c.id', 'j.catalog_id')
    .leftJoin('lookup_items as t', (join) => join.onRef('t.code', '=', 'j.training_type').on('t.type', '=', 'LOAI_HINH_DAO_TAO').on('t.deleted_at', 'is', null));
  if (viewer.role !== 'ADMIN') query = query.where('j.user_id', '=', viewer.id);
  else if (filter.userId !== undefined) query = query.where('j.user_id', '=', filter.userId);
  if (filter.target) query = query.where('j.target', '=', toDbTarget(filter.target));
  if (filter.status) query = query.where('j.status', '=', filter.status);
  if (filter.from) query = query.where('j.created_at', '>=', vnDayStartIso(filter.from));
  if (filter.to) query = query.where('j.created_at', '<', vnDayStartIso(filter.to, 1));
  const { total } = await query.select((eb) => eb.fn.countAll<number>().as('total')).executeTakeFirstOrThrow();
  const rows = await query
    .selectAll('j')
    .select(['u.full_name as user_name', 'f.name as function_name', 'c.name as catalog_name', 't.name as training_type_name'])
    .orderBy('j.created_at', 'desc')
    .orderBy('j.id', 'desc')
    .limit(params.pageSize)
    .offset(params.offset)
    .execute();
  const data = rows.map((row) => ({
    ...jobSummary(row),
    user: { id: row.user_id, fullName: row.user_name },
    functionName: row.function_name,
    catalogName: row.catalog_name,
    trainingTypeName: row.training_type === NHAP_TT_CODE ? NHAP_TT_NAME : row.training_type_name,
  }));
  return toPage(data, Number(total), params);
}

/** Tệp lỗi của phiên; 410 khi thư mục phiên đã được dọn. */
export async function buildJobErrorFile(config: AppConfig, job: ImportJob): Promise<Buffer> {
  const sheet = readSessionRows(config, job.uuid);
  const result = readSessionResult<StoredResult>(config, job.uuid);
  let handler: TargetHandler | undefined;
  try {
    handler = await loadHandlerForJob(job);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
  }
  // Định nghĩa không còn dùng được (vd chức năng đã xóa): vẫn trả tệp lỗi với các cột có trong tệp gốc.
  const columns: ImportColumn[] = handler?.columns
    ?? sheet.columns.map((c) => ({ key: c.key, label: c.label || c.key, kind: 'text' as const, required: c.key === STAFF_CODE_KEY }));
  return buildErrorFile({
    target: toApiTarget(job.target),
    functionCode: handler?.functionCode,
    catalogCode: handler?.catalogCode,
    trainingType: handler?.trainingType,
    definitionHash: handler?.trainingType === undefined ? undefined : handler.definitionHash,
    columns,
    maxRows: config.importMaxRows,
    rows: sheet.rows,
    result,
    duplicatePolicy: job.duplicate_policy,
    rolledBack: job.status === 'ROLLED_BACK',
  });
}

