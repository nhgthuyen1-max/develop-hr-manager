import type { ReactNode } from 'react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { ErrorState, Skeleton } from '../../components/ui/EmptyState';
import { formatNumber } from '../../utils/format';

export interface StatRow {
  key: string | number;
  name: string;
  count: number;
}

const percentFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

/** Tỉ lệ phần trăm trên `total`; tổng 0 → "0,0%". */
export const formatPercent = (count: number, total: number): string => `${percentFormat.format(total === 0 ? 0 : (count / total) * 100)}%`;

interface Props {
  title: string;
  rows: StatRow[] | undefined;
  /** Mẫu số của cột "Tỉ lệ". */
  total: number;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  /** Phần đầu thẻ (bộ chọn…). */
  controls?: ReactNode;
  emptyText?: string;
}

/** Thẻ thống kê: bảng (Tên, Số lượng, Tỉ lệ) + thanh ngang CSS; số liệu luôn có trong bảng. */
export function StatCard({ title, rows, total, loading, error, onRetry, controls, emptyText = 'Chưa có dữ liệu' }: Props) {
  const max = Math.max(1, ...(rows ?? []).map((row) => row.count));
  const summary = (rows ?? []).map((row) => `${row.name} ${formatNumber(row.count)}`).join(', ');
  return (
    <Card as="section" aria-label={title}>
      <CardHeader title={title} />
      <CardBody className="pt-0">
      {controls && <div className="mb-3">{controls}</div>}
      {error !== undefined && error !== null ? (
        <ErrorState title={`Không tải được ${title.toLowerCase()}`} error={error} onRetry={onRetry} />
      ) : loading || !rows ? (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">Đang tải dữ liệu…</span>
          {[0, 1, 2].map((index) => <Skeleton key={index} />)}
        </div>
      ) : rows.length === 0 ? (
        <p className="text-ink-600">{emptyText}</p>
      ) : (
        <table className="w-full text-left">
          <caption className="sr-only">{title}</caption>
          <thead className="text-xs font-medium uppercase tracking-wide text-ink-600">
            <tr>
              <th scope="col" className="py-1.5 pr-2">Tên</th>
              <th scope="col" className="py-1.5 pr-2 text-right">Số lượng</th>
              <th scope="col" className="py-1.5 pr-2 text-right">Tỉ lệ</th>
              <th scope="col" className="w-2/5 py-1.5"><span className="sr-only">Biểu đồ</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t border-line">
                <th scope="row" className="py-1.5 pr-2 font-normal">{row.name}</th>
                <td className="py-1.5 pr-2 text-right tabular-nums">{formatNumber(row.count)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{formatPercent(row.count, total)}</td>
                <td className="py-1.5">
                  <div role="img" aria-label={`${row.name}: ${formatNumber(row.count)} (${formatPercent(row.count, total)})`} className="h-2.5 rounded-full bg-neutral-chip">
                    <div className="h-2.5 rounded-full bg-primary-600" style={{ width: `${(row.count / max) * 100}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line-strong font-semibold">
              <th scope="row" className="py-1.5 pr-2">Tổng</th>
              <td className="py-1.5 pr-2 text-right tabular-nums">{formatNumber(total)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      )}
      {rows && rows.length > 0 && <p className="sr-only">Tóm tắt: {summary}</p>}
      </CardBody>
    </Card>
  );
}
