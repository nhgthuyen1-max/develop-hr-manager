import { Link } from 'react-router-dom';
import { useIsAdmin } from '../../auth/AuthProvider';
import { lookupOptions } from '../../api/lookupOptions';
import { useLookupItems, type LinkedRef } from '../../api/lookups';
import { Combobox } from '../../components/ui/Combobox';
import { FieldShell } from '../../components/ui/Input';
import type { InputField, RecordFormValues } from './buildZod';
import { itemDisplay, matchesFilter } from './useDependentOptions';

/** Ngữ cảnh của form để ô `lookup` có `filter` tìm giá trị trường nguồn (không có = không áp lọc phụ thuộc). */
export interface FormContext {
  fields: InputField[];
  values: RecordFormValues;
}

interface LookupInputProps {
  field: InputField;
  value: number | null;
  onChange: (value: number | null) => void;
  id?: string;
  error?: string;
  disabled?: boolean;
  context?: FormContext;
  /** Thông báo nội tuyến sau khi giá trị bị tự xóa (vì nguồn đổi). */
  note?: string;
  /** Biểu ghi không được chọn (một biểu ghi không liên kết tới chính nó). */
  excludeItemId?: number;
}

const asId = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) ? value : null);

/**
 * Ô chọn biểu ghi của một danh mục (`lookup`, UI-SPEC 15.5/20.6.3): chỉ biểu ghi đang hoạt động, hiện theo `displayFieldKey`;
 * giá trị đang lưu đã ẩn/xóa vẫn hiện "(đã ẩn)"/"(đã xóa)". Có `filter`: khóa khi trường nguồn trống, chỉ liệt kê biểu ghi
 * thuộc giá trị của trường nguồn.
 */
export function LookupInput({ field, value, onChange, id, error, disabled, context, note, excludeItemId }: LookupInputProps) {
  const lookupType = field.options.lookupType ?? '';
  const query = useLookupItems(lookupType);
  const isAdmin = useIsAdmin();
  const filter = context ? field.options.filter : undefined;
  const source = filter ? context?.fields.find((candidate) => candidate.key === filter.sourceFieldKey) : undefined;
  const sourceValue = filter && context ? asId(context.values[filter.sourceFieldKey]) : null;
  const locked = filter !== undefined && sourceValue === null && value === null;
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
  const items = (query.data ?? [])
    .filter((item) => item.id !== excludeItemId)
    .filter((item) => !filter || item.id === value || matchesFilter(item, filter.targetFieldKey, sourceValue))
    .map((item) => ({ ...item, name: itemDisplay(item, field.options.displayFieldKey) }));
  const options = lookupOptions(items, lookupType, {});
  const empty = !query.isLoading && !locked && options.filter((option) => option.isActive !== false && !option.deleted).length === 0;
  const sourceLabel = source?.label ?? 'trường nguồn';
  return (
    <div>
      <Combobox
        {...common}
        clearable={!field.required}
        disabled={disabled || locked}
        loading={query.isLoading}
        options={options}
        value={value}
        error={error}
        placeholder={locked ? `Chọn ${sourceLabel} trước` : undefined}
        hint={locked ? `Chọn ${sourceLabel} trước để xem ${field.label}.` : undefined}
        onChange={(next) => onChange(next === null ? null : Number(next))}
      />
      {note && (
        <p role="status" className="mt-1 flex items-start gap-1 text-xs text-warn-800">
          {note}
        </p>
      )}
      {empty && (
        <p className="mt-1 text-sm text-ink-600">
          {filter ? 'Không có lựa chọn thuộc giá trị đã chọn.' : 'Danh mục này chưa có mục nào.'}{' '}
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

const suffixOf = (ref: Pick<LinkedRef, 'deleted' | 'isActive'>): string | null => (ref.deleted ? '(đã xóa)' : !ref.isActive ? '(đã ẩn)' : null);

/** Tên biểu ghi danh mục kèm "(đã ẩn)"/"(đã xóa)". Có `linked` (backend đã nạp sẵn) thì dùng luôn; không thì tra từ danh mục đích. */
export function LookupDisplay({ field, value, linked }: { field: InputField; value: unknown; linked?: LinkedRef }) {
  const query = useLookupItems(linked || typeof value !== 'number' ? '' : (field.options.lookupType ?? ''));
  if (linked) {
    const suffix = suffixOf(linked);
    return (
      <span className={suffix ? 'text-ink-600' : undefined}>
        {linked.display}
        {suffix && <span className="ml-1 italic text-ink-500">{suffix}</span>}
      </span>
    );
  }
  if (typeof value !== 'number') return <span>{String(value)}</span>;
  const item = query.data?.find((candidate) => candidate.id === value);
  if (!item) return query.isLoading ? <span className="text-ink-500">…</span> : <span className="text-ink-600">Mục #{value} (không rõ)</span>;
  const suffix = suffixOf({ deleted: item.deleted, isActive: item.isActive });
  return (
    <span className={suffix ? 'text-ink-600' : undefined}>
      {itemDisplay(item, field.options.displayFieldKey)}
      {suffix && <span className="ml-1 italic text-ink-500">{suffix}</span>}
    </span>
  );
}
