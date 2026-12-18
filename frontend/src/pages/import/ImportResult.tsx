import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ComponentType } from 'react';
import { CircleCheck, Clock, Copy, Equal, Info, Loader2, Plus, RefreshCw, Rows3, XCircle } from 'lucide-react';
import { isApiError, isGateError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { commitImport, downloadErrorFile, fetchImportDetail, type ImportDetail, type PreviewRow, type PreviewStatus, type ValidateResult } from '../../api/imports';
import { saveBlob } from '../../api/download';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Card } from '../../components/ui/Card';
import { KpiCard } from '../../components/ui/KpiCard';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../utils/cn';
import { formatNumber } from '../../utils/format';
import { ImportErrorsTable } from './ImportErrorsTable';
import { ImportOutcomeView, type Outcome } from './ImportOutcome';
import { needConfirmCount, NhapTtPreviewTable, WarningsBlock } from './NhapTtPreview';

/** Phiên kiểm tra hết hạn sau 30 phút kể từ lúc nhận kết quả. */
export const SESSION_TTL_S = 30 * 60;
/** Quá mốc này, chữ tiến trình đổi từ "sao lưu" sang "ghi" (chỉ là ước lượng — backend không báo pha). */
export const BACKUP_PHASE_S = 5;
export const LARGE_FILE_ROWS = 2000;
const RECHECK_ATTEMPTS = 3;
let recheckDelayMs = 5_000;
/** Chỉnh khoảng chờ giữa các lần kiểm tra lại sau khi mất kết nối (dùng trong kiểm thử). */
export const setRecheckDelay = (ms: number): void => {
  recheckDelayMs = ms;
};

export const BACKUP_NOTICE = 'Hệ thống sẽ sao lưu toàn bộ dữ liệu trước khi ghi và tạm dừng thao tác lưu của mọi người trong khoảng ≤ 20 giây.';

const PREVIEW_LABEL: Record<PreviewStatus, string> = { OK: 'Hợp lệ', ERROR: 'Lỗi', DUPLICATE: 'Trùng — bỏ qua', CREATE: 'Thêm mới', UPDATE: 'Cập nhật', UNCHANGED: 'Không đổi' };

const PREVIEW_TONE: Record<PreviewStatus, BadgeTone> = { OK: 'success', ERROR: 'danger', DUPLICATE: 'warn', CREATE: 'info', UPDATE: 'info', UNCHANGED: 'neutral' };

export const progressLabel = (elapsedS: number): string => (elapsedS < BACKUP_PHASE_S ? 'Đang sao lưu dữ liệu…' : 'Đang ghi dữ liệu…');
const formatClock = (seconds: number): string => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

function useCountdown(totalS: number, active: boolean): number {
  const [left, setLeft] = useState(totalS);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return left;
}

function useElapsed(active: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!active) return;
    setElapsed(0);
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return elapsed;
}

/** Số dòng sẽ ghi: hồ sơ = thêm + cập nhật; chức năng = thêm mới. */
export const rowsToWrite = (result: Pick<ValidateResult, 'target' | 'toCreate' | 'toUpdate'>): number =>
  result.target === 'employees' ? result.toCreate + result.toUpdate : result.toCreate;

/** Số liệu nhập danh mục (UI-SPEC 20.8): tổng, sẽ thêm, bỏ qua do trùng, lỗi. */
function catalogCards(result: ValidateResult) {
  return [
    { label: 'Tổng số dòng', value: result.totalRows, icon: Rows3, tone: 'neutral' as const },
    { label: 'Dòng sẽ thêm', value: result.toCreate, icon: Plus, tone: 'success' as const },
    { label: 'Bỏ qua do trùng', value: result.duplicateRows, icon: Copy, tone: 'warn' as const },
    { label: 'Dòng lỗi', value: result.errorRows, icon: XCircle, tone: result.errorRows > 0 ? ('danger' as const) : ('neutral' as const) },
  ];
}

