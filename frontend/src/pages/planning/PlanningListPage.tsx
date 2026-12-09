import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useUnits, toOptions } from '../../api/lookups';
import { usePlanningEntries, type PlanningEntry } from '../../api/planning';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Checkbox } from '../../components/ui/Checkbox';
import { Combobox } from '../../components/ui/Combobox';
import { DepartmentCombobox } from '../../components/ui/DepartmentCombobox';
import { EmptyState } from '../../components/ui/EmptyState';
import { FileStatusLink } from '../../components/ui/FileStatusLink';
import { Input } from '../../components/ui/Input';
import { Pagination } from '../../components/ui/Pagination';
import { PositionCombobox } from '../../components/ui/PositionCombobox';
import { RankBadge } from '../../components/ui/RankBadge';
import { Table, type TableColumn } from '../../components/ui/Table';
import { TermChip } from '../../components/ui/TermChip';
import { formatNumber } from '../../utils/format';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { PlanningEntryModal, type PlanningEmployee } from '../employees/planning/PlanningEntryModal';
import { StaffPickerDialog } from './StaffPickerDialog';

const PAGE_SIZE = 50;

const positiveInt = (value: string | null): number | undefined => (value && /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : undefined);

/** Danh sách quy hoạch toàn viện (UI-SPEC 15.11); bộ lọc nằm trên URL, "Chỉ còn hiệu lực" bật mặc định. */
export function PlanningListPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const unitId = positiveInt(params.get('unitId'));
  const departmentId = positiveInt(params.get('departmentId'));
  const positionId = positiveInt(params.get('positionId'));
  const activeOnly = params.get('activeOnly') !== '0';
  const page = positiveInt(params.get('page')) ?? 1;

  const [searchText, setSearchText] = useState(q);
  const debounced = useDebouncedValue(searchText.trim(), 300);
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState<PlanningEmployee | null>(null);
  const [editing, setEditing] = useState<PlanningEntry | null>(null);

  const units = useUnits();
  const list = usePlanningEntries({ q: q || undefined, unitId, departmentId, positionId, activeOnly, page, pageSize: PAGE_SIZE });

  const update = (patch: Record<string, string | undefined>, keepPage = false) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }
    if (!keepPage) next.delete('page');
    setParams(next);
  };

  useEffect(() => {
    if (debounced === q) return;
    update({ q: debounced || undefined });
    // update đổi theo params; chỉ chạy khi nội dung ô tìm (đã trễ) đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const filtered = Boolean(q || unitId || departmentId || positionId || !activeOnly);
  const clear = () => {
    setSearchText('');
    setParams(new URLSearchParams());
  };

  const openProfile = (row: PlanningEntry) => navigate(`/employees/${row.employeeId}?tab=planning`);
  const addButton = (
    <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setPicking(true)}>
      Thêm quy hoạch
    </Button>
  );

  const columns: TableColumn<PlanningEntry>[] = [
    {
      key: 'code',
      header: 'Mã CBVC',
      nowrap: true,
      cell: (row) => (
        <Link className="font-mono text-primary-700 hover:underline" to={`/employees/code/${encodeURIComponent(row.staffCode)}`} onClick={(event) => event.stopPropagation()}>
          {row.staffCode}
        </Link>
      ),
    },
    {
      key: 'name',
      header: 'Họ tên',
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          {row.employeeName}
          {row.employeeStatus === 'LEFT' && <Badge>Đã nghỉ việc</Badge>}
        </span>
      ),
    },
    {
      key: 'position',
      header: 'Chức vụ quy hoạch',
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-1">
          {row.positionName} <RankBadge rankLevel={row.rankLevel} />
        </span>
      ),
    },
    { key: 'department', header: 'Khoa/phòng quy hoạch', cell: (row) => row.departmentName },
    {
      key: 'term',
      header: 'Nhiệm kỳ',
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          <span className="whitespace-nowrap">{row.termStartYear} – {row.termEndYear}</span>
          <TermChip termEndYear={row.termEndYear} />
        </span>
      ),
    },
    { key: 'decision', header: 'Số QĐ', cell: (row) => row.decisionNo ?? '—' },
    { key: 'file', header: 'Tệp', cell: (row) => (row.libraryFile ? <FileStatusLink file={row.libraryFile} truncate /> : '—') },
    {
      key: 'actions',
      header: 'Thao tác',
      nowrap: true,
      cell: (row) => (
        <span className="flex items-center gap-3" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
          <button
            type="button"
            disabled={row.employeeStatus === 'LEFT'}
            title={row.employeeStatus === 'LEFT' ? 'Nhân sự đã nghỉ việc, không thể thêm hoặc sửa quy hoạch.' : undefined}
            aria-label={`Sửa quy hoạch ${row.staffCode} ${row.positionName}`}
            className="text-primary-700 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => setEditing(row)}
          >
            Sửa
          </button>
          <Link aria-label={`Hồ sơ ${row.staffCode}`} className="text-primary-700 hover:underline" to={`/employees/${row.employeeId}?tab=planning`}>
            Hồ sơ
          </Link>
        </span>
      ),
    },
  ];

  const total = list.data?.total ?? 0;
  const empty = filtered ? (
    <EmptyState title="Không tìm thấy mục quy hoạch phù hợp" action={<Button onClick={clear}>Xóa bộ lọc</Button>} />
  ) : (
    <EmptyState title="Chưa có mục quy hoạch nào" description="Thêm quy hoạch đầu tiên cho một nhân sự." action={addButton} />
  );

  return (
    <>
      <PageHeader title="Thêm chức vụ quy hoạch" breadcrumb={[{ label: 'Quy hoạch – Tiêu chuẩn' }, { label: 'Thêm chức vụ quy hoạch' }]} actions={addButton} />
      <Card className="overflow-hidden">
        <section aria-label="Bộ lọc" className="flex flex-col gap-3 p-4">
          <p className="text-ink-600">Mỗi nhân sự tối đa 3 chức vụ quy hoạch.</p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Input label="Họ tên hoặc Mã CBVC" value={searchText} autoComplete="off" onChange={(event) => setSearchText(event.target.value)} />
            <Combobox
              label="Đơn vị"
              options={toOptions(units.data)}
              value={unitId ?? null}
              loading={units.isLoading}
              clearable
              onChange={(value) => update({ unitId: value === null ? undefined : String(value), departmentId: undefined })}
            />
            <DepartmentCombobox
              label="Khoa/phòng quy hoạch"
              value={departmentId ?? null}
              unitId={unitId ?? null}
              onChange={(value) => update({ departmentId: value === null ? undefined : String(value) })}
            />
            <PositionCombobox
              label="Chức vụ quy hoạch"
              mode="ranked"
              value={positionId ?? null}
              onChange={(value) => update({ positionId: value === null ? undefined : String(value) })}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Checkbox
              label="Chỉ còn hiệu lực (đang làm việc, chưa hết nhiệm kỳ)"
              checked={activeOnly}
              onChange={(checked) => update({ activeOnly: checked ? undefined : '0' })}
            />
            <Button variant="ghost" size="sm" onClick={clear} disabled={!filtered}>
              Xóa bộ lọc
            </Button>
          </div>
        </section>
        <p aria-live="polite" className="border-t border-line px-4 py-2 font-medium">
          {list.data ? `${formatNumber(total)} mục quy hoạch` : ' '}
        </p>
        <div className={list.isFetching && list.data ? 'opacity-60' : undefined}>
          <Table
            bare
            caption="Danh sách quy hoạch"
            columns={columns}
            rows={list.data?.data ?? []}
            rowKey={(row) => row.id}
            loading={list.isPending}
            error={list.isError && !list.data ? list.error : undefined}
            onRetry={() => void list.refetch()}
            empty={empty}
            onRowClick={openProfile}
            footer={list.data && total > 0 ? <Pagination page={page} pageSize={PAGE_SIZE} total={total} pageSizes={[PAGE_SIZE]} onChange={(next) => update({ page: next > 1 ? String(next) : undefined }, true)} /> : undefined}
          />
        </div>
      </Card>
      {picking && (
        <StaffPickerDialog
          onClose={() => setPicking(false)}
          onPick={(employee) => {
            setPicking(false);
            setAdding(employee);
          }}
        />
      )}
      {adding && <PlanningEntryModal employee={adding} onClose={() => setAdding(null)} />}
      {editing && (
        <PlanningEntryModal employee={{ id: editing.employeeId, staffCode: editing.staffCode, fullName: editing.employeeName }} entry={editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
