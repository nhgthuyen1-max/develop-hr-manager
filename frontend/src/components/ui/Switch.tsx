import { useId } from 'react';
import { cn } from '../../utils/cn';

export interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Ẩn nhãn nhìn thấy (vẫn là tên truy cập được) — dùng trong ô bảng. */
  hideLabel?: boolean;
}

/** Công tắc bật/tắt (role="switch"), điều khiển được bằng Space/Enter. */
export function Switch({ label, checked, onChange, disabled, hideLabel }: SwitchProps) {
  const labelId = useId();
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-5 w-9 shrink-0 rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50',
          checked ? 'border-primary-600 bg-primary-600' : 'border-line-strong bg-line',
        )}
      >
        <span aria-hidden="true" className={cn('absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
      <span id={labelId} className={hideLabel ? 'sr-only' : undefined}>{label}</span>
    </span>
  );
}
