import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { errorMessage } from '../../../api/errors';
import { updateGroupItem, useGroupItems, useInvalidateLookups, type LookupGroup } from '../../../api/lookupAdmin';
import { toOptions, useUnits, type CodeItem } from '../../../api/lookups';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Combobox } from '../../../components/ui/Combobox';
import { ConfirmDeleteDialog } from '../../../components/ui/ConfirmDeleteDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Switch } from '../../../components/ui/Switch';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { useToast } from '../../../components/ui/Toast';
import { UnitItemModal } from './UnitItemModal';

interface Props {
  group: Exclude<LookupGroup, { kind: 'lookup' }>;
  groupLabel: string;
}

/** Bảng Mã/Tên/Thứ tự/Hiển thị cho Đơn vị và Khoa/phòng (UI-SPEC 20.3 S1a: giữ hành vi 8.9). */
export function UnitDepartmentPanel({ group, groupLabel }: Props) {
  const toast = useToast();
  const invalidate = useInvalidateLookups();
  const units = useUnits();
  const [unitId, setUnitId] = useState<number | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [editing, setEditing] = useState<CodeItem | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CodeItem | null>(null);
  const items = useGroupItems(group, unitId);
  const unitOptions = useMemo(() => toOptions(units.data?.filter((u) => !u.deleted)), [units.data]);
  const unitName = (id: number) => units.data?.find((u) => u.id === id)?.name ?? '';

  const rows = (items.data ?? []).filter((item) => showHidden || item.isActive);
  const needsUnit = group.kind === 'department' && unitId === null;

  const toggleActive = async (item: CodeItem, isActive: boolean) => {
    try {
      await updateGroupItem(group, item.id, { isActive });
      await invalidate();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  };

  const columns: TableColumn<CodeItem>[] = [
    { key: 'code', header: 'Mã', cell: (row) => <span className="font-mono text-sm">{row.code}</span> },
    {
      key: 'name',
      header: 'Tên',
      cell: (row) => (
        <>
          {row.name}
          {!row.isActive && <Badge className="ml-2">Đã ẩn</Badge>}
        </>
      ),
    },
    ...(group.kind === 'department' ? [{ key: 'unit', header: 'Đơn vị', cell: () => unitName(unitId as number) } satisfies TableColumn<CodeItem>] : []),
    { key: 'order', header: 'Thứ tự', align: 'right', cell: (row) => row.sortOrder },
    {
      key: 'active',
      header: 'Hiển thị',
      cell: (row) => (
        <Switch
          hideLabel
          label={`Hiển thị ${row.name}`}
          checked={row.isActive}
          onChange={(value) => void toggleActive(row, value)}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      cell: (row) => (
        <span className="flex gap-2">
          <Button size="sm" variant="ghost" aria-label={`Sửa ${row.name}`} onClick={() => setEditing(row)}>Sửa</Button>
          <Button size="sm" variant="ghost" aria-label={`Xóa ${row.name}`} onClick={() => setDeleting(row)}>Xóa</Button>
        </span>
      ),
    },
  ];

  const addButton = (
    <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} disabled={needsUnit} onClick={() => setEditing('new')}>Thêm</Button>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <span />
        <div className="flex flex-wrap items-end gap-3">
          {group.kind === 'department' && (
            <Combobox label="Đơn vị" className="w-64" options={unitOptions} value={unitId} onChange={(value) => setUnitId(value === null ? null : Number(value))} placeholder="Chọn đơn vị" />
          )}
          <Checkbox label="Hiện mục đã ẩn" checked={showHidden} onChange={setShowHidden} />
          {addButton}
        </div>
      </div>
      {needsUnit ? (
        <EmptyState title="Chọn đơn vị để xem khoa/phòng" />
      ) : (
        <Table
          caption={`Danh sách ${groupLabel}`}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          loading={items.isPending}
          error={items.isError ? items.error : undefined}
          onRetry={() => void items.refetch()}
          empty={<EmptyState title="Nhóm này chưa có mục nào" action={addButton} />}
        />
      )}
      {editing && (
        <UnitItemModal
          key={editing === 'new' ? 'new' : editing.id}
          group={group}
          groupLabel={groupLabel}
          item={editing === 'new' ? undefined : editing}
          unitOptions={unitOptions}
          defaultUnitId={unitId}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast.success('Đã lưu.');
            void invalidate();
          }}
        />
      )}
      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: group.kind, id: deleting.id }}
          title={`${groupLabel}: ${deleting.name}`}
          onClose={() => setDeleting(null)}
          onDeleted={() => void invalidate()}
        />
      )}
    </div>
  );
}
