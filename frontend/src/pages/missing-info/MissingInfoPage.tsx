import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CircleCheck, ClipboardList, Download, Search } from 'lucide-react';
import {
  DEFAULT_MISSING_PAGE_SIZE, EXPORT_MAX_ROWS, exportMissing, getMissing, MISSING_PAGE_SIZES, useMissingFields,
  type MissingInfoParams, type MissingInfoRow,
} from '../../api/missingInfo';
import { isApiError } from '../../api/client';
import { saveBlob } from '../../api/download';
import { errorMessage } from '../../api/errors';
import { toOptions, useDepartments, useLookupItems, useUnits } from '../../api/lookups';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Card } from '../../components/ui/Card';
import { Checkbox } from '../../components/ui/Checkbox';
import { Combobox } from '../../components/ui/Combobox';
import { EmptyState, ErrorState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Pagination } from '../../components/ui/Pagination';
import { Table, type TableColumn } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import { formatNumber } from '../../utils/format';
import { flattenCatalog, type FieldEntry } from './fieldCatalog';
import { FieldPicker } from './FieldPicker';

const VISIBLE_CHIPS = 4;
const FIELDS_REQUIRED_MESSAGE = 'Hãy chọn ít nhất 1 trường';
const EXPORT_TOO_MANY = 'Có hơn 5.000 người — hãy thu hẹp bộ lọc để xuất Excel.';

interface Draft {
  fields: string[];
  unitId: number | null;
  departmentId: number | null;
  employeeTypeId: number | null;
  includeLeft: boolean;
  q: string;
}

const intParam = (value: string | null): number | null => (value && /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : null);
const splitFields = (value: string | null): string[] => [...new Set((value ?? '').split(',').map((key) => key.trim()).filter(Boolean))];

function draftFromUrl(params: URLSearchParams): Draft {
  return {
    fields: splitFields(params.get('fields')),
    unitId: intParam(params.get('unitId')),
    departmentId: intParam(params.get('departmentId')),
    employeeTypeId: intParam(params.get('employeeTypeId')),
    includeLeft: ['true', '1'].includes(params.get('includeLeft') ?? ''),
    q: params.get('q') ?? '',
  };
}

function draftToParams(draft: Draft, current: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  const set = (key: string, value: string | number | null | undefined | false) => {
    if (value !== null && value !== undefined && value !== false && value !== '') next.set(key, String(value));
  };
  set('fields', draft.fields.join(','));
  set('unitId', draft.unitId);
  set('departmentId', draft.departmentId);
  set('employeeTypeId', draft.employeeTypeId);
  set('includeLeft', draft.includeLeft && 'true');
  set('q', draft.q.trim());
  set('pageSize', current.get('pageSize'));
  return next;
}

const sameDraft = (a: Draft, b: Draft): boolean =>
  a.fields.join(',') === b.fields.join(',') && a.unitId === b.unitId && a.departmentId === b.departmentId && a.employeeTypeId === b.employeeTypeId && a.includeLeft === b.includeLeft && a.q.trim() === b.q.trim();

/** Tab hồ sơ cần mở: theo khóa thiếu đầu tiên (đã sắp theo thứ tự chọn). */
function profileLink(row: MissingInfoRow, byKey: Map<string, FieldEntry>): string {
  const tab = byKey.get(row.missing[0])?.tab;
  return tab && tab !== 'info1' ? `/employees/${row.id}/edit?tab=${tab}` : `/employees/${row.id}/edit`;
}

function MissingChips({ row, labelOf }: { row: MissingInfoRow; labelOf: (key: string) => string }) {
  const [expanded, setExpanded] = useState(false);
  const listId = `missing-${row.id}`;
  const shown = expanded ? row.missing : row.missing.slice(0, VISIBLE_CHIPS);
  const hidden = row.missing.length - VISIBLE_CHIPS;
  return (
    <span id={listId} className="flex flex-wrap items-center gap-1">
      {shown.map((key) => (
        <Badge key={key} tone="warn" size="sm" title={labelOf(key)} className="max-w-60 truncate">{labelOf(key)}</Badge>
      ))}
      {hidden > 0 && (
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={(event) => { event.stopPropagation(); setExpanded((value) => !value); }}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {expanded ? 'Thu gọn' : `+${hidden} trường khác`}
        </Button>
      )}
    </span>
  );
}

