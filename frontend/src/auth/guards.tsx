import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ErrorState } from '../components/ui/EmptyState';
import { safeNextPath } from '../utils/safeNext';
import { useAuth, useIsAdmin } from './AuthProvider';

function LoadingScreen() {
  return (
    <div role="status" className="flex h-full items-center justify-center text-ink-600">
      Đang tải…
    </div>
  );
}

function LoadFailed() {
  const { error, refetch } = useAuth();
  return (
    <div className="mx-auto max-w-lg p-6">
      <ErrorState title="Không tải được thông tin đăng nhập" error={error} onRetry={refetch} />
    </div>
  );
}

/** Chưa đăng nhập → `/login?next=…`; phải đổi mật khẩu → `/change-password`. */
export function RequireAuth() {
  const { user, isLoading, error, signedOut } = useAuth();
  const location = useLocation();
  if (isLoading) return <LoadingScreen />;
  if (error) return <LoadFailed />;
  if (!user && signedOut) return <Navigate to="/login" replace />;
  if (!user) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return <Outlet />;
}

/** USER vào khu quản trị → `/403`. */
export function RequireAdmin() {
  const isAdmin = useIsAdmin();
  return isAdmin ? <Outlet /> : <Navigate to="/403" replace />;
}

/** Trang dành cho người chưa đăng nhập; đã đăng nhập thì chuyển đi (tôn trọng `?next`). */
export function GuestOnly() {
  const { user, isLoading, error } = useAuth();
  const location = useLocation();
  if (isLoading) return <LoadingScreen />;
  if (error) return <LoadFailed />;
  if (!user) return <Outlet />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  const next = safeNextPath(new URLSearchParams(location.search).get('next'));
  return <Navigate to={next ?? '/employees'} replace />;
}
