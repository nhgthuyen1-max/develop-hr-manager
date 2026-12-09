import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CircleHelp, Minus, TriangleAlert, X } from 'lucide-react';
import type { CriterionResult, CriterionStatus, OverallStatus } from '../../api/appointment';
import { cn } from '../../utils/cn';
import { Badge, type BadgeTone } from '../../components/ui/Badge';

export const CRITERION_STATUS_TEXT: Record<CriterionStatus, string> = {
  PASS: 'Đạt',
  FAIL: 'Không đạt',
  NO_DATA: 'Thiếu dữ liệu',
  NOT_REQUIRED: 'Không yêu cầu',
};

const STATUS_STYLE: Record<CriterionStatus, { icon: typeof Check; tone: BadgeTone; className?: string }> = {
  PASS: { icon: Check, tone: 'success', className: 'text-success-700' },
  FAIL: { icon: X, tone: 'danger', className: 'text-danger-700' },
  NO_DATA: { icon: CircleHelp, tone: 'warn', className: 'text-warn-800' },
  NOT_REQUIRED: { icon: Minus, tone: 'neutral', className: 'text-ink-500' },
};

const OVERALL: Record<OverallStatus, { text: string; icon: typeof Check; tone: BadgeTone }> = {
  QUALIFIED: { text: 'Đủ tiêu chuẩn', icon: Check, tone: 'success' },
  NOT_QUALIFIED: { text: 'Chưa đạt', icon: X, tone: 'danger' },
  INSUFFICIENT_DATA: { text: 'Chưa đủ dữ liệu', icon: CircleHelp, tone: 'warn' },
};

const REASON_LONG = 110;
const NEEDS_NORMALIZING = /chưa chọn chức vụ|sai ngày|sai hoặc thiếu ngày/;

/** Kết luận chung của một người: icon + chữ (không chỉ màu). */
export function OverallChip({ overall }: { overall: OverallStatus }) {
  const { text, icon: Icon, tone } = OVERALL[overall];
  return <Badge tone={tone} icon={<Icon />}>{text}</Badge>;
}

/** Ô một tiêu chí ở tab "Chưa đạt": icon + chữ + lý do (UI-SPEC 15.13). */
export function CriterionCell({ criterion }: { criterion: CriterionResult }) {
  const [expanded, setExpanded] = useState(false);
  const { icon: Icon, tone } = STATUS_STYLE[criterion.status];
  const reason = criterion.reason;
  const long = (reason?.length ?? 0) > REASON_LONG;
  return (
    <div className="min-w-36 py-1">
      <Badge tone={tone} icon={<Icon />}>
        <span className="sr-only">{criterion.label}: </span>
        {CRITERION_STATUS_TEXT[criterion.status]}
      </Badge>
      {reason && (
        <p title={reason} className={cn('mt-0.5 text-xs text-ink-600', !expanded && 'line-clamp-3')}>
          {reason}
        </p>
      )}
      {long && (
        <button type="button" aria-expanded={expanded} className="text-xs text-primary-700 hover:underline" onClick={() => setExpanded((value) => !value)}>
          {expanded ? 'Thu gọn' : 'Xem thêm'}
        </button>
      )}
      {reason && NEEDS_NORMALIZING.test(reason) && (
        <Link className="ml-1 text-xs text-primary-700 hover:underline" to="/planning/pending">
          Chuẩn hóa →
        </Link>
      )}
      {criterion.warnings.map((warning) => (
        <p key={warning} className="mt-0.5 flex items-start gap-1 text-xs text-warn-800">
          <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-medium">Lưu ý: </span>
            {warning}
          </span>
        </p>
      ))}
    </div>
  );
}

/** Bốn icon nhỏ ở tab "Đạt": ✓ Đạt / – Không yêu cầu / ⚠ Có cảnh báo (tooltip nguyên văn). */
export function CriteriaIcons({ criteria }: { criteria: CriterionResult[] }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Các tiêu chí">
      {criteria.map((criterion) => {
        const warned = criterion.warnings.length > 0;
        const { icon: Icon, className } = warned ? { icon: TriangleAlert, className: 'text-warn-800' } : STATUS_STYLE[criterion.status];
        const text = warned ? 'Có cảnh báo' : CRITERION_STATUS_TEXT[criterion.status];
        return (
          <li key={criterion.key} title={warned ? criterion.warnings.join('\n') : `${criterion.label}: ${text}`} className={cn('inline-flex items-center gap-1 rounded px-1 text-xs', className)}>
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">{criterion.label}: {text}{warned ? `. ${criterion.warnings.join('. ')}` : ''}</span>
            <span aria-hidden="true" className="hidden 2xl:inline">{criterion.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
