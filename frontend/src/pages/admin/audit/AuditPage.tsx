import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchAudit, type AuditAction, type AuditFilters, type AuditRow } from '../../../api/audit';
import { fetchUsers } from '../../../api/users';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { Combobox } from '../../../components/ui/Combobox';
import { DateInput } from '../../../components/ui/DateInput';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { Pagination } from '../../../components/ui/Pagination';
import { Select } from '../../../components/ui/Select';
import { StaffLabel } from '../../../components/ui/StaffLabel';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { formatDateTimeVN } from '../../../utils/date';
import { ACTION_LABEL, changedValues, DiffDialog, ENTITY_LABEL, staffCodeChange } from '../../employees/EmployeeHistory';
import { isApiError } from '../../../api/client';

const STAFF_CODE_DEBOUNCE_MS = 400;
const ANY = '';
const ACTIONS = Object.keys(ACTION_LABEL) as AuditAction[];
const ENTITY_OPTIONS = [{ value: ANY, label: 'Tất cả' }, ...Object.entries(ENTITY_LABEL).map(([value, label]) => ({ value, label }))];
const ACTION_OPTIONS = [{ value: ANY, label: 'Tất cả' }, ...ACTIONS.map((value) => ({ value, label: ACTION_LABEL[value] }))];

const asNumber = (value: string | null): number | undefined => {
  const n = Number(value);
  return value && Number.isInteger(n) && n > 0 ? n : undefined;
};

/** Tóm tắt một dòng nhật ký (đổi mã, nhập Excel, lý do hoàn tác). */
function summarize(row: AuditRow): string {
  const codeChange = staffCodeChange(row);
  if (codeChange) return codeChange;
  const after = row.after ?? {};
  if (row.action === 'IMPORT') return `${after.fileName ?? 'Tệp nhập'}: thêm ${after.created ?? 0}, cập nhật ${after.updated ?? 0}`;
  if (row.action === 'IMPORT_ROLLBACK') return `Hoàn tác: ${after.message ?? after.reason ?? ''}`;
  const count = changedValues(row).length;
  return count > 0 ? `${count} trường thay đổi` : '—';
}

