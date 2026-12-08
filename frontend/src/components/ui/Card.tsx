import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../utils/cn';

export function Card({ as: Tag = 'div', className, ...rest }: HTMLAttributes<HTMLElement> & { as?: 'div' | 'section' }) {
  return <Tag className={cn('rounded-md border border-line bg-surface shadow-sm', className)} {...rest} />;
}

export interface CardHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Icon 20px đầu tiêu đề (trang trí). */
  icon?: ReactNode;
  /** Tên thẻ tiêu đề (mặc định `h2`). */
  as?: 'h2' | 'h3';
  divider?: boolean;
  id?: string;
}

export function CardHeader({ title, description, actions, icon, as: Heading = 'h2', divider = false, id }: CardHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3 px-5 py-4', divider && 'border-b border-line')}>
      <div className="flex min-w-0 items-start gap-2">
        {icon && <span aria-hidden="true" className="mt-0.5 shrink-0 text-ink-600 [&>svg]:h-5 [&>svg]:w-5">{icon}</span>}
        <div className="min-w-0">
          <Heading id={id} className="text-xl font-semibold">{title}</Heading>
          {description && <p className="mt-0.5 text-ink-600">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 py-4', className)} {...rest} />;
}

export function CardFooter({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex justify-end gap-2 rounded-b-md border-t border-line bg-surface-muted px-5 py-3', className)} {...rest} />;
}
