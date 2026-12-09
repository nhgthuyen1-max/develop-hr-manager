import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  reorderCatalogFields, updateCatalogField, useCatalog, useInvalidateCatalogs, type CatalogDetail, type CatalogField, type LookupCatalog,
} from '../../../api/catalogs';
import type { ApiError } from '../../../api/client';
import { errorMessage } from '../../../api/errors';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { ConfirmDeleteDialog } from '../../../components/ui/ConfirmDeleteDialog';
import { EmptyState, ErrorState } from '../../../components/ui/EmptyState';
import { IconButton } from '../../../components/ui/IconButton';
import { Switch } from '../../../components/ui/Switch';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { useToast } from '../../../components/ui/Toast';
import { CATALOG_FIELD_TYPE_LABEL, CatalogFieldModal } from './CatalogFieldModal';
import { BUILT_IN_DISPLAY, useCatalogByCode } from './FieldOptionEditors';
import { UsageDialog, usageListOf } from './UsageDialog';

export const MAX_FIELDS = 20;

const labelOf = (fields: CatalogField[], key: string | undefined): string => BUILT_IN_DISPLAY.find((entry) => entry.value === key)?.label ?? fields.find((f) => f.key === key)?.label ?? key ?? '';

/** Cột "Chi tiết" (UI-SPEC 20.6.1): tóm tắt cấu hình theo kiểu. */
function FieldDetail({ field, owner }: { field: CatalogField; owner: CatalogDetail }) {
  const { options } = field;
  const target = useCatalogByCode(field.type === 'lookup' ? options.lookupType : undefined);
  const source = owner.fields.find((candidate) => candidate.key === options.sourceFieldKey);
  const attrCatalog = useCatalogByCode(field.type === 'lookup_attr' ? source?.options.lookupType : undefined);
  switch (field.type) {
    case 'lookup': {
      const parts = [`→ ${target.catalog?.name ?? options.lookupType ?? '—'}`];
      if (options.displayFieldKey) parts.push(`hiển thị ${labelOf(target.fields, options.displayFieldKey)}`);
      if (options.filter) parts.push(`lọc theo ${owner.fields.find((f) => f.key === options.filter?.sourceFieldKey)?.label ?? options.filter.sourceFieldKey}`);
      return <span>{parts.join(' · ')}</span>;
    }
    case 'lookup_attr':
      return <span>Lấy {labelOf(attrCatalog.fields, options.targetFieldKey)} từ {source?.label ?? options.sourceFieldKey}</span>;
    case 'number': {
      const range = options.min !== undefined && options.max !== undefined ? `${options.min}–${options.max}` : options.min !== undefined ? `≥ ${options.min}` : options.max !== undefined ? `≤ ${options.max}` : '';
      return <span>{[options.integer ? 'nguyên' : '', range].filter(Boolean).join(', ') || '—'}</span>;
    }
    case 'text':
      return <span>{[options.multiline ? 'nhiều dòng' : '', options.maxLength !== undefined ? `≤ ${options.maxLength} ký tự` : ''].filter(Boolean).join(', ') || '—'}</span>;
    default:
      return <span>—</span>;
  }
}

