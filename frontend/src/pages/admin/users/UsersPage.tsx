import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { User } from '../../../api/auth';
import { fetchUsers } from '../../../api/users';
import { useAuth } from '../../../auth/AuthProvider';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { Pagination } from '../../../components/ui/Pagination';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { useToast } from '../../../components/ui/Toast';
import { CreateUserModal, EditUserModal, ResetPasswordModal, ToggleActiveDialog } from './UserModals';

const SEARCH_DEBOUNCE_MS = 300;
const SELF_TITLE = 'Không thể thao tác này với chính tài khoản của bạn';

type Dialog = { kind: 'create' } | { kind: 'edit' | 'toggle' | 'reset'; user: User };

/** `/admin/users`: danh sách tài khoản, thêm/sửa/khóa/đặt lại mật khẩu (không có xóa). */
export function UsersPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user: me } = useAuth();
  const [searchText, setSearchText] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(searchText.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const users = useQuery({ queryKey: ['users', q, page, pageSize], queryFn: () => fetchUsers(q, page, pageSize), placeholderData: keepPreviousData });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['users'] });
  const done = (message: string) => () => {
    setDialog(null);
    toast.success(message);
    refresh();
  };

  const columns: TableColumn<User>[] = [
    { key: 'username', header: 'Tên đăng nhập', cell: (row) => <span className="font-mono text-sm">{row.username}</span> },
    { key: 'fullName', header: 'Họ tên', cell: (row) => row.fullName },
    { key: 'role', header: 'Vai trò', cell: (row) => (row.role === 'ADMIN' ? 'Quản trị viên' : 'Cán bộ') },
    { key: 'status', header: 'Trạng thái', cell: (row) => (row.isActive ? 'Hoạt động' : 'Đã khóa') },
    {
      key: 'actions',
      header: 'Thao tác',
      cell: (row) => {
        const isSelf = row.id === me?.id;
        return (
          <span className="flex flex-wrap gap-1">
            <Button size="sm" variant="ghost" aria-label={`Sửa ${row.username}`} onClick={() => setDialog({ kind: 'edit', user: row })}>Sửa</Button>
            <Button size="sm" variant="ghost" aria-label={`${row.isActive ? 'Khóa' : 'Mở khóa'} ${row.username}`} disabled={isSelf && row.isActive} title={isSelf ? SELF_TITLE : undefined} onClick={() => setDialog({ kind: 'toggle', user: row })}>
              {row.isActive ? 'Khóa' : 'Mở khóa'}
            </Button>
            <Button size="sm" variant="ghost" aria-label={`Đặt lại mật khẩu ${row.username}`} onClick={() => setDialog({ kind: 'reset', user: row })}>Đặt lại mật khẩu</Button>
          </span>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="Tài khoản"
        breadcrumb={[{ label: 'Quản trị' }, { label: 'Tài khoản' }]}
        actions={
          <>
            <Input label="Tìm tài khoản" placeholder="Tìm…" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
            <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setDialog({ kind: 'create' })}>Thêm tài khoản</Button>
          </>
        }
      />
      <Table
        caption="Danh sách tài khoản"
        columns={columns}
        rows={users.data?.data ?? []}
        rowKey={(row) => row.id}
        loading={users.isPending || users.isPlaceholderData}
        error={users.isError ? users.error : undefined}
        onRetry={() => void users.refetch()}
        empty={<EmptyState title="Không tìm thấy tài khoản" />}
      />
      {users.data && users.data.total > 0 && (
        <Pagination page={page} pageSize={pageSize} total={users.data.total} onChange={(nextPage, nextSize) => { setPage(nextPage); setPageSize(nextSize); }} />
      )}
      {dialog?.kind === 'create' && <CreateUserModal onClose={() => setDialog(null)} onSaved={(created) => done(`Đã tạo tài khoản ${created.username}.`)()} />}
      {dialog?.kind === 'edit' && <EditUserModal user={dialog.user} isSelf={dialog.user.id === me?.id} onClose={() => setDialog(null)} onSaved={done('Đã lưu tài khoản.')} />}
      {dialog?.kind === 'toggle' && <ToggleActiveDialog user={dialog.user} onClose={() => setDialog(null)} onSaved={done(dialog.user.isActive ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.')} />}
      {dialog?.kind === 'reset' && (
        <ResetPasswordModal user={dialog.user} onClose={() => setDialog(null)} onSaved={done('Đã đặt lại mật khẩu. Mọi phiên đăng nhập cũ của tài khoản này bị hủy; người dùng phải đổi mật khẩu khi đăng nhập.')} />
      )}
    </div>
  );
}
