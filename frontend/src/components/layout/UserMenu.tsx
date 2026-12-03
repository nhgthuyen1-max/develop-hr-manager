import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { useToast } from '../ui/Toast';

const ROLE_LABEL = { ADMIN: 'Quản trị viên', USER: 'Cán bộ' } as const;

export function UserMenu() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!user) return null;

  const signOut = async () => {
    setOpen(false);
    try {
      await logout(); // guard RequireAuth tự đưa về /login
    } catch {
      toast.error('Không đăng xuất được phía máy chủ. Hãy thử lại.');
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 items-center gap-2 rounded px-2 hover:bg-canvas"
      >
        <span className="font-medium">{user.fullName}</span>
        <span className="rounded bg-primary-50 px-2 py-0.5 text-xs text-primary-700">{ROLE_LABEL[user.role]}</span>
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-popover mt-1 w-48 rounded-md border border-line bg-surface py-1 shadow-lg">
          <Link role="menuitem" to="/change-password" onClick={() => setOpen(false)} className="block px-4 py-2 hover:bg-canvas">
            Đổi mật khẩu
          </Link>
          <button type="button" role="menuitem" onClick={signOut} className="block w-full px-4 py-2 text-left hover:bg-canvas">
            Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}
