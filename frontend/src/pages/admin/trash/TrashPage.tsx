import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchTrash, restoreTrashItem, type TrashItem } from '../../../api/trash';
import { errorMessage } from '../../../api/errors';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Modal } from '../../../components/ui/Modal';
import { Pagination } from '../../../components/ui/Pagination';
import { PurgeDialog } from '../../../components/ui/PurgeDialog';
import { Select } from '../../../components/ui/Select';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { useToast } from '../../../components/ui/Toast';
import { formatDateTimeVN } from '../../../utils/date';

export const TRASH_ENTITY_LABEL: Record<string, string> = {
  employee: 'Hồ sơ',
  record: 'Bản ghi chức năng',
  function: 'Chức năng',
  field: 'Trường',
  catalog: 'Danh mục',
  catalogItem: 'Mục danh mục',
  lookup: 'Danh mục chung',
  unit: 'Đơn vị',
  department: 'Khoa/phòng',
  libraryFile: 'Tệp thư viện',
  planningEntry: 'Mục quy hoạch',
};
const FILTER_OPTIONS = [{ value: '', label: 'Tất cả' }, ...Object.entries(TRASH_ENTITY_LABEL).map(([value, label]) => ({ value, label }))];

/** Hộp xác nhận khôi phục một bước; lỗi 409 hiện ngay trong hộp. */
function RestoreDialog({ item, onClose, onRestored }: { item: TrashItem; onClose: () => void; onRestored: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const restore = async () => {
    setBusy(true);
    setError(null);
    try {
      await restoreTrashItem(item.entity, item.id);
      onRestored();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Khôi phục ${item.label}?`}
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" loading={busy} loadingText="Đang khôi phục…" onClick={() => void restore()}>Khôi phục</Button>
        </>
      }
    >
      <p>Mục này sẽ trở lại danh sách như trước khi xóa.</p>
      {error && <p role="alert" className="mt-2 text-danger-700">{error}</p>}
    </Modal>
  );
}

/** `/admin/trash`: mục đã xóa mềm, lọc theo loại, khôi phục hoặc xóa vĩnh viễn (UI-SPEC 16.5). */
export function TrashPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [restoring, setRestoring] = useState<TrashItem | null>(null);
  const [purging, setPurging] = useState<TrashItem | null>(null);
  const entity = params.get('entity') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = Math.max(1, Number(params.get('pageSize')) || 50);

  const trash = useQuery({ queryKey: ['trash', entity, page, pageSize], queryFn: () => fetchTrash(entity, page, pageSize), placeholderData: keepPreviousData });
  const change = (changes: Record<string, string>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });

  const columns: TableColumn<TrashItem>[] = [
    { key: 'entity', header: 'Loại', cell: (row) => TRASH_ENTITY_LABEL[row.entity] ?? row.entity },
    { key: 'label', header: 'Tên', cell: (row) => row.label },
    { key: 'deletedAt', header: 'Xóa lúc', nowrap: true, cell: (row) => formatDateTimeVN(row.deletedAt) },
    { key: 'deletedBy', header: 'Xóa bởi', cell: (row) => row.deletedByName ?? '—' },
    {
      key: 'actions',
      header: 'Thao tác',
      cell: (row) => (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button size="sm" aria-label={`Khôi phục ${row.label}`} onClick={() => setRestoring(row)}>Khôi phục</Button>
          <Button size="sm" variant="danger" icon={<Trash2 className="h-4 w-4" aria-hidden="true" />} aria-label={`Xóa vĩnh viễn ${row.label}`} onClick={() => setPurging(row)}>
            Xóa vĩnh viễn
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader title="Thùng rác" breadcrumb={[{ label: 'Quản trị' }, { label: 'Thùng rác' }]} actions={<Select label="Loại" value={entity} options={FILTER_OPTIONS} onChange={(value) => change({ entity: value, page: '' })} />} />
      <Table
        caption="Mục đã xóa"
        columns={columns}
        rows={trash.data?.data ?? []}
        rowKey={(row) => `${row.entity}:${row.id}`}
        loading={trash.isPending || trash.isPlaceholderData}
        error={trash.isError ? trash.error : undefined}
        onRetry={() => void trash.refetch()}
        empty={<EmptyState title="Thùng rác trống" />}
      />
      {trash.data && trash.data.total > 0 && (
        <Pagination page={page} pageSize={pageSize} total={trash.data.total} onChange={(nextPage, nextSize) => change({ page: String(nextPage), pageSize: String(nextSize) })} />
      )}
      <p className="mt-3 text-sm text-ink-600">Mục trong Thùng rác được giữ lại để khôi phục, cho đến khi ADMIN xóa vĩnh viễn.</p>
      {purging && (
        <PurgeDialog
          item={purging}
          onClose={() => setPurging(null)}
          onDone={() => void queryClient.invalidateQueries({ queryKey: ['trash'] })}
        />
      )}
      {restoring && (
        <RestoreDialog
          item={restoring}
          onClose={() => setRestoring(null)}
          onRestored={() => {
            toast.success(`Đã khôi phục ${restoring.label}.`);
            setRestoring(null);
            // Khôi phục có thể làm xuất hiện lại hồ sơ, chức năng, danh mục… ở mọi nơi.
            void queryClient.invalidateQueries();
          }}
        />
      )}
    </div>
  );
}
