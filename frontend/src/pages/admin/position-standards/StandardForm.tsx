import { useRef, useState } from 'react';
import { Check, Circle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { GATE_SAVE_MESSAGE, isGateError } from '../../../api/client';
import type { FunctionDefinition } from '../../../api/functions';
import type { CriterionSource } from '../../../api/planning';
import {
  POSITION_STANDARDS_QUERY_KEY, createGroup, deleteGroup, saveDefaultGroup, updateGroup, DEFAULT_GROUP_NAME, MAX_CUSTOM_GROUPS,
  type CertSource, type CriteriaInput, type PositionStandard, type StandardGroup,
} from '../../../api/positionStandards';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Card } from '../../../components/ui/Card';
import { Combobox } from '../../../components/ui/Combobox';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { NumberInput, parseNumber } from '../../../components/ui/NumberInput';
import { RankBadge } from '../../../components/ui/RankBadge';
import { Switch } from '../../../components/ui/Switch';
import { TextArea } from '../../../components/ui/TextArea';
import { useToast } from '../../../components/ui/Toast';
import { VersionConflictDialog } from '../../../components/ui/VersionConflictDialog';
import { toSubmitError, type SubmitError } from '../formErrors';
import { GroupDepartmentsField } from './GroupDepartmentsField';
import { CertGroups, certGroupIds, certGroupProblem, toCertGroup, type CertGroupKey, type CertGroupState } from './CertGroups';
import { ProOptions, proOptionsOf, proProblems, toProState, type MajorSourceState, type ProErrors, type ProState } from './ProOptions';
import { NO_SOURCE_MESSAGE, rankedOptions, useRankedItems } from './sourceItems';

const NOTE_MAX = 500;
const YEARS_MAX = 40;
const NAME_MAX = 100;
const NAME_MESSAGE = 'Nhập tên nhóm (tối đa 100 ký tự)';

export interface RankedPosition {
  id: number;
  name: string;
  rankLevel: number;
}

interface FormState {
  name: string;
  departmentIds: number[];
  pro: ProState;
  political: number | null;
  certAny: CertGroupState;
  certAll: CertGroupState;
  requireLower: boolean;
  years: string;
  note: string;
}

