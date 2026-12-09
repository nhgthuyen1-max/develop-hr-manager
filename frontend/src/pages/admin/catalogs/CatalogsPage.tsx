import { useEffect, useId, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, Lock, Plus } from 'lucide-react';
import {
  fetchCatalogUsages, updateCatalog, useCatalogs, useInvalidateCatalogs, type LookupCatalog, type UsageList,
} from '../../../api/catalogs';
import { ApiError, isApiError } from '../../../api/client';
import { errorMessage } from '../../../api/errors';
import { useIsAdmin } from '../../../auth/AuthProvider';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Card, CardBody } from '../../../components/ui/Card';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Combobox, type ComboboxOption } from '../../../components/ui/Combobox';
import { ConfirmDeleteDialog } from '../../../components/ui/ConfirmDeleteDialog';
import { EmptyState, ErrorState, Skeleton, SkeletonCard } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { panelId, tabId, Tabs, type TabItem } from '../../../components/ui/Tabs';
import { useToast } from '../../../components/ui/Toast';
import { VersionConflictDialog } from '../../../components/ui/VersionConflictDialog';
import { cn } from '../../../utils/cn';
import { normalizeText } from '../../../utils/normalize';
import { ActionMenu } from './ActionMenu';
import { CatalogModal } from './CatalogModal';
import { FieldsTab } from './FieldsTab';
import { ImportTab } from './ImportTab';
import { ItemsTab } from './ItemsTab';
import { UnitDepartmentPanel } from './UnitDepartmentPanel';
import { UsageDialog, usageListOf } from './UsageDialog';

const UNIT_KEY = '@unit';
const DEPARTMENT_KEY = '@department';
const FIXED = [
  { key: UNIT_KEY, label: 'Đơn vị', group: { kind: 'unit' } as const },
  { key: DEPARTMENT_KEY, label: 'Khoa/phòng', group: { kind: 'department' } as const },
];
const isFixedKey = (key: string | null): boolean => key === UNIT_KEY || key === DEPARTMENT_KEY;
const TAB_PREFIX = 'catalog';

