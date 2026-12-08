import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download, Pencil, Plus, Search, X } from 'lucide-react';
import { DEFAULT_PAGE_SIZE, fetchEmployees, type EmployeeSummary, type ListParams } from '../../api/employees';
import { useFunctions } from '../../api/functions';
import { toOptions, useDepartments, useLookupItems, useUnits } from '../../api/lookups';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Combobox } from '../../components/ui/Combobox';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Table, type TableColumn } from '../../components/ui/Table';
import { describeFieldFilters, FF_PREFIX, FunctionFilter, useLookupNames, type FieldFilterParams } from '../../features/dynamic/FunctionFilter';
import { cn } from '../../utils/cn';
import { isoToDisplay } from '../../utils/date';
import { formatNumber } from '../../utils/format';
import { ExportDialog } from './ExportDialog';

const SEARCH_DEBOUNCE_MS = 300;
const FIXED_FILTER_KEYS = ['q', 'inRecords', 'unitId', 'departmentId', 'employeeTypeId', 'positionId', 'professionalTitleId', 'gender', 'status', 'ageFrom', 'ageTo'] as const;
const AGE_ORDER_MESSAGE = 'Tuổi từ phải ≤ tuổi đến';

const SORT_OPTIONS = [
  { value: 'name', label: 'Họ tên A→Z' },
  { value: '-name', label: 'Họ tên Z→A' },
  { value: 'code', label: 'Mã CBVC tăng dần' },
  { value: '-code', label: 'Mã CBVC giảm dần' },
  { value: 'dob', label: 'Ngày sinh tăng dần' },
  { value: '-dob', label: 'Ngày sinh giảm dần' },
];
const GENDER_OPTIONS = [{ value: '', label: 'Tất cả' }, { value: 'MALE', label: 'Nam' }, { value: 'FEMALE', label: 'Nữ' }];
const STATUS_OPTIONS = [{ value: 'WORKING', label: 'Đang làm việc' }, { value: 'LEFT', label: 'Đã nghỉ việc' }, { value: 'ALL', label: 'Tất cả' }];

export const linkButtonClass = (primary = false): string =>
  cn(
    'inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded border px-4 font-medium transition-colors',
    primary ? 'border-transparent bg-primary-600 text-white hover:bg-primary-700' : 'border-line-strong bg-surface text-ink-900 hover:border-ink-500 hover:bg-surface-muted',
  );

const intParam = (value: string | undefined): number | null => (value && /^\d+$/.test(value) ? Number(value) : null);

function StatusChip({ status }: { status: EmployeeSummary['status'] }) {
  const working = status === 'WORKING';
  return (
    <span className={cn('inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', working ? 'bg-success-50 text-success-700' : 'bg-canvas text-ink-600')}>
      {working ? 'Đang làm việc' : 'Đã nghỉ việc'}
    </span>
  );
}

function Avatar({ employee }: { employee: EmployeeSummary }) {
  const initial = employee.fullName.trim().charAt(0).toUpperCase();
  if (employee.photoUrl) return <img src={employee.photoUrl} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />;
  return (
    <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-50 text-xs font-semibold text-primary-700">
      {initial}
    </span>
  );
}

const columns: TableColumn<EmployeeSummary>[] = [
  { key: 'code', header: 'Mã CBVC', sortKey: 'code', nowrap: true, cell: (e) => <span className="font-mono">{e.staffCode}</span> },
  {
    key: 'name',
    header: 'Họ tên',
    sortKey: 'name',
    cell: (e) => (
      <span className="flex items-center gap-2">
        <Avatar employee={e} />
        {e.fullName}
      </span>
    ),
  },
  { key: 'gender', header: 'Giới tính', cell: (e) => (e.gender === 'MALE' ? 'Nam' : 'Nữ') },
  {
    key: 'dob',
    header: 'Ngày sinh',
    sortKey: 'dob',
    nowrap: true,
    cell: (e) => (
      <span className="flex flex-col leading-tight">
        {isoToDisplay(e.dateOfBirth)}
        <span className="text-xs text-ink-500">{e.age} tuổi</span>
      </span>
    ),
  },
  {
    key: 'unit',
    header: 'Đơn vị / Khoa-phòng',
    cell: (e) => (
      <span className="flex flex-col leading-tight">
        {e.unit?.name ?? '—'}
        <span className="text-xs text-ink-500">{e.department?.name ?? '—'}</span>
      </span>
    ),
  },
  { key: 'position', header: 'Chức vụ', cell: (e) => e.position?.name ?? '—' },
  { key: 'type', header: 'Loại NV', cell: (e) => e.employeeType?.name ?? '—' },
  { key: 'status', header: 'Trạng thái', cell: (e) => <StatusChip status={e.status} /> },
  {
    key: 'actions',
    header: 'Thao tác',
    cell: (e) => (
      <Link
        to={`/employees/${e.id}/edit`}
        aria-label={`Sửa hồ sơ ${e.staffCode}`}
        className="inline-flex items-center gap-1 text-primary-700 hover:underline"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
        Sửa
      </Link>
    ),
  },
];

