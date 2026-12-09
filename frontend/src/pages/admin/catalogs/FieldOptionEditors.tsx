import { Link } from 'react-router-dom';
import { useCatalog, useCatalogs, type CatalogField, type CatalogFieldOptions, type LookupCatalog } from '../../../api/catalogs';
import { Callout } from '../../../components/ui/Callout';
import { Combobox } from '../../../components/ui/Combobox';
import { Select } from '../../../components/ui/Select';
import { Switch } from '../../../components/ui/Switch';

/** Trường cùng nơi (cùng danh mục hoặc cùng chức năng) mà bộ chọn nguồn/đối chiếu cần biết. */
export interface SiblingField {
  key: string;
  label: string;
  type: string;
  options: CatalogFieldOptions;
}

export const NAME_KEY = 'name';
export const CODE_KEY = 'code';

/** Tên và mã luôn có sẵn ở mọi danh mục; còn lại là trường do ADMIN tạo. */
export const BUILT_IN_DISPLAY = [
  { value: NAME_KEY, label: 'Tên' },
  { value: CODE_KEY, label: 'Mã' },
];

const DISPLAY_TYPES = ['text', 'number', 'date'];
const ATTR_TYPES = ['text', 'number', 'date', 'checkbox', 'lookup'];

/** Tùy chọn gửi backend của hai kiểu liên kết; bỏ khóa thừa (vd `displayFieldKey` rỗng, bộ lọc đã tắt). */
export function buildLinkOptions(type: 'lookup' | 'lookup_attr', options: CatalogFieldOptions): CatalogFieldOptions {
  if (type === 'lookup') {
    return { lookupType: options.lookupType, ...(options.displayFieldKey ? { displayFieldKey: options.displayFieldKey } : {}), ...(options.filter ? { filter: options.filter } : {}) };
  }
  return { sourceFieldKey: options.sourceFieldKey, targetFieldKey: options.targetFieldKey };
}

/** Khóa `a` có phụ thuộc (trực tiếp hay qua chuỗi) vào `target` không — để không cho lọc vòng. */
function dependsOn(siblings: SiblingField[], startKey: string, target: string): boolean {
  const seen = new Set<string>();
  let key: string | undefined = startKey;
  while (key !== undefined && !seen.has(key)) {
    if (key === target) return true;
    seen.add(key);
    key = siblings.find((field) => field.key === key)?.options.filter?.sourceFieldKey;
  }
  return false;
}

/** Trường nguồn hợp lệ cho `Lọc theo` của trường `selfKey`: trường `lookup` khác, không tạo vòng phụ thuộc. */
export const filterSourceCandidates = (siblings: SiblingField[], selfKey: string | null): SiblingField[] =>
  siblings.filter((field) => field.type === 'lookup' && field.key !== selfKey && (selfKey === null || !dependsOn(siblings, field.key, selfKey)));

/** Lấy nhãn trường của một danh mục theo mã (đã tải qua `useCatalog`); mã/tên có sẵn. */
export function useCatalogByCode(code: string | undefined): { catalog: LookupCatalog | undefined; fields: CatalogField[]; loading: boolean } {
  const catalogs = useCatalogs();
  const catalog = code ? catalogs.data?.find((candidate) => candidate.code === code) : undefined;
  const detail = useCatalog(catalog?.id ?? null);
  return { catalog, fields: detail.data?.fields ?? [], loading: catalogs.isPending || detail.isLoading };
}

interface EditorProps {
  value: CatalogFieldOptions;
  onChange: (value: CatalogFieldOptions) => void;
  /** Trường khác cùng nơi (không gồm trường đang sửa). */
  siblings: SiblingField[];
  errors: Record<string, string | undefined>;
}

interface LookupEditorProps extends EditorProps {
  /** Khóa trường đang sửa (null khi tạo mới) — để không chọn chính nó làm nguồn lọc. */
  selfKey: string | null;
  /** Mã danh mục đang sửa (ngữ cảnh danh mục): được chọn làm đích, ghi chú "(chính danh mục này)". */
  ownerCode?: string;
  onFilterReset: () => void;
}

