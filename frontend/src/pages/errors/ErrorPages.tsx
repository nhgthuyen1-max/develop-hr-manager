import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Ban, SearchX } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { usePageTitle } from '../../components/layout/usePageTitle';

function ErrorPage({ icon: Icon, title, description }: { icon: typeof Ban; title: string; description: string }) {
  const { user } = useAuth();
  usePageTitle(title);
  return (
    <main className="flex min-h-full flex-col items-center justify-center gap-3 bg-canvas p-6 text-center">
      <Icon className="h-12 w-12 text-ink-500" aria-hidden="true" />
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="max-w-md text-ink-600">{description}</p>
      <Link
        to={user ? '/employees' : '/login'}
        className="inline-flex h-9 items-center rounded bg-primary-600 px-4 font-medium text-white hover:bg-primary-700"
      >
        {user ? 'Về danh sách nhân sự' : 'Về trang đăng nhập'}
      </Link>
    </main>
  );
}

export function ForbiddenPage() {
  return (
    <ErrorPage
      icon={Ban}
      title="Không có quyền truy cập"
      description="Bạn không có quyền truy cập trang này. Liên hệ quản trị viên nếu cần."
    />
  );
}

export function NotFoundPage() {
  return <ErrorPage icon={SearchX} title="Không tìm thấy trang" description="Đường dẫn không tồn tại hoặc nội dung đã bị xóa." />;
}

/** Không tìm thấy một hồ sơ cụ thể: hiện trong khung layout (khác `NotFoundPage` toàn trang). */
export function ResourceNotFound({ title, description, to = '/employees', actionLabel = 'Về danh sách' }: { title: string; description: ReactNode; to?: string; actionLabel?: string }) {
  usePageTitle(title);
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-16 text-center">
      <SearchX className="h-12 w-12 text-ink-500" aria-hidden="true" />
      <h1 tabIndex={-1} className="text-2xl font-semibold focus:outline-none">{title}</h1>
      <p className="max-w-md text-ink-600">{description}</p>
      <Link to={to} className="inline-flex h-9 items-center rounded bg-primary-600 px-4 font-medium text-white hover:bg-primary-700">
        {actionLabel}
      </Link>
    </div>
  );
}
