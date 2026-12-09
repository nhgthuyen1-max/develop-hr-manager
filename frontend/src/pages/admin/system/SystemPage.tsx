import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DatabaseBackup, Server, ShieldCheck } from 'lucide-react';
import { isApiError } from '../../../api/client';
import { downloadBlob, saveBlob } from '../../../api/download';
import { errorMessage } from '../../../api/errors';
import { fetchHealth } from '../../../api/health';
import { backupDownloadPath, createBackup, fetchBackups, useSystemStatus, type BackupInfo, type BackupKind, type SystemStatus } from '../../../api/system';
import { ConversionsCard } from './ConversionsCard';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { CopyButton } from '../../../components/ui/CopyButton';
import { EmptyState } from '../../../components/ui/EmptyState';
import { KpiCard } from '../../../components/ui/KpiCard';
import { Select } from '../../../components/ui/Select';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { useToast } from '../../../components/ui/Toast';
import { formatBytes } from '../../../utils/format';
import { formatDateTimeVN } from '../../../utils/date';

const POLL_BUSY_MS = 5_000;
const POLL_OPEN_MS = 15_000;
export const IMPORT_BUSY_BACKUP_MESSAGE = 'Hệ thống đang nhập dữ liệu, không sao lưu được lúc này. Thử lại sau.';

const KIND_LABEL: Record<BackupKind, string> = { DAILY: 'Hằng ngày', MANUAL: 'Thủ công', PRE_IMPORT: 'Trước khi nhập' };
const KIND_OPTIONS = [{ value: '', label: 'Tất cả' }, ...(Object.keys(KIND_LABEL) as BackupKind[]).map((value) => ({ value, label: KIND_LABEL[value] }))];

const timeOf = (iso?: string): string => (iso ? formatDateTimeVN(iso).slice(-5) : '');

const GATE_TEXT: Record<SystemStatus['writeGate'], string> = {
  OPEN: 'Mở',
  IMPORTING: 'Đang nhập',
  RESTORING: 'Đang khôi phục',
  RESTORE_FAILED: 'Bảo trì',
};

/** Thẻ trạng thái cổng ghi (từ `/api/system/status`): Callout mô tả + lệnh khôi phục khi lỗi. */
function GateCard({ status }: { status: SystemStatus | undefined }) {
  const gate = status?.writeGate;
  const tone = gate === 'RESTORE_FAILED' ? 'danger' : gate === 'IMPORTING' || gate === 'RESTORING' ? 'warn' : 'success';
  return (
    <Card as="section" aria-label="Trạng thái ghi" className="mb-6">
      <CardHeader title="Trạng thái ghi" />
      <CardBody className="pt-0">
        <Callout tone={gate === undefined ? 'info' : tone} icon={gate === 'OPEN' ? <ShieldCheck className="h-5 w-5" /> : undefined}>
          <p>
            {gate === undefined && 'Đang kiểm tra…'}
            {gate === 'OPEN' && '● Bình thường (OPEN)'}
            {gate === 'IMPORTING' && `● Đang nhập dữ liệu bởi ${status?.importedBy ?? 'một người dùng'} từ ${timeOf(status?.since)}`}
            {gate === 'RESTORING' && `● Đang khôi phục dữ liệu từ ${timeOf(status?.since)}`}
            {gate === 'RESTORE_FAILED' && '● Bảo trì: khôi phục thất bại'}
          </p>
          {status?.importJobId && (
            <p className="mt-1">
              <Link className="text-primary-700 hover:underline" to={`/import/history?job=${status.importJobId}`}>Xem phiên nhập</Link>
            </p>
          )}
          {gate === 'RESTORE_FAILED' && status?.backupPath && (
            <div className="mt-2 flex flex-col gap-2 text-sm">
              <p className="flex flex-wrap items-center gap-2">Bản sao lưu: <code className="font-mono">{status.backupPath}</code> <CopyButton label="Sao chép đường dẫn bản sao lưu" text={status.backupPath} /></p>
              <p className="flex flex-wrap items-center gap-2">Lệnh: <code className="font-mono">{`restore.cmd "${status.backupPath}"`}</code> <CopyButton label="Sao chép lệnh khôi phục" text={`restore.cmd "${status.backupPath}"`} /></p>
            </div>
          )}
        </Callout>
      </CardBody>
    </Card>
  );
}

