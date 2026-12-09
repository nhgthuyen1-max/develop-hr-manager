import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useCatalogs } from '../../../api/catalogs';
import { GATE_SAVE_MESSAGE, isGateError } from '../../../api/client';
import { useFunctions, type FunctionDefinition } from '../../../api/functions';
import { useLookupItems } from '../../../api/lookups';
import { CRITERIA_SOURCES_QUERY_KEY, saveCatalogSource, useCriteriaSources, type CriterionSource } from '../../../api/planning';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Combobox } from '../../../components/ui/Combobox';
import { ErrorState, Skeleton } from '../../../components/ui/EmptyState';
import { Modal } from '../../../components/ui/Modal';
import { NumberInput } from '../../../components/ui/NumberInput';
import { useToast } from '../../../components/ui/Toast';
import { formatDateTimeVN } from '../../../utils/date';
import { toSubmitError, type SubmitError } from '../formErrors';
import { ExperienceSourceForm } from './ExperienceSourceForm';
import { CRITERION_TITLES, isSourceField, lookupTypeOf } from './sourceItems';
import { StatusChip } from './StatusChip';

const RANK_MIN = 1;
const RANK_MAX = 20;
const CHANGE_WARNING = 'Đổi nguồn có thể làm các tiêu chuẩn đang dùng mục cũ không còn hiệu lực. Tiếp tục?';

