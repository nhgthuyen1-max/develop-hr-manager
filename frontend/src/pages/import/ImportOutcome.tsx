import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, TriangleAlert } from 'lucide-react';
import type { CommitResult, ImportTarget } from '../../api/imports';
import { useIsAdmin } from '../../auth/AuthProvider';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { CopyButton } from '../../components/ui/CopyButton';
import { linkButtonClass } from '../employees/List';
import { formatNumber } from '../../utils/format';
import { NhapTtSuccessExtra } from './NhapTtPreview';

/** Kết quả sau khi bấm xác nhận nhập (UI-SPEC 8.10). */
export type Outcome =
  | { kind: 'success'; result: CommitResult }
  | { kind: 'rolledBack'; systemError: boolean; row: string; column: string; message: string; backupId: string; canDownloadErrors: boolean }
  | { kind: 'backupFailed'; reason: string }
  | { kind: 'restoreFailed'; backupPath?: string; restoreCommand?: string }
  | { kind: 'expired' }
  | { kind: 'closed'; message: string; actionLabel?: string }
  | { kind: 'busy'; message: string }
  | { kind: 'notFound' }
  | { kind: 'forbidden' }
  | { kind: 'unknown'; checking: boolean; note?: string };

interface Props {
  outcome: Outcome;
  target: ImportTarget;
  /** Nhập danh mục: danh mục đích (liên kết [Xem biểu ghi]). */
  catalog?: { code: string; name: string };
  onRetryCommit: () => void;
  onDownloadErrors: () => void;
  /** Về bước ② giữ nguyên tùy chọn. */
  onRecheck: () => void;
  /** Nhập tệp NHAP TT: số lớp cần xác nhận hoàn thành (từ cảnh báo của bước kiểm tra). */
  nhapTt?: { needConfirm: number };
}

/** Khối kết quả lớn (UI-SPEC 19.6.6): thành công `success`, cảnh báo `warn`, lỗi nặng `danger`; lỗi vẫn đọc ngay (`role="alert"`). */
function Box({ tone, role, title, children }: { tone: 'ok' | 'warn' | 'danger'; role: 'status' | 'alert'; title: string; children?: ReactNode }) {
  return (
    <Callout
      tone={tone === 'ok' ? 'success' : tone}
      role={role}
      title={<span className="text-lg">{title}</span>}
      icon={tone === 'ok' ? <CheckCircle2 className="h-6 w-6" /> : <TriangleAlert className="h-6 w-6" />}
      className="p-5"
    >
      <div className="flex flex-col gap-3">{children}</div>
    </Callout>
  );
}

/** Kết quả nhập danh mục (UI-SPEC 20.8): số biểu ghi thêm/bỏ qua, mã sao lưu và đường tới biểu ghi, lịch sử. */
function CatalogSuccess({ result, catalog, isAdmin, onAgain }: { result: CommitResult; catalog?: { code: string; name: string }; isAdmin: boolean; onAgain: () => void }) {
  return (
    <Box tone="ok" role="status" title={`Đã nhập xong: thêm mới ${formatNumber(result.created)} biểu ghi, bỏ qua ${formatNumber(result.skipped)} dòng trùng.`}>
      <p>
        Bản sao lưu trước khi nhập: <code className="font-mono">{result.backupId}</code>
        {isAdmin && <> — <Link className="text-primary-700 hover:underline" to="/admin/system?kind=PRE_IMPORT">Xem bản sao lưu</Link></>}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {catalog && <Link to={`/admin/catalogs?c=${encodeURIComponent(catalog.code)}&tab=items`} className={linkButtonClass(true)}>Xem biểu ghi</Link>}
        <Link className={linkButtonClass()} to="/import/history?target=catalog">Xem lịch sử nhập</Link>
        <Button onClick={onAgain}>Nhập tệp khác</Button>
      </div>
    </Box>
  );
}

/** Kết quả nhập lớp đào tạo, bồi dưỡng (UI-SPEC 23.1). */
function TrainingSuccess({ result, isAdmin, onAgain, nhapTt }: { result: CommitResult; isAdmin: boolean; onAgain: () => void; nhapTt?: { needConfirm: number } }) {
  return (
    <Box tone="ok" role="status" title={`Đã nhập xong: thêm mới ${formatNumber(result.created)} lớp, bỏ qua ${formatNumber(result.skipped)} dòng trùng.`}>
      <p>
        Bản sao lưu trước khi nhập: <code className="font-mono">{result.backupId}</code>
        {isAdmin && <> — <Link className="text-primary-700 hover:underline" to="/admin/system?kind=PRE_IMPORT">Xem bản sao lưu</Link></>}
      </p>
      {nhapTt && <NhapTtSuccessExtra needConfirm={nhapTt.needConfirm} backupId={result.backupId} />}
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/training" className={linkButtonClass(true)}>Xem danh sách đào tạo</Link>
        <Link className={linkButtonClass()} to="/import/history?target=training">Xem lịch sử nhập</Link>
        <Button onClick={onAgain}>Nhập tệp khác</Button>
      </div>
    </Box>
  );
}

