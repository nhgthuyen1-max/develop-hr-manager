import { TriangleAlert } from 'lucide-react';
import { Badge } from './Badge';

/** Chip cấp bậc chức vụ (UI-SPEC 15.4): "Cấp 3"; chưa có cấp → cảnh báo; mục hệ thống → "Không áp dụng". Luôn có chữ. */
export function RankBadge({ rankLevel, system = false }: { rankLevel: number | null | undefined; system?: boolean }) {
  if (system) return <Badge tone="neutral">Không áp dụng</Badge>;
  if (typeof rankLevel !== 'number') {
    return (
      <Badge tone="warn" icon={<TriangleAlert />}>
        Chưa có cấp
      </Badge>
    );
  }
  return <Badge tone="info">Cấp {rankLevel}</Badge>;
}
