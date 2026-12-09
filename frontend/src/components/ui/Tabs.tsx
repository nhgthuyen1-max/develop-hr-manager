import { useRef, type KeyboardEvent } from 'react';
import { cn } from '../../utils/cn';

export interface TabItem {
  key: string;
  label: string;
  disabled?: boolean;
  /** Chấm đỏ báo tab chứa trường lỗi. */
  hasError?: boolean;
  /** Giải thích khi vô hiệu hóa (tooltip). */
  title?: string;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onChange: (key: string) => void;
  label: string;
  /** Tiền tố id để nối `aria-controls` với vùng nội dung `${idPrefix}-panel-${key}`. */
  idPrefix?: string;
  /** Có hàm này thì tab vô hiệu hóa vẫn bấm được (không chuyển tab) để hiện hướng dẫn. */
  onDisabledClick?: (key: string) => void;
}

export const tabId = (idPrefix: string, key: string): string => `${idPrefix}-tab-${key}`;
export const panelId = (idPrefix: string, key: string): string => `${idPrefix}-panel-${key}`;

export function Tabs({ items, value, onChange, label, idPrefix = 'tabs', onDisabledClick }: TabsProps) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const enabled = items.filter((item) => !item.disabled);

  const handleKeyDown = (event: KeyboardEvent) => {
    const index = enabled.findIndex((item) => item.key === value);
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (index + 1) % enabled.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + enabled.length) % enabled.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = enabled.length - 1;
    if (next === null || enabled.length === 0) return;
    event.preventDefault();
    const target = enabled[next];
    onChange(target.key);
    refs.current[target.key]?.focus();
  };

  return (
    <div role="tablist" aria-label={label} onKeyDown={handleKeyDown} className="flex gap-1 overflow-x-auto border-b border-line">
      {items.map((item) => {
        const selected = item.key === value;
        return (
          <button
            key={item.key}
            ref={(element) => {
              refs.current[item.key] = element;
            }}
            id={tabId(idPrefix, item.key)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId(idPrefix, item.key)}
            aria-disabled={item.disabled || undefined}
            disabled={item.disabled && !onDisabledClick}
            title={item.title}
            tabIndex={selected ? 0 : -1}
            onClick={() => (item.disabled ? onDisabledClick?.(item.key) : onChange(item.key))}
            className={cn(
              'relative -mb-px whitespace-nowrap border-b-2 px-4 py-2.5 font-medium transition-colors disabled:cursor-not-allowed disabled:text-ink-600 disabled:opacity-60',
              selected ? 'border-primary-600 font-semibold text-primary-700' : 'border-transparent text-ink-600 hover:border-line-strong hover:text-ink-900',
            )}
          >
            {item.label}
            {item.hasError && (
              <>
                <span aria-hidden="true" className="ml-1 inline-block h-2 w-2 rounded-full bg-danger-700" />
                <span className="sr-only"> (có lỗi)</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
