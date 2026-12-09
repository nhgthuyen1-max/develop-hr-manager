import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import type { ImportErrorView } from './importErrors';

/** Khối lỗi của bước tải biểu mẫu/kiểm tra tệp (dùng chung `/import` và tab Nhập Excel của danh mục). */
export function ErrorBlock({ error, onRetry }: { error: ImportErrorView; onRetry?: () => void }) {
  return (
    <Callout tone="danger" title={error.message} actions={error.retryable && onRetry ? <Button onClick={onRetry}>Thử lại</Button> : undefined}>
      {error.details.length > 0 && (
        <ul className="ml-5 list-disc">
          {error.details.map((detail) => <li key={detail}>{detail}</li>)}
        </ul>
      )}
      {error.hint && <p className="mt-1">{error.hint}</p>}
    </Callout>
  );
}
