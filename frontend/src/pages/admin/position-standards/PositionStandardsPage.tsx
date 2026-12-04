import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Circle } from 'lucide-react';
import { useFunctions } from '../../../api/functions';
import { useCriteriaSources } from '../../../api/planning';
import { POSITION_STANDARDS_QUERY_KEY, usePositionStandards, type PositionStandard } from '../../../api/positionStandards';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Checkbox';
import { EmptyState, ErrorState, Skeleton } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { panelId, tabId, Tabs } from '../../../components/ui/Tabs';
import { useUnsavedChangesGuard } from '../../../components/ui/UnsavedChangesGuard';
import { cn } from '../../../utils/cn';
import { normalizeText } from '../../../utils/normalize';
import { CriteriaSourcesTab } from './CriteriaSourcesTab';
import { StandardForm } from './StandardForm';

const TAB_ITEMS = [
  { key: 'standards', label: 'Tiêu chuẩn chức vụ' },
  { key: 'sources', label: 'Nguồn tiêu chí' },
];
const ID_PREFIX = 'ps';

const CRITERIA_FOR_STANDARDS = ['PRO', 'POLITICAL', 'MGMT_CERT'] as const;

/** Tab "Tiêu chuẩn chức vụ": danh sách chức vụ có cấp (trái) + panel khai báo (phải). */
function StandardsTab({ onDirtyChange, bypass }: { onDirtyChange: (dirty: boolean) => void; bypass: (action: () => void) => void }) {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const standards = usePositionStandards();
  const sources = useCriteriaSources();
  const functions = useFunctions();
  const [search, setSearch] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [wanted, setWanted] = useState<number | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const list = useMemo(() => standards.data ?? [], [standards.data]);
  const selectedId = Number(params.get('positionId')) || list.find((item) => !item.configured)?.positionId || list[0]?.positionId || null;
  // Ghi mặc định lên URL để chọn không nhảy sang dòng khác sau khi lưu (dòng đầu "chưa khai báo" đổi).
  const hasParam = params.get('positionId') !== null;
  useEffect(() => {
    if (hasParam || selectedId === null) return;
    const next = new URLSearchParams(params);
    next.set('positionId', String(selectedId));
    setParams(next, { replace: true });
    // chỉ khi dữ liệu vừa tải xong
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasParam, selectedId]);
  const selected = list.find((item) => item.positionId === selectedId) ?? null;

  const visible = useMemo(() => {
    const needle = normalizeText(search);
    return list.filter((item) => (!onlyMissing || !item.configured) && (!needle || normalizeText(`${item.code} ${item.name}`).includes(needle)));
  }, [list, search, onlyMissing]);

  const markDirty = (value: boolean) => {
    setDirty(value);
    onDirtyChange(value);
  };
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const select = (positionId: number) => {
    if (positionId === selectedId) return;
    if (dirty) return setWanted(positionId);
    const next = new URLSearchParams(params);
    next.set('positionId', String(positionId));
    setParams(next, { replace: true });
  };
  const confirmSwitch = () => {
    if (wanted === null) return;
    markDirty(false);
    const next = new URLSearchParams(params);
    next.set('positionId', String(wanted));
    bypass(() => setParams(next, { replace: true }));
    setWanted(null);
  };

  const reloadStandards = async () => {
    await queryClient.invalidateQueries({ queryKey: POSITION_STANDARDS_QUERY_KEY });
    await standards.refetch();
    setResetKey((key) => key + 1);
    markDirty(false);
  };

  const missingSources = sources.data ? CRITERIA_FOR_STANDARDS.filter((code) => sources.data.find((s) => s.criterion === code)?.functionId == null) : [];
  const positions = list.map((item) => ({ id: item.positionId, name: item.name, rankLevel: item.rankLevel }));

  if (standards.isPending) {
    return (
      <div role="status" aria-label="Đang tải" className="flex flex-col gap-2">
        {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-8 w-full" />)}
      </div>
    );
  }
  if (standards.isError) return <ErrorState title="Không tải được tiêu chuẩn chức vụ" error={standards.error} onRetry={() => void standards.refetch()} />;
  if (list.length === 0) {
    return (
      <EmptyState
        title="Chưa có chức vụ nào có cấp bậc"
        description="Gán cấp bậc cho chức vụ ở Danh mục để khai báo tiêu chuẩn."
        action={<Link className="inline-flex h-9 items-center rounded bg-primary-600 px-4 font-medium text-white hover:bg-primary-700" to="/admin/lookups">Mở Danh mục › Chức vụ</Link>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-ink-600">Chức vụ có cấp bậc, từ cấp thấp đến cao. Chức vụ chưa có cấp bậc không có tiêu chuẩn (đặt cấp ở Danh mục).</p>
      {missingSources.length > 0 && (
        <p role="status" className="rounded border border-warn-500 bg-warn-50 p-3 text-warn-800">
          Chưa chọn nguồn dữ liệu cho một số tiêu chí — cấu hình ở tab{' '}
          <Link className="underline" to="/admin/position-standards?tab=sources">Nguồn tiêu chí</Link>.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <section aria-label="Danh sách chức vụ" className="flex flex-col gap-2">
          <Input label="Tìm chức vụ" value={search} autoComplete="off" onChange={(event) => setSearch(event.target.value)} />
          <Checkbox label="Chỉ chưa khai báo" checked={onlyMissing} onChange={setOnlyMissing} />
          <ul role="listbox" aria-label="Chức vụ có cấp bậc" className="max-h-[60vh] overflow-y-auto rounded-md border border-line bg-surface">
            {visible.length === 0 && <li className="p-3 text-ink-600">Không có chức vụ phù hợp.</li>}
            {visible.map((item: PositionStandard) => {
              const active = item.positionId === selectedId;
              return (
                <li
                  key={item.positionId}
                  role="option"
                  aria-selected={active}
                  tabIndex={0}
                  className={cn('flex cursor-pointer items-center gap-2 border-b border-line px-3 py-2 last:border-b-0 hover:bg-primary-50', active && 'bg-primary-50')}
                  onClick={() => select(item.positionId)}
                  onKeyDown={(event) => {
                    const siblings = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="option"]');
                    const index = Array.from(siblings ?? []).indexOf(event.currentTarget);
                    if (event.key === 'Enter') select(item.positionId);
                    else if (event.key === 'ArrowDown') siblings?.[index + 1]?.focus();
                    else if (event.key === 'ArrowUp') siblings?.[index - 1]?.focus();
                    else return;
                    event.preventDefault();
                  }}
                >
                  <span className="w-8 tabular-nums">{item.rankLevel}</span>
                  <span className="flex-1">
                    {item.name}
                    {!item.isActive && ' (đã ẩn)'} <span className="text-xs text-ink-500">{item.code}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm text-ink-600">
                    {item.configured ? <Check className="h-4 w-4 text-success-700" aria-hidden="true" /> : <Circle className="h-4 w-4" aria-hidden="true" />}
                    {item.configured ? 'Đã khai báo' : 'Chưa khai báo'}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
        <div>
          {sources.isError || functions.isError ? (
            <ErrorState title="Không tải được nguồn tiêu chí" error={sources.error ?? functions.error} onRetry={() => { void sources.refetch(); void functions.refetch(); }} />
          ) : !sources.data || !functions.data ? (
            <Skeleton className="h-64 w-full" />
          ) : selected ? (
            <StandardForm
              key={`${selected.positionId}-${selected.version}-${resetKey}`}
              standard={selected}
              positions={positions}
              sources={sources.data}
              functions={functions.data}
              onDirtyChange={markDirty}
              onReloadRequested={reloadStandards}
            />
          ) : (
            <EmptyState title="Chọn một chức vụ ở danh sách" />
          )}
        </div>
      </div>
      {wanted !== null && (
        <Modal
          title="Bạn có thay đổi chưa lưu"
          size="sm"
          role="alertdialog"
          onClose={() => setWanted(null)}
          footer={
            <>
              <Button className="text-danger-700" onClick={confirmSwitch}>Bỏ thay đổi</Button>
              <Button variant="primary" onClick={() => setWanted(null)}>Ở lại</Button>
            </>
          }
        >
          <p>Bạn có thay đổi chưa lưu cho chức vụ đang chọn. Chuyển sang chức vụ khác và bỏ thay đổi?</p>
        </Modal>
      )}
    </div>
  );
}

/** `/admin/position-standards` (UI-SPEC 15.8): 2 tab, tab lưu trong URL (`?tab=sources`). Chỉ ADMIN (bọc bởi RequireAdmin). */
export function PositionStandardsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'sources' ? 'sources' : 'standards';
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedChangesGuard(dirty);

  const changeTab = (key: string) => {
    const next = new URLSearchParams(params);
    if (key === 'sources') next.set('tab', 'sources');
    else next.delete('tab');
    setParams(next);
  };

  return (
    <>
      <PageHeader title="Tiêu chuẩn chức vụ" />
      <Tabs label="Tiêu chuẩn chức vụ" items={TAB_ITEMS} value={tab} idPrefix={ID_PREFIX} onChange={changeTab} />
      <div role="tabpanel" id={panelId(ID_PREFIX, tab)} aria-labelledby={tabId(ID_PREFIX, tab)} className="pt-4">
        {tab === 'standards' ? <StandardsTab onDirtyChange={setDirty} bypass={guard.bypass} /> : <CriteriaSourcesTab />}
      </div>
      {guard.dialog}
    </>
  );
}
