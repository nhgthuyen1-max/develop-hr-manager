import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { GATE_SAVE_MESSAGE, isGateError } from '../../../api/client';
import {
  createPlanningEntry,
  fetchEmployeePlanning,
  PLANNING_QUERY_KEY,
  updatePlanningEntry,
  type PlanningEntry,
  type PlanningEntryInput,
} from '../../../api/planning';
import { Button } from '../../../components/ui/Button';
import { DepartmentCombobox } from '../../../components/ui/DepartmentCombobox';
import { Input } from '../../../components/ui/Input';
import { LibraryPicker, type LibrarySelection } from '../../../components/ui/LibraryPicker';
import { Modal } from '../../../components/ui/Modal';
import { PositionCombobox } from '../../../components/ui/PositionCombobox';
import { useToast } from '../../../components/ui/Toast';
import { VersionConflictDialog } from '../../../components/ui/VersionConflictDialog';
import { validateYearRange, YearRangeInput } from '../../../components/ui/YearRangeInput';
import { toSubmitError, type SubmitError } from '../../admin/formErrors';

export interface PlanningEmployee {
  id: number;
  staffCode: string;
  fullName: string;
}

interface Props {
  employee: PlanningEmployee;
  /** Có `entry` → sửa; không có → thêm. */
  entry?: PlanningEntry;
  onClose: () => void;
}

const DECISION_MAX = 50;
const MAPPED_KEYS = ['positionId', 'departmentId', 'termStartYear', 'termEndYear', 'decisionNo', 'libraryFileId'];

interface FormState {
  positionId: number | null;
  departmentId: number | null;
  start: string;
  end: string;
  decisionNo: string;
  library: LibrarySelection | null;
}

const toForm = (entry?: PlanningEntry): FormState => ({
  positionId: entry?.positionId ?? null,
  departmentId: entry?.departmentId ?? null,
  start: entry ? String(entry.termStartYear) : '',
  end: entry ? String(entry.termEndYear) : '',
  decisionNo: entry?.decisionNo ?? '',
  library: entry?.libraryFile ? { id: entry.libraryFile.id, name: entry.libraryFile.name } : null,
});

/** Các trường khác bản ghi hiện tại (PATCH một phần). */
function diffOf(entry: PlanningEntry, form: FormState): Partial<PlanningEntryInput> {
  const next = toPayload(form);
  const patch: Partial<PlanningEntryInput> = {};
  if (next.positionId !== entry.positionId) patch.positionId = next.positionId;
  if (next.departmentId !== entry.departmentId) patch.departmentId = next.departmentId;
  if (next.termStartYear !== entry.termStartYear) patch.termStartYear = next.termStartYear;
  if (next.termEndYear !== entry.termEndYear) patch.termEndYear = next.termEndYear;
  if (next.decisionNo !== entry.decisionNo) patch.decisionNo = next.decisionNo;
  if (next.libraryFileId !== (entry.libraryFile?.id ?? null)) patch.libraryFileId = next.libraryFileId;
  return patch;
}

function toPayload(form: FormState): PlanningEntryInput {
  const decisionNo = form.decisionNo.trim();
  return {
    positionId: form.positionId as number,
    departmentId: form.departmentId as number,
    termStartYear: Number(form.start),
    termEndYear: Number(form.end),
    decisionNo: decisionNo === '' ? null : decisionNo,
    libraryFileId: form.library?.id ?? null,
  };
}

