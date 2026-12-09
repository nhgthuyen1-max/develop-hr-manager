import type { ReactNode } from 'react';
import { Breadcrumb, type BreadcrumbItem } from './Breadcrumb';
import { usePageTitle } from './usePageTitle';

export interface PageHeaderProps {
  title: string;
  /** Vùng nút ở bên phải tiêu đề (chỉ một nút `primary`). */
  actions?: ReactNode;
  breadcrumb?: BreadcrumbItem[];
  /** Mô tả ngắn dưới tiêu đề. */
  description?: ReactNode;
  /** Chip/trạng thái đặt cạnh tiêu đề. */
  meta?: ReactNode;
}

/** Tiêu đề trang (h1 nhận focus khi chuyển route) + breadcrumb, chip, mô tả và vùng nút hành động. */
export function PageHeader({ title, actions, breadcrumb, description, meta }: PageHeaderProps) {
  usePageTitle(title);
  return (
    <div className="mb-6">
      {breadcrumb && breadcrumb.length > 0 && <Breadcrumb items={breadcrumb} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 tabIndex={-1} className="text-2xl font-semibold focus:outline-none">{title}</h1>
          {meta}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full">{actions}</div>}
      </div>
      {description && <p className="mt-1 text-ink-600">{description}</p>}
    </div>
  );
}
