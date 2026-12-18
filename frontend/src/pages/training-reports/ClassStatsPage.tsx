import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Layers, Users } from 'lucide-react';
import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { useLookupItems } from '../../api/lookups';
import { TRAINING_TYPE_LOOKUP } from '../../api/training';
import { exportClasses, useClasses, type ClassRow, type ClassesParams } from '../../api/trainingReports';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { cn } from '../../utils/cn';
import { isoToDisplay } from '../../utils/date';
import { formatNumber } from '../../utils/format';
import { linkButtonClass } from '../employees/List';
import { ExportExcelButton, ReportNote, useExporter, useReportYear, YearSelect } from './reportCommon';

const BREADCRUMB = [{ label: 'Đào tạo, bồi dưỡng' }, { label: 'Thống kê theo lớp' }];
const PAGE_SIZES = [20, 50, 100];
const DEFAULT_PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 300;
const SORT_OPTIONS = [
  { value: 'server', label: 'Thứ tự của máy chủ' },
  { value: 'name', label: 'Tên lớp A→Z' },
  { value: 'total', label: 'Tổng giảm dần' },
];
type SortMode = 'server' | 'name' | 'total';

const NOTE_LEGEND =
  'VCQL: lượt có chức vụ lãnh đạo, quản lý (kể cả người lao động có chức vụ). VCQH: lượt không giữ chức vụ nhưng thuộc quy hoạch còn hiệu lực — người đã tính ở VCQL không tính lại. ' +
  'VC: viên chức không giữ chức vụ, không thuộc quy hoạch. NLĐ: lượt không phải viên chức; có thể trùng với VCQL, VCQH. ' +
  'Tổng = VCQL + VCQH + VC + NLĐ như Excel nên có thể lớn hơn Số lượt (số lượt học thực của lớp). Kinh phí chỉ cộng lượt của viên chức, nguồn NSNN.';

const rowKey = (row: ClassRow): string => `${row.className}|${row.startDate}`;
const period = (row: ClassRow): string => `${row.startDate ? isoToDisplay(row.startDate) : '…'} – ${row.endDate ? isoToDisplay(row.endDate) : '…'}`;

function sortRows(rows: ClassRow[], mode: SortMode): ClassRow[] {
  if (mode === 'server') return rows;
  const copy = [...rows];
  if (mode === 'name') copy.sort((a, b) => a.className.localeCompare(b.className, 'vi'));
  else copy.sort((a, b) => b.total - a.total);
  return copy;
}

const numberCell = 'px-3 py-2 text-right tabular-nums';
const headCell = 'px-3 py-2 text-left text-xs font-semibold uppercase text-ink-600';

