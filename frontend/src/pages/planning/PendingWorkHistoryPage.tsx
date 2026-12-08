import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { GATE_SAVE_MESSAGE, isApiError, isGateError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { useLookupItems } from '../../api/lookups';
import {
  bulkAssignPosition,
  PENDING_QUERY_KEY,
  usePendingGroups,
  usePendingRows,
  type PendingGroup,
  type PendingRow,
} from '../../api/planning';
import { useIsAdmin } from '../../auth/AuthProvider';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Combobox } from '../../components/ui/Combobox';
import { DepartmentCombobox } from '../../components/ui/DepartmentCombobox';
import { EmptyState, ErrorState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { PositionCombobox } from '../../components/ui/PositionCombobox';
import { Table, type TableColumn } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import { isoToDisplay } from '../../utils/date';
import { formatNumber } from '../../utils/format';
import { useDebouncedValue } from '../../utils/useDebouncedValue';

const PAGE_SIZE = 50;
const GROUP_PICK_SIZE = 100;
const NONE_TEXT = '(không có ghi cũ)';
const NO_TEXT_VALUE = '__none__';
const QTCT_CODE = 'qua_trinh_cong_tac';

const positiveInt = (value: string | null): number | undefined => (value && /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : undefined);

const LegacyText = ({ text }: { text: string }) => (text === '' ? <em className="text-ink-600">{NONE_TEXT}</em> : <>{text}</>);

/** Modal "Gán chức vụ cho «…»": ghi thẳng vào mọi dòng cùng ghi cũ, kèm `expectedCount` để phát hiện dữ liệu đã đổi. */
function BulkAssignModal({ group, onClose, onMismatch }: { group: PendingGroup; onClose: () => void; onMismatch: (actual: number | null) => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const positions = useLookupItems('POSITION');
  const [positionId, setPositionId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = group.text === '' ? NONE_TEXT : group.text;
  const chosen = positions.data?.find((item) => item.id === positionId);

  const submit = async () => {
    if (positionId === null) return setFieldError('Chọn chức vụ');
    setBusy(true);
    setError(null);
    setFieldError(null);
    try {
      await bulkAssignPosition({ text: group.text, positionId, expectedCount: group.rowCount });
      void queryClient.invalidateQueries({ queryKey: PENDING_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['records'] });
      void queryClient.invalidateQueries({ queryKey: ['employee'] });
      toast.success(`Đã gán «${chosen?.name ?? ''}» cho ${group.rowCount} dòng.`);
      onClose();
    } catch (cause) {
      if (isGateError(cause)) toast.error(GATE_SAVE_MESSAGE, { label: 'Thử lại', onClick: () => void submit() });
      else if (isApiError(cause) && cause.status === 409 && cause.code === 'PENDING_COUNT_MISMATCH') {
        const actual = Number(cause.details.actualCount);
        void queryClient.invalidateQueries({ queryKey: PENDING_QUERY_KEY });
        onMismatch(Number.isFinite(actual) ? actual : null);
        onClose();
      } else if (isApiError(cause) && cause.details.positionId) setFieldError(cause.details.positionId);
      else setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Gán chức vụ cho «${label}»`}
      size="md"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" disabled={positionId === null} loading={busy} loadingText="Đang gán…" onClick={() => void submit()}>
            Gán cho {group.rowCount} dòng
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>Sẽ gán cho {group.rowCount} dòng của {group.employeeCount} người.</p>
        {error && <p role="alert" className="rounded border border-danger-700 bg-danger-50 p-3 text-danger-700">{error}</p>}
        <PositionCombobox label="Chức vụ" mode="all" required clearable={false} value={positionId} error={fieldError ?? undefined} onChange={(value) => { setPositionId(value); setFieldError(null); }} />
        <p className="rounded border border-warn-500 bg-warn-50 p-3 text-warn-800">
          Thao tác ghi thẳng vào hồ sơ của {group.employeeCount} người và có ghi nhật ký. Văn bản gốc vẫn được giữ ở &quot;Chức vụ (ghi cũ)&quot; để đối chiếu.
        </p>
        {chosen?.isSystem && <p className="text-sm text-ink-600">Chọn &quot;Không&quot; nghĩa là những dòng này không giữ chức vụ nào.</p>}
      </div>
    </Modal>
  );
}

function ModeSwitch({ view, onChange }: { view: 'text' | 'row'; onChange: (view: 'text' | 'row') => void }) {
  const options = [
    { value: 'text' as const, label: 'Theo ghi cũ' },
    { value: 'row' as const, label: 'Theo dòng' },
  ];
  return (
    <div role="radiogroup" aria-label="Chế độ xem" className="inline-flex overflow-hidden rounded border border-line-strong">
      {options.map((option) => (
        <label
          key={option.value}
          className={`cursor-pointer px-4 py-1.5 text-sm font-medium focus-within:ring-2 ${view === option.value ? 'bg-primary-600 text-white' : 'bg-surface text-ink-900 hover:bg-canvas'}`}
        >
          <input type="radio" name="pending-view" className="sr-only" checked={view === option.value} onChange={() => onChange(option.value)} />
          {option.label}
        </label>
      ))}
    </div>
  );
}

/** "Chưa có dữ liệu cần chuẩn hóa" khi backend trả 409 (chưa chuyển đổi QTCT). */
function NotConvertedState({ message, isAdmin }: { message: string; isAdmin: boolean }) {
  return (
    <EmptyState
      title="Chưa có dữ liệu cần chuẩn hóa"
      description={message}
      action={isAdmin ? <Link className="text-primary-700 hover:underline" to="/admin/system">Xem trạng thái chuyển đổi</Link> : undefined}
    />
  );
}

const isConflict = (error: unknown): error is Error => isApiError(error) && error.status === 409;

/** `/planning/pending` (UI-SPEC 15.14): xử lý các dòng Quá trình công tác chưa chọn được chức vụ khi chuyển đổi. */
export function PendingWorkHistoryPage() {
  const isAdmin = useIsAdmin();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'row' ? 'row' : 'text';
  const q = params.get('q') ?? '';
  const page = positiveInt(params.get('page')) ?? 1;
  const hasText = params.has('text');
  const text = params.get('text') ?? '';
  const departmentId = positiveInt(params.get('departmentId'));

  const [searchText, setSearchText] = useState(q);
  const debounced = useDebouncedValue(searchText.trim(), 300);
  const [assigning, setAssigning] = useState<PendingGroup | null>(null);

  const update = (patch: Record<string, string | undefined>, keepPage = false) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) next.delete(key);
      else next.set(key, value);
    }
    if (!keepPage) next.delete('page');
    setParams(next);
  };
  const clean = (value: string | undefined) => (value === '' ? undefined : value);

  useEffect(() => {
    if (debounced === q) return;
    update({ q: clean(debounced) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const groups = usePendingGroups({ q: q || undefined, page, pageSize: PAGE_SIZE }, view === 'text');
  const pickList = usePendingGroups({ pageSize: GROUP_PICK_SIZE }, view === 'row');
  const rows = usePendingRows(view === 'row' && hasText ? { text, q: q || undefined, departmentId, page, pageSize: PAGE_SIZE } : null);

  const switchView = (next: 'text' | 'row') => {
    setSearchText('');
    setParams(next === 'row' ? new URLSearchParams({ view: 'row' }) : new URLSearchParams());
  };

  const onMismatch = (actual: number | null) =>
    toast.info(actual === null ? 'Dữ liệu vừa thay đổi. Danh sách đã được tải lại — hãy kiểm tra rồi gán lại.' : `Dữ liệu vừa thay đổi (còn lại ${actual} dòng). Danh sách đã được tải lại — hãy kiểm tra rồi gán lại.`);

  const groupColumns: TableColumn<PendingGroup>[] = [
    {
      key: 'text',
      header: 'Ghi cũ (văn bản gốc)',
      cell: (group) => (
        <div>
          <LegacyText text={group.text} />
          {group.sample.length > 1 && <div className="text-xs text-ink-600">Biến thể: {group.sample.join(' · ')}</div>}
        </div>
      ),
    },
    { key: 'rows', header: 'Số dòng', align: 'right', cell: (group) => formatNumber(group.rowCount) },
    { key: 'people', header: 'Số người', align: 'right', cell: (group) => formatNumber(group.employeeCount) },
    {
      key: 'actions',
      header: 'Thao tác',
      nowrap: true,
      cell: (group) => {
        const label = group.text === '' ? NONE_TEXT : group.text;
        return (
          <span className="flex items-center gap-3">
            {isAdmin && (
              <Button size="sm" aria-label={`Gán chức vụ cho ${label}`} onClick={() => setAssigning(group)}>
                Gán chức vụ…
              </Button>
            )}
            <button
              type="button"
              aria-label={`Xem dòng của ${label}`}
              className="text-primary-700 hover:underline"
              onClick={() => {
                setSearchText('');
                setParams(new URLSearchParams({ view: 'row', text: group.text }));
              }}
            >
              Xem dòng
            </button>
          </span>
        );
      },
    },
  ];

  const rowColumns: TableColumn<PendingRow>[] = [
    {
      key: 'code',
      header: 'Mã CBVC',
      nowrap: true,
      cell: (row) => (
        <Link className="font-mono text-primary-700 hover:underline" to={`/employees/${row.employeeId}`}>
          {row.staffCode}
        </Link>
      ),
    },
    { key: 'name', header: 'Họ tên', cell: (row) => row.fullName },
    { key: 'legacy', header: 'Ghi cũ', cell: (row) => <LegacyText text={row.legacyText} /> },
    { key: 'from', header: 'Từ ngày', nowrap: true, cell: (row) => isoToDisplay(row.fromDate) || '—' },
    { key: 'to', header: 'Đến ngày', nowrap: true, cell: (row) => isoToDisplay(row.toDate) || '—' },
    {
      key: 'open',
      header: 'Thao tác',
      nowrap: true,
      cell: (row) => (
        <a
          className="text-primary-700 hover:underline"
          href={`/employees/${row.employeeId}/edit?tab=${QTCT_CODE}&recordId=${row.recordId}`}
          target="_blank"
          rel="noopener"
          aria-label={`Mở hồ sơ ${row.staffCode} (thẻ mới)`}
        >
          Mở hồ sơ (thẻ mới)
        </a>
      ),
    },
  ];

  const groupOptions = useMemo(() => {
    const list = (pickList.data?.data ?? []).map((group) => ({
      value: group.text === '' ? NO_TEXT_VALUE : group.text,
      label: group.text === '' ? NONE_TEXT : group.text,
      description: `${group.rowCount} dòng`,
    }));
    if (hasText && !list.some((option) => option.value === (text === '' ? NO_TEXT_VALUE : text))) {
      list.push({ value: text === '' ? NO_TEXT_VALUE : text, label: text === '' ? NONE_TEXT : text, description: '' });
    }
    return list;
  }, [pickList.data, hasText, text]);

  const renderTextView = () => {
    if (groups.isError && !groups.data) {
      if (isConflict(groups.error)) return <NotConvertedState message={errorMessage(groups.error)} isAdmin={isAdmin} />;
      return <ErrorState title="Không tải được danh sách ghi cũ" error={groups.error} onRetry={() => void groups.refetch()} />;
    }
    const done = groups.data?.total === 0 && q === '';
    return (
      <>
        {!isAdmin && <p className="mb-2 text-sm text-ink-600">Chỉ quản trị viên được gán hàng loạt. Bạn có thể mở từng dòng để sửa.</p>}
        <div className={groups.isFetching && groups.data ? 'opacity-60' : undefined}>
          <Table
            caption="Ghi cũ chờ chuẩn hóa"
            columns={groupColumns}
            rows={groups.data?.data ?? []}
            rowKey={(group) => group.text}
            loading={groups.isPending}
            empty={
              done ? (
                <EmptyState
                  icon={CircleCheck}
                  title="Đã chuẩn hóa xong"
                  description="Không còn dòng Quá trình công tác nào thiếu chức vụ."
                  action={
                    isAdmin ? (
                      <p className="text-sm text-ink-600">
                        Bạn có thể xóa trường &quot;Chức vụ (ghi cũ)&quot; ở Chức năng › Quá trình công tác.{' '}
                        <Link className="text-primary-700 hover:underline" to="/admin/functions">Mở Chức năng</Link>
                      </p>
                    ) : undefined
                  }
                />
              ) : (
                <EmptyState title="Không có ghi cũ phù hợp" action={<Button onClick={() => { setSearchText(''); update({ q: undefined }); }}>Xóa tìm kiếm</Button>} />
              )
            }
          />
        </div>
        {groups.data && groups.data.total > 0 && (
          <Pagination page={page} pageSize={PAGE_SIZE} total={groups.data.total} pageSizes={[PAGE_SIZE]} onChange={(next) => update({ page: next > 1 ? String(next) : undefined }, true)} />
        )}
      </>
    );
  };

  const renderRowView = () => {
    if (pickList.isError && !pickList.data) {
      if (isConflict(pickList.error)) return <NotConvertedState message={errorMessage(pickList.error)} isAdmin={isAdmin} />;
      return <ErrorState title="Không tải được danh sách ghi cũ" error={pickList.error} onRetry={() => void pickList.refetch()} />;
    }
    return (
      <div className="flex flex-col gap-3">
        <div className="grid gap-3 md:grid-cols-3">
          <Combobox
            label="Ghi cũ"
            required
            clearable={false}
            loading={pickList.isPending}
            options={groupOptions}
            value={hasText ? (text === '' ? NO_TEXT_VALUE : text) : null}
            onChange={(value) => update({ text: value === null ? undefined : value === NO_TEXT_VALUE ? '' : String(value) })}
          />
          <DepartmentCombobox label="Khoa/phòng" value={departmentId ?? null} onChange={(value) => update({ departmentId: value === null ? undefined : String(value) })} />
          <Input label="Tìm theo Mã CBVC/họ tên" value={searchText} autoComplete="off" onChange={(event) => setSearchText(event.target.value)} />
        </div>
        {!hasText ? (
          <EmptyState title="Chọn một chuỗi ghi cũ để xem từng dòng" />
        ) : rows.isError && !rows.data ? (
          <ErrorState title="Không tải được các dòng" error={rows.error} onRetry={() => void rows.refetch()} />
        ) : (
          <>
            <div className={rows.isFetching && rows.data ? 'opacity-60' : undefined}>
              <Table
                caption="Các dòng chờ chuẩn hóa"
                columns={rowColumns}
                rows={rows.data?.data ?? []}
                rowKey={(row) => row.recordId}
                loading={rows.isPending}
                empty={<EmptyState title="Không có dòng phù hợp" description="Có thể các dòng này đã được chuẩn hóa." />}
              />
            </div>
            {rows.data && rows.data.total > 0 && (
              <Pagination page={page} pageSize={PAGE_SIZE} total={rows.data.total} pageSizes={[PAGE_SIZE]} onChange={(next) => update({ page: next > 1 ? String(next) : undefined }, true)} />
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <>
      <PageHeader title="Chuẩn hóa chức vụ cũ" breadcrumb={[{ label: 'Quy hoạch – Tiêu chuẩn' }, { label: 'Chuẩn hóa chức vụ cũ' }]} />
      <p className="mb-3 text-ink-600">Những dòng Quá trình công tác chưa chọn được chức vụ từ danh mục. Gán chức vụ để rà soát tính được kinh nghiệm.</p>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <ModeSwitch view={view} onChange={switchView} />
        {view === 'text' && <Input label="Tìm ghi cũ" value={searchText} autoComplete="off" wrapperClassName="w-72" onChange={(event) => setSearchText(event.target.value)} />}
      </div>
      {view === 'text' ? renderTextView() : renderRowView()}
      {assigning && <BulkAssignModal group={assigning} onClose={() => setAssigning(null)} onMismatch={onMismatch} />}
    </>
  );
}
