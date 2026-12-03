import { useState } from 'react';
import type { FunctionDefinition } from '../../../api/functions';
import { EmptyState } from '../../../components/ui/EmptyState';
import { catalogFor, FieldInput } from '../../../features/dynamic/FieldInput';
import { toFormValues, type RecordFormValues } from '../../../features/dynamic/buildZod';

/** Tab "Xem trước": form bản ghi dựng bằng đúng `FieldInput`, không lưu gì. */
export function PreviewTab({ definition }: { definition: FunctionDefinition }) {
  const [values, setValues] = useState<RecordFormValues>(() => toFormValues(definition.fields));
  const listFields = definition.fields.filter((field) => field.showInList);

  if (definition.fields.length === 0) return <EmptyState title="Chức năng chưa có trường nào" description="Thêm trường ở tab Trường để xem trước." />;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-600">Đây là giao diện cán bộ sẽ thấy. Dữ liệu nhập ở đây không được lưu.</p>
      <form className="grid gap-3 sm:grid-cols-2" aria-label="Xem trước form bản ghi" onSubmit={(event) => event.preventDefault()}>
        {definition.fields.map((field) => (
          <FieldInput
            key={field.id}
            field={field}
            catalog={catalogFor(definition.catalogs, field)}
            value={values[field.key] ?? null}
            onChange={(value) => setValues((current) => ({ ...current, [field.key]: value }))}
          />
        ))}
      </form>
      <div className="overflow-x-auto rounded-md border border-line bg-surface">
        <table className="w-full text-left">
          <caption className="p-2 text-left text-sm font-medium text-ink-600">Bảng mẫu (cột hiện ở bảng)</caption>
          <thead className="bg-canvas text-sm text-ink-600">
            <tr>
              {listFields.map((field) => (
                <th key={field.id} scope="col" className="px-3 py-2">{field.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="h-10 border-t border-line text-ink-500">
              {listFields.map((field) => (
                <td key={field.id} className="px-3">—</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