/** Trang `/training/classes`: số lượt học theo từng lớp trong năm, chia theo nhóm người học (UI-SPEC 26.4). */
export function ClassStatsPage() {
  const { year, setYear, invalidNotice } = useReportYear();
  const [searchParams, setSearchParams] = useSearchParams();
  const types = useLookupItems(TRAINING_TYPE_LOOKUP);
  const exporter = useExporter();
  const typeRaw = Number(searchParams.get('typeItemId'));
  const typeItemId = Number.isInteger(typeRaw) && typeRaw > 0 ? typeRaw : undefined;
  const q = searchParams.get('q')?.trim() ?? '';
  const [searchText, setSearchText] = useState(q);
  const [sortMode, setSortMode] = useState<SortMode>('server');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const patch = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next, { replace: true });
    setPage(1);
  };

  // Ô tìm: chờ 300 ms sau lần gõ cuối rồi mới đẩy lên URL.
  useEffect(() => {
    if (searchText.trim() === q) return undefined;
    const timer = setTimeout(() => patch({ q: searchText.trim() || undefined }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // `patch` đổi theo searchParams; chỉ đặt lại bộ đếm khi nội dung ô tìm đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  const params: ClassesParams = { year, typeItemId, q: q || undefined };
  const stats = useClasses(params);
  const data = stats.data;
  const rows = useMemo(() => sortRows(data?.rows ?? [], sortMode), [data, sortMode]);
  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);
  const filtering = typeItemId !== undefined || q !== '';
  const dimmed = stats.isPlaceholderData;
  const typeOptions = [{ value: '', label: 'Tất cả loại hình' }, ...(types.data ?? []).filter((item) => item.isActive && !item.deleted).map((item) => ({ value: String(item.id), label: item.name }))];
  const badRequest = stats.isError && isApiError(stats.error) && stats.error.status === 400;

  const clearFilters = () => {
    setSearchText('');
    patch({ q: undefined, typeItemId: undefined });
  };
  const download = () => void exporter.run('classes', () => exportClasses(params), `thong-ke-theo-lop-${year}.xlsx`);

  const body = (() => {
    if (stats.isPending) {
      return (
        <div aria-busy="true" className="space-y-2 p-4">
          <span className="sr-only">Đang tải thống kê…</span>
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-9 w-full" />)}
        </div>
      );
    }
    if (stats.isError && !data) {
      return (
        <div className="p-4">
          <ErrorState title="Không tải được thống kê theo lớp." error={stats.error} onRetry={() => void stats.refetch()} />
        </div>
      );
    }
    if (!data) return null;
    if (data.rows.length === 0) {
      return filtering ? (
        <EmptyState title="Không tìm thấy lớp phù hợp" description="Thử đổi hoặc bỏ bớt điều kiện lọc." action={<Button onClick={clearFilters}>Xóa bộ lọc</Button>} />
      ) : (
        <EmptyState
          icon={Layers}
          title={`Năm ${year} chưa có lớp nào`}
          description="Lớp hiện ở đây khi có ngày bắt đầu trong năm."
          action={
            <span className="flex items-center gap-3">
              <Link to="/training?course=new" className={linkButtonClass()}>Thêm lớp</Link>
              <Link to="/import?target=training" className="text-primary-700 hover:underline">Nhập từ Excel</Link>
            </span>
          }
        />
      );
    }
    const { totals } = data;
    const totalLabel = data.rows.length === 1 ? 'Tổng cộng' : `Tổng cộng (toàn bộ ${formatNumber(data.rows.length)} lớp)`;
    return (
      <>
        <div role="region" tabIndex={0} aria-label="Bảng thống kê theo lớp" className={cn('max-h-[70vh] overflow-auto', dimmed && 'opacity-60')} aria-busy={dimmed || undefined}>
          <table className="w-full min-w-[1100px] border-collapse text-sm">
            <caption className="sr-only">Thống kê số lượt học theo lớp năm {year}</caption>
            <thead className="sticky top-0 z-10 bg-surface-muted">
              <tr>
                <th scope="col" className={headCell}>TT</th>
                <th scope="col" className={cn(headCell, 'sticky left-0 z-20 min-w-64 bg-surface-muted')}>Lớp đào tạo, bồi dưỡng</th>
                <th scope="col" className={headCell}>Loại hình</th>
                <th scope="col" className={headCell}>Thời gian</th>
                {[['VCQL', 'Viên chức giữ chức vụ lãnh đạo, quản lý'], ['VCQH', 'Viên chức thuộc quy hoạch, không giữ chức vụ'], ['VC', 'Viên chức không quản lý, không quy hoạch'], ['NLĐ', 'Người lao động']].map(([text, title]) => (
                  <th key={text} scope="col" className={cn(headCell, 'text-right')}><abbr title={title}>{text}</abbr></th>
                ))}
                <th scope="col" className={cn(headCell, 'text-right')}>Tổng</th>
                <th scope="col" className={cn(headCell, 'hidden text-right xl:table-cell')}>Số lượt</th>
                <th scope="col" className={cn(headCell, 'text-right')}>Kinh phí viên chức (VND)</th>
                <th scope="col" className={headCell}><span className="sr-only">Xem người học</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row, index) => (
                <tr key={rowKey(row)} className="border-t border-line">
                  <td className="px-3 py-2 tabular-nums">{(page - 1) * pageSize + index + 1}</td>
                  <th scope="row" className="sticky left-0 min-w-64 bg-surface px-3 py-2 text-left font-medium">
                    {row.className}
                    {row.schoolName && <span className="block text-xs font-normal text-ink-600">{row.schoolName}</span>}
                  </th>
                  <td className="px-3 py-2"><Badge size="sm">{row.typeName}</Badge></td>
                  <td className="whitespace-nowrap px-3 py-2">{period(row)}</td>
                  <td className={numberCell}>{formatNumber(row.vcql)}</td>
                  <td className={numberCell}>{formatNumber(row.vcqh)}</td>
                  <td className={numberCell}>{formatNumber(row.vc)}</td>
                  <td className={numberCell}>{formatNumber(row.nld)}</td>
                  <td className={cn(numberCell, 'font-medium')}>{formatNumber(row.total)}</td>
                  <td className={cn(numberCell, 'hidden xl:table-cell')}>{formatNumber(row.turns)}</td>
                  <td className={numberCell}>{formatNumber(row.costVc)}</td>
                  <td className="px-3 py-2">
                    <Link
                      to={`/training?q=${encodeURIComponent(row.className)}&year=${year}`}
                      aria-label={`Xem người học của lớp ${row.className}`}
                      className="inline-flex items-center gap-1 text-primary-700 hover:underline"
                    >
                      <Users className="h-4 w-4 xl:hidden" aria-hidden="true" />
                      <span className="max-xl:sr-only">Xem</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 z-10 bg-surface-muted font-semibold">
              <tr className="border-t-2 border-line-strong">
                <td className="px-3 py-2" />
                <th scope="row" colSpan={3} className="sticky left-0 bg-surface-muted px-3 py-2 text-left">{totalLabel}</th>
                <td className={numberCell}>{formatNumber(totals.vcql)}</td>
                <td className={numberCell}>{formatNumber(totals.vcqh)}</td>
                <td className={numberCell}>{formatNumber(totals.vc)}</td>
                <td className={numberCell}>{formatNumber(totals.nld)}</td>
                <td className={numberCell}>{formatNumber(totals.total)}</td>
                <td className={cn(numberCell, 'hidden xl:table-cell')}>{formatNumber(totals.turns)}</td>
                <td className={numberCell}>{formatNumber(totals.costVc)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <details className="border-t border-line px-4 py-3 text-xs text-ink-600 sm:[&>summary]:hidden" open>
          <summary className="cursor-pointer">Cách tính các cột</summary>
          <p className="mt-1">{NOTE_LEGEND}</p>
        </details>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={rows.length}
          pageSizes={PAGE_SIZES}
          onChange={(nextPage, nextSize) => { setPage(nextPage); setPageSize(nextSize); }}
        />
      </>
    );
  })();

  return (
    <>
      <PageHeader
        title="Thống kê theo lớp"
        breadcrumb={BREADCRUMB}
        description="Số lượt học theo từng lớp trong năm, chia theo nhóm người học."
        actions={<ExportExcelButton busy={exporter.busy === 'classes'} disabled={!data || data.rows.length === 0} onClick={download} />}
      />
      <Card as="section" aria-label="Thống kê theo lớp" className="mb-4 overflow-hidden">
        <div className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-start gap-3">
            <YearSelect year={year} error={badRequest ? errorMessage(stats.error) : undefined} onChange={(next) => { setYear(next); setPage(1); }} />
            <Select
              label="Loại hình"
              wrapperClassName="w-56"
              options={typeOptions}
              value={typeItemId === undefined ? '' : String(typeItemId)}
              onChange={(value) => patch({ typeItemId: value || undefined })}
            />
            <div className="min-w-48 flex-1 basis-48">
              <Input label="Tên lớp" type="search" value={searchText} placeholder="Gõ không dấu cũng được" onChange={(event) => setSearchText(event.target.value)} />
            </div>
            <Select label="Sắp xếp" wrapperClassName="w-56" options={SORT_OPTIONS} value={sortMode} onChange={(value) => { setSortMode(value as SortMode); setPage(1); }} />
          </div>
          {invalidNotice && <p role="status" className="text-sm text-ink-600">{invalidNotice}</p>}
          <ReportNote year={year} />
          <p aria-live="polite" className="font-medium">
            {data && data.rows.length > 0 ? (
              <>
                <strong>{formatNumber(data.rows.length)}</strong> lớp · <strong>{formatNumber(data.totals.turns)}</strong> lượt · Tổng kinh phí viên chức (NSNN) <strong>{formatNumber(data.totals.costVc)} VND</strong>
              </>
            ) : ' '}
          </p>
        </div>
        <div className="border-t border-line">{body}</div>
      </Card>
    </>
  );
}
