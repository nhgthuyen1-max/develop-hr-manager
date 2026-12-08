import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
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
        className="flex h-10 items-center gap-2 rounded-md px-2 hover:bg-surface-muted"
      >
        <Avatar name={user.fullName} seed={user.id} size={32} />
        <span className="sr-only font-medium xl:not-sr-only xl:inline">{user.fullName}</span>
        <Badge tone={user.role === 'ADMIN' ? 'info' : 'neutral'} className="hidden lg:inline-flex">{ROLE_LABEL[user.role]}</Badge>
        <ChevronDown className="h-4 w-4 text-ink-600" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-popover mt-1 w-56 rounded-md border border-line bg-surface py-1 shadow-md">
          <div className="border-b border-line px-4 py-2">
            <p className="font-medium">{user.fullName}</p>
            <p className="text-xs text-ink-600">{user.username} · {ROLE_LABEL[user.role]}</p>
          </div>
          <Link role="menuitem" to="/change-password" onClick={() => setOpen(false)} className="block px-4 py-2 hover:bg-surface-muted">
            Đổi mật khẩu
          </Link>
          <div role="separator" className="my-1 border-t border-line" />
          <button type="button" role="menuitem" onClick={signOut} className="block w-full px-4 py-2 text-left hover:bg-surface-muted">
            Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}
