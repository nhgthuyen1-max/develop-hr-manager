import { Check, Clock } from 'lucide-react';
import { Badge } from './Badge';
import { currentYearVN } from '../../utils/date';

/** "Còn hiệu lực" (năm kết thúc ≥ năm hiện tại) hoặc "Hết nhiệm kỳ"; luôn kèm chữ và icon. */
export function TermChip({ termEndYear }: { termEndYear: number }) {
  const active = termEndYear >= currentYearVN();
  return active ? (
    <Badge tone="success" icon={<Check />}>
      Còn hiệu lực
    </Badge>
  ) : (
    <Badge tone="neutral" icon={<Clock />}>
      Hết nhiệm kỳ
    </Badge>
  );
}
