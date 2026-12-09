import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { confirmDelete, requestDelete, type DeleteRequestResult, type DeleteTarget } from '../../api/deleteRequests';
import { errorMessage } from '../../api/errors';
import { isApiError, type ApiError } from '../../api/client';
import { Button } from './Button';
import { Input } from './Input';
import { Modal } from './Modal';
import { useToast } from './Toast';

export interface ConfirmDeleteDialogProps {
  target: DeleteTarget;
  /** Mô tả đối tượng cho tiêu đề, vd "hồ sơ CB001 — Nguyễn Thị Ánh". */
  title: string;
  onClose: () => void;
  /** Gọi sau khi xóa thành công (để invalidate cache); hộp thoại tự đóng sau đó. */
  onDeleted: () => void;
  /** Dòng bổ sung đặt phía trên "Tác động:" ở hộp bước 1 (vd bản ghi liên kết cũng bị xóa). */
  preface?: ReactNode;
  /**
   * Bước 1 bị chặn vì đang được dùng (409 `CATALOG_IN_USE`, `CATALOG_ITEM_IN_USE`, `FIELD_IN_USE`): nếu có hàm này thì hộp xóa
   * không hiện lỗi mà giao lỗi cho nơi gọi (mở hộp "nơi dùng"); nơi gọi tự đóng hộp xóa.
   */
  onBlocked?: (error: ApiError) => void;
}

/** Mã 409 của bước 1 khi đối tượng còn được dùng ở nơi khác. */
export const IN_USE_CODES: readonly string[] = ['CATALOG_IN_USE', 'CATALOG_ITEM_IN_USE', 'FIELD_IN_USE'];

/** Hạn dùng của token xóa phía backend (5 phút). */
export const DELETE_TOKEN_TTL_S = 5 * 60;
/** UI-SPEC 23.4: xóa trường đang được ánh xạ trong Liên kết đào tạo (409 `FIELD_IN_USE` kèm `details.typeCode`). */
export const MAPPED_FIELD_MESSAGE = 'Trường này đang được ánh xạ trong Liên kết đào tạo — hãy bỏ ánh xạ trước khi xóa.';
export const EXPIRED_MESSAGE = 'Phiên xác nhận đã hết hạn hoặc không hợp lệ. Hãy đóng và thực hiện lại.';

type Phase = 'loading' | 'step1' | 'step2' | 'submitting';

export const formatCountdown = (seconds: number): string =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Xóa 2 bước (chỉ ADMIN): mở hộp → gọi delete-request → hộp 1 (tác động) → hộp 2 (gõ lại mã) → DELETE.
 * Là xóa mềm: mục chuyển vào Thùng rác, khôi phục được.
 */
