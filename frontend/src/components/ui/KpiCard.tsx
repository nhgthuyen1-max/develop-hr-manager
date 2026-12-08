import type { ComponentType, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../utils/cn';
import type { BadgeTone } from './Badge';

export interface KpiCardProps {
  value: ReactNode;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  tone?: BadgeTone;
  hint?: ReactNode;
  /** Có `to` thì cả thẻ là liên kết (tên truy cập = nhãn + giá trị). */
  to?: string;
  className?: string;
}

const ICON_TONE: Record<BadgeTone, string> = {
  success: 'bg-success-50 text-success-700',
  neutral: 'bg-neutral-chip text-ink-600',
  info: 'bg-primary-50 text-primary-700',
  warn: 'bg-warn-50 text-warn-800',
  danger: 'bg-danger-50 text-danger-700',
};

/** Thẻ chỉ số: số lớn + nhãn + icon nền màu. */
export function KpiCard({ value, label, icon: Icon, tone = 'info', hint, to, className }: KpiCardProps) {
  const body = (
    <>
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink-600">{label}</p>
        <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
        {hint && <p className="mt-1 text-xs text-ink-600">{hint}</p>}
      </div>
      {Icon && (
        <span aria-hidden="true" className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-md', ICON_TONE[tone])}>
          <Icon className="h-5 w-5" />
        </span>
      )}
    </>
  );
  const box = cn('flex items-start justify-between gap-3 rounded-md border border-line bg-surface p-5 shadow-sm', className);
  if (!to) return <div className={box}>{body}</div>;
  return (
    <Link to={to} className={cn(box, 'transition-colors hover:border-primary-200 hover:bg-primary-50/40')}>
      {body}
    </Link>
  );
}
