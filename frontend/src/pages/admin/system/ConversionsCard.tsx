import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, CircleMinus, CircleX, type LucideIcon } from 'lucide-react';
import { type ConversionStatus, type DataConversion, useConversions, usePendingBadge } from '../../../api/planning';
import { Badge, type BadgeTone } from '../../../components/ui/Badge';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { ErrorState, Skeleton } from '../../../components/ui/EmptyState';
import { formatDateTimeVN } from '../../../utils/date';
import { CATALOG_UNIFY_NAME, CatalogUnifySection } from './CatalogUnifySection';
import { TRAINING_CONVERSION_NAME, TrainingConversionSection } from './TrainingConversionSection';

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

const STATUS: Record<ConversionStatus, { label: string; icon: LucideIcon; tone: BadgeTone }> = {
  DONE: { label: 'Đã chuyển đổi', icon: CircleCheck, tone: 'success' },
  NOT_NEEDED: { label: 'Không cần', icon: CircleMinus, tone: 'neutral' },
  SKIPPED: { label: 'Đã bỏ qua', icon: CircleAlert, tone: 'warn' },
  FAILED: { label: 'Lỗi', icon: CircleX, tone: 'danger' },
};

const SKIPPED_NOTE =
  'Rà soát sẽ báo "Chưa cấu hình nguồn kinh nghiệm" cho tới khi ADMIN tạo trường Chức vụ kiểu Danh mục hệ thống và cấu hình nguồn (Quản trị › Nguồn dữ liệu tiêu chí).';
const FAILED_NOTE =
  'Chuyển đổi chưa thành công; dữ liệu cũ không bị đổi, hệ thống vẫn chạy bình thường và sẽ thử lại khi khởi động lại dịch vụ. Hãy báo bộ phận IT (xem nhật ký máy chủ).';

const detailText = (value: unknown): string => (typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value));

function StatusChip({ status }: { status: ConversionStatus }) {
  const { label, icon: Icon, tone } = STATUS[status];
  return <Badge tone={tone} icon={<Icon />}>{label}</Badge>;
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
  const others = (conversions.data ?? []).filter((row) => row.name !== CATALOG_UNIFY_NAME && row.name !== TRAINING_CONVERSION_NAME);
  const done = others.some((row) => row.status === 'DONE');

  return (
    <Card as="section" aria-label="Chuyển đổi dữ liệu" className="mb-6">
      <CardHeader title="Chuyển đổi dữ liệu" />
      <CardBody className="pt-0">
      {conversions.isPending ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Đang tải">
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-full" />
        </div>
      ) : conversions.isError ? (
        <ErrorState title="Không tải được trạng thái chuyển đổi" error={conversions.error} onRetry={() => void conversions.refetch()} />
      ) : (
        <>
          <CatalogUnifySection row={conversions.data.find((row) => row.name === CATALOG_UNIFY_NAME)} />
          <TrainingConversionSection row={conversions.data.find((row) => row.name === TRAINING_CONVERSION_NAME)} />
          {others.length === 0 ? <p className="text-ink-600">Chưa có bản ghi chuyển đổi nào</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <caption className="sr-only">Chuyển đổi dữ liệu</caption>
                <thead className="text-xs uppercase tracking-wide text-ink-600">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold">Chuyển đổi</th>
                    <th scope="col" className="px-3 py-2 font-semibold">Trạng thái</th>
                    <th scope="col" className="px-3 py-2 font-semibold">Thời điểm</th>
                    <th scope="col" className="px-3 py-2 font-semibold">Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {others.map((row) => (
                    <ConversionRow key={row.name} row={row} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {done && pending.data ? (
        <p className="mt-3 flex flex-wrap items-center gap-2">
          Còn {pending.data} chuỗi chức vụ cũ chờ chuẩn hóa
          <Link to="/planning/pending" className="text-primary-700 hover:underline">
            Mở &quot;Chuẩn hóa chức vụ cũ&quot; →
          </Link>
        </p>
      ) : null}
      </CardBody>
    </Card>
  );
}
