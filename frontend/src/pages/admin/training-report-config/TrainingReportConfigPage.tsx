import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { GATE_SAVE_MESSAGE, isApiError, isGateError } from '../../../api/client';
import { errorMessage } from '../../../api/errors';
import { useLookupItems } from '../../../api/lookups';
import { useSystemStatus } from '../../../api/system';
import { invalidateReports, putReportConfig, reportKeys, useReportConfig, type ReportConfig } from '../../../api/trainingReports';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { ErrorState, Skeleton } from '../../../components/ui/EmptyState';
import { useToast } from '../../../components/ui/Toast';
import { useUnsavedChangesGuard } from '../../../components/ui/UnsavedChangesGuard';
import { VersionConflictDialog } from '../../../components/ui/VersionConflictDialog';
import { isDirty, mapServerErrors, shortfalls, toDraft, toPutBody, parseHeadcount, type ConfigDraft, type MappedErrors, type TitleDraft } from './configDraft';
import { PeopleCards } from './PeopleCard';
import { TitlesCard } from './TitlesCard';
import { TypeGroupsCard } from './TypeGroupsCard';

const BREADCRUMB = [{ label: 'Quản trị' }, { label: 'Cấu hình báo cáo đào tạo' }];
const VERSION_CONFLICT = 'VERSION_CONFLICT';
const HEADCOUNT_ERROR = (label: string) => `${label} phải là số nguyên không âm, tối đa 1.000.000`;
const NO_ERRORS: MappedErrors = { fields: {}, stale: [], general: [] };

