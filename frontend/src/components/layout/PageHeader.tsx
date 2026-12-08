import type { ReactNode } from 'react';
import { usePageTitle } from './usePageTitle';

/** Tiêu đề trang (h1 nhận focus khi chuyển route) + vùng nút ở bên phải. */
export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  usePageTitle(title);
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
      <h1 tabIndex={-1} className="text-2xl font-semibold focus:outline-none">{title}</h1>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