/** `/admin/system`: cổng ghi + danh sách sao lưu. */
export function SystemPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const rawKind = params.get('kind');
  const kind: BackupKind | '' = rawKind !== null && rawKind in KIND_LABEL ? (rawKind as BackupKind) : '';
  const setKind = (value: BackupKind | '') => setParams(value ? { kind: value } : {}, { replace: true });
  const [creating, setCreating] = useState(false);
  const [freshName, setFreshName] = useState<string | null>(null);
  const [warned, setWarned] = useState(false);
  const status = useSystemStatus((data) => (data?.writeGate === 'OPEN' ? POLL_OPEN_MS : POLL_BUSY_MS));
  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth, staleTime: Infinity, retry: false });
  const backups = useQuery({ queryKey: ['system', 'backups', kind], queryFn: () => fetchBackups(kind) });

  const backupNow = async () => {
    setCreating(true);
    try {
      const created = await createBackup();
      setFreshName(created.name);
      toast.success(`Đã sao lưu: ${created.name}`);
      await queryClient.invalidateQueries({ queryKey: ['system', 'backups'] });
    } catch (cause) {
      toast.error(isApiError(cause) && cause.code === 'IMPORT_IN_PROGRESS' ? IMPORT_BUSY_BACKUP_MESSAGE : errorMessage(cause));
    } finally {
      setCreating(false);
    }
  };

  const download = async (backup: BackupInfo) => {
    if (!warned) {
      toast.info('Tệp chứa toàn bộ dữ liệu nhân sự, hãy bảo quản an toàn.');
      setWarned(true);
    }
    try {
      const file = await downloadBlob(backupDownloadPath(backup.name));
      saveBlob(file.blob, file.fileName ?? backup.name);
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  };

  const columns: TableColumn<BackupInfo>[] = [
    { key: 'name', header: 'Tên tệp', cell: (row) => <span className="inline-flex flex-wrap items-center gap-2"><span className="font-mono text-sm">{row.name}</span>{row.name === freshName && <Badge tone="success" size="sm">Mới</Badge>}</span> },
    { key: 'kind', header: 'Loại', cell: (row) => <Badge tone={row.kind === 'PRE_IMPORT' ? 'warn' : row.kind === 'MANUAL' ? 'info' : 'neutral'}>{KIND_LABEL[row.kind]}</Badge> },
    { key: 'createdAt', header: 'Thời điểm', nowrap: true, cell: (row) => formatDateTimeVN(row.createdAt) },
    { key: 'size', header: 'Kích thước', align: 'right', cell: (row) => formatBytes(row.sizeBytes) },
    {
      key: 'job',
      header: 'Phiên nhập',
      cell: (row) => (row.importJobId === null ? '—' : <Link className="text-primary-700 hover:underline" to={`/import/history?job=${row.importJobId}`}>Phiên #{row.importJobId}</Link>),
    },
    { key: 'actions', header: 'Thao tác', cell: (row) => <Button size="sm" variant="ghost" aria-label={`Tải xuống ${row.name}`} onClick={() => void download(row)}>Tải xuống</Button> },
  ];

  const backupButton = (
    <Button variant="primary" loading={creating} loadingText="Đang sao lưu…" icon={<DatabaseBackup className="h-4 w-4" aria-hidden="true" />} onClick={() => void backupNow()}>
      Sao lưu ngay
    </Button>
  );

  return (
    <div>
      <PageHeader title="Hệ thống" breadcrumb={[{ label: 'Quản trị' }, { label: 'Hệ thống' }]} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <KpiCard icon={ShieldCheck} tone={status.data?.writeGate === undefined || status.data.writeGate === 'OPEN' ? 'success' : status.data.writeGate === 'RESTORE_FAILED' ? 'danger' : 'warn'} label="Cổng ghi dữ liệu" value={<span className="text-xl">{status.data ? GATE_TEXT[status.data.writeGate] : '—'}</span>} />
        <KpiCard icon={Server} label="Phiên bản máy chủ" value={<span className="text-xl">{health.data?.version ?? '—'}</span>} />
      </div>
      <GateCard status={status.data} />
      <ConversionsCard />
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-semibold">Sao lưu</h2>
        <div className="flex flex-wrap items-end gap-3">
          <Select label="Loại" value={kind} options={KIND_OPTIONS} onChange={(value) => setKind(value as BackupKind | '')} />
          {backupButton}
        </div>
      </div>
      <Table
        caption="Bản sao lưu"
        columns={columns}
        rows={backups.data ?? []}
        rowKey={(row) => row.name}
        loading={backups.isPending}
        error={backups.isError ? backups.error : undefined}
        onRetry={() => void backups.refetch()}
        empty={<EmptyState title="Chưa có bản sao lưu nào" action={backupButton} />}
      />
      <p className="mt-3 text-sm text-ink-600">Khôi phục bản sao lưu thực hiện trên máy chủ bằng restore.cmd (xem hướng dẫn cài đặt). Không khôi phục được từ giao diện web.</p>
    </div>
  );
}