/** Điểm gãy 1024px: dưới đó cột trái thành Combobox "Chọn danh mục" (UI-SPEC 20.3). */
function useIsNarrow(): boolean {
  const query = '(max-width: 1023px)';
  const read = () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  const [narrow, setNarrow] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia(query);
    const update = () => setNarrow(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return narrow;
}

const originLabel = (catalog: LookupCatalog): string | null => (catalog.originFunction ? `từ chức năng ${catalog.originFunction.name}` : null);

interface ListProps {
  catalogs: LookupCatalog[];
  selected: string | null;
  onSelect: (key: string) => void;
}

function CatalogButton({ catalog, selected, onSelect }: { catalog: LookupCatalog; selected: boolean; onSelect: () => void }) {
  const origin = originLabel(catalog);
  return (
    <li>
      <button
        type="button"
        aria-current={selected || undefined}
        title={`${catalog.name} (${catalog.code})`}
        onClick={onSelect}
        className={cn('flex w-full items-center gap-2 rounded px-3 py-1.5 text-left', selected ? 'bg-primary-50 text-primary-700' : 'hover:bg-canvas', catalog.isActive ? '' : 'text-ink-600')}
      >
        {catalog.isSystem && (
          <>
            <Lock className="h-3.5 w-3.5 shrink-0 text-ink-500" aria-hidden="true" />
            <span className="sr-only">(danh mục hệ thống)</span>
          </>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{catalog.name}</span>
          {origin && <span className="block truncate text-xs text-ink-600">{origin}</span>}
        </span>
        {!catalog.isActive && <Badge size="sm">Đã ẩn</Badge>}
        <Badge size="sm" title="Số biểu ghi">{catalog.itemCount}</Badge>
      </button>
    </li>
  );
}

function Group({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mb-3">
      <h3 id={id} className="px-3 pb-1 text-xs font-semibold text-ink-600">{title}</h3>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  );
}

/** Cột trái: ô tìm, công tắc danh mục ẩn và 3 nhóm (UI-SPEC 20.3). */
function CatalogList({ catalogs, selected, onSelect, search, onSearch, showHidden, onShowHidden, loading, error, onRetry }: ListProps & {
  search: string;
  onSearch: (value: string) => void;
  showHidden: boolean;
  onShowHidden: (value: boolean) => void;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  const baseId = useId();
  const needle = normalizeText(search);
  const matches = (text: string) => needle === '' || normalizeText(text).includes(needle);
  const visible = catalogs.filter((c) => (showHidden || c.isActive || c.code === selected) && matches(`${c.name} ${c.code}`));
  const fixed = FIXED.filter((entry) => matches(entry.label));
  const system = visible.filter((c) => c.isSystem);
  const custom = visible.filter((c) => !c.isSystem).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi'));
  const customTotal = catalogs.filter((c) => !c.isSystem).length;

  if (loading) {
    return (
      <div role="status" aria-busy="true" className="space-y-2 p-3">
        <span className="sr-only">Đang tải danh mục…</span>
        {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-7 w-full" />)}
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="p-3 text-danger-700">
        <p>Không tải được</p>
        <Button size="sm" className="mt-2" onClick={onRetry}>Thử lại</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 p-3">
      <Input label="Tìm danh mục" type="search" placeholder="Tìm danh mục…" value={search} onChange={(event) => onSearch(event.target.value)} />
      <Checkbox label="Hiện danh mục đã ẩn" checked={showHidden} onChange={onShowHidden} />
      {fixed.length === 0 && system.length === 0 && custom.length === 0 && (
        <p className="text-sm text-ink-600">
          Không có danh mục khớp "{search}".{' '}
          <button type="button" className="text-primary-700 underline" onClick={() => onSearch('')}>Xóa tìm kiếm</button>
        </p>
      )}
      {fixed.length > 0 && (
        <Group id={`${baseId}-fixed`} title="ĐƠN VỊ, KHOA/PHÒNG">
          {fixed.map((entry) => (
            <li key={entry.key}>
              <button
                type="button"
                aria-current={selected === entry.key || undefined}
                onClick={() => onSelect(entry.key)}
                className={cn('w-full rounded px-3 py-1.5 text-left font-medium', selected === entry.key ? 'bg-primary-50 text-primary-700' : 'hover:bg-canvas')}
              >
                {entry.label}
              </button>
            </li>
          ))}
        </Group>
      )}
      {system.length > 0 && (
        <Group id={`${baseId}-system`} title="DANH MỤC HỆ THỐNG">
          {system.map((c) => <CatalogButton key={c.id} catalog={c} selected={selected === c.code} onSelect={() => onSelect(c.code)} />)}
        </Group>
      )}
      {(custom.length > 0 || (customTotal === 0 && needle === '')) && (
        <Group id={`${baseId}-custom`} title="DANH MỤC TÙY BIẾN">
          {custom.map((c) => <CatalogButton key={c.id} catalog={c} selected={selected === c.code} onSelect={() => onSelect(c.code)} />)}
          {customTotal === 0 && <li className="px-3 text-sm text-ink-600">Chưa có danh mục tùy biến. Bấm Tạo danh mục để bắt đầu.</li>}
        </Group>
      )}
    </div>
  );
}

/** `/admin/catalogs?c=<mã>&tab=items`: cột trái các nhóm danh mục, panel phải theo danh mục đang chọn (UI-SPEC 20.2–20.4). */
export function CatalogsPage() {
  const toast = useToast();
  const isAdmin = useIsAdmin();
  const invalidate = useInvalidateCatalogs();
  const catalogsQuery = useCatalogs();
  const [params, setParams] = useSearchParams();
  const narrow = useIsNarrow();
  const [search, setSearch] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [modal, setModal] = useState<LookupCatalog | 'new' | null>(null);
  const [deleting, setDeleting] = useState<LookupCatalog | null>(null);
  const [blocked, setBlocked] = useState<{ catalog: LookupCatalog; list: UsageList } | null>(null);
  const [usageView, setUsageView] = useState<{ catalog: LookupCatalog; list?: UsageList } | null>(null);
  const [conflict, setConflict] = useState(false);
  const systemNoteId = useId();

  const catalogs = useMemo(() => catalogsQuery.data ?? [], [catalogsQuery.data]);
  const requested = params.get('c');
  const defaultKey = useMemo(() => {
    const custom = catalogs.filter((c) => !c.isSystem && c.isActive);
    return (custom[0] ?? catalogs.find((c) => c.isSystem) ?? null)?.code ?? UNIT_KEY;
  }, [catalogs]);
  const loaded = catalogsQuery.isSuccess;
  const selectedKey = requested ?? (loaded ? defaultKey : null);
  const selected = isFixedKey(selectedKey) ? null : (catalogs.find((c) => c.code === selectedKey) ?? null);
  const fixedEntry = FIXED.find((entry) => entry.key === selectedKey);
  const notFound = loaded && selectedKey !== null && !isFixedKey(selectedKey) && selected === null;

  const select = (key: string) => setParams({ c: key, tab: 'items' }, { replace: false });
  const goTab = (tab: string) => setParams({ c: selectedKey ?? '', tab });

  const tabs: TabItem[] = selected
    ? [
        { key: 'items', label: `Biểu ghi (${selected.itemCount})` },
        { key: 'fields', label: `Trường thông tin (${selected.fieldCount})` },
        ...(isAdmin ? [{ key: 'import', label: 'Nhập Excel' }] : []),
      ]
    : [];
  const tab = tabs.some((item) => item.key === params.get('tab')) ? (params.get('tab') as string) : 'items';

  const setActive = async (catalog: LookupCatalog, isActive: boolean) => {
    try {
      await updateCatalog(catalog.id, { isActive, version: catalog.version });
      await invalidate();
      toast.success(isActive ? 'Đã hiện lại danh mục' : 'Đã ẩn danh mục');
    } catch (cause) {
      if (isApiError(cause) && cause.status === 409 && cause.code === 'VERSION_CONFLICT') setConflict(true);
      else toast.error(errorMessage(cause));
    }
  };

  const openUsages = async (catalog: LookupCatalog) => {
    setUsageView({ catalog });
    try {
      setUsageView({ catalog, list: await fetchCatalogUsages(catalog.id) });
    } catch (cause) {
      setUsageView(null);
      toast.error(errorMessage(cause));
    }
  };

  const onBlocked = (catalog: LookupCatalog, error: ApiError) => {
    setDeleting(null);
    setBlocked({ catalog, list: usageListOf(error) });
  };

  const hideThenClose = (catalog: LookupCatalog) => async () => {
    await updateCatalog(catalog.id, { isActive: false, version: catalog.version });
    await invalidate();
    toast.success(`Đã ẩn "${catalog.name}". Nơi đang dùng sẽ ghi (đã ẩn).`);
  };

  const comboOptions: ComboboxOption[] = [
    ...FIXED.map((entry) => ({ value: entry.key, label: entry.label, description: 'Đơn vị, Khoa/phòng' })),
    ...catalogs.filter((c) => showHidden || c.isActive).map((c) => ({ value: c.code, label: c.name, code: c.code, description: c.isSystem ? 'Danh mục hệ thống' : 'Danh mục tùy biến' })),
  ];

  const list = (
    <CatalogList
      catalogs={catalogs}
      selected={selectedKey}
      onSelect={select}
      search={search}
      onSearch={setSearch}
      showHidden={showHidden}
      onShowHidden={setShowHidden}
      loading={catalogsQuery.isPending}
      error={catalogsQuery.isError ? catalogsQuery.error : null}
      onRetry={() => void catalogsQuery.refetch()}
    />
  );

  const panel = (() => {
    if (catalogsQuery.isPending) return <SkeletonCard lines={6} />;
    if (catalogsQuery.isError) return <ErrorState title="Không tải được danh mục" error={catalogsQuery.error} onRetry={() => void catalogsQuery.refetch()} />;
    if (notFound) {
      return (
        <Card>
          <CardBody>
            <EmptyState icon={BookOpen} title="Danh mục không tồn tại hoặc đã bị xóa." action={<Link className="text-primary-700 underline" to="/admin/catalogs">Về danh sách danh mục</Link>} />
          </CardBody>
        </Card>
      );
    }
    if (fixedEntry) {
      return (
        <Card as="section" aria-label={fixedEntry.label}>
          <div className="px-5 py-4">
            <h2 className="mb-3 text-xl font-semibold">{fixedEntry.label}</h2>
            <UnitDepartmentPanel key={fixedEntry.key} group={fixedEntry.group} groupLabel={fixedEntry.label} />
          </div>
        </Card>
      );
    }
    if (!selected) return <Card><CardBody><EmptyState icon={BookOpen} title="Chọn một danh mục ở cột bên trái" /></CardBody></Card>;
    const badges = (
      <>
        <code className="rounded bg-neutral-chip px-1.5 py-0.5 font-mono text-xs text-ink-600">{selected.code}</code>
        {selected.isSystem ? <Badge tone="info" icon={<Lock />}>Hệ thống</Badge> : <Badge>Tùy biến</Badge>}
        {selected.originFunction && <Badge>Từ chức năng {selected.originFunction.name}</Badge>}
        {!selected.isActive && <Badge>Đã ẩn</Badge>}
      </>
    );
    return (
      <Card as="section" aria-label={selected.name}>
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold">{selected.name}</h2>
              {badges}
            </div>
            {selected.description && <p className="mt-1 text-ink-600">{selected.description}</p>}
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => setModal(selected)}>Sửa</Button>
            <ActionMenu
              items={[
                {
                  key: 'toggle',
                  label: selected.isActive ? 'Ẩn danh mục' : 'Hiện lại danh mục',
                  disabled: selected.isSystem && selected.isActive,
                  describedBy: systemNoteId,
                  onSelect: () => void setActive(selected, !selected.isActive),
                },
                { key: 'usages', label: 'Xem nơi dùng', onSelect: () => void openUsages(selected) },
                { key: 'delete', label: 'Xóa danh mục', tone: 'danger', disabled: selected.isSystem, describedBy: systemNoteId, onSelect: () => setDeleting(selected) },
              ]}
            />
          </div>
        </div>
        {selected.isSystem && (
          <div className="px-5 pb-3">
            <Callout tone="info">
              <span id={systemNoteId}>
                Danh mục hệ thống gắn với cột trong hồ sơ nhân sự nên không xóa hoặc ẩn được. Bạn vẫn đổi được tên, mô tả, thứ tự và thêm trường thông tin.
              </span>
            </Callout>
          </div>
        )}
        <div className="px-5">
          <Tabs items={tabs} value={tab} onChange={goTab} label={`Nội dung danh mục ${selected.name}`} idPrefix={TAB_PREFIX} />
        </div>
        <div role="tabpanel" id={panelId(TAB_PREFIX, tab)} aria-labelledby={tabId(TAB_PREFIX, tab)} className="px-5 py-4">
          {tab === 'fields' && <FieldsTab key={selected.code} catalog={selected} />}
          {tab === 'import' && <ImportTab key={selected.code} catalog={selected} />}
          {tab === 'items' && <ItemsTab key={selected.code} catalog={selected} />}
        </div>
      </Card>
    );
  })();

  return (
    <div>
      <PageHeader
        title="Danh mục"
        breadcrumb={[{ label: 'Quản trị' }, { label: 'Danh mục', to: selected || fixedEntry ? '/admin/catalogs' : undefined }, ...(selected ? [{ label: selected.name }] : fixedEntry ? [{ label: fixedEntry.label }] : [])]}
        description="Danh mục dùng làm nguồn chọn trong hồ sơ, chức năng và tiêu chuẩn."
        actions={<Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setModal('new')}>Tạo danh mục</Button>}
      />
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        {narrow ? (
          <Combobox
            label="Chọn danh mục"
            clearable={false}
            options={comboOptions}
            value={selectedKey}
            loading={catalogsQuery.isPending}
            onChange={(value) => value !== null && select(String(value))}
          />
        ) : (
          <Card as="div" className="max-h-[calc(100vh-14rem)] overflow-y-auto">
            <nav aria-label="Danh sách danh mục">{list}</nav>
          </Card>
        )}
        {panel}
      </div>
      {modal && (
        <CatalogModal
          key={modal === 'new' ? 'new' : modal.id}
          catalog={modal === 'new' ? undefined : modal}
          onClose={() => setModal(null)}
          onSaved={(saved, created) => {
            setModal(null);
            toast.success(created ? `Đã tạo danh mục "${saved.name}"` : 'Đã lưu danh mục');
            void invalidate();
            if (created) setParams({ c: saved.code, tab: 'fields' });
          }}
        />
      )}
      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: 'lookupCatalog', id: deleting.id }}
          title={`danh mục "${deleting.name}"`}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            void invalidate();
            setParams({});
          }}
          onBlocked={(error) => onBlocked(deleting, error)}
        />
      )}
      {blocked && (
        <UsageDialog
          title={`Không thể xóa danh mục "${blocked.catalog.name}"`}
          list={blocked.list}
          onHide={blocked.catalog.isActive && !blocked.catalog.isSystem ? hideThenClose(blocked.catalog) : undefined}
          alreadyHidden={!blocked.catalog.isActive}
          onClose={() => setBlocked(null)}
        />
      )}
      {usageView && <UsageDialog title={`Nơi dùng "${usageView.catalog.name}"`} viewOnly list={usageView.list} onClose={() => setUsageView(null)} />}
      {conflict && (
        <VersionConflictDialog
          subject="danh mục"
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
