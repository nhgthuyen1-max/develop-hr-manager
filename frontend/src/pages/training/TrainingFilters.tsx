import { useState } from 'react';
import { ChevronDown, ChevronUp, Search, SlidersHorizontal, X } from 'lucide-react';
import type { LinkStatus, TrainingListParams } from '../../api/training';
import { toOptions, useDepartments, useLookupItems, useUnits } from '../../api/lookups';
import { TRAINING_TYPE_LOOKUP } from '../../api/training';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { Combobox, type ComboboxOption } from '../../components/ui/Combobox';
import { DateInput } from '../../components/ui/DateInput';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { cn } from '../../utils/cn';
import { isoToDisplay } from '../../utils/date';
import { advancedCount, isFiltering } from './trainingParams';

export const DATE_ORDER_MESSAGE = 'Ngày bắt đầu từ không được sau ngày đến';

const SORT_OPTIONS = [
  { value: '-startDate', label: 'Ngày bắt đầu mới nhất' },
  { value: 'startDate', label: 'Ngày bắt đầu cũ nhất' },
  { value: 'staffCode', label: 'Mã CBVC' },
  { value: 'className', label: 'Tên lớp A→Z' },
];
const COMPLETED_OPTIONS = [
  { value: '', label: 'Tất cả' },
  { value: 'true', label: 'Đã hoàn thành' },
  { value: 'false', label: 'Chưa hoàn thành' },
];
const LINK_OPTIONS: { value: '' | LinkStatus; label: string }[] = [
  { value: '', label: 'Tất cả' },
  { value: 'LINKED', label: 'Đã liên kết' },
  { value: 'NOT_COMPLETED', label: 'Chờ hoàn thành' },
  { value: 'NO_LINK', label: 'Không liên kết' },
];

/** Cập nhật URL: `undefined` hoặc chuỗi rỗng = bỏ khóa; mọi thay đổi bộ lọc đưa về trang 1. */
export type PatchParams = (patch: Record<string, string | undefined>) => void;

interface Chip {
  id: string;
  label: string;
  keys: string[];
}

interface TrainingFiltersProps {
  params: TrainingListParams;
  searchText: string;
  onSearchText: (text: string) => void;
  dateOrderInvalid: boolean;
  /** Nhãn "NV001 — Lê Thị C" của `employeeId` (liên kết sâu); null khi chưa tra được. */
  employeeLabel: string | null;
  onPatch: PatchParams;
  onClear: () => void;
}

