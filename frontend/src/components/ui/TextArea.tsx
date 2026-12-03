import { forwardRef, useId, type TextareaHTMLAttributes, type ReactNode } from 'react';
import { describedBy, FieldShell, inputClass } from './Input';

export interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  id?: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  wrapperClassName?: string;
}

/** Ô nhiều dòng; hiện bộ đếm "123/4.000" khi có `maxLength` và `value`. */
export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { id, label, error, hint, required, maxLength, value, rows = 4, wrapperClassName, className, ...rest },
  ref,
) {
  const autoId = useId();
  const areaId = id ?? autoId;
  const counter = maxLength !== undefined && typeof value === 'string' ? `${value.length.toLocaleString('vi-VN')}/${maxLength.toLocaleString('vi-VN')}` : undefined;
  return (
    <FieldShell id={areaId} label={label} required={required} error={error} hint={hint} counter={counter} className={wrapperClassName}>
      <textarea
        ref={ref}
        id={areaId}
        rows={rows}
        value={value}
        maxLength={maxLength}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(areaId, error, hint)}
        className={inputClass(error, `h-auto py-2 ${className ?? ''}`)}
        {...rest}
      />
    </FieldShell>
  );
});