/** Tab "Trường thông tin" của danh mục (UI-SPEC 20.6.1): thêm/sửa/xóa, sắp xếp bằng nút ↑/↓, công tắc "Hiện ở bảng". */
export function FieldsTab({ catalog }: { catalog: LookupCatalog }) {
  const toast = useToast();
  const invalidate = useInvalidateCatalogs();
  const detail = useCatalog(catalog.id);
  const [editing, setEditing] = useState<CatalogField | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CatalogField | null>(null);
  const [blocked, setBlocked] = useState<{ field: CatalogField; error: ApiError } | null>(null);
  const [announce, setAnnounce] = useState('');
  const [busyMove, setBusyMove] = useState(false);
  const [refocus, setRefocus] = useState<string | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);

  const fields = detail.data?.fields ?? [];
  const atLimit = fields.length >= MAX_FIELDS;

  useEffect(() => {
    if (refocus === null) return;
    const wanted = tableRef.current?.querySelector<HTMLButtonElement>(`[data-move="${refocus}"]:not([disabled])`);
    const fallback = tableRef.current?.querySelector<HTMLButtonElement>(`[data-move="${refocus.replace(/:(up|down)$/, (_m, dir: string) => (dir === 'up' ? ':down' : ':up'))}"]:not([disabled])`);
    (wanted ?? fallback)?.focus();
    setRefocus(null);
  }, [refocus, detail.data]);

  const move = async (field: CatalogField, direction: 'up' | 'down') => {
    const index = fields.findIndex((candidate) => candidate.id === field.id);
    const swap = direction === 'up' ? index - 1 : index + 1;
    if (swap < 0 || swap >= fields.length) return;
    const ids = fields.map((candidate) => candidate.id);
    [ids[index], ids[swap]] = [ids[swap], ids[index]];
    setBusyMove(true);
    try {
      await reorderCatalogFields(catalog.id, ids);
      await invalidate();
      setAnnounce(`Đã chuyển ${field.label} ${direction === 'up' ? 'lên' : 'xuống'} vị trí ${swap + 1}`);
      setRefocus(`${field.id}:${direction}`);
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusyMove(false);
    }
  };

  const toggleList = async (field: CatalogField, showInList: boolean) => {
    try {
      await updateCatalogField(field.id, { showInList });
      await invalidate();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  };

  const columns: TableColumn<CatalogField>[] = [
    {
      key: 'order',
      header: 'Thứ tự',
      cell: (row) => {
        const index = fields.findIndex((candidate) => candidate.id === row.id);
        return (
          <span className="flex items-center gap-1">
            <IconButton size="sm" label="Chuyển lên" data-move={`${row.id}:up`} icon={<ArrowUp className="h-4 w-4" />} disabled={index === 0 || busyMove} onClick={() => void move(row, 'up')} />
            <IconButton size="sm" label="Chuyển xuống" data-move={`${row.id}:down`} icon={<ArrowDown className="h-4 w-4" />} disabled={index === fields.length - 1 || busyMove} onClick={() => void move(row, 'down')} />
            <span className="tabular-nums">{index + 1}</span>
          </span>
        );
      },
    },
    { key: 'label', header: 'Nhãn', cell: (row) => row.label },
    { key: 'key', header: 'Khóa (key)', cell: (row) => <code className="font-mono text-sm">{row.key}</code> },
    { key: 'type', header: 'Kiểu', cell: (row) => CATALOG_FIELD_TYPE_LABEL[row.type] },
    { key: 'detail', header: 'Chi tiết', cell: (row) => (detail.data ? <FieldDetail field={row} owner={detail.data} /> : null) },
    { key: 'show', header: 'Hiện ở bảng', cell: (row) => <Switch hideLabel label={`Hiện ${row.label} ở bảng`} checked={row.showInList} onChange={(value) => void toggleList(row, value)} /> },
    {
      key: 'actions',
      header: 'Thao tác',
      cell: (row) => (
        <span className="flex items-center gap-1">
          <IconButton label={`Sửa trường ${row.label}`} icon={<Pencil className="h-4 w-4" aria-hidden="true" />} onClick={() => setEditing(row)} />
          <IconButton tone="danger" label={`Xóa trường ${row.label}`} icon={<Trash2 className="h-4 w-4" aria-hidden="true" />} onClick={() => setDeleting(row)} />
        </span>
      ),
    },
  ];

  const addButton = (
    <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} aria-disabled={atLimit || undefined} aria-describedby={atLimit ? 'field-limit' : undefined} onClick={() => !atLimit && setEditing('new')}>
      Thêm trường
    </Button>
  );

  if (detail.isError) return <ErrorState title="Không tải được trường thông tin" error={detail.error} onRetry={() => void detail.refetch()} />;
  return (
    <div className="flex flex-col gap-3">
      {catalog.isSystem && <Callout tone="info">Mã và Tên là hai cột có sẵn. Trường thêm ở đây chỉ lưu trong danh mục, không thêm cột vào hồ sơ nhân sự.</Callout>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          Trường thông tin của "{catalog.name}" <span className="font-normal text-ink-600">· {fields.length}/{MAX_FIELDS} trường</span>
        </h3>
        <div className="flex items-center gap-2">
          {atLimit && <span id="field-limit" className="text-sm text-ink-600">Đã đạt tối đa {MAX_FIELDS} trường.</span>}
          {addButton}
        </div>
      </div>
      <p role="status" className="sr-only">{announce}</p>
      <div ref={tableRef}>
        <Table
          caption="Trường thông tin của danh mục"
          columns={columns}
          rows={fields}
          rowKey={(row) => row.id}
          loading={detail.isPending}
          skeletonRows={3}
          empty={<EmptyState title="Danh mục chưa có trường thông tin" description="Mã và Tên luôn có sẵn." action={addButton} />}
        />
      </div>
      {editing && detail.data && (
        <CatalogFieldModal
          key={editing === 'new' ? 'new' : editing.id}
          catalog={detail.data}
          field={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(_saved, created) => {
            setEditing(null);
            toast.success(created ? 'Đã thêm trường' : 'Đã lưu trường');
            void invalidate();
          }}
        />
      )}
      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: 'lookupField', id: deleting.id }}
          title={`trường "${deleting.label}"`}
          onClose={() => setDeleting(null)}
          onDeleted={() => void invalidate()}
          onBlocked={(error) => {
            setBlocked({ field: deleting, error });
            setDeleting(null);
          }}
        />
      )}
      {blocked && <UsageDialog title={`Không thể xóa trường "${blocked.field.label}"`} list={usageListOf(blocked.error)} onClose={() => setBlocked(null)} />}
    </div>
  );
}
