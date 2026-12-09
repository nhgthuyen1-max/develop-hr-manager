import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Circle } from 'lucide-react';
import { useFunctions } from '../../../api/functions';
import { useCriteriaSources } from '../../../api/planning';
import { POSITION_STANDARDS_QUERY_KEY, useCertSource, useMajorSource, usePositionStandards, type PositionStandard } from '../../../api/positionStandards';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Card } from '../../../components/ui/Card';
import { Checkbox } from '../../../components/ui/Checkbox';
import { EmptyState, ErrorState, Skeleton } from '../../../components/ui/EmptyState';
import { Combobox } from '../../../components/ui/Combobox';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { useUnsavedChangesGuard } from '../../../components/ui/UnsavedChangesGuard';
import { cn } from '../../../utils/cn';
import { normalizeText } from '../../../utils/normalize';
import { StandardGroups } from './StandardGroups';

const CRITERIA_FOR_STANDARDS = ['PRO', 'POLITICAL'] as const;

/** Danh sách chức vụ có cấp (trái) + panel khai báo (phải). */
function StandardsPanel({ onDirtyChange, bypass }: { onDirtyChange: (dirty: boolean) => void; bypass: (action: () => void) => void }) {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const standards = usePositionStandards();
  const sources = useCriteriaSources();
  const functions = useFunctions();
  const certSource = useCertSource();
  const majorSource = useMajorSource();
  const [search, setSearch] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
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

  const setUrl = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    change(next);
    setParams(next, { replace: true });
  };
  /** Chạy `action` ngay; có thay đổi chưa lưu thì hỏi xác nhận trước. */
  const requestChange = (action: () => void) => {
    if (dirty) setPending(() => action);
    else action();
  };
  const select = (positionId: number) => {
    if (positionId === selectedId) return;
    requestChange(() => setUrl((next) => {
      next.set('positionId', String(positionId));
      next.delete('groupId');
    }));
  };
  const confirmSwitch = () => {
    if (pending === null) return;
    const action = pending;
    markDirty(false);
    bypass(action);
    setPending(null);
  };
  const navigateGroup = (key: string) => bypass(() => setUrl((next) => next.set('groupId', key)));

  const refreshStandards = async () => {
    await queryClient.invalidateQueries({ queryKey: POSITION_STANDARDS_QUERY_KEY });
    await standards.refetch();
  };
  const reloadStandards = async () => {
    await refreshStandards();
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
        action={<Link className="inline-flex h-9 items-center rounded bg-primary-600 px-4 font-medium text-white hover:bg-primary-700" to="/admin/catalogs?c=POSITION">Mở Danh mục › Chức vụ</Link>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-ink-600">Chức vụ có cấp bậc, từ cấp thấp đến cao. Chức vụ chưa có cấp bậc không có tiêu chuẩn (đặt cấp ở Danh mục).</p>
      {missingSources.length > 0 && (
        <Callout tone="warn">
          Chưa chọn nguồn dữ liệu cho một số tiêu chí — cấu hình ở tab{' '}
          <Link className="underline" to="/admin/criteria-sources">Nguồn dữ liệu tiêu chí</Link>.
        </Callout>
      )}
      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <Combobox
          label="Chức vụ"
          className="xl:hidden"
          clearable={false}
          options={list.map((item) => ({ value: item.positionId, label: `Cấp ${item.rankLevel} · ${item.name}${item.configured ? '' : ' (chưa khai báo)'}` }))}
          value={selectedId}
          onChange={(value) => value !== null && select(Number(value))}
        />
        <Card as="section" aria-label="Danh sách chức vụ" className="hidden flex-col gap-2 self-start p-3 xl:flex">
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
                  className={cn('flex cursor-pointer items-center gap-2 border-b border-line px-3 py-2 last:border-b-0 hover:bg-primary-50', active && 'bg-primary-50 text-primary-700')}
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
                    {!item.isActive && ' (đã ẩn)'} <span className="text-xs text-ink-600">{item.code}</span>
                  </span>
                  {item.groups.length > 1 && <Badge size="sm">+{item.groups.length - 1} nhóm</Badge>}
                  <Badge tone={item.configured ? 'success' : 'neutral'} size="sm" icon={item.configured ? <Check /> : <Circle />}>
                    {item.configured ? 'Đã khai báo' : 'Chưa khai báo'}
                  </Badge>
                </li>
              );
            })}
          </ul>
        </Card>
        <div>
          {sources.isError || functions.isError || certSource.isError ? (
            <ErrorState
              title="Không tải được nguồn tiêu chí"
              error={sources.error ?? functions.error ?? certSource.error}
              onRetry={() => { void sources.refetch(); void functions.refetch(); void certSource.refetch(); }}
            />
          ) : !sources.data || !functions.data || !certSource.data ? (
            <Skeleton className="h-64 w-full" />
          ) : selected ? (
            <StandardGroups
              standard={selected}
              groupParam={params.get('groupId')}
              requestChange={requestChange}
              navigateGroup={navigateGroup}
              resetKey={resetKey}
              positions={positions}
              sources={sources.data}
              functions={functions.data}
              certSource={certSource.data}
              major={{ data: majorSource.data, loading: majorSource.isPending, failed: majorSource.isError, onRetry: () => void majorSource.refetch() }}
              onDirtyChange={markDirty}
              onReload={reloadStandards}
              onRefresh={refreshStandards}
            />
          ) : (
            <EmptyState title="Chọn một chức vụ ở danh sách" />
          )}
        </div>
      </div>
      {pending !== null && (
        <Modal
          title="Bạn có thay đổi chưa lưu"
          size="sm"
          role="alertdialog"
          onClose={() => setPending(null)}
          footer={
            <>
              <Button className="text-danger-700" onClick={confirmSwitch}>Bỏ thay đổi</Button>
              <Button variant="primary" onClick={() => setPending(null)}>Ở lại</Button>
            </>
          }
        >
          <p>Bạn có thay đổi chưa lưu cho chức vụ hoặc nhóm đang chọn. Chuyển đi và bỏ thay đổi?</p>
        </Modal>
      )}
    </div>
  );
}

/** `/admin/position-standards`: khai báo tiêu chuẩn từng chức vụ. Chỉ ADMIN (bọc bởi RequireAdmin). */
export function PositionStandardsPage() {
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedChangesGuard(dirty);

  return (
    <>
      <PageHeader title="Tiêu chuẩn chức vụ" breadcrumb={[{ label: 'Quy hoạch – Tiêu chuẩn' }, { label: 'Tiêu chuẩn chức vụ' }]} />
      <StandardsPanel onDirtyChange={setDirty} bypass={guard.bypass} />
      {guard.dialog}
    </>
  );
}
