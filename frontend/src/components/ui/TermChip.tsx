import { Check, Clock } from 'lucide-react';
import { currentYearVN } from '../../utils/date';

/** "Còn hiệu lực" (năm kết thúc ≥ năm hiện tại) hoặc "Hết nhiệm kỳ"; luôn kèm chữ và icon. */
export function TermChip({ termEndYear }: { termEndYear: number }) {
  const active = termEndYear >= currentYearVN();
  return active ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-success-50 px-1.5 text-xs text-success-700">
      <Check className="h-3 w-3" aria-hidden="true" />
      Còn hiệu lực
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-canvas px-1.5 text-xs text-ink-600">
      <Clock className="h-3 w-3" aria-hidden="true" />
      Hết nhiệm kỳ
    </span>
  );
}
