import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';
import { ErrorState, Skeleton } from './EmptyState';

export interface TableColumn<Row> {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  align?: 'left' | 'right';
  /** Khóa sắp xếp gửi cho `onSort`; không có thì cột không sắp xếp được. */
  sortKey?: string;
  nowrap?: boolean;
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
}

const DEFAULT_SKELETON_ROWS = 8;

export function Table<Row>({ caption, columns, rows, rowKey, loading, error, onRetry, empty, sort, onSort, onRowClick, skeletonRows = DEFAULT_SKELETON_ROWS, rowClassName }: TableProps<Row>) {
  if (error !== undefined && error !== null) return <ErrorState title={`Không tải được ${caption.toLowerCase()}`} error={error} onRetry={onRetry} />;
  if (!loading && rows.length === 0 && empty) return <>{empty}</>;

  return (
    <div className="overflow-x-auto rounded-md border border-line bg-surface shadow-sm" tabIndex={0} aria-label={`Bảng ${caption}`}>
      <table className="w-full border-collapse text-left" aria-busy={loading || undefined}>
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-canvas text-sm text-ink-600">
          <tr>
            {columns.map((column) => {
              const sorted = sort && column.sortKey === sort.key ? sort.direction : null;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={column.sortKey ? (sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none') : undefined}
                  className={cn('px-3 py-2 font-semibold', column.align === 'right' && 'text-right')}
                >
                  {column.sortKey && onSort ? (
                    <button type="button" className="font-semibold hover:underline" onClick={() => onSort(column.sortKey as string)}>
                      {column.header}
                      {sorted && <span aria-hidden="true"> {sorted === 'asc' ? '▲' : '▼'}</span>}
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
                <tr key={index} className="h-10 border-t border-line">
                  {columns.map((column) => (
                    <td key={column.key} className="px-3"><Skeleton /></td>
                  ))}
                </tr>
              ))}
            </>
          ) : (
            rows.map((row) => (
              <tr
                key={rowKey(row)}
                className={cn('h-10 border-t border-line', onRowClick && 'cursor-pointer hover:bg-primary-50', rowClassName?.(row))}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick ? (event) => event.key === 'Enter' && onRowClick(row) : undefined}
              >
                {columns.map((column) => (
                  <td key={column.key} className={cn('px-3', column.align === 'right' && 'text-right tabular-nums', column.nowrap && 'whitespace-nowrap')}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
