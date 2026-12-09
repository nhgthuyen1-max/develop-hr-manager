import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Paperclip, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import type { FunctionDefinition } from '../../api/functions';
import { recordsKey, useRecords, type RecordDto } from '../../api/records';
import { useIsAdmin } from '../../auth/AuthProvider';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { IconButton } from '../../components/ui/IconButton';
import { ConfirmDeleteDialog } from '../../components/ui/ConfirmDeleteDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { Table, type TableColumn } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import type { PickedEmployee } from '../../pages/training/EmployeePicker';
import { TrainingFormDrawer } from '../../pages/training/TrainingFormDrawer';
import { useEmployeeCourses } from '../../api/training';
import { AttachFileDrawer } from './AttachFileDrawer';
import { FieldDisplay } from './FieldDisplay';
import { catalogFor } from './FieldInput';
import { countPendingPosition, isPendingPositionRecord, legacyText, positionFieldOf } from './pendingPosition';
import { RecordFormModal } from './RecordFormModal';

const SKELETON_ROWS = 3;

interface RecordTabProps {
  employeeId: number;
  definition: FunctionDefinition;
  /** Trang xem hồ sơ: không có nút thêm/sửa/xóa. */
  readOnly?: boolean;
  /** Đường dẫn sâu `?recordId=`: tự mở hộp Sửa bản ghi này khi dữ liệu đã tải (không có → thông báo). */
  openRecordId?: number;
  /** Người của hồ sơ; cần cho chức năng do Đào tạo, bồi dưỡng quản lý (mở form lớp tại chỗ). */
  employee?: PickedEmployee;
}

const VIEW_ONLY_NOTICE = 'Mục này chỉ để xem. Muốn thêm hoặc sửa, vào Đào tạo, bồi dưỡng.';
const ADD_AT_TRAINING = 'Thêm tại Đào tạo, bồi dưỡng';

