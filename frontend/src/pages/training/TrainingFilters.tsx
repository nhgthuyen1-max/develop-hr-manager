import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Search, SlidersHorizontal, X } from 'lucide-react';
import { SCOPE_LABEL, type CourseScope, type LinkStatus, type TrainingListParams } from '../../api/training';
import { toOptions, useDepartments, useLookupItems, useUnits } from '../../api/lookups';
import { TRAINING_TYPE_LOOKUP } from '../../api/training';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { Combobox, type ComboboxOption } from '../../components/ui/Combobox';
import { DateInput } from '../../components/ui/DateInput';
import { Input } from '../../components/ui/Input';
import { NumberInput } from '../../components/ui/NumberInput';
import { Select } from '../../components/ui/Select';
import { cn } from '../../utils/cn';
import { isoToDisplay } from '../../utils/date';
import { advancedCount, isFiltering, parseCostMin, YEAR_MIN } from './trainingParams';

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

const SCOPE_OPTIONS = [{ value: '', label: 'Tất cả' }, { value: 'DOMESTIC', label: 'Trong nước' }, { value: 'FOREIGN', label: 'Nước ngoài' }];
const PLANNED_OPTIONS = [{ value: '', label: 'Tất cả' }, { value: '1', label: 'Có' }, { value: '0', label: 'Không' }];
const COST_MIN_MESSAGE = 'Kinh phí tối thiểu phải là số nguyên không âm';
const groupDigits = (value: number): string => value.toLocaleString('vi-VN');

