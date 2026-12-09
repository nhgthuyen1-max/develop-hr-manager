import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { saveBlob } from '../../api/download';
import {
  downloadErrorFile,
  fetchImportDetail,
  fetchImports,
  STATUS_LABEL,
  type HistoryFilters,
  type ImportDetail,
  type ImportHistoryRow,
  type ImportStatus,
  type ImportTarget,
} from '../../api/imports';
import { fetchUsers } from '../../api/users';
import { useIsAdmin } from '../../auth/AuthProvider';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Card } from '../../components/ui/Card';
import { Combobox } from '../../components/ui/Combobox';
import { DateInput } from '../../components/ui/DateInput';
import { EmptyState, ErrorState } from '../../components/ui/EmptyState';
import { Drawer } from '../../components/ui/Drawer';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Table, type TableColumn } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import { formatDateTimeVN } from '../../utils/date';
import { formatNumber } from '../../utils/format';
import { linkButtonClass } from '../employees/List';
import { ImportErrorsTable } from './ImportErrorsTable';

const ANY = '';
const STATUS_OPTIONS = [{ value: ANY, label: 'Tất cả' }, ...(Object.keys(STATUS_LABEL) as ImportStatus[]).map((value) => ({ value, label: STATUS_LABEL[value] }))];
const TARGET_OPTIONS = [{ value: ANY, label: 'Tất cả' }, { value: 'employees', label: 'Hồ sơ nhân sự' }, { value: 'function', label: 'Chức năng' }, { value: 'catalog', label: 'Danh mục' }, { value: 'training', label: 'Đào tạo, bồi dưỡng' }];
const STATUS_TONE: Record<ImportStatus, BadgeTone> = {
  VALIDATED: 'info',
  COMMITTING: 'warn',
  COMMITTED: 'success',
  ROLLED_BACK: 'warn',
  FAILED: 'danger',
  RESTORE_FAILED: 'danger',
  EXPIRED: 'neutral',
};
const ROLLBACK_METHOD: Record<string, string> = { TRANSACTION: 'Hoàn tác giao dịch', SNAPSHOT: 'Khôi phục từ bản sao lưu' };

export function StatusChip({ status }: { status: ImportStatus }) {
  const hint = status === 'ROLLED_BACK' ? 'Không dòng nào được ghi' : undefined;
  return <Badge tone={STATUS_TONE[status]} title={hint} className={status === 'RESTORE_FAILED' ? 'font-bold' : undefined}>{STATUS_LABEL[status]}</Badge>;
}

const targetName = (row: Pick<ImportHistoryRow, 'target' | 'functionName' | 'catalogName' | 'trainingTypeName'>): string => {
  if (row.target === 'employees') return 'Hồ sơ nhân sự';
  if (row.target === 'catalog') return `Danh mục: ${row.catalogName ?? '—'}`;
  if (row.target === 'training') return `Đào tạo, bồi dưỡng: ${row.trainingTypeName ?? '—'}`;
  return row.functionName ?? 'Chức năng';
};

/** Chi tiết một phiên nhập (ngăn kéo bên phải). */
function DetailDialog({ importId, onClose }: { importId: string; onClose: () => void }) {
  const toast = useToast();
  const detail = useQuery({ queryKey: ['imports', 'detail', importId], queryFn: () => fetchImportDetail(importId, 1, 100) });
  const data: ImportDetail | undefined = detail.data;

  const downloadErrors = async () => {
    try {
      const file = await downloadErrorFile(importId);
      saveBlob(file.blob, file.fileName ?? `loi-nhap-${importId.slice(0, 8)}.xlsx`);
    } catch (cause) {
      toast.error(isApiError(cause) && cause.status === 410 ? 'Tệp lỗi đã bị dọn.' : errorMessage(cause));
    }
  };

  const notFound = detail.isError && isApiError(detail.error) && detail.error.status === 404;
  return (
    <Drawer title="Chi tiết phiên nhập" size="lg" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Đóng</Button>}>
      {detail.isPending && <p role="status">Đang tải…</p>}
      {notFound && <Callout tone="danger">Không tìm thấy phiên nhập.</Callout>}
      {detail.isError && !notFound && <ErrorState title="Không tải được chi tiết" error={detail.error} onRetry={() => void detail.refetch()} />}
      {data && (
        <div className="flex flex-col gap-3">
          <dl className="grid grid-cols-[10rem_1fr] items-baseline gap-x-3 gap-y-2">
            <dt className="text-ink-600">Tên tệp</dt><dd>{data.fileName}</dd>
            <dt className="text-ink-600">Trạng thái</dt><dd><StatusChip status={data.status} /></dd>
            <dt className="text-ink-600">Số dòng</dt><dd>{formatNumber(data.totalRows)} (thêm {formatNumber(data.created)}, cập nhật {formatNumber(data.updated)}, không đổi {formatNumber(data.unchanged)}, bỏ qua {data.target === 'catalog' || data.target === 'training' ? 'do trùng ' : ''}{formatNumber(data.skipped)})</dd>
            {data.failedRow !== null && (<><dt className="text-ink-600">Dòng lỗi</dt><dd>{data.failedRow}</dd></>)}
            {data.rollbackMethod && (<><dt className="text-ink-600">Cách hoàn tác</dt><dd>{ROLLBACK_METHOD[data.rollbackMethod] ?? data.rollbackMethod}</dd></>)}
            {data.message && (<><dt className="text-ink-600">Thông báo</dt><dd>{data.message}</dd></>)}
            {data.backupId && (<><dt className="text-ink-600">Mã bản sao lưu</dt><dd className="font-mono text-sm">{data.backupId}</dd></>)}
            {data.backupPath && (<><dt className="text-ink-600">Đường dẫn sao lưu</dt><dd className="break-all font-mono text-sm">{data.backupPath}</dd></>)}
          </dl>
          {data.errors.total > 0 && (
            <section aria-label="Lỗi của phiên" className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Lỗi ({formatNumber(data.errors.total)})</h3>
                {data.filesAvailable ? <Button onClick={() => void downloadErrors()}>Tải tệp lỗi</Button> : <span className="text-sm text-ink-600">Tệp lỗi đã bị dọn</span>}
              </div>
              <ImportErrorsTable errors={data.errors.data} />
            </section>
          )}
        </div>
      )}
    </Drawer>
  );
}

