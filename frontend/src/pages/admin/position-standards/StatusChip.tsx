import { Check, Circle } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';

export function StatusChip({ configured }: { configured: boolean }) {
  return (
    <Badge tone={configured ? 'success' : 'neutral'} icon={configured ? <Check /> : <Circle />}>
      {configured ? 'Đã cấu hình' : 'Chưa cấu hình'}
    </Badge>
  );
}
