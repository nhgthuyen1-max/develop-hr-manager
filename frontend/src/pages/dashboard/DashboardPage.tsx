import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Plus, ShieldCheck, UserRound, Users, Wrench } from 'lucide-react';
import { toOptions, useUnits } from '../../api/lookups';
import { usePendingBadge } from '../../api/planning';
import { useSummary, type Summary } from '../../api/stats';
import { useSystemStatus } from '../../api/system';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Combobox } from '../../components/ui/Combobox';
import { ErrorState, Skeleton } from '../../components/ui/EmptyState';
import { KpiCard } from '../../components/ui/KpiCard';
import { Avatar } from '../../components/ui/Avatar';
import { formatNumber } from '../../utils/format';
import { readRecentProfiles } from '../../utils/recentProfiles';
import { linkButtonClass } from '../employees/List';
import { formatPercent } from '../stats/StatCard';

const TOP_DEPARTMENTS = 8;
const GATE_LABEL: Record<string, string> = {
  OPEN: 'Mở',
  IMPORTING: 'Đang nhập dữ liệu',
  RESTORING: 'Đang khôi phục',
  RESTORE_FAILED: 'Khôi phục lỗi',
};
const DONUT_COLORS = ['#2563eb', '#0891b2', '#94a3b8'];

interface Row {
  key: string | number;
  name: string;
  count: number;
}

function LoadingRows() {
  return (
    <div role="status" className="flex flex-col gap-2">
      <span className="sr-only">Đang tải dữ liệu…</span>
      {[0, 1, 2].map((index) => <Skeleton key={index} />)}
    </div>
  );
}

/** Thẻ biểu đồ: tải/lỗi/rỗng độc lập, nội dung do `children` vẽ khi có dữ liệu. */
function ChartCard({ title, summary, rows, onRetry, children }: { title: string; summary: ReturnType<typeof useSummary>; rows: Row[]; onRetry: () => void; children: ReactNode }) {
  return (
    <Card as="section" aria-label={title}>
      <CardHeader title={title} actions={<Link to="/stats" className="text-sm text-primary-700 hover:underline">Xem bảng số liệu</Link>} />
      <CardBody className="pt-0">
        {summary.isError ? (
          <ErrorState title={`Không tải được ${title.toLowerCase()}`} error={summary.error} onRetry={onRetry} />
        ) : summary.isPending ? (
          <LoadingRows />
        ) : rows.length === 0 ? (
          <p className="text-ink-600">Chưa có dữ liệu</p>
        ) : children}
      </CardBody>
    </Card>
  );
}

function HorizontalBars({ rows }: { rows: Row[] }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.key} className="grid grid-cols-[minmax(6rem,10rem)_1fr_3rem] items-center gap-3">
          <span className="truncate" title={row.name}>{row.name}</span>
          <span role="img" aria-label={`${row.name}: ${formatNumber(row.count)}`} className="h-2.5 rounded-full bg-neutral-chip">
            <span className="block h-2.5 rounded-full bg-primary-600" style={{ width: `${(row.count / max) * 100}%` }} />
          </span>
          <b className="text-right tabular-nums">{formatNumber(row.count)}</b>
        </li>
      ))}
    </ul>
  );
}

