import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface BreadcrumbItem {
  label: string;
  /** Không có `to` → chữ thường (tên phân hệ hoặc trang hiện tại). */
  to?: string;
}

/**
 * Đường dẫn "Phân hệ › Trang › …". Mục cuối là trang hiện tại (`aria-current="page"`, không là liên kết).
 * Dưới 640px chỉ còn mục cha liền trước, kèm mũi tên quay lại.
 */
export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  const parentIndex = items.length - 2;
  return (
    <nav aria-label="Đường dẫn" className="mb-1 text-sm text-ink-600">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          const isParent = index === parentIndex;
          return (
            <Fragment key={`${index}-${item.label}`}>
              <li className={cn('items-center sm:inline-flex', isParent || items.length === 1 ? 'inline-flex' : 'hidden')}>
                {isParent && <ChevronLeft className="mr-0.5 h-3.5 w-3.5 text-ink-400 sm:hidden" aria-hidden="true" />}
                {last ? (
                  <span aria-current="page" className="font-medium text-ink-900">{item.label}</span>
                ) : item.to ? (
                  <Link to={item.to} className="hover:underline">{item.label}</Link>
                ) : (
                  <span>{item.label}</span>
                )}
              </li>
              {!last && (
                <li aria-hidden="true" className="hidden items-center sm:inline-flex">
                  <ChevronRight className="h-3.5 w-3.5 text-ink-400" />
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
