import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { GATE_SAVE_MESSAGE, isApiError, isGateError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { useLookupItems } from '../../api/lookups';
import {
  BULK_MAX_EMPLOYEES, createCourse, createCoursesBulk, getCourse, TRAINING_TYPE_LOOKUP, trainingKeys, updateCourse,
  type CreateCourseBody, type TrainingCourse,
} from '../../api/training';
import { useIsAdmin } from '../../auth/AuthProvider';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Checkbox } from '../../components/ui/Checkbox';
import { Combobox } from '../../components/ui/Combobox';
import { ConfirmDeleteDialog } from '../../components/ui/ConfirmDeleteDialog';
import { DateInput } from '../../components/ui/DateInput';
import { Drawer } from '../../components/ui/Drawer';
import { ErrorState, Skeleton } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Switch } from '../../components/ui/Switch';
import { useToast } from '../../components/ui/Toast';
import { VersionConflictDialog } from '../../components/ui/VersionConflictDialog';
import { toFormValues, toRecordData, type FieldValue, type RecordFormValues } from '../../features/dynamic/buildZod';
import { useDependentOptions } from '../../features/dynamic/useDependentOptions';
import { EmployeeMultiPicker, EmployeePicker, employeeLabel, type PickedEmployee } from './EmployeePicker';
import { LinkDataSection } from './LinkDataSection';
import { BLANK_SCOPE_COST, scopeCostPayload, ScopeCostSection, validateScopeCost, type ScopeCostValues } from './ScopeCostSection';
import { isAutoFilled, useLinkTarget, validateLinkValues } from './linkTarget';

export const CLASS_NAME_MAX = 300;
const MIN_DATE = '1950-01-01';
const MAX_DATE = '2100-12-31';
const BAD_DATE_MESSAGE = 'Ngày không hợp lệ (từ 01/01/1950 đến 31/12/2100)';
const FOREIGN_END_HINT = 'Lớp nước ngoài cần ngày kết thúc để tính nhóm thời gian (dưới 1 tháng / 1–12 tháng / trên 1 năm).';
const GONE_MESSAGE = 'Lớp hoặc nhân sự này không còn tồn tại.';
const TYPE_CHANGED_NOTICE = 'Đã đổi loại hình: các trường văn bằng được cập nhật theo loại mới.';
const LINK_UNAVAILABLE = 'TRAINING_LINK_UNAVAILABLE';
const VERSION_CONFLICT = 'VERSION_CONFLICT';
const FIXED_KEYS = ['employeeId', 'typeItemId', 'className', 'startDate', 'endDate', 'schoolName', 'cost', 'dossierDate', 'completed', 'scope', 'foreignContent', 'costOther', 'note'] as const;
const DATE_KEYS = ['startDate', 'endDate', 'dossierDate'] as const;
const NO_FIELDS: never[] = [];
const BULK_CONFIRM_FROM = 10;
const BULK_LISTED_ERRORS = 5;
const EMPLOYEE_ROW_KEY = /^employeeIds\.(\d+)$/;
const NO_PEOPLE = 'Hãy chọn ít nhất 1 người';

interface FixedValues extends ScopeCostValues {
  typeItemId: number | null;
  className: string;
  startDate: string;
  endDate: string;
  schoolName: string;
  dossierDate: string;
  completed: boolean;
}

/** Thêm mới: phạm vi mặc định "Trong nước" (GA5). */
const BLANK: FixedValues = { typeItemId: null, className: '', startDate: '', endDate: '', schoolName: '', dossierDate: '', completed: true, ...BLANK_SCOPE_COST };

const fixedFromCourse = (course: TrainingCourse): FixedValues => ({
  typeItemId: course.type.id,
  className: course.className,
  startDate: course.startDate ?? '',
  endDate: course.endDate ?? '',
  schoolName: course.schoolName ?? '',
  cost: course.cost === null ? '' : String(course.cost),
  dossierDate: course.dossierDate ?? '',
  completed: course.completed,
  scope: course.scope,
  foreignContent: course.foreignContent,
  costOther: course.costOther === null ? '' : String(course.costOther),
  note: course.note ?? '',
});

