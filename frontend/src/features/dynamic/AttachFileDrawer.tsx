import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { GATE_SAVE_MESSAGE, isApiError, isGateError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import type { FunctionDefinition } from '../../api/functions';
import { recordsKey, updateRecord, type RecordDto } from '../../api/records';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Drawer } from '../../components/ui/Drawer';
import { useToast } from '../../components/ui/Toast';
import { FieldInput } from './FieldInput';

interface AttachFileDrawerProps {
  employeeId: number;
  definition: FunctionDefinition;
  record: RecordDto;
  onClose: () => void;
}

/**
 * Đính kèm tệp cho bản ghi lấy từ lớp đào tạo (UI-SPEC 22.8, ngoại lệ E1): chỉ sửa trường kiểu Tệp,
 * các trường còn lại giữ nguyên giá trị hiện có khi gửi PATCH.
 */
export function AttachFileDrawer({ employeeId, definition, record, onClose }: AttachFileDrawerProps) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const fileFields = definition.fields.filter((field) => field.type === 'file');
  const [files, setFiles] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(fileFields.map((field) => [field.key, typeof record.data[field.key] === 'number' ? (record.data[field.key] as number) : null])),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const data: Record<string, unknown> = { ...record.data };
    for (const [key, id] of Object.entries(files)) {
      if (id === null) delete data[key];
      else data[key] = id;
    }
    setSaving(true);
    setError(null);
    try {
      await updateRecord(employeeId, record.id, data, record.version);
      void queryClient.invalidateQueries({ queryKey: recordsKey(employeeId, definition.id) });
      toast.success('Đã lưu tệp đính kèm');
      onClose();
    } catch (cause) {
      if (isGateError(cause)) toast.error(GATE_SAVE_MESSAGE, { label: 'Thử lại', onClick: () => void save() });
      else if (isApiError(cause) && cause.code === 'VERSION_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: recordsKey(employeeId, definition.id) });
        setError('Bản ghi vừa được cập nhật ở nơi khác. Hãy đóng hộp này, mở lại và thử lại.');
      } else setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      title={`Đính kèm tệp — ${definition.name}`}
      size="sm"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>Hủy</Button>
          <Button variant="primary" onClick={() => void save()} loading={saving} loadingText="Đang lưu…">Lưu</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && <Callout tone="danger">{error}</Callout>}
        {fileFields.map((field) => (
          <FieldInput key={field.key} id={`attach-${field.key}`} field={field} value={files[field.key]} onChange={(value) => setFiles((current) => ({ ...current, [field.key]: typeof value === 'number' ? value : null }))} />
        ))}
        <p className="text-sm text-ink-600">Các trường khác lấy từ lớp đào tạo, sửa ở đó.</p>
      </div>
    </Drawer>
  );
}
