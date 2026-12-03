import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { ErrorState } from './ui/EmptyState';
import { Button } from './ui/Button';

/** `errorElement` của route gốc: lỗi ném lúc render hiện thông báo tiếng Việt thay vì màn hình lỗi mặc định. */
export function RouteErrorBoundary() {
  const error = useRouteError();
  const detail = isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : undefined;
  return (
    <main className="mx-auto flex min-h-full max-w-xl flex-col gap-4 bg-canvas p-6">
      <ErrorState title="Đã xảy ra lỗi không mong muốn" error={detail ? new Error(detail) : undefined} />
      <p className="text-ink-600">Trang không thể hiển thị. Hãy tải lại trang; nếu lỗi lặp lại, liên hệ quản trị viên.</p>
      <div>
        <Button onClick={() => window.location.reload()}>Tải lại trang</Button>
      </div>
    </main>
  );
}
