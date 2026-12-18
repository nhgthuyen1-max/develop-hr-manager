import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck, ExternalLink, Info, RefreshCw, TriangleAlert } from 'lucide-react';
import { exportCheck, type CheckResult, type CheckRow } from '../../api/trainingReports';
import { useIsAdmin } from '../../auth/AuthProvider';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/EmptyState';
import { KpiCard } from '../../components/ui/KpiCard';
import { isoToDisplay } from '../../utils/date';
import { formatNumber } from '../../utils/format';
import { fixOf } from './reasonFixes';
import { ExportExcelButton, useExporter } from './reportCommon';

const PAGE_STEP = 20;
export const CONFIG_PATH = '/admin/training-report-config';
const ASK_ADMIN = 'Báo quản trị viên';

interface Group {
  reason: string;
  rows: CheckRow[];
  count: number;
}

/** Nhóm theo lý do (một lượt nhiều lý do thì nằm ở nhiều nhóm); nhóm nhiều lượt lên trước, hòa thì theo tên. */
export function groupByReason(rows: CheckRow[], byReason: Record<string, number>): Group[] {
  const map = new Map<string, CheckRow[]>();
  for (const row of rows) for (const reason of row.reasons) map.set(reason, [...(map.get(reason) ?? []), row]);
  return [...map.entries()]
    .map(([reason, list]) => ({ reason, rows: list, count: byReason[reason] ?? list.length }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason, 'vi'));
}

interface CheckTabProps {
  year: number;
  query: { data?: CheckResult; isPending: boolean; isError: boolean; error: unknown; isFetching: boolean; refetch: () => unknown };
  onOpenCourse: (courseId: number) => void;
  onBackToBnv: () => void;
}