/** Năm bắt đầu: từ (năm hiện tại + 1) giảm dần tới 2000; năm ngoài dải (từ URL) vẫn hiện để chọn đúng. */
function yearOptions(current: number | undefined) {
  const top = new Date().getFullYear() + 1;
  const years = Array.from({ length: top - YEAR_MIN + 1 }, (_, i) => top - i);
  if (current !== undefined && !years.includes(current)) years.unshift(current);
  return [{ value: '', label: 'Tất cả các năm' }, ...years.map((year) => ({ value: String(year), label: String(year) }))];
}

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
  const titles = useLookupItems('PROFESSIONAL_TITLE');
  const employeeTypes = useLookupItems('EMPLOYEE_TYPE');
  const count = advancedCount(params);
  const [costText, setCostText] = useState(params.costMin === undefined ? '' : String(params.costMin));
  const [costError, setCostError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  useEffect(() => {
    setCostText(params.costMin === undefined ? '' : String(params.costMin));
    setCostError(null);
  }, [params.costMin]);
  const [advancedOpen, setAdvancedOpen] = useState(count > 0);
  const [mobileOpen, setMobileOpen] = useState(false);

  const unitOptions = toOptions(units.data);
  const departmentOptions = toOptions(departments.data);
  const typeOptions = [{ value: '', label: 'Tất cả' }, ...(types.data ?? []).filter((item) => item.isActive && !item.deleted).map((item) => ({ value: String(item.id), label: item.name }))];
  const activeOptions = (items: typeof titles.data) => (items ?? []).filter((item) => item.isActive && !item.deleted).map((item) => ({ value: item.id, label: item.name, code: item.code }));
  const titleOptions = activeOptions(titles.data);
  const employeeTypeOptions = activeOptions(employeeTypes.data);
  /** "Chức danh: Bác sĩ chính"; chưa tra được tên thì "Chức danh #12" tạm thời. */
  const lookupChip = (items: typeof titles.data, id: number | undefined, label: string) => {
    const name = items?.find((item) => item.id === id)?.name;
    return name ? `${label}: ${name}` : `${label} #${id}`;
  };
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
  if (params.year !== undefined) chips.push({ id: 'year', label: `Năm: ${params.year}`, keys: ['year'] });
  if (params.scope) chips.push({ id: 'scope', label: `Phạm vi: ${SCOPE_LABEL[params.scope as CourseScope]}`, keys: ['scope'] });
  if (params.costMin !== undefined) chips.push({ id: 'costMin', label: `Kinh phí từ ${groupDigits(params.costMin)} VND`, keys: ['costMin'] });
  if (params.professionalTitleId !== undefined) chips.push({ id: 'title', label: lookupChip(titles.data, params.professionalTitleId, 'Chức danh'), keys: ['professionalTitleId'] });
  if (params.employeeTypeId !== undefined) chips.push({ id: 'etype', label: lookupChip(employeeTypes.data, params.employeeTypeId, 'Loại nhân viên'), keys: ['employeeTypeId'] });
  if (params.planned !== undefined) chips.push({ id: 'planned', label: `Quy hoạch: ${params.planned ? 'Có' : 'Không'}`, keys: ['planned'] });
  if (params.includeLeft) chips.push({ id: 'left', label: 'Gồm cả người đã nghỉ việc', keys: ['includeLeft'] });

  const removeChip = (chip: Chip) => {
    if (chip.keys.includes('q')) onSearchText('');
    setAnnounce(`Đã bỏ lọc ${chip.label}`);
    onPatch(Object.fromEntries(chip.keys.map((key) => [key, undefined])));
  };

  const commitCost = () => {
    const text = costText.replace(/\./g, '').trim();
    if (text === '') {
      setCostError(null);
      onPatch({ costMin: undefined });
    } else if (parseCostMin(text) === undefined) setCostError(COST_MIN_MESSAGE);
    else {
      setCostError(null);
      onPatch({ costMin: text });
    }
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
        <Select
          label="Năm bắt đầu"
          wrapperClassName="w-44"
          options={yearOptions(params.year)}
          value={params.year === undefined ? '' : String(params.year)}
          onChange={(value) => onPatch({ year: value || undefined })}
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
          <Select label="Phạm vi" options={SCOPE_OPTIONS} value={params.scope ?? ''} hint="Lớp cũ chưa ghi phạm vi chỉ hiện khi chọn Tất cả." onChange={(value) => onPatch({ scope: value || undefined })} />
          <NumberInput
            label="Kinh phí tối thiểu (VND)"
            integer
            value={costText}
            error={costError ?? undefined}
            hint="Tính cả nguồn khác."
            onChange={(value) => { setCostText(value); setCostError(null); }}
            onBlur={commitCost}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); commitCost(); } }}
          />
          <div className="sm:col-span-2 lg:col-span-4">
            <p className="text-sm font-medium text-ink-600">Nhân sự — theo hồ sơ hiện tại</p>
            <p className="text-xs text-ink-600">Lọc theo chức danh đang ghi ở hồ sơ, không phải lúc học.</p>
          </div>
          <FilterCombobox label="Chức danh nghề nghiệp" query={titles} options={titleOptions} value={params.professionalTitleId} onChange={(value) => onPatch({ professionalTitleId: value })} />
          <FilterCombobox label="Loại nhân viên" query={employeeTypes} options={employeeTypeOptions} value={params.employeeTypeId} onChange={(value) => onPatch({ employeeTypeId: value })} />
          <Select
            label="Thuộc quy hoạch"
            options={PLANNED_OPTIONS}
            value={params.planned === undefined ? '' : params.planned ? '1' : '0'}
            title="Có = còn mục quy hoạch chưa xóa với nhiệm kỳ kết thúc từ năm hiện tại trở đi."
            onChange={(value) => onPatch({ planned: value || undefined })}
          />
          {params.year !== undefined && (params.startFrom || params.startTo) && <p className="text-xs text-ink-600 sm:col-span-2 lg:col-span-4">Năm và khoảng ngày cùng áp dụng.</p>}
          <div className="sm:col-span-2">
            <Checkbox label="Gồm cả người đã nghỉ việc" checked={params.includeLeft === true} onChange={(checked) => onPatch({ includeLeft: checked ? 'true' : undefined })} />
          </div>
        </div>
      )}
      </div>

      <p role="status" className="sr-only">{announce}</p>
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

interface FilterComboboxProps {
  label: string;
  query: { isPending: boolean; isError: boolean; refetch: () => unknown };
  options: ComboboxOption[];
  value: number | undefined;
  onChange: (value: string | undefined) => void;
}

/** Ô chọn một mục danh mục để lọc; nạp lỗi thì báo ngay dưới ô và cho thử lại (các bộ lọc khác vẫn dùng được). */
function FilterCombobox({ label, query, options, value, onChange }: FilterComboboxProps) {
  return (
    <div>
      <Combobox label={label} options={options} value={value ?? null} loading={query.isPending} onChange={(next) => onChange(next === null ? undefined : String(next))} />
      {query.isError && (
        <p role="alert" className="mt-1 text-sm text-danger-700">
          Không tải được danh sách. <button type="button" className="underline" onClick={() => void query.refetch()}>Thử lại</button>
        </p>
      )}
    </div>
  );
}
