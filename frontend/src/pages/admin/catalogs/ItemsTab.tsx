import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { linkButtonClass } from '../../employees/List';
import { Pencil, Plus } from 'lucide-react';
import { updateCatalogItem, useCatalog, useCatalogItems, useInvalidateCatalogs, type CatalogField, type LookupCatalog } from '../../../api/catalogs';
import { ApiError, isApiError } from '../../../api/client';
import { errorMessage } from '../../../api/errors';
import type { LookupItem } from '../../../api/lookups';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Checkbox';
import { ConfirmDeleteDialog } from '../../../components/ui/ConfirmDeleteDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { IconButton } from '../../../components/ui/IconButton';
import { Input } from '../../../components/ui/Input';
import { Pagination } from '../../../components/ui/Pagination';
import { RankBadge } from '../../../components/ui/RankBadge';
import { Switch } from '../../../components/ui/Switch';
import { Table, type TableColumn, type TableSort } from '../../../components/ui/Table';
import { useToast } from '../../../components/ui/Toast';
import { VersionConflictDialog } from '../../../components/ui/VersionConflictDialog';
import { FieldDisplay } from '../../../features/dynamic/FieldDisplay';
import type { InputField } from '../../../features/dynamic/buildZod';
import { formatAttr } from '../../../features/dynamic/useDependentOptions';
import { useDebouncedValue } from '../../../utils/useDebouncedValue';
import { ActionMenu } from './ActionMenu';
import { ItemModal } from './ItemModal';
import { UsageDialog, usageListOf } from './UsageDialog';

const PAGE_SIZE = 50;

