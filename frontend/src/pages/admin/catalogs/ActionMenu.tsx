import { useEffect, useId, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { IconButton } from '../../../components/ui/IconButton';
import { cn } from '../../../utils/cn';

export interface ActionMenuItem {
  key: string;
  label: string;
  onSelect: () => void;
  tone?: 'default' | 'danger';
  /** Khóa có lý do: `aria-disabled` (vẫn focus được) và `aria-describedby` trỏ phần tử giải thích. */
  disabled?: boolean;
  describedBy?: string;
  /** Giải thích ngắn khi mục bị khóa (tooltip). */
  title?: string;
}

/** Menu "⋯" (UI-SPEC 20.3): Esc/bấm ra ngoài đóng; mục bị khóa không chạy nhưng vẫn đọc được lý do. */
export function ActionMenu({ label = 'Thao tác khác', items }: { label?: string; items: ActionMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape') setOpen(false);
      } else if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <IconButton label={label} icon={<Ellipsis className="h-5 w-5" />} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen((value) => !value)} />
      {open && (
        <ul id={menuId} role="menu" aria-label={label} className="absolute right-0 z-popover mt-1 min-w-[200px] rounded-md border border-line bg-surface py-1 shadow-lg">
          {items.map((item) => (
            <li key={item.key} role="none">
              <button
                type="button"
                role="menuitem"
                title={item.disabled ? item.title : undefined}
                aria-disabled={item.disabled || undefined}
                aria-describedby={item.disabled ? item.describedBy : undefined}
                className={cn(
                  'block w-full px-4 py-2 text-left hover:bg-surface-muted aria-disabled:cursor-not-allowed aria-disabled:text-ink-500 aria-disabled:hover:bg-transparent',
                  item.tone === 'danger' && !item.disabled && 'text-danger-700',
                )}
                onClick={() => {
                  if (item.disabled) return;
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
