import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Lock } from 'lucide-react';
import { GATE_SAVE_MESSAGE, isApiError, isGateError } from '../../../api/client';
import { errorMessage } from '../../../api/errors';
import { useSystemStatus } from '../../../api/system';
import { putLinkConfig, trainingKeys, useLinkConfig, type LinkConfigRow, type MapKey } from '../../../api/training';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Card } from '../../../components/ui/Card';
import { ErrorState, Skeleton } from '../../../components/ui/EmptyState';
import { Modal } from '../../../components/ui/Modal';
import { Select } from '../../../components/ui/Select';
import { useToast } from '../../../components/ui/Toast';
import { formatNumber } from '../../../utils/format';
import { isDraftChanged, MAP_ROWS, optionsFor, toDraft, toPutBody, type MapDraft } from './mapOptions';

const CERT_TYPE = 'CHUNG_CHI_QUAN_LY';
const RESYNC_FAILED = 'TRAINING_RESYNC_FAILED';
const LINK_UNAVAILABLE = 'TRAINING_LINK_UNAVAILABLE';
const MAX_FAILED_COURSES = 20;
const FIELD_MAP_PREFIX = 'fieldMap.';

interface FailedCourse {
  courseId: number | null;
  staffCode: string;
  className: string;
  errors: string;
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');

/** `details` của 409 `TRAINING_RESYNC_FAILED`: một lớp (thực tế máy chủ) hoặc mảng lớp (PLAN) → danh sách chuẩn. */
export function failedCoursesOf(raw: unknown): FailedCourse[] {
  const items = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  return items.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const entry = item as Record<string, unknown>;
    const errors = entry.errors && typeof entry.errors === 'object' ? Object.values(entry.errors as Record<string, unknown>).map(textOf).filter(Boolean).join('; ') : textOf(entry.errors);
    return [{ courseId: typeof entry.courseId === 'number' ? entry.courseId : null, staffCode: textOf(entry.staffCode), className: textOf(entry.className), errors }];
  });
}

const statusBadge = (row: LinkConfigRow) =>
  row.status === 'NO_TARGET' ? (
    <Badge tone="danger">Chưa có nơi nhận</Badge>
  ) : row.warnings.length > 0 ? (
    <Badge tone="warn">Cần xem lại</Badge>
  ) : (
    <Badge tone="success">Sẵn sàng</Badge>
  );

