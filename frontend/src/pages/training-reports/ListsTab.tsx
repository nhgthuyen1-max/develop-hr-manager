import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, GraduationCap } from 'lucide-react';
import { SCOPE_LABEL, type CourseScope } from '../../api/training';
import {
  exportBoiDuong, exportChuyenMon, type BoiDuongList, type BoiDuongRow, type ChuyenMonList, type ChuyenMonRow, type ListRow,
} from '../../api/trainingReports';
import { useIsAdmin } from '../../auth/AuthProvider';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { KpiCard } from '../../components/ui/KpiCard';
import { Pagination } from '../../components/ui/Pagination';
import { cn } from '../../utils/cn';
import { isoToDisplay } from '../../utils/date';
import { formatNumber } from '../../utils/format';
import { normalizeText } from '../../utils/normalize';
import { CONFIG_PATH } from './CheckTab';
import { ExportExcelButton, useExporter } from './reportCommon';

const PAGE_SIZES = [50, 100, 200];
const percentFormat = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatPercent = (value: number): string => `${percentFormat.format(value)}%`;

interface QueryLike<T> {
  data?: T;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

const th = 'px-3 py-2 text-left text-xs font-semibold text-ink-600';
const td = 'px-3 py-2 align-top';

function ScopeBadge({ scope }: { scope: CourseScope | null }) {
  return scope === null ? <Badge tone="warn" size="sm">Chưa xác định</Badge> : <Badge size="sm">{SCOPE_LABEL[scope]}</Badge>;
}

function StaffCell({ row }: { row: ListRow }) {
  return (
    <>
      {row.fullName}
      <a
        href={`/employees/code/${encodeURIComponent(row.staffCode)}`}
        target="_blank"
        rel="noopener"
        aria-label={`Mở hồ sơ ${row.staffCode} (mở tab mới)`}
        className="mt-0.5 flex items-center gap-1 font-mono text-xs font-normal text-primary-700 hover:underline"
      >
        {row.staffCode}<ExternalLink className="h-3 w-3" aria-hidden="true" />
      </a>
    </>
  );
}

function OpenCourseButton({ row, onOpenCourse }: { row: ListRow; onOpenCourse: (courseId: number) => void }) {
  return <button type="button" aria-label={`Mở lớp ${row.className} của ${row.staffCode}`} className="text-left text-primary-700 hover:underline" onClick={() => onOpenCourse(row.courseId)}>{row.className}</button>;
}

/** Lọc tại client không dấu theo họ tên, Mã CBVC, tên lớp. */
function filterRows<T extends ListRow>(rows: T[], term: string): T[] {
  const needle = normalizeText(term.trim());
  if (!needle) return rows;
  return rows.filter((row) => normalizeText(`${row.fullName} ${row.staffCode} ${row.className}`).includes(needle));
}

interface ListsTabProps {
  kind: 'boi-duong' | 'chuyen-mon';
  year: number;
  query: QueryLike<BoiDuongList> | QueryLike<ChuyenMonList>;
  onOpenCourse: (courseId: number) => void;
}

/** Hai tab danh sách của Báo cáo năm: Danh sách bồi dưỡng (BC BD) và Danh sách đào tạo chuyên môn (BC CM). */
export function ListsTab({ kind, year, query, onOpenCourse }: ListsTabProps) {
  const exporter = useExporter();
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const isBd = kind === 'boi-duong';
  const rows = useMemo<ListRow[]>(() => filterRows((query.data?.rows ?? []) as ListRow[], term), [query.data, term]);
  const title = isBd ? 'bồi dưỡng' : 'đào tạo chuyên môn';

  if (query.isPending) {
    return (
      <div aria-busy="true" className="space-y-2 p-4">
        <span className="sr-only">Đang tải danh sách…</span>
        {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-9 w-full" />)}
      </div>
    );
  }
  if (!query.data) {
    return <div className="p-4"><ErrorState title={`Không tải được danh sách ${title}.`} error={query.error} onRetry={() => void query.refetch()} /></div>;
  }
  const total = query.data.rows.length;
  const download = () => exporter.run(
    kind,
    () => (isBd ? exportBoiDuong(year) : exportChuyenMon(year)),
    isBd ? `danh-sach-boi-duong-${year}.xlsx` : `danh-sach-dao-tao-chuyen-mon-${year}.xlsx`,
  );
  const explain = isBd
    ? `Gồm mọi lượt bồi dưỡng có ngày bắt đầu trong năm ${year}, cả người lao động và lượt chưa xếp nhóm loại hình (như sheet BC BD).`
    : `Gồm các lượt thuộc nhóm "A. Đào tạo" có ngày bắt đầu trong năm ${year}. Trình độ theo Loại bằng của lớp (Đại học / Sau đại học / Khác).`;

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1 basis-48">
          <Input label="Tìm trong danh sách" type="search" value={term} placeholder="Họ tên, Mã CBVC, tên lớp" onChange={(event) => { setTerm(event.target.value); setPage(1); }} />
        </div>
        <Button onClick={() => void query.refetch()}>Làm mới</Button>
        <ExportExcelButton busy={exporter.busy === kind} disabled={total === 0} onClick={() => void download()} />
      </div>
      <p className="text-sm text-ink-600">{explain}</p>
      {isBd && <DoctorNurseCards list={query.data as BoiDuongList} />}
      {total === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title={`Năm ${year} chưa có lượt ${title} nào`}
          action={<Link to="/training?course=new" className="text-primary-700 hover:underline">Thêm lớp</Link>}
        />
      ) : rows.length === 0 ? (
        <EmptyState title="Không tìm thấy lượt phù hợp" action={<Button onClick={() => setTerm('')}>Xóa tìm kiếm</Button>} />
      ) : (
        <>
          {isBd
            ? <BoiDuongTable year={year} rows={rows.slice((page - 1) * pageSize, page * pageSize) as BoiDuongRow[]} onOpenCourse={onOpenCourse} />
            : <ChuyenMonTable year={year} rows={rows.slice((page - 1) * pageSize, page * pageSize) as ChuyenMonRow[]} onOpenCourse={onOpenCourse} />}
          <Pagination page={page} pageSize={pageSize} total={rows.length} pageSizes={PAGE_SIZES} onChange={(nextPage, nextSize) => { setPage(nextPage); setPageSize(nextSize); }} />
        </>
      )}
    </div>
  );
}

