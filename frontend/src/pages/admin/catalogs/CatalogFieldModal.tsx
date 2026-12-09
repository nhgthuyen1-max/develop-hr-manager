import { useState } from 'react';
import {
  createCatalogField, updateCatalogField, type CatalogDetail, type CatalogField, type CatalogFieldOptions, type CatalogFieldType,
} from '../../../api/catalogs';
import { GATE_ERROR_CODES, GATE_SAVE_MESSAGE } from '../../../api/client';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { NumberInput, parseNumber } from '../../../components/ui/NumberInput';
import { Select } from '../../../components/ui/Select';
import { Switch } from '../../../components/ui/Switch';
import { toSubmitError, type SubmitError } from '../formErrors';
import { FieldPreviewPanel } from './FieldPreviewPanel';
import { buildLinkOptions, LookupAttrOptionsEditor, LookupOptionsEditor, type SiblingField } from './FieldOptionEditors';

export const CATALOG_FIELD_TYPE_LABEL: Record<CatalogFieldType, string> = {
  text: 'Văn bản',
  number: 'Số',
  date: 'Ngày',
  checkbox: 'Có/không',
  lookup: 'Danh mục',
  lookup_attr: 'Thông tin theo liên kết',
};
const TYPE_OPTIONS = (Object.keys(CATALOG_FIELD_TYPE_LABEL) as CatalogFieldType[]).map((value) => ({ value, label: CATALOG_FIELD_TYPE_LABEL[value] }));
const LOCKED_CODES = ['FIELD_TYPE_LOCKED', 'FIELD_IN_USE'];
const MAPPED = ['label', 'type', 'options.lookupType', 'options.displayFieldKey', 'options.filter', 'options.sourceFieldKey', 'options.targetFieldKey', 'options.maxLength', 'options.min', 'options.max'];

interface Props {
  catalog: CatalogDetail;
  /** Có `field` → sửa. */
  field?: CatalogField;
  onClose: () => void;
  onSaved: (saved: CatalogField, created: boolean) => void;
}

const textOf = (value: number | undefined): string => (value === undefined ? '' : String(value));

/** Tùy chọn gửi backend theo kiểu; bỏ phần thừa của kiểu khác. */
function buildOptions(type: CatalogFieldType, options: CatalogFieldOptions, text: { maxLength: string; min: string; max: string }): CatalogFieldOptions {
  switch (type) {
    case 'text': {
      const maxLength = parseNumber(text.maxLength);
      return { ...(options.multiline ? { multiline: true } : {}), ...(maxLength !== null ? { maxLength } : {}) };
    }
    case 'number': {
      const min = parseNumber(text.min);
      const max = parseNumber(text.max);
      return { ...(options.integer ? { integer: true } : {}), ...(min !== null ? { min } : {}), ...(max !== null ? { max } : {}) };
    }
    case 'lookup':
    case 'lookup_attr':
      return buildLinkOptions(type, options);
    default:
      return {};
  }
}

