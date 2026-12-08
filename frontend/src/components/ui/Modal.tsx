import { useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { IconButton } from './IconButton';
import { useFocusTrap } from './useFocusTrap';

export interface ModalProps {
  title: string;
  children: ReactNode;
  /** Nút ở chân hộp thoại (nút chính đặt bên phải). */
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  onClose: () => void;
  closeOnOverlay?: boolean;
  /** Đang gửi: Esc không đóng được. */
  busy?: boolean;
  /** `alertdialog` cho hộp xóa/nguy hiểm. */
  role?: 'dialog' | 'alertdialog';
  /** Phần tử nhận focus khi mở (mặc định: phần tử tương tác đầu tiên). */
  initialFocusRef?: RefObject<HTMLElement>;
}

const SIZE = { sm: 'sm:max-w-[440px]', md: 'sm:max-w-xl', lg: 'sm:max-w-3xl', xl: 'sm:max-w-[960px]' };

export function Modal({ title, children, footer, size = 'md', onClose, closeOnOverlay = false, busy = false, role = 'dialog', initialFocusRef }: ModalProps) {
  const titleId = useId();
  const bodyId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const trapTab = useFocusTrap(panelRef, initialFocusRef);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && !busy) {
      event.stopPropagation();
      onClose();
      return;
    }
    trapTab(event);
  };

  // < 640px: toàn màn hình; hộp nhỏ (xác nhận) thành bottom sheet.
  const compact = size === 'sm';
  return createPortal(
    <div
      className="fixed inset-0 z-modal flex animate-fade-in items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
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
        className={cn(
          'flex w-full flex-col bg-surface shadow-lg sm:max-h-full sm:rounded-lg',
          compact ? 'max-h-[90%] rounded-t-lg' : 'h-full sm:h-auto',
          SIZE[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
          <IconButton label="Đóng hộp thoại" icon={<X className="h-5 w-5" />} disabled={busy} tabIndex={-1} onClick={onClose} className="-mr-2 -mt-1" />
        </div>
        <div id={bodyId} className="flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 rounded-b-lg border-t border-line bg-surface-muted px-6 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