/** Nội dung một tab chức năng: bảng bản ghi (cột = trường `showInList`) + thêm/sửa/xóa. */
export function RecordTab({ employeeId, definition, readOnly = false, openRecordId, employee }: RecordTabProps) {
  const isAdmin = useIsAdmin();
  const toast = useToast();
  const queryClient = useQueryClient();
  const records = useRecords(employeeId, definition.id);
  const [editing, setEditing] = useState<RecordDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<RecordDto | null>(null);
  const [courseDrawer, setCourseDrawer] = useState<{ courseId?: number } | null>(null);
  const [attaching, setAttaching] = useState<RecordDto | null>(null);
  const managedBy = definition.managedBy ?? null;
  const hasFileField = definition.fields.some((field) => field.type === 'file');
  const employeeCourses = useEmployeeCourses(employeeId, managedBy !== null);
  const courseLabel = (row: RecordDto) => employeeCourses.data?.find((item) => item.id === row.trainingCourseId)?.className ?? `bản ghi #${row.id}`;
  const drawerEmployee: PickedEmployee = employee ?? { id: employeeId, staffCode: records.data?.[0]?.staffCode ?? '', fullName: '' };

  const openedFor = useRef<number | null>(null);
  useEffect(() => {
    if (openRecordId === undefined || !records.isSuccess || openedFor.current === openRecordId) return;
    openedFor.current = openRecordId;
    const target = records.data.find((row) => row.id === openRecordId);
    if (!target) toast.error('Không tìm thấy bản ghi, có thể đã bị xóa');
    else if (!readOnly && definition.isActive && !(managedBy && target.trainingCourseId != null)) setEditing(target);
    // chỉ chạy khi dữ liệu tải xong lần đầu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRecordId, records.isSuccess]);

  const positionField = positionFieldOf(definition);
  const pendingCount = countPendingPosition(definition, records.data ?? []);
  const canWrite = !readOnly && definition.isActive && !managedBy;
  const canDelete = !readOnly && isAdmin;
  const isLinked = (row: RecordDto) => managedBy !== null && row.trainingCourseId != null;
  const canEditRow = (row: RecordDto) => !readOnly && definition.isActive && !isLinked(row);
  const canDeleteRow = (row: RecordDto) => canDelete && !isLinked(row);
  const listFields = useMemo(() => definition.fields.filter((field) => field.showInList), [definition.fields]);

  const columns = useMemo(() => {
    const result: TableColumn<RecordDto>[] = listFields.map((field) => ({
      key: field.key,
      header: field.label,
      align: field.type === 'number' ? 'right' : 'left',
      cell: (row) =>
        field === positionField && isPendingPositionRecord(definition, row) ? (
          <span>
            <Badge tone="warn" icon={<TriangleAlert />}>Chưa chọn chức vụ</Badge>
            {legacyText(definition, row.data) && <span className="block text-xs text-ink-600">Ghi cũ: {legacyText(definition, row.data)}</span>}
          </span>
        ) : (
          <FieldDisplay field={field} catalog={catalogFor(definition.catalogs, field)} value={row.data[field.key]} refs={row.refs} attrs={row.attrs} compact />
        ),
    }));
    if (managedBy) {
      result.push({
        key: 'source',
        header: 'Nguồn / thao tác',
        nowrap: true,
        cell: (row) =>
          isLinked(row) ? (
            <span className="flex items-center gap-2">
              <Badge tone="success" size="sm">Từ lớp đào tạo</Badge>
              <Button
                variant="ghost"
                aria-label={`Mở lớp đào tạo ${courseLabel(row)}`}
                icon={<ExternalLink className="h-4 w-4" aria-hidden="true" />}
                onClick={() => setCourseDrawer({ courseId: row.trainingCourseId as number })}
              >
                Mở lớp đào tạo
              </Button>
              {!readOnly && hasFileField && (
                <Button variant="ghost" icon={<Paperclip className="h-4 w-4" aria-hidden="true" />} onClick={() => setAttaching(row)}>
                  Đính kèm tệp
                </Button>
              )}
            </span>
          ) : (
            <Badge size="sm">Nhập tay (dữ liệu cũ)</Badge>
          ),
      });
    }
    if (!readOnly && (definition.isActive || isAdmin)) {
      result.push({
        key: 'actions',
        header: 'Thao tác',
        nowrap: true,
        align: 'center',
        cell: (row) => (
          <span className="flex items-center justify-center gap-1">
            {canEditRow(row) && <IconButton label={`Sửa bản ghi ${definition.name} #${row.id}`} icon={<Pencil className="h-4 w-4" aria-hidden="true" />} onClick={() => setEditing(row)} />}
            {canDeleteRow(row) && <IconButton tone="danger" label={`Xóa bản ghi ${definition.name} #${row.id}`} icon={<Trash2 className="h-4 w-4" aria-hidden="true" />} onClick={() => setDeleting(row)} />}
          </span>
        ),
      });
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listFields, definition, positionField, canWrite, canDelete, managedBy, readOnly, hasFileField]);

  const addButton = managedBy ? null : canWrite ? (
    <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setEditing('new')}>
      Thêm bản ghi
    </Button>
  ) : null;

  return (
    <div className="flex flex-col gap-3">
      {managedBy && (
        <Callout
          tone="info"
          actions={
            <Button icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setCourseDrawer({})}>
              {ADD_AT_TRAINING}
            </Button>
          }
        >
          {VIEW_ONLY_NOTICE}{' '}
          <Link to={`/training?employeeId=${employeeId}&includeLeft=true`} className="underline">Mở danh sách lớp của người này</Link>
        </Callout>
      )}
      {pendingCount > 0 && (
        <Callout tone="warn">
          {pendingCount} dòng chưa chọn chức vụ.{readOnly ? '' : ' Bấm Sửa để chọn — '}rà soát tiêu chuẩn chưa tính được các dòng này.
        </Callout>
      )}
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-lg font-semibold">
            {definition.name}
            {records.data && <span className="font-normal text-ink-600"> · {records.data.length} bản ghi</span>}
          </h2>
          {!definition.isActive && !readOnly && <p className="text-ink-600">Chức năng đang tắt, chỉ xem</p>}
        </div>
        {addButton}
      </div>
      <Table
        caption={`Bản ghi ${definition.name}`}
        columns={columns}
        rows={records.data ?? []}
        rowKey={(row) => row.id}
        loading={records.isPending}
        skeletonRows={SKELETON_ROWS}
        error={records.isError ? records.error : undefined}
        onRetry={() => void records.refetch()}
        empty={
          managedBy ? (
            <EmptyState title="Chưa có bản ghi nào trong mục này." description="Thêm lớp đào tạo đã hoàn thành ở Đào tạo, bồi dưỡng để bản ghi hiện ở đây." />
          ) : (
            <EmptyState title="Chưa có dữ liệu" action={addButton} />
          )
        }
      />
      {editing && (
        <RecordFormModal employeeId={employeeId} definition={definition} record={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
      )}
      {courseDrawer && managedBy && (
        <TrainingFormDrawer
          mode={courseDrawer.courseId === undefined ? 'create' : 'edit'}
          courseId={courseDrawer.courseId}
          employee={drawerEmployee}
          presetTypeCode={courseDrawer.courseId === undefined ? managedBy.typeCode : undefined}
          onClose={() => setCourseDrawer(null)}
        />
      )}
      {attaching && <AttachFileDrawer employeeId={employeeId} definition={definition} record={attaching} onClose={() => setAttaching(null)} />}
      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: 'record', id: deleting.id }}
          title={`bản ghi ${definition.name}`}
          onClose={() => setDeleting(null)}
          onDeleted={() => void queryClient.invalidateQueries({ queryKey: recordsKey(employeeId, definition.id) })}
        />
      )}
    </div>
  );
}