function GenderDonut({ rows, total }: { rows: Row[]; total: number }) {
  let from = 0;
  const stops = rows.map((row, index) => {
    const to = from + (total === 0 ? 0 : (row.count / total) * 100);
    const stop = `${DONUT_COLORS[index % DONUT_COLORS.length]} ${from}% ${to}%`;
    from = to;
    return stop;
  });
  const description = rows.map((row) => `${row.name} ${formatPercent(row.count, total)}`).join(', ');
  return (
    <div className="flex flex-wrap items-center gap-8">
      <div role="img" aria-label={`Biểu đồ tròn: ${description}`} className="grid h-36 w-36 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${stops.join(', ')})` }}>
        <div className="grid h-24 w-24 place-items-center rounded-full bg-surface text-center">
          <div>
            <b className="text-xl tabular-nums">{formatNumber(total)}</b>
            <div className="text-xs text-ink-600">nhân sự</div>
          </div>
        </div>
      </div>
      <table className="min-w-48">
        <caption className="sr-only">Giới tính</caption>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.key}>
              <th scope="row" className="py-1.5 pr-4 text-left font-normal">
                <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ background: DONUT_COLORS[index % DONUT_COLORS.length] }} />{row.name}</span>
              </th>
              <td className="py-1.5 pr-4 text-right tabular-nums">{formatNumber(row.count)}</td>
              <td className="py-1.5 text-right tabular-nums text-ink-600">{formatPercent(row.count, total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AgeColumns({ rows }: { rows: Row[] }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <ul className="flex h-52 items-end gap-5">
      {rows.map((row) => (
        <li key={row.key} className="flex h-full flex-1 flex-col justify-end text-center">
          <b className="tabular-nums">{formatNumber(row.count)}</b>
          <span role="img" aria-label={`${row.name}: ${formatNumber(row.count)}`} className="mt-1 block rounded-t-md bg-primary-600" style={{ height: `${Math.max(2, (row.count / max) * 75)}%` }} />
          <span className="mt-1.5 text-xs text-ink-600">{row.name}</span>
        </li>
      ))}
    </ul>
  );
}

const rowsOf = (summary: Summary | undefined) => ({
  departments: (summary?.byDepartment ?? []).map((row) => ({ key: row.id, name: row.name, count: row.count })).sort((a, b) => b.count - a.count).slice(0, TOP_DEPARTMENTS),
  gender: (summary?.byGender ?? []).map((row) => ({ key: row.gender, name: row.label, count: row.count })),
  ages: (summary?.byAgeGroup ?? []).map((row) => ({ key: row.key, name: row.label, count: row.count })),
});

function KpiRow({ summary, total, femalePercent }: { summary: ReturnType<typeof useSummary>; total: number; femalePercent: string }) {
  const pending = usePendingBadge();
  const status = useSystemStatus();
  const gate = status.data?.writeGate;
  const ready = summary.isSuccess;
  return (
    <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard icon={Users} label="Đang làm việc" value={ready ? formatNumber(total) : '—'} />
      <KpiCard icon={UserRound} tone="info" label="Nữ / Nam" value={<span className="whitespace-nowrap text-2xl">{ready ? femalePercent : '—'}</span>} />
      <KpiCard to="/planning/pending" icon={Wrench} tone="warn" label="Chuỗi cũ chờ chuẩn hóa" value={pending.isSuccess ? formatNumber(pending.data ?? 0) : '—'} />
      <KpiCard icon={ShieldCheck} tone={gate === undefined || gate === 'OPEN' ? 'success' : 'warn'} label="Cổng ghi dữ liệu" value={<span className="text-xl">{gate ? GATE_LABEL[gate] ?? gate : '—'}</span>} />
    </div>
  );
}

function RecentProfiles() {
  const [items] = useState(readRecentProfiles);
  return (
    <Card as="section" aria-label="Hồ sơ mở gần đây" className="mt-4">
      <CardHeader title="Hồ sơ mở gần đây" actions={<Badge>Lưu trên trình duyệt này</Badge>} />
      <CardBody className="pt-0">
        {items.length === 0 ? (
          <p className="text-ink-600">Chưa có hồ sơ nào được mở trên trình duyệt này.</p>
        ) : (
          <ul className="flex flex-wrap gap-3">
            {items.map((item) => (
              <li key={item.id}>
                <Link to={`/employees/${item.id}`} className="flex items-center gap-3 rounded-md border border-line px-3.5 py-2.5 hover:border-primary-200 hover:bg-primary-50/40">
                  <Avatar name={item.fullName} seed={item.id} size={32} />
                  <span className="flex flex-col leading-tight">
                    <span className="font-medium">{item.fullName}</span>
                    <span className="font-mono text-xs text-ink-600">{item.staffCode}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

/** `/dashboard` "Tổng quan": chỉ dùng API thống kê/hệ thống sẵn có và danh sách hồ sơ mở gần đây trong trình duyệt. */
export function DashboardPage() {
  const [unitId, setUnitId] = useState<number | null>(null);
  const units = useUnits();
  const summary = useSummary(unitId);
  const options = useMemo(() => toOptions(units.data?.filter((unit) => !unit.deleted)), [units.data]);
  const rows = useMemo(() => rowsOf(summary.data), [summary.data]);
  const total = summary.data?.total ?? 0;
  const female = rows.gender.find((row) => row.key === 'FEMALE');
  const male = rows.gender.find((row) => row.key === 'MALE');
  const femalePercent = `${formatPercent(female?.count ?? 0, total)} / ${formatPercent(male?.count ?? 0, total)}`;
  const retry = () => void summary.refetch();

  return (
    <div>
      <PageHeader
        title="Tổng quan"
        description="Số liệu nhân sự đang làm việc."
        breadcrumb={[{ label: 'Nhân sự' }, { label: 'Tổng quan' }]}
        actions={<Combobox label="Đơn vị" className="w-64" placeholder="Tất cả" options={options} value={unitId} onChange={(value) => setUnitId(value === null ? null : Number(value))} />}
      />
      <KpiRow summary={summary} total={total} femalePercent={femalePercent} />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Theo khoa/phòng" summary={summary} rows={rows.departments} onRetry={retry}><HorizontalBars rows={rows.departments} /></ChartCard>
        <ChartCard title="Theo giới tính" summary={summary} rows={rows.gender} onRetry={retry}><GenderDonut rows={rows.gender} total={total} /></ChartCard>
        <ChartCard title="Theo nhóm tuổi" summary={summary} rows={rows.ages} onRetry={retry}><AgeColumns rows={rows.ages} /></ChartCard>
        <Card as="section" aria-label="Lối tắt">
          <CardHeader title="Lối tắt" />
          <CardBody className="grid gap-2.5 pt-0">
            <Link to="/employees/new" className={`${linkButtonClass(true)} justify-start`}><Plus aria-hidden="true" className="h-4 w-4" />Thêm nhân sự</Link>
            <Link to="/import" className={`${linkButtonClass()} justify-start`}>Nhập nhân sự từ Excel</Link>
            <Link to="/appointment/review" className={`${linkButtonClass()} justify-start`}>Rà soát tiêu chuẩn</Link>
          </CardBody>
        </Card>
      </div>
      <RecentProfiles />
    </div>
  );
}