/** Số cột động tối đa theo độ rộng (UI-SPEC 20.5): ≥1280 → 4, ≥1024 → 2, nhỏ hơn → 1. Không có `matchMedia` (jsdom) → 4. */
function maxDynamicColumns(): number {
  if (typeof window.matchMedia !== 'function') return 4;
  if (window.matchMedia('(min-width: 1280px)').matches) return 4;
  return window.matchMedia('(min-width: 1024px)').matches ? 2 : 1;
}
function useMaxDynamicColumns(): number {
  const [max, setMax] = useState(maxDynamicColumns);
  useEffect(() => {
    const update = () => setMax(maxDynamicColumns());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return max;
}

/** Giá trị so sánh khi sắp xếp một cột (số so theo số, còn lại theo chữ tiếng Việt). */
function sortValue(row: LookupItem, key: string): string | number {
  switch (key) {
    case 'code': return row.code;
    case 'name': return row.name;
    case 'order': return row.sortOrder;
    case 'rank': return row.rankLevel ?? -1;
    case 'active': return row.isActive ? 1 : 0;
    default: {
      const fieldKey = key.replace(/^f:/, '');
      const raw = row.refs?.[fieldKey]?.display ?? row.attrs?.[fieldKey] ?? row.data?.[fieldKey];
      if (typeof raw === 'number') return raw;
      return formatAttr(raw) ?? '';
    }
  }
}
const compare = (a: string | number, b: string | number): number =>
  typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'vi', { numeric: true });

interface Props {
  catalog: LookupCatalog;
}

/** Tab "Biểu ghi" (UI-SPEC 20.5): bảng cột động, tìm không dấu ở server, ẩn/hiện, sửa trong Drawer, xóa 2 bước (409 → nơi dùng). */
export function ItemsTab({ catalog }: Props) {
  const toast = useToast();
  const invalidate = useInvalidateCatalogs();
  const detail = useCatalog(catalog.id);
  const maxDynamic = useMaxDynamicColumns();
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim(), 300);
  const [showHidden, setShowHidden] = useState(false);
  const [sort, setSort] = useState<TableSort | null>(null);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<LookupItem | 'new' | null>(null);
  const [deleting, setDeleting] = useState<LookupItem | null>(null);
  const [blocked, setBlocked] = useState<{ item: LookupItem; error: ApiError } | null>(null);
  const [conflict, setConflict] = useState(false);
  const items = useCatalogItems(catalog.code, { q: q === '' ? undefined : q });

  const isPosition = catalog.code === 'POSITION';
  const listFields: CatalogField[] = useMemo(() => (detail.data?.fields ?? []).filter((field) => field.showInList).slice(0, maxDynamic), [detail.data, maxDynamic]);
  const all = useMemo(() => items.data ?? [], [items.data]);
  const rows = useMemo(() => {
    const visible = all.filter((item) => showHidden || item.isActive);
    if (!sort) return visible;
    const direction = sort.direction === 'asc' ? 1 : -1;
    return [...visible].sort((a, b) => direction * compare(sortValue(a, sort.key), sortValue(b, sort.key)));
  }, [all, showHidden, sort]);
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const unranked = isPosition ? all.filter((item) => !item.isSystem && typeof item.rankLevel !== 'number').length : 0;

  useEffect(() => setPage(1), [q, showHidden, sort, catalog.code]);

  const onSort = (key: string) =>
    setSort((previous) => (previous?.key !== key ? { key, direction: 'asc' } : previous.direction === 'asc' ? { key, direction: 'desc' } : null));

  const setActive = async (item: LookupItem, isActive: boolean) => {
    try {
      // Chỉ đổi 1 thuộc tính: KHÔNG gửi `data` để không ghi đè giá trị trường.
      await updateCatalogItem(catalog.code, item.id, { isActive, version: item.version });
      await invalidate();
      toast.success(isActive ? 'Đã hiện biểu ghi' : 'Đã ẩn');
    } catch (cause) {
      if (isApiError(cause) && cause.status === 409 && cause.code === 'VERSION_CONFLICT') setConflict(true);
      else toast.error(errorMessage(cause));
    }
  };

  const columns: TableColumn<LookupItem>[] = [
    { key: 'code', header: 'Mã', sortKey: 'code', cell: (row) => <span className="font-mono text-sm">{row.code}</span> },
    {
      key: 'name',
      header: 'Tên',
      sortKey: 'name',
      cell: (row) => (
        <>
          {row.name}
          {!row.isActive && <Badge className="ml-2">Đã ẩn</Badge>}
          {row.isSystem && <Badge className="ml-2">Mục hệ thống</Badge>}
        </>
      ),
    },
    ...listFields.map(
      (field): TableColumn<LookupItem> => ({
        key: `f:${field.key}`,
        header: field.label,
        sortKey: `f:${field.key}`,
        align: field.type === 'number' ? 'right' : 'left',
        cell: (row) => <FieldDisplay field={field as InputField} value={row.data?.[field.key]} refs={row.refs} attrs={row.attrs} compact />,
      }),
    ),
    ...(isPosition ? [{ key: 'rank', header: 'Cấp bậc', sortKey: 'rank', cell: (row) => <RankBadge rankLevel={row.rankLevel} system={row.isSystem} /> } satisfies TableColumn<LookupItem>] : []),
    { key: 'order', header: 'Thứ tự', sortKey: 'order', align: 'right', cell: (row) => row.sortOrder },
    {
      key: 'active',
      header: 'Hiển thị',
      sortKey: 'active',
      cell: (row) => (
        <Switch
          hideLabel
          label={`Hiển thị ${row.name}`}
          checked={row.isActive}
          disabled={row.isSystem}
          title={row.isSystem ? 'Mục hệ thống, không ẩn được' : undefined}
          onChange={(value) => void setActive(row, value)}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      cell: (row) => (
        <span className="flex items-center gap-1">
          <IconButton label={`Sửa ${row.name}`} icon={<Pencil className="h-4 w-4" aria-hidden="true" />} onClick={() => setEditing(row)} />
          <ActionMenu
            label={`Thao tác khác cho ${row.name}`}
            items={[
              { key: 'toggle', label: row.isActive ? 'Ẩn' : 'Hiện lại', disabled: row.isSystem && row.isActive, title: 'Mục hệ thống', onSelect: () => void setActive(row, !row.isActive) },
              { key: 'delete', label: 'Xóa', tone: 'danger', disabled: row.isSystem, title: 'Mục hệ thống, không xóa được', onSelect: () => setDeleting(row) },
            ]}
          />
        </span>
      ),
    },
  ];

  const addButton = (
    <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} disabled={!detail.data} onClick={() => setEditing('new')}>Thêm biểu ghi</Button>
  );
  const searching = q !== '';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <Input label="Tìm biểu ghi" type="search" className="w-72" placeholder="Tìm mã, tên, giá trị…" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Checkbox label="Hiện biểu ghi đã ẩn" checked={showHidden} onChange={setShowHidden} />
          <p aria-live="polite" className="pb-2 text-sm text-ink-600">{items.isSuccess ? `${rows.length} biểu ghi` : ''}</p>
        </div>
        {addButton}
      </div>
      {isPosition && <p className="text-sm text-ink-600">Cấp 1 là thấp nhất.{unranked > 0 ? ` ${unranked} chức vụ chưa có cấp bậc.` : ''}</p>}
      <Table
        caption={`Danh sách ${catalog.name}`}
        columns={columns}
        rows={pageRows}
        rowKey={(row) => row.id}
        loading={items.isPending || detail.isPending}
        error={items.isError ? items.error : detail.isError ? detail.error : undefined}
        onRetry={() => void (items.isError ? items.refetch() : detail.refetch())}
        sort={sort}
        onSort={onSort}
        stickyFirstColumn
        footer={rows.length > PAGE_SIZE ? <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} pageSizes={[PAGE_SIZE]} onChange={(next) => setPage(next)} /> : undefined}
        empty={
          searching ? (
            <EmptyState title="Không tìm thấy biểu ghi khớp" action={<Button onClick={() => setSearch('')}>Xóa tìm kiếm</Button>} />
          ) : (
            <EmptyState
              title="Danh mục này chưa có biểu ghi nào"
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {addButton}
                  <Link to={`/admin/catalogs?c=${encodeURIComponent(catalog.code)}&tab=import`} className={linkButtonClass()}>Nhập từ Excel</Link>
                </div>
              }
            />
          )
        }
      />
      {editing && detail.data && (
        <ItemModal
          key={editing === 'new' ? 'new' : editing.id}
          catalog={detail.data}
          item={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(_saved, created) => {
            setEditing(null);
            toast.success(created ? 'Đã thêm biểu ghi' : 'Đã lưu');
            void invalidate();
          }}
        />
      )}
      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: 'lookup', id: deleting.id, lookupType: catalog.code }}
          title={`biểu ghi "${deleting.code}"`}
          onClose={() => setDeleting(null)}
          onDeleted={() => void invalidate()}
          onBlocked={(error) => {
            setBlocked({ item: deleting, error });
            setDeleting(null);
          }}
        />
      )}
      {blocked && (
        <UsageDialog
          title={`Không thể xóa biểu ghi "${blocked.item.code}"`}
          list={usageListOf(blocked.error)}
          onHide={
            blocked.item.isActive && !blocked.item.isSystem
              ? async () => {
                  await updateCatalogItem(catalog.code, blocked.item.id, { isActive: false, version: blocked.item.version });
                  await invalidate();
                  toast.success(`Đã ẩn "${blocked.item.name}". Nơi đang dùng sẽ ghi (đã ẩn).`);
                }
              : undefined
          }
          alreadyHidden={!blocked.item.isActive}
          onClose={() => setBlocked(null)}
        />
      )}
      {conflict && (
        <VersionConflictDialog
          subject="biểu ghi"
          onReload={() => {
            setConflict(false);
            void invalidate();
          }}
          onKeep={() => setConflict(false)}
        />
      )}
    </div>
  );
}
