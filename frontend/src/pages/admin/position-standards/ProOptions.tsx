import { AlertCircle, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MAX_MAJORS_PER_OPTION, type MajorSource, type ProOption } from '../../../api/positionStandards';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Combobox } from '../../../components/ui/Combobox';
import { Skeleton } from '../../../components/ui/EmptyState';
import { MultiCombobox, type MultiValue } from '../../../components/ui/MultiCombobox';
import { NO_SOURCE_MESSAGE, rankedOptions, type RankedItem } from './sourceItems';

/** Một phương án trong biểu mẫu: trình độ (null = chưa chọn) + các chuyên ngành đã chọn. */
export interface ProSlot {
  minItemId: number | null;
  majorItemIds: number[];
}

/** Trạng thái khối Trình độ: PA1, PA2 và ô tick "Thêm trình độ thay thế". */
export interface ProState {
  first: ProSlot;
  second: ProSlot;
  alt: boolean;
}

const EMPTY_SLOT: ProSlot = { minItemId: null, majorItemIds: [] };

const toSlot = (option: ProOption | undefined): ProSlot => (option ? { minItemId: option.minItemId, majorItemIds: [...option.majorItemIds] } : { ...EMPTY_SLOT, majorItemIds: [] });

export const toProState = (options: ProOption[]): ProState => ({ first: toSlot(options[0]), second: toSlot(options[1]), alt: options.length > 1 });

/** Body gửi lên: PA1 (nếu đã chọn) và PA2 (nếu đang tick). */
export function proOptionsOf(state: ProState): ProOption[] {
  const slots = state.alt ? [state.first, state.second] : [state.first];
  return slots.filter((slot): slot is ProSlot & { minItemId: number } => slot.minItemId !== null).map((slot) => ({ minItemId: slot.minItemId, majorItemIds: slot.majorItemIds }));
}

/** Lỗi phía client của khối (UI-SPEC 18.3); rỗng khi hợp lệ. */
export function proProblems(state: ProState): { proFirst?: string; proSecond?: string } {
  if (!state.alt) return {};
  if (state.first.minItemId === null) return { proFirst: 'Chọn trình độ thứ nhất hoặc bỏ tick trình độ thứ hai' };
  if (state.second.minItemId === null) return { proSecond: 'Chọn trình độ thứ hai hoặc bỏ tick' };
  return {};
}

/** Nguồn chuyên ngành đã nạp ở cấp trang. */
export interface MajorSourceState {
  data?: MajorSource;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
}

/** Lỗi theo ô: `first`/`second` (trình độ), `major1`/`major2`, `box2` (khung PA2), `group` (cả khối). */
export interface ProErrors {
  first?: string;
  second?: string;
  major1?: string;
  major2?: string;
  box2?: string;
  group?: string;
  /** Gắn link "Nguồn dữ liệu tiêu chí" dưới ô trình độ có lỗi chưa xếp bậc. */
  rankLink1?: boolean;
  rankLink2?: boolean;
}

const link = 'text-sm text-primary-700 underline hover:text-primary-800';

function MajorNotice({ source }: { source: MajorSourceState }) {
  const { data } = source;
  if (source.failed) {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-2 rounded border border-danger-700 bg-danger-50 p-2 text-sm text-danger-700">
        Không tải được danh mục Chuyên ngành
        <Button size="sm" onClick={source.onRetry}>Thử lại</Button>
      </p>
    );
  }
  if (!data || (data.status === 'OK' && data.items.length > 0)) return null;
  const body =
    data.status === 'NO_PRO_SOURCE' ? (
      <>Chưa đặt nguồn Trình độ chuyên môn <Link className={link} to="/admin/criteria-sources">Cấu hình nguồn</Link></>
    ) : data.status === 'NO_MAJOR_FIELD' ? (
      <>Chưa có danh mục &quot;Chuyên ngành&quot; trong chức năng &quot;{data.functionName}&quot;. <Link className={link} to={`/admin/functions/${data.functionId}`}>Tạo ở Chức năng</Link></>
    ) : (
      <>Danh mục Chuyên ngành chưa có mục nào. <Link className={link} to={`/admin/functions/${data.functionId}`}>Mở chức năng</Link></>
    );
  return (
    <p role="status" className="flex items-start gap-1 rounded border border-warn-500 bg-warn-50 p-2 text-sm text-warn-800">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{body}</span>
    </p>
  );
}

interface SlotFieldsProps {
  n: 1 | 2;
  slot: ProSlot;
  /** Mục trình độ của phương án còn lại (không cho chọn trùng). */
  otherLevel: number | null;
  items: RankedItem[];
  hasSource: boolean;
  major: MajorSourceState;
  levelLabel: string;
  majorLabel: string;
  levelError?: string;
  majorError?: string;
  rankLink?: boolean;
  onChange: (next: ProSlot) => void;
}

