import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { createCatalog, createCatalogItem, renameCatalog, updateCatalogItem } from '../../../api/functionAdmin';
import { errorMessage } from '../../../api/errors';
import { FUNCTIONS_QUERY_KEY, type Catalog, type CatalogItem, type FunctionDefinition } from '../../../api/functions';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDeleteDialog } from '../../../components/ui/ConfirmDeleteDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { NumberInput } from '../../../components/ui/NumberInput';
import { Switch } from '../../../components/ui/Switch';
import { useToast } from '../../../components/ui/Toast';
import { cn } from '../../../utils/cn';
import { toSubmitError, type SubmitError } from '../formErrors';

type DeleteTarget = { kind: 'catalog'; catalog: Catalog } | { kind: 'item'; item: CatalogItem };

/** Hộp nhập tên danh mục (thêm/đổi tên). */
function CatalogNameModal({ catalog, functionId, onClose, onSaved }: { catalog?: Catalog; functionId: number; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(catalog?.name ?? '');
  const [error, setError] = useState<SubmitError | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!name.trim()) return setError({ message: 'Tên danh mục là bắt buộc', fields: { name: 'Tên danh mục là bắt buộc' }, status: 400, code: '' });
    setBusy(true);
    setError(null);
    try {
      if (catalog) await renameCatalog(catalog.id, name.trim());
      else await createCatalog(functionId, name.trim());
      onSaved();
    } catch (cause) {
      setError(toSubmitError(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={catalog ? 'Đổi tên danh mục' : 'Thêm danh mục'}
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" loading={busy} loadingText="Đang lưu…" onClick={() => void submit()}>Lưu</Button>
        </>
      }
    >
      <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <Input label="Tên danh mục" required maxLength={100} value={name} error={error ? (error.fields.name ?? error.message) : undefined} onChange={(event) => setName(event.target.value)} />
      </form>
    </Modal>
  );
}

/** Hộp thêm/sửa mục danh mục: mã bắt buộc, không đổi sau khi tạo. */
function ItemModal({ catalog, item, onClose, onSaved }: { catalog: Catalog; item?: CatalogItem; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState(item?.code ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [sortOrder, setSortOrder] = useState(item ? String(item.sortOrder) : '');
  const [error, setError] = useState<SubmitError | null>(null);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const missing: Record<string, string> = {};
    if (!item && !code.trim()) missing.code = 'Mã là bắt buộc';
    if (!name.trim()) missing.name = 'Tên là bắt buộc';
    setLocalErrors(missing);
    if (Object.keys(missing).length > 0) return;
    setBusy(true);
    setError(null);
    const order = sortOrder.trim() === '' ? undefined : Number(sortOrder);
    try {
      if (item) await updateCatalogItem(item.id, { name: name.trim(), sortOrder: order });
      else await createCatalogItem(catalog.id, { code: code.trim(), name: name.trim(), sortOrder: order });
      onSaved();
    } catch (cause) {
      setError(toSubmitError(cause));
    } finally {
      setBusy(false);
    }
  };
  const fieldError = (key: string) => localErrors[key] ?? error?.fields[key];
  const generalError = error && !error.fields.code && !error.fields.name && !error.fields.sortOrder ? error.message : null;

  return (
    <Modal
      title={item ? `Sửa mục ${item.name}` : `Thêm mục vào ${catalog.name}`}
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" loading={busy} loadingText="Đang lưu…" onClick={() => void submit()}>Lưu</Button>
        </>
      }
    >
      <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        {generalError && <p role="alert" className="text-danger-700">{generalError}</p>}
        <Input
          label="Mã"
          required
          maxLength={50}
          readOnly={Boolean(item)}
          className="font-mono"
          value={code}
          error={fieldError('code')}
          hint="Mã dùng khi nhập Excel, ví dụ DAIHOC. Không đổi được sau khi tạo."
          onChange={(event) => setCode(event.target.value)}
        />
        <Input label="Tên" required maxLength={200} value={name} error={fieldError('name')} onChange={(event) => setName(event.target.value)} />
        <NumberInput label="Thứ tự" integer value={sortOrder} error={fieldError('sortOrder')} onChange={setSortOrder} />
      </form>
    </Modal>
  );
}

/** Tab "Danh mục": danh sách danh mục của chức năng (trái) và mục của danh mục đang chọn (phải). */
export function CatalogsTab({ definition }: { definition: FunctionDefinition }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [catalogModal, setCatalogModal] = useState<Catalog | 'new' | null>(null);
  const [itemModal, setItemModal] = useState<CatalogItem | 'new' | null>(null);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);

  const selected = definition.catalogs.find((catalog) => catalog.id === selectedId) ?? definition.catalogs[0] ?? null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: FUNCTIONS_QUERY_KEY });

  const toggleActive = async (item: CatalogItem, isActive: boolean) => {
    try {
      await updateCatalogItem(item.id, { isActive });
      await refresh();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  };

  const addCatalog = <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setCatalogModal('new')}>Thêm danh mục</Button>;

  if (definition.catalogs.length === 0) {
    return (
      <>
        <EmptyState title="Chưa có danh mục. Tạo danh mục nếu cần trường kiểu Danh mục." action={addCatalog} />
        {catalogModal && (
          <CatalogNameModal functionId={definition.id} onClose={() => setCatalogModal(null)} onSaved={() => { setCatalogModal(null); toast.success('Đã thêm danh mục.'); void refresh(); }} />
        )}
      </>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
      <section aria-label="Danh mục của chức năng" className="flex flex-col gap-2">
        {addCatalog}
        <ul className="flex flex-col gap-1">
          {definition.catalogs.map((catalog) => (
            <li key={catalog.id} className={cn('flex items-center justify-between rounded border px-2 py-1', catalog.id === selected?.id ? 'border-primary-600 bg-primary-50' : 'border-line')}>
              <button type="button" className="flex-1 text-left font-medium" aria-current={catalog.id === selected?.id || undefined} onClick={() => setSelectedId(catalog.id)}>
                {catalog.name}
              </button>
              <Button size="sm" variant="ghost" aria-label={`Đổi tên danh mục ${catalog.name}`} onClick={() => setCatalogModal(catalog)}>Sửa</Button>
              <Button size="sm" variant="ghost" aria-label={`Xóa danh mục ${catalog.name}`} onClick={() => setDeleting({ kind: 'catalog', catalog })}>Xóa</Button>
            </li>
          ))}
        </ul>
      </section>
      {selected && (
        <section aria-label={`Mục của ${selected.name}`} className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{selected.name}</h2>
            <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setItemModal('new')}>Thêm mục</Button>
          </div>
          {selected.items.filter((item) => !item.deleted).length === 0 ? (
            <EmptyState title="Danh mục này chưa có mục nào" />
          ) : (
            <div className="overflow-x-auto rounded-md border border-line bg-surface shadow-sm">
              <table className="w-full border-collapse text-left">
                <caption className="sr-only">Mục của danh mục {selected.name}</caption>
                <thead className="bg-canvas text-sm text-ink-600">
                  <tr>
                    <th scope="col" className="px-3 py-2">Mã</th>
                    <th scope="col" className="px-3 py-2">Tên</th>
                    <th scope="col" className="px-3 py-2 text-right">Thứ tự</th>
                    <th scope="col" className="px-3 py-2">Hiển thị</th>
                    <th scope="col" className="px-3 py-2">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.items.filter((item) => !item.deleted).map((item) => (
                    <tr key={item.id} className="h-10 border-t border-line">
                      <td className="px-3 font-mono text-sm">{item.code}</td>
                      <td className="px-3">
                        {item.name}
                        {!item.isActive && <Badge className="ml-2">Đã ẩn</Badge>}
                      </td>
                      <td className="px-3 text-right tabular-nums">{item.sortOrder}</td>
                      <td className="px-3"><Switch hideLabel label={`Hiển thị ${item.name}`} checked={item.isActive} onChange={(value) => void toggleActive(item, value)} /></td>
                      <td className="px-3">
                        <span className="flex gap-2">
                          <Button size="sm" variant="ghost" aria-label={`Sửa mục ${item.name}`} onClick={() => setItemModal(item)}>Sửa</Button>
                          <Button size="sm" variant="ghost" aria-label={`Xóa mục ${item.name}`} onClick={() => setDeleting({ kind: 'item', item })}>Xóa</Button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {catalogModal && (
        <CatalogNameModal
          catalog={catalogModal === 'new' ? undefined : catalogModal}
          functionId={definition.id}
          onClose={() => setCatalogModal(null)}
          onSaved={() => { setCatalogModal(null); toast.success('Đã lưu danh mục.'); void refresh(); }}
        />
      )}
      {itemModal && selected && (
        <ItemModal catalog={selected} item={itemModal === 'new' ? undefined : itemModal} onClose={() => setItemModal(null)} onSaved={() => { setItemModal(null); toast.success('Đã lưu mục danh mục.'); void refresh(); }} />
      )}
      {deleting && (
        <ConfirmDeleteDialog
          target={deleting.kind === 'catalog' ? { entity: 'catalog', id: deleting.catalog.id } : { entity: 'catalogItem', id: deleting.item.id }}
          title={deleting.kind === 'catalog' ? `danh mục ${deleting.catalog.name}` : `mục ${deleting.item.name}`}
          onClose={() => setDeleting(null)}
          onDeleted={() => { setSelectedId(null); void refresh(); }}
        />
      )}
    </div>
  );
}
