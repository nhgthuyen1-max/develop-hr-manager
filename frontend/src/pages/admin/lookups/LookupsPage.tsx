import { useMemo, useState } from 'react';
import { Lock, Plus } from 'lucide-react';
import { useToast } from '../../../components/ui/Toast';
import { errorMessage } from '../../../api/errors';
import { groupKey, updateGroupItem, useGroupItems, useInvalidateLookups, useLookupTypes, type LookupGroup } from '../../../api/lookupAdmin';
import { toOptions, useUnits, type CodeItem } from '../../../api/lookups';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Combobox } from '../../../components/ui/Combobox';
import { RankBadge } from '../../../components/ui/RankBadge';
import { ConfirmDeleteDialog } from '../../../components/ui/ConfirmDeleteDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Switch } from '../../../components/ui/Switch';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { cn } from '../../../utils/cn';
import { ItemModal } from './ItemModal';

const FIXED_GROUPS: Array<{ group: LookupGroup; label: string }> = [
  { group: { kind: 'unit' }, label: 'Đơn vị' },
  { group: { kind: 'department' }, label: 'Khoa/phòng' },
];

/** `/admin/lookups`: nhóm bên trái, bảng CRUD bên phải. */
export function LookupsPage() {
  const toast = useToast();
  const invalidate = useInvalidateLookups();
  const types = useLookupTypes();
  const units = useUnits();
  const [group, setGroup] = useState<LookupGroup>({ kind: 'unit' });
  const [unitId, setUnitId] = useState<number | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [editing, setEditing] = useState<CodeItem | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CodeItem | null>(null);

  const groups = useMemo(
    () => [...FIXED_GROUPS, ...(types.data ?? []).map((t) => ({ group: { kind: 'lookup', type: t.type } as LookupGroup, label: t.label }))],
    [types.data],
  );
  const groupLabel = groups.find((g) => groupKey(g.group) === groupKey(group))?.label ?? '';
  const items = useGroupItems(group, unitId);
  const unitOptions = useMemo(() => toOptions(units.data?.filter((u) => !u.deleted)), [units.data]);
  const unitName = (id: number) => units.data?.find((u) => u.id === id)?.name ?? '';

  const rows = (items.data ?? []).filter((item) => showHidden || item.isActive);
  const needsUnit = group.kind === 'department' && unitId === null;
  const isPosition = group.kind === 'lookup' && group.type === 'POSITION';
  const unranked = isPosition ? (items.data ?? []).filter((item) => !item.isSystem && typeof item.rankLevel !== 'number').length : 0;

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
          {!row.isActive && <span className="ml-2 rounded bg-line px-1.5 text-xs text-ink-600">Đã ẩn</span>}
          {row.isSystem && (
            <span className="ml-2 inline-flex items-center gap-1 rounded border border-line px-1.5 text-xs text-ink-600">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Mục hệ thống
            </span>
          )}
        </>
      ),
    },
    ...(isPosition
      ? [
          {
            key: 'rank',
            header: 'Cấp bậc',
            cell: (row) => <RankBadge rankLevel={row.rankLevel} system={row.isSystem} />,
          } satisfies TableColumn<CodeItem>,
        ]
      : []),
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
          disabled={row.isSystem}
          title={row.isSystem ? 'Mục hệ thống, không ẩn được' : undefined}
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
          {row.isSystem ? (
            <Button size="sm" variant="ghost" disabled title="Mục hệ thống, không xóa được" aria-label={`Xóa ${row.name} — mục hệ thống không xóa được`}>Xóa</Button>
          ) : (
            <Button size="sm" variant="ghost" aria-label={`Xóa ${row.name}`} onClick={() => setDeleting(row)}>Xóa</Button>
          )}
        </span>
      ),
    },
  ];

  const addButton = (
    <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} disabled={needsUnit} onClick={() => setEditing('new')}>Thêm</Button>
  );

  return (
    <div>
      <PageHeader title="Danh mục chung" breadcrumb={[{ label: 'Quản trị' }, { label: 'Danh mục' }]} />
      <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Nhóm danh mục" className="flex flex-col gap-1">
          {groups.map((entry, index) => {
            const selected = groupKey(entry.group) === groupKey(group);
            return (
              <div key={groupKey(entry.group)}>
                {index === FIXED_GROUPS.length && <p className="mb-1 mt-2 text-xs font-semibold uppercase text-ink-500">Danh mục khác</p>}
                <button
                  type="button"
                  aria-current={selected || undefined}
                  className={cn('w-full rounded px-3 py-1.5 text-left', selected ? 'bg-primary-50 font-semibold text-primary-700' : 'hover:bg-canvas')}
                  onClick={() => setGroup(entry.group)}
                >
                  {entry.label}
                </button>
              </div>
            );
          })}
          {types.isError && <p role="alert" className="text-sm text-danger-700">Không tải được danh sách nhóm.</p>}
        </nav>
        <section aria-label={groupLabel} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-lg font-semibold">{groupLabel}</h2>
            <div className="flex flex-wrap items-end gap-3">
              {group.kind === 'department' && (
                <Combobox label="Đơn vị" className="w-64" options={unitOptions} value={unitId} onChange={(value) => setUnitId(value === null ? null : Number(value))} placeholder="Chọn đơn vị" />
              )}
              <Checkbox label="Hiện mục đã ẩn" checked={showHidden} onChange={setShowHidden} />
              {addButton}
            </div>
          </div>
          {isPosition && (
            <p className="text-sm text-ink-600">
              Cấp 1 là thấp nhất.{unranked > 0 ? ` ${unranked} chức vụ chưa có cấp bậc.` : ''}
            </p>
          )}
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
        </section>
      </div>
      {editing && (
        <ItemModal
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
          target={
            group.kind === 'lookup' ? { entity: 'lookup', id: deleting.id, lookupType: group.type } : { entity: group.kind, id: deleting.id }
          }
          title={`${groupLabel}: ${deleting.name}`}
          onClose={() => setDeleting(null)}
          onDeleted={() => void invalidate()}
        />
      )}
    </div>
  );
}