const toForm = (group: StandardGroup): FormState => ({
  name: group.isDefault ? group.name : group.id === null ? '' : group.name,
  departmentIds: group.departments.map((department) => department.id),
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
  /** Nạp lại dữ liệu và đặt lại biểu mẫu (sau lưu, hoặc khi chọn "Tải lại" ở hộp xung đột phiên bản). `groupId` = nhóm vừa tạo. */
  onReloadRequested: (groupId?: number | null) => Promise<void>;
  /** Chỉ nạp lại danh sách nhóm, giữ nguyên dữ liệu đang nhập (để cập nhật khóa khoa/phòng). */
  onRefresh: () => Promise<void>;
  /** Sau khi xóa nhóm: nạp lại và chuyển về nhóm mặc định. */
  onGroupGone: (message?: string) => Promise<void>;
}

/** Panel khai báo 4 tiêu chí của một chức vụ (UI-SPEC 15.8a). Đặt `key` theo chức vụ + phiên bản để nạp lại. */
export function StandardForm({ standard, group, positions, sources, functions, certSource, major, onDirtyChange, onReloadRequested, onRefresh, onGroupGone }: Props) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const initial = useRef(toForm(group));
  const [form, setForm] = useState<FormState>(initial.current);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<SubmitError | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const isCustom = !group.isDefault;
  const isNew = isCustom && group.id === null;
  const otherGroups = standard.groups.filter((candidate) => !candidate.isDefault && candidate.id !== group.id);
  const submitRef = useRef<() => Promise<void>>();

  const sourceOf = (criterion: CriterionSource['criterion']) => sources.find((source) => source.criterion === criterion);
  const proItems = useRankedItems(sourceOf('PRO'), functions).items;
  const political = useRankedItems(sourceOf('POLITICAL'), functions).items;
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
    if (isCustom) {
      if (form.name.trim() === '' || form.name.trim().length > NAME_MAX) problems.name = NAME_MESSAGE;
      if (form.departmentIds.length === 0) problems.departmentIds = 'Chọn ít nhất 1 khoa/phòng';
    }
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
      if (problems.name) document.getElementById('std-group-name')?.focus();
      else if (problems.departmentIds) document.getElementById('std-group-departments')?.focus();
      else if (problems.proFirst) document.getElementById('std-pro-1')?.focus();
      else if (problems.proSecond) document.getElementById('std-pro-2')?.focus();
      else focusFirstCertSlot(problems);
      return;
    }
    const input: CriteriaInput = {
      proOptions: proOptionsOf(form.pro),
      minPoliticalItemId: form.political,
      certAnyItemIds: certGroupIds(form.certAny),
      certAllItemIds: certGroupIds(form.certAll),
      requireLowerExperience: noLower ? false : form.requireLower,
      minLowerYears: parseNumber(form.years) ?? 0,
      note: form.note.trim() === '' ? null : form.note.trim(),
    };
    setBusy(true);
    try {
      const named = form.name.trim();
      let savedId: number | null = group.id;
      if (!isCustom) await saveDefaultGroup(standard.positionId, { ...input, version: group.version });
      else if (isNew) savedId = (await createGroup(standard.positionId, { ...input, name: named, departmentIds: form.departmentIds })).groupId;
      else await updateGroup(standard.positionId, group.id as number, { ...input, name: named, departmentIds: form.departmentIds, version: group.version });
      void queryClient.invalidateQueries({ queryKey: POSITION_STANDARDS_QUERY_KEY });
      onDirtyChange(false);
      toast.success(`Đã lưu tiêu chuẩn nhóm '${isCustom ? named : group.name}' của ${standard.name}`);
      // Nạp lại bản mới (version tăng) và đặt lại biểu mẫu.
      await onReloadRequested(savedId);
    } catch (cause) {
      if (isGateError(cause)) toast.error(GATE_SAVE_MESSAGE, { label: 'Thử lại', onClick: () => void submitRef.current?.() });
      else {
        const failure = toSubmitError(cause);
        if (failure.status === 409 && failure.code === 'VERSION_CONFLICT') setConflict(true);
        else if (failure.status === 404) await onGroupGone('Nhóm không còn tồn tại');
        else {
          setError(failure);
          if (failure.code === 'DEPARTMENT_IN_OTHER_GROUP') {
            await onRefresh();
            document.getElementById('std-group-departments')?.focus();
          }
        }
      }
    } finally {
      setBusy(false);
    }
  };
  submitRef.current = submit;

  const remove = async () => {
    setDeleting(true);
    try {
      await deleteGroup(standard.positionId, group.id as number, group.version);
      void queryClient.invalidateQueries({ queryKey: POSITION_STANDARDS_QUERY_KEY });
      onDirtyChange(false);
      setConfirmingDelete(false);
      toast.success(`Đã xóa nhóm '${group.name}'`);
      await onGroupGone();
    } catch (cause) {
      setConfirmingDelete(false);
      if (isGateError(cause)) toast.error(GATE_SAVE_MESSAGE);
      else {
        const failure = toSubmitError(cause);
        if (failure.status === 409 && failure.code === 'VERSION_CONFLICT') setConflict(true);
        else if (failure.status === 404) await onGroupGone('Nhóm không còn tồn tại');
        else setError(failure);
      }
    } finally {
      setDeleting(false);
    }
  };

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
  const otherGroupConflict = error?.status === 409 && error.code === 'DEPARTMENT_IN_OTHER_GROUP';
  const nameFieldError = local.name ?? error?.fields.name;
  const nameError = nameFieldError && !local.name && !nameFieldError.includes(String(MAX_CUSTOM_GROUPS)) ? 'Đã có nhóm tên này trong chức vụ. Hãy đặt tên khác.' : local.name;
  const departmentsError = local.departmentIds ?? (otherGroupConflict
    ? `Khoa '${error?.fields.departmentName}' vừa được thêm vào nhóm '${error?.fields.groupName}' (người khác vừa lưu). Hãy bỏ khoa này khỏi danh sách rồi lưu lại.`
    : error?.fields.departmentIds ? 'Khoa/phòng không còn dùng được, hãy bỏ khỏi nhóm' : undefined);
  const noRank = error?.status === 409 && error.code === 'POSITION_NO_RANK';
  const general = error && !noRank && !otherGroupConflict && (error.status === 0 || Object.keys(error.fields).every((key) => ![...PRO_ERROR_KEYS, 'name', 'departmentIds', 'minPoliticalItemId', 'certAnyItemIds', 'certAllItemIds', 'minLowerYears', 'note'].includes(key))) ? error.message : null;
  const dirty = !sameForm(form, initial.current);

  return (
    <form
      noValidate
      aria-label={`Tiêu chuẩn ${standard.name}`}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Card className="flex flex-col gap-4 p-5">
      <h2 id="std-panel-title" tabIndex={-1} className="flex flex-wrap items-center gap-2 text-lg font-semibold focus:outline-none">
        {standard.name}
        <RankBadge rankLevel={standard.rankLevel} />
        <Badge tone={standard.configured ? 'success' : 'neutral'} icon={standard.configured ? <Check /> : <Circle />}>{standard.configured ? 'Đã khai báo' : 'Chưa khai báo'}</Badge>
      </h2>
      {error?.fields.name?.includes('tối đa') && error.fields.name.includes(String(MAX_CUSTOM_GROUPS)) && (
        <Callout tone="danger">Tối đa {MAX_CUSTOM_GROUPS} nhóm cho mỗi chức vụ</Callout>
      )}
      {isCustom ? (
        <>
          <Input
            id="std-group-name"
            label="Tên nhóm"
            required
            value={form.name}
            autoComplete="off"
            error={nameError}
            onChange={(event) => set({ name: event.target.value })}
          />
          <GroupDepartmentsField
            value={form.departmentIds}
            current={group.departments}
            otherGroups={otherGroups}
            error={departmentsError}
            onChange={(departmentIds) => set({ departmentIds })}
          />
        </>
      ) : (
        <div>
          <Input label="Tên nhóm" value={group.name} readOnly />
          <p className="mt-1 text-sm text-ink-600">Nhóm này áp dụng cho mọi khoa/phòng chưa thuộc nhóm nào. Chưa khai báo thì mọi tiêu chí là &quot;Không yêu cầu&quot;.</p>
        </div>
      )}
      {noRank && (
        <Callout tone="danger">
          Chức vụ chưa có cấp bậc, hãy gán cấp bậc trước khi khai báo tiêu chuẩn.{' '}
          <Link className="underline" to="/admin/catalogs?c=POSITION">Mở Danh mục › Chức vụ</Link>
        </Callout>
      )}
      {general && <Callout tone="danger">{general}</Callout>}
      </Card>
      <Card className="p-5"><ProOptions state={form.pro} items={proItems} hasSource={hasSource('PRO')} major={major} errors={proErrors} onChange={(pro) => set({ pro })} /></Card>
      <Card className="p-5">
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
      </Card>

      <Card className="p-5"><CertGroups
        any={form.certAny}
        all={form.certAll}
        items={certs}
        sourceFunctionId={certSource.functionId}
        errors={{ certAnyItemIds: fieldError('certAnyItemIds'), certAllItemIds: fieldError('certAllItemIds') }}
        onAnyChange={(certAny) => set({ certAny })}
        onAllChange={(certAll) => set({ certAll })}
      /></Card>

      <Card className="p-5"><fieldset className="flex flex-col gap-2">
        <legend className="text-base font-semibold">Kinh nghiệm giữ chức vụ cấp thấp liền kề</legend>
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
      </fieldset></Card>

      <Card className="p-5"><TextArea label="Ghi chú" rows={2} value={form.note} error={fieldError('note')} hint={`${form.note.length}/${NOTE_MAX}`} onChange={(event) => set({ note: event.target.value })} /></Card>

      <div className="sticky bottom-3 z-10 flex flex-wrap justify-end gap-2 rounded-lg border border-line bg-surface px-4 py-3 shadow-md">
        {isCustom && !isNew && (
          <Button variant="danger" className="mr-auto" disabled={busy} onClick={() => setConfirmingDelete(true)}>Xóa nhóm</Button>
        )}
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
      {confirmingDelete && (
        <Modal
          title={`Xóa nhóm '${group.name}'?`}
          size="sm"
          role="alertdialog"
          busy={deleting}
          onClose={() => setConfirmingDelete(false)}
          footer={
            <>
              <Button disabled={deleting} onClick={() => setConfirmingDelete(false)}>Hủy</Button>
              <Button variant="danger" loading={deleting} loadingText="Đang xóa…" onClick={() => void remove()}>Xóa nhóm</Button>
            </>
          }
        >
          <p>
            {group.departments.length > 0
              ? `${group.departments.length} khoa/phòng sẽ dùng tiêu chuẩn nhóm '${DEFAULT_GROUP_NAME}'.`
              : 'Nhóm này chưa có khoa/phòng nào.'}
          </p>
        </Modal>
      )}
      {conflict && <VersionConflictDialog subject="tiêu chuẩn" busy={reloading} onKeep={() => setConflict(false)} onReload={() => void reload()} />}
    </form>
  );
}
