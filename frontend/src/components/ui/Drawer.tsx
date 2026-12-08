import { useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { IconButton } from './IconButton';
import { useFocusTrap } from './useFocusTrap';

export interface DrawerProps {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  onClose: () => void;
  closeOnOverlay?: boolean;
  /** Đang gửi: Esc không đóng được. */
  busy?: boolean;
  initialFocusRef?: RefObject<HTMLElement>;
}

const SIZE = { sm: 'sm:max-w-[480px]', md: 'sm:max-w-[560px]', lg: 'sm:max-w-[720px]' };

/** Ngăn kéo neo phải: cùng hợp đồng trợ năng với Modal (`role="dialog"`, bẫy focus, Esc, trả focus). */
export function Drawer({ title, children, footer, size = 'md', onClose, closeOnOverlay = true, busy = false, initialFocusRef }: DrawerProps) {
  const titleId = useId();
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

  return createPortal(
    <div
      className="fixed inset-0 z-drawer flex animate-fade-in justify-end bg-slate-900/50"
      onMouseDown={(event) => {
        if (closeOnOverlay && !busy && event.target === event.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn('flex h-full w-full animate-slide-in-right flex-col bg-surface shadow-lg sm:rounded-l-lg', SIZE[size])}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
          <IconButton label="Đóng ngăn kéo" icon={<X className="h-5 w-5" />} disabled={busy} tabIndex={-1} onClick={onClose} className="-mr-2 -mt-1" />
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line bg-surface-muted px-6 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