/** Trang ADMIN `/admin/training-report-config`: một lần lưu cho cả trang (UI-SPEC 26.5). */
export function TrainingReportConfigPage() {
  const query = useReportConfig();
  const employeeTypes = useLookupItems('EMPLOYEE_TYPE');
  const ethnicities = useLookupItems('ETHNICITY');
  const status = useSystemStatus();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<ConfigDraft | null>(null);
  const [base, setBase] = useState<ConfigDraft | null>(null);
  const [errors, setErrors] = useState<MappedErrors>(NO_ERRORS);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reveal, setReveal] = useState<{ titleId: number; nonce: number } | null>(null);
  const [announced, setAnnounced] = useState(false);
  const saveRef = useRef<HTMLButtonElement>(null);
  const config = query.data;

  const load = (fresh: ReportConfig) => {
    const next = toDraft(fresh);
    setBase(next);
    setDraft(next);
    setErrors(NO_ERRORS);
  };
  // Nạp bản nháp một lần khi dữ liệu về lần đầu (sau đó chỉ nạp lại khi lưu xong hoặc người dùng chọn "Tải lại").
  useEffect(() => {
    if (config && draft === null) load(config);
  }, [config, draft]);

  const dirty = draft !== null && base !== null && isDirty(base, draft);
  const guard = useUnsavedChangesGuard(dirty);
  useEffect(() => { if (dirty) setAnnounced(true); else setAnnounced(false); }, [dirty]);
  const gateClosed = status.data !== undefined && status.data.writeGate !== 'OPEN';
  const errorCount = Object.keys(errors.fields).length + errors.general.length + errors.stale.length;

  if (query.isPending || (config && !draft)) {
    return (
      <>
        <PageHeader title="Cấu hình báo cáo đào tạo" breadcrumb={BREADCRUMB} />
        <div aria-busy="true" className="space-y-4">
          <span className="sr-only">Đang tải cấu hình…</span>
          <Skeleton className="h-16 w-full" />
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40 w-full" />)}
        </div>
      </>
    );
  }
  if (!config || !draft || !base) {
    return (
      <>
        <PageHeader title="Cấu hình báo cáo đào tạo" breadcrumb={BREADCRUMB} />
        <ErrorState title="Không tải được cấu hình báo cáo." error={query.error} onRetry={() => void query.refetch()} />
      </>
    );
  }

  const update = (change: (current: ConfigDraft) => ConfigDraft) => {
    setDraft((current) => (current ? change(current) : current));
    setErrors(NO_ERRORS);
  };
  const toggle = (list: number[], id: number, checked: boolean): number[] => (checked ? [...new Set([...list, id])] : list.filter((item) => item !== id));
  const shortage = shortfalls(draft);

  const clientErrors = (): Record<string, string> => {
    const found: Record<string, string> = {};
    if (parseHeadcount(draft.totalDoctors) === undefined) found.totalDoctors = HEADCOUNT_ERROR('Tổng số bác sĩ');
    if (parseHeadcount(draft.totalNurses) === undefined) found.totalNurses = HEADCOUNT_ERROR('Tổng số điều dưỡng');
    return found;
  };

  const focusFirstError = () => window.setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);

  const save = async () => {
    if (saving || gateClosed) return;
    const local = clientErrors();
    if (Object.keys(local).length > 0) {
      setErrors({ fields: local, stale: [], general: [] });
      focusFirstError();
      return;
    }
    const body = toPutBody(config, draft);
    setSaving(true);
    try {
      const result = await putReportConfig(body);
      queryClient.setQueryData(reportKeys.config, result);
      load(result);
      void invalidateReports(queryClient);
      toast.success(result.version === config.version ? 'Không có thay đổi.' : 'Đã lưu cấu hình báo cáo.');
      saveRef.current?.focus();
    } catch (cause) {
      handleError(cause, body);
    } finally {
      setSaving(false);
    }
  };

  const handleError = (cause: unknown, body: ReturnType<typeof toPutBody>) => {
    if (isGateError(cause)) return void toast.error(GATE_SAVE_MESSAGE);
    if (!isApiError(cause)) return void toast.error(errorMessage(cause));
    if (cause.status === 409 && cause.code === VERSION_CONFLICT) return void setConflict(true);
    if (cause.status === 400) {
      const mapped = mapServerErrors(cause.details, body);
      if (Object.keys(cause.details).length === 0) mapped.general.push(errorMessage(cause));
      setErrors(mapped);
      const firstTitle = Object.keys(mapped.fields).map((key) => /^title:(\d+):/.exec(key)).find(Boolean);
      if (firstTitle) setReveal({ titleId: Number(firstTitle[1]), nonce: Date.now() });
      focusFirstError();
      return;
    }
    toast.error(errorMessage(cause));
  };

  const reloadConfig = async () => {
    setReloading(true);
    try {
      const fresh = await query.refetch();
      if (fresh.data) load(fresh.data);
      setConflict(false);
    } finally {
      setReloading(false);
    }
  };

  const gateHint = 'Hệ thống đang tạm dừng ghi, thử lại sau ít phút.';
  return (
    <>
      <PageHeader
        title="Cấu hình báo cáo đào tạo"
        breadcrumb={BREADCRUMB}
        description="Khai báo cách xếp dữ liệu đào tạo, bồi dưỡng vào biểu 0208b và các danh sách báo cáo. Giá trị mặc định đã được điền sẵn; hãy rà lại cho đúng đơn vị."
      />
      <div className="flex flex-col gap-4 pb-24">
        {errorCount > 0 && (
          <Callout tone="danger" actions={<Button onClick={focusFirstError}>Tới lỗi đầu tiên</Button>}>
            Có {errorCount} lỗi cần sửa
            {errors.stale.length > 0 && <p>Danh mục vừa thay đổi. Hãy tải lại cấu hình.</p>}
            {errors.general.map((message) => <p key={message}>{message}</p>)}
          </Callout>
        )}
        {shortage.length === 0 ? (
          <Callout tone="success">Cấu hình đã đủ.</Callout>
        ) : (
          <Callout tone={shortage.some((item) => item.blocking) ? 'danger' : 'warn'} title="Cấu hình còn thiếu — biểu BNV chưa xuất chính thức được:">
            <ul className="ml-5 list-disc">
              {shortage.map((item) => (
                <li key={item.id}>{item.text} <a href={item.anchor} className="underline">Đi tới</a></li>
              ))}
            </ul>
          </Callout>
        )}
        <TypeGroupsCard types={config.typeGroups} values={draft.typeGroups} errors={errors.fields} onChange={(id, group) => update((d) => ({ ...d, typeGroups: { ...d.typeGroups, [id]: group } }))} />
        <TitlesCard
          titles={config.titles}
          values={draft.titles}
          errors={errors.fields}
          reveal={reveal}
          onChange={(id, change: Partial<TitleDraft>) => update((d) => ({ ...d, titles: { ...d.titles, [id]: { ...d.titles[id], ...change } } }))}
        />
        <PeopleCards
          employeeTypes={employeeTypes.data}
          ethnicities={ethnicities.data}
          civil={draft.civilServantTypeIds}
          majority={draft.majorityEthnicityIds}
          totalDoctors={draft.totalDoctors}
          totalNurses={draft.totalNurses}
          errors={errors.fields}
          onToggleCivil={(id, checked) => update((d) => ({ ...d, civilServantTypeIds: toggle(d.civilServantTypeIds, id, checked) }))}
          onToggleMajority={(id, checked) => update((d) => ({ ...d, majorityEthnicityIds: toggle(d.majorityEthnicityIds, id, checked) }))}
          onTotals={(change) => update((d) => ({ ...d, ...change }))}
        />
      </div>
      <p role="status" className="sr-only">{announced ? 'Có thay đổi chưa lưu' : ''}</p>
      {dirty && (
        <div role="region" aria-label="Lưu cấu hình" className="fixed inset-x-0 bottom-0 z-sticky flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-6 py-3 shadow-lg lg:left-64">
          <p className="font-medium">Có thay đổi chưa lưu</p>
          <div className="flex items-center gap-2">
            <Button disabled={saving} onClick={() => { setDraft(base); setErrors(NO_ERRORS); }}>Hoàn tác thay đổi</Button>
            <Button
              ref={saveRef}
              variant="primary"
              aria-disabled={gateClosed || undefined}
              title={gateClosed ? gateHint : undefined}
              loading={saving}
              loadingText="Đang lưu…"
              onClick={() => void save()}
            >
              Lưu cấu hình
            </Button>
          </div>
        </div>
      )}
      {conflict && <VersionConflictDialog subject="cấu hình" busy={reloading} onReload={() => void reloadConfig()} onKeep={() => setConflict(false)} />}
      {guard.dialog}
    </>
  );
}
