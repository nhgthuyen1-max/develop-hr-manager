import { Badge } from '../../../components/ui/Badge';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useAdminFunctions } from '../../../api/functionAdmin';
import { FUNCTIONS_QUERY_KEY, type FunctionDefinition } from '../../../api/functions';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { ConfirmDeleteDialog } from '../../../components/ui/ConfirmDeleteDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { FunctionFormModal } from './FunctionFormModal';

/** `/admin/functions`: danh sách chức năng (cả chức năng đang tắt). */
export function FunctionListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const functions = useAdminFunctions();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<FunctionDefinition | null>(null);

  const columns: TableColumn<FunctionDefinition>[] = [
    { key: 'order', header: 'Thứ tự', align: 'right', cell: (row) => row.sortOrder },
    { key: 'name', header: 'Tên chức năng', cell: (row) => row.name },
    { key: 'code', header: 'Mã', cell: (row) => <span className="font-mono text-sm">{row.code}</span> },
    { key: 'fields', header: 'Trường', align: 'right', cell: (row) => row.fields.length },
    { key: 'catalogs', header: 'Danh mục', align: 'right', cell: (row) => row.catalogs.length },
    { key: 'status', header: 'Trạng thái', cell: (row) => <Badge tone={row.isActive ? 'success' : 'neutral'}>{row.isActive ? 'Đang dùng' : 'Đang tắt'}</Badge> },
    {
      key: 'actions',
      header: 'Thao tác',
      cell: (row) => (
        <span className="flex gap-2" onClick={(event) => event.stopPropagation()}>
          <Button size="sm" variant="ghost" aria-label={`Mở ${row.name}`} onClick={() => navigate(`/admin/functions/${row.id}`)}>Mở</Button>
          <Button size="sm" variant="ghost" aria-label={`Xóa ${row.name}`} onClick={() => setDeleting(row)}>Xóa</Button>
        </span>
      ),
    },
  ];

  const addButton = <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setCreating(true)}>Thêm chức năng</Button>;

  return (
    <div>
      <PageHeader title="Chức năng" breadcrumb={[{ label: 'Quản trị' }, { label: 'Chức năng' }]} actions={addButton} />
      <Table
        caption="Danh sách chức năng"
        columns={columns}
        rows={functions.data ?? []}
        rowKey={(row) => row.id}
        loading={functions.isPending}
        error={functions.isError ? functions.error : undefined}
        onRetry={() => void functions.refetch()}
        onRowClick={(row) => navigate(`/admin/functions/${row.id}`)}
        empty={<EmptyState title="Chưa có chức năng nào" description="Tạo chức năng để cán bộ nhập thêm dữ liệu cho hồ sơ." action={addButton} />}
      />
      {creating && (
        <FunctionFormModal
          onClose={() => setCreating(false)}
          onSaved={(saved) => {
            void queryClient.invalidateQueries({ queryKey: FUNCTIONS_QUERY_KEY });
            navigate(`/admin/functions/${saved.id}`);
          }}
        />
      )}
      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: 'function', id: deleting.id }}
          title={`chức năng ${deleting.name}`}
          onClose={() => setDeleting(null)}
          onDeleted={() => void queryClient.invalidateQueries({ queryKey: FUNCTIONS_QUERY_KEY })}
        />
      )}
    </div>
  );
}
