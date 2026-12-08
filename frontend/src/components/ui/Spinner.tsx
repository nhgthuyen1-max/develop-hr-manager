import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

/** Vòng quay cho tác vụ ngắn; luôn kèm chữ ẩn cho trình đọc màn hình. */
export function Spinner({ className, label = 'Đang tải…' }: { className?: string; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center">
      <Loader2 className={cn('h-4 w-4 animate-spin', className)} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
