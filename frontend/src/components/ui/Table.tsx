import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '../../utils/cn';
import { ErrorState, Skeleton } from './EmptyState';
import { SkeletonAvatar } from './EmptyState';

export interface TableColumn<Row> {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  align?: 'left' | 'right' | 'center';
  /** Khóa sắp xếp gửi cho `onSort`; không có thì cột không sắp xếp được. */
  sortKey?: string;
  nowrap?: boolean;
  /** Lớp CSS thêm cho ô đầu cột và ô dữ liệu. */
  className?: string;
  /** Độ rộng cột (CSS), vd '120px'. */
  width?: string;
  /** Skeleton khi đang tải: 'avatar' = hình tròn + thanh chữ. */
  skeleton?: 'avatar';
}

export interface TableSort {
  key: string;
  direction: 'asc' | 'desc';
}

export interface TableProps<Row> {
  caption: string;
  columns: TableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string | number;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  empty?: ReactNode;
  sort?: TableSort | null;
  onSort?: (sortKey: string) => void;
  onRowClick?: (row: Row) => void;
  /** Số hàng skeleton khi đang tải lần đầu (mặc định 8). */
  skeletonRows?: number;
  /** Lớp CSS thêm cho từng hàng (vd tô nền hàng vừa thêm). */
  rowClassName?: (row: Row) => string | undefined;
  /** `compact` (hàng 40px, mặc định) hoặc `comfortable` (hàng 52px). */
  density?: 'comfortable' | 'compact';
  /** Cột đầu dính trái khi cuộn ngang. */
  stickyFirstColumn?: boolean;
  /** Thanh dưới bảng nằm trong cùng thẻ (vd phân trang). */
  footer?: ReactNode;
  /** Không vẽ viền/bóng ngoài: dùng khi bảng nằm trong một `Card` đã bọc toolbar. */
  bare?: boolean;
}

const DEFAULT_SKELETON_ROWS = 8;

export function Table<Row>({ caption, columns, rows, rowKey, loading, error, onRetry, empty, sort, onSort, onRowClick, skeletonRows = DEFAULT_SKELETON_ROWS, rowClassName, density = 'compact', stickyFirstColumn = false, footer, bare = false }: TableProps<Row>) {
  const rowHeight = density === 'comfortable' ? 'h-[52px]' : 'h-10';
  const cellClass = (column: TableColumn<Row>, index: number) =>
    cn(
      'px-3',
      column.align === 'right' && 'text-right tabular-nums',
      column.align === 'center' && 'text-center',
      stickyFirstColumn && index === 0 && 'sticky left-0 z-[1] bg-inherit',
      column.className,
    );
  if (error !== undefined && error !== null) return <ErrorState title={`Không tải được ${caption.toLowerCase()}`} error={error} onRetry={onRetry} />;
  if (!loading && rows.length === 0 && empty) return <>{empty}</>;

  return (
    <div className={cn('bg-surface', !bare && 'overflow-hidden rounded-md border border-line shadow-sm')}>
      <div className="overflow-x-auto" tabIndex={0} aria-label={`Bảng ${caption}`}>
        <table className="w-full border-collapse text-left" aria-busy={loading || undefined}>
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-[2] bg-surface-muted text-xs text-ink-600">
            <tr>
              {columns.map((column, index) => {
                const sorted = sort && column.sortKey === sort.key ? sort.direction : null;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={column.sortKey ? (sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none') : undefined}
                    style={column.width ? { width: column.width } : undefined}
                    className={cn('h-10 border-b border-line bg-surface-muted font-semibold', cellClass(column, index), stickyFirstColumn && index === 0 && 'z-[3]')}
                  >
                    {column.sortKey && onSort ? (
                      <button type="button" className="inline-flex items-center gap-1 font-semibold hover:text-ink-900" onClick={() => onSort(column.sortKey as string)}>
                        {column.header}
                        {sorted === 'asc' && <ChevronUp className="h-3.5 w-3.5 text-primary-700" aria-hidden="true" />}
                        {sorted === 'desc' && <ChevronDown className="h-3.5 w-3.5 text-primary-700" aria-hidden="true" />}
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className={cn(loading && rows.length > 0 && 'opacity-60')}>
            {loading && rows.length === 0 ? (
              <>
                <tr>
                  <td colSpan={columns.length} className="sr-only" role="status">Đang tải dữ liệu…</td>
                </tr>
                {Array.from({ length: skeletonRows }, (_, index) => (
                  <tr key={index} className={cn(rowHeight, 'border-t border-line bg-surface')}>
                    {columns.map((column, columnIndex) => (
                      <td key={column.key} className={cellClass(column, columnIndex)}>
                        {column.skeleton === 'avatar' ? (
                          <span className="flex items-center gap-2"><SkeletonAvatar size={32} /><Skeleton className="h-3 w-24" /></span>
                        ) : (
                          <Skeleton />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </>
            ) : (
              rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  className={cn(rowHeight, 'border-t border-line bg-surface hover:bg-surface-muted', onRowClick && 'cursor-pointer hover:bg-primary-50', rowClassName?.(row))}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={onRowClick ? (event) => event.key === 'Enter' && onRowClick(row) : undefined}
                >
                  {columns.map((column, index) => (
                    <td key={column.key} className={cn(cellClass(column, index), column.nowrap && 'whitespace-nowrap')}>
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {footer && <div className="border-t border-line px-4">{footer}</div>}
    </div>
  );
}
