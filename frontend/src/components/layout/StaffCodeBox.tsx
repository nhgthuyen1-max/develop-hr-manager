import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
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
    <form onSubmit={submit} role="search" className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" aria-hidden="true" />
      <input
        ref={inputRef}
        id="open-by-staff-code"
        aria-label="Mở hồ sơ theo Mã CBVC"
        title="Nhấn / để chuyển nhanh tới ô này"
        value={code}
        maxLength={STAFF_CODE_MAX}
        autoComplete="off"
        placeholder="Mở hồ sơ theo Mã CBVC — VD: CB001"
        onChange={(event) => setCode(event.target.value.toUpperCase())}
        className="h-9 w-44 rounded-md border border-line-strong bg-surface-muted pl-9 pr-8 font-mono uppercase placeholder:font-sans placeholder:normal-case placeholder:text-ink-500 focus:border-primary-600 focus:bg-surface sm:w-72"
      />
      {code === '' && (
        <kbd aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-surface px-1.5 font-mono text-xs text-ink-600 sm:block">/</kbd>
      )}
    </form>
  );
}
