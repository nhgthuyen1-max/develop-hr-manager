import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface FieldShellProps {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  hint?: ReactNode;
  counter?: string;
  children: ReactNode;
  className?: string;
}

/** Khung nhãn + thông báo lỗi/gợi ý dùng chung cho Input, Combobox, DateInput. */
export function FieldShell({ id, label, required, error, hint, counter, children, className }: FieldShellProps) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium text-ink-600">
          {label}
          {required && <span className="ml-0.5 text-danger-700" aria-hidden="true">*</span>}
        </label>
        {counter && <span className="text-xs text-ink-600">{counter}</span>}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="flex items-start gap-1 text-sm text-danger-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="sr-only">Lỗi: </span>
            {error}
          </span>
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-600">{hint}</p>
      ) : null}
    </div>
  );
}

export const describedBy = (id: string, error?: string, hint?: ReactNode): string | undefined =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

export const inputClass = (error?: string, extra?: string): string =>
  cn(
    'h-9 w-full rounded border bg-surface px-3 text-ink-900 placeholder:text-ink-500 focus:border-primary-600 read-only:bg-surface-muted read-only:text-ink-600 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-600',
    error ? 'border-danger-700 bg-danger-50/40' : 'border-line-strong',
    extra,
  );

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id?: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  /** Hiện bộ đếm ký tự khi có `maxLength` và `value` điều khiển được. */
  showCounter?: boolean;
  wrapperClassName?: string;
  /** Icon hoặc chữ đặt bên trong ô, phía trái. */
  leading?: ReactNode;
  /** Icon, chữ hoặc nút đặt bên trong ô, phía phải. */
  trailing?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { id, label, error, hint, required, maxLength, showCounter, value, className, wrapperClassName, leading, trailing, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const counter = showCounter && maxLength !== undefined && typeof value === 'string' ? `${value.length}/${maxLength}` : undefined;
  return (
    <FieldShell id={inputId} label={label} required={required} error={error} hint={hint} counter={counter} className={wrapperClassName}>
      <div className="relative">
        {leading && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-500">{leading}</span>}
        <input
          ref={ref}
          id={inputId}
          value={value}
          maxLength={maxLength}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, error, hint)}
          className={inputClass(error, cn(leading ? 'pl-9' : undefined, trailing ? 'pr-10' : undefined, className))}
          {...rest}
        />
        {trailing && <span className="absolute inset-y-0 right-1 flex items-center text-ink-600">{trailing}</span>}
      </div>
    </FieldShell>
  );
});