export function MissingInfoPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const applied = useMemo(() => draftFromUrl(searchParams), [searchParams]);
  const page = intParam(searchParams.get('page')) ?? 1;
  const pageSize = intParam(searchParams.get('pageSize')) ?? DEFAULT_MISSING_PAGE_SIZE;

  const [draft, setDraft] = useState<Draft>(applied);
  const [fieldsError, setFieldsError] = useState<string | undefined>();
  const [removedNote, setRemovedNote] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  const catalog = useMissingFields();
  const entries = useMemo(() => (catalog.data ? flattenCatalog(catalog.data) : []), [catalog.data]);
  const byKey = useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);
  const labelOf = (key: string) => byKey.get(key)?.label ?? key;

  // Khóa trong URL không còn trong danh sách trường: bỏ trước khi gọi API.
  const unknownKeys = catalog.data ? applied.fields.filter((key) => !byKey.has(key)) : [];
  useEffect(() => {
    if (unknownKeys.length === 0) return;
    const valid = applied.fields.filter((key) => byKey.has(key));
    setRemovedNote(`Đã bỏ ${unknownKeys.length} trường không còn tồn tại: ${unknownKeys.join(', ')}.`);
    setDraft((current) => ({ ...current, fields: current.fields.filter((key) => byKey.has(key)) }));
    setSearchParams(draftToParams({ ...applied, fields: valid }, searchParams), { replace: true });
    // Chỉ chạy khi danh sách khóa lạ đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unknownKeys.join(',')]);

  const ready = catalog.isSuccess && unknownKeys.length === 0 && applied.fields.length > 0;
  const requestParams: MissingInfoParams = {
    fields: applied.fields,
    unitId: applied.unitId ?? undefined,
    departmentId: applied.departmentId ?? undefined,
    employeeTypeId: applied.employeeTypeId ?? undefined,
    includeLeft: applied.includeLeft,
    q: applied.q.trim() || undefined,
  };
  const result = useQuery({
    queryKey: ['missing-info', 'list', requestParams, page, pageSize],
    queryFn: ({ signal }) => getMissing({ ...requestParams, page, pageSize }, signal),
    enabled: ready,
    placeholderData: keepPreviousData,
    refetchOnMount: 'always',
  });

  const units = useUnits();
  const departments = useDepartments(draft.unitId);
  const employeeTypes = useLookupItems('EMPLOYEE_TYPE');

  const total = result.data?.total ?? 0;
  const dirty = ready && !sameDraft(draft, applied);
  const badRequest = isApiError(result.error) && result.error.status === 400;
  const tooMany = total > EXPORT_MAX_ROWS;
  const canExport = ready && result.isSuccess && total > 0 && !tooMany && !exporting && !result.isFetching;

  const update = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const run = () => {
    if (draft.fields.length === 0) {
      setFieldsError(FIELDS_REQUIRED_MESSAGE);
      pickerRef.current?.querySelector('input')?.focus();
      return;
    }
    setFieldsError(undefined);
    setSearchParams(draftToParams(draft, searchParams));
  };
  const changePage = (nextPage: number, nextSize: number) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage > 1) next.set('page', String(nextPage));
    else next.delete('page');
    if (nextSize !== DEFAULT_MISSING_PAGE_SIZE) next.set('pageSize', String(nextSize));
    else next.delete('pageSize');
    setSearchParams(next, { replace: true });
  };

  const download = async () => {
    setExporting(true);
    try {
      const { blob, fileName } = await exportMissing(requestParams);
      const name = fileName ?? 'ra-soat-thong-tin-thieu.xlsx';
      saveBlob(blob, name);
      toast.success(`Đã tải tệp ${name}`);
    } catch (cause) {
      toast.error(isApiError(cause) && cause.status === 400 ? errorMessage(cause) : 'Không xuất được tệp. Hãy thử lại.');
    } finally {
      setExporting(false);
    }
  };

  const columns: TableColumn<MissingInfoRow>[] = [
    {
      key: 'code',
      header: 'Mã CBVC',
      width: '120px',
      cell: (row) => (
        <Link
          to={profileLink(row, byKey)}
          aria-label={`Bổ sung hồ sơ ${row.staffCode}`}
          className="font-mono text-sm text-primary-700 hover:underline"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {row.staffCode}
        </Link>
      ),
    },
    {
      key: 'name',
      header: 'Họ tên',
      width: '200px',
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-2 font-medium">
          {row.fullName}
          {row.status === 'LEFT' && <Badge tone="neutral" size="sm">Đã nghỉ việc</Badge>}
        </span>
      ),
    },
    {
      key: 'department',
      header: 'Khoa/phòng',
      width: '220px',
      cell: (row) => (
        <span className="flex flex-col leading-tight">
          {row.department.name}
          <span className="text-xs text-ink-600">{row.unit.name}</span>
        </span>
      ),
    },
    { key: 'missing', header: 'Các trường thiếu', className: 'min-w-[280px]', cell: (row) => <MissingChips row={row} labelOf={labelOf} /> },
    {
      key: 'count',
      header: 'Số trường thiếu',
      width: '110px',
      align: 'right',
      cell: (row) => <span aria-label={`Thiếu ${row.missingCount} trong ${applied.fields.length} trường đã chọn`}>{row.missingCount}</span>,
    },
  ];

  const summary = `${formatNumber(total)} người còn thiếu thông tin · đã kiểm tra ${applied.fields.length} trường`;
  const empty = (
    <EmptyState
      icon={CircleCheck}
      title="Không ai thiếu các trường đã chọn"
      description={`Đã kiểm tra ${applied.fields.length} trường với bộ lọc hiện tại.`}
      action={<Button variant="ghost" onClick={() => pickerRef.current?.querySelector('input')?.focus()}>Đổi điều kiện</Button>}
    />
  );

  return (
    <>
      <PageHeader
        title="Rà soát thông tin còn thiếu"
        breadcrumb={[{ label: 'Nhân sự' }, { label: 'Rà soát thông tin còn thiếu' }]}
        description="Chọn các trường cần kiểm tra để xem ai còn thiếu và đôn đốc bổ sung."
        actions={
          <Button
            icon={<Download className="h-4 w-4" aria-hidden="true" />}
            disabled={!canExport}
            loading={exporting}
            loadingText="Đang xuất…"
            title={tooMany ? EXPORT_TOO_MANY : undefined}
            onClick={download}
          >
            Xuất Excel
          </Button>
        }
      />

      <Card as="section" aria-label="Điều kiện rà soát" className="mb-4 p-5">
        <div className="flex flex-col gap-4">
          {removedNote && (
            <Callout tone="warn" actions={<Button size="sm" onClick={() => setRemovedNote(null)}>Đóng</Button>}>{removedNote}</Callout>
          )}
          <FieldPicker
            ref={pickerRef}
            entries={entries}
            value={draft.fields}
            onChange={(fields) => { update({ fields }); setFieldsError(undefined); }}
            loading={catalog.isLoading}
            loadFailed={catalog.isError}
            onRetry={() => void catalog.refetch()}
            error={fieldsError}
          />
          {badRequest && <Callout tone="danger">{errorMessage(result.error)}</Callout>}
          <form
            className="flex flex-col gap-3 border-t border-line pt-4"
            onSubmit={(event) => { event.preventDefault(); run(); }}
          >
            <div className="flex flex-wrap items-start gap-3">
              <Combobox
                label="Đơn vị"
                className="min-w-[200px] flex-1"
                options={toOptions(units.data)}
                value={draft.unitId}
                loading={units.isLoading}
                placeholder="Tất cả"
                onChange={(value) => update({ unitId: value === null ? null : Number(value), departmentId: null })}
              />
              <Combobox
                label="Khoa/phòng"
                className="min-w-[200px] flex-1"
                options={toOptions(departments.data)}
                value={draft.departmentId}
                disabled={draft.unitId === null}
                hint={draft.unitId === null ? 'Chọn đơn vị trước' : undefined}
                loading={departments.isLoading}
                placeholder="Tất cả"
                onChange={(value) => update({ departmentId: value === null ? null : Number(value) })}
              />
              <Combobox
                label="Loại nhân viên"
                className="min-w-[200px] flex-1"
                options={toOptions(employeeTypes.data)}
                value={draft.employeeTypeId}
                loading={employeeTypes.isLoading}
                placeholder="Tất cả"
                onChange={(value) => update({ employeeTypeId: value === null ? null : Number(value) })}
              />
              <Input
                label="Tìm theo Mã CBVC hoặc họ tên"
                type="search"
                wrapperClassName="min-w-[240px] flex-[2]"
                leading={<Search className="h-4 w-4" aria-hidden="true" />}
                value={draft.q}
                onChange={(event) => update({ q: event.target.value })}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Checkbox label="Gồm cả người đã nghỉ việc" checked={draft.includeLeft} onChange={(includeLeft) => update({ includeLeft })} />
              <Button type="submit" variant="primary" disabled={catalog.isError}>Rà soát</Button>
            </div>
          </form>
        </div>
      </Card>

      <Card as="section" aria-label="Kết quả rà soát" className="overflow-hidden">
        {applied.fields.length === 0 || (catalog.isSuccess && unknownKeys.length > 0 && applied.fields.length === unknownKeys.length) ? (
          <EmptyState
            icon={ClipboardList}
            title="Chọn các trường cần kiểm tra"
            description="Chọn ít nhất 1 trường ở trên rồi bấm Rà soát để xem ai còn thiếu."
          />
        ) : result.isError && !badRequest ? (
          <div className="p-4">
            <ErrorState title="Không tải được kết quả rà soát." error={result.error} onRetry={() => void result.refetch()} />
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1 px-5 py-3">
              {result.data && <p aria-live="polite" className="font-medium">{summary}</p>}
              {result.data && <p className="text-xs text-ink-600">Sắp theo khoa/phòng, rồi họ tên.</p>}
              {tooMany && <p className="text-sm text-warn-800">{EXPORT_TOO_MANY}</p>}
              {dirty && <p role="status" className="text-sm text-warn-800">Điều kiện đã đổi — bấm Rà soát để cập nhật.</p>}
            </div>
            <Table
              bare
              density="comfortable"
              stickyFirstColumn
              caption="Danh sách nhân sự còn thiếu thông tin"
              columns={columns}
              rows={result.data?.data ?? []}
              rowKey={(row) => row.id}
              loading={result.isPending || catalog.isLoading}
              empty={result.isSuccess ? empty : undefined}
              onRowClick={(row) => navigate(profileLink(row, byKey))}
              footer={result.data ? (
                <Pagination page={page} pageSize={pageSize} total={total} pageSizes={MISSING_PAGE_SIZES} onChange={changePage} />
              ) : undefined}
            />
          </>
        )}
      </Card>
    </>
  );
}
