import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { GraduationCap, Pencil, Plus, Trash2 } from 'lucide-react';
import { trainingKeys, useEmployeeCourses, useLinkConfig, type TrainingCourse } from '../../../api/training';
import { useIsAdmin } from '../../../auth/AuthProvider';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDeleteDialog } from '../../../components/ui/ConfirmDeleteDialog';
import { EmptyState, ErrorState } from '../../../components/ui/EmptyState';
import { IconButton } from '../../../components/ui/IconButton';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { formatNumber } from '../../../utils/format';
import { LinkStatusBadge } from '../../training/LinkStatusBadge';
import type { PickedEmployee } from '../../training/EmployeePicker';
import { formatPeriod } from '../../training/TrainingListPage';
import { TrainingFormDrawer } from '../../training/TrainingFormDrawer';

const SKELETON_ROWS = 4;
const SHOW_ALL_THRESHOLD = 50;

interface TrainingTabProps {
  employee: PickedEmployee;
}

/** Tab "Đào tạo, bồi dưỡng" trong hồ sơ (UI-SPEC 22.7): lớp của một người, thêm/sửa tại chỗ, ADMIN xóa 2 bước. */
export function TrainingTab({ employee }: TrainingTabProps) {
  const isAdmin = useIsAdmin();
  const queryClient = useQueryClient();
  const courses = useEmployeeCourses(employee.id);
  const linkConfig = useLinkConfig();
  const [editing, setEditing] = useState<TrainingCourse | 'new' | null>(null);
  const [deleting, setDeleting] = useState<TrainingCourse | null>(null);

  const rows = courses.data ?? [];
  const totalCost = rows.reduce((sum, row) => sum + (row.cost ?? 0), 0);
  const functionNameOf = (row: TrainingCourse): string =>
    row.linkedRecord?.functionName ?? linkConfig.data?.find((item) => item.typeCode === row.type.code)?.target?.functionName ?? 'hồ sơ';

  const columns: TableColumn<TrainingCourse>[] = [
    {
      key: 'class',
      header: 'Tên lớp',
      className: 'min-w-60',
      cell: (row) => (
        <span className="flex flex-col leading-tight">
          <span className="line-clamp-2 font-medium" title={row.className}>{row.className}</span>
          {row.schoolName && <span className="text-xs text-ink-600">{row.schoolName}</span>}
        </span>
      ),
    },
    { key: 'type', header: 'Loại hình', cell: (row) => <Badge size="sm">{row.type.name}</Badge> },
    { key: 'period', header: 'Thời gian', nowrap: true, cell: (row) => formatPeriod(row.startDate, row.endDate) },
    { key: 'cost', header: 'Kinh phí (VND)', align: 'right', nowrap: true, cell: (row) => (row.cost === null ? '—' : formatNumber(row.cost)) },
    {
      key: 'completed',
      header: 'Hoàn thành',
      cell: (row) =>
        row.completed ? <Badge tone="success" size="sm">Đã hoàn thành</Badge> : <Badge tone="warn" size="sm">Chưa hoàn thành</Badge>,
    },
    { key: 'link', header: 'Liên kết hồ sơ', cell: (row) => <LinkStatusBadge status={row.linkStatus} functionName={functionNameOf(row)} /> },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'center',
      nowrap: true,
      cell: (row) => (
        <span className="inline-flex items-center gap-1">
          <IconButton label={`Sửa lớp ${row.className}`} icon={<Pencil className="h-4 w-4" aria-hidden="true" />} onClick={() => setEditing(row)} />
          {isAdmin && <IconButton label={`Xóa lớp ${row.className}`} tone="danger" icon={<Trash2 className="h-4 w-4" aria-hidden="true" />} onClick={() => setDeleting(row)} />}
        </span>
      ),
    },
  ];

  const addButton = (
    <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setEditing('new')}>
      Thêm lớp
    </Button>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          Đào tạo, bồi dưỡng
          {courses.data && <span className="font-normal text-ink-600"> · {rows.length} lớp</span>}
        </h2>
        {addButton}
      </div>
      {courses.isError ? (
        <ErrorState title="Không tải được danh sách lớp." error={courses.error} onRetry={() => void courses.refetch()} />
      ) : (
        <Table
          caption={`Lớp đào tạo, bồi dưỡng của ${employee.staffCode} — ${employee.fullName}`}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          loading={courses.isPending}
          skeletonRows={SKELETON_ROWS}
          empty={<EmptyState compact icon={GraduationCap} title="Chưa có lớp đào tạo, bồi dưỡng nào" action={addButton} />}
          footer={rows.length > 0 ? <p className="py-2 text-right font-medium">Tổng kinh phí: {formatNumber(totalCost)} VND</p> : undefined}
        />
      )}
      {rows.length > SHOW_ALL_THRESHOLD && (
        <Link to={`/training?employeeId=${employee.id}&includeLeft=true`} className="text-primary-700 hover:underline">
          Xem tất cả trong Đào tạo, bồi dưỡng
        </Link>
      )}
      {editing && (
        <TrainingFormDrawer
          mode={editing === 'new' ? 'create' : 'edit'}
          courseId={editing === 'new' ? undefined : editing.id}
          employee={employee}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: 'trainingCourse', id: deleting.id }}
          title={`lớp "${deleting.className}"`}
          preface={
            deleting.linkedRecord
              ? `Bản ghi "${deleting.linkedRecord.functionName}" của người này (lấy từ lớp) cũng bị xóa.`
              : 'Lớp này không có bản ghi liên kết trong hồ sơ.'
          }
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            void queryClient.invalidateQueries({ queryKey: trainingKeys.all });
            void queryClient.invalidateQueries({ queryKey: trainingKeys.linkConfig });
            void queryClient.invalidateQueries({ queryKey: ['records'] });
          }}
        />
      )}
    </div>
  );
}
