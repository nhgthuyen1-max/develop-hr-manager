import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, XCircle, X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { Button } from './Button';
import { IconButton } from './IconButton';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  action?: ToastAction;
}

interface ToastApi {
  success: (message: string) => void;
  info: (message: string, action?: ToastAction) => void;
  error: (message: string, action?: ToastAction) => void;
}

const MAX_TOASTS = 3;
const DURATION_MS: Record<ToastKind, number> = { success: 4000, info: 4000, error: 8000 };

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast phải nằm trong <ToastProvider>');
  return api;
}

const KIND_STYLE: Record<ToastKind, string> = {
  success: 'border-l-success-700',
  error: 'border-l-danger-700',
  info: 'border-l-primary-600',
};
const ICON_STYLE: Record<ToastKind, string> = {
  success: 'bg-success-50 text-success-700',
  error: 'bg-danger-50 text-danger-700',
  info: 'bg-primary-50 text-primary-700',
};
const BAR_STYLE: Record<ToastKind, string> = {
  success: 'bg-success-700',
  error: 'bg-danger-700',
  info: 'bg-primary-600',
};
const KIND_ICON = { success: CheckCircle2, error: XCircle, info: Info };

function ToastView({ item, onClose }: { item: ToastItem; onClose: (id: number) => void }) {
  const Icon = KIND_ICON[item.kind];
  useEffect(() => {
    const timer = window.setTimeout(() => onClose(item.id), DURATION_MS[item.kind]);
    return () => window.clearTimeout(timer);
  }, [item.id, item.kind, onClose]);

  return (
    <div
      role={item.kind === 'error' ? 'alert' : 'status'}
      className={cn('pointer-events-auto relative flex w-[380px] max-w-[calc(100vw-32px)] items-start gap-3 overflow-hidden rounded-md border border-l-4 border-line bg-surface p-3 shadow-md', KIND_STYLE[item.kind])}
    >
      <span aria-hidden="true" className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', ICON_STYLE[item.kind])}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="flex-1 pt-0.5 text-base text-ink-900">
        <p>{item.message}</p>
        {item.action && (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-3 mt-1"
            onClick={() => {
              item.action?.onClick();
              onClose(item.id);
            }}
          >
            {item.action.label}
          </Button>
        )}
      </div>
      <IconButton label="Đóng thông báo" icon={<X className="h-4 w-4" />} className="-mr-1 -mt-1" onClick={() => onClose(item.id)} />
      <span
        aria-hidden="true"
        className={cn('absolute inset-x-0 bottom-0 h-0.5 origin-left animate-toast-progress', BAR_STYLE[item.kind])}
        style={{ animationDuration: `${DURATION_MS[item.kind]}ms` }}
      />
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const close = useCallback((id: number) => setItems((current) => current.filter((item) => item.id !== id)), []);
  const push = useCallback((kind: ToastKind, message: string, action?: ToastAction) => {
    const item: ToastItem = { id: nextId.current++, kind, message, action };
    setItems((current) => [...current, item].slice(-MAX_TOASTS));
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => push('success', message),
      info: (message, action) => push('info', message, action),
      error: (message, action) => push('error', message, action),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-toast flex flex-col gap-2">
        {items.map((item) => (
          <ToastView key={item.id} item={item} onClose={close} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
