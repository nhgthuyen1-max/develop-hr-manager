import type { ComponentType, ReactNode } from 'react';
import { Inbox, TriangleAlert } from 'lucide-react';
import { errorCode, errorMessage } from '../../api/errors';
import { Button } from './Button';

export function EmptyState({ icon: Icon = Inbox, title, description, action }: { icon?: ComponentType<{ className?: string }>; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <Icon className="h-12 w-12 text-ink-500" aria-hidden="true" />
      <p className="font-semibold">{title}</p>
      {description && <p className="text-ink-600">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Khối lỗi chuẩn (UI-SPEC 5.1): tiêu đề, lý do, nút "Thử lại", mã lỗi nhỏ cho IT. */
export function ErrorState({ title, error, onRetry }: { title: string; error?: unknown; onRetry?: () => void }) {
  const code = errorCode(error);
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md border border-danger-700 bg-danger-50 p-4 text-danger-700">
      <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="flex-1">
        <p className="font-semibold">{title}</p>
        {error !== undefined && <p>{errorMessage(error)}</p>}
        {code && <p className="mt-1 text-xs">Mã lỗi: {code}</p>}
        {onRetry && (
          <Button className="mt-3" onClick={onRetry}>
            Thử lại
          </Button>
        )}
      </div>
    </div>
  );
}

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded bg-line ${className}`} />;
}
