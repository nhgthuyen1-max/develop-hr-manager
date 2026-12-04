import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { GATE_SAVE_MESSAGE, isGateError } from '../../../api/client';
import type { FunctionDefinition } from '../../../api/functions';
import type { CriterionSource } from '../../../api/planning';
import { POSITION_STANDARDS_QUERY_KEY, saveDefaultGroup, type CertSource, type CriteriaInput, type PositionStandard, type StandardGroup } from '../../../api/positionStandards';
import { Button } from '../../../components/ui/Button';
import { Combobox } from '../../../components/ui/Combobox';
import { NumberInput, parseNumber } from '../../../components/ui/NumberInput';
import { RankBadge } from '../../../components/ui/RankBadge';
import { Switch } from '../../../components/ui/Switch';
import { TextArea } from '../../../components/ui/TextArea';
import { useToast } from '../../../components/ui/Toast';
import { VersionConflictDialog } from '../../../components/ui/VersionConflictDialog';
import { toSubmitError, type SubmitError } from '../formErrors';
import { CertGroups, certGroupIds, certGroupProblem, toCertGroup, type CertGroupKey, type CertGroupState } from './CertGroups';
import { ProOptions, proOptionsOf, proProblems, toProState, type MajorSourceState, type ProErrors, type ProState } from './ProOptions';
import { NO_SOURCE_MESSAGE, rankedItemsOf, rankedOptions } from './sourceItems';

const NOTE_MAX = 500;
const YEARS_MAX = 40;

export interface RankedPosition {
  id: number;
  name: string;
  rankLevel: number;
}

interface FormState {
  pro: ProState;
  political: number | null;
  certAny: CertGroupState;
  certAll: CertGroupState;
  requireLower: boolean;
  years: string;
  note: string;
}

const toForm = (group: StandardGroup): FormState => ({
  pro: toProState(group.proOptions),
  political: group.minPoliticalItemId,
  certAny: toCertGroup(group.certAnyItemIds),
  certAll: toCertGroup(group.certAllItemIds),
  requireLower: group.requireLowerExperience,
  years: String(group.minLowerYears).replace('.', ','),
  note: group.note ?? '',
});

const CERT_KEYS: CertGroupKey[] = ['certAnyItemIds', 'certAllItemIds'];

/** Đưa focus về ô 1 của nhóm chứng chỉ đầu tiên bị lỗi (UI-SPEC 16.2). */
const focusFirstCertSlot = (problems: Record<string, string>) => {
  const key = CERT_KEYS.find((candidate) => problems[candidate]);
  if (key) document.getElementById(`${key}-1`)?.focus();
};

const PRO_ERROR_KEYS = ['proOptions', 'proOptions.1', 'proOptions.0.minItemId', 'proOptions.1.minItemId', 'proOptions.0.majorItemIds', 'proOptions.1.majorItemIds', 'proFirst', 'proSecond'];

const RANK_MESSAGE = 'Trình độ này chưa được xếp bậc. Hãy xếp bậc ở Nguồn dữ liệu tiêu chí.';

/** Đổi lỗi của khối Trình độ (client + 400 `proOptions.*`) sang câu hiển thị (UI-SPEC 18.3). */
function proErrorsOf(fieldError: (key: string) => string | undefined): ProErrors {
  const has = (key: string) => fieldError(key) !== undefined;
  return {
    first: fieldError('proFirst') ?? (has('proOptions.0.minItemId') ? RANK_MESSAGE : undefined),
    second: fieldError('proSecond') ?? (has('proOptions.1.minItemId') ? RANK_MESSAGE : undefined),
    major1: has('proOptions.0.majorItemIds') ? MAJOR_MESSAGE : undefined,
    major2: has('proOptions.1.majorItemIds') ? MAJOR_MESSAGE : undefined,
    box2: has('proOptions.1') ? 'Trình độ thay thế đang trùng trình độ thứ nhất. Hãy đổi trình độ hoặc chuyên ngành.' : undefined,
    group: has('proOptions') ? 'Chỉ được đặt tối đa 2 trình độ' : undefined,
    rankLink1: has('proOptions.0.minItemId'),
    rankLink2: has('proOptions.1.minItemId'),
  };
}

const MAJOR_MESSAGE = 'Chuyên ngành không còn trong danh mục (trùng, đã xóa hoặc đã ẩn). Hãy bỏ khỏi danh sách và chọn lại.';

const sameForm = (a: FormState, b: FormState): boolean => JSON.stringify(a) === JSON.stringify(b);

interface Props {
  standard: PositionStandard;
  /** Nhóm đang sửa. */
  group: StandardGroup;
  positions: RankedPosition[];
  sources: CriterionSource[];
  functions: FunctionDefinition[];
  /** Chứng chỉ lấy từ chức năng "Chứng chỉ quản lý" (không qua nguồn tiêu chí). */
  certSource: CertSource;
  major: MajorSourceState;
  onDirtyChange: (dirty: boolean) => void;
  onReloadRequested: () => Promise<void>;
}

/** Panel khai báo 4 tiêu chí của một chức vụ (UI-SPEC 15.8a). Đặt `key` theo chức vụ + phiên bản để nạp lại. */
export function StandardForm({ standard, group, positions, sources, functions, certSource, major, onDirtyChange, onReloadRequested }: Props) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const initial = useRef(toForm(group));
  const [form, setForm] = useState<FormState>(initial.current);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<SubmitError | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const submitRef = useRef<() => Promise<void>>();

  const sourceOf = (criterion: CriterionSource['criterion']) => sources.find((source) => source.criterion === criterion);
  const proItems = rankedItemsOf(sourceOf('PRO'), functions);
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
    Object.assign(problems, proProblems(form.pro));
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
      if (problems.proFirst) document.getElementById('std-pro-1')?.focus();
      else if (problems.proSecond) document.getElementById('std-pro-2')?.focus();
      else focusFirstCertSlot(problems);
      return;
    }
    const input: CriteriaInput & { version: number } = {
      proOptions: proOptionsOf(form.pro),
      minPoliticalItemId: form.political,
      certAnyItemIds: certGroupIds(form.certAny),
      certAllItemIds: certGroupIds(form.certAll),
      requireLowerExperience: noLower ? false : form.requireLower,
      minLowerYears: parseNumber(form.years) ?? 0,
      note: form.note.trim() === '' ? null : form.note.trim(),
      version: group.version,
    };
    setBusy(true);
    try {
      await saveDefaultGroup(standard.positionId, input);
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

  const proErrors = proErrorsOf(fieldError);
  const noRank = error?.status === 409 && error.code === 'POSITION_NO_RANK';
  const general = error && !noRank && (error.status === 0 || Object.keys(error.fields).every((key) => ![...PRO_ERROR_KEYS, 'minPoliticalItemId', 'certAnyItemIds', 'certAllItemIds', 'minLowerYears', 'note'].includes(key))) ? error.message : null;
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
      <ProOptions state={form.pro} items={proItems} hasSource={hasSource('PRO')} major={major} errors={proErrors} onChange={(pro) => set({ pro })} />
      <div>
        <Combobox
          id="std-political"
          label="Lý luận chính trị tối thiểu"
          options={rankedOptions(political, form.political)}
          value={form.political}
          disabled={!hasSource('POLITICAL')}
          placeholder="Không yêu cầu"
          hint={hasSource('POLITICAL') ? undefined : NO_SOURCE_MESSAGE}
          error={fieldError('minPoliticalItemId')}
          onChange={(next) => set({ political: next === null ? null : Number(next) })}
        />
        {sourceLink('minPoliticalItemId')}
      </div>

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
