import { useId } from 'react';

export interface RadioGroupProps {
  label: string;
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  id?: string;
}

/** Nhóm nút chọn một (giới tính, trạng thái). `id` gắn vào lựa chọn đầu tiên để nhảy tới khi có lỗi. */
export function RadioGroup({ label, options, value, onChange, required, disabled, error, id }: RadioGroupProps) {
  const autoId = useId();
  const name = id ?? autoId;
  return (
    <fieldset role="radiogroup" className="flex flex-col gap-1" aria-required={required || undefined} aria-invalid={error ? true : undefined}>
      <legend className="text-sm font-medium text-ink-600">
        {label}
        {required && <span className="ml-0.5 text-danger-700" aria-hidden="true">*</span>}
      </legend>
      <div className="flex h-9 items-center gap-4">
        {options.map((option, index) => (
          <label key={option.value} className="flex min-h-9 items-center gap-2">
            <input
              id={index === 0 ? name : undefined}
              type="radio"
              className="ctl-radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={disabled}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger-700">
          <span className="sr-only">Lỗi: </span>
          {error}
        </p>
      )}
    </fieldset>
  );
}