export function EmployeeListPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useMemo(() => Object.fromEntries(searchParams) as Record<string, string>, [searchParams]);
  const [searchText, setSearchText] = useState(params.q ?? '');
  const [exporting, setExporting] = useState(false);

  /** Cập nhật URL; đổi bộ lọc thì về trang 1 (trừ khi chính `patch` đặt `page`). */
  const updateParams = (patch: Record<string, string | undefined>, options: { keepPage?: boolean } = {}) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }
    if (!options.keepPage && !('page' in patch)) next.delete('page');
    setSearchParams(next);
  };

  // Ô tìm: chờ 300 ms sau lần gõ cuối rồi mới đẩy lên URL.
  useEffect(() => {
    if (searchText === (params.q ?? '')) return undefined;
    const timer = setTimeout(() => updateParams({ q: searchText.trim() || undefined }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // updateParams đổi theo searchParams; chỉ đặt lại bộ đếm khi nội dung ô tìm đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  const ageFrom = intParam(params.ageFrom);
  const ageTo = intParam(params.ageTo);
  const ageInvalid = ageFrom !== null && ageTo !== null && ageFrom > ageTo;

  const queryParams: ListParams = useMemo(() => {
    const result: ListParams = { ...params };
    if (ageInvalid) {
      delete result.ageFrom;
      delete result.ageTo;
    }
    return result;
  }, [params, ageInvalid]);

  const list = useQuery({
    queryKey: ['employees', queryParams],
    queryFn: ({ signal }) => fetchEmployees(queryParams, signal),
    placeholderData: keepPreviousData,
  });

  const functions = useFunctions();
  const units = useUnits();
  const unitId = intParam(params.unitId);
  const departments = useDepartments(unitId);
  const employeeTypes = useLookupItems('EMPLOYEE_TYPE');
  const positions = useLookupItems('POSITION');
  const titles = useLookupItems('PROFESSIONAL_TITLE');

  const lookupNames = useLookupNames(functions.data ?? []);
  const chips = describeFieldFilters(params, functions.data ?? [], lookupNames);
  const status = params.status ?? 'WORKING';
  const filtering =
    chips.length > 0 || FIXED_FILTER_KEYS.some((key) => (key === 'status' ? status !== 'WORKING' : params[key] !== undefined && params[key] !== ''));
  const sort = params.sort ?? 'name';
  const sortKey = sort.replace(/^-/, '');
  const page = intParam(params.page) ?? 1;
  const pageSize = intParam(params.pageSize) ?? DEFAULT_PAGE_SIZE;
  const total = list.data?.total ?? 0;

  const clearFilters = () => {
    setSearchText('');
    const next = new URLSearchParams();
    if (params.sort) next.set('sort', params.sort);
    setSearchParams(next);
  };
  const addFieldFilter = (added: FieldFilterParams) => updateParams(added);
  const removeChip = (keys: string[]) => updateParams(Object.fromEntries(keys.map((key) => [key, undefined])));
  const toggleSort = (key: string) => updateParams({ sort: sortKey === key && !sort.startsWith('-') ? `-${key}` : key }, { keepPage: true });
  const fieldFilterParams = Object.keys(params).filter((key) => key.startsWith(FF_PREFIX));

  const empty = filtering ? (
    <EmptyState title="Không tìm thấy nhân sự phù hợp" description="Thử đổi hoặc bỏ bớt điều kiện lọc." action={<Button onClick={clearFilters}>Xóa bộ lọc</Button>} />
  ) : (
    <EmptyState
      title="Chưa có nhân sự nào"
      description="Thêm nhân sự đầu tiên hoặc nhập danh sách từ Excel."
      action={
        <span className="flex items-center gap-3">
          <Link to="/employees/new" className={linkButtonClass(true)}>Thêm nhân sự</Link>
          <Link to="/import" className="text-primary-700 hover:underline">Nhập từ Excel</Link>
        </span>
      }
    />
  );

  return (
    <>
      <PageHeader
        title="Danh sách nhân sự"
        breadcrumb={[{ label: 'Nhân sự' }, { label: 'Danh sách' }]}
        actions={
          <>
            <Link to="/import" className={linkButtonClass()}>Nhập từ Excel</Link>
            <Button icon={<Download className="h-4 w-4" aria-hidden="true" />} onClick={() => setExporting(true)} disabled={!list.data}>
              Xuất Excel
            </Button>
            <Link to="/employees/new" className={linkButtonClass(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Thêm nhân sự
            </Link>
          </>
        }
      />

      <section aria-label="Tìm kiếm và bộ lọc" className="mb-4 flex flex-col gap-3 rounded-md border border-line bg-surface p-3 shadow-sm">
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-64 flex-1">
            <Input
              label="Tìm kiếm"
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Họ tên, Mã CBVC, điện thoại, CCCD…"
              hint="Gõ không dấu cũng được. Gõ đúng Mã CBVC để đưa người đó lên đầu."
            />
          </div>
          <div className="pt-6">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={params.inRecords === '1'} onChange={(event) => updateParams({ inRecords: event.target.checked ? '1' : undefined })} />
              Tìm cả trong dữ liệu chức năng
            </label>
            {params.inRecords === '1' && <p className="text-xs text-ink-500">Có thể chậm hơn</p>}
            {list.isFetching && params.q && (
              <p role="status" className="flex items-center gap-1 text-xs text-ink-500">
                <Search className="h-3 w-3 animate-pulse" aria-hidden="true" />
                Đang tìm…
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <Combobox
            label="Đơn vị"
            options={toOptions(units.data)}
            value={unitId}
            loading={units.isLoading}
            onChange={(value) => updateParams({ unitId: value === null ? undefined : String(value), departmentId: undefined })}
          />
          <Combobox
            label="Khoa/phòng"
            options={toOptions(departments.data)}
            value={intParam(params.departmentId)}
            disabled={unitId === null}
            hint={unitId === null ? 'Chọn đơn vị trước' : undefined}
            loading={departments.isLoading}
            onChange={(value) => updateParams({ departmentId: value === null ? undefined : String(value) })}
          />
          <Combobox
            label="Loại nhân viên"
            options={toOptions(employeeTypes.data)}
            value={intParam(params.employeeTypeId)}
            loading={employeeTypes.isLoading}
            onChange={(value) => updateParams({ employeeTypeId: value === null ? undefined : String(value) })}
          />
          <Combobox
            label="Chức vụ"
            options={toOptions(positions.data)}
            value={intParam(params.positionId)}
            loading={positions.isLoading}
            onChange={(value) => updateParams({ positionId: value === null ? undefined : String(value) })}
          />
          <Combobox
            label="Chức danh nghề nghiệp"
            options={toOptions(titles.data)}
            value={intParam(params.professionalTitleId)}
            loading={titles.isLoading}
            onChange={(value) => updateParams({ professionalTitleId: value === null ? undefined : String(value) })}
          />
          <Select label="Giới tính" options={GENDER_OPTIONS} value={params.gender ?? ''} onChange={(value) => updateParams({ gender: value })} />
          <Select label="Trạng thái" options={STATUS_OPTIONS} value={status} onChange={(value) => updateParams({ status: value === 'WORKING' ? undefined : value })} />
          <div className="grid grid-cols-2 gap-2">
            <Input
              label="Tuổi từ"
              inputMode="numeric"
              maxLength={3}
              value={params.ageFrom ?? ''}
              error={ageInvalid ? AGE_ORDER_MESSAGE : undefined}
              onChange={(event) => updateParams({ ageFrom: event.target.value.replace(/\D/g, '') })}
            />
            <Input label="Tuổi đến" inputMode="numeric" maxLength={3} value={params.ageTo ?? ''} onChange={(event) => updateParams({ ageTo: event.target.value.replace(/\D/g, '') })} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {functions.data && functions.data.length > 0 && <FunctionFilter definitions={functions.data} onAdd={addFieldFilter} />}
          {filtering && <Button variant="ghost" onClick={clearFilters}>Xóa bộ lọc</Button>}
        </div>
        {chips.length > 0 && (
          <ul aria-label="Điều kiện lọc theo chức năng" className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <li key={chip.fieldId} className="inline-flex items-center gap-1 rounded-full bg-primary-50 py-1 pl-3 pr-1 text-sm text-primary-700">
                {chip.label}
                <button type="button" aria-label={`Bỏ điều kiện ${chip.label}`} className="rounded-full p-1 hover:bg-white" onClick={() => removeChip(chip.keys)}>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {fieldFilterParams.length > 0 && chips.length > 0 && <p className="text-xs text-ink-500">Nhân sự có ít nhất 1 bản ghi thỏa điều kiện.</p>}
      </section>

      <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
        <p aria-live="polite" className="font-medium">{list.data ? `${formatNumber(total)} nhân sự` : ' '}</p>
        <Select label="Sắp xếp" options={SORT_OPTIONS} value={sort} onChange={(value) => updateParams({ sort: value }, { keepPage: true })} wrapperClassName="w-52" />
      </div>

      <Table
        caption="Danh sách nhân sự"
        columns={columns}
        rows={list.data?.data ?? []}
        rowKey={(row) => row.id}
        loading={list.isPending || list.isPlaceholderData}
        error={list.isError ? list.error : undefined}
        onRetry={() => void list.refetch()}
        empty={empty}
        sort={{ key: sortKey, direction: sort.startsWith('-') ? 'desc' : 'asc' }}
        onSort={toggleSort}
        onRowClick={(row) => navigate(`/employees/${row.id}`)}
      />
      {list.data && total > 0 && (
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          onChange={(nextPage, nextSize) => updateParams({ page: nextPage === 1 ? undefined : String(nextPage), pageSize: nextSize === DEFAULT_PAGE_SIZE ? undefined : String(nextSize) }, { keepPage: true })}
        />
      )}
      {exporting && <ExportDialog params={queryParams} total={total} definitions={functions.data ?? []} onClose={() => setExporting(false)} />}
    </>
  );
}
