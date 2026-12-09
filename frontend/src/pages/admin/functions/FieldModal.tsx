import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLookupTypes } from '../../../api/lookupAdmin';
import { createField, MAX_FILTERABLE, slugify, updateField, type FieldInput } from '../../../api/functionAdmin';
import type { FieldOptions, FieldType, FunctionDefinition, FunctionField } from '../../../api/functions';
import { Callout } from '../../../components/ui/Callout';
import { Button } from '../../../components/ui/Button';
import { Combobox } from '../../../components/ui/Combobox';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { NumberInput, parseNumber } from '../../../components/ui/NumberInput';
import { Select } from '../../../components/ui/Select';
import { hasUnmappedError, toSubmitError, type SubmitError } from '../formErrors';

export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  text: 'Văn bản',
  number: 'Số',
  date: 'Ngày',
  catalog: 'Danh mục',
  lookup: 'Danh mục hệ thống',
  lookup_attr: 'Thông tin theo liên kết',
  checkbox: 'Hộp chọn',
  file: 'Tệp đính kèm',
};
// `lookup_attr` chỉ cấu hình được ở FieldModal mới (DM-F05); modal hiện tại chưa chọn được kiểu này.
const TYPE_OPTIONS = (Object.keys(FIELD_TYPE_LABEL) as FieldType[]).filter((value) => value !== 'lookup_attr').map((value) => ({ value, label: FIELD_TYPE_LABEL[value] }));
const KNOWN = ['label', 'type', 'options.maxLength', 'options.min', 'options.max', 'options.catalogId', 'options.lookupType', 'lookupType', 'filterable', 'key'];

export interface FieldSaved {
  field: FunctionField;
  warnings: string[];
}

interface Props {
  definition: FunctionDefinition;
  /** Có `field` → sửa. */
  field?: FunctionField;
  onClose: () => void;
  onSaved: (result: FieldSaved) => void;
  /** Chuyển sang tab Danh mục khi chưa có danh mục. */
  onGoToCatalogs: () => void;
}

const numberText = (value: number | undefined): string => (value === undefined ? '' : String(value));

/** Gom các ô nhập theo kiểu thành `options` gửi backend (chỉ khóa hợp lệ với kiểu đó). */
function buildOptions(type: FieldType, form: { multiline: boolean; maxLength: string; integer: boolean; min: string; max: string; catalogId: number | null; lookupType: string | null }): FieldOptions {
  if (type === 'text') {
    const maxLength = parseNumber(form.maxLength);
    return { ...(form.multiline ? { multiline: true } : {}), ...(maxLength !== null ? { maxLength } : {}) };
  }
  if (type === 'number') {
    const min = parseNumber(form.min);
    const max = parseNumber(form.max);
    return { ...(form.integer ? { integer: true } : {}), ...(min !== null ? { min } : {}), ...(max !== null ? { max } : {}) };
  }
  if (type === 'catalog' && form.catalogId !== null) return { catalogId: form.catalogId };
  if (type === 'lookup' && form.lookupType) return { lookupType: form.lookupType };
  return {};
}

