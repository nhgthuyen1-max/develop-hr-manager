import type { ReactNode } from 'react';
import { CircleCheck, Info, TriangleAlert, XCircle } from 'lucide-react';
import { cn } from '../../utils/cn';

export type CalloutTone = 'info' | 'success' | 'warn' | 'danger';

export interface CalloutProps {
  tone?: CalloutTone;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  /** Thay icon mặc định theo tông. */
  icon?: ReactNode;
  /** Ghi đè vai trò mặc định (`alert` cho `danger`, `status` cho tông còn lại), vd lỗi cần đọc ngay dù tông `warn`. */
  role?: 'alert' | 'status';
  className?: string;
}

const TONE: Record<CalloutTone, { box: string; Icon: typeof Info }> = {
  info: { box: 'border-primary-200 bg-primary-50 text-primary-700', Icon: Info },
  success: { box: 'border-success-200 bg-success-50 text-success-700', Icon: CircleCheck },
  warn: { box: 'border-warn-200 bg-warn-50 text-warn-800', Icon: TriangleAlert },
  danger: { box: 'border-danger-200 bg-danger-50 text-danger-700', Icon: XCircle },
};

/** Khối thông báo trong trang. `role="alert"` cho lỗi, `role="status"` cho các tông còn lại. */
export function Callout({ tone = 'info', title, children, actions, icon, role, className }: CalloutProps) {
  const { box, Icon } = TONE[tone];
  return (
    <div role={role ?? (tone === 'danger' ? 'alert' : 'status')} className={cn('flex items-start gap-3 rounded-md border p-4', box, className)}>
      <span aria-hidden="true" className="mt-0.5 shrink-0">{icon ?? <Icon className="h-5 w-5" />}</span>
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title ? 'mt-0.5' : undefined)}>{children}</div>}
        {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}
