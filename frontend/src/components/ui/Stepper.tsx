import { Fragment } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface StepperItem {
  key: string;
  label: string;
}

export interface StepperProps {
  items: StepperItem[];
  /** Chỉ số (từ 0) của bước hiện tại. */
  current: number;
  label?: string;
}

/** Thanh các bước: đã xong có dấu tick, hiện tại `aria-current="step"`, bước sau mờ. */
export function Stepper({ items, current, label = 'Các bước' }: StepperProps) {
  return (
    <nav aria-label={label}>
      <ol className="flex items-center">
        {items.map((item, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <Fragment key={item.key}>
              {index > 0 && <li aria-hidden="true" className={cn('mx-3 h-0.5 min-w-6 flex-1', index <= current ? 'bg-primary-600' : 'bg-line')} />}
              <li aria-current={active ? 'step' : undefined} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold',
                    done && 'border-primary-600 bg-primary-600 text-white',
                    active && 'border-primary-600 bg-primary-50 text-primary-700',
                    !done && !active && 'border-line-strong bg-surface text-ink-600',
                  )}
                >
                  {done ? <Check className="h-4 w-4" /> : index + 1}
                </span>
                <span className={cn('text-base sm:whitespace-nowrap', active ? 'font-semibold text-ink-900' : 'text-ink-600 max-sm:sr-only')}>
                  {item.label}
                  {done && <span className="sr-only"> (đã xong)</span>}
                </span>
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
