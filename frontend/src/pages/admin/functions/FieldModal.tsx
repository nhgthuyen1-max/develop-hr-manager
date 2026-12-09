import { useState } from 'react';
import { Link } from 'react-router-dom';
import { createField, MAX_FILTERABLE, slugify, updateField, type FieldInput } from '../../../api/functionAdmin';
import type { CatalogFieldOptions } from '../../../api/catalogs';
import type { FieldOptions, FieldType, FunctionDefinition, FunctionField } from '../../../api/functions';
import { Callout } from '../../../components/ui/Callout';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { NumberInput, parseNumber } from '../../../components/ui/NumberInput';
import { Select } from '../../../components/ui/Select';
import { hasUnmappedError, toSubmitError, type SubmitError } from '../formErrors';
import { buildLinkOptions, LookupAttrOptionsEditor, LookupOptionsEditor, type SiblingField } from '../catalogs/FieldOptionEditors';
import { FieldPreviewPanel } from '../catalogs/FieldPreviewPanel';

export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  text: 'Văn bản',
  number: 'Số',
  date: 'Ngày',
  lookup: 'Danh mục',
  lookup_attr: 'Thông tin theo liên kết',
  checkbox: 'Có/không',
  file: 'Tệp đính kèm',
  // Chỉ để hiển thị trường cũ chưa chuyển đổi; không còn trong danh sách chọn kiểu.
  catalog: 'Danh mục riêng (cũ)',
};
const SELECTABLE_TYPES: FieldType[] = ['text', 'number', 'date', 'checkbox', 'lookup', 'lookup_attr', 'file'];
const TYPE_OPTIONS = SELECTABLE_TYPES.map((value) => ({ value, label: FIELD_TYPE_LABEL[value] }));
const MERGED_TYPE_MESSAGE = 'Kiểu Danh mục riêng đã gộp vào Danh mục — hãy chọn kiểu Danh mục.';
const KNOWN = [
  'label', 'type', 'options.maxLength', 'options.min', 'options.max', 'options.lookupType', 'options.displayFieldKey', 'options.filter',
  'options.sourceFieldKey', 'options.targetFieldKey', 'lookupType', 'filterable', 'required', 'key',
];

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
}

const numberText = (value: number | undefined): string => (value === undefined ? '' : String(value));

/** Gom các ô nhập theo kiểu thành `options` gửi backend (chỉ khóa hợp lệ với kiểu đó). */
function buildOptions(type: FieldType, form: { multiline: boolean; maxLength: string; integer: boolean; min: string; max: string; link: CatalogFieldOptions; legacyCatalogId?: number }): FieldOptions {
  if (type === 'text') {
    const maxLength = parseNumber(form.maxLength);
    return { ...(form.multiline ? { multiline: true } : {}), ...(maxLength !== null ? { maxLength } : {}) };
  }
  if (type === 'number') {
    const min = parseNumber(form.min);
    const max = parseNumber(form.max);
    return { ...(form.integer ? { integer: true } : {}), ...(min !== null ? { min } : {}), ...(max !== null ? { max } : {}) };
  }
  if (type === 'lookup' || type === 'lookup_attr') return buildLinkOptions(type, form.link);
  if (type === 'catalog' && form.legacyCatalogId !== undefined) return { catalogId: form.legacyCatalogId };
  return {};
}

/** Kiểm tra phía client cho hai kiểu liên kết; trả về lỗi theo khóa `options.*`. */
function validateLink(type: FieldType, link: CatalogFieldOptions): Record<string, string> {
  const problems: Record<string, string> = {};
  if (type === 'lookup') {
    if (!link.lookupType) problems['options.lookupType'] = 'Chọn một danh mục đang hoạt động.';
    if (link.filter && (!link.filter.sourceFieldKey || !link.filter.targetFieldKey)) problems['options.filter'] = 'Chọn trường nguồn và trường đối chiếu, hoặc tắt lọc.';
  }
  if (type === 'lookup_attr') {
    if (!link.sourceFieldKey) problems['options.sourceFieldKey'] = 'Chọn trường liên kết.';
    if (!link.targetFieldKey) problems['options.targetFieldKey'] = 'Chọn thông tin cần hiện.';
  }
  return problems;
}

