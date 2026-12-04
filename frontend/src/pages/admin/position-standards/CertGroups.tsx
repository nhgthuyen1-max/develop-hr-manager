import { AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Combobox, type ComboboxOption } from '../../../components/ui/Combobox';
import type { CertItem } from './sourceItems';

export const CERT_GROUP_MAX = 3;

/** Một nhóm chứng chỉ: `on` = đang tick; `slots` = các ô chọn (tối thiểu 3 ô, nhiều hơn khi dữ liệu cũ vượt 3). */
export interface CertGroupState {
  on: boolean;
  slots: Array<number | null>;
}

export const toCertGroup = (ids: number[]): CertGroupState => ({
  on: ids.length > 0,
  slots: [...ids, ...Array<null>(Math.max(0, CERT_GROUP_MAX - ids.length)).fill(null)],
});

export const certGroupIds = (group: CertGroupState): number[] =>
  group.on ? group.slots.filter((id): id is number => id !== null) : [];

export type CertGroupKey = 'certAnyItemIds' | 'certAllItemIds';

/** Lỗi phía client của một nhóm (rỗng khi hợp lệ). */
export function certGroupProblem(group: CertGroupState): string | undefined {
  const count = certGroupIds(group).length;
  if (!group.on) return undefined;
  if (count === 0) return 'Chọn ít nhất 1 chứng chỉ';
  if (count > CERT_GROUP_MAX) return 'Tối đa 3 chứng chỉ';
  return undefined;
}

interface GroupProps {
  groupKey: CertGroupKey;
  title: string;
  state: CertGroupState;
  /** Mục đã chọn ở nhóm còn lại (không cho chọn lại ở đây). */
  otherIds: number[];
  items: CertItem[];
  locked: boolean;
  error?: string;
  onChange: (next: CertGroupState) => void;
}

function CertGroup({ groupKey, title, state, otherIds, items, locked, error, onChange }: GroupProps) {
  const errorId = `${groupKey}-error`;
  const optionsFor = (slot: number): ComboboxOption[] => {
    const own = state.slots[slot];
    const taken = new Set<number>([...otherIds, ...state.slots.filter((id, index): id is number => id !== null && index !== slot)]);
    const options: ComboboxOption[] = items
      .filter((item) => !taken.has(item.id))
      .map((item) => ({ value: item.id, label: item.name, code: item.code, isActive: item.isActive || item.id === own }));
    if (own !== null && !options.some((option) => option.value === own)) options.push({ value: own, label: `Mục #${own} (không còn trong danh mục nguồn)`, isActive: false });
    return options;
  };
  const toggle = (on: boolean) => onChange(on ? { ...state, on } : toCertGroup([]));
  const choose = (slot: number, value: number | null) => onChange({ ...state, slots: state.slots.map((id, index) => (index === slot ? value : id)) });

  return (
    <fieldset className="flex flex-col gap-1" aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}>
      <legend className="sr-only">{title}</legend>
      <Checkbox label={title} checked={state.on} onChange={toggle} />
      {state.on && (
        <div className="ml-6 flex flex-col gap-2">
          {state.slots.map((value, slot) => (
            <Combobox
              key={slot}
              id={`${groupKey}-${slot + 1}`}
              label={`Chứng chỉ ${slot + 1} – nhóm ${title}`}
              required={slot === 0}
              disabled={locked}
              placeholder="Chọn chứng chỉ…"
              options={optionsFor(slot)}
              value={value}
              onChange={(next) => choose(slot, next === null ? null : Number(next))}
            />
          ))}
        </div>
      )}
      {error && (
        <p id={errorId} role="alert" className="ml-6 flex items-center gap-1 text-sm text-danger-700">
          <AlertCircle aria-hidden="true" className="h-4 w-4" />
          {error}
        </p>
      )}
    </fieldset>
  );
}

interface Props {
  any: CertGroupState;
  all: CertGroupState;
  items: CertItem[];
  /** Id chức năng "Chứng chỉ quản lý"; `null` = chưa có chức năng này. */
  sourceFunctionId: number | null;
  errors: Partial<Record<CertGroupKey, string>>;
  onAnyChange: (next: CertGroupState) => void;
  onAllChange: (next: CertGroupState) => void;
}

/** Hai nhóm chứng chỉ độc lập, mỗi nhóm tối đa 3 mục (UI-SPEC 16.2). */
export function CertGroups({ any, all, items, sourceFunctionId, errors, onAnyChange, onAllChange }: Props) {
  const locked = items.length === 0;
  const emptyNotice =
    sourceFunctionId === null ? (
      <>Chưa có chức năng &quot;Chứng chỉ quản lý&quot;. <Link className="underline" to="/admin/functions">Tạo ở Chức năng</Link></>
    ) : (
      <>Danh mục chứng chỉ của chức năng &quot;Chứng chỉ quản lý&quot; chưa có mục nào. <Link className="underline" to={`/admin/functions/${sourceFunctionId}`}>Mở chức năng</Link></>
    );
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium text-ink-600">Chứng chỉ quản lý</legend>
      <p className="text-sm text-ink-600">
        Đạt khi thỏa cả hai nhóm đã bật: có ít nhất 1 chứng chỉ ở nhóm &quot;Có 1 trong…&quot; và có đủ mọi chứng chỉ ở nhóm &quot;Phải có đủ…&quot;. Không tick ô nào nghĩa là không yêu cầu chứng chỉ.
      </p>
      {locked && (any.on || all.on) && <p role="status" className="rounded border border-warn-500 bg-warn-50 p-2 text-sm text-warn-800">{emptyNotice}</p>}
      <CertGroup groupKey="certAnyItemIds" title="Có 1 trong các chứng chỉ sau" state={any} otherIds={certGroupIds(all)} items={items} locked={locked} error={errors.certAnyItemIds} onChange={onAnyChange} />
      <CertGroup groupKey="certAllItemIds" title="Phải có đủ các chứng chỉ sau" state={all} otherIds={certGroupIds(any)} items={items} locked={locked} error={errors.certAllItemIds} onChange={onAllChange} />
    </fieldset>
  );
}
