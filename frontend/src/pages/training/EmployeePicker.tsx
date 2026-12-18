import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, X } from 'lucide-react';
import { fetchEmployees, type EmployeeSummary } from '../../api/employees';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';

export interface PickedEmployee {
  id: number;
  staffCode: string;
  fullName: string;
  /** Khoa/phòng (chỉ để hiện trong danh sách nhiều người). */
  departmentName?: string;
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

export const MULTI_PICK_MAX = 200;
const CLEAR_ALL_CONFIRM_FROM = 5;

interface EmployeeMultiPickerProps {
  id?: string;
  value: PickedEmployee[];
  onChange: (employees: PickedEmployee[]) => void;
  max?: number;
  /** Lỗi của cả danh sách (vd "Hãy chọn ít nhất 1 người"). */
  error?: string;
  /** Lỗi máy chủ theo vị trí trong `value` (400 `employeeIds.<i>`). */
  rowErrors?: Record<number, string>;
}

/**
 * Chọn nhiều nhân sự (UI-SPEC 25.3): cùng ô tìm như `EmployeePicker`, nhưng chọn xong thì thêm vào danh sách, ô giữ mở và xóa chữ.
 * Người đã có không thêm lần hai (máy chủ coi trùng id là 400).
 */
export function EmployeeMultiPicker({ id, value, onChange, max = MULTI_PICK_MAX, error, rowErrors = {} }: EmployeeMultiPickerProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-list`;
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [announce, setAnnounce] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const removeRefs = useRef(new Map<number, HTMLButtonElement>());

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
  const chosen = new Set(value.map((employee) => employee.id));
  const full = value.length >= max;

  const add = (employee: EmployeeSummary) => {
    if (chosen.has(employee.id)) {
      setAnnounce(`${employee.staffCode} đã có trong danh sách`);
      return;
    }
    if (full) return;
    onChange([...value, { id: employee.id, staffCode: employee.staffCode, fullName: employee.fullName, departmentName: employee.department?.name ?? employee.unit?.name }]);
    setAnnounce('');
    setText('');
    setActive(0);
  };

  const remove = (index: number) => {
    const removed = value[index];
    const next = value.filter((_, i) => i !== index);
    onChange(next);
    setAnnounce(`Đã bỏ ${removed.staffCode}. Còn ${next.length} người.`);
    const target = next[Math.min(index, next.length - 1)];
    window.setTimeout(() => (target ? removeRefs.current.get(target.id) : document.getElementById(inputId))?.focus(), 0);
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
      add(results[active]);
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
    }
  };

  const typing = text.trim().length >= MIN_QUERY_LENGTH && !full;
  const status = !typing ? '' : search.isError ? 'Không tìm được. Thử lại.' : term === '' || search.isFetching ? 'Đang tìm…' : results.length === 0 ? 'Không tìm thấy nhân sự' : `${results.length} kết quả`;
  const clearAll = () => {
    onChange([]);
    setAnnounce('Đã bỏ tất cả.');
    setConfirmClear(false);
    document.getElementById(inputId)?.focus();
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Input
          id={inputId}
          label="Nhân sự"
          required
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && typing}
          aria-controls={listId}
          aria-disabled={full || undefined}
          readOnly={full}
          autoComplete="off"
          placeholder="Gõ Mã CBVC hoặc họ tên để thêm vào danh sách…"
          value={text}
          error={error}
          hint={full ? 'Tối đa 200 người mỗi lần. Hãy lưu rồi thêm tiếp nhóm khác.' : undefined}
          onChange={(event) => { setText(event.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        <p aria-live="polite" className={typing && open ? 'mt-1 text-xs text-ink-600' : 'sr-only'}>{status}</p>
        {open && typing && results.length > 0 && (
          <ul id={listId} role="listbox" aria-label="Nhân sự" className="absolute z-popover mt-1 max-h-60 w-full overflow-auto rounded-md border border-line bg-surface py-1 shadow-lg">
            {results.map((employee, index) => {
              const already = chosen.has(employee.id);
              return (
                <li
                  key={employee.id}
                  role="option"
                  aria-selected={index === active}
                  aria-disabled={already || undefined}
                  className={index === active ? 'cursor-pointer bg-primary-50 px-3 py-1.5' : 'cursor-pointer px-3 py-1.5 hover:bg-surface-muted'}
                  onMouseDown={(event) => { event.preventDefault(); add(employee); }}
                  onMouseEnter={() => setActive(index)}
                >
                  <span className="font-mono text-sm font-medium">{employee.staffCode}</span> <span>{employee.fullName}</span>
                  {already && <span className="ml-2 text-xs text-ink-600">✓ Đã chọn</span>}
                  <span className="block text-xs text-ink-600">{employee.department?.name ?? employee.unit?.name ?? ''}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <p aria-live="polite" className="text-sm text-ink-600">Đã chọn {value.length}/{max} người</p>
        {value.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => (value.length >= CLEAR_ALL_CONFIRM_FROM ? setConfirmClear(true) : clearAll())}>Xóa tất cả</Button>
        )}
      </div>
      {value.length === 0 ? (
        <p className="rounded-md bg-surface-muted p-3 text-sm text-ink-600">Chưa chọn ai. Gõ Mã CBVC hoặc họ tên để thêm.</p>
      ) : (
        <ul aria-label="Nhân sự được chọn" className="max-h-56 overflow-auto rounded-md bg-surface-muted">
          {value.map((employee, index) => {
            const rowError = rowErrors[index];
            const errorId = `${inputId}-row-${employee.id}-error`;
            return (
              <li
                key={employee.id}
                id={`${inputId}-row-${employee.id}`}
                aria-describedby={rowError ? errorId : undefined}
                className={`flex min-h-10 items-center gap-2 px-3 py-1 ${rowError ? 'border border-danger-700' : ''}`}
              >
                <div className="min-w-0 flex-1">
                  <span className="font-mono text-sm font-medium">{employee.staffCode}</span> — <span>{employee.fullName}</span>
                  {employee.departmentName && <span className="ml-2 text-xs text-ink-600">{employee.departmentName}</span>}
                  {rowError && (
                    <p id={errorId} role="alert" className="flex items-center gap-1 text-sm text-danger-700">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">Lỗi: </span>{rowError}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  ref={(node) => { if (node) removeRefs.current.set(employee.id, node); else removeRefs.current.delete(employee.id); }}
                  aria-label={`Bỏ ${employee.staffCode} — ${employee.fullName} khỏi danh sách`}
                  className="rounded p-2 hover:bg-surface"
                  onClick={() => remove(index)}
                  onKeyDown={(event) => { if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove(index); } }}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p role="status" className="sr-only">{announce}</p>
      {confirmClear && (
        <Modal
          title="Xóa tất cả?"
          size="sm"
          role="alertdialog"
          onClose={() => setConfirmClear(false)}
          footer={
            <>
              <Button onClick={() => setConfirmClear(false)}>Giữ lại</Button>
              <Button variant="primary" onClick={clearAll}>Xóa tất cả</Button>
            </>
          }
        >
          <p>Bỏ cả {value.length} người khỏi danh sách đã chọn?</p>
        </Modal>
      )}
    </div>
  );
}
