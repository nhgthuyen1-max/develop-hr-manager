import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { fetchEmployeeByCode } from '../../api/employees';
import { fetchEmployeePlanning, PLANNING_MAX_ENTRIES } from '../../api/planning';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { StaffLabel } from '../../components/ui/StaffLabel';
import { normalizeStaffCode } from '../../utils/format';
import type { PlanningEmployee } from '../employees/planning/PlanningEntryModal';

const STAFF_CODE_MAX = 20;

type Found = { employee: PlanningEmployee; left: boolean; count: number };

/** Hộp "Thêm quy hoạch — chọn nhân sự" (UI-SPEC 15.11): nhập Mã CBVC, kiểm tra còn chỗ rồi mở modal quy hoạch. */
export function StaffPickerDialog({ onClose, onPick }: { onClose: () => void; onPick: (employee: PlanningEmployee) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<Found | null>(null);

  const search = async (event?: FormEvent) => {
    event?.preventDefault();
    const normalized = normalizeStaffCode(code);
    setFound(null);
    setMessage(null);
    if (normalized === '') return setFieldError('Nhập Mã CBVC');
    if (normalized.length > STAFF_CODE_MAX) return setFieldError(`Mã CBVC tối đa ${STAFF_CODE_MAX} ký tự`);
    setFieldError(null);
    setSearching(true);
    try {
      const employee = await fetchEmployeeByCode(normalized);
      const entries = await fetchEmployeePlanning(employee.id);
      setFound({ employee: { id: employee.id, staffCode: employee.staffCode, fullName: employee.fullName }, left: employee.status === 'LEFT', count: entries.length });
    } catch (cause) {
      if (isApiError(cause) && cause.status === 404) setMessage(`Không tìm thấy hồ sơ có Mã CBVC ${normalized}.`);
      else setMessage(errorMessage(cause));
    } finally {
      setSearching(false);
    }
  };

  const full = found !== null && found.count >= PLANNING_MAX_ENTRIES;
  const canContinue = found !== null && !found.left && !full;

  return (
    <Modal
      title="Thêm quy hoạch — chọn nhân sự"
      size="sm"
      onClose={onClose}
      initialFocusRef={inputRef}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" disabled={!canContinue} onClick={() => found && onPick(found.employee)}>
            Tiếp tục
          </Button>
        </>
      }
    >
      <form onSubmit={(event) => void search(event)} className="flex items-end gap-2">
        <Input
          ref={inputRef}
          label="Mã CBVC"
          value={code}
          maxLength={STAFF_CODE_MAX + 10}
          autoComplete="off"
          placeholder="VD: CB001"
          className="font-mono uppercase"
          wrapperClassName="flex-1"
          error={fieldError ?? undefined}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
        />
        <Button type="submit" loading={searching} loadingText="Đang tìm…">
          Tìm
        </Button>
      </form>
      <div aria-live="polite" className="mt-3 text-sm">
        {message && <p role="alert" className="text-danger-700">{message}</p>}
        {found && (
          <div className="flex flex-col gap-1">
            <p className="font-medium">
              <StaffLabel staffCode={found.employee.staffCode} fullName={found.employee.fullName} />
            </p>
            {found.left ? (
              <p className="text-danger-700">Nhân sự đã nghỉ việc, không thể thêm quy hoạch.</p>
            ) : full ? (
              <p>
                {found.employee.staffCode} — {found.employee.fullName} đã đủ 3 chức vụ quy hoạch. Hãy sửa một mục hiện có ở hồ sơ.{' '}
                <Link className="text-primary-700 hover:underline" to={`/employees/${found.employee.id}?tab=planning`}>
                  Mở hồ sơ
                </Link>
              </p>
            ) : (
              <p>Đang có {found.count}/{PLANNING_MAX_ENTRIES} chức vụ quy hoạch.</p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
