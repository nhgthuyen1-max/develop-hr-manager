import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Download, Pencil, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { DEFAULT_PAGE_SIZE, fetchEmployees, type EmployeeSummary, type ListParams } from '../../api/employees';
import { useFunctions } from '../../api/functions';
import { toOptions, useDepartments, useLookupItems, useUnits } from '../../api/lookups';
import { PageHeader } from '../../components/layout/PageHeader';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Checkbox } from '../../components/ui/Checkbox';
import { Combobox, type ComboboxOption } from '../../components/ui/Combobox';
import { EmptyState } from '../../components/ui/EmptyState';
import { DensityToggle, useDensity } from '../../components/ui/DensityToggle';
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
    <Badge tone={working ? 'success' : 'neutral'} dot={working}>
      {working ? 'Đang làm việc' : 'Đã nghỉ việc'}
    </Badge>
  );
}

const columns: TableColumn<EmployeeSummary>[] = [
  {
    key: 'name',
    header: 'Họ tên / Mã CBVC',
    sortKey: 'name',
    skeleton: 'avatar',
    cell: (e) => (
      <span className="flex items-center gap-3">
        <Avatar name={e.fullName} src={e.photoUrl} seed={e.id} size={32} />
        <span className="flex flex-col leading-tight">
          <span className="font-medium">{e.fullName}</span>
          <span className="font-mono text-xs text-ink-600">{e.staffCode}</span>
        </span>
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
        <span className="text-xs text-ink-600">{e.age} tuổi</span>
      </span>
    ),
  },
  {
    key: 'unit',
    header: 'Đơn vị / Khoa-phòng',
    cell: (e) => (
      <span className="flex flex-col leading-tight">
        {e.unit?.name ?? '—'}
        <span className="text-xs text-ink-600">{e.department?.name ?? '—'}</span>
      </span>
    ),
  },
  { key: 'position', header: 'Chức vụ', cell: (e) => e.position?.name ?? '—' },
  { key: 'type', header: 'Loại NV', cell: (e) => e.employeeType?.name ?? '—' },
  { key: 'status', header: 'Trạng thái', cell: (e) => <StatusChip status={e.status} /> },
  {
    key: 'actions',
    header: 'Thao tác',
    align: 'center',
    cell: (e) => (
      <Link
        to={`/employees/${e.id}/edit`}
        aria-label={`Sửa hồ sơ ${e.staffCode}`}
        title="Sửa"
        className="inline-flex h-8 w-8 items-center justify-center rounded text-ink-600 transition-colors hover:bg-primary-50 hover:text-primary-700"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </Link>
    ),
  },
];

interface ActiveChip {
  id: string;
  label: string;
  /** Khóa URL bỏ đi khi bấm ✕. */
  keys: string[];
}

const nameOf = (options: ComboboxOption[], id: number | null): string => options.find((option) => option.value === id)?.label ?? String(id ?? '');

