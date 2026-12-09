import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useForm, type Resolver } from 'react-hook-form';
import { GATE_SAVE_MESSAGE, isApiError, isGateError } from '../../api/client';
import { createEmployee, employeeQueryKey, fetchEmployee, updateEmployee, type EmployeeDetail } from '../../api/employees';
import { errorMessage } from '../../api/errors';
import { useFunctions } from '../../api/functions';
import { PLANNING_MAX_ENTRIES, useLoadedPlanningCount } from '../../api/planning';
import { useEmployeeCourses } from '../../api/training';
import { useLoadedRecordLists } from '../../api/records';
import { useIsAdmin } from '../../auth/AuthProvider';
import { Badge } from '../../components/ui/Badge';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Card } from '../../components/ui/Card';
import { ErrorState, SkeletonCard } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { PhotoUpload } from '../../components/ui/PhotoUpload';
import { panelId, tabId, Tabs, type TabItem } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/Toast';
import { useUnsavedChangesGuard } from '../../components/ui/UnsavedChangesGuard';
import { VersionConflictDialog } from '../../components/ui/VersionConflictDialog';
import { countPendingPosition } from '../../features/dynamic/pendingPosition';
import { RecordTab } from '../../features/dynamic/RecordTab';
import { ResourceNotFound } from '../errors/ErrorPages';
import { ChangeStaffCodeDialog } from './ChangeStaffCodeDialog';
import { useDeepLinkTab } from './deepLink';
import { EmployeeField, fieldDomId, gridClass } from './EmployeeFields';
import { FormSection, SectionNav } from './FormSection';
import { PlanningTab } from './planning/PlanningTab';
import { TrainingTab } from './training/TrainingTab';
import {
  ALL_FIELDS,
  buildEmployeeSchema,
  cleanStaffCode,
  INFO_TABS,
  isVersionConflict,
  splitServerErrors,
  STAFF_CODE_MAX,
  tabOfField,
  toFormValues,
  toPayload,
  type EmployeeFormValues,
} from './employeeForm';

const TAB_PREFIX = 'employee-form';
const KNOWN_KEYS: ReadonlySet<string> = new Set(['staffCode', ...ALL_FIELDS.map((spec) => spec.key)]);
const FIELD_ORDER = ['staffCode', ...ALL_FIELDS.map((spec) => spec.key)];
const FUNCTION_TAB_HINT = 'Lưu hồ sơ trước khi thêm dữ liệu này.';
const PLANNING_TAB = 'planning';
const TRAINING_TAB = 'training';
const TRAINING_TAB_HINT = 'Lưu hồ sơ trước khi thêm lớp đào tạo.';
const FUNCTION_TAB_GUIDE = 'Hãy nhập thông tin chung ở 2 tab "Thông tin" rồi bấm Lưu. Sau khi lưu, tab này sẽ mở để nhập dữ liệu.';
const PLANNING_TAB_GUIDE = 'Hãy nhập thông tin chung ở 2 tab "Thông tin" rồi bấm Lưu. Sau khi lưu, tab Quy hoạch sẽ mở.';
const PLANNING_TAB_HINT = 'Lưu hồ sơ trước khi thêm quy hoạch.';
const STATIC_TABS = ['info1', 'info2', TRAINING_TAB, PLANNING_TAB] as const;

/** `/employees/new` và `/employees/:id/edit`. */
export function EmployeeEditPage() {
  const { id } = useParams();
  if (id === undefined) return <EmployeeForm mode="create" />;
  return <EmployeeEditLoader id={Number(id)} />;
}

