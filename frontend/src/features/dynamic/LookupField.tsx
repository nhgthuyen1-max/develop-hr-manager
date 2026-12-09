import { Link } from 'react-router-dom';
import { useIsAdmin } from '../../auth/AuthProvider';
import { lookupOptions } from '../../api/lookupOptions';
import { useLookupItems } from '../../api/lookups';
import type { FunctionField } from '../../api/functions';
import { Combobox } from '../../components/ui/Combobox';
import { FieldShell } from '../../components/ui/Input';

interface LookupInputProps {
  field: FunctionField;
  value: number | null;
  onChange: (value: number | null) => void;
  id?: string;
  error?: string;
  disabled?: boolean;
}

/**
 * Ô chọn mục danh mục hệ thống (`lookup`, UI-SPEC 15.5): Combobox mục đang hoạt động; giá trị hiện tại đã ẩn/xóa
 * vẫn hiện "(đã ẩn)"/"(đã xóa)" và giữ nguyên được khi không đổi.
 */
export function LookupInput({ field, value, onChange, id, error, disabled }: LookupInputProps) {
  const lookupType = field.options.lookupType ?? '';
  const query = useLookupItems(lookupType);
  const isAdmin = useIsAdmin();
  const common = { id, label: field.label, required: field.required };

  if (query.isError) {
    return (
      <FieldShell id={id ?? `lookup-${field.key}`} label={field.label} required={field.required} error={error}>
        <p role="alert" className="flex items-center gap-2 text-danger-700">
          Không tải được danh sách
          <button type="button" className="rounded border border-danger-700 px-2 text-sm" onClick={() => void query.refetch()}>
            Thử lại
          </button>
        </p>
      </FieldShell>
    );
  }
  const options = lookupOptions(query.data, lookupType, {});
  const empty = !query.isLoading && options.filter((option) => option.isActive !== false && !option.deleted).length === 0;
  return (
    <div>
      <Combobox
        {...common}
        clearable={!field.required}
        disabled={disabled}
        loading={query.isLoading}
        options={options}
        value={value}
        error={error}
        onChange={(next) => onChange(next === null ? null : Number(next))}
      />
      {empty && (
        <p className="mt-1 text-sm text-ink-600">
          Danh mục này chưa có mục nào.{' '}
          {isAdmin && (
            <Link to={`/admin/catalogs?c=${encodeURIComponent(lookupType)}`} className="text-primary-700 hover:underline">
              Mở Danh mục
            </Link>
          )}
        </p>
      )}
    </div>
  );
}

/** Tên mục danh mục hệ thống kèm "(đã ẩn)"/"(đã xóa)"; tên tra từ danh mục có cả mục đã xóa. */
export function LookupDisplay({ field, value }: { field: FunctionField; value: unknown }) {
  const query = useLookupItems(field.options.lookupType ?? '');
  if (typeof value !== 'number') return <span>{String(value)}</span>;
  const item = query.data?.find((candidate) => candidate.id === value);
  if (!item) return query.isLoading ? <span className="text-ink-500">…</span> : <span className="text-ink-600">Mục #{value} (đã xóa)</span>;
  return (
    <span className={item.deleted || !item.isActive ? 'text-ink-600' : undefined}>
      {item.name}
      {item.deleted ? <span className="ml-1 italic text-ink-500">(đã xóa)</span> : !item.isActive ? <span className="ml-1 italic text-ink-500">(đã ẩn)</span> : null}
    </span>
  );
}