/** Modal thêm/sửa trường thông tin của danh mục (UI-SPEC 20.6.2, ngữ cảnh danh mục). Khóa (`key`) sinh từ nhãn và không đổi. */
export function CatalogFieldModal({ catalog, field, onClose, onSaved }: Props) {
  const editing = field !== undefined;
  const [label, setLabel] = useState(field?.label ?? '');
  const [type, setType] = useState<CatalogFieldType>(field?.type ?? 'text');
  const [showInList, setShowInList] = useState(field?.showInList ?? true);
  const [options, setOptions] = useState<CatalogFieldOptions>(field?.options ?? {});
  const [text, setText] = useState({ maxLength: textOf(field?.options.maxLength), min: textOf(field?.options.min), max: textOf(field?.options.max) });
  const [filterReset, setFilterReset] = useState(false);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<SubmitError | null>(null);
  const [busy, setBusy] = useState(false);

  const siblings: SiblingField[] = catalog.fields.filter((other) => other.id !== field?.id);
  const changeType = (next: CatalogFieldType) => {
    setType(next);
    setOptions({});
    setLocal({});
    setError(null);
  };

  const validate = (): boolean => {
    const problems: Record<string, string> = {};
    if (!label.trim()) problems.label = 'Nhãn là bắt buộc';
    else if (label.trim().length > 100) problems.label = 'Nhãn tối đa 100 ký tự';
    if (type === 'lookup') {
      if (!options.lookupType) problems['options.lookupType'] = 'Chọn một danh mục đang hoạt động.';
      if (options.filter && (!options.filter.sourceFieldKey || !options.filter.targetFieldKey)) problems['options.filter'] = 'Chọn trường nguồn và trường đối chiếu, hoặc tắt lọc.';
    }
    if (type === 'lookup_attr') {
      if (!options.sourceFieldKey) problems['options.sourceFieldKey'] = 'Chọn trường liên kết.';
      if (!options.targetFieldKey) problems['options.targetFieldKey'] = 'Chọn thông tin cần hiện.';
    }
    if (type === 'number') {
      const min = parseNumber(text.min);
      const max = parseNumber(text.max);
      if (min !== null && max !== null && min > max) problems['options.max'] = 'Tối đa phải lớn hơn hoặc bằng tối thiểu';
    }
    setLocal(problems);
    return Object.keys(problems).length === 0;
  };

  const submit = async () => {
    if (!validate()) return;
    setBusy(true);
    setError(null);
    const built = buildOptions(type, options, text);
    try {
      const saved = field
        ? await updateCatalogField(field.id, { label: label.trim(), showInList, options: built, ...(type !== field.type ? { type } : {}) })
        : await createCatalogField(catalog.id, { label: label.trim(), type, showInList, options: built });
      onSaved(saved, !field);
    } catch (cause) {
      setError(toSubmitError(cause));
    } finally {
      setBusy(false);
    }
  };

  const fieldError = (key: string) => local[key] ?? error?.fields[key];
  const errors = Object.fromEntries([...MAPPED, 'options.lookupType'].map((key) => [key, fieldError(key)]));
  const hasFieldError = error !== null && Object.keys(error.fields).some((key) => MAPPED.includes(key));
  const locked = error !== null && error.status === 409 && LOCKED_CODES.includes(error.code);
  const gate = error !== null && error.status === 503 && GATE_ERROR_CODES.includes(error.code);
  const general = error && !hasFieldError && !locked ? (gate ? GATE_SAVE_MESSAGE : error.message) : null;

  return (
    <Modal
      title={editing ? 'Sửa trường' : 'Thêm trường'}
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" loading={busy} loadingText="Đang lưu…" onClick={() => void submit()}>Lưu</Button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <form className="flex flex-col gap-3" noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          {locked && <Callout tone="danger">Trường đã có dữ liệu nên không đổi kiểu hoặc danh mục nguồn được. Hãy tạo trường mới. ({error?.message})</Callout>}
          {general && <Callout tone="danger">{general}</Callout>}
          <Input label="Nhãn" required maxLength={100} value={label} error={fieldError('label')} onChange={(event) => setLabel(event.target.value)} />
          {editing && <p className="-mt-2 text-xs text-ink-600">Khóa: <code className="font-mono">{field.key}</code> (không đổi được)</p>}
          <Select
            label="Kiểu"
            required
            value={type}
            options={TYPE_OPTIONS}
            error={fieldError('type')}
            hint="Không đổi được kiểu khi trường đã có dữ liệu — hãy tạo trường mới."
            onChange={(value) => changeType(value as CatalogFieldType)}
          />
          {type === 'text' && (
            <>
              <Checkbox label="Nhiều dòng" checked={options.multiline === true} onChange={(checked) => setOptions({ ...options, multiline: checked })} />
              <NumberInput label="Độ dài tối đa" integer value={text.maxLength} error={fieldError('options.maxLength')} onChange={(value) => setText({ ...text, maxLength: value })} />
            </>
          )}
          {type === 'number' && (
            <>
              <Checkbox label="Số nguyên" checked={options.integer === true} onChange={(checked) => setOptions({ ...options, integer: checked })} />
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberInput label="Tối thiểu" value={text.min} error={fieldError('options.min')} onChange={(value) => setText({ ...text, min: value })} />
                <NumberInput label="Tối đa" value={text.max} error={fieldError('options.max')} onChange={(value) => setText({ ...text, max: value })} />
              </div>
            </>
          )}
          {type === 'lookup' && (
            <>
              {filterReset && <p role="status" className="text-xs text-warn-800">Đã bỏ cài đặt lọc vì đổi danh mục nguồn</p>}
              <LookupOptionsEditor
                value={options}
                onChange={setOptions}
                siblings={siblings}
                errors={errors}
                selfKey={field?.key ?? null}
                ownerCode={catalog.code}
                onFilterReset={() => setFilterReset(true)}
              />
            </>
          )}
          {type === 'lookup_attr' && <LookupAttrOptionsEditor value={options} onChange={setOptions} siblings={siblings} errors={errors} />}
          {type === 'lookup_attr' ? (
            <p className="text-sm text-ink-600">Trường này chỉ để xem, không bắt buộc và không dùng để lọc.</p>
          ) : null}
          <Switch label="Hiện ở bảng" checked={showInList} onChange={setShowInList} />
        </form>
        <FieldPreviewPanel label={label} type={type} options={buildOptions(type, options, text)} siblings={siblings} />
      </div>
    </Modal>
  );
}
