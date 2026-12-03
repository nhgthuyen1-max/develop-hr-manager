import { useEffect, useRef, type ReactNode } from 'react';
import { useBlocker } from 'react-router-dom';
import { Button } from './Button';
import { Modal } from './Modal';

export interface UnsavedChangesGuard {
  /** Hộp thoại xác nhận rời trang; đặt trong JSX của trang. */
  dialog: ReactNode;
  /** Chạy `action` (thường là `navigate`) mà không bị chặn — dùng sau khi lưu thành công. */
  bypass: (action: () => void) => void;
}

/**
 * Cảnh báo rời trang khi form có thay đổi chưa lưu (UI-SPEC 5.3): chuyển route nội bộ hiện hộp thoại,
 * đóng tab/F5 dùng `beforeunload`.
 */
export function useUnsavedChangesGuard(when: boolean): UnsavedChangesGuard {
  const whenRef = useRef(when);
  whenRef.current = when;
  const bypassRef = useRef(false);
  const blocker = useBlocker(() => whenRef.current && !bypassRef.current);

  useEffect(() => {
    if (!when) return undefined;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [when]);

  const bypass = (action: () => void) => {
    bypassRef.current = true;
    try {
      action();
    } finally {
      bypassRef.current = false;
    }
  };

  const dialog =
    blocker.state === 'blocked' ? (
      <Modal
        title="Bạn có thay đổi chưa lưu"
        size="sm"
        role="alertdialog"
        onClose={() => blocker.reset()}
        footer={
          <>
            <Button className="text-danger-700" onClick={() => blocker.proceed()}>Rời trang</Button>
            <Button variant="primary" onClick={() => blocker.reset()}>Ở lại</Button>
          </>
        }
      >
        <p>Bạn có thay đổi chưa lưu. Rời trang và bỏ thay đổi?</p>
      </Modal>
    ) : null;

  return { dialog, bypass };
}
