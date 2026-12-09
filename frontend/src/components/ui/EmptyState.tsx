import type { ComponentType, ReactNode } from 'react';
import { Inbox, TriangleAlert } from 'lucide-react';
import { errorCode, errorMessage } from '../../api/errors';
import { cn } from '../../utils/cn';
import { Button } from './Button';

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  compact = false,
}: {
  icon?: ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cn('flex flex-col items-center gap-2 px-4 text-center', compact ? 'py-6' : 'py-12')}>
      <span aria-hidden="true" className={cn('flex items-center justify-center rounded-full bg-primary-50', compact ? 'h-12 w-12' : 'h-[72px] w-[72px]')}>
        <Icon className={cn('text-primary-600', compact ? 'h-6 w-6' : 'h-8 w-8')} />
      </span>
      <p className="text-lg font-semibold">{title}</p>
      {description && <p className="max-w-[420px] text-ink-600">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Khối lỗi chuẩn (UI-SPEC 5.1): tiêu đề, lý do, nút "Thử lại", mã lỗi nhỏ cho IT. */
export function ErrorState({ title, error, onRetry }: { title: string; error?: unknown; onRetry?: () => void }) {
  const code = errorCode(error);
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md border border-danger-200 bg-danger-50 p-4 text-danger-700">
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
  return <div aria-hidden="true" className={cn('animate-pulse rounded bg-line', className)} />;
}

/** Vài dòng chữ giả; dòng cuối ngắn hơn cho giống đoạn văn. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn('flex flex-col gap-2', className)}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className={cn('h-3', index === lines - 1 && lines > 1 ? 'w-2/3' : 'w-full')} />
      ))}
    </div>
  );
}

export function SkeletonAvatar({ size = 40 }: { size?: number }) {
  return <div aria-hidden="true" style={{ width: size, height: size }} className="shrink-0 animate-pulse rounded-full bg-line" />;
}

/** Thẻ giả (tiêu đề + vài dòng) cho trang hồ sơ, KPI, form: giữ chỗ để bố cục không nhảy. */
export function SkeletonCard({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn('rounded-md border border-line bg-surface p-5 shadow-sm', className)}>
      <Skeleton className="mb-4 h-4 w-1/3" />
      <SkeletonText lines={lines} />
    </div>
  );
}