function StatCards({ result }: { result: ValidateResult }) {
  const cards: Array<{ label: string; value: number; icon: ComponentType<{ className?: string }>; tone: BadgeTone }> = result.target === 'catalog' || result.target === 'training' ? catalogCards(result) : [];
  if (cards.length === 0) cards.push(...defaultCards(result));
  return (
    <ul className={cn('grid grid-cols-2 gap-3', result.target === 'catalog' || result.target === 'training' ? 'lg:grid-cols-4' : 'sm:grid-cols-4 2xl:grid-cols-7')} aria-label="Số liệu kiểm tra">
      {cards.map((card) => (
        <li key={card.label}>
          <KpiCard label={card.label} value={formatNumber(card.value)} icon={card.icon} tone={card.tone} className="h-full !p-4" />
        </li>
      ))}
    </ul>
  );
}

function defaultCards(result: ValidateResult): Array<{ label: string; value: number; icon: ComponentType<{ className?: string }>; tone: BadgeTone }> {
  const cards: Array<{ label: string; value: number; icon: ComponentType<{ className?: string }>; tone: BadgeTone }> = [
    { label: 'Tổng dòng', value: result.totalRows, icon: Rows3, tone: 'neutral' },
    { label: 'Hợp lệ', value: result.validRows, icon: CircleCheck, tone: 'success' },
    { label: 'Lỗi', value: result.errorRows, icon: XCircle, tone: result.errorRows > 0 ? 'danger' : 'neutral' },
    { label: 'Trùng', value: result.duplicateRows, icon: Copy, tone: result.duplicateRows > 0 ? 'warn' : 'neutral' },
    { label: 'Thêm mới', value: result.toCreate, icon: Plus, tone: 'info' },
    ...(result.target === 'employees'
      ? [{ label: 'Cập nhật', value: result.toUpdate, icon: RefreshCw, tone: 'info' as const }, { label: 'Không đổi', value: result.unchanged, icon: Equal, tone: 'neutral' as const }]
      : []),
  ];
  return cards;
}

const CATALOG_PREVIEW: Record<PreviewStatus, { label: string; tone: BadgeTone }> = {
  OK: { label: 'Sẽ thêm', tone: 'success' },
  DUPLICATE: { label: 'Bỏ qua — trùng', tone: 'warn' },
  ERROR: { label: 'Lỗi', tone: 'danger' },
  CREATE: { label: 'Sẽ thêm', tone: 'success' },
  UPDATE: { label: 'Cập nhật', tone: 'info' },
  UNCHANGED: { label: 'Không đổi', tone: 'neutral' },
};

/** Bảng xem trước nhập danh mục: Dòng · Mã · Tên · Kết quả · Lý do (UI-SPEC 20.8). */
function CatalogPreviewTable({ rows, totalRows }: { rows: PreviewRow[]; totalRows: number }) {
  if (rows.length === 0) return null;
  return (
    <Card className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="p-2 text-left font-medium text-ink-600">Xem trước nhập danh mục</caption>
        <thead className="bg-surface-muted text-xs font-semibold text-ink-600">
          <tr>
            <th scope="col" className="px-2 py-1">Dòng</th>
            <th scope="col" className="px-2 py-1">Mã</th>
            <th scope="col" className="px-2 py-1">Tên</th>
            <th scope="col" className="px-2 py-1">Kết quả</th>
            <th scope="col" className="px-2 py-1">Lý do</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.row} className="border-t border-line align-top">
              <td className="px-2 py-1">{row.row}</td>
              <td className="px-2 py-1 font-mono">{row.values.code ?? '—'}</td>
              <td className="px-2 py-1">{row.values.name ?? '—'}</td>
              <td className="px-2 py-1 whitespace-nowrap"><Badge tone={CATALOG_PREVIEW[row.status].tone}>{CATALOG_PREVIEW[row.status].label}</Badge></td>
              <td className="px-2 py-1">{row.errors.join('; ') || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {totalRows > rows.length && <p className="px-2 py-1 text-sm text-ink-600">Chỉ hiện {rows.length} dòng đầu.</p>}
    </Card>
  );
}

const TRAINING_PREVIEW_COLUMNS: Array<{ key: string; header: string }> = [
  { key: 'staffCode', header: 'Mã CBVC' },
  { key: 'className', header: 'Tên lớp' },
  { key: 'startDate', header: 'Ngày bắt đầu' },
  { key: 'completed', header: 'Hoàn thành' },
];