/** Thẻ cho một nguồn dạng danh mục (PRO/POLITICAL): chọn chức năng, trường và xếp bậc các mục. */
function CatalogSourceCard({ criterion, source, functions }: { criterion: 'PRO' | 'POLITICAL'; source: CriterionSource; functions: FunctionDefinition[] }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const title = CRITERION_TITLES[criterion];
  const headingId = `source-${criterion}`;
  const [functionId, setFunctionId] = useState<number | null>(source.functionId);
  const [fieldId, setFieldId] = useState<number | null>(source.fieldId);
  const [ranks, setRanks] = useState<Record<number, string>>(() => Object.fromEntries(source.ranks.map((rank) => [rank.catalogItemId, String(rank.rankValue)])));
  const [error, setError] = useState<SubmitError | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [local, setLocal] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const configured = source.functionId !== null;
  const definition = functions.find((fn) => fn.id === functionId);
  const field = definition?.fields.find((candidate) => candidate.id === fieldId);
  const lookupType = lookupTypeOf(field);
  const lookupItems = useLookupItems(lookupType ?? '');
  const catalogs = useCatalogs();
  const items = (lookupItems.data ?? []).filter((item) => !item.deleted);
  const broken = configured && (!functions.find((fn) => fn.id === source.functionId)?.fields.some((candidate) => candidate.id === source.fieldId));
  // Giữ lại trường đã lưu dù không còn đủ điều kiện, để cấu hình cũ vẫn hiện đúng.
  const eligible = (fn: FunctionDefinition) => fn.fields.filter((candidate) => isSourceField(candidate) || (fn.id === source.functionId && candidate.id === source.fieldId && lookupTypeOf(candidate) !== undefined));
  const functionOptions = functions.filter((fn) => eligible(fn).length > 0).map((fn) => ({ value: fn.id, label: fn.name, code: fn.code, isActive: fn.isActive }));
  const catalogOf = (type: string | undefined) => catalogs.data?.find((candidate) => candidate.code === type);
  const targetLabel = (type: string | undefined): string => {
    const target = catalogOf(type);
    return `Danh mục: ${target?.name ?? type ?? '—'}${target && !target.isActive ? ' (đã ẩn)' : ''}`;
  };
  const fieldOptions = (definition ? eligible(definition) : []).map((candidate) => ({ value: candidate.id, label: candidate.label, description: targetLabel(lookupTypeOf(candidate)) }));
  const fieldError = (key: string): string | undefined => local[key] ?? error?.fields[key];

  const validate = (): boolean => {
    const problems: Record<string, string> = {};
    const rows: Record<number, string> = {};
    if (functionId === null) problems.functionId = 'Chọn chức năng';
    if (fieldId === null) problems.fieldId = 'Chọn trường';
    for (const item of items) {
      const text = (ranks[item.id] ?? '').trim();
      if (text === '') continue;
      const value = Number(text);
      if (!Number.isInteger(value) || value < RANK_MIN || value > RANK_MAX) rows[item.id] = `Bậc từ ${RANK_MIN} đến ${RANK_MAX}`;
    }
    setLocal(problems);
    setRowErrors(rows);
    return Object.keys(problems).length === 0 && Object.keys(rows).length === 0;
  };

  const buildRanks = () =>
    items
      .filter((item) => (ranks[item.id] ?? '').trim() !== '')
      .map((item) => ({ catalogItemId: item.id, rankValue: Number(ranks[item.id]) }));

  const doSave = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveCatalogSource(criterion, { functionId: functionId as number, fieldId: fieldId as number, ranks: buildRanks() });
      await queryClient.invalidateQueries({ queryKey: CRITERIA_SOURCES_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['position-standards'] });
      toast.success(`Đã lưu nguồn ${title}`);
    } catch (cause) {
      if (isGateError(cause)) toast.error(GATE_SAVE_MESSAGE, { label: 'Thử lại', onClick: () => void doSave() });
      else setError(toSubmitError(cause));
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!validate()) return;
    const changed = functionId !== source.functionId || fieldId !== source.fieldId;
    if (configured && changed) setConfirming(true);
    else void doSave();
  };

  const general = error && Object.keys(error.fields).every((key) => !['functionId', 'fieldId', 'ranks'].includes(key)) ? error.message : null;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-md border border-line bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="flex items-center gap-2 text-lg font-semibold">
          {title} <StatusChip configured={configured} />
        </h2>
        {source.updatedAt && <span className="text-sm text-ink-600">Cập nhật {formatDateTimeVN(source.updatedAt)}</span>}
      </div>
      {broken && <Callout tone="warn">Nguồn dữ liệu đang không dùng được — hãy chọn lại chức năng và trường.</Callout>}
      {general && error?.code === 'TRAINING_LINKS_EXIST' ? (
        <Callout tone="warn">
          Còn {error.fields.linkedCount ?? ''} bản ghi lấy từ Đào tạo, bồi dưỡng nên chưa đổi được chức năng nguồn.{' '}
          <Link className="font-medium text-primary-700 hover:underline" to="/admin/training-links">Mở Liên kết đào tạo</Link>
        </Callout>
      ) : (
        general && <Callout tone="danger">{general}</Callout>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <Combobox
          label="Chức năng"
          required
          clearable={false}
          options={functionOptions}
          value={functionId}
          error={fieldError('functionId')}
          onChange={(next) => {
            setFunctionId(next === null ? null : Number(next));
            setFieldId(null);
            setRanks({});
          }}
        />
        <Combobox
          label="Trường"
          required
          clearable={false}
          options={fieldOptions}
          value={fieldId}
          disabled={functionId === null}
          hint={
            functionId !== null && fieldOptions.length === 0
              ? undefined
              : 'Chỉ trường kiểu Danh mục. Đổi trường sẽ xóa các bậc đang nhập.'
          }
          error={fieldError('fieldId')}
          onChange={(next) => {
            setFieldId(next === null ? null : Number(next));
            setRanks({});
          }}
        />
      </div>
      {functionId !== null && fieldOptions.length === 0 && (
        <p className="text-sm text-ink-600">
          Chưa có trường kiểu Danh mục trong chức năng này.{' '}
          <Link className="text-primary-700 hover:underline" to={`/admin/functions/${functionId}`}>Mở thiết kế chức năng</Link>
        </p>
      )}
      {lookupItems.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger-700">
          Không tải được danh mục của trường.
          <Button size="sm" onClick={() => void lookupItems.refetch()}>Thử lại</Button>
        </div>
      )}
      {lookupType !== undefined && !lookupItems.isError ? (
        <div className="overflow-x-auto">
          <p className="mb-1 text-sm text-ink-600">
            Xếp bậc các mục (bậc cao hơn = trình độ cao hơn; cho phép bằng nhau). Để trống = không xếp bậc, mục đó không dùng được làm tiêu chuẩn.
          </p>
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">Bậc các mục của {title}</caption>
            <thead className="bg-canvas text-sm text-ink-600">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Mục</th>
                <th scope="col" className="px-3 py-2 font-semibold">Bậc ({RANK_MIN}–{RANK_MAX})</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-line">
                  <th scope="row" className="px-3 py-1 font-normal">
                    {item.name}{!item.isActive && ' (đã ẩn)'} <span className="text-xs text-ink-600">({item.code})</span>
                  </th>
                  <td className="px-3 py-1">
                    <NumberInput
                      label={`Bậc của ${item.name}`}
                      integer
                      value={ranks[item.id] ?? ''}
                      error={rowErrors[item.id]}
                      wrapperClassName="w-32 [&>div:first-child]:sr-only"
                      onChange={(value) => setRanks((current) => ({ ...current, [item.id]: value }))}
                    />
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr><td colSpan={2} className="px-3 py-3 text-ink-600">{lookupItems.isLoading ? 'Đang tải danh mục…' : 'Danh mục của trường này chưa có mục nào.'}</td></tr>
              )}
            </tbody>
          </table>
          {fieldError('ranks') && <p role="alert" className="mt-1 text-sm text-danger-700">{fieldError('ranks')}</p>}
        </div>
      ) : (
        !lookupItems.isError && fieldOptions.length > 0 && <p className="text-sm text-ink-600">Chọn chức năng và trường để xếp bậc các mục.</p>
      )}
      <div className="flex justify-end">
        <Button variant="primary" loading={busy} loadingText="Đang lưu…" onClick={save}>
          Lưu nguồn {title}
        </Button>
      </div>
      {confirming && (
        <Modal
          title="Đổi nguồn tiêu chí"
          size="sm"
          role="alertdialog"
          onClose={() => setConfirming(false)}
          footer={
            <>
              <Button onClick={() => setConfirming(false)}>Hủy</Button>
              <Button
                variant="primary"
                onClick={() => {
                  setConfirming(false);
                  void doSave();
                }}
              >
                Lưu nguồn
              </Button>
            </>
          }
        >
          <p>{CHANGE_WARNING}</p>
        </Modal>
      )}
    </section>
  );
}