function DoctorNurseCards({ list }: { list: BoiDuongList }) {
  const isAdmin = useIsAdmin();
  const card = (label: string, noun: string, count: number, total: number | null, percent: number | null) => (
    <KpiCard
      label={label}
      value={percent === null ? count : <>{count}<span className="text-lg font-normal text-ink-600">/{total}</span></>}
      tone="info"
      hint={
        percent === null ? (
          <>
            {noun}. Chưa nhập tổng số {noun.toLowerCase()} để tính tỷ lệ.{' '}
            {isAdmin ? <Link to={`${CONFIG_PATH}#tong-so`} className="text-primary-700 underline">Nhập ở Cấu hình báo cáo đào tạo</Link> : 'Báo quản trị viên nhập.'}
          </>
        ) : `${noun}, đạt ${formatPercent(percent)}`
      }
    />
  );
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        {card('Bác sĩ đã cử đi học', 'Bác sĩ', list.doctorCount, list.totalDoctors, list.doctorPercent)}
        {card('Điều dưỡng đã cử đi học', 'Điều dưỡng', list.nurseCount, list.totalNurses, list.nursePercent)}
      </div>
      <p className="mt-2 text-xs text-ink-600">Đếm người, không đếm lượt; theo chức danh nghề nghiệp đang ghi ở hồ sơ.</p>
    </div>
  );
}

const dates = (row: ListRow) => (
  <>
    <td className={cn(td, 'whitespace-nowrap')}>{isoToDisplay(row.startDate)}</td>
    <td className={cn(td, 'whitespace-nowrap')}>{row.endDate ? isoToDisplay(row.endDate) : '—'}</td>
  </>
);

