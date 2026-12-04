import { TriangleAlert } from 'lucide-react';

/** Chip cấp bậc chức vụ (UI-SPEC 15.4): "Cấp 3"; chưa có cấp → cảnh báo; mục hệ thống → "Không áp dụng". Luôn có chữ. */
export function RankBadge({ rankLevel, system = false }: { rankLevel: number | null | undefined; system?: boolean }) {
  if (system) return <span className="inline-flex rounded border border-line px-1.5 text-xs text-ink-600">Không áp dụng</span>;
  if (typeof rankLevel !== 'number') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-warn-500 bg-warn-50 px-1.5 text-xs text-warn-800">
        <TriangleAlert className="h-3 w-3" aria-hidden="true" />
        Chưa có cấp
      </span>
    );
  }
  return <span className="inline-flex rounded border border-line-strong bg-canvas px-1.5 text-xs font-medium text-ink-900">Cấp {rankLevel}</span>;
}
