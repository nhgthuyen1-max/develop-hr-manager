import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import type { FunctionField } from '../../api/functions';
import { useIsAdmin } from '../../auth/AuthProvider';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Skeleton } from '../../components/ui/EmptyState';
import { inputClass } from '../../components/ui/Input';
import type { FieldValue, RecordFormValues } from '../../features/dynamic/buildZod';
import { catalogFor, FieldInput } from '../../features/dynamic/FieldInput';
import type { DependentOptions } from '../../features/dynamic/useDependentOptions';
import { hasFileField, isAutoFilled, MAP_SOURCE_LABEL, sourceDisplay, type CourseSources, type LinkTargetState } from './linkTarget';

export const NO_LINK_MESSAGE = 'Loại hình này không ghi vào hồ sơ nhân sự. Lớp chỉ được lưu trong Đào tạo, bồi dưỡng.';
export const NOT_COMPLETED_MESSAGE = 'Lớp chưa hoàn thành nên chưa ghi vào hồ sơ. Có thể nhập trước các thông tin văn bằng đã biết.';

interface LinkDataSectionProps {
  state: LinkTargetState;
  typeName: string;
  completed: boolean;
  course: CourseSources;
  values: RecordFormValues;
  /** Lỗi theo khóa trường đích. */
  errors: Record<string, string>;
  dependent: DependentOptions;
  onChange: (key: string, value: FieldValue) => void;
}

/** Dòng chỉ đọc "⟲ Tự điền từ …" của trường đang được lớp điền (UI-SPEC 22.4.2, G5): không `disabled` để đọc được bằng bàn phím. */
function AutoFilledRow({ field, source, value }: { field: FunctionField; source: string; value: string }) {
  const inputId = `link-${field.key}`;
  const noteId = `${inputId}-note`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-sm font-medium text-ink-600">{field.label}</label>
      <input id={inputId} readOnly aria-readonly="true" aria-describedby={noteId} value={value} className={inputClass(undefined, 'bg-surface-muted text-ink-600 focus:border-line-strong')} />
      <p id={noteId} className="flex items-center gap-1 text-xs text-ink-600">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Tự điền từ "{source}"
      </p>
    </div>
  );
}

/** Khối "Thông tin văn bằng/chứng chỉ" theo loại hình (UI-SPEC 22.4.2): các trường của chức năng đích dựng bằng `FieldInput`. */
export function LinkDataSection({ state, typeName, completed, course, values, errors, dependent, onChange }: LinkDataSectionProps) {
  const isAdmin = useIsAdmin();
  if (state.kind === 'idle') return null;
  if (state.kind === 'loading') {
    return (
      <section aria-label="Thông tin văn bằng/chứng chỉ" aria-busy="true" className="rounded-md border border-line p-4">
        <span className="sr-only">Đang tải thông tin văn bằng…</span>
        <div className="space-y-3">{[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-9 w-full" />)}</div>
      </section>
    );
  }
  if (state.kind === 'error') {
    return (
      <Callout tone="danger" actions={<Button size="sm" onClick={state.retry}>Thử lại</Button>}>
        Không tải được thông tin văn bằng.
      </Callout>
    );
  }
  if (state.kind === 'none') return <Callout tone="info">{NO_LINK_MESSAGE}</Callout>;
  if (state.kind === 'no-target') {
    return (
      <Callout
        tone="warn"
        actions={isAdmin ? <Link to="/admin/criteria-sources" className="text-primary-700 underline">Mở Nguồn dữ liệu tiêu chí</Link> : undefined}
      >
        Chưa cấu hình nơi nhận cho loại hình "{typeName}" — báo quản trị viên (Quản trị › Nguồn dữ liệu tiêu chí). {state.row.reason ?? ''}
      </Callout>
    );
  }

  const { definition, fields, mapped, row } = state;
  const context = { fields, values };
  return (
    <section aria-labelledby="link-data-title" className="rounded-md border border-line p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 id="link-data-title" className="font-semibold">Thông tin văn bằng/chứng chỉ</h3>
        <Badge tone="info" size="sm">Sẽ ghi vào: {row.target?.functionName}</Badge>
      </div>
      {!completed && <Callout tone="info" className="mb-3">{NOT_COMPLETED_MESSAGE}</Callout>}
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {fields.map((field) => {
          const source = mapped.get(field.key);
          if (source !== undefined && isAutoFilled(field, mapped, course)) {
            return <AutoFilledRow key={field.key} field={field} source={MAP_SOURCE_LABEL[source]} value={sourceDisplay(source, course)} />;
          }
          return (
            <div key={field.key} className={field.type === 'text' && field.options.multiline ? 'sm:col-span-2' : undefined}>
              <FieldInput
                id={`link-${field.key}`}
                field={{ ...field, required: completed && field.required }}
                catalog={field.type === 'catalog' ? catalogFor(definition.catalogs, field) : undefined}
                value={values[field.key] ?? null}
                error={errors[field.key]}
                context={context}
                note={dependent.noteFor(field.key)}
                onChange={(value) => dependent.change(field.key, value, (next) => onChange(field.key, next))}
              />
              {source !== undefined && (
                <p className="mt-1 text-xs text-ink-600">
                  Để trống thì dùng giá trị nhập ở đây; nếu sau này điền "{MAP_SOURCE_LABEL[source]}" của lớp, giá trị của lớp sẽ thay thế.
                </p>
              )}
            </div>
          );
        })}
      </div>
      {hasFileField(definition) && (
        <p className="mt-3 text-sm text-ink-600">
          Tệp văn bằng/chứng chỉ: đính kèm sau khi lưu, ở tab "{row.target?.functionName}" của hồ sơ.
        </p>
      )}
    </section>
  );
}
