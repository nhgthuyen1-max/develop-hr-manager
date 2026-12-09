import { useId, type ReactNode, type SelectHTMLAttributes } from 'react';
import { cn } from '../../utils/cn';
import { describedBy, FieldShell, inputClass } from './Input';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'onChange' | 'value'> {
  id?: string;
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: ReactNode;
  wrapperClassName?: string;
}

/** Hộp chọn một giá trị trong danh sách ngắn, cố định (giới tính, trạng thái, sắp xếp). */
export function Select({ id, label, options, value, onChange, error, hint, required, wrapperClassName, className, ...rest }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <FieldShell id={selectId} label={label} required={required} error={error} hint={hint} className={wrapperClassName}>
      <select
        id={selectId}
        value={value}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(selectId, error, hint)}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass(error, cn('select-arrow appearance-none pr-9', className))}
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}