/** Cài đặt kiểu "Danh mục" (UI-SPEC 20.6.2): danh mục nguồn, trường hiển thị, lọc theo trường khác. */
export function LookupOptionsEditor({ value, onChange, siblings, errors, selfKey, ownerCode, onFilterReset }: LookupEditorProps) {
  const catalogs = useCatalogs();
  const target = useCatalogByCode(value.lookupType);
  const filterOn = value.filter !== undefined;
  const sources = filterSourceCandidates(siblings, selfKey);
  const source = value.filter ? siblings.find((field) => field.key === value.filter?.sourceFieldKey) : undefined;
  const sourceCatalog = useCatalogByCode(source?.options.lookupType);
  const counterparts = target.fields.filter((field) => field.type === 'lookup' && field.options.lookupType === source?.options.lookupType);
  const displayOptions = [...BUILT_IN_DISPLAY, ...target.fields.filter((field) => DISPLAY_TYPES.includes(field.type)).map((field) => ({ value: field.key, label: field.label }))];

  const options = (catalogs.data ?? [])
    .filter((catalog) => catalog.isActive)
    .map((catalog) => ({
      value: catalog.code,
      label: catalog.code === ownerCode ? `${catalog.name} (chính danh mục này)` : catalog.name,
      code: catalog.code,
      description: catalog.isSystem ? 'Danh mục hệ thống' : 'Danh mục tùy biến',
    }));

  const changeTarget = (code: string | null) => {
    if (code === value.lookupType) return;
    if (filterOn) onFilterReset();
    onChange({ lookupType: code ?? undefined });
  };

  const sourceLabel = source?.label;
  const filterSummary =
    value.filter && sourceLabel && target.catalog
      ? `Ô này chỉ hiện biểu ghi ${target.catalog.name} có ${counterparts.find((f) => f.key === value.filter?.targetFieldKey)?.label ?? 'trường đối chiếu'} trùng với giá trị đã chọn ở ô ${sourceLabel}.`
      : null;

  return (
    <div className="flex flex-col gap-3">
      <Combobox
        label="Danh mục nguồn"
        required
        clearable={false}
        loading={catalogs.isPending}
        options={options}
        value={value.lookupType ?? null}
        error={errors['options.lookupType']}
        hint={value.lookupType !== undefined && value.lookupType === ownerCode ? 'Một biểu ghi không được liên kết tới chính nó.' : undefined}
        onChange={(next) => changeTarget(next === null ? null : String(next))}
      />
      {catalogs.isError && <p role="alert" className="text-sm text-danger-700">Không tải được danh sách danh mục.</p>}
      <Select
        label="Trường hiển thị"
        value={value.displayFieldKey ?? NAME_KEY}
        options={displayOptions}
        disabled={value.lookupType === undefined}
        error={errors['options.displayFieldKey']}
        hint="Nội dung hiện trong ô chọn và trong bảng. Mặc định là Tên."
        onChange={(next) => onChange({ ...value, displayFieldKey: next === NAME_KEY ? undefined : next })}
      />
      <div className="flex flex-col gap-2">
        <Switch
          label="Chỉ hiện lựa chọn thuộc giá trị của trường khác"
          checked={filterOn}
          disabled={!filterOn && sources.length === 0}
          onChange={(checked) => onChange({ ...value, filter: checked ? { sourceFieldKey: '', targetFieldKey: '' } : undefined })}
        />
        {!filterOn && sources.length === 0 && <p className="text-xs text-ink-600">Cần có trường Danh mục khác trong cùng nơi này (ví dụ Xếp loại) trước khi lọc.</p>}
        {value.filter && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Trường nguồn"
              required
              value={value.filter.sourceFieldKey}
              options={[{ value: '', label: 'Chọn trường nguồn' }, ...sources.map((field) => ({ value: field.key, label: field.label }))]}
              error={errors['options.filter']}
              onChange={(next) => onChange({ ...value, filter: { sourceFieldKey: next, targetFieldKey: '' } })}
            />
            <Select
              label="Trường đối chiếu"
              required
              value={value.filter.targetFieldKey}
              disabled={!source || sourceCatalog.loading}
              options={[{ value: '', label: 'Chọn trường đối chiếu' }, ...counterparts.map((field) => ({ value: field.key, label: field.label }))]}
              hint={!source ? 'Chọn trường nguồn trước.' : undefined}
              onChange={(next) => onChange({ ...value, filter: { sourceFieldKey: value.filter?.sourceFieldKey ?? '', targetFieldKey: next } })}
            />
            {source && target.catalog && counterparts.length === 0 && !target.loading && (
              <p className="text-sm text-ink-600 sm:col-span-2">
                Danh mục {target.catalog.name} không có trường nào liên kết tới {sourceCatalog.catalog?.name ?? 'danh mục của trường nguồn'} nên chưa lọc được.{' '}
                <Link to={`/admin/catalogs?c=${encodeURIComponent(target.catalog.code)}&tab=fields`} className="text-primary-700 underline">
                  Thêm trường cho {target.catalog.name}
                </Link>
              </p>
            )}
            {filterSummary && <p className="text-sm text-ink-600 sm:col-span-2" aria-live="polite">{filterSummary}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/** Cài đặt kiểu "Thông tin theo liên kết" (UI-SPEC 20.6.2): trường liên kết cùng nơi và thông tin cần hiện. */
export function LookupAttrOptionsEditor({ value, onChange, siblings, errors }: EditorProps) {
  const links = siblings.filter((field) => field.type === 'lookup');
  const source = links.find((field) => field.key === value.sourceFieldKey);
  const target = useCatalogByCode(source?.options.lookupType);
  const targets = [...BUILT_IN_DISPLAY, ...target.fields.filter((field) => ATTR_TYPES.includes(field.type)).map((field) => ({ value: field.key, label: field.label }))];
  return (
    <div className="flex flex-col gap-3">
      {links.length === 0 && <Callout tone="warn">Cần có trường Danh mục trước.</Callout>}
      <Select
        label="Lấy từ trường"
        required
        value={value.sourceFieldKey ?? ''}
        options={[{ value: '', label: 'Chọn trường liên kết' }, ...links.map((field) => ({ value: field.key, label: field.label }))]}
        error={errors['options.sourceFieldKey']}
        onChange={(next) => onChange({ sourceFieldKey: next === '' ? undefined : next })}
      />
      <Select
        label="Thông tin cần hiện"
        required
        value={value.targetFieldKey ?? ''}
        disabled={!source}
        options={[{ value: '', label: 'Chọn thông tin' }, ...targets]}
        error={errors['options.targetFieldKey']}
        hint={!source ? 'Chọn trường liên kết trước.' : undefined}
        onChange={(next) => onChange({ ...value, targetFieldKey: next === '' ? undefined : next })}
      />
      <p className="text-xs text-ink-600">
        Giá trị lấy theo danh mục tại thời điểm xem, không lưu riêng trong từng bản ghi. Đổi hệ số trong danh mục thì mọi bản ghi cũ hiện hệ số mới.
      </p>
    </div>
  );
}
