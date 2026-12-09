import { useCallback, useEffect, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { confirmPurge, requestPurge, type PurgeRequestResult, type TrashItem } from '../../api/trash';
import { Button } from './Button';
import { DELETE_TOKEN_TTL_S, EXPIRED_MESSAGE, formatCountdown } from './ConfirmDeleteDialog';
import { Input } from './Input';
import { Modal } from './Modal';
import { useToast } from './Toast';

const NOTHING_DELETED = 'Không có gì bị xóa.';

type Phase = 'loading' | 'step1' | 'step2' | 'submitting';
interface PurgeError {
  message: string;
  status: number;
}

interface Props {
  item: TrashItem;
  onClose: () => void;
  /** Gọi sau khi mục không còn trong Thùng rác (xóa xong hoặc đã mất); hộp tự đóng sau đó. */
  onDone: () => void;
}

/** Xóa vĩnh viễn 2 bước từ Thùng rác (UI-SPEC 16.5): hộp 1 cảnh báo + tác động, hộp 2 gõ lại mã. */
export function PurgeDialog({ item, onClose, onDone }: Props) {
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>('loading');
  const [request, setRequest] = useState<PurgeRequestResult | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<PurgeError | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(DELETE_TOKEN_TTL_S);
  const confirmInputRef = useRef<HTMLInputElement>(null);

  const finishGone = useCallback(() => {
    toast.error('Mục không còn trong Thùng rác');
    onDone();
    onClose();
  }, [toast, onDone, onClose]);

  const start = useCallback(() => {
    setPhase('loading');
    setRequest(null);
    setTyped('');
    setError(null);
    setSecondsLeft(DELETE_TOKEN_TTL_S);
    requestPurge(item.entity, item.id)
      .then((result) => {
        setRequest(result);
        setPhase('step1');
      })
      .catch((cause: unknown) => {
        if (isApiError(cause) && cause.status === 404) return finishGone();
        setError({ message: errorMessage(cause), status: isApiError(cause) ? cause.status : 0 });
        setPhase('step1');
      });
  }, [item.entity, item.id, finishGone]);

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
  const blocked = error?.status === 409;
  const tokenInvalid = error?.status === 400;

  const submit = async () => {
    if (!request || !matches) return;
    setPhase('submitting');
    setError(null);
    try {
      await confirmPurge(item.entity, item.id, request.token, typed);
      toast.success(`Đã xóa vĩnh viễn ${item.label}`);
      onDone();
      onClose();
    } catch (cause) {
      const status = isApiError(cause) ? cause.status : 0;
      if (status === 404) return finishGone();
      setError({ message: status === 400 ? EXPIRED_MESSAGE : errorMessage(cause), status });
      setPhase('step2');
    }
  };

  const title = `Xóa vĩnh viễn '${item.label}'?`;
  const closeButton = <Button onClick={onClose} disabled={phase === 'submitting'}>{blocked || (phase === 'step1' && !request) ? 'Đóng' : 'Hủy'}</Button>;

  if (phase === 'loading') {
    return (
      <Modal role="alertdialog" size="sm" title={title} onClose={onClose} footer={closeButton}>
        <p role="status">Đang kiểm tra…</p>
      </Modal>
    );
  }

  if (phase === 'step1') {
    return (
      <Modal
        key="step1"
        role="alertdialog"
        size="sm"
        title={title}
        onClose={onClose}
        footer={
          <>
            {closeButton}
            {!request && !blocked && <Button onClick={start}>Thử lại</Button>}
            {request && <Button variant="secondary" onClick={() => setPhase('step2')}>Tiếp tục</Button>}
          </>
        }
      >
        <div className="flex gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger-50"><TriangleAlert className="h-5 w-5 text-danger-700" /></span>
          <div className="space-y-2">
            {error && (
              <p role="alert" className="text-danger-700">
                {error.message}
                {blocked && <> {NOTHING_DELETED}</>}
              </p>
            )}
            {request && (
              <>
                <p><span className="font-semibold">Tác động:</span> {request.impact}</p>
                <p role="alert" className="rounded border border-danger-200 bg-danger-50 p-2 text-danger-700"><strong>Không thể hoàn tác.</strong> Mục sẽ bị xóa hẳn khỏi hệ thống. Dữ liệu chỉ còn trong các bản sao lưu cũ.</p>
              </>
            )}
          </div>
        </div>
      </Modal>
    );
  }

  const mustRestart = tokenInvalid || expired;
  return (
    <Modal
      key="step2"
      role="alertdialog"
      size="sm"
      title="Xác nhận xóa vĩnh viễn"
      busy={phase === 'submitting'}
      initialFocusRef={confirmInputRef}
      onClose={onClose}
      footer={
        <>
          {closeButton}
          {mustRestart && <Button variant="secondary" onClick={start}>Làm lại từ đầu</Button>}
          {!mustRestart && !blocked && (
            <Button variant="danger" disabled={!matches} loading={phase === 'submitting'} loadingText="Đang xóa…" onClick={() => void submit()}>
              {error?.status === 503 ? 'Thử lại' : 'Xóa vĩnh viễn'}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <p>
          Gõ lại <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono font-semibold">{request?.confirmText}</code> để xác nhận.
        </p>
        <Input
          ref={confirmInputRef}
          label="Nhập lại để xác nhận"
          value={typed}
          autoComplete="off"
          disabled={phase === 'submitting' || blocked}
          onChange={(event) => setTyped(event.target.value)}
        />
        <p className="text-xs text-ink-600" aria-live="off">
          {expired ? 'Phiên xác nhận đã hết hạn.' : `Hết hạn sau ${formatCountdown(secondsLeft)}`}
        </p>
        {(error || expired) && (
          <p role="alert" className="text-danger-700">
            {expired ? EXPIRED_MESSAGE : error?.message}
            {blocked && <> {NOTHING_DELETED}</>}
          </p>
        )}
      </div>
    </Modal>
  );
}
