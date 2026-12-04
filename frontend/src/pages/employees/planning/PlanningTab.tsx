import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useLookupItems } from '../../../api/lookups';
import { PLANNING_MAX_ENTRIES, PLANNING_QUERY_KEY, useEmployeePlanning, type PlanningEntry } from '../../../api/planning';
import { useIsAdmin } from '../../../auth/AuthProvider';
import { Button } from '../../../components/ui/Button';
import { ConfirmDeleteDialog } from '../../../components/ui/ConfirmDeleteDialog';
import { EmptyState, Skeleton } from '../../../components/ui/EmptyState';
import { FileStatusLink } from '../../../components/ui/FileStatusLink';
import { RankBadge } from '../../../components/ui/RankBadge';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { TermChip } from '../../../components/ui/TermChip';
import { ErrorState } from '../../../components/ui/EmptyState';
import type { Ref } from '../../../api/employees';
import { PlanningEntryModal, type PlanningEmployee } from './PlanningEntryModal';

export interface PlanningTabEmployee extends PlanningEmployee {
  status: 'WORKING' | 'LEFT';
  position: Ref | null;
  department: Ref | null;
  professionalTitle: Ref | null;
}

const LIMIT_USER = 'Đã đủ 3 chức vụ quy hoạch. Sửa một mục để đổi, hoặc nhờ quản trị viên xóa bớt.';
const LIMIT_ADMIN = 'Đã đủ 3 chức vụ quy hoạch. Xóa hoặc sửa một mục để thay đổi.';
const LEFT_MESSAGE = 'Nhân sự đã nghỉ việc, không thể thêm hoặc sửa quy hoạch.';

/** Khối "Chức vụ hiện tại (chỉ đọc)" lấy từ hồ sơ. */
function CurrentPosition({ employee }: { employee: PlanningTabEmployee }) {
  const positions = useLookupItems('POSITION');
  const rank = positions.data?.find((item) => item.id === employee.position?.id)?.rankLevel ?? null;
  return (
    <section aria-label="Chức vụ hiện tại" className="rounded-md border border-line bg-canvas p-3">
      <h3 className="mb-1 font-semibold">Chức vụ hiện tại (chỉ đọc)</h3>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span>
          Chức vụ: {employee.position?.name ?? '—'} {employee.position && <RankBadge rankLevel={rank} />}
        </span>
        <span>Khoa/phòng: {employee.department?.name ?? '—'}</span>
        <span>Chức danh NN: {employee.professionalTitle?.name ?? '—'}</span>
      </p>
      <p className="mt-1 text-sm text-ink-600">Sửa các thông tin này ở tab &quot;Thông tin 1&quot;.</p>
    </section>
  );
}

/** Tab "Quy hoạch" của hồ sơ: tối đa 3 chức vụ quy hoạch (UI-SPEC 15.9). `readOnly` = trang xem. */
export function PlanningTab({ employee, readOnly = false }: { employee: PlanningTabEmployee; readOnly?: boolean }) {
  const isAdmin = useIsAdmin();
  const queryClient = useQueryClient();
  const entries = useEmployeePlanning(employee.id);
  const [editing, setEditing] = useState<PlanningEntry | 'new' | null>(null);
  const [deleting, setDeleting] = useState<PlanningEntry | null>(null);

  const list = entries.data ?? [];
  const full = list.length >= PLANNING_MAX_ENTRIES;
  const left = employee.status === 'LEFT';
  const canWrite = !readOnly && !left;
  const limitText = isAdmin ? LIMIT_ADMIN : LIMIT_USER;

  const columns: TableColumn<PlanningEntry>[] = [
    { key: 'slot', header: '#', cell: (row) => row.slot },
    {
      key: 'position',
      header: 'Chức vụ quy hoạch',
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-1">
          {row.positionName} <RankBadge rankLevel={row.rankLevel} />
        </span>
      ),
    },
    { key: 'department', header: 'Khoa/phòng', cell: (row) => row.departmentName },
    {
      key: 'term',
      header: 'Nhiệm kỳ',
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          <span className="whitespace-nowrap">{row.termStartYear} – {row.termEndYear}</span>
          <TermChip termEndYear={row.termEndYear} />
        </span>
      ),
    },
    { key: 'decision', header: 'Số QĐ', cell: (row) => row.decisionNo ?? '—' },
    { key: 'file', header: 'Tệp quyết định', cell: (row) => (row.libraryFile ? <FileStatusLink file={row.libraryFile} truncate /> : '—') },
  ];
  if (!readOnly) {
    columns.push({
      key: 'actions',
      header: 'Thao tác',
      nowrap: true,
      cell: (row) => (
        <span className="flex items-center gap-3">
          <button
            type="button"
            disabled={left}
            aria-label={`Sửa quy hoạch ${row.positionName}`}
            className="inline-flex items-center gap-1 text-primary-700 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => setEditing(row)}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Sửa
          </button>
          {isAdmin && (
            <button type="button" aria-label={`Xóa quy hoạch ${row.positionName}`} className="inline-flex items-center gap-1 text-danger-700 hover:underline" onClick={() => setDeleting(row)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Xóa
            </button>
          )}
        </span>
      ),
    });
  }

  const tryAdd = () => {
    if (full) return;
    setEditing('new');
  };
  const addButton = canWrite ? (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="primary"
        icon={<Plus className="h-4 w-4" aria-hidden="true" />}
        aria-disabled={full || undefined}
        aria-describedby={full ? 'planning-limit-note' : undefined}
        onClick={tryAdd}
      >
        Thêm quy hoạch
      </Button>
      {full && <p id="planning-limit-note" className="text-sm text-ink-600">{limitText}</p>}
    </div>
  ) : null;

  return (
    <div className="flex flex-col gap-4">
      <CurrentPosition employee={employee} />
      {left && !readOnly && <p role="status" className="rounded border border-primary-600 bg-primary-50 p-3 text-primary-700">{LEFT_MESSAGE}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          Chức vụ quy hoạch
          {entries.isSuccess && (
            <span aria-label={`Đã có ${list.length} trong tối đa ${PLANNING_MAX_ENTRIES} chức vụ quy hoạch`} className="rounded-full border border-line-strong bg-canvas px-2 text-sm font-medium">
              {list.length}/{PLANNING_MAX_ENTRIES} chức vụ
            </span>
          )}
        </h3>
        {list.length > 0 && addButton}
      </div>
      {entries.isPending ? (
        <div role="status" aria-label="Đang tải" className="flex flex-col gap-2">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      ) : entries.isError ? (
        <ErrorState title="Không tải được quy hoạch" error={entries.error} onRetry={() => void entries.refetch()} />
      ) : (
        <Table
          caption="Chức vụ quy hoạch"
          columns={columns}
          rows={list}
          rowKey={(row) => row.id}
          empty={<EmptyState title="Chưa có chức vụ quy hoạch" description="Mỗi người có tối đa 3 chức vụ quy hoạch." action={addButton} />}
        />
      )}
      {editing && <PlanningEntryModal employee={employee} entry={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: 'planningEntry', id: deleting.id }}
          title={`quy hoạch ${deleting.positionName} — ${deleting.departmentName}`}
          onClose={() => setDeleting(null)}
          onDeleted={() => void queryClient.invalidateQueries({ queryKey: PLANNING_QUERY_KEY })}
        />
      )}
    </div>
  );
}
