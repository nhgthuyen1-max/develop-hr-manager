import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, CircleMinus, CircleX, GraduationCap } from 'lucide-react';
import type { ConversionStatus, DataConversion } from '../../../api/planning';
import { Badge } from '../../../components/ui/Badge';
import { Callout } from '../../../components/ui/Callout';
import { KpiCard } from '../../../components/ui/KpiCard';
import { formatNumber } from '../../../utils/format';

export const TRAINING_CONVERSION_NAME = 'TRAINING_FROM_RECORDS_V1';

const TYPE_NAME: Record<string, string> = {
  CHUYEN_MON: 'Đào tạo chuyên môn',
  LY_LUAN_CHINH_TRI: 'Lý luận chính trị',
  CHUNG_CHI_QUAN_LY: 'Chứng chỉ quản lý',
};

interface TypeStat {
  typeCode: string;
  courses: number;
  softDeletedRecords: number;
  emptyLevel: number;
}

interface Skipped {
  typeCode: string;
  reason: string;
}

const numberOf = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const typesOf = (value: unknown): TypeStat[] =>
  Array.isArray(value)
    ? value.filter((entry) => typeof entry?.typeCode === 'string').map((entry) => ({ typeCode: entry.typeCode, courses: numberOf(entry.courses), softDeletedRecords: numberOf(entry.softDeletedRecords), emptyLevel: numberOf(entry.emptyLevel) }))
    : [];
const skippedOf = (value: unknown): Skipped[] =>
  Array.isArray(value) ? value.filter((entry) => typeof entry?.typeCode === 'string').map((entry) => ({ typeCode: entry.typeCode, reason: typeof entry.reason === 'string' ? entry.reason : '' })) : [];
const nameOf = (typeCode: string): string => TYPE_NAME[typeCode] ?? typeCode;

function StatusBadge({ status }: { status: ConversionStatus | null }) {
  if (status === 'DONE') return <Badge tone="success" icon={<CircleCheck />}>Đã chuyển</Badge>;
  if (status === 'NOT_NEEDED') return <Badge tone="neutral" icon={<CircleMinus />}>Không cần chuyển</Badge>;
  if (status === 'FAILED') return <Badge tone="danger" icon={<CircleX />}>Lỗi — xem hướng dẫn khôi phục</Badge>;
  if (status === 'SKIPPED') return <Badge tone="warn" icon={<CircleAlert />}>Đã bỏ qua</Badge>;
  return <Badge tone="neutral" icon={<CircleMinus />}>Chưa chạy</Badge>;
}

/** Trạng thái chuyển đổi `TRAINING_FROM_RECORDS_V1` (UI-SPEC 23.3): trạng thái, số lớp đã tạo theo loại hình, loại bị bỏ qua. Chỉ đọc. */
export function TrainingConversionSection({ row }: { row: DataConversion | undefined }) {
  const status = row?.status ?? null;
  const details = row?.details ?? {};
  const types = typesOf(details.types);
  const skipped = skippedOf(details.skipped);
  const reason = typeof details.reason === 'string' ? details.reason : '';
  return (
    <section aria-label="Chuyển đổi bằng cấp sang đào tạo" className="mb-4 flex flex-col gap-3 border-b border-line pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">
            Chuyển dữ liệu bằng cấp sang Đào tạo, bồi dưỡng <span className="font-mono text-xs font-normal text-ink-500">({TRAINING_CONVERSION_NAME})</span>
          </h3>
          <p className="text-sm text-ink-600">Mỗi bản ghi cũ của 3 chức năng bằng cấp đã có một lớp đào tạo tương ứng. Dữ liệu bản ghi không đổi.</p>
        </div>
        <StatusBadge status={status} />
      </div>
      {status === 'NOT_NEEDED' && reason && <p className="text-sm text-ink-600">{reason}</p>}
      {status === 'FAILED' && (
        <p role="alert" className="text-sm text-danger-700">Chuyển đổi chưa thành công; dữ liệu cũ được giữ nguyên. Hãy báo bộ phận IT và xem phần khôi phục trong ADMIN-GUIDE.</p>
      )}
      {status === 'DONE' && (
        <>
          <ul className="grid max-w-xs grid-cols-1 gap-3" aria-label="Số liệu chuyển đổi đào tạo">
            <li><KpiCard label="Lớp đã tạo" value={formatNumber(numberOf(details.courses))} icon={GraduationCap} tone="success" className="!p-4" /></li>
          </ul>
          {types.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Lớp đã tạo theo loại hình</caption>
                <thead className="text-xs uppercase tracking-wide text-ink-600">
                  <tr>
                    <th scope="col" className="px-3 py-1 font-semibold">Loại hình</th>
                    <th scope="col" className="px-3 py-1 text-right font-semibold">Lớp đã tạo</th>
                    <th scope="col" className="px-3 py-1 text-right font-semibold">Bản ghi đã xóa mềm</th>
                    <th scope="col" className="px-3 py-1 text-right font-semibold">Bản ghi trống mức</th>
                  </tr>
                </thead>
                <tbody>
                  {types.map((type) => (
                    <tr key={type.typeCode} className="border-t border-line">
                      <th scope="row" className="px-3 py-1 font-normal">{nameOf(type.typeCode)}</th>
                      <td className="px-3 py-1 text-right tabular-nums">{formatNumber(type.courses)}</td>
                      <td className="px-3 py-1 text-right tabular-nums">{formatNumber(type.softDeletedRecords)}</td>
                      <td className="px-3 py-1 text-right tabular-nums">{formatNumber(type.emptyLevel)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {skipped.length > 0 && (
        <Callout tone="warn">Bỏ qua {skipped.length} loại hình: {skipped.map((entry) => `${nameOf(entry.typeCode)} — ${entry.reason}`).join('; ')}</Callout>
      )}
      {row && (
        <p className="text-sm">
          Xem: <Link to="/admin/training-links" className="text-primary-700 hover:underline">Quản trị › Liên kết đào tạo</Link>
        </p>
      )}
    </section>
  );
}
