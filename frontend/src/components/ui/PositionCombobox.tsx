import { lookupOptions } from '../../api/lookupOptions';
import { useLookupItems } from '../../api/lookups';
import { Combobox } from './Combobox';

export interface PositionComboboxProps {
  id?: string;
  label?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  /** `ranked`: chỉ chức vụ có cấp (quy hoạch, rà soát), sắp theo cấp; `all`: mọi chức vụ, "Không" ghim đầu (gán hàng loạt). */
  mode: 'ranked' | 'all';
  required?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  error?: string;
  hint?: string;
}

/** Chọn chức vụ từ danh mục (UI-SPEC 15.4). Giá trị đang chọn (đã ẩn / mất cấp) vẫn hiện để không mất dữ liệu cũ. */
export function PositionCombobox({ id, label = 'Chức vụ', value, onChange, mode, required, clearable = true, disabled, error, hint }: PositionComboboxProps) {
  const query = useLookupItems('POSITION');
  return (
    <Combobox
      id={id}
      label={label}
      required={required}
      clearable={clearable}
      disabled={disabled}
      loading={query.isLoading}
      options={lookupOptions(query.data, 'POSITION', { ranked: mode === 'ranked', keep: value })}
      value={value}
      error={error ?? (query.isError ? 'Không tải được danh sách chức vụ' : undefined)}
      hint={hint ?? (mode === 'ranked' ? 'Chỉ hiện chức vụ đã có cấp bậc.' : undefined)}
      onChange={(next) => onChange(next === null ? null : Number(next))}
    />
  );
}