/** Thanh công cụ danh sách lớp: ô tìm, bộ lọc nhanh, panel nâng cao, sắp xếp và chip điều kiện (UI-SPEC 22.3). */
export function TrainingFilters({ params, searchText, onSearchText, dateOrderInvalid, employeeLabel, onPatch, onClear }: TrainingFiltersProps) {
  const units = useUnits();
  const departments = useDepartments(params.unitId ?? null);
  const types = useLookupItems(TRAINING_TYPE_LOOKUP);
  const count = advancedCount(params);
  const [advancedOpen, setAdvancedOpen] = useState(count > 0);
  const [mobileOpen, setMobileOpen] = useState(false);

  const unitOptions = toOptions(units.data);
  const departmentOptions = toOptions(departments.data);
  const typeOptions = [{ value: '', label: 'Tất cả' }, ...(types.data ?? []).filter((item) => item.isActive && !item.deleted).map((item) => ({ value: String(item.id), label: item.name }))];
  const nameOf = (options: ComboboxOption[], id: number | undefined) => options.find((o) => o.value === id)?.label ?? `#${id}`;

  const chips: Chip[] = [];
  if (params.q) chips.push({ id: 'q', label: `Tìm: ${params.q}`, keys: ['q'] });
  if (params.typeItemId !== undefined) {
    const label = typeOptions.find((o) => o.value === String(params.typeItemId))?.label ?? `#${params.typeItemId}`;
    chips.push({ id: 'type', label: `Loại hình: ${label}`, keys: ['typeItemId'] });
  }
  if (params.unitId !== undefined) chips.push({ id: 'unit', label: `Đơn vị: ${nameOf(unitOptions, params.unitId)}`, keys: ['unitId', 'departmentId'] });
  if (params.departmentId !== undefined) chips.push({ id: 'department', label: `Khoa/phòng: ${nameOf(departmentOptions, params.departmentId)}`, keys: ['departmentId'] });
  if (params.employeeId !== undefined) chips.push({ id: 'employee', label: `Nhân sự: ${employeeLabel ?? `#${params.employeeId}`}`, keys: ['employeeId'] });
  if (params.completed !== undefined) chips.push({ id: 'completed', label: params.completed ? 'Đã hoàn thành' : 'Chưa hoàn thành', keys: ['completed'] });
  if (params.linkStatus) chips.push({ id: 'link', label: `Liên kết: ${LINK_OPTIONS.find((o) => o.value === params.linkStatus)?.label}`, keys: ['linkStatus'] });
  if (params.startFrom || params.startTo) {
    chips.push({ id: 'start', label: `Bắt đầu: ${params.startFrom ? isoToDisplay(params.startFrom) : '…'} – ${params.startTo ? isoToDisplay(params.startTo) : '…'}`, keys: ['startFrom', 'startTo'] });
  }
  if (params.includeLeft) chips.push({ id: 'left', label: 'Gồm cả người đã nghỉ việc', keys: ['includeLeft'] });

  const removeChip = (chip: Chip) => {
    if (chip.keys.includes('q')) onSearchText('');
    onPatch(Object.fromEntries(chip.keys.map((key) => [key, undefined])));
  };

  return (
    <section aria-label="Tìm kiếm và bộ lọc" className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-56 flex-1 basis-56">
          <Input
            label="Tìm kiếm"
            type="search"
            leading={<Search className="h-4 w-4" aria-hidden="true" />}
            value={searchText}
            onChange={(event) => onSearchText(event.target.value)}
            placeholder="Tên lớp, trường, Mã CBVC, họ tên…"
            title="Gõ không dấu cũng được. Gõ đúng Mã CBVC để tìm đúng người đó."
          />
        </div>
        <Button
          className="sm:hidden"
          aria-expanded={mobileOpen}
          aria-controls="training-filter-block"
          icon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setMobileOpen((open) => !open)}
        >
          Bộ lọc{chips.filter((chip) => chip.id !== 'q').length > 0 ? ` (${chips.filter((chip) => chip.id !== 'q').length})` : ''}
        </Button>
      </div>

      <div id="training-filter-block" className={cn('flex-col gap-3 sm:flex', mobileOpen ? 'flex' : 'hidden')}>
      <div className="flex flex-wrap items-start gap-3">
        <Select
          label="Loại hình"
          wrapperClassName="w-56"
          options={typeOptions}
          value={params.typeItemId === undefined ? '' : String(params.typeItemId)}
          onChange={(value) => onPatch({ typeItemId: value || undefined })}
        />
        <Combobox
          label="Đơn vị"
          className="w-44"
          options={unitOptions}
          value={params.unitId ?? null}
          loading={units.isLoading}
          onChange={(value) => onPatch({ unitId: value === null ? undefined : String(value), departmentId: undefined })}
        />
        <Combobox
          label="Khoa/phòng"
          className="w-44"
          options={departmentOptions}
          value={params.departmentId ?? null}
          disabled={params.unitId === undefined}
          hint={params.unitId === undefined ? 'Chọn đơn vị trước' : undefined}
          loading={departments.isLoading}
          onChange={(value) => onPatch({ departmentId: value === null ? undefined : String(value) })}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          aria-expanded={advancedOpen}
          aria-controls="training-advanced-filters"
          icon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setAdvancedOpen((open) => !open)}
        >
          Bộ lọc nâng cao{count > 0 ? ` (${count})` : ''}
          {advancedOpen ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
        </Button>
        <Select label="Sắp xếp" wrapperClassName="ml-auto w-56" options={SORT_OPTIONS} value={params.sort ?? '-startDate'} onChange={(value) => onPatch({ sort: value })} />
      </div>

      {advancedOpen && (
        <div id="training-advanced-filters" className="grid gap-3 rounded-md border border-line bg-surface-muted p-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Hoàn thành"
            options={COMPLETED_OPTIONS}
            value={params.completed === undefined ? '' : String(params.completed)}
            onChange={(value) => onPatch({ completed: value || undefined })}
          />
          <Select label="Liên kết hồ sơ" options={LINK_OPTIONS} value={params.linkStatus ?? ''} onChange={(value) => onPatch({ linkStatus: value || undefined })} />
          <DateInput label="Bắt đầu từ" value={params.startFrom ?? ''} onChange={(value, valid) => valid && onPatch({ startFrom: value || undefined })} />
          <DateInput
            label="Bắt đầu đến"
            value={params.startTo ?? ''}
            error={dateOrderInvalid ? DATE_ORDER_MESSAGE : undefined}
            onChange={(value, valid) => valid && onPatch({ startTo: value || undefined })}
          />
          <div className="sm:col-span-2">
            <Checkbox label="Gồm cả người đã nghỉ việc" checked={params.includeLeft === true} onChange={(checked) => onPatch({ includeLeft: checked ? 'true' : undefined })} />
          </div>
        </div>
      )}
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-600">Đang lọc:</span>
          <ul aria-label="Điều kiện lọc đang bật" className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <li key={chip.id} className="inline-flex items-center gap-1 rounded-full border border-primary-200 bg-primary-50 py-0.5 pl-3 pr-1 text-sm text-primary-700">
                {chip.label}
                <button type="button" aria-label={`Bỏ điều kiện ${chip.label}`} className="rounded-full p-1 hover:bg-surface" onClick={() => removeChip(chip)}>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {isFiltering(params) && <Button variant="ghost" size="sm" onClick={onClear}>Xóa bộ lọc</Button>}
        </div>
      )}
    </section>
  );
}
