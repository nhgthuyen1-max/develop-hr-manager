import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Ban, SearchX } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { Card } from '../../components/ui/Card';
import { usePageTitle } from '../../components/layout/usePageTitle';

const PRIMARY_LINK =
  'inline-flex h-9 items-center justify-center rounded border border-transparent bg-primary-600 px-4 font-medium text-white transition-colors hover:bg-primary-700';

/** Số lớn trang trí (không đọc ra bằng trình đọc màn hình). */
function BigCode({ code }: { code: string }) {
  return (
    <p aria-hidden="true" className="select-none text-6xl font-bold tracking-tight text-primary-100">
      {code}
    </p>
  );
}

function ErrorPage({ icon: Icon, code, title, description }: { icon: typeof Ban; code: string; title: string; description: string }) {
  const { user } = useAuth();
  usePageTitle(title);
  return (
    <main className="flex min-h-full items-center justify-center bg-canvas p-4">
      <Card className="flex w-full max-w-[480px] flex-col items-center gap-3 p-8 text-center">
        <BigCode code={code} />
        <Icon className="h-8 w-8 text-ink-500" aria-hidden="true" />
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="max-w-md text-ink-600">{description}</p>
        <Link to={user ? '/employees' : '/login'} className={PRIMARY_LINK}>
          {user ? 'Về danh sách nhân sự' : 'Về trang đăng nhập'}
        </Link>
      </Card>
    </main>
  );
}

export function ForbiddenPage() {
  return (
    <ErrorPage
      icon={Ban}
      code="403"
      title="Không có quyền truy cập"
      description="Bạn không có quyền truy cập trang này. Liên hệ quản trị viên nếu cần."
    />
  );
}

export function NotFoundPage() {
  return <ErrorPage icon={SearchX} code="404" title="Không tìm thấy trang" description="Đường dẫn không tồn tại hoặc nội dung đã bị xóa." />;
}

/** Không tìm thấy một hồ sơ cụ thể: hiện trong khung layout (khác `NotFoundPage` toàn trang). */
export function ResourceNotFound({ title, description, to = '/employees', actionLabel = 'Về danh sách' }: { title: string; description: ReactNode; to?: string; actionLabel?: string }) {
  usePageTitle(title);
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-16 text-center">
      <SearchX className="h-12 w-12 text-ink-500" aria-hidden="true" />
      <h1 tabIndex={-1} className="text-2xl font-semibold focus:outline-none">{title}</h1>
      <p className="max-w-md text-ink-600">{description}</p>
      <Link to={to} className={PRIMARY_LINK}>
        {actionLabel}
      </Link>
    </div>
  );
}