/** Lỗi các ô cố định (khóa API). `linkData.<khóa>` do khối văn bằng kiểm tra riêng. */
export function validateFixed(values: FixedValues, employee: PickedEmployee | null): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!employee) errors.employeeId = 'Hãy chọn nhân sự';
  if (values.typeItemId === null) errors.typeItemId = 'Hãy chọn loại hình';
  const name = values.className.trim();
  if (!name) errors.className = 'Hãy nhập tên lớp';
  else if (name.length > CLASS_NAME_MAX) errors.className = `Tên lớp tối đa ${CLASS_NAME_MAX} ký tự`;
  if (values.startDate && values.endDate && values.endDate < values.startDate) errors.endDate = 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu';
  return { ...errors, ...validateScopeCost(values) };
}

export interface TrainingFormDrawerProps {
  mode: 'create' | 'edit';
  /** Bắt buộc khi `mode = 'edit'`. */
  courseId?: number;
  /** Nhân sự cố định (mở từ hồ sơ hoặc `?employeeId=`): hiện "Mã — Họ tên", không đổi được. */
  employee?: PickedEmployee;
  /** Mã loại hình chọn sẵn khi thêm (`CHUYEN_MON`, …). */
  presetTypeCode?: string;
  onClose: () => void;
  /** Sau khi lưu thành công (đã làm mới cache và hiện toast); `unchanged` khi máy chủ không thấy thay đổi. */
  onSaved?: (course: TrainingCourse, outcome: 'created' | 'updated' | 'unchanged') => void;
  /** Sau khi ADMIN xóa lớp từ chân Drawer (đã làm mới cache); Drawer tự đóng. */
  onDeleted?: () => void;
}

/**
 * Ngăn kéo thêm/sửa lớp đào tạo, bồi dưỡng (UI-SPEC 22.4). Khối "Thông tin văn bằng/chứng chỉ" đổi theo loại hình;
 * lỗi 400 vào đúng ô (`linkData.<khóa>` vào ô văn bằng); dùng chung ở `/training` và trong hồ sơ.
 */
