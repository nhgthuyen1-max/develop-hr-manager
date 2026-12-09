import { Check, Minus } from 'lucide-react';
import { type Catalog } from '../../api/functions';
import type { LinkedRef } from '../../api/lookups';
import { FileDownloadButton } from '../../components/ui/FileDownloadButton';
import { cn } from '../../utils/cn';
import { LookupDisplay } from './LookupField';
import { isoToDisplay } from '../../utils/date';
import { formatNumber } from '../../utils/format';
import type { InputField } from './buildZod';
import { formatAttr } from './useDependentOptions';

export interface FieldDisplayProps {
  field: InputField;
  catalog?: Catalog;
  value: unknown;
  /** Biểu ghi liên kết do backend nạp sẵn (`refs[khóa trường]`) cho trường `lookup`. */
  refs?: Record<string, LinkedRef>;
  /** Giá trị `lookup_attr` theo danh mục hiện hành (`attrs[khóa trường]`). */
  attrs?: Record<string, unknown>;
  /** Trong ô bảng: cắt 1 dòng (nhiều dòng: 2 dòng) kèm tooltip đầy đủ. */
  compact?: boolean;
}

const Empty = () => (
  <span aria-label="Chưa có dữ liệu" className="text-ink-500">
    —
  </span>
);

/** Hiển thị chỉ đọc một giá trị trường động theo kiểu (UI-SPEC 8.5). */
export function FieldDisplay({ field, catalog, value, refs, attrs, compact }: FieldDisplayProps) {
  if (field.type === 'lookup_attr') {
    const text = formatAttr(attrs?.[field.key]);
    return text === null ? <Empty /> : <span title="Theo danh mục hiện hành" className={typeof attrs?.[field.key] === 'number' ? 'tabular-nums' : undefined}>{text}</span>;
  }
  if (field.type === 'checkbox') {
    return value === true ? (
      <span className="inline-flex items-center gap-1">
        <Check className="h-4 w-4 text-success-700" aria-hidden="true" />
        Có
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-ink-600">
        <Minus className="h-4 w-4" aria-hidden="true" />
        Không
      </span>
    );
  }
  if (value === undefined || value === null || value === '') return <Empty />;

  switch (field.type) {
    case 'text': {
      const text = String(value);
      return field.options.multiline ? (
        <span title={compact ? text : undefined} className={cn('whitespace-pre-wrap', compact && 'line-clamp-2')}>
          {text}
        </span>
      ) : (
        <span title={compact ? text : undefined} className={cn(compact && 'block max-w-xs truncate')}>
          {text}
        </span>
      );
    }
    case 'number':
      return <span className="tabular-nums">{typeof value === 'number' ? formatNumber(value) : String(value)}</span>;
    case 'date':
      return <span className="whitespace-nowrap">{isoToDisplay(String(value)) || String(value)}</span>;
    case 'catalog': {
      const item = catalog?.items.find((candidate) => candidate.id === value);
      if (!item) return <span className="text-ink-600">Mục #{String(value)} (đã xóa)</span>;
      return (
        <span>
          {item.name}
          {item.deleted && <span className="ml-1 text-ink-500"> (đã xóa)</span>}
        </span>
      );
    }
    case 'lookup':
      return <LookupDisplay field={field} value={value} linked={refs?.[field.key]} />;
    case 'file':
      return typeof value === 'number' ? <FileDownloadButton fileId={value} /> : <Empty />;
    default:
      return <span>{String(value)}</span>;
  }
}
