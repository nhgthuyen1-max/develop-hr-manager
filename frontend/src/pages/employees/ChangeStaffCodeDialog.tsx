import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { updateEmployee, type EmployeeDetail } from '../../api/employees';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { cleanStaffCode, isVersionConflict, STAFF_CODE_MAX } from './employeeForm';

interface ChangeStaffCodeDialogProps {
  employee: Pick<EmployeeDetail, 'id' | 'staffCode' | 'version'>;
  onClose: () => void;
  /** Hồ sơ mới sau khi đổi mã (đã tăng `version`). */
  onChanged: (updated: EmployeeDetail) => void;
  /** Phiên bản đã cũ: để trang cha hiện hộp xung đột. */
  onVersionConflict: () => void;
}

/** "Đổi Mã CBVC" (chỉ ADMIN): gửi `PATCH {staffCode, version}`. */
export function ChangeStaffCodeDialog({ employee, onClose, onChanged, onVersionConflict }: ChangeStaffCodeDialogProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [inTrash, setInTrash] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next = cleanStaffCode(code);
    if (!next) return setError('Mã CBVC là bắt buộc');
    if (next.length > STAFF_CODE_MAX) return setError(`Mã CBVC tối đa ${STAFF_CODE_MAX} ký tự`);
    if (next === employee.staffCode) return setError('Mã mới trùng với mã hiện tại');
    setBusy(true);
    setError(null);
    try {
      onChanged(await updateEmployee(employee.id, { staffCode: next, version: employee.version }));
    } catch (cause) {
      if (isVersionConflict(cause)) {
        onVersionConflict();
        return;
      }
      const message = isApiError(cause) ? (cause.details.staffCode ?? cause.message) : errorMessage(cause);
      setError(message);
      setInTrash(message.includes('Thùng rác'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Đổi Mã CBVC"
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" loading={busy} loadingText="Đang đổi mã…" onClick={() => void submit()}>Đổi mã</Button>
        </>
      }
    >
      <p className="mb-3">
        <span className="font-mono font-semibold">{employee.staffCode}</span> →
      </p>
      <Input
        label="Mã CBVC mới"
        required
        maxLength={STAFF_CODE_MAX}
        showCounter
        value={code}
        error={error ?? undefined}
        onChange={(event) => setCode(event.target.value.toUpperCase())}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            void submit();
          }
        }}
        className="font-mono uppercase"
      />
      {inTrash && (
        <Link to="/admin/trash?entity=employee" className="mt-1 inline-block text-primary-700 hover:underline">
          Mở Thùng rác
        </Link>
      )}
      <p className="mt-3 flex items-start gap-2 rounded border border-warn-500 bg-warn-50 p-2 text-sm">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Mã cũ sẽ <strong>không được cấp lại</strong> cho hồ sơ khác. Bản ghi chức năng, ảnh, tệp và nhật ký vẫn gắn với đúng người.
        </span>
      </p>
    </Modal>
  );
}
