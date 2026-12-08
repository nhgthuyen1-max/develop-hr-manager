import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> {
  /** Tên truy cập và tooltip (bắt buộc vì nút không có chữ). */
  label: string;
  icon: ReactNode;
  size?: 'md' | 'sm';
  tone?: 'default' | 'danger';
}

/** Nút chỉ có icon: 32×32 (sm) hoặc 36×36 (md), luôn có `aria-label` và `title`. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, size = 'sm', tone = 'default', className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded border border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-8 w-8' : 'h-9 w-9',
        tone === 'danger' ? 'text-danger-700 hover:bg-danger-50' : 'text-ink-600 hover:bg-surface-muted hover:text-ink-900',
        className,
      )}
      {...rest}
    >
      <span aria-hidden="true" className="inline-flex">{icon}</span>
    </button>
  );
});
