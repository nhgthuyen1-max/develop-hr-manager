import { useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Filter, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Combobox } from '../../components/ui/Combobox';
import { DateInput } from '../../components/ui/DateInput';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { lookupOptions } from '../../api/lookupOptions';
import { fetchLookupItems, useLookupItems } from '../../api/lookups';
import { catalogOf, type FunctionDefinition, type FunctionField } from '../../api/functions';
import { isoToDisplay } from '../../utils/date';

/** Tham số lọc theo trường chức năng: `ff.<fieldId>[.from|.to]` → giá trị. */
export type FieldFilterParams = Record<string, string>;

export const FF_PREFIX = 'ff.';
const FF_KEY = /^ff\.(\d+)(?:\.(from|to))?$/;

export const filterableFields = (definition: FunctionDefinition): FunctionField[] => definition.fields.filter((field) => field.filterable);

export interface FieldFilterChip {
  fieldId: number;
  label: string;
  /** Các khóa URL cần xóa khi bấm ✕. */
  keys: string[];
}

/** Chuyển các khóa `ff.*` trong URL thành chip "Chức năng › Trường: giá trị". */
/** Tên mục danh mục hệ thống theo khóa `<lookupType>:<id>` (cho chip lọc của trường `lookup`). */
export type LookupNames = ReadonlyMap<string, string>;

export function describeFieldFilters(params: Record<string, string>, definitions: FunctionDefinition[], lookupNames?: LookupNames): FieldFilterChip[] {
  const byField = new Map<number, Record<string, string>>();
  for (const [key, value] of Object.entries(params)) {
    const match = FF_KEY.exec(key);
    if (!match) continue;
    const id = Number(match[1]);
    byField.set(id, { ...byField.get(id), [match[2] ?? 'eq']: value });
  }
  const chips: FieldFilterChip[] = [];
  for (const [fieldId, values] of byField) {
    const definition = definitions.find((d) => d.fields.some((f) => f.id === fieldId));
    const field = definition?.fields.find((f) => f.id === fieldId);
    const keys = Object.keys(values).map((suffix) => (suffix === 'eq' ? `ff.${fieldId}` : `ff.${fieldId}.${suffix}`));
    if (!definition || !field) {
      chips.push({ fieldId, label: `Trường #${fieldId}`, keys });
      continue;
    }
    chips.push({ fieldId, label: `${definition.name} › ${field.label}: ${describeValue(definition, field, values, lookupNames)}`, keys });
  }
  return chips;
}

function describeValue(definition: FunctionDefinition, field: FunctionField, values: Record<string, string>, lookupNames?: LookupNames): string {
  switch (field.type) {
    case 'catalog': {
      const item = catalogOf(definition, field)?.items.find((i) => String(i.id) === values.eq);
      return item?.name ?? (values.eq ?? '');
    }
    case 'lookup':
      return lookupNames?.get(`${field.options.lookupType}:${values.eq}`) ?? (values.eq ?? '');
    case 'checkbox':
      return values.eq === 'true' || values.eq === '1' ? 'Có' : 'Không';
    case 'date':
      return range(isoToDisplay(values.from), isoToDisplay(values.to));
    case 'number':
      return range(values.from, values.to);
    default:
      return `chứa "${values.eq ?? ''}"`;
  }
}

const range = (from?: string, to?: string): string => (from && to ? `${from} – ${to}` : from ? `từ ${from}` : `đến ${to ?? ''}`);

interface FunctionFilterProps {
  definitions: FunctionDefinition[];
  /** Gọi khi người dùng bấm "Thêm điều kiện" với bộ tham số `ff.*` mới. */
  onAdd: (params: FieldFilterParams) => void;
}