/** Thêm/sửa một mục quy hoạch (UI-SPEC 15.9). Dùng chung cho tab hồ sơ và trang `/planning`. */
export function PlanningEntryModal({ employee, entry, onClose }: Props) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState(entry);
  const [form, setForm] = useState<FormState>(() => toForm(entry));
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<SubmitError | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const submitRef = useRef<() => Promise<void>>();

  const editing = current !== undefined;
  const set = (patch: Partial<FormState>) => setForm((value) => ({ ...value, ...patch }));
  const refresh = () => void queryClient.invalidateQueries({ queryKey: PLANNING_QUERY_KEY });
  const fieldError = (key: string): string | undefined => local[key] ?? error?.fields[key];

  const validate = (): Record<string, string> => {
    const problems: Record<string, string> = {};
    if (form.positionId === null) problems.positionId = 'Chọn chức vụ quy hoạch';
    if (form.departmentId === null) problems.departmentId = 'Chọn khoa/phòng quy hoạch';
    const years = validateYearRange(form.start, form.end);
    if (years.start) problems.termStartYear = years.start;
    if (years.end) problems.termEndYear = years.end;
    if (form.decisionNo.trim().length > DECISION_MAX) problems.decisionNo = `Số quyết định tối đa ${DECISION_MAX} ký tự`;
    return problems;
  };

  const submit = async () => {
    const problems = validate();
    setLocal(problems);
    setError(null);
    if (Object.keys(problems).length > 0) return;
    let patch: Partial<PlanningEntryInput> | null = null;
    if (current) {
      patch = diffOf(current, form);
      if (Object.keys(patch).length === 0) {
        toast.info('Không có thay đổi để lưu.');
        onClose();
        return;
      }
    }
    setBusy(true);
    try {
      if (current && patch) await updatePlanningEntry(employee.id, current.id, { ...patch, version: current.version });
      else await createPlanningEntry(employee.id, toPayload(form));
      refresh();
      toast.success(current ? 'Đã lưu quy hoạch' : 'Đã thêm quy hoạch');
      onClose();
    } catch (cause) {
      handleFailure(cause);
    } finally {
      setBusy(false);
    }
  };
  submitRef.current = submit;

  const handleFailure = (cause: unknown) => {
    const failure = toSubmitError(cause);
    if (failure.status === 409 && failure.code === 'VERSION_CONFLICT') return setConflict(true);
    if (isGateError(cause)) return toast.error(GATE_SAVE_MESSAGE, { label: 'Thử lại', onClick: () => void submitRef.current?.() });
    if (failure.status === 404) {
      refresh();
      toast.error(failure.message);
      return onClose();
    }
    if (failure.code === 'PLANNING_LIMIT') refresh();
    const fields = { ...failure.fields };
    if (failure.code === 'PLANNING_DUPLICATE') {
      // Báo ở cả hai ô vì cặp (chức vụ, khoa/phòng) mới là thứ bị trùng.
      fields.positionId = failure.message;
      fields.departmentId = failure.message;
    }
    setError({ ...failure, fields });
  };

  const reload = async () => {
    if (!current) return;
    setReloading(true);
    try {
      const fresh = (await fetchEmployeePlanning(employee.id)).find((candidate) => candidate.id === current.id);
      refresh();
      if (!fresh) {
        toast.error('Không tìm thấy mục quy hoạch');
        return onClose();
      }
      setCurrent(fresh);
      setForm(toForm(fresh));
      setConflict(false);
      setError(null);
    } catch (cause) {
      setConflict(false);
      setError(toSubmitError(cause));
    } finally {
      setReloading(false);
    }
  };

  const general = error && (error.status === 0 || error.code === 'PLANNING_LIMIT' || Object.keys(error.fields).every((key) => !MAPPED_KEYS.includes(key)) || error.fields.employeeId) ? (error.fields.employeeId ?? error.message) : null;

  return (
    <>
      <Modal
        title={`${editing ? 'Sửa' : 'Thêm'} quy hoạch — ${employee.staffCode} — ${employee.fullName}`}
        size="md"
        busy={busy}
        onClose={onClose}
        footer={
          <>
            <Button onClick={onClose} disabled={busy}>Hủy</Button>
            <Button variant="primary" type="submit" form="planning-entry-form" loading={busy} loadingText="Đang lưu…">Lưu</Button>
          </>
        }
      >
        <form
          id="planning-entry-form"
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && event.currentTarget.contains(event.target as Node)) {
              event.preventDefault();
              void submit();
            }
          }}
        >
          <p className="text-sm text-ink-600">Trường có dấu <span className="text-danger-700">*</span> là bắt buộc.</p>
          {general && <p role="alert" className="rounded border border-danger-700 bg-danger-50 p-3 text-danger-700">{general}</p>}
          <PositionCombobox label="Chức vụ quy hoạch" mode="ranked" required clearable={false} value={form.positionId} error={fieldError('positionId')} onChange={(positionId) => set({ positionId })} />
          <DepartmentCombobox label="Khoa/phòng quy hoạch" required clearable={false} value={form.departmentId} error={fieldError('departmentId')} onChange={(departmentId) => set({ departmentId })} />
          <YearRangeInput
            start={form.start}
            end={form.end}
            errors={{ start: fieldError('termStartYear'), end: fieldError('termEndYear') }}
            onChange={({ start, end }) => set({ start, end })}
          />
          <Input
            label="Số quyết định"
            maxLength={DECISION_MAX}
            showCounter
            value={form.decisionNo}
            error={fieldError('decisionNo')}
            onChange={(event) => set({ decisionNo: event.target.value })}
          />
          <LibraryPicker value={form.library} error={fieldError('libraryFileId')} onChange={(library) => set({ library })} />
        </form>
      </Modal>
      {conflict && <VersionConflictDialog subject="mục quy hoạch" busy={reloading} onReload={() => void reload()} onKeep={() => setConflict(false)} />}
    </>
  );
}