/** Modal thêm/sửa trường của chức năng: ô tùy chọn đổi theo kiểu, có panel xem trước; lỗi 409 `FIELD_TYPE_LOCKED` hiện thành khối lỗi. */
export function FieldModal({ definition, field, onClose, onSaved }: Props) {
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
  const [link, setLink] = useState<CatalogFieldOptions>(field?.type === 'lookup' || field?.type === 'lookup_attr' ? field.options : {});
  const [filterReset, setFilterReset] = useState(false);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<SubmitError | null>(null);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const siblings: SiblingField[] = definition.fields.filter((other) => other.id !== field?.id);
  const readOnlyType = type === 'lookup_attr';
  const filterableUsed = definition.fields.filter((f) => f.filterable && f.id !== field?.id).length;
  const filterLeft = MAX_FILTERABLE - filterableUsed;
  const filterCountLabel = `Còn ${Math.max(0, filterLeft)}/${MAX_FILTERABLE}`;
  const legacyCatalog = field?.type === 'catalog';
  const typeOptions = legacyCatalog ? [{ value: 'catalog', label: FIELD_TYPE_LABEL.catalog }, ...TYPE_OPTIONS] : TYPE_OPTIONS;
  const rawOptions = { multiline, maxLength, integer, min, max, link, legacyCatalogId: field?.options.catalogId };

  const changeType = (next: FieldType) => {
    setType(next);
    setLink({});
    setLocal({});
    setError(null);
    if (next === 'file' || next === 'lookup_attr') setFilterable(false);
    if (next === 'lookup_attr') setRequired(false);
  };

  const submit = async () => {
    if (!label.trim()) return setLabelError('Nhãn là bắt buộc');
    setLabelError(null);
    const problems = validateLink(type, link);
    setLocal(problems);
    if (Object.keys(problems).length > 0) return;
    setBusy(true);
    setError(null);
    const input: FieldInput = {
      label: label.trim(),
      type,
      required: readOnlyType ? false : required,
      filterable: type === 'file' || readOnlyType ? false : filterable,
      showInList,
      options: buildOptions(type, rawOptions),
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

  const fieldError = (key: string) => local[key] ?? error?.fields[key];
  const errors = Object.fromEntries(KNOWN.map((key) => [key, fieldError(key)]));
  errors['options.lookupType'] = errors['options.lookupType'] ?? error?.fields.lookupType;
  const typeError = error?.fields.type && type === 'catalog' ? MERGED_TYPE_MESSAGE : error?.fields.type;
  const savingIndexes = busy && field !== undefined && filterable && !field.filterable;
  const typeNote = field ? 'Không đổi được kiểu khi trường đã có dữ liệu — hãy tạo trường mới.' : undefined;

  return (
    <Modal
      title={field ? `Sửa trường ${field.label}` : 'Thêm trường'}
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" loading={busy} loadingText={savingIndexes ? 'Đang lập chỉ mục…' : 'Đang lưu…'} onClick={() => void submit()}>Lưu</Button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <form
          className="flex flex-col gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {error && error.code === 'FIELD_TYPE_LOCKED' && (
            <Callout tone="danger">Trường đã có dữ liệu nên không đổi kiểu hoặc danh mục nguồn được. Hãy tạo trường mới. ({error.message})</Callout>
          )}
          {error && error.code !== 'FIELD_TYPE_LOCKED' && hasUnmappedError(error, KNOWN) && <Callout tone="danger">{error.message}</Callout>}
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
          <Select label="Kiểu" required value={type} options={typeOptions} error={typeError} hint={typeNote} onChange={(value) => changeType(value as FieldType)} />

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
          {type === 'lookup' && (
            <>
              <p className="text-xs text-ink-600">
                Kiểu "Danh mục riêng" đã gộp vào Danh mục. Danh mục cũ của chức năng nằm ở{' '}
                <Link to="/admin/catalogs" className="text-primary-700 underline">Quản trị › Danh mục</Link>.
              </p>
              {filterReset && <p role="status" className="text-xs text-warn-800">Đã bỏ cài đặt lọc vì đổi danh mục nguồn</p>}
              <LookupOptionsEditor value={link} onChange={setLink} siblings={siblings} errors={errors} selfKey={field?.key ?? null} onFilterReset={() => setFilterReset(true)} />
            </>
          )}
          {type === 'lookup_attr' && <LookupAttrOptionsEditor value={link} onChange={setLink} siblings={siblings} errors={errors} />}

          {readOnlyType ? (
            <p className="text-sm text-ink-600">Trường này chỉ để xem, không bắt buộc và không dùng để lọc. Không có trong biểu mẫu nhập Excel của chức năng.</p>
          ) : (
            <>
              <Checkbox label="Bắt buộc" checked={required} onChange={setRequired} error={error?.fields.required} />
              {type !== 'file' && (
                <div>
                  <Checkbox label="Cho phép lọc" checked={filterable} onChange={setFilterable} error={error?.fields.filterable} />
                  <p className="text-xs text-ink-500">{filterCountLabel} trường lọc</p>
                </div>
              )}
            </>
          )}
          <Checkbox label="Hiện ở bảng" checked={showInList} onChange={setShowInList} />
        </form>
        <FieldPreviewPanel label={label} type={type} options={buildOptions(type, rawOptions)} siblings={siblings} />
      </div>
    </Modal>
  );
}
