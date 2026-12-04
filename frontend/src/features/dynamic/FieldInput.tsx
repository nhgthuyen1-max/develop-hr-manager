import { findCatalog, type Catalog, type FunctionField } from '../../api/functions';
import { Checkbox } from '../../components/ui/Checkbox';
import { Combobox } from '../../components/ui/Combobox';
import { DateInput } from '../../components/ui/DateInput';
import { FileUpload } from '../../components/ui/FileUpload';
import { Input } from '../../components/ui/Input';
import { NumberInput } from '../../components/ui/NumberInput';
import { TextArea } from '../../components/ui/TextArea';
import { textLimit, type FieldValue } from './buildZod';
import { LookupInput } from './LookupField';

export interface FieldInputProps {
  field: FunctionField;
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
}

const rangeHint = (field: FunctionField): string | undefined => {
  const { min, max } = field.options;
  if (min !== undefined && max !== undefined) return `Từ ${min} đến ${max}`;
  if (min !== undefined) return `Từ ${min} trở lên`;
  if (max !== undefined) return `Tối đa ${max}`;
  return undefined;
};

/** Tìm danh mục của một trường `catalog` trong định nghĩa chức năng. */
export const catalogFor = findCatalog;

/** Ô nhập cho một trường động; 7 kiểu theo UI-SPEC 8.5. */
export function FieldInput({ field, catalog, value, onChange, onDateValidity, onBlur, error, id, disabled }: FieldInputProps) {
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
      return <LookupInput field={field} id={id} error={error} disabled={disabled} value={typeof value === 'number' ? value : null} onChange={onChange} />;
    case 'checkbox':
      return <Checkbox id={id} label={field.label} required={field.required} checked={value === true} disabled={disabled} error={error} onChange={onChange} />;
    case 'file':
      return <FileUpload {...common} disabled={disabled} value={typeof value === 'number' ? value : null} onChange={onChange} />;
  }
}