function TargetBlock({ row }: { row: LinkConfigRow }) {
  if (!row.target) {
    return (
      <div id={`no-target-${row.typeCode}`}>
        <Callout tone="warn">
          {row.reason ?? 'Chưa cấu hình nơi nhận'}.{' '}
          <Link to="/admin/criteria-sources" className="underline">Mở Nguồn dữ liệu tiêu chí</Link>
        </Callout>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <h3 className="font-semibold">Nơi nhận (lấy từ Quy hoạch, chỉ đọc)</h3>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
      <dl className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <div className="flex items-center gap-1">
          <dt className="text-ink-600">Chức năng</dt>
          <dd className="flex items-center gap-1 font-medium"><Lock className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />{row.target.functionName}<span className="sr-only"> (chỉ đọc)</span></dd>
        </div>
        <div className="flex items-center gap-1">
          <dt className="text-ink-600">Trường mức</dt>
          <dd className="flex items-center gap-1 font-medium"><Lock className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />{row.target.levelFieldLabel}<span className="sr-only"> (chỉ đọc)</span></dd>
        </div>
      </dl>
        <Link to="/admin/criteria-sources" className="text-primary-700 hover:underline">Đổi tại Nguồn dữ liệu tiêu chí</Link>
      </div>
      {row.typeCode === CERT_TYPE && (
        <p className="text-sm text-ink-600">Nơi nhận tìm theo tên chức năng &quot;Chứng chỉ quản lý&quot;: không đổi tên khi đang nhận dữ liệu.</p>
      )}
    </div>
  );
}

function FailureBox({ message, courses }: { message: string; courses: FailedCourse[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const shown = courses.slice(0, MAX_FAILED_COURSES);
  return (
    <div ref={ref} tabIndex={-1} className="outline-none">
      <Callout tone="danger" title="Chưa lưu được — không có gì bị thay đổi">
        <p>{message}</p>
        {shown.length > 0 && (
          <table className="mt-2 w-full text-left text-sm">
            <caption className="sr-only">Lớp không đồng bộ được</caption>
            <thead><tr><th scope="col" className="pr-3">Mã CBVC</th><th scope="col" className="pr-3">Tên lớp</th><th scope="col" className="pr-3">Lỗi</th><th scope="col"><span className="sr-only">Mở</span></th></tr></thead>
            <tbody>
              {shown.map((course, index) => (
                <tr key={course.courseId ?? index}>
                  <td className="pr-3">{course.staffCode}</td>
                  <td className="pr-3">{course.className}</td>
                  <td className="pr-3">{course.errors || '—'}</td>
                  <td>{course.courseId !== null && <Link to={`/training?course=${course.courseId}`} className="underline">Mở lớp</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {courses.length > MAX_FAILED_COURSES && <p className="mt-1 text-sm">Chỉ hiện {MAX_FAILED_COURSES} lớp đầu.</p>}
        <p className="mt-2">Hãy sửa lớp bị lỗi hoặc chọn ánh xạ khác rồi lưu lại.</p>
      </Callout>
    </div>
  );
}

function LinkCard({ row }: { row: LinkConfigRow }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const headingId = useId();
  const bodyId = useId();
  const [open, setOpen] = useState(true);
  const saved = toDraft(row.fieldMap);
  const [draft, setDraft] = useState<MapDraft | null>(null);
  const current = draft ?? saved;
  const dirty = draft !== null && isDraftChanged(draft, saved);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<MapKey, string>>>({});
  const [failure, setFailure] = useState<{ message: string; courses: FailedCourse[] } | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  const locked = row.status === 'NO_TARGET' || unavailable;
  // Cổng ghi đóng (đang nhập/sao lưu/bảo trì): tắt nút Lưu thay vì chờ 503 (UI-SPEC 23.4).
  const systemStatus = useSystemStatus();
  const gateClosed = systemStatus.data !== undefined && systemStatus.data.writeGate !== 'OPEN';
  const target = row.target;
  const fields = row.targetDefinition?.fields ?? [];
  const functionName = target?.functionName ?? '';

  const change = (key: MapKey, value: string) => {
    setDraft({ ...current, [key]: value });
    setFieldErrors((errors) => ({ ...errors, [key]: undefined }));
  };

  const save = async () => {
    setBusy(true);
    setFailure(null);
    setFieldErrors({});
    try {
      const result = await putLinkConfig(row.typeCode, toPutBody(current));
      setConfirming(false);
      setDraft(null);
      toast.success(`Đã lưu ánh xạ. Đã cập nhật ${formatNumber(result.resynced)} bản ghi, ${formatNumber(result.unchanged)} bản ghi không đổi.`);
      await queryClient.invalidateQueries({ queryKey: trainingKeys.linkConfig });
      void queryClient.invalidateQueries({ queryKey: ['records'] });
    } catch (cause) {
      setConfirming(false);
      handleError(cause);
    } finally {
      setBusy(false);
    }
  };

  const handleError = (cause: unknown) => {
    if (isGateError(cause)) return void toast.error(GATE_SAVE_MESSAGE);
    if (!isApiError(cause)) return setFailure({ message: errorMessage(cause), courses: [] });
    if (cause.code === RESYNC_FAILED) return setFailure({ message: cause.message, courses: failedCoursesOf(cause.rawDetails) });
    if (cause.code === LINK_UNAVAILABLE) return setUnavailable(true);
    if (cause.status === 400) {
      const byKey: Partial<Record<MapKey, string>> = {};
      const rest: string[] = [];
      for (const [name, message] of Object.entries(cause.details)) {
        const key = name.startsWith(FIELD_MAP_PREFIX) ? (name.slice(FIELD_MAP_PREFIX.length) as MapKey) : null;
        if (key && MAP_ROWS.some((item) => item.key === key)) byKey[key] = message;
        else rest.push(message);
      }
      setFieldErrors(byKey);
      if (Object.keys(byKey).length === 0 || rest.length > 0) setFailure({ message: rest.join('. ') || cause.message, courses: [] });
      return;
    }
    setFailure({ message: cause.message, courses: [] });
  };

  const onSave = () => (row.linkedCount > 0 ? setConfirming(true) : void save());

  return (
    <Card as="section" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((value) => !value)} className="flex items-center gap-2 text-left">
          {open ? <ChevronDown className="h-5 w-5" aria-hidden="true" /> : <ChevronRight className="h-5 w-5" aria-hidden="true" />}
          <h2 id={headingId} className="text-xl font-semibold">{row.typeName}</h2>
        </button>
        <div className="flex items-center gap-3">
          {statusBadge(row)}
          <span className="tabular-nums text-ink-600">{row.linkedCount > 0 ? `${formatNumber(row.linkedCount)} bản ghi liên kết` : 'Chưa có bản ghi liên kết'}</span>
        </div>
      </div>
      <div id={bodyId} hidden={!open} className="flex flex-col gap-3 border-t border-line px-5 py-4">
        <TargetBlock row={row} />
        {unavailable && row.status !== 'NO_TARGET' && (
          <Callout tone="warn">Chưa cấu hình nơi nhận cho loại hình &quot;{row.typeName}&quot; — mở Nguồn dữ liệu tiêu chí để thiết lập.</Callout>
        )}
        {row.warnings.map((warning) => <Callout key={warning} tone="warn">{warning}</Callout>)}
        {failure && <FailureBox message={failure.message} courses={failure.courses} />}
        {target && (
          <>
            <table className="w-full text-left" aria-describedby={locked ? `no-target-${row.typeCode}` : undefined}>
              <caption className="sr-only">Ánh xạ trường lớp đào tạo sang {functionName}</caption>
              <thead className="text-xs uppercase tracking-wide text-ink-600">
                <tr>
                  <th scope="col" className="py-1 pr-3 font-semibold">Trường của lớp</th>
                  <th scope="col" className="py-1 pr-3 font-semibold">Trường đích</th>
                  <th scope="col" className="py-1 font-semibold"><span className="sr-only">Ghi chú</span></th>
                </tr>
              </thead>
              <tbody>
                {MAP_ROWS.map((item) => (
                  <tr key={item.key} className="align-top">
                    <th scope="row" className="py-1 pr-3 font-normal">{item.label} →</th>
                    <td className="py-1 pr-3">
                      <Select
                        label={`Trường đích cho ${item.label}`}
                        wrapperClassName="[&_label]:sr-only"
                        value={current[item.key]}
                        options={optionsFor(item.key, fields, target.levelFieldKey, current)}
                        error={fieldErrors[item.key]}
                        disabled={locked || busy}
                        onChange={(value) => change(item.key, value)}
                      />
                    </td>
                    <td className="py-1">{row.isDefault && draft === null && current[item.key] !== '' && <Badge tone="neutral" size="sm">Mặc định</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-sm text-ink-600">Nếu lớp có giá trị thì ghi vào trường đích; nếu lớp để trống thì giữ giá trị đã nhập ở phần văn bằng.</p>
            <p className="text-sm text-ink-600">Trường mức ({target.levelFieldLabel}) lấy từ phần văn bằng của lớp, không ánh xạ ở đây.</p>
            {dirty && row.linkedCount > 0 && <Callout tone="warn">Lưu sẽ đồng bộ lại {formatNumber(row.linkedCount)} bản ghi trong &quot;{functionName}&quot;.</Callout>}
            <div className="flex flex-wrap justify-end gap-2">
              {dirty && <Button variant="ghost" disabled={busy} onClick={() => { setDraft(null); setFieldErrors({}); setFailure(null); }}>Hoàn tác thay đổi</Button>}
              <Button variant="primary" disabled={!dirty || locked || gateClosed} title={gateClosed ? 'Hệ thống đang tạm dừng ghi, thử lại sau ít phút.' : undefined} loading={busy && !confirming} loadingText="Đang lưu…" onClick={onSave}>Lưu ánh xạ</Button>
            </div>
          </>
        )}
      </div>
      {confirming && (
        <Modal
          title={`Lưu ánh xạ cho "${row.typeName}"?`}
          size="sm"
          role="alertdialog"
          busy={busy}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <Button disabled={busy} onClick={() => setConfirming(false)}>Hủy</Button>
              <Button variant="primary" loading={busy} loadingText="Đang đồng bộ…" onClick={() => void save()}>Lưu và đồng bộ lại</Button>
            </>
          }
        >
          <p>
            Hệ thống sẽ đồng bộ lại {formatNumber(row.linkedCount)} bản ghi trong &quot;{functionName}&quot; theo ánh xạ mới. Nếu có bản ghi không hợp lệ, không bản ghi nào bị đổi.
          </p>
        </Modal>
      )}
    </Card>
  );
}

/** `/admin/training-links` (ADMIN): xem nơi nhận và sửa ánh xạ trường lớp → hồ sơ cho 3 loại hình có liên kết (UI-SPEC 23.2). */
export function TrainingLinksPage() {
  const config = useLinkConfig();
  return (
    <>
      <PageHeader title="Liên kết đào tạo" description="Chọn trường nào của lớp đào tạo được tự điền sang hồ sơ nhân sự." breadcrumb={[{ label: 'Quản trị' }, { label: 'Liên kết đào tạo' }]} />
      <div className="flex flex-col gap-4">
        {config.isPending && (
          <div role="status" aria-label="Đang tải" className="flex flex-col gap-4">
            <Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" />
          </div>
        )}
        {config.isError && <ErrorState title="Không tải được cấu hình liên kết." error={config.error} onRetry={() => void config.refetch()} />}
        {config.data?.map((row) => <LinkCard key={row.typeCode} row={row} />)}
        {config.data && <Callout tone="info">&quot;Chứng chỉ khác&quot; và các loại hình do quản trị viên tự thêm không liên kết nên không có ở đây.</Callout>}
      </div>
    </>
  );
}