/** `/import/history`: lịch sử các lần nhập (USER chỉ thấy của mình, ADMIN lọc theo người). */
export function ImportHistoryPage() {
  const isAdmin = useIsAdmin();
  const [params, setParams] = useSearchParams();
  const [opened, setOpened] = useState<string | null>(params.get('job'));
  const page = Number(params.get('page')) || 1;
  const pageSize = Number(params.get('pageSize')) || 50;
  const filters: HistoryFilters = {
    status: (params.get('status') as ImportStatus | null) || undefined,
    target: (params.get('target') as ImportTarget | null) || undefined,
    userId: isAdmin ? Number(params.get('userId')) || undefined : undefined,
    from: params.get('from') || undefined,
    to: params.get('to') || undefined,
  };

  useEffect(() => {
    setOpened(params.get('job'));
  }, [params]);

  const change = (changes: Record<string, string | undefined>, keepPage = false) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      if (!keepPage) next.delete('page');
      return next;
    }, { replace: true });

  const history = useQuery({ queryKey: ['imports', 'list', filters, page, pageSize], queryFn: () => fetchImports(filters, page, pageSize), placeholderData: keepPreviousData });
  const users = useQuery({ queryKey: ['users', 'all-for-filter'], queryFn: () => fetchUsers('', 1, 100), enabled: isAdmin, staleTime: 60_000 });
  const userOptions = useMemo(() => (users.data?.data ?? []).map((user) => ({ value: user.id, label: `${user.fullName} (${user.username})` })), [users.data]);
  const hasFilter = Object.values(filters).some((value) => value !== undefined);

  const columns: TableColumn<ImportHistoryRow>[] = [
    { key: 'time', header: 'Thời điểm', nowrap: true, cell: (row) => formatDateTimeVN(row.createdAt) },
    ...(isAdmin ? [{ key: 'user', header: 'Người nhập', cell: (row: ImportHistoryRow) => row.user.fullName } satisfies TableColumn<ImportHistoryRow>] : []),
    { key: 'target', header: 'Đối tượng', cell: targetName },
    { key: 'file', header: 'Tên tệp', cell: (row) => row.fileName },
    { key: 'total', header: 'Dòng', align: 'right', cell: (row) => formatNumber(row.totalRows) },
    { key: 'created', header: 'Thêm', align: 'right', cell: (row) => formatNumber(row.created) },
    { key: 'updated', header: 'Cập nhật', align: 'right', cell: (row) => formatNumber(row.updated) },
    { key: 'skipped', header: 'Bỏ qua', align: 'right', cell: (row) => formatNumber(row.skipped) },
    { key: 'status', header: 'Trạng thái', cell: (row) => <StatusChip status={row.status} /> },
    { key: 'actions', header: 'Thao tác', cell: (row) => <Button size="sm" variant="ghost" aria-label={`Xem chi tiết ${row.fileName}`} onClick={() => change({ job: row.id }, true)}>Chi tiết</Button> },
  ];

  const newImport = <Link to="/import" className={linkButtonClass(true)}><Plus className="h-4 w-4" aria-hidden="true" />Nhập mới</Link>;

  return (
    <div>
      <PageHeader title="Lịch sử nhập" breadcrumb={[{ label: 'Nhân sự' }, { label: 'Nhập từ Excel', to: '/import' }, { label: 'Lịch sử nhập' }]} actions={newImport} />
      <Card className="overflow-hidden">
      <form className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Bộ lọc lịch sử nhập" onSubmit={(event) => event.preventDefault()}>
        <Select label="Trạng thái" value={filters.status ?? ANY} options={STATUS_OPTIONS} onChange={(value) => change({ status: value || undefined })} />
        <Select label="Đối tượng" value={filters.target ?? ANY} options={TARGET_OPTIONS} onChange={(value) => change({ target: value || undefined })} />
        <DateInput label="Từ ngày" value={filters.from ?? ''} onChange={(value, valid) => { if (valid) change({ from: value || undefined }); }} />
        <DateInput label="Đến ngày" value={filters.to ?? ''} onChange={(value, valid) => { if (valid) change({ to: value || undefined }); }} />
        {isAdmin && <Combobox label="Người nhập" options={userOptions} value={filters.userId ?? null} placeholder="Tất cả" onChange={(value) => change({ userId: value === null ? undefined : String(value) })} />}
      </form>
      <Table
        bare
        caption="Lịch sử nhập"
        columns={columns}
        rows={history.data?.data ?? []}
        rowKey={(row) => row.id}
        loading={history.isPending || history.isPlaceholderData}
        error={history.isError ? history.error : undefined}
        onRetry={() => void history.refetch()}
        empty={<EmptyState title="Chưa có lần nhập nào" action={hasFilter ? undefined : newImport} />}
        footer={
          history.data && history.data.total > 0 ? (
            <Pagination page={page} pageSize={pageSize} total={history.data.total} onChange={(nextPage, nextSize) => change({ page: String(nextPage), pageSize: String(nextSize) }, true)} />
          ) : undefined
        }
      />
      </Card>
      {opened && <DetailDialog key={opened} importId={opened} onClose={() => change({ job: undefined }, true)} />}
    </div>
  );
}
