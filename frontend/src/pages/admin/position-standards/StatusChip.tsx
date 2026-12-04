import { Check, Circle } from 'lucide-react';

export function StatusChip({ configured }: { configured: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 rounded border border-line px-1.5 text-xs text-ink-600">
      {configured ? <Check className="h-3 w-3 text-success-700" aria-hidden="true" /> : <Circle className="h-3 w-3" aria-hidden="true" />}
      {configured ? 'Đã cấu hình' : 'Chưa cấu hình'}
    </span>
  );
}