export function ImportOutcomeView({ outcome, target, catalog, onRetryCommit, onDownloadErrors, onRecheck, nhapTt }: Props) {
  const isAdmin = useIsAdmin();
  const backToStart = <Button onClick={onRecheck}>Tải tệp lên lại</Button>;

  switch (outcome.kind) {
    case 'success': {
      const { result } = outcome;
      if (target === 'catalog') return <CatalogSuccess result={result} catalog={catalog} isAdmin={isAdmin} onAgain={onRecheck} />;
      if (target === 'training') return <TrainingSuccess result={result} isAdmin={isAdmin} onAgain={onRecheck} nhapTt={nhapTt} />;
      return (
        <Box tone="ok" role="status" title={`Đã nhập xong: thêm mới ${formatNumber(result.created)}, cập nhật ${formatNumber(result.updated)}, không đổi ${formatNumber(result.unchanged)}, bỏ qua ${formatNumber(result.skipped)}.`}>
          <p>
            Bản sao lưu trước khi nhập: <code className="font-mono">{result.backupId}</code>
            {isAdmin && <> — <Link className="text-primary-700 hover:underline" to="/admin/system?kind=PRE_IMPORT">Xem bản sao lưu</Link></>}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/employees" className={linkButtonClass(true)}>
              {target === 'employees' ? 'Về danh sách nhân sự' : 'Về danh sách nhân sự để xem dữ liệu'}
            </Link>
            <Button onClick={onRecheck}>Nhập tệp khác</Button>
            <Link className="text-primary-700 hover:underline" to="/import/history">Xem lịch sử nhập</Link>
          </div>
        </Box>
      );
    }
    case 'rolledBack':
      if (target === 'catalog') {
        return (
          <Box tone="danger" role="alert" title="Không biểu ghi nào được thêm vì có lỗi khi ghi. Dữ liệu đã được hoàn tác nguyên trạng.">
            {outcome.message && <p>{outcome.message}</p>}
            {outcome.backupId && <p>Bản sao lưu trước khi nhập: <code className="font-mono">{outcome.backupId}</code></p>}
            <div className="flex flex-wrap gap-3">
              {outcome.canDownloadErrors && <Button variant="primary" onClick={onDownloadErrors}>Tải tệp lỗi</Button>}
              <Button variant="primary" onClick={onRetryCommit}>Thử lại</Button>
            </div>
          </Box>
        );
      }
      return (
        <Box tone="warn" role="alert" title={`Nhập thất bại${outcome.row ? ` tại dòng ${outcome.row}` : ''} — dữ liệu đã được khôi phục`}>
          <p>Không dòng nào được ghi, dữ liệu đã trở về như trước khi nhập.</p>
          <p>{outcome.row ? `Dòng ${outcome.row}${outcome.column ? `, cột ${outcome.column}` : ''}: ` : ''}{outcome.message}</p>
          {outcome.systemError && <p>Đây là lỗi hệ thống, hãy thử lại; nếu lặp lại hãy báo bộ phận IT.</p>}
          <div className="flex flex-wrap gap-3">
            {outcome.canDownloadErrors && <Button variant="primary" onClick={onDownloadErrors}>Tải tệp lỗi</Button>}
            <Button onClick={onRecheck}>Kiểm tra lại</Button>
          </div>
        </Box>
      );
    case 'backupFailed':
      return (
        <Box tone="danger" role="alert" title="Không tạo được bản sao lưu trước khi nhập; chưa ghi dữ liệu nào.">
          {outcome.reason && <p>Lý do: {outcome.reason}</p>}
          <p>Báo bộ phận IT nếu lặp lại.</p>
          <div><Button variant="primary" onClick={onRetryCommit}>Thử lại</Button></div>
        </Box>
      );
    case 'restoreFailed':
      return (
        <Box tone="danger" role="alert" title="Lỗi nghiêm trọng: không khôi phục được dữ liệu sau khi nhập thất bại.">
          <p>Hệ thống đã chuyển sang chế độ bảo trì. <strong>Hãy liên hệ bộ phận IT ngay.</strong></p>
          {outcome.backupPath && (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              Bản sao lưu: <code className="font-mono">{outcome.backupPath}</code>
              <CopyButton label="Sao chép lệnh khôi phục" text={outcome.restoreCommand ?? `restore.cmd "${outcome.backupPath}"`} />
            </p>
          )}
        </Box>
      );
    case 'expired':
      return (
        <Box tone="warn" role="alert" title="Phiên kiểm tra đã hết hạn, hãy tải tệp lên lại.">
          {backToStart}
        </Box>
      );
    case 'closed':
      return (
        <Box tone="warn" role="alert" title={outcome.message}>
          {outcome.actionLabel ? <Button variant="primary" onClick={onRecheck}>{outcome.actionLabel}</Button> : backToStart}
        </Box>
      );
    case 'busy':
      return (
        <Box tone="warn" role="alert" title={outcome.message}>
          <div><Button variant="primary" onClick={onRetryCommit}>Thử lại</Button></div>
        </Box>
      );
    case 'notFound':
      return <Box tone="warn" role="alert" title="Không tìm thấy phiên kiểm tra.">{backToStart}</Box>;
    case 'forbidden':
      return <Box tone="danger" role="alert" title="Bạn không có quyền xác nhận phiên này.">{backToStart}</Box>;
    case 'unknown':
      return (
        <Box tone="warn" role="alert" title={outcome.checking ? 'Mất kết nối trong lúc nhập. Kết quả chưa rõ — đang kiểm tra…' : 'Chưa xác định được kết quả nhập.'}>
          {outcome.note && <p>{outcome.note}</p>}
          {!outcome.checking && <Link className="text-primary-700 hover:underline" to="/import/history">Mở lịch sử nhập để xem kết quả</Link>}
        </Box>
      );
  }
}