export function TrainingFormDrawer({ mode, courseId, employee, presetTypeCode, onClose, onSaved, onDeleted }: TrainingFormDrawerProps) {
  const editing = mode === 'edit';
  const toast = useToast();
  const navigate = useNavigate();
  const isAdmin = useIsAdmin();
  const queryClient = useQueryClient();
  const typeItems = useLookupItems(TRAINING_TYPE_LOOKUP);
  const courseQuery = useQuery({ queryKey: trainingKeys.one(courseId ?? 0), queryFn: () => getCourse(courseId as number), enabled: editing, retry: false, staleTime: 0, gcTime: 0 });
  const loaded = courseQuery.data;

  const [values, setValues] = useState<FixedValues | null>(editing ? null : BLANK);
  const [picked, setPicked] = useState<PickedEmployee | null>(employee ?? null);
  const [overrides, setOverrides] = useState<RecordFormValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [linkUnavailable, setLinkUnavailable] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const [typeNotice, setTypeNotice] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [presetDone, setPresetDone] = useState(false);
  const [multi, setMulti] = useState(false);
  const [people, setPeople] = useState<PickedEmployee[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [confirmMulti, setConfirmMulti] = useState(false);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const invalidDates = useRef(new Set<string>());
  const formRef = useRef<HTMLFormElement>(null);
  const focusedRef = useRef(false);

  // Sửa lớp: điền form một lần khi dữ liệu về (nhân sự khóa theo lớp).
  if (editing && values === null && loaded) {
    setValues(fixedFromCourse(loaded));
    setPicked({ id: loaded.employeeId, staffCode: loaded.staffCode, fullName: loaded.fullName });
  }

  // Thêm lớp: chọn sẵn loại hình theo mã khi danh mục loại hình đã tải.
  useEffect(() => {
    if (editing || presetDone || !presetTypeCode || !typeItems.data) return;
    const preset = typeItems.data.find((item) => item.code === presetTypeCode && item.isActive && !item.deleted);
    setPresetDone(true);
    if (preset) setValues((current) => (current && current.typeItemId === null ? { ...current, typeItemId: preset.id } : current));
  }, [editing, presetDone, presetTypeCode, typeItems.data]);

  const form = values ?? BLANK;
  const typeCode = typeItems.data?.find((item) => item.id === form.typeItemId)?.code ?? (loaded && loaded.type.id === form.typeItemId ? loaded.type.code : null);
  const typeName = typeItems.data?.find((item) => item.id === form.typeItemId)?.name ?? loaded?.type.name ?? '';
  const linkState = useLinkTarget(form.typeItemId === null ? null : typeCode);
  const fields = linkState.kind === 'ready' ? linkState.fields : NO_FIELDS;
  const initialLink = useMemo(() => toFormValues(fields, loaded?.linkData ?? {}), [fields, loaded]);
  const linkValues = useMemo<RecordFormValues>(() => ({ ...initialLink, ...overrides }), [initialLink, overrides]);
  const dependent = useDependentOptions(fields, {
    getValues: () => linkValues,
    setValue: (key, value) => setOverrides((current) => ({ ...current, [key]: value })),
  });

  const course = { className: form.className, startDate: form.startDate, endDate: form.endDate, schoolName: form.schoolName };
  const blocked = linkState.kind === 'no-target' && form.completed;
  const ready = values !== null && !typeItems.isPending && (editing || !presetTypeCode || presetDone);
  const errorCount = Object.keys(errors).length + Object.keys(rowErrors).length;
  /** Chỉ thêm mới mở từ `/training` (nhân sự chưa khóa) mới thêm được cho nhiều người. */
  const canMulti = !editing && employee === undefined;
  const saveLabel = multi && people.length >= 2 ? `Lưu cho ${people.length} người` : 'Lưu';

  // Focus vào ô đầu tiên chưa khóa sau khi form sẵn sàng (Nhân sự → Loại hình → Tên lớp).
  useEffect(() => {
    if (!ready || focusedRef.current) return;
    focusedRef.current = true;
    const id = !employee && !editing ? 'training-employee' : form.typeItemId === null ? 'training-type' : 'training-class-name';
    document.getElementById(id)?.focus();
    // Chỉ chạy một lần khi form sẵn sàng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const clearError = (key: string) => setErrors((current) => (key in current ? Object.fromEntries(Object.entries(current).filter(([k]) => k !== key)) : current));
  const patch = (change: Partial<FixedValues>, errorKey?: string) => {
    setTouched(true);
    setValues((current) => ({ ...(current ?? BLANK), ...change }));
    if (errorKey) clearError(errorKey);
  };
  /** Đổi giá trị khối "Phạm vi & kinh phí"; `silent` (định dạng lại số khi vào/ra ô) không bật "chưa lưu". */
  const patchScopeCost = (change: Partial<ScopeCostValues>, errorKey?: string, silent = false) => {
    if (silent) setValues((current) => (current ? { ...current, ...change } : current));
    else patch(change, errorKey);
  };
  const dateChange = (key: (typeof DATE_KEYS)[number]) => (next: string, valid: boolean) => {
    if (valid) invalidDates.current.delete(key);
    else invalidDates.current.add(key);
    patch({ [key]: next } as Partial<FixedValues>, key);
  };

  const toggleMulti = (on: boolean) => {
    if (on) {
      setPeople(picked ? [picked] : []);
      setMulti(true);
      setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== 'employeeId')));
      window.setTimeout(() => document.getElementById('training-employee')?.focus(), 0);
    } else if (people.length > 1) setConfirmMulti(true);
    else leaveMulti(people.slice(0, 1));
  };
  const leaveMulti = (keep: PickedEmployee[]) => {
    setMulti(false);
    setConfirmMulti(false);
    setPicked(keep[0] ?? null);
    setPeople([]);
    setRowErrors({});
    setBulkNotice(null);
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== 'employeeId')));
  };

  const requestClose = () => {
    if (saving) return;
    if (touched) setConfirmClose(true);
    else onClose();
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving || !values || blocked || linkState.kind === 'loading') return;
    setGeneralError(null);
    setLinkUnavailable(null);
    setRowErrors({});
    setBulkNotice(null);
    const found = validateFixed(values, multi ? (people[0] ?? null) : picked);
    if (multi && found.employeeId) found.employeeId = NO_PEOPLE;
    for (const key of DATE_KEYS) if (invalidDates.current.has(key) && !found[key]) found[key] = BAD_DATE_MESSAGE;
    if (linkState.kind === 'ready') {
      const linkErrors = validateLinkValues(linkState.fields, linkState.mapped, course, values.completed, linkValues);
      for (const [key, message] of Object.entries(linkErrors)) found[`linkData.${key}`] = message;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) {
      window.setTimeout(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    if (multi && people.length >= BULK_CONFIRM_FROM && !confirmBulk) {
      setConfirmBulk(true);
      return;
    }
    setConfirmBulk(false);
    await save(values);
  };

  const buildLinkData = (): Record<string, unknown> | undefined => {
    if (linkState.kind === 'none') return {};
    if (linkState.kind !== 'ready') return undefined;
    const editable = linkState.fields.filter((field) => !isAutoFilled(field, linkState.mapped, course));
    return toRecordData(editable, linkValues);
  };

  const save = async (current: FixedValues) => {
    const linkData = buildLinkData();
    const body: Omit<CreateCourseBody, 'employeeId'> = {
      typeItemId: current.typeItemId as number,
      className: current.className.trim(),
      startDate: current.startDate || null,
      endDate: current.endDate || null,
      schoolName: current.schoolName.trim() || null,
      ...scopeCostPayload(current),
      dossierDate: current.dossierDate || null,
      completed: current.completed,
      ...(linkData === undefined ? {} : { linkData }),
    };
    setSaving(true);
    try {
      if (multi) {
        await createCoursesBulk({ ...body, employeeIds: people.map((person) => person.id) });
        afterBulkSave(body.className, people.length);
        return;
      }
      const saved = editing && loaded
        ? await updateCourse(loaded.id, { ...body, version: loaded.version })
        : await createCourse({ ...body, employeeId: (picked as PickedEmployee).id });
      afterSave(saved);
    } catch (cause) {
      handleError(cause);
    } finally {
      setSaving(false);
    }
  };

  const afterSave = (saved: TrainingCourse) => {
    const unchanged = editing && loaded !== undefined && saved.version === loaded.version;
    const outcome = unchanged ? 'unchanged' : editing ? 'updated' : 'created';
    void queryClient.invalidateQueries({ queryKey: trainingKeys.all });
    void queryClient.invalidateQueries({ queryKey: trainingKeys.linkConfig });
    void queryClient.invalidateQueries({ queryKey: ['records'] });
    if (unchanged) toast.success('Không có thay đổi');
    else {
      const link = saved.linkStatus === 'LINKED' && saved.linkedRecord ? ` Đã ghi vào ${saved.linkedRecord.functionName}.` : '';
      toast.success(`${editing ? 'Đã lưu lớp' : 'Đã thêm lớp'} "${saved.className}".${link}`);
    }
    onSaved?.(saved, outcome);
    onClose();
  };

  const afterBulkSave = (className: string, count: number) => {
    void queryClient.invalidateQueries({ queryKey: trainingKeys.all });
    void queryClient.invalidateQueries({ queryKey: trainingKeys.linkConfig });
    void queryClient.invalidateQueries({ queryKey: ['records'] });
    toast.info(`Đã thêm lớp "${className}" cho ${count} người`, { label: 'Xem', onClick: () => navigate(`/training?q=${encodeURIComponent(className)}`) });
    onClose();
  };

  /** 400 của thêm hàng loạt: lỗi theo người (`employeeIds.<i>`) vào dòng tương ứng; không lớp nào được tạo. */
  const mapBulkErrors = (details: Record<string, string>) => {
    const perRow: Record<number, string> = {};
    const mapped: Record<string, string> = {};
    const leftover: string[] = [];
    let linkInvalid = false;
    for (const [key, message] of Object.entries(details)) {
      const row = EMPLOYEE_ROW_KEY.exec(key);
      if (row) perRow[Number(row[1])] = message;
      else if (key === 'employeeIds') mapped.employeeId = message;
      else if ((FIXED_KEYS as readonly string[]).includes(key) || key.startsWith('linkData.')) {
        mapped[key] = message;
        linkInvalid ||= key.startsWith('linkData.');
      } else leftover.push(message);
    }
    setRowErrors(perRow);
    setErrors(mapped);
    const listed = Object.entries(perRow).map(([index, message]) => ({ index: Number(index), message }));
    const lines = listed.slice(0, BULK_LISTED_ERRORS).map(({ index, message }) => {
      const person = people[index];
      return `Người thứ ${index + 1}${person ? ` (${employeeLabel(person)})` : ''}: ${message}`;
    });
    const more = listed.length > BULK_LISTED_ERRORS ? ` và ${listed.length - BULK_LISTED_ERRORS} người khác` : '';
    if (lines.length > 0) setBulkNotice(`Chưa tạo lớp nào. ${lines.join('. ')}${more}.`);
    else if (linkInvalid) setBulkNotice('Chưa tạo lớp nào vì thông tin văn bằng chưa hợp lệ.');
    setGeneralError(leftover.length > 0 ? leftover.join('. ') : null);
    window.setTimeout(() => {
      const first = listed[0] ? people[listed[0].index] : undefined;
      (first ? document.getElementById(`training-employee-row-${first.id}`) : formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]'))?.focus();
    }, 0);
  };

  const handleError = (cause: unknown) => {
    if (isGateError(cause)) {
      toast.error(GATE_SAVE_MESSAGE, { label: 'Thử lại', onClick: () => void submit() });
      return;
    }
    if (!isApiError(cause)) {
      setGeneralError(multi ? 'Chưa tạo lớp nào. Không kết nối được máy chủ — hãy thử lại.' : errorMessage(cause));
      return;
    }
    if (cause.status === 409 && cause.code === VERSION_CONFLICT) setConflict(true);
    else if (cause.status === 409 && cause.code === LINK_UNAVAILABLE) setLinkUnavailable(cause.message);
    else if (cause.status === 404 && multi) setGeneralError('Một số nhân sự không còn tồn tại. Hãy làm mới danh sách và chọn lại.');
    else if (cause.status === 404) setGone(true);
    else if (cause.status === 400 && multi) mapBulkErrors(cause.details);
    else if (cause.status === 400) {
      const mapped: Record<string, string> = {};
      const leftover: string[] = [];
      for (const [key, message] of Object.entries(cause.details)) {
        if ((FIXED_KEYS as readonly string[]).includes(key) || key.startsWith('linkData.')) mapped[key] = message;
        else leftover.push(message);
      }
      setErrors(mapped);
      setGeneralError(leftover.length > 0 ? leftover.join('. ') : Object.keys(mapped).length === 0 ? errorMessage(cause) : null);
      window.setTimeout(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
    } else setGeneralError(errorMessage(cause));
  };

  // Ctrl+S lưu (như nút Lưu), trừ khi đang mở hộp xác nhận (đóng/xóa).
  const dialogOpen = confirmClose || deleting || confirmMulti || confirmBulk;
  useEffect(() => {
    if (dialogOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        formRef.current?.requestSubmit();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dialogOpen]);

  const reload = async () => {
    setReloading(true);
    try {
      const fresh = await courseQuery.refetch();
      if (fresh.data) {
        setValues(fixedFromCourse(fresh.data));
        setOverrides({});
        setErrors({});
        setTouched(false);
        setConflict(false);
        setGeneralError(null);
      } else {
        setConflict(false);
        setGone(true);
      }
    } finally {
      setReloading(false);
    }
  };

  const title = editing ? 'Sửa lớp đào tạo, bồi dưỡng' : 'Thêm lớp đào tạo, bồi dưỡng';
  const typeOptions = (typeItems.data ?? []).map((item) => ({ value: item.id, label: item.name, isActive: item.isActive, deleted: item.deleted }));
  const loadingCourse = editing && !loaded && !courseQuery.isError;
  const notFound = editing && courseQuery.isError && isApiError(courseQuery.error) && courseQuery.error.status === 404;

  const body = (() => {
    if (gone || notFound) {
      return <Callout tone="danger" actions={<Button onClick={onClose}>Đóng</Button>}>{GONE_MESSAGE}</Callout>;
    }
    if (courseQuery.isError) {
      return <ErrorState title="Không tải được lớp." error={courseQuery.error} onRetry={() => void courseQuery.refetch()} />;
    }
    if (loadingCourse || !values) {
      return (
        <div aria-busy="true" className="space-y-3">
          <span className="sr-only">Đang tải lớp…</span>
          {[0, 1, 2, 3, 4].map((row) => <Skeleton key={row} className="h-9 w-full" />)}
        </div>
      );
    }
    return (
      <form ref={formRef} id="training-form" noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        {bulkNotice && <Callout tone="danger" role="alert">{bulkNotice}</Callout>}
        {generalError && <Callout tone="danger">{generalError}</Callout>}
        {linkUnavailable && (
          <Callout tone="warn" role="alert">
            <p>{linkUnavailable}</p>
            <p>Hoặc bỏ chọn "Đã hoàn thành" để lưu lớp mà chưa ghi vào hồ sơ.</p>
          </Callout>
        )}
        <fieldset className="rounded-md border border-line p-4">
          <legend className="px-1 font-semibold">Thông tin lớp</legend>
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {canMulti && (
                <div className="mb-1 flex justify-end">
                  <Switch label="Thêm cho nhiều người" checked={multi} disabled={saving} onChange={toggleMulti} />
                </div>
              )}
              {multi ? (
                <EmployeeMultiPicker
                  id="training-employee"
                  value={people}
                  max={BULK_MAX_EMPLOYEES}
                  error={errors.employeeId}
                  rowErrors={rowErrors}
                  onChange={(next) => { setTouched(true); setPeople(next); setRowErrors({}); clearError('employeeId'); }}
                />
              ) : (
                <EmployeePicker id="training-employee" value={picked} locked={editing || employee !== undefined} error={errors.employeeId} onChange={(next) => { setTouched(true); setPicked(next); clearError('employeeId'); }} />
              )}
              {multi && <p className="mt-1 text-xs text-ink-600">Mọi người trong danh sách nhận cùng thông tin lớp và cùng thông tin văn bằng.</p>}
            </div>
            <div className="sm:col-span-2">
              <Combobox
                id="training-type"
                label="Loại hình"
                required
                clearable={false}
                loading={typeItems.isPending}
                options={typeOptions}
                value={values.typeItemId}
                error={errors.typeItemId}
                onChange={(next) => {
                  const id = next === null ? null : Number(next);
                  if (id !== values.typeItemId) setTypeNotice(values.typeItemId !== null);
                  patch({ typeItemId: id }, 'typeItemId');
                }}
              />
              {typeNotice && <p role="status" className="mt-1 text-xs text-ink-600">{TYPE_CHANGED_NOTICE}</p>}
              {linkState.kind === 'ready' && !typeNotice && (
                <p className="mt-1 text-xs text-ink-600">Lớp loại này tự ghi vào "{linkState.row.target?.functionName}" của người học khi đã hoàn thành.</p>
              )}
            </div>
            <div className="sm:col-span-2">
              <Input id="training-class-name" label="Tên lớp" required maxLength={CLASS_NAME_MAX} value={values.className} error={errors.className} onChange={(event) => patch({ className: event.target.value }, 'className')} />
            </div>
            <DateInput id="training-start" label="Ngày bắt đầu" min={MIN_DATE} max={MAX_DATE} value={values.startDate} error={errors.startDate} onChange={dateChange('startDate')} />
            <DateInput id="training-end" label="Ngày kết thúc" min={MIN_DATE} max={MAX_DATE} value={values.endDate} error={errors.endDate} hint={values.scope === 'FOREIGN' && !values.endDate ? FOREIGN_END_HINT : undefined} onChange={dateChange('endDate')} />
            <div className="sm:col-span-2">
              <Input id="training-school" label="Tên trường" maxLength={CLASS_NAME_MAX} value={values.schoolName} error={errors.schoolName} onChange={(event) => patch({ schoolName: event.target.value }, 'schoolName')} />
            </div>
            <DateInput id="training-dossier" label="Ngày làm HS cử đi học" min={MIN_DATE} max={MAX_DATE} value={values.dossierDate} error={errors.dossierDate} onChange={dateChange('dossierDate')} />
            <div className="sm:col-span-2">
              <Checkbox id="training-completed" label="Đã hoàn thành" checked={values.completed} onChange={(checked) => patch({ completed: checked })} />
              <p className="text-xs text-ink-600">Bỏ chọn nếu lớp chưa học xong: lớp được lưu nhưng chưa ghi vào hồ sơ nhân sự.</p>
            </div>
          </div>
        </fieldset>
        <ScopeCostSection values={values} errors={errors} legacyScopeMissing={editing} onChange={patchScopeCost} />
        <LinkDataSection
          state={linkState}
          typeName={typeName}
          completed={values.completed}
          course={course}
          values={linkValues}
          errors={Object.fromEntries(Object.entries(errors).filter(([k]) => k.startsWith('linkData.')).map(([k, v]) => [k.slice('linkData.'.length), v]))}
          dependent={dependent}
          onChange={(key: string, value: FieldValue) => {
            setTouched(true);
            setOverrides((current) => ({ ...current, [key]: value }));
            clearError(`linkData.${key}`);
          }}
        />
        <p className="text-xs text-ink-600">Trường có dấu * là bắt buộc.</p>
      </form>
    );
  })();

  const showForm = values !== null && !gone && !notFound && !courseQuery.isError;
  return (
    <>
      <Drawer
        title={title}
        size="lg"
        busy={saving}
        closeOnOverlay={false}
        onClose={requestClose}
        footer={
          <>
            {isAdmin && editing && loaded && (
              <Button variant="danger-ghost" className="mr-auto" disabled={saving} onClick={() => setDeleting(true)}>Xóa lớp</Button>
            )}
            {errorCount > 0 && <p role="status" className="mr-auto self-center text-sm text-danger-700">Có {errorCount} lỗi cần sửa</p>}
            {blocked && <p className="mr-auto max-w-xs self-center text-xs text-ink-600">Bỏ chọn "Đã hoàn thành" để lưu lớp chưa ghi vào hồ sơ, hoặc nhờ quản trị viên cấu hình.</p>}
            <Button onClick={requestClose} disabled={saving}>Hủy</Button>
            <Button variant="primary" type="submit" form="training-form" loading={saving} loadingText={multi && people.length >= 2 ? `Đang lưu ${people.length} lớp…` : 'Đang lưu…'} disabled={!showForm || blocked || linkState.kind === 'loading'}>
              {saveLabel}
            </Button>
          </>
        }
      >
        {body}
      </Drawer>
      {conflict && <VersionConflictDialog subject="lớp" busy={reloading} onReload={() => void reload()} onKeep={() => setConflict(false)} />}
      {confirmClose && (
        <Modal
          title="Bạn có thay đổi chưa lưu"
          size="sm"
          role="alertdialog"
          onClose={() => setConfirmClose(false)}
          footer={
            <>
              <Button variant="danger-ghost" onClick={onClose}>Bỏ thay đổi</Button>
              <Button variant="primary" onClick={() => setConfirmClose(false)}>Tiếp tục sửa</Button>
            </>
          }
        >
          <p>Đóng lúc này sẽ bỏ các thay đổi chưa lưu của lớp.</p>
        </Modal>
      )}
      {confirmMulti && (
        <Modal
          title="Tắt chế độ nhiều người"
          size="sm"
          role="alertdialog"
          onClose={() => setConfirmMulti(false)}
          footer={
            <>
              <Button onClick={() => setConfirmMulti(false)}>Giữ lại tất cả</Button>
              <Button variant="primary" onClick={() => leaveMulti(people.slice(0, 1))}>Chỉ giữ người đầu</Button>
            </>
          }
        >
          <p>Chỉ giữ người đầu tiên ({people[0] ? people[0].staffCode : ''})? Những người còn lại sẽ bị bỏ khỏi danh sách.</p>
        </Modal>
      )}
      {confirmBulk && (
        <Modal
          title={`Tạo ${people.length} lớp?`}
          size="sm"
          role="alertdialog"
          onClose={() => setConfirmBulk(false)}
          footer={
            <>
              <Button onClick={() => setConfirmBulk(false)}>Hủy</Button>
              <Button variant="primary" onClick={() => formRef.current?.requestSubmit()}>Tạo {people.length} lớp</Button>
            </>
          }
        >
          <p>Hệ thống sẽ tạo {people.length} lớp "{form.className.trim()}", mỗi người một lớp. Nếu có lỗi ở bất kỳ người nào thì không lớp nào được tạo.</p>
        </Modal>
      )}
      {deleting && loaded && (
        <ConfirmDeleteDialog
          target={{ entity: 'trainingCourse', id: loaded.id }}
          title={`lớp "${loaded.className}"`}
          preface={
            loaded.linkedRecord
              ? `Bản ghi "${loaded.linkedRecord.functionName}" của người này (lấy từ lớp) cũng bị xóa.`
              : 'Lớp này không có bản ghi liên kết trong hồ sơ.'
          }
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            void queryClient.invalidateQueries({ queryKey: trainingKeys.all });
            void queryClient.invalidateQueries({ queryKey: trainingKeys.linkConfig });
            void queryClient.invalidateQueries({ queryKey: ['records'] });
            onDeleted?.();
            onClose();
          }}
        />
      )}
    </>
  );
}
