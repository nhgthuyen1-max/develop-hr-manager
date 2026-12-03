import { useEffect, useId, useRef, useState } from 'react';
import { displayToIso, isoToDisplay, maskDateInput } from '../../utils/date';
import { describedBy, FieldShell, inputClass } from './Input';

export interface DateInputProps {
  id?: string;
  label: string;
  /** `YYYY-MM-DD`, rỗng/`null` nếu chưa có. */
  value: string | null | undefined;
  /** `value` là `YYYY-MM-DD` khi hợp lệ, `''` khi để trống hoặc chưa hợp lệ; `valid=false` nếu đang gõ sai. */
  onChange: (value: string, valid: boolean) => void;
  /** Giới hạn `YYYY-MM-DD`. */
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  error?: string;
  hint?: string;
  className?: string;
}

export const INVALID_DATE_MESSAGE = 'Ngày không hợp lệ (dd/MM/yyyy)';

function validate(text: string, min?: string, max?: string): { iso: string; error?: string } {
  if (!text) return { iso: '' };
  const iso = displayToIso(text);
  if (!iso) return { iso: '', error: INVALID_DATE_MESSAGE };
  if (min && iso < min) return { iso, error: `Ngày không được trước ${isoToDisplay(min)}` };
  if (max && iso > max) return { iso, error: `Ngày không được sau ${isoToDisplay(max)}` };
  return { iso };
}

export function DateInput({ id, label, value, onChange, min, max, required, disabled, readOnly, error, hint, className }: DateInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [text, setText] = useState(isoToDisplay(value));
  const [localError, setLocalError] = useState<string | undefined>();

  // Đồng bộ khi giá trị bên ngoài đổi (vd form reset), không đụng khi giá trị đó do chính ô này phát ra.
  const lastEmitted = useRef(value ?? '');
  useEffect(() => {
    const external = value ?? '';
    if (external === lastEmitted.current) return;
    lastEmitted.current = external;
    setText(isoToDisplay(external));
    setLocalError(undefined);
  }, [value]);

  const handleChange = (raw: string) => {
    const masked = maskDateInput(raw);
    setText(masked);
    if (masked.length < 10 && masked !== '') {
      setLocalError(undefined);
      lastEmitted.current = '';
      onChange('', false);
      return;
    }
    const result = validate(masked, min, max);
    setLocalError(result.error);
    lastEmitted.current = result.iso;
    onChange(result.iso, !result.error);
  };

  const shown = error ?? localError;
  return (
    <FieldShell id={inputId} label={label} required={required} error={shown} hint={hint} className={className}>
      <input
        id={inputId}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/MM/yyyy"
        maxLength={10}
        value={text}
        disabled={disabled}
        readOnly={readOnly}
        aria-required={required || undefined}
        aria-invalid={shown ? true : undefined}
        aria-describedby={describedBy(inputId, shown, hint)}
        onChange={(event) => handleChange(event.target.value)}
        onBlur={() => {
          if (text && text.length < 10) {
            setLocalError(INVALID_DATE_MESSAGE);
          }
        }}
        className={inputClass(shown)}
      />
    </FieldShell>
  );
}
