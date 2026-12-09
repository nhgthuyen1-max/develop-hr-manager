import { useState } from 'react';
import type { CatalogFieldOptions } from '../../../api/catalogs';
import type { FieldType } from '../../../api/functions';
import { FieldInput } from '../../../features/dynamic/FieldInput';
import type { FieldValue, InputField, RecordFormValues } from '../../../features/dynamic/buildZod';
import type { SiblingField } from './FieldOptionEditors';

const PREVIEW_KEY = '__preview__';

interface Props {
  label: string;
  type: FieldType;
  options: CatalogFieldOptions;
  /** Trường khác cùng nơi: cần để ô `lookup` có lọc và ô `lookup_attr` tìm trường nguồn. */
  siblings: SiblingField[];
}

/** Đủ cấu hình để vẽ ô không? (kiểu liên kết cần chọn đích/nguồn trước). */
function isConfigured(type: FieldType, options: CatalogFieldOptions): boolean {
  if (type === 'lookup') return Boolean(options.lookupType) && (!options.filter || Boolean(options.filter.sourceFieldKey));
  if (type === 'lookup_attr') return Boolean(options.sourceFieldKey && options.targetFieldKey);
  return true;
}

/** Trường nguồn mà ô xem trước phụ thuộc (lọc hoặc thông tin theo liên kết), để người dùng thử chọn. */
const sourceKeyOf = (type: FieldType, options: CatalogFieldOptions): string | undefined =>
  type === 'lookup' ? options.filter?.sourceFieldKey || undefined : type === 'lookup_attr' ? options.sourceFieldKey : undefined;

/**
 * Panel "Xem trước ô nhập" (UI-SPEC 20.6.2, D10): vẽ đúng `FieldInput` theo cấu hình đang soạn, chỉ để xem, không lưu.
 * Ô có lọc bị khóa đến khi chọn trường nguồn; ô `lookup_attr` chỉ đọc.
 */
export function FieldPreviewPanel({ label, type, options, siblings }: Props) {
  const [values, setValues] = useState<RecordFormValues>({});
  const sourceKey = sourceKeyOf(type, options);
  const source = siblings.find((field) => field.key === sourceKey);
  const preview: InputField = { key: PREVIEW_KEY, label: label.trim() || 'Tên trường', type, options };
  const fields: InputField[] = [...siblings.map((field) => ({ key: field.key, label: field.label, type: field.type as FieldType, options: field.options })), preview];
  const set = (key: string, value: FieldValue) => setValues((current) => ({ ...current, [key]: value }));

  return (
    <aside aria-labelledby="field-preview-title" className="flex flex-col gap-3 rounded-md border border-line bg-canvas p-3">
      <h3 id="field-preview-title" className="text-sm font-semibold text-ink-900">Xem trước ô nhập</h3>
      {isConfigured(type, options) ? (
        <>
          {source && (
            <FieldInput
              field={{ key: source.key, label: source.label, type: source.type as FieldType, options: source.options }}
              value={values[source.key] ?? null}
              context={{ fields, values }}
              onChange={(value) => set(source.key, value)}
            />
          )}
          <FieldInput field={preview} value={values[PREVIEW_KEY] ?? null} context={{ fields, values }} onChange={(value) => set(PREVIEW_KEY, value)} />
        </>
      ) : (
        <p className="text-sm text-ink-600">Chọn đủ cài đặt của kiểu này để xem trước.</p>
      )}
      <p className="text-xs text-ink-600">Chỉ để xem, dữ liệu nhập ở đây không được lưu.</p>
    </aside>
  );
}