function BoiDuongTable({ year, rows, onOpenCourse }: { year: number; rows: BoiDuongRow[]; onOpenCourse: (courseId: number) => void }) {
  return (
    <div role="region" tabIndex={0} aria-label="Danh sách bồi dưỡng" className="overflow-auto">
      <table className="w-full min-w-[1200px] border-collapse text-sm">
        <caption className="sr-only">Danh sách viên chức, người lao động được cử tham gia bồi dưỡng năm {year}</caption>
        <thead className="bg-surface-muted">
          <tr>
            {['STT', 'Họ và tên', 'Khoa/phòng', 'Chức danh/chức vụ', 'Tên lớp', 'Ngày bắt đầu', 'Ngày kết thúc', 'Tên trường', 'Kinh phí (VND)', 'Loại hình', 'Chức danh nghề nghiệp', 'Phạm vi'].map((header) => <th key={header} scope="col" className={th}>{header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.courseId} className="border-t border-line">
              <td className={cn(td, 'tabular-nums')}>{row.stt}</td>
              <th scope="row" className={cn(td, 'sticky left-0 bg-surface text-left font-medium')}><StaffCell row={row} /></th>
              <td className={td}>{row.departmentName}</td>
              <td className={td}>{row.titleOrPosition ?? '—'}</td>
              <td className={td}><OpenCourseButton row={row} onOpenCourse={onOpenCourse} /></td>
              {dates(row)}
              <td className={td}>{row.schoolName ?? '—'}</td>
              <td className={cn(td, 'text-right tabular-nums')}>{row.cost === null ? '—' : formatNumber(row.cost)}</td>
              <td className={td}>{row.typeName}</td>
              <td className={td}>{row.professionalTitleName ?? '—'}</td>
              <td className={td}><ScopeBadge scope={row.scope} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DEGREE_COLUMNS = ['DAI_HOC', 'SAU_DAI_HOC', 'KHAC'] as const;

function ChuyenMonTable({ year, rows, onOpenCourse }: { year: number; rows: ChuyenMonRow[]; onOpenCourse: (courseId: number) => void }) {
  return (
    <div role="region" tabIndex={0} aria-label="Danh sách đào tạo chuyên môn" className="overflow-auto">
      <table className="w-full min-w-[1100px] border-collapse text-sm">
        <caption className="sr-only">Danh sách viên chức được cử đi đào tạo chuyên môn năm {year}</caption>
        <thead className="bg-surface-muted">
          <tr>
            <th scope="col" rowSpan={2} className={th}>STT</th>
            <th scope="col" rowSpan={2} className={th}>Họ và tên</th>
            <th scope="col" rowSpan={2} className={th}>Khoa/phòng</th>
            <th scope="col" rowSpan={2} className={th}>Chức danh</th>
            <th scope="colgroup" colSpan={3} className={cn(th, 'text-center')}>Tên lớp</th>
            <th scope="col" rowSpan={2} className={th}>Ngày bắt đầu</th>
            <th scope="col" rowSpan={2} className={th}>Ngày kết thúc</th>
            <th scope="colgroup" colSpan={2} className={cn(th, 'text-center')}>Tên trường</th>
          </tr>
          <tr>
            {['Đại học', 'Sau đại học', 'Khác', 'Trong nước', 'Ngoài nước'].map((header) => <th key={header} scope="col" className={th}>{header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.courseId} className="border-t border-line">
              <td className={cn(td, 'tabular-nums')}>{row.stt}</td>
              <th scope="row" className={cn(td, 'text-left font-medium')}><StaffCell row={row} /></th>
              <td className={td}>{row.departmentName}</td>
              <td className={td}>{row.titleOrPosition ?? '—'}</td>
              {DEGREE_COLUMNS.map((column) => (
                <td key={column} className={td}>{row.degreeColumn === column ? <OpenCourseButton row={row} onOpenCourse={onOpenCourse} /> : null}</td>
              ))}
              {dates(row)}
              <td className={td}>
                {row.scope !== 'FOREIGN' && (
                  <>
                    {row.schoolName ?? '—'}
                    {row.scope === null && <Badge tone="warn" size="sm" className="ml-1">Chưa xác định phạm vi</Badge>}
                  </>
                )}
              </td>
              <td className={td}>{row.scope === 'FOREIGN' ? (row.schoolName ?? '—') : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