/** Bảng xem trước nhập lớp đào tạo: Dòng · Mã CBVC · Tên lớp · Ngày bắt đầu · Hoàn thành · Kết quả · Lý do (UI-SPEC 23.1). */
function TrainingPreviewTable({ rows, totalRows }: { rows: PreviewRow[]; totalRows: number }) {
  if (rows.length === 0) return null;
  return (
    <Card className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="p-2 text-left font-medium text-ink-600">Xem trước nhập đào tạo, bồi dưỡng</caption>
        <thead className="bg-surface-muted text-xs font-semibold text-ink-600">
          <tr>
            <th scope="col" className="px-2 py-1">Dòng</th>
            {TRAINING_PREVIEW_COLUMNS.map((column) => <th key={column.key} scope="col" className="px-2 py-1">{column.header}</th>)}
            <th scope="col" className="px-2 py-1">Kết quả</th>
            <th scope="col" className="px-2 py-1">Lý do</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.row} className="border-t border-line align-top">
              <td className="px-2 py-1">{row.row}</td>
              {TRAINING_PREVIEW_COLUMNS.map((column) => <td key={column.key} className="px-2 py-1">{row.values[column.key] ?? '—'}</td>)}
              <td className="px-2 py-1 whitespace-nowrap"><Badge tone={CATALOG_PREVIEW[row.status].tone}>{CATALOG_PREVIEW[row.status].label}</Badge></td>
              <td className="px-2 py-1">{row.errors.join('; ') || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {totalRows > rows.length && <p className="px-2 py-1 text-sm text-ink-600">Chỉ hiện {rows.length} dòng đầu.</p>}
    </Card>
  );
}