function EmployeeEditLoader({ id }: { id: number }) {
  const query = useQuery({ queryKey: employeeQueryKey(id), queryFn: () => fetchEmployee(id), enabled: Number.isInteger(id) && id > 0 });
  if (!Number.isInteger(id) || id <= 0 || (isApiError(query.error) && query.error.status === 404)) {
    return <ResourceNotFound title="Không tìm thấy hồ sơ" description="Hồ sơ không tồn tại hoặc đã bị xóa." />;
  }
  if (query.isError) return <ErrorState title="Không tải được hồ sơ" error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) {
    return (
      <>
        <PageHeader title="Sửa hồ sơ nhân sự" breadcrumb={[{ label: 'Nhân sự' }, { label: 'Danh sách' }, { label: 'Chỉnh sửa' }]} />
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <span className="sr-only">Đang tải dữ liệu…</span>
          <SkeletonCard lines={2} />
          <SkeletonCard lines={6} />
          <SkeletonCard lines={6} />
        </div>
      </>
    );
  }
  return <EmployeeForm key={query.data.id} mode="edit" initial={query.data} />;
}

type Mode = 'create' | 'edit';

function EmployeeForm({ mode, initial }: { mode: Mode; initial?: EmployeeDetail }) {
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isAdmin = useIsAdmin();
  const functions = useFunctions();
  const schema = useMemo(() => buildEmployeeSchema(mode), [mode]);

  const [employee, setEmployee] = useState<EmployeeDetail | undefined>(initial);
  const baseline = useRef<EmployeeFormValues | null>(initial ? toFormValues(initial) : null);
  const form = useForm<EmployeeFormValues>({
    defaultValues: toFormValues(initial),
    resolver: zodResolver(schema) as unknown as Resolver<EmployeeFormValues>,
    mode: 'onBlur',
    reValidateMode: 'onChange',
  });
  const { handleSubmit, register, reset, setError, setValue, watch, formState } = form;
  const { errors, isDirty, isSubmitting } = formState;

  const [tab, setTab] = useState<string>('info1');
  const [visited, setVisited] = useState<Set<string>>(() => new Set(['info1']));
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [changingCode, setChangingCode] = useState(false);
  const [focusKey, setFocusKey] = useState<{ key: string } | null>(null);
  const invalidDates = useRef(new Set<string>());
  const guard = useUnsavedChangesGuard(isDirty);

  const staffCodeValue = watch('staffCode') as string;
  const fullNameValue = watch('fullName') as string;
  const errorKeys = FIELD_ORDER.filter((key) => errors[key]);

  useEffect(() => {
    if (!focusKey) return;
    document.getElementById(fieldDomId(focusKey.key))?.focus();
  }, [focusKey]);

  const focusFirstError = (keys: string[]) => {
    const first = keys[0];
    if (!first) return;
    changeTab(tabOfField(first));
    setFocusKey({ key: first });
  };

  const onDateValidity = (key: string, valid: boolean) => {
    if (valid) invalidDates.current.delete(key);
    else invalidDates.current.add(key);
  };

  const applyServerError = (error: unknown) => {
    const { fields, general } = splitServerErrors(error, KNOWN_KEYS);
    for (const [key, message] of Object.entries(fields)) setError(key, { type: 'server', message });
    setGeneralError(general);
    focusFirstError(FIELD_ORDER.filter((key) => key in fields));
  };

  const onValid = async (values: EmployeeFormValues) => {
    if (invalidDates.current.size > 0) {
      const key = FIELD_ORDER.find((candidate) => invalidDates.current.has(candidate)) as string;
      setError(key, { type: 'manual', message: 'Ngày không hợp lệ (dd/MM/yyyy)' });
      focusFirstError([key]);
      return;
    }
    setGeneralError(null);
    try {
      if (mode === 'create') {
        const created = await createEmployee({ staffCode: cleanStaffCode(values.staffCode as string), ...toPayload(values, null) });
        queryClient.setQueryData(employeeQueryKey(created.id), created);
        void queryClient.invalidateQueries({ queryKey: ['employees'] });
        reset(toFormValues(created));
        toast.success(`Đã lưu hồ sơ ${created.staffCode} — ${created.fullName}`);
        guard.bypass(() => navigate(`/employees/${created.id}/edit`, { replace: true }));
        return;
      }
      const current = employee as EmployeeDetail;
      const payload = toPayload(values, baseline.current);
      if (Object.keys(payload).length === 0) {
        toast.info('Không có thay đổi để lưu.');
        return;
      }
      const updated = await updateEmployee(current.id, { ...payload, version: current.version });
      acceptSaved(updated);
      toast.success(`Đã lưu hồ sơ ${updated.staffCode} — ${updated.fullName}`);
    } catch (cause) {
      if (isVersionConflict(cause)) setConflict(true);
      else if (isGateError(cause)) toast.error(GATE_SAVE_MESSAGE, { label: 'Thử lại', onClick: () => void submitForm() });
      else applyServerError(cause);
    }
  };

  /** Cập nhật cache + trạng thái form sau khi hồ sơ được lưu hoặc tải lại. */
  const acceptSaved = (saved: EmployeeDetail) => {
    queryClient.setQueryData(employeeQueryKey(saved.id), saved);
    void queryClient.invalidateQueries({ queryKey: ['employees'] });
    setEmployee(saved);
    baseline.current = toFormValues(saved);
    reset(baseline.current);
  };

  const reloadEmployee = async () => {
    if (!employee) return;
    setReloading(true);
    try {
      acceptSaved(await fetchEmployee(employee.id));
      setConflict(false);
      setGeneralError(null);
    } catch (cause) {
      setGeneralError(errorMessage(cause));
      setConflict(false);
    } finally {
      setReloading(false);
    }
  };

  const onStaffCodeChanged = (updated: EmployeeDetail) => {
    setChangingCode(false);
    queryClient.setQueryData(employeeQueryKey(updated.id), updated);
    void queryClient.invalidateQueries({ queryKey: ['employees'] });
    setEmployee(updated);
    if (baseline.current) baseline.current = { ...baseline.current, staffCode: updated.staffCode };
    form.resetField('staffCode', { defaultValue: updated.staffCode });
    toast.success(`Đã đổi Mã CBVC thành ${updated.staffCode}`);
  };

  const definitions = functions.data ?? [];
  const lists = useLoadedRecordLists(employee?.id ?? 0, employee ? definitions.map((definition) => definition.id) : []);
  const planningCount = useLoadedPlanningCount(employee?.id ?? 0);
  const trainingCourses = useEmployeeCourses(employee?.id ?? 0, employee !== undefined);
  const functionTabs: TabItem[] = definitions.map((definition) => {
    const records = lists.get(definition.id);
    const warn = records && countPendingPosition(definition, records) > 0 ? ' ⚠' : '';
    return {
      key: `fn-${definition.id}`,
      label: records === undefined ? definition.name : `${definition.name} (${records.length})${warn}`,
      disabled: mode === 'create',
      title: mode === 'create' ? FUNCTION_TAB_HINT : undefined,
    };
  });
  const tabItems: TabItem[] = [
    ...INFO_TABS.map((info) => ({ key: info.key, label: info.label, hasError: errorKeys.some((key) => tabOfField(key) === info.key) })),
    ...functionTabs,
    {
      key: TRAINING_TAB,
      label: trainingCourses.data ? `Đào tạo, bồi dưỡng (${trainingCourses.data.length})` : 'Đào tạo, bồi dưỡng',
      disabled: mode === 'create',
      title: mode === 'create' ? TRAINING_TAB_HINT : undefined,
    },
    {
      key: PLANNING_TAB,
      label: planningCount === undefined ? 'Quy hoạch' : `Quy hoạch (${planningCount}/${PLANNING_MAX_ENTRIES})`,
      disabled: mode === 'create',
      title: mode === 'create' ? PLANNING_TAB_HINT : undefined,
    },
  ];
  const onInfoTab = tab === 'info1' || tab === 'info2';
  const changeTab = (key: string) => {
    setTab(key);
    setVisited((current) => new Set(current).add(key));
  };
  const deepRecord = useDeepLinkTab({ staticTabs: STATIC_TABS, definitions, ready: functions.isSuccess, enabled: mode === 'edit' && employee !== undefined, onTab: changeTab });

  const title = mode === 'create' ? 'Thêm nhân sự mới' : `${employee?.staffCode ?? ''} — ${employee?.fullName ?? ''}`;
  const staffCodeError = errors.staffCode?.message as string | undefined;
  const editing = mode === 'edit';

  const submitForm = handleSubmit(onValid, (invalid) => focusFirstError(FIELD_ORDER.filter((key) => key in invalid)));

  return (
    <FormProvider {...form}>
      <PageHeader
        title={title}
        breadcrumb={
          editing && employee
            ? [{ label: 'Nhân sự' }, { label: 'Danh sách', to: '/employees' }, { label: title, to: `/employees/${employee.id}` }, { label: 'Chỉnh sửa' }]
            : [{ label: 'Nhân sự' }, { label: 'Danh sách', to: '/employees' }, { label: 'Thêm nhân sự' }]
        }
        meta={editing && employee && <Badge tone={employee.status === 'WORKING' ? 'success' : 'neutral'} dot={employee.status === 'WORKING'}>{employee.status === 'WORKING' ? 'Đang làm việc' : 'Đã nghỉ việc'}</Badge>}
        actions={
          editing && isAdmin ? (
            <Button onClick={() => setChangingCode(true)}>
              Đổi mã
            </Button>
          ) : undefined
        }
      />
      <Card className="mb-4 p-4">
        <PhotoUpload
          layout="avatar"
          employeeId={employee?.id ?? null}
          photoUrl={employee?.photoUrl ?? null}
          fullName={fullNameValue ?? ''}
          onUploaded={() => employee && void queryClient.invalidateQueries({ queryKey: employeeQueryKey(employee.id) })}
        />
      </Card>
      <div>
        <div className="min-w-0 flex-1">
          <Tabs label="Nhóm thông tin hồ sơ" idPrefix={TAB_PREFIX} items={tabItems} value={tab} onChange={changeTab} onDisabledClick={(key) => toast.info(key === PLANNING_TAB ? PLANNING_TAB_GUIDE : FUNCTION_TAB_GUIDE)} />

          {/* Form chỉ bọc các tab thông tin chung; tab chức năng (có form/hộp thoại riêng) nằm ngoài để sự kiện submit/phím không lan sang đây. */}
          <form
            noValidate
            aria-label="Hồ sơ nhân sự"
            hidden={!onInfoTab}
            onSubmit={(event) => void submitForm(event)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                event.preventDefault();
                void submitForm();
              }
            }}
          >
            <div className="flex flex-col gap-4 pt-4">
            {generalError && <Callout tone="danger">{generalError}</Callout>}
            {errorKeys.length > 0 && (
              <Callout tone="danger" title={`Có ${errorKeys.length} lỗi cần sửa`}>
                <ul className="mt-1 list-inside list-disc">
                  {errorKeys.map((key) => (
                    <li key={key}>
                      <button type="button" className="underline" onClick={() => focusFirstError([key])}>
                        {ALL_FIELDS.find((spec) => spec.key === key)?.label ?? 'Mã CBVC'}
                      </button>
                      : {errors[key]?.message as string}
                    </li>
                  ))}
                </ul>
              </Callout>
            )}
            {INFO_TABS.map((info) => (
              <div key={info.key} role="tabpanel" id={panelId(TAB_PREFIX, info.key)} aria-labelledby={tabId(TAB_PREFIX, info.key)} hidden={tab !== info.key} className="flex gap-6">
                <SectionNav items={info.groups.map((group, index) => ({ id: `${info.key}-${index}`, title: group.title, hasError: group.fields.some((spec) => errors[spec.key]) }))} />
                <div className="flex min-w-0 flex-1 flex-col gap-4">
                  {info.groups.map((group, index) => (
                    <FormSection key={group.title} id={`${info.key}-${index}`} title={group.title}>
                      <div className={gridClass()}>
                        {info.key === 'info1' && index === 0 && (
                          <Input
                            {...register('staffCode', { onBlur: (event) => setValue('staffCode', cleanStaffCode(event.target.value), { shouldDirty: true }) })}
                            id={fieldDomId('staffCode')}
                            label="Mã CBVC"
                            required
                            maxLength={STAFF_CODE_MAX}
                            showCounter={!editing}
                            value={staffCodeValue ?? ''}
                            readOnly={editing}
                            error={staffCodeError}
                            hint={editing ? (isAdmin ? undefined : 'Chỉ quản trị viên được đổi Mã CBVC.') : 'Duy nhất, không phân biệt hoa/thường, không dùng lại kể cả khi hồ sơ đã xóa.'}
                            className="font-mono uppercase"
                          />
                        )}
                        {info.key === 'info1' && index === 0 && staffCodeError?.includes('Thùng rác') && isAdmin && (
                          <Link to="/admin/trash?entity=employee" className="self-end pb-2 text-primary-700 hover:underline">
                            Mở Thùng rác
                          </Link>
                        )}
                        {group.fields.map((spec) => (
                          <EmployeeField key={spec.key} spec={spec} onDateValidity={onDateValidity} />
                        ))}
                      </div>
                    </FormSection>
                  ))}
                </div>
              </div>
            ))}
            <div className="sticky bottom-3 z-10 flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-4 py-2 shadow-md">
              <p className="text-sm text-ink-600 max-sm:hidden">Trường có dấu <span className="text-danger-700">*</span> là bắt buộc.</p>
              <div className="flex gap-2 max-sm:w-full [&>*]:max-sm:flex-1">
                <Button onClick={() => navigate('/employees')}>Hủy</Button>
                {editing && employee && <Button onClick={() => navigate(`/employees/${employee.id}`)}>Xem hồ sơ</Button>}
                <Button type="submit" variant="primary" loading={isSubmitting} loadingText="Đang lưu…">
                  Lưu
                </Button>
              </div>
            </div>
            </div>
          </form>

          {employee &&
            definitions
              .filter((definition) => visited.has(`fn-${definition.id}`))
              .map((definition) => {
                const key = `fn-${definition.id}`;
                return (
                  <div key={key} role="tabpanel" id={panelId(TAB_PREFIX, key)} aria-labelledby={tabId(TAB_PREFIX, key)} hidden={tab !== key} className="pt-4">
                    <RecordTab employeeId={employee.id} employee={employee} definition={definition} openRecordId={deepRecord?.functionId === definition.id ? deepRecord.recordId : undefined} />
                  </div>
                );
              })}
          {employee && visited.has(TRAINING_TAB) && (
            <div role="tabpanel" id={panelId(TAB_PREFIX, TRAINING_TAB)} aria-labelledby={tabId(TAB_PREFIX, TRAINING_TAB)} hidden={tab !== TRAINING_TAB} className="pt-4">
              <TrainingTab employee={employee} />
            </div>
          )}
          {employee && visited.has(PLANNING_TAB) && (
            <div role="tabpanel" id={panelId(TAB_PREFIX, PLANNING_TAB)} aria-labelledby={tabId(TAB_PREFIX, PLANNING_TAB)} hidden={tab !== PLANNING_TAB} className="pt-4">
              <PlanningTab employee={employee} />
            </div>
          )}
          {!onInfoTab && employee && (
            <div className="mt-4 flex justify-end gap-2 border-t border-line py-3">
              <Button onClick={() => navigate(`/employees/${employee.id}`)}>Xem hồ sơ</Button>
            </div>
          )}
        </div>
      </div>

      {conflict && <VersionConflictDialog subject="hồ sơ" busy={reloading} onReload={() => void reloadEmployee()} onKeep={() => setConflict(false)} />}
      {changingCode && employee && (
        <ChangeStaffCodeDialog
          employee={employee}
          onClose={() => setChangingCode(false)}
          onChanged={onStaffCodeChanged}
          onVersionConflict={() => {
            setChangingCode(false);
            setConflict(true);
          }}
        />
      )}
      {guard.dialog}
    </FormProvider>
  );
}
