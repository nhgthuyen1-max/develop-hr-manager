import { forwardRef, type InputHTMLAttributes } from 'react';
import { Input } from './Input';

export interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'id'> {
  id?: string;
  label: string;
  /** Chuỗi người dùng gõ (giữ nguyên số 0 đầu, dấu `,` hoặc `.`). */
  value: string;
  onChange: (value: string) => void;
  integer?: boolean;
  error?: string;
  hint?: string;
  wrapperClassName?: string;
}

/** Ô số không dùng `type=number` (tránh spinner, nuốt số 0 đầu): `inputMode` số, chỉ nhận ký tự hợp lệ. */
export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput({ integer, onChange, ...rest }, ref) {
  const allowed = integer ? /[^\d-]/g : /[^\d.,-]/g;
  return <Input ref={ref} inputMode={integer ? 'numeric' : 'decimal'} autoComplete="off" onChange={(event) => onChange(event.target.value.replace(allowed, ''))} {...rest} />;
});

/** Chuỗi nhập → số; `null` nếu rỗng hoặc không phải số hữu hạn. Chấp nhận `,` làm dấu thập phân. */
export function parseNumber(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (normalized === '') return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}
