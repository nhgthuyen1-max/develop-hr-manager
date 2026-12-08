import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, TriangleAlert } from 'lucide-react';
import { downloadReviewExport, fetchReview, type ReviewParams, type ReviewResult } from '../../api/appointment';
import type { ProOption } from '../../api/positionStandards';
import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { saveBlob } from '../../api/download';
import { useFunctions } from '../../api/functions';
import { useLookupItems } from '../../api/lookups';
import { useIsAdmin } from '../../auth/AuthProvider';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { DepartmentCombobox } from '../../components/ui/DepartmentCombobox';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { PositionCombobox } from '../../components/ui/PositionCombobox';
import { panelId, tabId, Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/Toast';
import { normalizeText } from '../../utils/normalize';
import { NotQualifiedTable, QualifiedTable, Disclosure } from './ReviewTable';
import type { ReviewPerson, OverallStatus } from '../../api/appointment';

const ID_PREFIX = 'review';
type TabKey = 'qualified' | 'notqualified';
type Filter = 'ALL' | Exclude<OverallStatus, 'QUALIFIED'>;

const positiveInt = (value: string | null): number | null => (value && /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : null);
const sameParams = (a: ReviewParams | null, b: ReviewParams | null): boolean =>
  a !== null && b !== null && a.positionId === b.positionId && a.departmentId === b.departmentId && a.includeExpired === b.includeExpired && a.includeLeft === b.includeLeft;

function Banner({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="mb-2 flex items-start gap-2 rounded border border-warn-500 bg-warn-50 p-3 text-warn-800">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** "Tiêu chuẩn áp dụng" (thu gọn): tên mục tra từ danh mục của các chức năng. */
function StandardSummary({ result }: { result: ReviewResult }) {
  const isAdmin = useIsAdmin();
  const functions = useFunctions();
  const positions = useLookupItems('POSITION');
  const names = useMemo(() => {
    const map = new Map<number, string>();
    for (const fn of functions.data ?? []) for (const catalog of fn.catalogs) for (const item of catalog.items) map.set(item.id, item.name);
    return map;
  }, [functions.data]);
  const nameOf = (id: number) => names.get(id) ?? `Mục #${id}`;
  const { standard } = result;
  const lowerRank = (positions.data ?? []).reduce<number | null>((best, item) => (!item.deleted && typeof item.rankLevel === 'number' && item.rankLevel < result.position.rankLevel && (best === null || item.rankLevel > best) ? item.rankLevel : best), null);
  const certParts = [
    standard.certAnyItemIds.length > 0 ? `1 trong: ${standard.certAnyItemIds.map(nameOf).join(', ')}` : null,
    standard.certAllItemIds.length > 0 ? `phải có: ${standard.certAllItemIds.map(nameOf).join(', ')}` : null,
  ].filter((part): part is string => part !== null);
  const cert = certParts.length > 0 ? certParts.join('; ') : 'Không yêu cầu';
  const experience = standard.requireLowerExperience
    ? lowerRank === null
      ? `tối thiểu ${standard.minLowerYears} năm`
      : `tối thiểu ${standard.minLowerYears} năm giữ chức vụ cấp ≥ ${lowerRank}`
    : 'Không yêu cầu';
  const proText = (option: ProOption) =>
    `tối thiểu ${nameOf(option.minItemId)}${option.majorItemIds.length > 0 ? ` (chuyên ngành: ${option.majorItemIds.map(nameOf).join(', ')})` : ''}`;
  const lines: Array<[string, string]> = [
    ['Trình độ chuyên môn', standard.proOptions.length === 0 ? 'Không yêu cầu' : standard.proOptions.map(proText).join(' hoặc ')],
    ['Lý luận chính trị', standard.minPoliticalItemId === null ? 'Không yêu cầu' : `tối thiểu ${nameOf(standard.minPoliticalItemId)}`],
    ['Chứng chỉ quản lý', cert],
    ['Kinh nghiệm cấp liền kề', experience],
  ];
  return (
    <details className="mb-3 rounded border border-line bg-surface px-3 py-2">
      <summary className="cursor-pointer font-medium">Tiêu chuẩn áp dụng</summary>
      <p className="mt-2 flex flex-wrap items-center gap-2">
        <span>Nhóm tiêu chuẩn: {result.standardConfigured ? standard.name : 'chưa khai báo'}</span>
        {isAdmin && result.standardConfigured && (
          <Link className="text-sm text-primary-700 hover:underline" to={`/admin/position-standards?positionId=${result.position.id}&groupId=${standard.isDefault ? 'default' : standard.id}`}>
            Sửa tiêu chuẩn
          </Link>
        )}
      </p>
      <ul className="mt-2 list-disc pl-5">
        {lines.map(([label, value]) => (
          <li key={label}>{label}: {value}</li>
        ))}
      </ul>
    </details>
  );
}

/** `/appointment/review` (UI-SPEC 15.13): chọn chức vụ + khoa/phòng → danh sách đạt / chưa đạt tiêu chuẩn. */
export function ReviewPage() {
  const isAdmin = useIsAdmin();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab: TabKey = params.get('tab') === 'notqualified' ? 'notqualified' : 'qualified';
  const urlPosition = positiveInt(params.get('positionId'));
  const urlDepartment = positiveInt(params.get('departmentId'));

  const [positionId, setPositionId] = useState<number | null>(urlPosition);
  const [departmentId, setDepartmentId] = useState<number | null>(urlDepartment);
  const [includeExpired, setIncludeExpired] = useState(params.get('includeExpired') === '1');
  const [includeLeft, setIncludeLeft] = useState(params.get('includeLeft') === '1');
  const [errors, setErrors] = useState<{ position?: string; department?: string }>({});
  const [submitted, setSubmitted] = useState<ReviewParams | null>(() =>
    urlPosition !== null && urlDepartment !== null ? { positionId: urlPosition, departmentId: urlDepartment, includeExpired: params.get('includeExpired') === '1', includeLeft: params.get('includeLeft') === '1' } : null,
  );
  const [filterText, setFilterText] = useState('');
  const [filter, setFilter] = useState<Filter>('ALL');
  const [exporting, setExporting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const positionItems = useLookupItems('POSITION');
  const selectedRank = positionItems.data?.find((item) => item.id === positionId)?.rankLevel;
  const lowerRank =
    typeof selectedRank === 'number'
      ? (positionItems.data ?? []).reduce<number | null>((best, item) => (!item.deleted && typeof item.rankLevel === 'number' && item.rankLevel < selectedRank && (best === null || item.rankLevel > best) ? item.rankLevel : best), null)
      : null;
  const positionHint = typeof selectedRank !== 'number' ? undefined : lowerRank === null ? 'Đây là cấp thấp nhất, không có cấp liền kề thấp hơn.' : `Cấp liền kề thấp hơn: cấp ${lowerRank}`;

  const review = useQuery({
    queryKey: ['appointment-review', submitted],
    queryFn: ({ signal }) => fetchReview(submitted as ReviewParams, signal),
    enabled: submitted !== null,
    retry: false,
    staleTime: 0,
  });
  const result = review.data;

  useEffect(() => {
    if (result) headingRef.current?.focus();
  }, [result]);

  const run = (event?: FormEvent) => {
    event?.preventDefault();
    const problems: { position?: string; department?: string } = {};
    if (positionId === null) problems.position = 'Chọn chức vụ';
    if (departmentId === null) problems.department = 'Chọn khoa/phòng';
    setErrors(problems);
    if (positionId === null || departmentId === null) return;
    const next: ReviewParams = { positionId, departmentId, includeExpired, includeLeft };
    const query = new URLSearchParams({ positionId: String(positionId), departmentId: String(departmentId) });
    if (includeExpired) query.set('includeExpired', '1');
    if (includeLeft) query.set('includeLeft', '1');
    if (tab === 'notqualified') query.set('tab', 'notqualified');
    setParams(query, { replace: true });
    setFilter('ALL');
    if (sameParams(submitted, next)) void review.refetch();
    else setSubmitted(next);
  };

  const changeTab = (key: string) => {
    const next = new URLSearchParams(params);
    if (key === 'notqualified') next.set('tab', 'notqualified');
    else next.delete('tab');
    setParams(next, { replace: true });
  };

  const exportExcel = async () => {
    if (!submitted) return;
    setExporting(true);
    try {
      const { blob, fileName } = await downloadReviewExport(submitted);
      const name = fileName ?? 'ra-soat.xlsx';
      saveBlob(blob, name);
      toast.success(`Đã xuất ${name}`);
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setExporting(false);
    }
  };

  const dirty = result !== undefined && submitted !== null && !sameParams(submitted, positionId !== null && departmentId !== null ? { positionId, departmentId, includeExpired, includeLeft } : null);
  const needle = normalizeText(filterText);
  const matches = (person: ReviewPerson) => !needle || normalizeText(`${person.staffCode} ${person.fullName}`).includes(needle);

  const qualifiedCount = result ? result.qualified.sameDepartment.length + result.qualified.equivalentElsewhere.length : 0;
  const notQualifiedCount = result?.notQualified.length ?? 0;
  const notFiltered = (result?.notQualified ?? []).filter((person) => (filter === 'ALL' || person.overall === filter) && matches(person));
  const countBy = (status: Filter) => (result?.notQualified ?? []).filter((person) => status === 'ALL' || person.overall === status).length;

  const renderError = () => {
    const error = review.error;
    if (isApiError(error) && error.status === 409 && error.code === 'POSITION_NO_RANK') {
      return (
        <p role="alert" className="rounded border border-danger-700 bg-danger-50 p-3 text-danger-700">
          Chức vụ này chưa có cấp bậc nên không rà soát được.{' '}
          {isAdmin && <Link className="underline" to="/admin/lookups">Đặt cấp bậc ở Danh mục</Link>}
        </p>
      );
    }
    if (isApiError(error) && error.status === 404) {
      return <p role="alert" className="rounded border border-danger-700 bg-danger-50 p-3 text-danger-700">Chức vụ hoặc khoa/phòng không còn tồn tại. Hãy chọn lại.</p>;
    }
    return <ErrorState title="Không rà soát được" error={error} onRetry={() => void review.refetch()} />;
  };

  const renderResult = () => {
    if (submitted === null) {
      return <EmptyState title="Chọn chức vụ và khoa/phòng rồi bấm Rà soát" description="Kết quả gồm người đạt tiêu chuẩn và người chưa đạt kèm lý do." />;
    }
    if (review.isPending) {
      return (
        <div role="status" aria-busy="true" aria-label="Đang rà soát" className="flex flex-col gap-2">
          {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-8 w-full" />)}
        </div>
      );
    }
    if (review.isError) return renderError();
    if (!result) return null;
    const empty = qualifiedCount === 0 && notQualifiedCount === 0;
    return (
      <>
        <p aria-live="polite" className="sr-only">
          Tìm thấy {qualifiedCount} người đủ tiêu chuẩn, {notQualifiedCount} người chưa đạt tiêu chuẩn.
        </p>
        {dirty && <p className="mb-2 text-sm text-ink-600">Tùy chọn đã đổi — bấm Rà soát để cập nhật.</p>}
        {result.warnings.pendingRows > 0 && (
          <Banner>
            {result.warnings.pendingRows} dòng Quá trình công tác chưa chọn chức vụ nên chưa được tính vào kinh nghiệm.{' '}
            <Link className="underline" to="/planning/pending">Chuẩn hóa chức vụ cũ</Link>{' '}
            <span className="text-xs">(Chỉ tính những người trong kết quả.)</span>
          </Banner>
        )}
        {result.warnings.invalidRows > 0 && <Banner>{result.warnings.invalidRows} dòng Quá trình công tác sai hoặc thiếu ngày nên bị bỏ qua.</Banner>}
        {!result.standardConfigured && (
          <Banner>
            Chức vụ này chưa khai báo tiêu chuẩn: mọi tiêu chí hiển thị &quot;Không yêu cầu&quot;, tất cả người quy hoạch được coi là đủ tiêu chuẩn.{' '}
            {isAdmin ? (
              <Link className="underline" to={`/admin/position-standards?positionId=${result.position.id}`}>Khai báo tiêu chuẩn</Link>
            ) : (
              'Hãy nhờ quản trị viên khai báo tiêu chuẩn.'
            )}
          </Banner>
        )}
        <h2 ref={headingRef} tabIndex={-1} className="mb-2 text-lg font-semibold focus:outline-none">
          Kết quả cho: {result.position.name} (cấp {result.position.rankLevel}) tại {result.department.name}
        </h2>
        <StandardSummary result={result} />
        {empty ? (
          <EmptyState
            title="Chưa có ai quy hoạch chức vụ này tại khoa/phòng này hoặc cấp tương đương ở nơi khác"
            action={<Link className="text-primary-700 hover:underline" to="/planning">Thêm quy hoạch</Link>}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <Tabs
                label="Kết quả rà soát"
                idPrefix={ID_PREFIX}
                value={tab}
                onChange={changeTab}
                items={[
                  { key: 'qualified', label: `Đạt tiêu chuẩn (${qualifiedCount})` },
                  { key: 'notqualified', label: `Chưa đạt tiêu chuẩn (${notQualifiedCount})` },
                ]}
              />
              <Input label="Lọc theo Mã/Họ tên" value={filterText} autoComplete="off" wrapperClassName="w-64" onChange={(event) => setFilterText(event.target.value)} />
            </div>
            <div role="tabpanel" id={panelId(ID_PREFIX, tab)} aria-labelledby={tabId(ID_PREFIX, tab)} className="pt-3">
              {tab === 'qualified' ? (
                <>
                  <Disclosure title={`Quy hoạch chức vụ này tại chính khoa/phòng (${result.qualified.sameDepartment.length})`}>
                    <QualifiedTable caption="Quy hoạch tại chính khoa/phòng" people={result.qualified.sameDepartment.filter(matches)} />
                  </Disclosure>
                  <Disclosure title={`Quy hoạch chức vụ cấp tương đương tại khoa/phòng khác (${result.qualified.equivalentElsewhere.length})`} note={`cấp ${result.position.rankLevel}`}>
                    <QualifiedTable caption="Quy hoạch cấp tương đương ở nơi khác" people={result.qualified.equivalentElsewhere.filter(matches)} />
                  </Disclosure>
                </>
              ) : (
                <>
                  <p className="mb-2 text-sm text-ink-600">Chỉ gồm người quy hoạch chức vụ này tại khoa/phòng đang chọn.</p>
                  <div role="radiogroup" aria-label="Lọc theo kết luận" className="mb-2 flex flex-wrap gap-3">
                    {([['ALL', 'Tất cả'], ['NOT_QUALIFIED', 'Chưa đạt'], ['INSUFFICIENT_DATA', 'Chưa đủ dữ liệu']] as Array<[Filter, string]>).map(([value, label]) => (
                      <label key={value} className="flex items-center gap-1.5">
                        <input type="radio" name="review-filter" checked={filter === value} onChange={() => setFilter(value)} />
                        {label} ({countBy(value)})
                      </label>
                    ))}
                  </div>
                  <NotQualifiedTable people={notFiltered} emptyText="Không có ai chưa đạt tiêu chuẩn." />
                </>
              )}
            </div>
          </>
        )}
      </>
    );
  };

  return (
    <>
      <PageHeader
        title="Rà soát tiêu chuẩn quy hoạch"
        breadcrumb={[{ label: 'Quy hoạch – Tiêu chuẩn' }, { label: 'Rà soát tiêu chuẩn' }]}
        actions={
          <Button icon={<Download className="h-4 w-4" aria-hidden="true" />} disabled={!result || review.isFetching} loading={exporting} loadingText="Đang xuất…" onClick={() => void exportExcel()}>
            Xuất Excel
          </Button>
        }
      />
      <form aria-label="Chọn đối tượng rà soát" className="mb-4 flex flex-col gap-3 rounded-md border border-line bg-surface p-4" onSubmit={run}>
        <div className="grid gap-3 md:grid-cols-2">
          <PositionCombobox label="Chức vụ" mode="ranked" required clearable={false} value={positionId} hint={positionHint} error={errors.position} onChange={(value) => { setPositionId(value); setErrors((current) => ({ ...current, position: undefined })); }} />
          <DepartmentCombobox label="Khoa/phòng" required clearable={false} value={departmentId} error={errors.department} onChange={(value) => { setDepartmentId(value); setErrors((current) => ({ ...current, department: undefined })); }} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-x-6">
            <Checkbox label="Bao gồm người đã hết nhiệm kỳ quy hoạch" checked={includeExpired} onChange={setIncludeExpired} />
            <Checkbox label="Bao gồm người đã nghỉ việc" checked={includeLeft} onChange={setIncludeLeft} />
          </div>
          <Button variant="primary" type="submit" loading={review.isFetching && submitted !== null} loadingText="Đang rà soát…">
            Rà soát
          </Button>
        </div>
      </form>
      <div aria-busy={review.isFetching || undefined}>{renderResult()}</div>
    </>
  );
}
