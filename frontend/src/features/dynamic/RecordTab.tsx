import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import type { FunctionDefinition } from '../../api/functions';
import { recordsKey, useRecords, type RecordDto } from '../../api/records';
import { useIsAdmin } from '../../auth/AuthProvider';
import { Button } from '../../components/ui/Button';
import { ConfirmDeleteDialog } from '../../components/ui/ConfirmDeleteDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { Table, type TableColumn } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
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
}

/** Nội dung một tab chức năng: bảng bản ghi (cột = trường `showInList`) + thêm/sửa/xóa. */
export function RecordTab({ employeeId, definition, readOnly = false, openRecordId }: RecordTabProps) {
  const isAdmin = useIsAdmin();
  const toast = useToast();
  const queryClient = useQueryClient();
  const records = useRecords(employeeId, definition.id);
  const [editing, setEditing] = useState<RecordDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<RecordDto | null>(null);

  const openedFor = useRef<number | null>(null);
  useEffect(() => {
    if (openRecordId === undefined || !records.isSuccess || openedFor.current === openRecordId) return;
    openedFor.current = openRecordId;
    const target = records.data.find((row) => row.id === openRecordId);
    if (!target) toast.error('Không tìm thấy bản ghi, có thể đã bị xóa');
    else if (!readOnly && definition.isActive) setEditing(target);
    // chỉ chạy khi dữ liệu tải xong lần đầu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRecordId, records.isSuccess]);

  const positionField = positionFieldOf(definition);
  const pendingCount = countPendingPosition(definition, records.data ?? []);
  const canWrite = !readOnly && definition.isActive;
  const canDelete = !readOnly && isAdmin;
  const listFields = useMemo(() => definition.fields.filter((field) => field.showInList), [definition.fields]);

  const columns = useMemo(() => {
    const result: TableColumn<RecordDto>[] = listFields.map((field) => ({
      key: field.key,
      header: field.label,
      align: field.type === 'number' ? 'right' : 'left',
      cell: (row) =>
        field === positionField && isPendingPositionRecord(definition, row) ? (
          <span>
            <span className="inline-flex items-center gap-1 rounded border border-warn-500 bg-warn-50 px-1.5 text-xs text-warn-800">
              <TriangleAlert className="h-3 w-3" aria-hidden="true" />
              Chưa chọn chức vụ
            </span>
            {legacyText(definition, row.data) && <span className="block text-xs text-ink-600">Ghi cũ: {legacyText(definition, row.data)}</span>}
          </span>
        ) : (
          <FieldDisplay field={field} catalog={catalogFor(definition.catalogs, field)} value={row.data[field.key]} compact />
        ),
    }));
    if (canWrite || canDelete) {
      result.push({
        key: 'actions',
        header: 'Thao tác',
        nowrap: true,
        cell: (row) => (
          <span className="flex items-center gap-3">
            {canWrite && (
              <button type="button" aria-label={`Sửa bản ghi ${definition.name} #${row.id}`} className="inline-flex items-center gap-1 text-primary-700 hover:underline" onClick={() => setEditing(row)}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Sửa
              </button>
            )}
            {canDelete && (
              <button type="button" aria-label={`Xóa bản ghi ${definition.name} #${row.id}`} className="inline-flex items-center gap-1 text-danger-700 hover:underline" onClick={() => setDeleting(row)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Xóa
              </button>
            )}
          </span>
        ),
      });
    }
    return result;
  }, [listFields, definition, positionField, canWrite, canDelete]);

  const addButton = canWrite ? (
    <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setEditing('new')}>
      Thêm bản ghi
    </Button>
  ) : null;

  return (
    <div className="flex flex-col gap-3">
      {pendingCount > 0 && (
        <p role="status" className="flex items-start gap-2 rounded border border-warn-500 bg-warn-50 p-3 text-warn-800">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {pendingCount} dòng chưa chọn chức vụ.{readOnly ? '' : ' Bấm Sửa để chọn — '}rà soát tiêu chuẩn chưa tính được các dòng này.
        </p>
      )}
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        {!definition.isActive && !readOnly ? <p className="text-ink-600">Chức năng đang tắt, chỉ xem</p> : <span />}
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
        empty={<EmptyState title="Chưa có dữ liệu" action={addButton} />}
      />
      {editing && (
        <RecordFormModal employeeId={employeeId} definition={definition} record={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
      )}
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
