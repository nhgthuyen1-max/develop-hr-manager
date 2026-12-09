import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'lg' | 'md' | 'sm';
  /** Đang gửi: vô hiệu hóa và hiện `loadingText`. */
  loading?: boolean;
  loadingText?: string;
  icon?: ReactNode;
}

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-primary-600 text-white hover:bg-primary-700 border-transparent',
  secondary: 'bg-surface text-ink-900 border-line-strong hover:border-ink-500 hover:bg-surface-muted',
  ghost: 'bg-transparent text-primary-700 border-transparent hover:bg-primary-50',
  danger: 'bg-danger-700 text-white border-transparent hover:bg-red-800',
  'danger-ghost': 'bg-transparent text-danger-700 border-transparent hover:bg-danger-50',
};

const SIZE: Record<NonNullable<ButtonProps['size']>, string> = {
  lg: 'h-11 px-5',
  md: 'h-9 px-4 text-base',
  sm: 'h-8 px-3 text-sm',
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
        SIZE[size],
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
      {loading ? loadingText : children}
    </button>
  );
});