export function ConfirmDeleteDialog({ target, title, onClose, onDeleted, preface, onBlocked }: ConfirmDeleteDialogProps) {
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>('loading');
  const [request, setRequest] = useState<DeleteRequestResult | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<{ message: string; status: number; expired?: boolean; criterion?: string; mappedType?: boolean } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(DELETE_TOKEN_TTL_S);
  const confirmInputRef = useRef<HTMLInputElement>(null);
  // Giữ hàm mới nhất trong ref để `start` (và effect gọi nó) không chạy lại mỗi lần cha render.
  const onBlockedRef = useRef(onBlocked);
  onBlockedRef.current = onBlocked;

  const start = useCallback(() => {
    setPhase('loading');
    setRequest(null);
    setTyped('');
    setError(null);
    setSecondsLeft(DELETE_TOKEN_TTL_S);
    requestDelete(target)
      .then((result) => {
        setRequest(result);
        setPhase('step1');
      })
      .catch((cause: unknown) => {
        if (onBlockedRef.current && isApiError(cause) && cause.status === 409 && IN_USE_CODES.includes(cause.code)) {
          onBlockedRef.current(cause);
          return;
        }
        setError({ message: errorMessage(cause), status: isApiError(cause) ? cause.status : 0, criterion: isApiError(cause) ? cause.details.criterion : undefined, mappedType: isApiError(cause) && cause.code === 'FIELD_IN_USE' && Boolean(cause.details.typeCode) });
        setPhase('step1');
      });
  }, [target]);

  useEffect(() => {
    start();
  }, [start]);

  useEffect(() => {
    if (phase !== 'step2' && phase !== 'submitting') return;
    const timer = window.setInterval(() => setSecondsLeft((left) => Math.max(0, left - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const expired = secondsLeft === 0 && (phase === 'step2' || phase === 'submitting');
  const matches = request !== null && typed === request.confirmText;

  const submit = async () => {
    if (!request || !matches) return;
    setPhase('submitting');
    setError(null);
    try {
      await confirmDelete(target, request.token, typed);
      toast.success(`Đã xóa ${title} khỏi danh sách. Có thể khôi phục từ Thùng rác.`);
      onDeleted();
      onClose();
    } catch (cause) {
      const status = isApiError(cause) ? cause.status : 0;
      setError({ message: status === 400 ? EXPIRED_MESSAGE : errorMessage(cause), status, expired: status === 400 });
      setPhase(status === 409 ? 'step1' : 'step2');
    }
  };

  const canContinue = request !== null && error === null;
  const canRetryStart = request === null && error !== null && error.status !== 409;
  const retryLabel = error?.status === 503 ? 'Thử lại' : 'Xóa khỏi danh sách';

  const cancel = (
    <Button onClick={onClose} disabled={phase === 'submitting'}>
      {phase === 'step1' && !canContinue ? 'Đóng' : 'Hủy'}
    </Button>
  );

  if (phase === 'loading') {
    return (
      <Modal key="step1" role="alertdialog" size="sm" title={`Xóa ${title}?`} onClose={onClose} footer={cancel}>
        <p role="status">Đang kiểm tra tác động…</p>
      </Modal>
    );
  }

  if (phase === 'step1') {
    return (
      <Modal
        key="step1"
        role="alertdialog"
        size="sm"
        title={`Xóa ${title}?`}
        onClose={onClose}
        footer={
          <>
            {cancel}
            {canRetryStart && <Button variant="secondary" onClick={start}>Thử lại</Button>}
            {canContinue && (
              <Button variant="primary" onClick={() => setPhase('step2')}>
                Tiếp tục
              </Button>
            )}
          </>
        }
      >
        <div className="flex gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger-50"><TriangleAlert className="h-5 w-5 text-danger-700" /></span>
          <div className="space-y-2">
            {error && <p role="alert" className={error.mappedType ? 'text-ink-900' : 'text-danger-700'}>{error.mappedType ? MAPPED_FIELD_MESSAGE : error.message}</p>}
            {error?.mappedType && (
              <Link className="text-primary-700 hover:underline" to="/admin/training-links" onClick={onClose}>
                Mở Liên kết đào tạo
              </Link>
            )}
            {error?.criterion && (
              <Link className="text-primary-700 hover:underline" to="/admin/criteria-sources" onClick={onClose}>
                Mở Nguồn dữ liệu tiêu chí
              </Link>
            )}
            {request && !error && (
              <>
                {preface && <p>{preface}</p>}
                <p><span className="font-semibold">Tác động:</span> {request.impact}</p>
                <p className="text-ink-600">Mục xóa sẽ được chuyển vào Thùng rác, có thể khôi phục.</p>
              </>
            )}
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      key="step2"
      role="alertdialog"
      size="sm"
      title="Xác nhận xóa"
      busy={phase === 'submitting'}
      initialFocusRef={confirmInputRef}
      onClose={onClose}
      footer={
        <>
          {cancel}
          {error?.expired || expired ? (
            <Button variant="primary" onClick={start}>Làm lại từ đầu</Button>
          ) : (
            <Button variant="danger" disabled={!matches} loading={phase === 'submitting'} loadingText="Đang xóa…" onClick={submit}>
              {retryLabel}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <p>
          Gõ lại <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono font-semibold">{request?.confirmText}</code> vào ô dưới để xác nhận.
        </p>
        <Input
          ref={confirmInputRef}
          label="Nhập lại để xác nhận"
          value={typed}
          autoComplete="off"
          disabled={phase === 'submitting'}
          onChange={(event) => setTyped(event.target.value)}
        />
        <p className="text-xs text-ink-600" aria-live="off">
          {expired ? 'Phiên xác nhận đã hết hạn.' : `Hết hạn sau ${formatCountdown(secondsLeft)}`}
        </p>
        {(error || expired) && <p role="alert" className="text-danger-700">{expired ? EXPIRED_MESSAGE : error?.message}</p>}
      </div>
    </Modal>
  );
}
