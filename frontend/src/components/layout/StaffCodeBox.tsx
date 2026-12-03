import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { normalizeStaffCode } from '../../utils/format';

const STAFF_CODE_MAX = 20;

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);

/** Ô "Mở theo Mã CBVC": Enter → `/employees/code/<mã>`; phím `/` để focus. */
export function StaffCodeBox() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizeStaffCode(code);
    if (!normalized) return;
    navigate(`/employees/code/${encodeURIComponent(normalized)}`);
    setCode('');
  };

  return (
    <form onSubmit={submit} role="search" className="flex items-center gap-2">
      <label htmlFor="open-by-staff-code" className="hidden text-sm text-ink-600 md:block">Mở theo Mã CBVC:</label>
      <input
        ref={inputRef}
        id="open-by-staff-code"
        aria-label="Mở hồ sơ theo Mã CBVC"
        title="Nhấn / để chuyển nhanh tới ô này"
        value={code}
        maxLength={STAFF_CODE_MAX}
        autoComplete="off"
        placeholder="VD: CB001"
        onChange={(event) => setCode(event.target.value.toUpperCase())}
        className="h-9 w-36 rounded border border-line-strong bg-surface px-3 font-mono uppercase placeholder:font-sans placeholder:normal-case sm:w-44"
      />
    </form>
  );
}
