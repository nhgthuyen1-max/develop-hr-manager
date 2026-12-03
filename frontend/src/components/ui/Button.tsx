import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  /** Đang gửi: vô hiệu hóa và hiện `loadingText`. */
  loading?: boolean;
  loadingText?: string;
  icon?: ReactNode;
}

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-primary-600 text-white hover:bg-primary-700 border-transparent',
  secondary: 'bg-surface text-ink-900 border-line-strong hover:bg-canvas',
  ghost: 'bg-transparent text-primary-700 border-transparent hover:bg-primary-50',
  danger: 'bg-danger-700 text-white border-transparent hover:bg-red-800',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, loadingText = 'Đang xử lý…', icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-disabled={disabled || loading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'md' ? 'h-9 px-4' : 'h-7 px-3 text-sm',
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {!loading && icon}
      {loading ? loadingText : children}
    </button>
  );
});