export function EmployeeListPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useMemo(() => Object.fromEntries(searchParams) as Record<string, string>, [searchParams]);
  const [searchText, setSearchText] = useState(params.q ?? '');
  const [exporting, setExporting] = useState(false);
  const [density, setDensity] = useDensity();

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

  const unitOptions = toOptions(units.data);
  const departmentOptions = toOptions(departments.data);
  const typeOptions = toOptions(employeeTypes.data);
  const positionOptions = toOptions(positions.data);
  const titleOptions = toOptions(titles.data);
  const advancedCount =
    (['employeeTypeId', 'positionId', 'professionalTitleId', 'gender', 'inRecords'] as const).filter((key) => (params[key] ?? '') !== '').length +
    (params.ageFrom || params.ageTo ? 1 : 0);
  const [advancedOpen, setAdvancedOpen] = useState(advancedCount > 0);

  const quickChips: ActiveChip[] = [];
  const addQuickChip = (id: string, label: string, keys: string[]) => quickChips.push({ id, label, keys });
  if (params.q) addQuickChip('q', `Tìm: ${params.q}`, ['q']);
  if (unitId !== null) addQuickChip('unit', `Đơn vị: ${nameOf(unitOptions, unitId)}`, ['unitId', 'departmentId']);
  if (intParam(params.departmentId) !== null) addQuickChip('department', `Khoa/phòng: ${nameOf(departmentOptions, intParam(params.departmentId))}`, ['departmentId']);
  if (status !== 'WORKING') addQuickChip('status', `Trạng thái: ${STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status}`, ['status']);
  if (intParam(params.employeeTypeId) !== null) addQuickChip('type', `Loại nhân viên: ${nameOf(typeOptions, intParam(params.employeeTypeId))}`, ['employeeTypeId']);
  if (intParam(params.positionId) !== null) addQuickChip('position', `Chức vụ: ${nameOf(positionOptions, intParam(params.positionId))}`, ['positionId']);
  if (intParam(params.professionalTitleId) !== null) addQuickChip('title', `Chức danh: ${nameOf(titleOptions, intParam(params.professionalTitleId))}`, ['professionalTitleId']);
  if (params.gender) addQuickChip('gender', `Giới tính: ${GENDER_OPTIONS.find((option) => option.value === params.gender)?.label ?? params.gender}`, ['gender']);
  if (params.ageFrom || params.ageTo) addQuickChip('age', `Tuổi: ${params.ageFrom || '…'}–${params.ageTo || '…'}`, ['ageFrom', 'ageTo']);
  if (params.inRecords === '1') addQuickChip('inRecords', 'Tìm cả trong dữ liệu chức năng', ['inRecords']);
  const activeChips: ActiveChip[] = [...quickChips, ...chips.map((chip) => ({ id: `ff-${chip.fieldId}`, label: chip.label, keys: chip.keys }))];

  const clearFilters = () => {
    setSearchText('');
    const next = new URLSearchParams();
    if (params.sort) next.set('sort', params.sort);
    setSearchParams(next);
  };
  const addFieldFilter = (added: FieldFilterParams) => updateParams(added);
  const removeChip = (keys: string[]) => {
    if (keys.includes('q')) setSearchText('');
    updateParams(Object.fromEntries(keys.map((key) => [key, undefined])));
  };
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

      <Card className="mb-4 overflow-hidden">
        <section aria-label="Tìm kiếm và bộ lọc" className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-56 flex-1 basis-56">
              <Input
                label="Tìm kiếm"
                type="search"
                leading={<Search className="h-4 w-4" aria-hidden="true" />}
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Họ tên, Mã CBVC, điện thoại, CCCD…"
                title="Gõ không dấu cũng được. Gõ đúng Mã CBVC để đưa người đó lên đầu."
              />
            </div>
            <Combobox
              label="Đơn vị"
              className="w-44"
              options={unitOptions}
              value={unitId}
              loading={units.isLoading}
              onChange={(value) => updateParams({ unitId: value === null ? undefined : String(value), departmentId: undefined })}
            />
            <Combobox
              label="Khoa/phòng"
              className="w-44"
              options={departmentOptions}
              value={intParam(params.departmentId)}
              disabled={unitId === null}
              hint={unitId === null ? 'Chọn đơn vị trước' : undefined}
              loading={departments.isLoading}
              onChange={(value) => updateParams({ departmentId: value === null ? undefined : String(value) })}
            />
            <Select label="Trạng thái" wrapperClassName="w-40" options={STATUS_OPTIONS} value={status} onChange={(value) => updateParams({ status: value === 'WORKING' ? undefined : value })} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              aria-expanded={advancedOpen}
              aria-controls="advanced-filters"
              icon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setAdvancedOpen((open) => !open)}
            >
              Bộ lọc nâng cao{advancedCount > 0 ? ` (${advancedCount})` : ''}
              {advancedOpen ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
            </Button>
            {functions.data && functions.data.length > 0 && <FunctionFilter definitions={functions.data} onAdd={addFieldFilter} />}
            <Select label="Sắp xếp" options={SORT_OPTIONS} value={sort} onChange={(value) => updateParams({ sort: value }, { keepPage: true })} wrapperClassName="ml-auto w-52" />
          </div>

          {advancedOpen && (
            <div id="advanced-filters" className="grid gap-3 rounded-md border border-line bg-surface-muted p-3 sm:grid-cols-2 lg:grid-cols-4">
              <Combobox
                label="Loại nhân viên"
                options={typeOptions}
                value={intParam(params.employeeTypeId)}
                loading={employeeTypes.isLoading}
                onChange={(value) => updateParams({ employeeTypeId: value === null ? undefined : String(value) })}
              />
              <Combobox
                label="Chức vụ"
                options={positionOptions}
                value={intParam(params.positionId)}
                loading={positions.isLoading}
                onChange={(value) => updateParams({ positionId: value === null ? undefined : String(value) })}
              />
              <Combobox
                label="Chức danh nghề nghiệp"
                options={titleOptions}
                value={intParam(params.professionalTitleId)}
                loading={titles.isLoading}
                onChange={(value) => updateParams({ professionalTitleId: value === null ? undefined : String(value) })}
              />
              <Select label="Giới tính" options={GENDER_OPTIONS} value={params.gender ?? ''} onChange={(value) => updateParams({ gender: value })} />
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
              <div className="sm:col-span-2">
                <Checkbox label="Tìm cả trong dữ liệu chức năng" checked={params.inRecords === '1'} onChange={(checked) => updateParams({ inRecords: checked ? '1' : undefined })} />
                {params.inRecords === '1' && <p className="text-xs text-ink-600">Có thể chậm hơn</p>}
              </div>
            </div>
          )}

          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-ink-600">Đang lọc:</span>
              <ul aria-label="Điều kiện lọc đang bật" className="flex flex-wrap gap-2">
                {activeChips.map((chip) => (
                  <li key={chip.id} className="inline-flex items-center gap-1 rounded-full border border-primary-200 bg-primary-50 py-0.5 pl-3 pr-1 text-sm text-primary-700">
                    {chip.label}
                    <button type="button" aria-label={`Bỏ điều kiện ${chip.label}`} className="rounded-full p-1 hover:bg-surface" onClick={() => removeChip(chip.keys)}>
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              {filtering && <Button variant="ghost" size="sm" onClick={clearFilters}>Xóa bộ lọc</Button>}
            </div>
          )}
          {fieldFilterParams.length > 0 && chips.length > 0 && <p className="text-xs text-ink-600">Nhân sự có ít nhất 1 bản ghi thỏa điều kiện chức năng.</p>}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2">
          <div className="flex items-center gap-3">
            <p aria-live="polite" className="font-medium">{list.data ? `${formatNumber(total)} nhân sự` : ' '}</p>
            {list.isFetching && params.q && (
              <p role="status" className="flex items-center gap-1 text-xs text-ink-600">
                <Search className="h-3 w-3 animate-pulse" aria-hidden="true" />
                Đang tìm…
              </p>
            )}
          </div>
          <DensityToggle value={density} onChange={setDensity} />
        </div>

        <Table
          bare
          density={density}
          stickyFirstColumn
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
          footer={
            list.data && total > 0 ? (
              <Pagination
                page={page}
                pageSize={pageSize}
                total={total}
                onChange={(nextPage, nextSize) => updateParams({ page: nextPage === 1 ? undefined : String(nextPage), pageSize: nextSize === DEFAULT_PAGE_SIZE ? undefined : String(nextSize) }, { keepPage: true })}
              />
            ) : undefined
          }
        />
      </Card>
      {exporting && <ExportDialog params={queryParams} total={total} definitions={functions.data ?? []} onClose={() => setExporting(false)} />}
    </>
  );
}
