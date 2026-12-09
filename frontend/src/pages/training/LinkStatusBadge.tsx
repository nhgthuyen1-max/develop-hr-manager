import { Clock, Link2, Unlink } from 'lucide-react';
import type { LinkStatus } from '../../api/training';
import { Badge, type BadgeTone } from '../../components/ui/Badge';

const VIEW: Record<LinkStatus, { label: string; tone: BadgeTone; icon: typeof Link2 }> = {
  LINKED: { label: 'Đã liên kết', tone: 'success', icon: Link2 },
  NOT_COMPLETED: { label: 'Chờ hoàn thành', tone: 'warn', icon: Clock },
  NO_LINK: { label: 'Không liên kết', tone: 'neutral', icon: Unlink },
};

/** Nhãn trạng thái liên kết lớp → hồ sơ (UI-SPEC 22.6): luôn có chữ, icon chỉ trang trí. */
export function LinkStatusBadge({ status, functionName }: { status: LinkStatus; functionName?: string | null }) {
  const { label, tone, icon: Icon } = VIEW[status];
  const tooltip =
    status === 'LINKED'
      ? `Đã ghi vào ${functionName ?? 'chức năng'} của hồ sơ`
      : status === 'NOT_COMPLETED'
        ? 'Lớp chưa hoàn thành nên chưa ghi vào hồ sơ'
        : 'Loại hình này không ghi vào hồ sơ';
  return (
    <Badge tone={tone} size="sm" icon={<Icon />} title={tooltip}>
      {label}
    </Badge>
  );
}
