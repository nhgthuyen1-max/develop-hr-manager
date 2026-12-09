import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { fetchEmployees, type EmployeeSummary } from '../../api/employees';
import { Input } from '../../components/ui/Input';

export interface PickedEmployee {
  id: number;
  staffCode: string;
  fullName: string;
}

const MIN_QUERY_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 300;
const RESULT_LIMIT = '20';

export const employeeLabel = (employee: PickedEmployee): string => `${employee.staffCode} — ${employee.fullName}`;

interface EmployeePickerProps {
  id?: string;
  value: PickedEmployee | null;
  onChange: (employee: PickedEmployee | null) => void;
  /** Khóa (sửa lớp, mở từ hồ sơ): chỉ hiện "Mã — Họ tên", không đổi được. */
  locked?: boolean;
  error?: string;
}

/**
 * Chọn nhân sự theo Mã CBVC hoặc họ tên (UI-SPEC 22.5): gõ từ 2 ký tự, chờ 300 ms rồi tìm `GET /employees?q=` (gồm cả người đã nghỉ việc).
 * Option "<Mã> <Họ tên>" kèm khoa/phòng; ↑/↓ chọn, Enter lấy, Esc đóng.
 */
export function EmployeePicker({ id, value, onChange, locked = false, error }: EmployeePickerProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-list`;
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const next = text.trim();
    const timer = setTimeout(() => setTerm(next.length >= MIN_QUERY_LENGTH ? next : ''), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const search = useQuery({
    queryKey: ['employee-picker', term],
    queryFn: ({ signal }) => fetchEmployees({ q: term, pageSize: RESULT_LIMIT, status: 'ALL' }, signal),
    enabled: term !== '',
  });
  const results = term === '' ? [] : (search.data?.data ?? []);

  if (value) {
    return (
      <Input
        id={inputId}
        label="Nhân sự"
        required
        readOnly
        aria-readonly="true"
        value={employeeLabel(value)}
        error={error}
        trailing={
          locked ? undefined : (
            <button type="button" aria-label="Đổi nhân sự" className="rounded p-1 hover:bg-surface-muted" onClick={() => { onChange(null); setText(''); }}>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )
        }
      />
    );
  }

  const choose = (employee: EmployeeSummary) => {
    onChange({ id: employee.id, staffCode: employee.staffCode, fullName: employee.fullName });
    setOpen(false);
    setText('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open && results[active]) {
      event.preventDefault();
      choose(results[active]);
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
    }
  };

  const typing = text.trim().length >= MIN_QUERY_LENGTH;
  const status = !typing ? '' : search.isError ? 'Không tìm được. Thử lại.' : term === '' || search.isFetching ? 'Đang tìm…' : results.length === 0 ? 'Không tìm thấy nhân sự' : `${results.length} kết quả`;

  return (
    <div className="relative">
      <Input
        id={inputId}
        label="Nhân sự"
        required
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && typing}
        aria-controls={listId}
        aria-activedescendant={open && results[active] ? `${inputId}-opt-${results[active].id}` : undefined}
        autoComplete="off"
        placeholder="Gõ Mã CBVC hoặc họ tên…"
        value={text}
        error={error}
        onChange={(event) => { setText(event.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      <p aria-live="polite" className={typing && open ? 'mt-1 text-xs text-ink-600' : 'sr-only'}>{status}</p>
      {open && typing && results.length > 0 && (
        <ul id={listId} role="listbox" aria-label="Nhân sự" className="absolute z-popover mt-1 max-h-60 w-full overflow-auto rounded-md border border-line bg-surface py-1 shadow-lg">
          {results.map((employee, index) => (
            <li
              key={employee.id}
              id={`${inputId}-opt-${employee.id}`}
              role="option"
              aria-selected={index === active}
              className={index === active ? 'cursor-pointer bg-primary-50 px-3 py-1.5' : 'cursor-pointer px-3 py-1.5 hover:bg-surface-muted'}
              onMouseDown={(event) => { event.preventDefault(); choose(employee); }}
              onMouseEnter={() => setActive(index)}
            >
              <span className="font-mono text-sm font-medium">{employee.staffCode}</span> <span>{employee.fullName}</span>
              <span className="block text-xs text-ink-600">{employee.department?.name ?? employee.unit?.name ?? ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
