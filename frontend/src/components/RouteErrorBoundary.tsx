import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { ErrorState } from './ui/EmptyState';
import { Card } from './ui/Card';
import { Button } from './ui/Button';

/** `errorElement` của route gốc: lỗi ném lúc render hiện thông báo tiếng Việt thay vì màn hình lỗi mặc định. */
export function RouteErrorBoundary() {
  const error = useRouteError();
  const detail = isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : undefined;
  return (
    <main className="flex min-h-full items-center justify-center bg-canvas p-4">
      <Card className="flex w-full max-w-[480px] flex-col gap-4 p-6">
        <p aria-hidden="true" className="select-none text-center text-6xl font-bold tracking-tight text-primary-100">500</p>
        <ErrorState title="Đã xảy ra lỗi không mong muốn" error={detail ? new Error(detail) : undefined} />
        <p className="text-ink-600">Trang không thể hiển thị. Hãy tải lại trang; nếu lỗi lặp lại, liên hệ quản trị viên.</p>
        <div>
          <Button variant="primary" onClick={() => window.location.reload()}>Tải lại trang</Button>
        </div>
      </Card>
    </main>
  );
}
