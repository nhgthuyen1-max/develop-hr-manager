import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export type BadgeTone = 'success' | 'neutral' | 'info' | 'warn' | 'danger';

export interface BadgeProps {
  tone?: BadgeTone;
  size?: 'sm' | 'md';
  /** Icon trang trí (16px/12px); chữ luôn là kênh chính. */
  icon?: ReactNode;
  /** Chấm tròn 6px đầu chip (trang trí). */
  dot?: boolean;
  className?: string;
  /** Tooltip giải thích thêm (chữ chính vẫn luôn hiện). */
  title?: string;
  children: ReactNode;
}

const TONE: Record<BadgeTone, { box: string; dot: string }> = {
  success: { box: 'border-success-200 bg-success-50 text-success-700', dot: 'bg-success-700' },
  neutral: { box: 'border-transparent bg-neutral-chip text-ink-600', dot: 'bg-ink-500' },
  info: { box: 'border-primary-200 bg-primary-50 text-primary-700', dot: 'bg-primary-600' },
  warn: { box: 'border-warn-200 bg-warn-50 text-warn-800', dot: 'bg-warn-500' },
  danger: { box: 'border-danger-200 bg-danger-50 text-danger-700', dot: 'bg-danger-700' },
};

/** Chip trạng thái/nhãn dùng chung: luôn có chữ; có viền trong suốt để còn viền khi forced-colors. */
export function Badge({ tone = 'neutral', size = 'md', icon, dot = false, className, title, children }: BadgeProps) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border font-medium',
        size === 'md' ? 'px-2 py-0.5 text-xs' : 'px-1.5 text-xs',
        TONE[tone].box,
        className,
      )}
    >
      {dot && <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', TONE[tone].dot)} />}
      {icon && <span aria-hidden="true" className="inline-flex shrink-0 [&>svg]:h-3 [&>svg]:w-3">{icon}</span>}
      {children}
    </span>
  );
}