/** Nút "+ Lọc theo chức năng": chọn chức năng → trường `filterable` → điều kiện theo kiểu. */
export function FunctionFilter({ definitions, onAdd }: FunctionFilterProps) {
  const [open, setOpen] = useState(false);
  const [functionId, setFunctionId] = useState<number | null>(null);
  const [fieldId, setFieldId] = useState<number | null>(null);
  const [value, setValue] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | undefined>();

  const definition = definitions.find((d) => d.id === functionId);
  const fields = useMemo(() => (definition ? filterableFields(definition) : []), [definition]);
  const field = fields.find((f) => f.id === fieldId);

  const reset = () => {
    setFunctionId(null);
    setFieldId(null);
    setValue('');
    setFrom('');
    setTo('');
    setError(undefined);
  };
  const changeField = (id: number | null) => {
    setFieldId(id);
    setValue('');
    setFrom('');
    setTo('');
    setError(undefined);
  };

  const submit = () => {
    if (!field) return;
    const key = `ff.${field.id}`;
    const params: FieldFilterParams = {};
    if (field.type === 'number' || field.type === 'date') {
      if (!from && !to) return setError('Nhập ít nhất một đầu của khoảng');
      if (from && to && (field.type === 'number' ? Number(from) > Number(to) : from > to)) return setError('Giá trị "từ" không được lớn hơn "đến"');
      if (field.type === 'number' && [from, to].some((v) => v !== '' && !Number.isFinite(Number(v.replace(',', '.'))))) return setError('Phải là số');
      if (from) params[`${key}.from`] = field.type === 'number' ? from.replace(',', '.') : from;
      if (to) params[`${key}.to`] = field.type === 'number' ? to.replace(',', '.') : to;
    } else {
      const text = value.trim();
      if (!text) return setError(field.type === 'catalog' || field.type === 'lookup' ? 'Hãy chọn một mục' : 'Hãy nhập giá trị cần lọc');
      params[key] = text;
    }
    onAdd(params);
    reset();
    setOpen(false);
  };

  if (!open) {
    return (
      <Button icon={<Filter className="h-4 w-4" aria-hidden="true" />} onClick={() => setOpen(true)}>
        Lọc theo chức năng
      </Button>
    );
  }

  const catalog = definition && field?.type === 'catalog' ? catalogOf(definition, field) : undefined;
  return (
    <section aria-label="Lọc theo chức năng" className="w-full rounded-md border border-line bg-surface p-3 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-ink-600">Nhân sự có ít nhất 1 bản ghi thỏa điều kiện. Nhiều điều kiện = AND.</p>
        <button type="button" aria-label="Đóng bộ lọc chức năng" className="rounded p-1 text-ink-500 hover:text-ink-900" onClick={() => { reset(); setOpen(false); }}>
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-2 grid gap-3 md:grid-cols-3">
        <Combobox
          label="Chức năng"
          clearable={false}
          options={definitions.map((d) => ({ value: d.id, label: d.name }))}
          value={functionId}
          onChange={(v) => {
            setFunctionId(v as number | null);
            changeField(null);
          }}
        />
        <Combobox
          label="Trường"
          clearable={false}
          disabled={!definition}
          options={fields.map((f) => ({ value: f.id, label: f.label }))}
          value={fieldId}
          onChange={(v) => changeField(v as number | null)}
          hint={definition && fields.length === 0 ? 'Chưa có trường nào cho phép lọc' : undefined}
        />
        {field && (
          <div>
            {field.type === 'catalog' && (
              <Combobox
                label="Giá trị"
                options={(catalog?.items ?? []).map((item) => ({ value: item.id, label: item.name, code: item.code, isActive: item.isActive, deleted: item.deleted }))}
                value={value ? Number(value) : null}
                onChange={(v) => setValue(v === null ? '' : String(v))}
                error={error}
              />
            )}
            {field.type === 'lookup' && (
              <LookupValueFilter lookupType={field.options.lookupType ?? ''} value={value ? Number(value) : null} onChange={(v) => setValue(v === null ? '' : String(v))} error={error} />
            )}
            {field.type === 'checkbox' && (
              <Select
                label="Giá trị"
                value={value}
                onChange={setValue}
                error={error}
                options={[{ value: '', label: '— Chọn —' }, { value: 'true', label: 'Có' }, { value: 'false', label: 'Không' }]}
              />
            )}
            {field.type === 'text' && <Input label="Chứa" value={value} onChange={(e) => setValue(e.target.value)} error={error} hint="Không phân biệt dấu" />}
            {field.type === 'number' && (
              <div className="grid grid-cols-2 gap-2">
                <Input label="Từ" inputMode="decimal" value={from} onChange={(e) => setFrom(e.target.value)} error={error} />
                <Input label="Đến" inputMode="decimal" value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
            )}
            {field.type === 'date' && (
              <div className="grid grid-cols-2 gap-2">
                <DateInput label="Từ ngày" value={from} onChange={(v) => setFrom(v)} error={error} />
                <DateInput label="Đến ngày" value={to} onChange={(v) => setTo(v)} />
              </div>
            )}
          </div>
        )}
      </div>
      <div className="mt-3 flex justify-end">
        <Button variant="primary" disabled={!field} onClick={submit}>
          Thêm điều kiện
        </Button>
      </div>
    </section>
  );
}

function LookupValueFilter({ lookupType, value, onChange, error }: { lookupType: string; value: number | null; onChange: (value: number | null) => void; error?: string }) {
  const query = useLookupItems(lookupType);
  return (
    <Combobox
      label="Giá trị"
      loading={query.isLoading}
      options={lookupOptions(query.data, lookupType)}
      value={value}
      onChange={(next) => onChange(next === null ? null : Number(next))}
      error={error}
    />
  );
}

/** Tải tên mục của mọi loại danh mục hệ thống mà các trường `lookup` lọc được đang dùng (cho chip). */
export function useLookupNames(definitions: FunctionDefinition[]): LookupNames {
  const types = [...new Set(definitions.flatMap((d) => d.fields.filter((f) => f.type === 'lookup' && f.options.lookupType).map((f) => f.options.lookupType as string)))];
  return useQueries({
    queries: types.map((type) => ({ queryKey: ['lookups', type], queryFn: () => fetchLookupItems(type) })),
    combine: (results) => {
      const names = new Map<string, string>();
      results.forEach((result, index) => result.data?.forEach((item) => names.set(`${types[index]}:${item.id}`, item.name)));
      return names;
    },
  });
}
