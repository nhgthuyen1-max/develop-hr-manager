import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, CircleMinus, CircleX, type LucideIcon } from 'lucide-react';
import { type ConversionStatus, type DataConversion, useConversions, usePendingBadge } from '../../../api/planning';
import { ErrorState, Skeleton } from '../../../components/ui/EmptyState';
import { formatDateTimeVN } from '../../../utils/date';

const CONVERSION_LABEL: Record<string, string> = {
  QTCT_CHUC_VU_V1: 'Quá trình công tác: chọn chức vụ từ danh mục',
};

const DETAIL_LABEL: Record<string, string> = {
  total: 'Tổng số dòng',
  matched: 'Khớp chức vụ',
  assignedNone: 'Gán "Không" (ghi trống)',
  pending: 'Còn chờ chuẩn hóa',
  legacyFieldKey: 'Khóa trường "Chức vụ (ghi cũ)"',
  titleFieldKey: 'Khóa trường "Chức danh"',
  experienceSource: 'Nguồn kinh nghiệm đã đặt',
  reason: 'Lý do',
};

const STATUS: Record<ConversionStatus, { label: string; icon: LucideIcon; tone: string }> = {
  DONE: { label: 'Đã chuyển đổi', icon: CircleCheck, tone: 'text-success-700 bg-success-50' },
  NOT_NEEDED: { label: 'Không cần', icon: CircleMinus, tone: 'text-ink-600 bg-canvas' },
  SKIPPED: { label: 'Đã bỏ qua', icon: CircleAlert, tone: 'text-warn-800 bg-warn-50' },
  FAILED: { label: 'Lỗi', icon: CircleX, tone: 'text-danger-700 bg-danger-50' },
};

const SKIPPED_NOTE =
  'Rà soát sẽ báo "Chưa cấu hình nguồn kinh nghiệm" cho tới khi ADMIN tạo trường Chức vụ kiểu Danh mục hệ thống và cấu hình nguồn (mục Tiêu chuẩn chức vụ › Nguồn tiêu chí).';
const FAILED_NOTE =
  'Chuyển đổi chưa thành công; dữ liệu cũ không bị đổi, hệ thống vẫn chạy bình thường và sẽ thử lại khi khởi động lại dịch vụ. Hãy báo bộ phận IT (xem nhật ký máy chủ).';

const detailText = (value: unknown): string => (typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value));

function StatusChip({ status }: { status: ConversionStatus }) {
  const { label, icon: Icon, tone } = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-sm ${tone}`}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      {label}
    </span>
  );
}

function ConversionNote({ row }: { row: DataConversion }) {
  if (row.status === 'FAILED') return <p role="alert" className="mt-1 text-sm text-danger-700">{FAILED_NOTE}</p>;
  if (row.status === 'SKIPPED') {
    return (
      <p className="mt-1 text-sm text-warn-800">
        {typeof row.details.reason === 'string' ? `${row.details.reason}. ` : ''}
        {SKIPPED_NOTE}
      </p>
    );
  }
  if (row.status === 'NOT_NEEDED') return <p className="mt-1 text-sm text-ink-600">Cài mới, trường đã đúng kiểu.</p>;
  return null;
}

function ConversionRow({ row }: { row: DataConversion }) {
  const [open, setOpen] = useState(false);
  const entries = Object.entries(row.details);
  return (
    <tr className="border-t border-line align-top">
      <td className="px-3 py-2">
        {CONVERSION_LABEL[row.name] ?? row.name}
        <span className="block font-mono text-xs text-ink-500">({row.name})</span>
        <ConversionNote row={row} />
        {open && (
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 text-sm">
            {entries.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="text-ink-600">{DETAIL_LABEL[key] ?? key}</dt>
                <dd className="tabular-nums">{detailText(value)}</dd>
              </div>
            ))}
          </dl>
        )}
      </td>
      <td className="px-3 py-2"><StatusChip status={row.status} /></td>
      <td className="whitespace-nowrap px-3 py-2">{formatDateTimeVN(row.updatedAt)}</td>
      <td className="px-3 py-2">
        {entries.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? 'Ẩn' : 'Xem'} chi tiết ${row.name}`}
            className="text-primary-700 hover:underline"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? '▾ Ẩn' : '▸ Xem'}
          </button>
        )}
      </td>
    </tr>
  );
}

/** Thẻ "Chuyển đổi dữ liệu" của `/admin/system` (UI-SPEC 15.7); chỉ đọc, không có nút chạy lại. */
export function ConversionsCard() {
  const conversions = useConversions();
  const pending = usePendingBadge();
  const done = conversions.data?.some((row) => row.status === 'DONE') ?? false;

  return (
    <section aria-label="Chuyển đổi dữ liệu" className="mb-6 rounded-md border border-line p-4">
      <h2 className="mb-2 font-semibold">Chuyển đổi dữ liệu</h2>
      {conversions.isPending ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Đang tải">
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-full" />
        </div>
      ) : conversions.isError ? (
        <ErrorState title="Không tải được trạng thái chuyển đổi" error={conversions.error} onRetry={() => void conversions.refetch()} />
      ) : conversions.data.length === 0 ? (
        <p className="text-ink-600">Chưa có bản ghi chuyển đổi nào</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Chuyển đổi dữ liệu</caption>
            <thead className="text-sm text-ink-600">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Chuyển đổi</th>
                <th scope="col" className="px-3 py-2 font-semibold">Trạng thái</th>
                <th scope="col" className="px-3 py-2 font-semibold">Thời điểm</th>
                <th scope="col" className="px-3 py-2 font-semibold">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {conversions.data.map((row) => (
                <ConversionRow key={row.name} row={row} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {done && pending.data ? (
        <p className="mt-3 flex flex-wrap items-center gap-2">
          Còn {pending.data} chuỗi chức vụ cũ chờ chuẩn hóa
          <Link to="/planning/pending" className="text-primary-700 hover:underline">
            Mở &quot;Chuẩn hóa chức vụ cũ&quot; →
          </Link>
        </p>
      ) : null}
    </section>
  );
}