function PreviewTable({ rows }: { rows: PreviewRow[] }) {
  if (rows.length === 0) return null;
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row.values)))];
  return (
    <Card className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="p-2 text-left font-medium text-ink-600">Xem trước {rows.length} dòng đầu</caption>
        <thead className="bg-surface-muted text-xs font-semibold text-ink-600">
          <tr>
            <th scope="col" className="px-2 py-1">Dòng</th>
            <th scope="col" className="px-2 py-1">Trạng thái</th>
            {keys.map((key) => <th key={key} scope="col" className="px-2 py-1">{key}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.row} className="border-t border-line align-top">
              <td className="px-2 py-1">{row.row}</td>
              <td className="px-2 py-1 whitespace-nowrap"><Badge tone={PREVIEW_TONE[row.status]} title={row.errors.join('; ') || undefined}>{PREVIEW_LABEL[row.status]}</Badge></td>
              {keys.map((key) => <td key={key} className="px-2 py-1">{row.values[key] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

interface ConfirmProps {
  result: ValidateResult;
  /** Nhập đào tạo: tên chức năng đích để nhắc ghi vào hồ sơ. */
  trainingTargetName?: string | null;
  /** Nhập tệp NHAP TT: lớp có liên kết hồ sơ vào ở trạng thái chưa hoàn thành. */
  nhapTt?: boolean;
  fileName: string;
  onCancel: () => void;
  onConfirm: () => void;
}

function ConfirmDialog({ result, trainingTargetName, nhapTt, fileName, onCancel, onConfirm }: ConfirmProps) {
  const skipped = result.duplicatePolicy === 'SKIP' ? result.duplicateRows : 0;
  return (
    <Modal
      title="Xác nhận nhập dữ liệu"
      role="alertdialog"
      onClose={onCancel}
      footer={
        <>
          <Button onClick={onCancel}>Hủy</Button>
          <Button variant="primary" onClick={onConfirm}>Nhập dữ liệu</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>
          Sẽ thêm mới {formatNumber(result.toCreate)}
          {result.target === 'employees' && <>, cập nhật {formatNumber(result.toUpdate)}</>}, bỏ qua {formatNumber(skipped)} (trùng). Tệp: {fileName}
        </p>
        {trainingTargetName && <p>Các lớp đã hoàn thành sẽ tự ghi vào &quot;{trainingTargetName}&quot; của từng người.</p>}
        {nhapTt && <p>Lớp Đào tạo chuyên môn, Lý luận chính trị, Chứng chỉ quản lý sẽ ở trạng thái &quot;Chưa hoàn thành&quot; — chưa ghi vào hồ sơ nhân sự cho tới khi bạn xác nhận từng lớp.</p>}
        <Callout tone="info" icon={<Info className="h-5 w-5" />}>{BACKUP_NOTICE}</Callout>
        {result.totalRows > LARGE_FILE_ROWS && <Callout tone="warn">Tệp lớn: nên nhập ngoài giờ cao điểm.</Callout>}
      </div>
    </Modal>
  );
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Từ chi tiết phiên (sau khi mất kết nối) suy ra kết quả; `null` nếu vẫn đang chạy. */
function outcomeFromDetail(detail: ImportDetail): Outcome | null {
  switch (detail.status) {
    case 'COMMITTED':
      return { kind: 'success', result: { created: detail.created, updated: detail.updated, unchanged: detail.unchanged, skipped: detail.skipped, backupId: detail.backupId ?? '' } };
    case 'ROLLED_BACK':
    case 'FAILED':
      return { kind: 'rolledBack', systemError: detail.status === 'FAILED', row: detail.failedRow === null ? '' : String(detail.failedRow), column: '', message: detail.message ?? 'Nhập thất bại, dữ liệu đã được khôi phục.', backupId: detail.backupId ?? '', canDownloadErrors: detail.filesAvailable };
    case 'RESTORE_FAILED':
      return { kind: 'restoreFailed', backupPath: detail.backupPath };
    case 'EXPIRED':
      return { kind: 'expired' };
    default:
      return null;
  }
}

interface Props {
  result: ValidateResult;
  file: File;
  /** Về bước ② (giữ các tùy chọn đã chọn). */
  onBack: () => void;
  /** Cập nhật số liệu khi dữ liệu đổi giữa 2 bước. */
  onResult: (result: ValidateResult) => void;
  /** Nhập danh mục: danh mục đích (cho liên kết ở kết quả). */
  catalog?: { code: string; name: string };
  /** Nhập đào tạo: loại hình và chức năng đích (null nếu loại hình không liên kết). */
  training?: { targetName: string | null; nhapTt?: boolean };
}

/** Bước ③: kết quả kiểm tra, xác nhận nhập, tiến trình và kết quả cuối. */
export function ImportResult({ result, file, onBack, onResult, catalog, training }: Props) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const secondsLeft = useCountdown(SESSION_TTL_S, outcome === null && !committing);
  const expired = secondsLeft === 0;
  const elapsed = useElapsed(committing);
  const toWrite = rowsToWrite(result);
  const locked = result.errorRows > 0 || expired || toWrite === 0;

  useEffect(() => {
    if (!committing) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [committing]);

  const refreshCaches = useCallback(() => {
    for (const key of ['employees', 'employee', 'records', 'stats', 'employee-by-code', 'audit', 'lookup-catalogs', 'admin-lookups', 'lookups', 'training-courses', 'training']) void queryClient.invalidateQueries({ queryKey: [key] });
  }, [queryClient]);

  const recheckAfterDisconnect = useCallback(async () => {
    setOutcome({ kind: 'unknown', checking: true });
    for (let attempt = 0; attempt < RECHECK_ATTEMPTS; attempt += 1) {
      await sleep(recheckDelayMs);
      try {
        const next = outcomeFromDetail(await fetchImportDetail(result.importId, 1, 1));
        if (next) {
          if (next.kind === 'success') refreshCaches();
          if (mounted.current) setOutcome(next);
          return;
        }
      } catch {
        /* vẫn mất mạng: thử tiếp */
      }
    }
    if (mounted.current) setOutcome({ kind: 'unknown', checking: false, note: 'Không kiểm tra được kết quả sau nhiều lần thử.' });
  }, [result.importId, refreshCaches]);

  /** 409 "dữ liệu đã đổi": lấy số liệu và lỗi mới của phiên rồi quay về bước ③. */
  const reloadAfterChange = useCallback(async (message: string) => {
    try {
      const detail = await fetchImportDetail(result.importId, 1, 100);
      onResult({ ...result, errorRows: detail.errorRows, validRows: detail.validRows, duplicateRows: detail.duplicateRows, totalRows: detail.totalRows, errors: detail.errors.data, errorsTruncated: detail.errors.total > detail.errors.data.length, warnings: detail.warnings });
      setNotice(`Dữ liệu đã thay đổi từ lúc kiểm tra. ${message}`);
      setOutcome(null);
    } catch {
      setOutcome({ kind: 'closed', message: 'Dữ liệu đã thay đổi từ lúc kiểm tra. Hãy tải tệp lên lại.' });
    }
  }, [result, onResult]);

  const handleCommitError = useCallback(async (cause: unknown) => {
    if (!isApiError(cause)) return setOutcome({ kind: 'closed', message: errorMessage(cause) });
    if (cause.isNetworkError) return recheckAfterDisconnect();
    const { details } = cause;
    if (cause.code === 'IMPORT_ROLLED_BACK') {
      return setOutcome({ kind: 'rolledBack', systemError: cause.status === 500, row: details.row ?? '', column: details.column ?? '', message: details.message ?? cause.message, backupId: details.backupId ?? '', canDownloadErrors: Boolean(details.errorFile) });
    }
    if (cause.code === 'IMPORT_BACKUP_FAILED') return setOutcome({ kind: 'backupFailed', reason: details.reason ?? '' });
    if (cause.code === 'IMPORT_RESTORE_FAILED') return setOutcome({ kind: 'restoreFailed', backupPath: details.backupPath, restoreCommand: details.restoreCommand });
    if (cause.code === 'IMPORT_DEFINITION_CHANGED' && result.target === 'training') {
      return setOutcome({ kind: 'closed', message: 'Cấu hình đào tạo vừa thay đổi sau khi bạn kiểm tra tệp. Hãy tải biểu mẫu mới và kiểm tra lại.', actionLabel: 'Kiểm tra lại với tệp khác' });
    }
    if (cause.code === 'IMPORT_DATA_CHANGED' || cause.code === 'IMPORT_HAS_ERRORS') return reloadAfterChange(cause.message);
    if (cause.status === 410) return setOutcome({ kind: 'expired' });
    if (isGateError(cause)) {
      return setOutcome({ kind: 'busy', message: result.target === 'catalog' ? 'Đang có một phiên nhập khác. Thử lại sau ít phút.' : 'Có người khác đang nhập dữ liệu. Phiên của bạn vẫn còn hiệu lực — thử lại sau ít phút.' });
    }
    if (cause.status === 404) return setOutcome({ kind: 'notFound' });
    if (cause.status === 403) return setOutcome({ kind: 'forbidden' });
    if (cause.status === 409) return setOutcome({ kind: 'closed', message: cause.message });
    return setOutcome({ kind: 'closed', message: cause.message });
  }, [recheckAfterDisconnect, reloadAfterChange, result.target]);

  const runCommit = async () => {
    setConfirming(false);
    setOutcome(null);
    setNotice(null);
    setCommitting(true);
    try {
      const committed = await commitImport(result.importId);
      refreshCaches();
      setOutcome({ kind: 'success', result: committed });
    } catch (cause) {
      await handleCommitError(cause);
    } finally {
      if (mounted.current) setCommitting(false);
    }
  };

  const downloadErrors = async () => {
    setDownloadError(null);
    try {
      const downloaded = await downloadErrorFile(result.importId);
      saveBlob(downloaded.blob, downloaded.fileName ?? `loi-nhap-${result.importId.slice(0, 8)}.xlsx`);
    } catch (cause) {
      const gone = isApiError(cause) && cause.status === 410;
      const message = gone ? 'Tệp lỗi đã bị dọn (quá 24 giờ). Hãy tải tệp lên kiểm tra lại.' : errorMessage(cause);
      setDownloadError(message);
      toast.error(message);
    }
  };

  if (committing) {
    return (
      <Card role="status" className="flex flex-col items-start gap-2 p-6">
        <p className="flex items-center gap-2 text-lg font-semibold"><Loader2 className="h-5 w-5 animate-spin text-primary-600" aria-hidden="true" />{progressLabel(elapsed)} <span className="font-normal text-ink-600">({elapsed} s)</span></p>
        <p>Vui lòng không đóng trang này.</p>
      </Card>
    );
  }

  if (outcome) {
    return (
      <ImportOutcomeView
        outcome={outcome}
        target={result.target}
        catalog={catalog}
        onRetryCommit={() => void runCommit()}
        onDownloadErrors={() => void downloadErrors()}
        onRecheck={onBack}
        nhapTt={training?.nhapTt ? { needConfirm: needConfirmCount(result.warnings) } : undefined}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Kết quả kiểm tra: {file.name}</h2>
        <p className="flex items-center gap-1 text-ink-600">
          <Clock className="h-4 w-4" aria-hidden="true" />
          {expired ? 'Phiên kiểm tra đã hết hạn, hãy tải tệp lên lại.' : `Hết hạn sau ${formatClock(secondsLeft)}`}
        </p>
      </div>
      {notice && <Callout tone="warn" role="alert">{notice}</Callout>}
      <StatCards result={result} />
      <WarningsBlock warnings={result.warnings} />
      {result.errors.length > 0 && (
        <section aria-label="Lỗi theo dòng" className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Lỗi theo dòng</h3>
            <Button onClick={() => void downloadErrors()}>Tải tệp lỗi</Button>
          </div>
          <p className="text-sm text-ink-600">Tệp lỗi có thêm cột &quot;Lỗi&quot; ở cuối. Sửa xong, tải chính tệp đó lên lại.</p>
          {result.errorsTruncated && <p className="text-sm">Chỉ hiển thị 1.000 lỗi đầu. Hãy sửa rồi kiểm tra lại, hoặc tải tệp lỗi để xem đủ.</p>}
          {downloadError && <Callout tone="danger">{downloadError}</Callout>}
          <ImportErrorsTable errors={result.errors} />
        </section>
      )}
      {training?.nhapTt ? (
        <NhapTtPreviewTable rows={result.preview.slice(0, 20)} errors={result.errors} totalRows={result.totalRows} />
      ) : result.target === 'training' ? (
        <TrainingPreviewTable rows={result.preview.slice(0, 20)} totalRows={result.totalRows} />
      ) : result.target === 'catalog' ? (
        <>
          <Callout tone="info">Biểu ghi mới được thêm ở trạng thái hiển thị, đặt cuối danh sách. Các trường thông tin khác để trống — nhập tay ở tab Biểu ghi.</Callout>
          <CatalogPreviewTable rows={result.preview.slice(0, 20)} totalRows={result.totalRows} />
        </>
      ) : (
        <PreviewTable rows={result.preview.slice(0, 20)} />
      )}
      <div className="flex flex-wrap items-start justify-between gap-3 border-t border-line pt-3">
        <Button onClick={onBack}>Kiểm tra lại với tệp khác</Button>
        <div className="flex flex-col items-end gap-1">
          <Button variant="primary" disabled={locked} aria-describedby="import-lock-reason" onClick={() => setConfirming(true)}>
            Xác nhận nhập {formatNumber(toWrite)} dòng
          </Button>
          {locked && (
            <p id="import-lock-reason" className="max-w-md text-right text-sm text-ink-600">
              {result.errorRows > 0
                ? result.target === 'catalog' || result.target === 'training'
                  ? 'Sửa các dòng lỗi rồi kiểm tra lại — còn lỗi thì không dòng nào được nhập.'
                  : `Còn ${formatNumber(result.errorRows)} dòng lỗi. Hãy sửa tệp rồi kiểm tra lại — hệ thống nhập toàn bộ hoặc không dòng nào.`
                : expired
                  ? 'Phiên kiểm tra đã hết hạn, hãy tải tệp lên lại.'
                  : result.target === 'catalog' || result.target === 'training'
                    ? 'Không có dòng mới để nhập.'
                    : 'Không có dòng nào để nhập.'}
            </p>
          )}
        </div>
      </div>
      {confirming && <ConfirmDialog result={result} trainingTargetName={training?.targetName} nhapTt={training?.nhapTt} fileName={file.name} onCancel={() => setConfirming(false)} onConfirm={() => void runCommit()} />}
    </div>
  );
}
