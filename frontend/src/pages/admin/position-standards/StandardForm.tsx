import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { GATE_SAVE_MESSAGE, isGateError } from '../../../api/client';
import type { FunctionDefinition } from '../../../api/functions';
import type { CriterionSource } from '../../../api/planning';
import { POSITION_STANDARDS_QUERY_KEY, savePositionStandard, type CertSource, type PositionStandard, type PositionStandardInput } from '../../../api/positionStandards';
import { Button } from '../../../components/ui/Button';
import { Combobox, type ComboboxOption } from '../../../components/ui/Combobox';
import { NumberInput, parseNumber } from '../../../components/ui/NumberInput';
import { RankBadge } from '../../../components/ui/RankBadge';
import { Switch } from '../../../components/ui/Switch';
import { TextArea } from '../../../components/ui/TextArea';
import { useToast } from '../../../components/ui/Toast';
import { VersionConflictDialog } from '../../../components/ui/VersionConflictDialog';
import { toSubmitError, type SubmitError } from '../formErrors';
import { CertGroups, certGroupIds, certGroupProblem, toCertGroup, type CertGroupKey, type CertGroupState } from './CertGroups';
import { NO_SOURCE_MESSAGE, rankedItemsOf, type RankedItem } from './sourceItems';

const NOTE_MAX = 500;
const YEARS_MAX = 40;

export interface RankedPosition {
  id: number;
  name: string;
  rankLevel: number;
}

interface FormState {
  pro: number | null;
  political: number | null;
  certAny: CertGroupState;
  certAll: CertGroupState;
  requireLower: boolean;
  years: string;
  note: string;
}

const toForm = (standard: PositionStandard): FormState => ({
  pro: standard.minProItemId,
  political: standard.minPoliticalItemId,
  certAny: toCertGroup(standard.certAnyItemIds),
  certAll: toCertGroup(standard.certAllItemIds),
  requireLower: standard.requireLowerExperience,
  years: String(standard.minLowerYears).replace('.', ','),
  note: standard.note ?? '',
});

const CERT_KEYS: CertGroupKey[] = ['certAnyItemIds', 'certAllItemIds'];

/** Đưa focus về ô 1 của nhóm chứng chỉ đầu tiên bị lỗi (UI-SPEC 16.2). */
const focusFirstCertSlot = (problems: Record<string, string>) => {
  const key = CERT_KEYS.find((candidate) => problems[candidate]);
  if (key) document.getElementById(`${key}-1`)?.focus();
};

const sameForm = (a: FormState, b: FormState): boolean => JSON.stringify(a) === JSON.stringify(b);

const itemOptions = (items: RankedItem[], keep: number | null): ComboboxOption[] => {
  const options: ComboboxOption[] = items.map((item) => ({ value: item.id, label: item.name, code: item.code, isActive: item.isActive, description: `bậc ${item.rank}` }));
  if (keep !== null && !options.some((option) => option.value === keep)) options.push({ value: keep, label: `Mục #${keep} (không còn xếp bậc)`, isActive: false });
  return options;
};

interface Props {
  standard: PositionStandard;
  positions: RankedPosition[];
  sources: CriterionSource[];
  functions: FunctionDefinition[];
  /** Chứng chỉ lấy từ chức năng "Chứng chỉ quản lý" (không qua nguồn tiêu chí). */
  certSource: CertSource;
  onDirtyChange: (dirty: boolean) => void;
  onReloadRequested: () => Promise<void>;
}