function SlotFields({ n, slot, otherLevel, items, hasSource, major, levelLabel, majorLabel, levelError, majorError, rankLink, onChange }: SlotFieldsProps) {
  const source = major.data;
  const usable = source?.status === 'OK' && source.items.length > 0;
  const locked = slot.minItemId === null;
  const options = (source?.items ?? []).map((item) => ({ value: item.id, label: item.name, code: item.code, isActive: item.isActive }));
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Combobox
          id={`std-pro-${n}`}
          label={levelLabel}
          required={n === 2}
          options={rankedOptions(items, slot.minItemId, otherLevel)}
          value={slot.minItemId}
          disabled={!hasSource}
          placeholder="Không yêu cầu"
          hint={hasSource ? undefined : NO_SOURCE_MESSAGE}
          error={levelError}
          onChange={(next) => onChange(next === null ? toSlot(undefined) : { ...slot, minItemId: Number(next) })}
        />
        {rankLink && <Link className={link} to="/admin/criteria-sources">Nguồn dữ liệu tiêu chí</Link>}
      </div>
      {major.loading ? (
        <Skeleton className="h-9 w-full" />
      ) : (
        <MultiCombobox
          id={`std-major-${n}`}
          label={majorLabel}
          options={options}
          value={slot.majorItemIds}
          disabled={locked}
          readOnlyChips={!usable || locked}
          max={MAX_MAJORS_PER_OPTION}
          placeholder="Chọn chuyên ngành…"
          hint={locked ? 'Chọn trình độ trước' : slot.majorItemIds.length >= MAX_MAJORS_PER_OPTION ? `Tối đa ${MAX_MAJORS_PER_OPTION} chuyên ngành` : 'Không yêu cầu chuyên ngành'}
          error={majorError}
          emptyMessage="Danh mục Chuyên ngành chưa có mục nào."
          onChange={(next: MultiValue[]) => onChange({ ...slot, majorItemIds: next.map(Number) })}
          onClearAll={() => onChange({ ...slot, majorItemIds: [] })}
        />
      )}
    </div>
  );
}

interface Props {
  state: ProState;
  items: RankedItem[];
  hasSource: boolean;
  major: MajorSourceState;
  errors: ProErrors;
  onChange: (next: ProState) => void;
}

/** Khối "Trình độ chuyên môn": 1–2 phương án thay thế nhau, mỗi phương án kèm chuyên ngành (UI-SPEC 18.3). */
export function ProOptions({ state, items, hasSource, major, errors, onChange }: Props) {
  const toggle = (alt: boolean) => {
    onChange(alt ? { ...state, alt } : { ...state, alt, second: toSlot(undefined) });
    if (alt) window.setTimeout(() => document.getElementById('std-pro-2')?.focus(), 0);
  };
  const canTick = state.first.minItemId !== null || state.alt;
  return (
    <fieldset className="flex flex-col gap-3" aria-invalid={errors.group ? true : undefined}>
      <legend className="text-sm font-medium text-ink-600">Trình độ chuyên môn</legend>
      <SlotFields
        n={1}
        slot={state.first}
        otherLevel={state.alt ? state.second.minItemId : null}
        items={items}
        hasSource={hasSource}
        major={major}
        levelLabel="Trình độ chuyên môn tối thiểu"
        majorLabel="Chuyên ngành"
        levelError={errors.first}
        majorError={errors.major1}
        rankLink={errors.rankLink1}
        onChange={(first) => onChange({ ...state, first })}
      />
      <MajorNotice source={major} />
      <div>
        <Checkbox
          label="Thêm trình độ thay thế (chỉ cần đạt 1 trong 2)"
          checked={state.alt}
          disabled={!canTick}
          aria-describedby={canTick ? undefined : 'std-pro-alt-hint'}
          onChange={toggle}
        />
        {!canTick && <p id="std-pro-alt-hint" className="text-xs text-ink-600">Chọn trình độ thứ nhất trước</p>}
      </div>
      {state.alt && (
        <div className="ml-6 flex flex-col gap-2 rounded border border-line p-3" role="group" aria-label="Trình độ thay thế">
          <SlotFields
            n={2}
            slot={state.second}
            otherLevel={state.first.minItemId}
            items={items}
            hasSource={hasSource}
            major={major}
            levelLabel="Trình độ thay thế – trình độ tối thiểu"
            majorLabel="Chuyên ngành của trình độ thay thế"
            levelError={errors.second}
            majorError={errors.major2}
            rankLink={errors.rankLink2}
            onChange={(second) => onChange({ ...state, second })}
          />
          {errors.box2 && <FieldMessage id="std-pro-box2-error" message={errors.box2} />}
        </div>
      )}
      <p className="text-sm text-ink-600">Có cả hai trình độ thì chỉ cần đạt một. Chỉ có dữ liệu của một trình độ thì phải đạt trình độ đó.</p>
      {errors.group && <FieldMessage id="std-pro-group-error" message={errors.group} />}
    </fieldset>
  );
}

function FieldMessage({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-1 text-sm text-danger-700">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        <span className="sr-only">Lỗi: </span>
        {message}
      </span>
    </p>
  );
}