/** `/admin/audit`: nhật ký toàn hệ thống, bộ lọc đồng bộ URL, xem chi tiết trước/sau. */
export function AuditPage() {
  const [params, setParams] = useSearchParams();
  const [viewing, setViewing] = useState<AuditRow | null>(null);
  const [staffCodeText, setStaffCodeText] = useState(params.get('staffCode') ?? '');
  const page = asNumber(params.get('page')) ?? 1;
  const pageSize = asNumber(params.get('pageSize')) ?? 50;

  const filters: AuditFilters = {
    entity: params.get('entity') || undefined,
    action: (params.get('action') as AuditAction | null) || undefined,
    userId: asNumber(params.get('userId')),
    employeeId: asNumber(params.get('employeeId')),
    staffCode: params.get('staffCode') || undefined,
    from: params.get('from') || undefined,
    to: params.get('to') || undefined,
  };

  const update = (changes: Record<string, string | undefined>, keepPage = false) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      if (!keepPage) next.delete('page');
      return next;
    }, { replace: true });

  // Hẹn giờ phải gọi bản `update` mới nhất, nếu không sẽ ghi đè các bộ lọc khác vừa đổi trong lúc chờ.
  const latestUpdate = useRef(update);
  latestUpdate.current = update;

  useEffect(() => {
    const code = staffCodeText.trim();
    if (code === (params.get('staffCode') ?? '')) return;
    const timer = window.setTimeout(() => latestUpdate.current({ staffCode: code || undefined }), STAFF_CODE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
    // Chỉ phản ứng với ô gõ; `params` chỉ dùng để so sánh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staffCodeText]);

  const users = useQuery({ queryKey: ['users', 'all-for-filter'], queryFn: () => fetchUsers('', 1, 100), staleTime: 60_000 });
  const userOptions = useMemo(() => (users.data?.data ?? []).map((u) => ({ value: u.id, label: `${u.fullName} (${u.username})` })), [users.data]);
  const audit = useQuery({
    queryKey: ['audit', 'list', filters, page, pageSize],
    queryFn: () => fetchAudit(filters, page, pageSize),
    placeholderData: keepPreviousData,
  });

  const hasFilter = Object.values(filters).some((value) => value !== undefined);
  const clear = () => {
    setStaffCodeText('');
    setParams(new URLSearchParams(), { replace: true });
  };
  const fieldErrors = audit.isError && isApiError(audit.error) && audit.error.status === 400 ? audit.error.details : {};

  const columns: TableColumn<AuditRow>[] = [
    { key: 'time', header: 'Thời điểm', nowrap: true, cell: (row) => formatDateTimeVN(row.createdAt) },
    { key: 'user', header: 'Người', cell: (row) => row.userFullName ?? row.username ?? (row.userId === null && row.action === 'BACKUP' ? 'Hệ thống' : '(không xác định)') },
    { key: 'action', header: 'Hành động', cell: (row) => (row.action === 'PURGE' ? <span className="rounded-full border border-danger-700 bg-danger-50 px-2 text-sm font-semibold text-danger-700">{ACTION_LABEL.PURGE}</span> : ACTION_LABEL[row.action] ?? row.action) },
    { key: 'entity', header: 'Đối tượng', cell: (row) => ENTITY_LABEL[row.entity] ?? row.entity },
    { key: 'employee', header: 'Nhân sự', cell: (row) => (row.staffCode ? <StaffLabel staffCode={row.staffCode} fullName={row.employeeName ?? ''} link /> : '—') },
    { key: 'summary', header: 'Tóm tắt', cell: summarize },
    { key: 'detail', header: 'Chi tiết', cell: (row) => <Button size="sm" variant="ghost" aria-label={`Xem chi tiết nhật ký ${row.id}`} onClick={() => setViewing(row)}>Xem chi tiết</Button> },
  ];

  return (
    <div>
      <PageHeader title="Nhật ký" breadcrumb={[{ label: 'Quản trị' }, { label: 'Nhật ký' }]} />
      <form className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Bộ lọc nhật ký" onSubmit={(event) => event.preventDefault()}>
        <Select label="Đối tượng" value={filters.entity ?? ANY} options={ENTITY_OPTIONS} onChange={(value) => update({ entity: value || undefined })} />
        <Select label="Hành động" value={filters.action ?? ANY} options={ACTION_OPTIONS} onChange={(value) => update({ action: value || undefined })} />
        <Combobox label="Người thực hiện" options={userOptions} value={filters.userId ?? null} onChange={(value) => update({ userId: value === null ? undefined : String(value) })} placeholder="Tất cả" />
        <Input label="Mã CBVC" className="font-mono uppercase" maxLength={20} value={staffCodeText} error={fieldErrors.staffCode} onChange={(event) => setStaffCodeText(event.target.value)} />
        <DateInput label="Từ ngày" value={filters.from ?? ''} error={fieldErrors.from} onChange={(value, valid) => valid && update({ from: value || undefined })} />
        <DateInput label="Đến ngày" value={filters.to ?? ''} error={fieldErrors.to} onChange={(value, valid) => valid && update({ to: value || undefined })} />
        {filters.employeeId !== undefined && (
          <p className="self-end text-sm text-ink-600">Đang lọc theo hồ sơ #{filters.employeeId}</p>
        )}
        <div className="self-end">
          <Button disabled={!hasFilter && staffCodeText === ''} onClick={clear}>Xóa bộ lọc</Button>
        </div>
      </form>
      <Table
        caption="Nhật ký thay đổi"
        columns={columns}
        rows={audit.data?.data ?? []}
        rowKey={(row) => row.id}
        loading={audit.isPending || audit.isPlaceholderData}
        error={audit.isError && Object.keys(fieldErrors).length === 0 ? audit.error : undefined}
        onRetry={() => void audit.refetch()}
        empty={<EmptyState title="Không có bản ghi nhật ký phù hợp" action={hasFilter ? <Button onClick={clear}>Xóa bộ lọc</Button> : undefined} />}
      />
      {audit.data && audit.data.total > 0 && (
        <Pagination page={page} pageSize={pageSize} total={audit.data.total} onChange={(nextPage, nextSize) => update({ page: String(nextPage), pageSize: String(nextSize) }, true)} />
      )}
      {viewing && (
        <DiffDialog
          row={viewing}
          onClose={() => setViewing(null)}
          extra={
            <div className="mb-3 text-sm text-ink-600">
              <p>{formatDateTimeVN(viewing.createdAt)} — {ACTION_LABEL[viewing.action] ?? viewing.action} {ENTITY_LABEL[viewing.entity] ?? viewing.entity}</p>
              {viewing.entity === 'import' && viewing.entityId !== null && (
                <p><Link className="text-primary-700 hover:underline" to={`/import/history?job=${viewing.entityId}`}>Mở phiên nhập #{viewing.entityId}</Link></p>
              )}
            </div>
          }
        />
      )}
    </div>
  );
}