/** Panel khai báo 4 tiêu chí của một chức vụ (UI-SPEC 15.8a). Đặt `key` theo chức vụ + phiên bản để nạp lại. */
export function StandardForm({ standard, positions, sources, functions, certSource, onDirtyChange, onReloadRequested }: Props) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const initial = useRef(toForm(standard));
  const [form, setForm] = useState<FormState>(initial.current);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<SubmitError | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const submitRef = useRef<() => Promise<void>>();

  const sourceOf = (criterion: CriterionSource['criterion']) => sources.find((source) => source.criterion === criterion);
  const pro = rankedItemsOf(sourceOf('PRO'), functions);
  const political = rankedItemsOf(sourceOf('POLITICAL'), functions);
  const certs = certSource.items;
  const hasSource = (criterion: CriterionSource['criterion']) => sourceOf(criterion)?.functionId != null;

  const set = (patch: Partial<FormState>) => {
    const next = { ...form, ...patch };
    setForm(next);
    onDirtyChange(!sameForm(next, initial.current));
  };
  const fieldError = (key: string): string | undefined => local[key] ?? error?.fields[key];

  const lowerRank = positions.filter((position) => position.rankLevel < standard.rankLevel).reduce((max, position) => Math.max(max, position.rankLevel), 0);
  const lowerNames = positions.filter((position) => position.rankLevel === lowerRank).map((position) => position.name);
  const noLower = lowerRank === 0;

  const validate = (): Record<string, string> => {
    const problems: Record<string, string> = {};
    const years = parseNumber(form.years);
    if (years === null || years < 0 || years > YEARS_MAX) problems.minLowerYears = `Số năm từ 0 đến ${YEARS_MAX}`;
    else if (Math.round(years * 10) / 10 !== years) problems.minLowerYears = 'Số năm tối đa 1 chữ số thập phân';
    if (form.note.trim().length > NOTE_MAX) problems.note = `Ghi chú tối đa ${NOTE_MAX} ký tự`;
    const anyProblem = certGroupProblem(form.certAny);
    const allProblem = certGroupProblem(form.certAll);
    if (anyProblem) problems.certAnyItemIds = anyProblem;
    if (allProblem) problems.certAllItemIds = allProblem;
    return problems;
  };

  const submit = async () => {
    const problems = validate();
    setLocal(problems);
    setError(null);
    if (Object.keys(problems).length > 0) {
      focusFirstCertSlot(problems);
      return;
    }
    const input: PositionStandardInput = {
      minProItemId: form.pro,
      minPoliticalItemId: form.political,
      certAnyItemIds: certGroupIds(form.certAny),
      certAllItemIds: certGroupIds(form.certAll),
      requireLowerExperience: noLower ? false : form.requireLower,
      minLowerYears: parseNumber(form.years) ?? 0,
      note: form.note.trim() === '' ? null : form.note.trim(),
      version: standard.version,
    };
    setBusy(true);
    try {
      await savePositionStandard(standard.positionId, input);
      void queryClient.invalidateQueries({ queryKey: POSITION_STANDARDS_QUERY_KEY });
      onDirtyChange(false);
      toast.success(`Đã lưu tiêu chuẩn chức vụ ${standard.name}`);
      // Nạp lại bản mới (version tăng) và đặt lại biểu mẫu.
      await onReloadRequested();
    } catch (cause) {
      if (isGateError(cause)) toast.error(GATE_SAVE_MESSAGE, { label: 'Thử lại', onClick: () => void submitRef.current?.() });
      else {
        const failure = toSubmitError(cause);
        if (failure.status === 409 && failure.code === 'VERSION_CONFLICT') setConflict(true);
        else setError(failure);
      }
    } finally {
      setBusy(false);
    }
  };
  submitRef.current = submit;

  const reload = async () => {
    setReloading(true);
    try {
      await onReloadRequested();
    } finally {
      setReloading(false);
    }
  };

  const sourceLink = (key: string) => {
    const message = fieldError(key);
    return message && message.startsWith('Chưa đặt nguồn') ? (
      <Link className="text-sm text-primary-700 hover:underline" to="/admin/criteria-sources">Cấu hình nguồn</Link>
    ) : null;
  };

  const criterionCombo = (id: string, label: string, criterion: 'PRO' | 'POLITICAL', items: RankedItem[], value: number | null, errorKey: string, onChange: (value: number | null) => void) => (
    <div>
      <Combobox
        id={id}
        label={label}
        options={itemOptions(items, value)}
        value={value}
        disabled={!hasSource(criterion)}
        placeholder="Không yêu cầu"
        hint={hasSource(criterion) ? undefined : NO_SOURCE_MESSAGE}
        error={fieldError(errorKey)}
        onChange={(next) => onChange(next === null ? null : Number(next))}
      />
      {sourceLink(errorKey)}
    </div>
  );

  const noRank = error?.status === 409 && error.code === 'POSITION_NO_RANK';
  const general = error && !noRank && (error.status === 0 || Object.keys(error.fields).every((key) => !['minProItemId', 'minPoliticalItemId', 'certAnyItemIds', 'certAllItemIds', 'minLowerYears', 'note'].includes(key))) ? error.message : null;
  const dirty = !sameForm(form, initial.current);

  return (
    <form
      noValidate
      aria-label={`Tiêu chuẩn ${standard.name}`}
      className="flex flex-col gap-4 rounded-md border border-line bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
        {standard.name}
        <RankBadge rankLevel={standard.rankLevel} />
        <span className="text-sm font-normal text-ink-600">{standard.configured ? '✓ Đã khai báo' : '○ Chưa khai báo'}</span>
      </h2>
      {noRank && (
        <p role="alert" className="rounded border border-danger-700 bg-danger-50 p-3 text-danger-700">
          Chức vụ chưa có cấp bậc, hãy gán cấp bậc trước khi khai báo tiêu chuẩn.{' '}
          <Link className="underline" to="/admin/lookups">Mở Danh mục › Chức vụ</Link>
        </p>
      )}
      {general && <p role="alert" className="rounded border border-danger-700 bg-danger-50 p-3 text-danger-700">{general}</p>}
      {criterionCombo('std-pro', 'Trình độ chuyên môn tối thiểu', 'PRO', pro, form.pro, 'minProItemId', (value) => set({ pro: value }))}
      {criterionCombo('std-political', 'Lý luận chính trị tối thiểu', 'POLITICAL', political, form.political, 'minPoliticalItemId', (value) => set({ political: value }))}

      <CertGroups
        any={form.certAny}
        all={form.certAll}
        items={certs}
        sourceFunctionId={certSource.functionId}
        errors={{ certAnyItemIds: fieldError('certAnyItemIds'), certAllItemIds: fieldError('certAllItemIds') }}
        onAnyChange={(certAny) => set({ certAny })}
        onAllChange={(certAll) => set({ certAll })}
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium text-ink-600">Kinh nghiệm giữ chức vụ cấp thấp liền kề</legend>
        <div className="flex flex-wrap items-end gap-4">
          <Switch
            label="Yêu cầu"
            checked={noLower ? false : form.requireLower}
            disabled={noLower}
            onChange={(requireLower) => set({ requireLower })}
          />
          <NumberInput
            label="Tối thiểu (năm)"
            value={form.years}
            disabled={noLower}
            hint="0 = chỉ cần đã từng giữ chức vụ đó"
            error={fieldError('minLowerYears')}
            wrapperClassName="w-48"
            onChange={(years) => set({ years })}
          />
        </div>
        <p className="text-sm text-ink-600">
          {noLower
            ? 'Chức vụ này đang ở cấp thấp nhất — tiêu chí kinh nghiệm không áp dụng.'
            : `Cấp liền kề thấp hơn: cấp ${lowerRank} (${lowerNames.join(', ')}). Giữ chức vụ cấp ${lowerRank} trở lên đều được tính.`}
        </p>
      </fieldset>

      <TextArea label="Ghi chú" rows={2} value={form.note} error={fieldError('note')} hint={`${form.note.length}/${NOTE_MAX}`} onChange={(event) => set({ note: event.target.value })} />

      <div className="flex justify-end gap-2">
        <Button
          disabled={!dirty || busy}
          onClick={() => {
            setForm(initial.current);
            setLocal({});
            setError(null);
            onDirtyChange(false);
          }}
        >
          Hủy thay đổi
        </Button>
        <Button variant="primary" type="submit" loading={busy} loadingText="Đang lưu…">
          Lưu tiêu chuẩn
        </Button>
      </div>
      {conflict && <VersionConflictDialog subject="tiêu chuẩn" busy={reloading} onKeep={() => setConflict(false)} onReload={() => void reload()} />}
    </form>
  );
}
