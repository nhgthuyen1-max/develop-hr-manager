import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, GraduationCap, Pencil, Plus, Trash2 } from 'lucide-react';
import { isApiError } from '../../api/client';
import { saveBlob } from '../../api/download';
import { errorMessage } from '../../api/errors';
import { fetchEmployee } from '../../api/employees';
import {
  DEFAULT_TRAINING_PAGE_SIZE, DEFAULT_TRAINING_SORT, exportCourses, listCourses, TRAINING_EXPORT_MAX_ROWS, TRAINING_PAGE_SIZES, trainingKeys, useLinkConfig,
  type TrainingCourseRow,
} from '../../api/training';
import { useIsAdmin } from '../../auth/AuthProvider';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Card } from '../../components/ui/Card';
import { ConfirmDeleteDialog } from '../../components/ui/ConfirmDeleteDialog';
import { EmptyState, ErrorState } from '../../components/ui/EmptyState';
import { IconButton } from '../../components/ui/IconButton';
import { Pagination } from '../../components/ui/Pagination';
import { Table, type TableColumn } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import { isoToDisplay, todayCompact } from '../../utils/date';
import { formatNumber } from '../../utils/format';
import { linkButtonClass } from '../employees/List';
import type { PickedEmployee } from './EmployeePicker';
import { LinkStatusBadge } from './LinkStatusBadge';
import { TrainingFormDrawer } from './TrainingFormDrawer';
import { TrainingFilters, type PatchParams } from './TrainingFilters';
import { FILTER_KEYS, isFiltering, parseTrainingUrl } from './trainingParams';

const SEARCH_DEBOUNCE_MS = 300;
const BREADCRUMB = [{ label: 'Đào tạo, bồi dưỡng' }, { label: 'Thông tin đào tạo, bồi dưỡng' }];
const EXPORT_TOO_MANY = 'Có hơn 20.000 lớp — hãy thu hẹp bộ lọc để xuất Excel.';

/** "01/09/2022 – 30/06/2024"; một đầu trống → "…"; cả hai trống → "—". */
export function formatPeriod(startDate: string | null, endDate: string | null): string {
  if (!startDate && !endDate) return '—';
  return `${startDate ? isoToDisplay(startDate) : '…'} – ${endDate ? isoToDisplay(endDate) : '…'}`;
}

function formatCost(cost: number | null): string {
  return cost === null ? '—' : formatNumber(cost);
}

