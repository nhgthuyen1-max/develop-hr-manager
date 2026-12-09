import { Lock } from 'lucide-react';
import { findCatalog, type Catalog } from '../../api/functions';
import { useLookupItems } from '../../api/lookups';
import { Checkbox } from '../../components/ui/Checkbox';
import { Combobox } from '../../components/ui/Combobox';
import { DateInput } from '../../components/ui/DateInput';
import { FileUpload } from '../../components/ui/FileUpload';
import { Input, inputClass } from '../../components/ui/Input';
import { NumberInput } from '../../components/ui/NumberInput';
import { TextArea } from '../../components/ui/TextArea';
import { textLimit, type FieldValue, type InputField } from './buildZod';
import { LookupInput, type FormContext } from './LookupField';
import { attrOf, formatAttr } from './useDependentOptions';

export interface FieldInputProps {
  field: InputField;
  /** Danh mục của trường kiểu `catalog` (tìm bằng `catalogFor`). */
  catalog?: Catalog;
  value: FieldValue;
  onChange: (value: FieldValue) => void;
  /** Báo ô ngày đang gõ dở/sai (ô tự hiện lỗi). */
  onDateValidity?: (valid: boolean) => void;
  onBlur?: () => void;
  error?: string;
  id?: string;
  disabled?: boolean;
  /** Các trường và giá trị hiện tại của form: cần cho ô `lookup` có lọc phụ thuộc và ô `lookup_attr`. */
  context?: FormContext;
  /** Thông báo nội tuyến dưới ô (vd "Đã bỏ chọn Bậc lương vì …"). */
  note?: string;
  /** Biểu ghi bị loại khỏi lựa chọn của ô `lookup` (biểu ghi đang sửa không trỏ về chính nó). */
  excludeItemId?: number;
}

const rangeHint = (field: InputField): string | undefined => {
  const { min, max } = field.options;
  if (min !== undefined && max !== undefined) return `Từ ${min} đến ${max}`;
  if (min !== undefined) return `Từ ${min} trở lên`;
  if (max !== undefined) return `Tối đa ${max}`;
  return undefined;
};

/** Tìm danh mục của một trường `catalog` trong định nghĩa chức năng. */
export const catalogFor = findCatalog;

/**
 * Ô chỉ đọc của `lookup_attr` (UI-SPEC 20.6.3): giá trị lấy từ biểu ghi đang được chọn ở trường nguồn, cập nhật ngay khi đổi
 * nguồn (đọc từ danh mục đã tải, không gọi thêm API). Vẫn focus được để đọc bằng bàn phím.
 */
function LookupAttrInput({ field, id, context }: { field: InputField; id?: string; context?: FormContext }) {
  const sourceKey = field.options.sourceFieldKey ?? '';
  const source = context?.fields.find((candidate) => candidate.key === sourceKey);
  const sourceValue = context?.values[sourceKey];
  const query = useLookupItems(source?.options.lookupType ?? '');
  const item = typeof sourceValue === 'number' ? query.data?.find((candidate) => candidate.id === sourceValue) : undefined;
  const text = formatAttr(attrOf(item, field.options.targetFieldKey ?? ''));
  const inputId = id ?? `attr-${field.key}`;
  const hintId = `${inputId}-hint`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="inline-flex items-center gap-1 text-sm font-medium text-ink-600">
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        {field.label}
        <span className="sr-only"> (chỉ đọc)</span>
      </label>
      <input
        id={inputId}
        readOnly
        aria-readonly="true"
        aria-describedby={hintId}
        value={text ?? '—'}
        title="Theo danh mục hiện hành"
        className={inputClass(undefined, 'bg-surface-muted text-ink-600 focus:border-line-strong')}
      />
      <p id={hintId} className="text-xs text-ink-600">
        {text === null && source ? `Tự hiện khi chọn ${source.label}.` : 'Tự động theo danh mục, không nhập tay.'}
      </p>
    </div>
  );
}

/** Ô nhập cho một trường động (hoặc trường danh mục); các kiểu theo UI-SPEC 8.5 và 20.6.3. */
export function FieldInput({ field, catalog, value, onChange, onDateValidity, onBlur, error, id, disabled, context, note, excludeItemId }: FieldInputProps) {
  const common = { id, label: field.label, required: field.required, error };
  switch (field.type) {
    case 'text': {
      const limit = textLimit(field);
      const text = typeof value === 'string' ? value : '';
      return field.options.multiline ? (
        <TextArea {...common} rows={4} maxLength={limit} value={text} disabled={disabled} onBlur={onBlur} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Input {...common} maxLength={limit} value={text} disabled={disabled} onBlur={onBlur} onChange={(event) => onChange(event.target.value)} />
      );
    }
    case 'number':
      return (
        <NumberInput {...common} integer={field.options.integer} hint={rangeHint(field)} value={typeof value === 'string' ? value : ''} disabled={disabled} onBlur={onBlur} onChange={onChange} />
      );
    case 'date':
      return (
        <DateInput
          {...common}
          value={typeof value === 'string' ? value : null}
          disabled={disabled}
          onChange={(next, valid) => {
            onDateValidity?.(valid);
            onChange(next);
          }}
        />
      );
    case 'catalog':
      return (
        <Combobox
          {...common}
          clearable={!field.required}
          disabled={disabled}
          options={(catalog?.items ?? []).map((item) => ({ value: item.id, label: item.name, code: item.code, isActive: item.isActive, deleted: item.deleted }))}
          value={typeof value === 'number' ? value : null}
          onChange={(next) => onChange(next === null ? null : Number(next))}
        />
      );
    case 'lookup':
      return (
        <LookupInput
          field={field}
          id={id}
          error={error}
          disabled={disabled}
          context={context}
          note={note}
          excludeItemId={excludeItemId}
          value={typeof value === 'number' ? value : null}
          onChange={onChange}
        />
      );
    case 'lookup_attr':
      return <LookupAttrInput field={field} id={id} context={context} />;
    case 'checkbox':
      return <Checkbox id={id} label={field.label} required={field.required} checked={value === true} disabled={disabled} error={error} onChange={onChange} />;
    case 'file':
      return <FileUpload {...common} disabled={disabled} value={typeof value === 'number' ? value : null} onChange={onChange} />;
  }
}