/** Tab "Kiểm tra dữ liệu" (UI-SPEC 26.3.4): lượt thiếu thông tin nhóm theo lý do, kèm nút sửa đúng nơi. */
export function CheckTab({ year, query, onOpenCourse, onBackToBnv }: CheckTabProps) {
  const isAdmin = useIsAdmin();
  const exporter = useExporter();
  const data = query.data;
  const blocking = useMemo(() => (data ? groupByReason(data.blocking, data.byReason) : []), [data]);
  const warnings = useMemo(() => (data ? groupByReason(data.warnings, data.byReason) : []), [data]);

  if (query.isPending) {
    return (
      <div aria-busy="true" className="space-y-3 p-4">
        <span className="sr-only">Đang kiểm tra dữ liệu…</span>
        <div className="grid gap-3 sm:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (!data) return <div className="p-4"><ErrorState title="Không tải được kết quả kiểm tra." error={query.error} onRetry={() => void query.refetch()} /></div>;

  const reasonCount = blocking.length;
  const clean = data.blocking.length === 0 && data.warnings.length === 0;
  const configAction = (
    <ConfigLink isAdmin={isAdmin}>{isAdmin ? 'Mở Cấu hình báo cáo đào tạo' : ASK_ADMIN}</ConfigLink>
  );
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />} loading={query.isFetching} loadingText="Đang kiểm tra…" onClick={() => void query.refetch()}>Kiểm tra lại</Button>
        <ExportExcelButton busy={exporter.busy === 'check'} onClick={() => void exporter.run('check', () => exportCheck(year), `kiem-tra-du-lieu-dao-tao-${year}.xlsx`)} />
      </div>
      <p role="status" className="sr-only">Còn {formatNumber(data.blocking.length)} lượt thiếu thông tin.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Lượt thiếu thông tin" value={formatNumber(data.blocking.length)} tone={data.blocking.length > 0 ? 'danger' : 'success'} hint="chặn xuất chính thức" />
        <KpiCard label="Cảnh báo" value={formatNumber(data.warnings.length)} tone="warn" hint="không chặn xuất" />
        <KpiCard label="Lý do thiếu" value={formatNumber(reasonCount)} tone="neutral" />
      </div>

      {data.configIncomplete && (
        <Callout tone="warn" actions={configAction}>
          <p className="font-semibold">Cấu hình báo cáo chưa đủ:</p>
          <ul className="ml-5 list-disc">{data.configReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </Callout>
      )}

      {clean ? (
        <EmptyState
          compact
          icon={CircleCheck}
          title="Không có lượt nào thiếu thông tin"
          description={data.configIncomplete ? 'Không có lượt thiếu, nhưng cấu hình báo cáo chưa đủ.' : `Biểu BNV năm ${year} có thể xuất chính thức.`}
          action={<Button onClick={onBackToBnv}>Về tab Biểu BNV</Button>}
        />
      ) : (
        <>
          <section aria-labelledby="check-blocking">
            <h2 id="check-blocking" tabIndex={-1} className="mb-2 text-base font-semibold">Cần sửa trước khi xuất chính thức</h2>
            {blocking.length === 0 ? (
              <p className="rounded-md border border-success-200 bg-success-50 p-3 text-success-700">Không có lượt nào chặn xuất chính thức.</p>
            ) : (
              <>
                <p className="mb-2 text-xs text-ink-600">Một lượt có thể thuộc nhiều lý do.</p>
                <ReasonGroups groups={blocking} kind="blocking" openFirst isAdmin={isAdmin} onOpenCourse={onOpenCourse} />
              </>
            )}
          </section>
          {warnings.length > 0 && (
            <section aria-labelledby="check-warnings">
              <h2 id="check-warnings" tabIndex={-1} className="mb-2 text-base font-semibold">Cảnh báo (không chặn xuất)</h2>
              <ReasonGroups groups={warnings} kind="warning" openFirst={blocking.length === 0} isAdmin={isAdmin} onOpenCourse={onOpenCourse} />
            </section>
          )}
        </>
      )}
    </div>
  );
}

function ConfigLink({ isAdmin, hash, children }: { isAdmin: boolean; hash?: string; children: string }) {
  if (!isAdmin) return <span className="text-sm text-ink-600">{children}</span>;
  return (
    <Link to={`${CONFIG_PATH}${hash ?? ''}`} target="_blank" rel="noopener" aria-label={`${children} (mở tab mới)`} className="inline-flex items-center gap-1 text-primary-700 underline">
      {children}
      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
    </Link>
  );
}

interface ReasonGroupsProps {
  groups: Group[];
  kind: 'blocking' | 'warning';
  openFirst: boolean;
  isAdmin: boolean;
  onOpenCourse: (courseId: number) => void;
}

function ReasonGroups({ groups, kind, openFirst, isAdmin, onOpenCourse }: ReasonGroupsProps) {
  return (
    <div className="flex flex-col gap-2">
      {groups.map((group, index) => (
        <ReasonGroup key={group.reason} group={group} kind={kind} defaultOpen={openFirst && index === 0} isAdmin={isAdmin} onOpenCourse={onOpenCourse} />
      ))}
    </div>
  );
}

function ReasonGroup({ group, kind, defaultOpen, isAdmin, onOpenCourse }: { group: Group; kind: 'blocking' | 'warning'; defaultOpen: boolean; isAdmin: boolean; onOpenCourse: (courseId: number) => void }) {
  const [open, setOpen] = useState(defaultOpen);
  const [shown, setShown] = useState(PAGE_STEP);
  // Nhóm đầu tiên bung khi dữ liệu thay đổi làm nhóm đầu đổi (vd sửa xong nhóm trước).
  useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen]);
  const id = `check-${kind}-${group.reason.replace(/\W+/g, '-')}`;
  const fix = fixOf(group.reason);
  const Icon = kind === 'blocking' ? TriangleAlert : Info;
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-md border border-line">
      <h3 id={`${id}-title`} className="text-sm">
        <button type="button" aria-expanded={open} aria-controls={`${id}-body`} className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium hover:bg-surface-muted" onClick={() => setOpen((value) => !value)}>
          <Icon className={kind === 'blocking' ? 'h-4 w-4 shrink-0 text-danger-700' : 'h-4 w-4 shrink-0 text-warn-800'} aria-hidden="true" />
          <span className="flex-1">{group.reason}</span>
          <Badge tone={kind === 'blocking' ? 'danger' : 'warn'} size="sm">{formatNumber(group.count)} lượt</Badge>
        </button>
      </h3>
      {open && (
        <div id={`${id}-body`} className="overflow-x-auto border-t border-line">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Các lượt thuộc lý do: {group.reason}</caption>
            <thead className="bg-surface-muted text-left text-xs text-ink-600">
              <tr>
                {['Mã CBVC', 'Họ tên', 'Khoa/phòng', 'Tên lớp', 'Bắt đầu', 'Cách sửa'].map((header) => <th key={header} scope="col" className="px-3 py-1.5 font-semibold">{header}</th>)}
              </tr>
            </thead>
            <tbody>
              {group.rows.slice(0, shown).map((row) => (
                <tr key={`${row.courseId}-${row.staffCode}`} className="border-t border-line">
                  <td className="px-3 py-1.5 font-mono">{row.staffCode}</td>
                  <td className="px-3 py-1.5">{row.fullName}</td>
                  <td className="px-3 py-1.5">{row.departmentName}</td>
                  <td className="px-3 py-1.5">{row.className}</td>
                  <td className="whitespace-nowrap px-3 py-1.5">{row.startDate ? isoToDisplay(row.startDate) : '—'}</td>
                  <td className="px-3 py-1.5">
                    <span className="flex flex-wrap items-center gap-2">
                      {fix.course && (
                        <Button size="sm" aria-label={`Mở lớp "${row.className}" của ${row.staffCode} để sửa`} onClick={() => onOpenCourse(row.courseId)}>Mở lớp</Button>
                      )}
                      {fix.employee && (
                        <a
                          href={`/employees/code/${encodeURIComponent(row.staffCode)}`}
                          target="_blank"
                          rel="noopener"
                          aria-label={`Mở hồ sơ ${row.staffCode} trong tab mới`}
                          className="inline-flex items-center gap-1 text-primary-700 underline"
                        >
                          Mở hồ sơ <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                      {fix.config && (isAdmin || !fix.employee) && <ConfigLink isAdmin={isAdmin} hash={fix.config}>{isAdmin ? 'Mở Cấu hình' : ASK_ADMIN}</ConfigLink>}
                      {fix.criteria && (isAdmin ? (
                        <Link to="/admin/criteria-sources" target="_blank" rel="noopener" aria-label="Mở Nguồn dữ liệu tiêu chí (mở tab mới)" className="inline-flex items-center gap-1 text-primary-700 underline">
                          Mở Nguồn dữ liệu tiêu chí <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      ) : <span className="text-sm text-ink-600">{ASK_ADMIN}</span>)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2 text-xs text-ink-600">
            <span>Hiện {formatNumber(Math.min(shown, group.rows.length))}/{formatNumber(group.rows.length)} lượt</span>
            {shown < group.rows.length && (
              <Button size="sm" aria-label={`Xem thêm dòng của nhóm ${group.reason}`} onClick={() => setShown((value) => value + PAGE_STEP)}>Xem thêm {PAGE_STEP} dòng</Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
