import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CircleHelp, Minus, TriangleAlert, X } from 'lucide-react';
import type { CriterionResult, CriterionStatus, OverallStatus } from '../../api/appointment';
import { cn } from '../../utils/cn';

export const CRITERION_STATUS_TEXT: Record<CriterionStatus, string> = {
  PASS: 'Đạt',
  FAIL: 'Không đạt',
  NO_DATA: 'Thiếu dữ liệu',
  NOT_REQUIRED: 'Không yêu cầu',
};

const STATUS_STYLE: Record<CriterionStatus, { icon: typeof Check; className: string }> = {
  PASS: { icon: Check, className: 'bg-success-50 text-success-700' },
  FAIL: { icon: X, className: 'bg-danger-50 text-danger-700' },
  NO_DATA: { icon: CircleHelp, className: 'bg-warn-50 text-warn-800' },
  NOT_REQUIRED: { icon: Minus, className: 'text-ink-500' },
};

const OVERALL: Record<OverallStatus, { text: string; icon: typeof Check; className: string }> = {
  QUALIFIED: { text: 'Đủ tiêu chuẩn', icon: Check, className: 'bg-success-50 text-success-700' },
  NOT_QUALIFIED: { text: 'Chưa đạt', icon: X, className: 'bg-danger-50 text-danger-700' },
  INSUFFICIENT_DATA: { text: 'Chưa đủ dữ liệu', icon: CircleHelp, className: 'bg-warn-50 text-warn-800' },
};

const REASON_LONG = 110;
const NEEDS_NORMALIZING = /chưa chọn chức vụ|sai ngày|sai hoặc thiếu ngày/;

/** Kết luận chung của một người: icon + chữ (không chỉ màu). */
export function OverallChip({ overall }: { overall: OverallStatus }) {
  const { text, icon: Icon, className } = OVERALL[overall];
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 text-sm font-medium', className)}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      {text}
    </span>
  );
}

/** Ô một tiêu chí ở tab "Chưa đạt": icon + chữ + lý do (UI-SPEC 15.13). */
export function CriterionCell({ criterion }: { criterion: CriterionResult }) {
  const [expanded, setExpanded] = useState(false);
  const { icon: Icon, className } = STATUS_STYLE[criterion.status];
  const reason = criterion.reason;
  const long = (reason?.length ?? 0) > REASON_LONG;
  return (
    <div className="min-w-36 py-1">
      <span className={cn('inline-flex items-center gap-1 rounded px-1.5 text-sm font-medium', className)}>
        <Icon className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">{criterion.label}: </span>
        {CRITERION_STATUS_TEXT[criterion.status]}
      </span>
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
