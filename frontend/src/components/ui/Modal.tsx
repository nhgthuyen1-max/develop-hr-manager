import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../utils/cn';

export interface ModalProps {
  title: string;
  children: ReactNode;
  /** Nút ở chân hộp thoại (nút chính đặt bên phải). */
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  onClose: () => void;
  closeOnOverlay?: boolean;
  /** Đang gửi: Esc không đóng được. */
  busy?: boolean;
  /** `alertdialog` cho hộp xóa/nguy hiểm. */
  role?: 'dialog' | 'alertdialog';
  /** Phần tử nhận focus khi mở (mặc định: phần tử tương tác đầu tiên). */
  initialFocusRef?: RefObject<HTMLElement>;
}

const SIZE = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' };
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Modal({ title, children, footer, size = 'md', onClose, closeOnOverlay = false, busy = false, role = 'dialog', initialFocusRef }: ModalProps) {
  const titleId = useId();
  const bodyId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const target = initialFocusRef?.current ?? panelRef.current?.querySelector<HTMLElement>(FOCUSABLE) ?? panelRef.current;
    target?.focus();
    return () => previous?.focus?.();
    // Chỉ chạy khi mở hộp thoại.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && !busy) {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-modal flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(event) => {
        if (closeOnOverlay && !busy && event.target === event.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        className={cn('flex max-h-full w-full flex-col rounded-lg bg-surface shadow-lg', SIZE[size])}
      >
        <h2 id={titleId} className="border-b border-line px-6 py-4 text-lg font-semibold">{title}</h2>
        <div id={bodyId} className="overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-6 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