/** Trang `/training`: danh sách, lọc, sắp xếp, phân trang, xuất Excel và xóa lớp (ADMIN). Bộ lọc nằm trong URL. */
export function TrainingListPage() {
  const isAdmin = useIsAdmin();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { params, dateOrderInvalid, course } = useMemo(() => parseTrainingUrl(searchParams), [searchParams]);
  const [searchText, setSearchText] = useState(params.q ?? '');
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState<TrainingCourseRow | null>(null);
  const linkConfig = useLinkConfig();

  /** Cập nhật URL; đổi bộ lọc thì về trang 1, đổi sắp xếp/cỡ trang/`course` thì giữ trang. */
  const updateParams = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }
    if (next.get('sort') === DEFAULT_TRAINING_SORT) next.delete('sort');
    if (FILTER_KEYS.some((key) => key in patch)) next.delete('page');
    setSearchParams(next);
  };
  const patchFilters: PatchParams = updateParams;

  // Ô tìm: chờ 300 ms sau lần gõ cuối rồi mới đẩy lên URL.
  useEffect(() => {
    if (searchText === (params.q ?? '')) return undefined;
    const timer = setTimeout(() => updateParams({ q: searchText.trim() || undefined }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // updateParams đổi theo searchParams; chỉ đặt lại bộ đếm khi nội dung ô tìm đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  const list = useQuery({
    queryKey: trainingKeys.list(params),
    queryFn: ({ signal }) => listCourses(params, signal),
    placeholderData: keepPreviousData,
    enabled: !dateOrderInvalid,
  });

  const total = list.data?.total ?? 0;
  const totalCost = list.data?.totalCost ?? 0;
  const rows = list.data?.data ?? [];
  const filtering = isFiltering(params);
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? DEFAULT_TRAINING_PAGE_SIZE;

  const employeeRow = params.employeeId === undefined ? undefined : rows.find((row) => row.employeeId === params.employeeId);
  const employeeLookup = useQuery({
    queryKey: ['employee', params.employeeId],
    queryFn: () => fetchEmployee(params.employeeId as number),
    enabled: params.employeeId !== undefined && employeeRow === undefined,
    retry: false,
  });
  const employeeLabel = employeeRow
    ? `${employeeRow.staffCode} — ${employeeRow.fullName}`
    : employeeLookup.data
      ? `${employeeLookup.data.staffCode} — ${employeeLookup.data.fullName}`
      : null;

  const openCourse = (value: string) => updateParams({ course: value });
  const closeCourse = () => updateParams({ course: undefined, type: undefined });
  const lockedEmployee: PickedEmployee | undefined = employeeRow
    ? { id: employeeRow.employeeId, staffCode: employeeRow.staffCode, fullName: employeeRow.fullName }
    : employeeLookup.data
      ? { id: employeeLookup.data.id, staffCode: employeeLookup.data.staffCode, fullName: employeeLookup.data.fullName }
      : undefined;
  // Thêm lớp với `?employeeId=`: chờ tra xong nhân sự rồi mới mở Drawer (nhân sự khóa); tra lỗi thì cho chọn tay.
  const drawerReady = course !== 'new' || params.employeeId === undefined || lockedEmployee !== undefined || employeeLookup.isError;

  const clearFilters = () => {
    setSearchText('');
    const next = new URLSearchParams();
    if (params.sort !== DEFAULT_TRAINING_SORT && params.sort) next.set('sort', params.sort);
    setSearchParams(next);
  };

  const tooMany = total > TRAINING_EXPORT_MAX_ROWS;
  const download = async () => {
    setExporting(true);
    try {
      const { blob, fileName } = await exportCourses(params);
      const name = fileName ?? `dao-tao-boi-duong-${todayCompact()}.xlsx`;
      saveBlob(blob, name);
      toast.success(`Đã tải tệp ${name}`);
    } catch (cause) {
      toast.error(isApiError(cause) && cause.status === 400 ? errorMessage(cause) : 'Không xuất được tệp. Hãy thử lại.');
    } finally {
      setExporting(false);
    }
  };

  const functionNameOf = (row: TrainingCourseRow): string =>
    linkConfig.data?.find((item) => item.typeCode === row.type.code)?.target?.functionName ?? 'hồ sơ';

  const columns: TableColumn<TrainingCourseRow>[] = [
    {
      key: 'employee',
      header: 'Nhân sự',
      width: '220px',
      cell: (row) => (
        <span className="flex flex-col leading-tight">
          <span className="flex items-center gap-2 font-medium">
            {row.fullName}
            {row.status === 'LEFT' && <Badge size="sm">Đã nghỉ việc</Badge>}
          </span>
          <Link
            to={`/employees/${row.employeeId}`}
            aria-label={`Mở hồ sơ ${row.staffCode}`}
            className="font-mono text-xs text-ink-600 hover:text-primary-700 hover:underline"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {row.staffCode}
          </Link>
          <span className="text-xs text-ink-600">{row.department.name}</span>
        </span>
      ),
    },
    {
      key: 'class',
      header: 'Tên lớp / Trường',
      className: 'min-w-60',
      cell: (row) => (
        <span className="flex flex-col leading-tight">
          <span className="line-clamp-2 font-medium" title={row.className}>{row.className}</span>
          {row.schoolName && <span className="text-xs text-ink-600">{row.schoolName}</span>}
        </span>
      ),
    },
    { key: 'type', header: 'Loại hình', width: '150px', cell: (row) => <Badge size="sm">{row.type.name}</Badge> },
    { key: 'period', header: 'Thời gian', width: '170px', nowrap: true, cell: (row) => formatPeriod(row.startDate, row.endDate) },
    { key: 'level', header: 'Mức', width: '120px', className: 'hidden xl:table-cell', cell: (row) => row.levelName ?? '—' },
    { key: 'cost', header: 'Kinh phí (VND)', width: '130px', align: 'right', nowrap: true, cell: (row) => formatCost(row.cost) },
    {
      key: 'completed',
      header: 'Hoàn thành',
      width: '150px',
      cell: (row) => (
        <span className="flex flex-col items-start gap-1">
          {row.completed ? <Badge tone="success" size="sm">Đã hoàn thành</Badge> : <Badge tone="warn" size="sm">Chưa hoàn thành</Badge>}
          {/* 1024–1279: cột "Liên kết hồ sơ" ẩn, trạng thái liên kết xếp dưới "Hoàn thành" (UI-SPEC 22.10). */}
          <span className="block xl:hidden" data-testid="link-under-completed">
            <LinkStatusBadge status={row.linkStatus} functionName={functionNameOf(row)} />
          </span>
        </span>
      ),
    },
    {
      key: 'link',
      header: 'Liên kết hồ sơ',
      width: '160px',
      className: 'hidden xl:table-cell',
      cell: (row) => <LinkStatusBadge status={row.linkStatus} functionName={functionNameOf(row)} />,
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'center',
      width: '80px',
      cell: (row) => (
        <span className="inline-flex items-center gap-1" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
          <IconButton label={`Sửa lớp ${row.className}`} icon={<Pencil className="h-4 w-4" />} onClick={() => openCourse(String(row.id))} />
          {isAdmin && <IconButton label={`Xóa lớp ${row.className}`} tone="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDeleting(row)} />}
        </span>
      ),
    },
  ];

  const addButton = (
    <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => openCourse('new')}>
      Thêm lớp
    </Button>
  );

  const empty = filtering ? (
    <EmptyState title="Không tìm thấy lớp phù hợp" description="Thử đổi hoặc bỏ bớt điều kiện lọc." action={<Button onClick={clearFilters}>Xóa bộ lọc</Button>} />
  ) : (
    <EmptyState
      icon={GraduationCap}
      title="Chưa có lớp đào tạo, bồi dưỡng nào"
      description="Thêm lớp đầu tiên hoặc nhập danh sách từ Excel."
      action={
        <span className="flex items-center gap-3">
          {addButton}
          <Link to="/import?target=training" className="text-primary-700 hover:underline">Nhập từ Excel</Link>
        </span>
      }
    />
  );

  const badRequest = list.isError && isApiError(list.error) && list.error.status === 400;
  const exportDisabled = !list.data || total === 0 || tooMany;

  return (
    <>
      <PageHeader
        title="Thông tin đào tạo, bồi dưỡng"
        breadcrumb={BREADCRUMB}
        description="Lớp đào tạo, bồi dưỡng của toàn đơn vị. Lớp đã hoàn thành tự ghi vào hồ sơ nhân sự."
        actions={
          <>
            <Link to="/import?target=training" className={linkButtonClass()}>Nhập từ Excel</Link>
            <Button
              icon={<Download className="h-4 w-4" aria-hidden="true" />}
              loading={exporting}
              loadingText="Đang xuất…"
              disabled={exportDisabled}
              title={tooMany ? EXPORT_TOO_MANY : undefined}
              onClick={() => void download()}
            >
              Xuất Excel
            </Button>
            {addButton}
          </>
        }
      />
      {tooMany && <p className="-mt-4 mb-4 text-sm text-ink-600">{EXPORT_TOO_MANY}</p>}

      <Card as="section" aria-label="Danh sách lớp đào tạo" className="mb-4 overflow-hidden">
        <TrainingFilters
          params={params}
          searchText={searchText}
          onSearchText={setSearchText}
          dateOrderInvalid={dateOrderInvalid}
          employeeLabel={employeeLabel}
          onPatch={patchFilters}
          onClear={clearFilters}
        />

        {!dateOrderInvalid && (
          <>
            <div className="border-t border-line px-4 py-2">
              <p aria-live="polite" className="font-medium">
                {list.data ? (
                  <>
                    <strong>{formatNumber(total)}</strong> lớp · Tổng kinh phí <strong>{formatNumber(totalCost)} VND</strong>
                  </>
                ) : (
                  ' '
                )}
              </p>
              {(params.sort === '-startDate' || params.sort === 'startDate') && list.data && total > 0 && (
                <p className="text-xs text-ink-600">Lớp chưa có ngày bắt đầu nằm cuối.</p>
              )}
            </div>

            {badRequest ? (
              <div className="p-4">
                <Callout tone="danger">{errorMessage(list.error)}</Callout>
              </div>
            ) : list.isError ? (
              <div className="p-4">
                <ErrorState title="Không tải được danh sách lớp." error={list.error} onRetry={() => void list.refetch()} />
              </div>
            ) : (
              <Table
                bare
                density="comfortable"
                stickyFirstColumn
                caption="Danh sách lớp đào tạo, bồi dưỡng"
                columns={columns}
                rows={rows}
                rowKey={(row) => row.id}
                loading={list.isPending || list.isPlaceholderData}
                empty={empty}
                onRowClick={(row) => openCourse(String(row.id))}
                footer={
                  list.data && total > 0 ? (
                    <Pagination
                      page={page}
                      pageSize={pageSize}
                      total={total}
                      pageSizes={TRAINING_PAGE_SIZES}
                      onChange={(nextPage, nextSize) =>
                        updateParams({ page: nextPage === 1 ? undefined : String(nextPage), pageSize: nextSize === DEFAULT_TRAINING_PAGE_SIZE ? undefined : String(nextSize) })
                      }
                    />
                  ) : undefined
                }
              />
            )}
          </>
        )}
      </Card>

      {course !== null && drawerReady && (
        <TrainingFormDrawer
          key={course}
          mode={course === 'new' ? 'create' : 'edit'}
          courseId={course === 'new' ? undefined : Number(course)}
          employee={course === 'new' ? lockedEmployee : undefined}
          presetTypeCode={course === 'new' ? (searchParams.get('type') ?? undefined) : undefined}
          onClose={closeCourse}
        />
      )}

      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: 'trainingCourse', id: deleting.id }}
          title={`lớp "${deleting.className}"`}
          preface={
            deleting.linkStatus === 'LINKED'
              ? `Bản ghi "${functionNameOf(deleting)}" của người này (lấy từ lớp) cũng bị xóa.`
              : 'Lớp này không có bản ghi liên kết trong hồ sơ.'
          }
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            void queryClient.invalidateQueries({ queryKey: trainingKeys.all });
            void queryClient.invalidateQueries({ queryKey: trainingKeys.linkConfig });
            void queryClient.invalidateQueries({ queryKey: ['records'] });
          }}
        />
      )}
    </>
  );
}
