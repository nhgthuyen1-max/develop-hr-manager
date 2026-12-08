import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { normalizeText } from '../../utils/normalize';
import { cn } from '../../utils/cn';
import { describedBy, FieldShell, inputClass } from './Input';

export type ComboboxValue = number | string;

export interface ComboboxOption {
  value: ComboboxValue;
  label: string;
  /** Mã danh mục: cũng được dùng khi lọc. */
  code?: string;
  /** `false` → ẩn khỏi danh sách chọn; nếu đang được chọn thì hiện "(đã ẩn)". */
  isActive?: boolean;
  /** `true` → hiện "(đã xóa)" khi đang được chọn. */
  deleted?: boolean;
  /** Phụ đề nhỏ sau tên (vd "Cấp 3"). */
  description?: string;
}

export interface ComboboxProps {
  id?: string;
  label: string;
  options: ComboboxOption[];
  value: ComboboxValue | null;
  onChange: (value: ComboboxValue | null) => void;
  clearable?: boolean;
  placeholder?: string;
  loading?: boolean;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
}

function optionText(option: ComboboxOption): string {
  if (option.deleted) return `${option.label} (đã xóa)`;
  if (option.isActive === false) return `${option.label} (đã ẩn)`;
  return option.label;
}

export function Combobox({ id, label, options, value, onChange, clearable = true, placeholder, loading, disabled, required, error, hint, className }: ComboboxProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const selected = options.find((option) => option.value === value) ?? null;
  const visible = useMemo(() => {
    const needle = normalizeText(query);
    return options
      .filter((option) => option.isActive !== false && !option.deleted)
      .filter((option) => !needle || normalizeText(`${option.code ?? ''} ${option.label}`).includes(needle));
  }, [options, query]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const choose = (option: ComboboxOption) => {
    onChange(option.value);
    close();
  };
  const openList = () => {
    if (disabled) return;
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
          if (option) choose(option);
        }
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
  const displayValue = open ? query : selected ? optionText(selected) : '';

  return (
    <FieldShell id={inputId} label={label} required={required} error={error} hint={hint} className={className}>
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? `${inputId}-opt-${activeOption.value}` : undefined}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, error, hint)}
          autoComplete="off"
          disabled={disabled}
          placeholder={selected && !open ? undefined : placeholder}
          value={displayValue}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
          onFocus={openList}
          onBlur={close}
          onKeyDown={handleKeyDown}
          className={inputClass(error, cn('pr-16', selected?.isActive === false || selected?.deleted ? 'italic text-ink-600' : undefined))}
        />
        <div className="absolute inset-y-0 right-1 flex items-center gap-1">
          {clearable && selected && !disabled && (
            <button
              type="button"
              aria-label={`Xóa lựa chọn ${label}`}
              className="rounded p-1 text-ink-600 hover:text-ink-900"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(null);
                close();
                inputRef.current?.focus();
              }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <ChevronDown className="pointer-events-none mr-1 h-4 w-4 text-ink-500" aria-hidden="true" />
        </div>
        {open && (
          <ul
            id={listId}
            role="listbox"
            aria-label={label}
            className="absolute z-popover mt-1 max-h-60 w-full overflow-auto rounded-md border border-line bg-surface py-1 shadow-md"
          >
            {loading ? (
              <li role="presentation" className="px-3 py-2 text-sm text-ink-500">Đang tải…</li>
            ) : visible.length === 0 ? (
              <li role="presentation" className="px-3 py-2 text-sm text-ink-500">Không có kết quả</li>
            ) : (
              visible.map((option, index) => (
                <li
                  key={option.value}
                  id={`${inputId}-opt-${option.value}`}
                  role="option"
                  aria-selected={option.value === value}
                  className={cn(
                    'flex min-h-9 cursor-pointer items-center justify-between gap-2 px-3 py-1.5',
                    index === activeIndex && 'bg-primary-50',
                    option.value === value && 'font-semibold',
                    (option.isActive === false || option.deleted) && 'italic text-ink-600',
                  )}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(option)}
                >
                  <span>
                    {option.code && <span className="mr-2 font-mono text-xs text-ink-600">{option.code}</span>}
                    {option.label}
                    {option.description && <span className="ml-2 text-xs text-ink-600">{option.description}</span>}
                  </span>
                  {option.value === value && <Check className="h-4 w-4 shrink-0 text-primary-700" aria-hidden="true" />}
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </FieldShell>
  );
}
