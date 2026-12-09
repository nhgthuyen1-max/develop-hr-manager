import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatNumber } from '../../utils/format';
import { cn } from '../../utils/cn';

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  /** Đổi trang hoặc cỡ trang (đổi cỡ trang luôn về trang 1). */
  onChange: (page: number, pageSize: number) => void;
  pageSizes?: number[];
}

/** Danh sách số trang rút gọn: 1 … 4 5 [6] 7 8 … 60. */
export function pageWindow(page: number, pageCount: number): Array<number | 'gap'> {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1]);
  const pages = [...wanted].filter((p) => p >= 1 && p <= pageCount).sort((a, b) => a - b);
  const result: Array<number | 'gap'> = [];
  pages.forEach((p, index) => {
    if (index > 0 && p - pages[index - 1] > 1) result.push('gap');
    result.push(p);
  });
  return result;
}

const pageButton = 'inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded border px-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const idleButton = 'border-line-strong bg-surface hover:bg-surface-muted';

export function Pagination({ page, pageSize, total, onChange, pageSizes = [25, 50, 100] }: PaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
      <p className="text-ink-600">
        Hiển thị {formatNumber(from)}–{formatNumber(to)} / {formatNumber(total)}
      </p>
      <nav aria-label="Phân trang" className="flex items-center gap-1">
        <button type="button" className={cn(pageButton, idleButton)} disabled={page <= 1} onClick={() => onChange(page - 1, pageSize)}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Trước
        </button>
        {/* Dưới 640px: rút gọn còn "Trang x/y" giữa hai nút Trước/Sau (UI-SPEC 22.10). */}
        <span className="px-2 text-ink-600 sm:hidden">Trang {page}/{pageCount}</span>
        {pageWindow(page, pageCount).map((item, index) =>
          item === 'gap' ? (
            <span key={`gap-${index}`} aria-hidden="true" className="hidden px-1 text-ink-600 sm:inline">…</span>
          ) : (
            <button
              key={item}
              type="button"
              aria-label={`Trang ${item}`}
              aria-current={item === page ? 'page' : undefined}
              className={cn(pageButton, 'hidden sm:inline-flex', item === page ? 'border-primary-600 bg-primary-600 text-white' : idleButton)}
              onClick={() => onChange(item, pageSize)}
            >
              {item}
            </button>
          ),
        )}
        <button type="button" className={cn(pageButton, idleButton)} disabled={page >= pageCount} onClick={() => onChange(page + 1, pageSize)}>
          Sau
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </nav>
      <label className="flex items-center gap-2 text-ink-600">
        Mỗi trang
        <select
          className="select-arrow h-8 appearance-none rounded border border-line-strong bg-surface pl-2 pr-8 text-ink-900"
          value={pageSize}
          onChange={(event) => onChange(1, Number(event.target.value))}
        >
          {pageSizes.map((size) => (
            <option key={size} value={size}>{size}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