/**
 * `/admin/criteria-sources` (Quản trị phần mềm, chỉ ADMIN): nguồn dữ liệu tiêu chí cần bậc hoặc ánh xạ trường — 3 thẻ, mỗi thẻ một nút Lưu riêng.
 * Chứng chỉ quản lý không có thẻ: lấy từ chức năng cùng tên.
 */
export function CriteriaSourcesPage() {
  const sources = useCriteriaSources();
  const functions = useFunctions();

  const find = (criterion: CriterionSource['criterion']): CriterionSource =>
    sources.data?.find((source) => source.criterion === criterion) ?? { criterion, functionId: null, fieldId: null, ranks: [], fieldMap: null, updatedAt: null };

  return (
    <>
      <PageHeader title="Nguồn dữ liệu tiêu chí" breadcrumb={[{ label: 'Quy hoạch – Tiêu chuẩn' }, { label: 'Nguồn dữ liệu tiêu chí' }]} />
      {sources.isError || functions.isError ? (
        <ErrorState title="Không tải được nguồn tiêu chí" error={sources.error ?? functions.error} onRetry={() => { void sources.refetch(); void functions.refetch(); }} />
      ) : !sources.data || !functions.data ? (
        <div role="status" aria-label="Đang tải" className="flex flex-col gap-3">
          {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-32 w-full" />)}
        </div>
      ) : (
        <div className="mx-auto flex max-w-[960px] flex-col gap-4">
          <p className="text-ink-600">
            Chọn nơi lấy dữ liệu để rà soát tiêu chuẩn. Thay đổi ở đây ảnh hưởng mọi chức vụ. Chứng chỉ quản lý không cần cấu hình: hệ thống lấy từ chức năng
            &quot;Chứng chỉ quản lý&quot;.
          </p>
          {(['PRO', 'POLITICAL'] as const).map((criterion) => (
            <CatalogSourceCard key={`${criterion}-${find(criterion).updatedAt}`} criterion={criterion} source={find(criterion)} functions={functions.data} />
          ))}
          <ExperienceSourceForm key={`EXPERIENCE-${find('EXPERIENCE').updatedAt}`} source={find('EXPERIENCE')} functions={functions.data} />
        </div>
      )}
    </>
  );
}