/** Modal thêm/sửa trường: ô tùy chọn đổi theo kiểu; lỗi 409 `FIELD_TYPE_LOCKED` hiện thành khối lỗi. */
export function FieldModal({ definition, field, onClose, onSaved, onGoToCatalogs }: Props) {
  const [label, setLabel] = useState(field?.label ?? '');
  const [type, setType] = useState<FieldType>(field?.type ?? 'text');
  const [required, setRequired] = useState(field?.required ?? false);
  const [filterable, setFilterable] = useState(field?.filterable ?? false);
  const [showInList, setShowInList] = useState(field?.showInList ?? true);
  const [multiline, setMultiline] = useState(field?.options.multiline ?? false);
  const [maxLength, setMaxLength] = useState(numberText(field?.options.maxLength));
  const [integer, setInteger] = useState(field?.options.integer ?? false);
  const [min, setMin] = useState(numberText(field?.options.min));
  const [max, setMax] = useState(numberText(field?.options.max));
  const [catalogId, setCatalogId] = useState<number | null>(field?.options.catalogId ?? null);
  const [lookupType, setLookupType] = useState<string | null>(field?.options.lookupType ?? null);
  const lookupTypes = useLookupTypes();
  const [error, setError] = useState<SubmitError | null>(null);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filterableUsed = definition.fields.filter((f) => f.filterable && f.id !== field?.id).length;
  const filterLeft = MAX_FILTERABLE - filterableUsed;
  const filterCountLabel = `Còn ${Math.max(0, filterLeft)}/${MAX_FILTERABLE}`;
  const catalogOptions = definition.catalogs.map((catalog) => ({ value: String(catalog.id), label: catalog.name }));
  const changeType = (next: FieldType) => {
    setType(next);
    if (next === 'file') setFilterable(false);
  };

  const submit = async () => {
    if (!label.trim()) return setLabelError('Nhãn là bắt buộc');
    setLabelError(null);
    if (type === 'lookup' && !lookupType) return setError({ message: 'Chọn loại danh mục hệ thống', fields: { 'options.lookupType': 'Chọn loại danh mục hệ thống' }, status: 400, code: 'VALIDATION_ERROR' });
    setBusy(true);
    setError(null);
    const input: FieldInput = {
      label: label.trim(),
      type,
      required,
      filterable: type === 'file' ? false : filterable,
      showInList,
      options: buildOptions(type, { multiline, maxLength, integer, min, max, catalogId, lookupType }),
    };
    try {
      if (field) {
        const { warnings = [], ...updated } = await updateField(field.id, input);
        onSaved({ field: updated, warnings });
      } else {
        onSaved({ field: await createField(definition.id, input), warnings: [] });
      }
    } catch (cause) {
      setError(toSubmitError(cause));
    } finally {
      setBusy(false);
    }
  };

  const savingIndexes = busy && field !== undefined && filterable && !field.filterable;
  const typeNote = field ? 'Nếu trường đã có dữ liệu thì không đổi được kiểu hoặc danh mục — hãy tạo trường mới.' : undefined;

  return (
    <Modal
      title={field ? `Sửa trường ${field.label}` : 'Thêm trường'}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" loading={busy} loadingText={savingIndexes ? 'Đang lập chỉ mục…' : 'Đang lưu…'} onClick={() => void submit()}>Lưu</Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error && (error.code === 'FIELD_TYPE_LOCKED' || hasUnmappedError(error, KNOWN)) && (
          <Callout tone="danger">{error.message}</Callout>
        )}
        <Input label="Nhãn" required maxLength={100} value={label} error={labelError ?? error?.fields.label} onChange={(event) => {
            setLabelError(null);
            setLabel(event.target.value);
          }} />
        <Input
          label="Khóa (key)"
          readOnly
          className="font-mono"
          value={field?.key ?? slugify(label)}
          error={error?.fields.key}
          hint="Tự sinh từ nhãn, không đổi được sau khi tạo."
        />
        <Select label="Kiểu" required value={type} options={TYPE_OPTIONS} error={error?.fields.type} hint={typeNote} onChange={(value) => changeType(value as FieldType)} />

        {type === 'text' && (
          <>
            <Checkbox label="Nhiều dòng" checked={multiline} onChange={setMultiline} />
            <NumberInput label="Độ dài tối đa" integer value={maxLength} error={error?.fields['options.maxLength']} onChange={setMaxLength} hint={multiline ? 'Tối đa 4.000 ký tự' : 'Tối đa 500 ký tự'} />
          </>
        )}
        {type === 'number' && (
          <>
            <Checkbox label="Số nguyên" checked={integer} onChange={setInteger} />
            <div className="grid grid-cols-2 gap-3">
              <NumberInput label="Nhỏ nhất" value={min} error={error?.fields['options.min']} onChange={setMin} />
              <NumberInput label="Lớn nhất" value={max} error={error?.fields['options.max']} onChange={setMax} />
            </div>
          </>
        )}
        {type === 'catalog' &&
          (catalogOptions.length === 0 ? (
            <p>
              Chức năng này chưa có danh mục.{' '}
              <Link to="#catalogs" className="text-primary-700 hover:underline" onClick={(event) => { event.preventDefault(); onGoToCatalogs(); }}>
                Tạo danh mục ở tab Danh mục
              </Link>
            </p>
          ) : (
            <Select
              label="Danh mục"
              required
              value={catalogId === null ? '' : String(catalogId)}
              options={[{ value: '', label: '— Chọn danh mục —' }, ...catalogOptions]}
              error={error?.fields['options.catalogId']}
              onChange={(value) => setCatalogId(value === '' ? null : Number(value))}
            />
          ))}

        {type === 'lookup' && (
          <Combobox
            label="Loại danh mục hệ thống"
            required
            clearable={false}
            loading={lookupTypes.isLoading}
            options={(lookupTypes.data ?? []).map((info) => ({ value: info.type, label: info.label }))}
            value={lookupType}
            error={error?.fields['options.lookupType'] ?? error?.fields.lookupType}
            hint="Dùng chung danh mục của hệ thống, không phải danh mục riêng của chức năng."
            onChange={(next) => setLookupType(next === null ? null : String(next))}
          />
        )}

        <Checkbox label="Bắt buộc" checked={required} onChange={setRequired} />
        {type !== 'file' && (
          <div>
            <Checkbox label="Cho phép lọc" checked={filterable} onChange={setFilterable} error={error?.fields.filterable} />
            <p className="text-xs text-ink-500">{filterCountLabel} trường lọc</p>
          </div>
        )}
        <Checkbox label="Hiện ở bảng" checked={showInList} onChange={setShowInList} />
      </form>
    </Modal>
  );
}
