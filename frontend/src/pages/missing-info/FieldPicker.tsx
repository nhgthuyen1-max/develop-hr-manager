import { forwardRef, useMemo } from 'react';
import { MAX_MISSING_FIELDS } from '../../api/missingInfo';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { MultiCombobox, type MultiComboboxOption, type MultiValue } from '../../components/ui/MultiCombobox';
import type { FieldEntry } from './fieldCatalog';

interface FieldPickerProps {
  entries: FieldEntry[];
  value: string[];
  onChange: (keys: string[]) => void;
  loading: boolean;
  /** Lỗi tải danh sách trường → thay ô bằng khối lỗi + "Thử lại". */
  loadFailed: boolean;
  onRetry: () => void;
  error?: string;
}

/** Hộp chọn nhiều trường cần rà soát, có nhóm (UI-SPEC 21.5); tối đa 30 trường. */
export const FieldPicker = forwardRef<HTMLDivElement, FieldPickerProps>(function FieldPicker({ entries, value, onChange, loading, loadFailed, onRetry, error }, ref) {
  const options = useMemo<MultiComboboxOption[]>(() => entries.map((entry) => ({ value: entry.key, label: entry.label, group: entry.group })), [entries]);

  if (loadFailed) {
    return (
      <Callout tone="danger" title="Không tải được danh sách trường." actions={<Button onClick={onRetry}>Thử lại</Button>} />
    );
  }
  return (
    <div ref={ref} className="flex flex-col gap-1">
      <MultiCombobox
        label="Trường cần rà soát"
        required
        options={options}
        value={value}
        onChange={(next: MultiValue[]) => onChange(next.map(String))}
        max={MAX_MISSING_FIELDS}
        loading={loading}
        disabled={loading}
        error={error}
        placeholder="Tìm trường: Email, Điện thoại, Quá trình công tác…"
        hint="Người được liệt kê nếu thiếu ít nhất một trong các trường đã chọn."
        missingLabel={(key) => String(key)}
      />
      {value.length > 0 && (
        <div className="flex items-center gap-3 text-sm text-ink-600">
          <span>Đã chọn {value.length}/{MAX_MISSING_FIELDS}</span>
          <Button variant="ghost" size="sm" onClick={() => onChange([])}>Bỏ chọn tất cả</Button>
        </div>
      )}
    </div>
  );
});
