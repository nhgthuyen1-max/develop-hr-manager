import { Fragment, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { normalizeText } from '../../utils/normalize';
import { Button } from './Button';
import { describedBy, FieldShell, inputClass } from './Input';

export type MultiValue = number | string;

export interface MultiComboboxOption {
  value: MultiValue;
  label: string;
  /** Tiêu đề nhóm (vd tên đơn vị); các mục cùng nhóm được xếp liền nhau. */
  group?: string;
  /** Mục bị khóa: hiện trong danh sách nhưng không chọn được. */
  disabled?: boolean;
  /** Lý do khóa (vd "thuộc nhóm Khối Lâm sàng"), được đọc kèm tên mục. */
  hint?: string;
  /** `false` → ẩn khỏi danh sách; nếu đã chọn thì chip hiện "(đã ẩn)". */
  isActive?: boolean;
  /** `true` → chip hiện "(đã xóa)". */
  deleted?: boolean;
  /** Mã danh mục: cũng được dùng khi lọc. */
  code?: string;
}

export interface MultiComboboxProps {
  id?: string;
  label: string;
  options: MultiComboboxOption[];
  value: MultiValue[];
  onChange: (value: MultiValue[]) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  hint?: ReactNode;
  /** Số mục tối đa; đủ thì các mục chưa chọn bị khóa kèm "Tối đa N". */
  max?: number;
  loading?: boolean;
  /** Chip chỉ đọc (không có nút bỏ từng chip, không mở danh sách); "Bỏ hết" vẫn dùng được. */
  readOnlyChips?: boolean;
  /** Có thì hiện nút "Bỏ hết" khi đang có chip. */
  onClearAll?: () => void;
  /** Hiện thay danh sách khi không có mục nào để chọn. */
  emptyMessage?: string;
  /** Tên chip khi giá trị không còn trong `options`. */
  missingLabel?: (value: MultiValue) => string;
  className?: string;
}

/** Số kết quả tối đa hiển thị mỗi lần lọc (danh mục lớn vẫn mượt). */
export const MULTI_COMBOBOX_RESULT_LIMIT = 50;

const chipText = (option: MultiComboboxOption): string => {
  if (option.deleted) return `${option.label} (đã xóa)`;
  if (option.isActive === false) return `${option.label} (đã ẩn)`;
  return option.label;
};

const defaultMissing = (value: MultiValue): string => `Mục #${value}`;

/** Chọn nhiều mục có tìm kiếm không dấu; chip dưới ô, danh sách giữ mở sau mỗi lần chọn (UI-SPEC 18.4). */
export function MultiCombobox({
  id, label, options, value, onChange, placeholder, disabled, required, error, hint, max, loading, readOnlyChips, onClearAll, emptyMessage, missingLabel = defaultMissing, className,
}: MultiComboboxProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [announce, setAnnounce] = useState('');

  const byValue = useMemo(() => new Map(options.map((option) => [option.value, option])), [options]);
  const full = max !== undefined && value.length >= max;
  const interactive = !disabled && !readOnlyChips;

  const visible = useMemo(() => {
    const needle = normalizeText(query);
    const chosen = new Set(value);
    const matches = options
      .filter((option) => chosen.has(option.value) || (option.isActive !== false && !option.deleted))
      .filter((option) => !needle || normalizeText(`${option.code ?? ''} ${option.label}`).includes(needle))
      .slice(0, MULTI_COMBOBOX_RESULT_LIMIT);
    return matches.map((option) => {
      if (chosen.has(option.value) || !full) return option;
      return { ...option, disabled: true, hint: `Tối đa ${max} mục` };
    });
  }, [options, query, value, full, max]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const nameOf = (item: MultiValue) => {
    const option = byValue.get(item);
    return option ? option.label : missingLabel(item);
  };
  const toggle = (option: MultiComboboxOption) => {
    if (option.disabled) return;
    if (value.includes(option.value)) {
      onChange(value.filter((item) => item !== option.value));
      setAnnounce(`Đã bỏ ${option.label}`);
    } else {
      onChange([...value, option.value]);
      setAnnounce(`Đã chọn ${option.label}, tổng ${value.length + 1}`);
    }
  };
  const remove = (item: MultiValue) => {
    onChange(value.filter((candidate) => candidate !== item));
    setAnnounce(`Đã bỏ ${nameOf(item)}`);
  };
  const openList = () => {
    if (!interactive) return;
    setOpen(true);
    setActiveIndex(0);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!open) openList();
        else setActiveIndex((index) => Math.min(index + 1, visible.length - 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (open) setActiveIndex((index) => Math.max(index - 1, 0));
        break;
      case 'Enter':
        if (open) {
          event.preventDefault();
          const option = visible[activeIndex];
          if (option) toggle(option);
        }
        break;
      case ' ':
        if (open && query === '') {
          event.preventDefault();
          const option = visible[activeIndex];
          if (option) toggle(option);
        }
        break;
      case 'Backspace':
        if (query === '' && value.length > 0 && interactive) remove(value[value.length - 1]);
        break;
      case 'Escape':
        if (open) {
          event.stopPropagation();
          close();
        }
        break;
    }
  };

  const activeOption = open ? visible[activeIndex] : undefined;
  const optionId = (option: MultiComboboxOption) => `${inputId}-opt-${String(option.value)}`;
  const describedIds = [describedBy(inputId, error, hint), `${inputId}-count`].filter(Boolean).join(' ');

  return (
    <FieldShell id={inputId} label={label} required={required} error={error} hint={hint} className={className}>
      <div className="relative">
        <input
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? optionId(activeOption) : undefined}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedIds}
          autoComplete="off"
          disabled={disabled || readOnlyChips}
          placeholder={placeholder}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
          onFocus={openList}
          onClick={openList}
          onBlur={close}
          onKeyDown={handleKeyDown}
          className={inputClass(error, 'pr-8')}
        />
        <ChevronDown className="pointer-events-none absolute right-2 top-2.5 h-4 w-4 text-ink-500" aria-hidden="true" />
        {open && (
          <ul
            id={listId}
            role="listbox"
            aria-label={label}
            aria-multiselectable="true"
            className="absolute z-popover mt-1 max-h-60 w-full overflow-auto rounded-md border border-line bg-surface py-1 shadow-md"
          >
            {loading ? (
              <li role="presentation" className="px-3 py-2 text-sm text-ink-500">Đang tải…</li>
            ) : visible.length === 0 ? (
              <li role="presentation" className="px-3 py-2 text-sm text-ink-500">{query === '' && emptyMessage ? emptyMessage : 'Không tìm thấy'}</li>
            ) : (
              visible.map((option, index) => {
                const selected = value.includes(option.value);
                const startsGroup = option.group !== undefined && option.group !== visible[index - 1]?.group;
                return (
                  <Fragment key={String(option.value)}>
                    {startsGroup && <li role="presentation" className="px-3 pt-2 text-xs font-semibold uppercase text-ink-600">{option.group}</li>}
                    <li
                      id={optionId(option)}
                      role="option"
                      aria-selected={selected}
                      aria-disabled={option.disabled || undefined}
                      className={cn(
                        'flex min-h-9 cursor-pointer items-center gap-2 px-3 py-1.5',
                        index === activeIndex && 'bg-primary-50',
                        selected && 'font-semibold',
                        option.disabled && 'cursor-not-allowed text-ink-500',
                      )}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => toggle(option)}
                    >
                      <span aria-hidden="true" className="w-4 shrink-0">{selected ? '✓' : ''}</span>
                      <span>
                        {option.code && <span className="mr-2 font-mono text-xs text-ink-600">{option.code}</span>}
                        {option.label}
                        {option.hint && <span className="ml-2 text-xs text-ink-600">{option.hint}</span>}
                      </span>
                    </li>
                  </Fragment>
                );
              })
            )}
          </ul>
        )}
      </div>
      <p id={`${inputId}-count`} className="sr-only">Đã chọn: {value.length}</p>
      <p aria-live="polite" className="sr-only">{announce}</p>
      {value.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <ul role="list" aria-label={`${label} – đã chọn: ${value.length}`} className="flex flex-wrap gap-1">
            {value.map((item) => {
              const option = byValue.get(item);
              return (
                <li key={String(item)} className={cn('inline-flex items-center gap-1 rounded border px-2 py-0.5 text-sm', option ? 'border-line-strong bg-canvas' : 'border-warn-500 bg-warn-50 text-warn-800')}>
                  {option ? chipText(option) : missingLabel(item)}
                  {interactive && (
                    <button
                      type="button"
                      aria-label={`Bỏ ${nameOf(item)}`}
                      className="rounded text-ink-600 hover:text-ink-900"
                      onClick={() => remove(item)}
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {onClearAll && !disabled && (
            <Button variant="ghost" size="sm" aria-label={`Bỏ hết ${label}`} onClick={onClearAll}>Bỏ hết</Button>
          )}
        </div>
      )}
    </FieldShell>
  );
}
