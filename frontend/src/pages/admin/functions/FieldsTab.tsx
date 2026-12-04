import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, GripVertical, Plus } from 'lucide-react';
import { MAX_FIELDS, MAX_FILTERABLE, reorderFields } from '../../../api/functionAdmin';
import { FUNCTIONS_QUERY_KEY, type FunctionDefinition, type FunctionField } from '../../../api/functions';
import { useLookupTypes } from '../../../api/lookupAdmin';
import { errorMessage } from '../../../api/errors';
import { Button } from '../../../components/ui/Button';
import { ConfirmDeleteDialog } from '../../../components/ui/ConfirmDeleteDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useToast } from '../../../components/ui/Toast';
import { FIELD_TYPE_LABEL, FieldModal, type FieldSaved } from './FieldModal';

/** "Danh mục hệ thống · Chức vụ" cho trường `lookup`; các kiểu khác chỉ tên kiểu. */
function fieldTypeText(field: FunctionField, types: Array<{ type: string; label: string }> | undefined): string {
  if (field.type !== 'lookup') return FIELD_TYPE_LABEL[field.type];
  const lookupType = field.options.lookupType;
  const label = types?.find((info) => info.type === lookupType)?.label ?? lookupType;
  return label ? `${FIELD_TYPE_LABEL.lookup} · ${label}` : FIELD_TYPE_LABEL.lookup;
}

const yesNo = (value: boolean) => (value ? '✓' : '—');

/** Di chuyển phần tử `from` tới vị trí `to` (chỉ số trong mảng mới). */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || to < 0 || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

interface Props {
  definition: FunctionDefinition;
  onGoToCatalogs: () => void;
}

/** Tab "Trường": bảng, kéo thả (hoặc nút ↑/↓) lưu thứ tự ngay, thêm/sửa/xóa trường. */
export function FieldsTab({ definition, onGoToCatalogs }: Props) {
  const toast = useToast();
  const lookupTypes = useLookupTypes();
  const queryClient = useQueryClient();
  const [order, setOrder] = useState<number[] | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [editing, setEditing] = useState<FunctionField | 'new' | null>(null);
  const [deleting, setDeleting] = useState<FunctionField | null>(null);

  const byId = new Map(definition.fields.map((field) => [field.id, field]));
  const shown = (order ?? definition.fields.map((field) => field.id)).map((id) => byId.get(id)).filter((field): field is FunctionField => field !== undefined);
  const filterableCount = definition.fields.filter((field) => field.filterable).length;
  const refresh = () => queryClient.invalidateQueries({ queryKey: FUNCTIONS_QUERY_KEY });

  const persistOrder = async (next: FunctionField[]) => {
    setOrder(next.map((field) => field.id));
    try {
      await reorderFields(definition.id, next.map((field) => field.id));
      await refresh();
    } catch (cause) {
      toast.error(`Không lưu được thứ tự trường: ${errorMessage(cause)}`);
    } finally {
      setOrder(null);
    }
  };

  const move = (from: number, to: number) => {
    const next = moveItem(shown, from, to);
    if (next !== shown) void persistOrder(next);
  };

  const handleSaved = ({ field, warnings }: FieldSaved) => {
    setEditing(null);
    if (warnings.length > 0) toast.info(`Đã lưu trường ${field.label}. ${warnings.join('; ')} — chỉ bị yêu cầu nhập khi được sửa.`);
    else toast.success(`Đã lưu trường ${field.label}.`);
    void refresh();
  };

  const addButton = <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setEditing('new')}>Thêm trường</Button>;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-600">
          {definition.fields.length}/{MAX_FIELDS} trường, {filterableCount}/{MAX_FILTERABLE} trường lọc
        </p>
        {addButton}
      </div>
      {shown.length === 0 ? (
        <EmptyState title="Chức năng chưa có trường nào" action={addButton} />
      ) : (
        <div className="overflow-x-auto rounded-md border border-line bg-surface shadow-sm">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">Trường của chức năng</caption>
            <thead className="bg-canvas text-sm text-ink-600">
              <tr>
                <th scope="col" className="w-24 px-3 py-2"><span className="sr-only">Thứ tự</span></th>
                <th scope="col" className="px-3 py-2">Nhãn</th>
                <th scope="col" className="px-3 py-2">Khóa (key)</th>
                <th scope="col" className="px-3 py-2">Kiểu</th>
                <th scope="col" className="px-3 py-2">Bắt buộc</th>
                <th scope="col" className="px-3 py-2">Lọc</th>
                <th scope="col" className="px-3 py-2">Hiện ở bảng</th>
                <th scope="col" className="px-3 py-2">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((field, index) => (
                <tr
                  key={field.id}
                  className="h-10 border-t border-line"
                  draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragIndex !== null) move(dragIndex, index);
                    setDragIndex(null);
                  }}
                  onDragEnd={() => setDragIndex(null)}
                >
                  <td className="px-3">
                    <span className="flex items-center gap-1">
                      <GripVertical className="h-4 w-4 cursor-grab text-ink-500" aria-hidden="true" />
                      <Button size="sm" variant="ghost" aria-label={`Chuyển lên: ${field.label}`} disabled={index === 0} onClick={() => move(index, index - 1)}>
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`Chuyển xuống: ${field.label}`} disabled={index === shown.length - 1} onClick={() => move(index, index + 1)}>
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </span>
                  </td>
                  <td className="px-3">{field.label}</td>
                  <td className="px-3 font-mono text-sm">{field.key}</td>
                  <td className="px-3">{fieldTypeText(field, lookupTypes.data)}</td>
                  <td className="px-3">{yesNo(field.required)}</td>
                  <td className="px-3">{yesNo(field.filterable)}</td>
                  <td className="px-3">{yesNo(field.showInList)}</td>
                  <td className="px-3">
                    <span className="flex gap-2">
                      <Button size="sm" variant="ghost" aria-label={`Sửa trường ${field.label}`} onClick={() => setEditing(field)}>Sửa</Button>
                      <Button size="sm" variant="ghost" aria-label={`Xóa trường ${field.label}`} onClick={() => setDeleting(field)}>Xóa</Button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <FieldModal
          definition={definition}
          field={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
          onGoToCatalogs={() => {
            setEditing(null);
            onGoToCatalogs();
          }}
        />
      )}
      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: 'field', id: deleting.id }}
          title={`trường ${deleting.label}`}
          onClose={() => setDeleting(null)}
          onDeleted={() => void refresh()}
        />
      )}
    </div>
  );
}
