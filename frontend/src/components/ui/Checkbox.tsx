import { useId, type InputHTMLAttributes } from 'react';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'id'> {
  id?: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
}

export function Checkbox({ id, label, checked, onChange, error, required, ...rest }: CheckboxProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="flex min-h-9 items-center gap-2">
        <input
          id={inputId}
          type="checkbox"
          className="ctl-check"
          checked={checked}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          onChange={(event) => onChange(event.target.checked)}
          {...rest}
        />
        {label}
        {required && <span className="text-danger-700" aria-hidden="true">*</span>}
      </label>
      {error && (
        <p id={`${inputId}-error`} role="alert" className="text-sm text-danger-700">
          <span className="sr-only">Lỗi: </span>
          {error}
        </p>
      )}
    </div>
  );
}
