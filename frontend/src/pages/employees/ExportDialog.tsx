import { useState } from 'react';
import { exportEmployees, EXPORT_MAX_EMPLOYEES, EXPORT_MAX_FUNCTIONS, EXPORT_TOO_MANY_MESSAGE, type ListParams } from '../../api/employees';
import { saveBlob } from '../../api/download';
import { errorMessage } from '../../api/errors';
import type { FunctionDefinition } from '../../api/functions';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { todayCompact } from '../../utils/date';
import { formatNumber } from '../../utils/format';

interface ExportDialogProps {
  /** Tham số bộ lọc hiện tại (giống danh sách). */
  params: ListParams;
  total: number;
  definitions: FunctionDefinition[];
  onClose: () => void;
}

/** Hộp thoại "Xuất Excel": xuất danh sách đang lọc kèm tối đa 5 chức năng. */
export function ExportDialog({ params, total, definitions, onClose }: ExportDialogProps) {
  const toast = useToast();
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tooMany = total > EXPORT_MAX_EMPLOYEES;
  const toggle = (id: number) => setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      const { blob, fileName } = await exportEmployees(params, selected);
      saveBlob(blob, fileName ?? `danh-sach-nhan-su-${todayCompact()}.xlsx`);
      toast.success('Đã tạo tệp Excel danh sách nhân sự.');
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Xuất Excel"
      size="md"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" loading={busy} loadingText="Đang tạo tệp…" disabled={tooMany} onClick={download}>
            Tải về
          </Button>
        </>
      }
    >
      <p className="font-medium">Xuất danh sách đang lọc ({formatNumber(total)} nhân sự)</p>
      {tooMany && (
        <p role="alert" className="mt-2 rounded border border-danger-700 bg-danger-50 p-2 text-danger-700">
          Có {formatNumber(total)} nhân sự, vượt giới hạn {formatNumber(EXPORT_MAX_EMPLOYEES)}. {EXPORT_TOO_MANY_MESSAGE}.
        </p>
      )}
      {error && <p role="alert" className="mt-2 rounded border border-danger-700 bg-danger-50 p-2 text-danger-700">{error}</p>}
      <fieldset className="mt-3">
        <legend className="text-sm font-medium text-ink-600">Kèm dữ liệu chức năng (tối đa {EXPORT_MAX_FUNCTIONS})</legend>
        {definitions.length === 0 ? (
          <p className="mt-1 text-ink-600">Chưa có chức năng nào.</p>
        ) : (
          <ul className="mt-1 grid gap-1 sm:grid-cols-2">
            {definitions.map((definition) => {
              const checked = selected.includes(definition.id);
              return (
                <li key={definition.id}>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!checked && selected.length >= EXPORT_MAX_FUNCTIONS}
                      onChange={() => toggle(definition.id)}
                    />
                    {definition.name}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>
    </Modal>
  );
}
