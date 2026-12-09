import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, CircleMinus, CircleX, Database, FileStack, ListTree, RefreshCw } from 'lucide-react';
import type { ConversionStatus, DataConversion } from '../../../api/planning';
import { Badge } from '../../../components/ui/Badge';
import { Callout } from '../../../components/ui/Callout';
import { KpiCard } from '../../../components/ui/KpiCard';
import { formatNumber } from '../../../utils/format';

export const CATALOG_UNIFY_NAME = 'CATALOG_UNIFY_V1';

interface RenamedCatalog {
  code: string;
  from: string;
  to: string;
}

const numberOf = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const renamedOf = (value: unknown): RenamedCatalog[] =>
  Array.isArray(value) ? value.filter((entry): entry is RenamedCatalog => typeof entry?.code === 'string' && typeof entry?.from === 'string' && typeof entry?.to === 'string') : [];

function StatusBadge({ status }: { status: ConversionStatus | null }) {
  if (status === 'DONE') return <Badge tone="success" icon={<CircleCheck />}>Đã chuyển</Badge>;
  if (status === 'NOT_NEEDED') return <Badge tone="neutral" icon={<CircleMinus />}>Không cần chuyển (cài mới)</Badge>;
  if (status === 'FAILED') return <Badge tone="danger" icon={<CircleX />}>Lỗi — xem hướng dẫn khôi phục</Badge>;
  if (status === 'SKIPPED') return <Badge tone="warn" icon={<CircleAlert />}>Đã bỏ qua</Badge>;
  return <Badge tone="neutral" icon={<CircleMinus />}>Chưa chạy</Badge>;
}

/** Trạng thái chuyển đổi danh mục `CATALOG_UNIFY_V1` (UI-SPEC 20.9): trạng thái, số liệu, giá trị mồ côi, danh mục bị đổi tên. Chỉ đọc. */
export function CatalogUnifySection({ row }: { row: DataConversion | undefined }) {
  const status = row?.status ?? null;
  const details = row?.details ?? {};
  const orphans = numberOf(details.orphanValues);
  const renamed = renamedOf(details.renamedCatalogs);
  return (
    <section aria-label="Chuyển đổi danh mục" className="mb-4 flex flex-col gap-3 border-b border-line pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Chuyển đổi danh mục <span className="font-mono text-xs font-normal text-ink-500">({CATALOG_UNIFY_NAME})</span></h3>
          <p className="text-sm text-ink-600">
            Danh mục riêng của chức năng đã gộp vào Danh mục.
            {status === 'DONE' && <> Xem: <Link to="/admin/catalogs" className="text-primary-700 hover:underline">Quản trị › Danh mục</Link></>}
          </p>
        </div>
        <StatusBadge status={status} />
      </div>
      {status === 'NOT_NEEDED' && <p className="text-sm text-ink-600">Cài mới: danh mục tạo thẳng ở hệ thống mới, không có gì để chuyển.</p>}
      {status === 'FAILED' && (
        <p role="alert" className="text-sm text-danger-700">
          Chuyển đổi danh mục chưa thành công; dữ liệu cũ được giữ nguyên. Hãy báo bộ phận IT và xem phần khôi phục trong tài liệu hướng dẫn quản trị (ADMIN-GUIDE).
        </p>
      )}
      {status === 'DONE' && (
        <>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Số liệu chuyển đổi danh mục">
            <li><KpiCard label="Danh mục" value={formatNumber(numberOf(details.catalogs))} icon={ListTree} tone="info" className="h-full !p-4" /></li>
            <li><KpiCard label="Biểu ghi" value={formatNumber(numberOf(details.items))} icon={Database} tone="info" className="h-full !p-4" /></li>
            <li><KpiCard label="Trường" value={formatNumber(numberOf(details.fields))} icon={FileStack} tone="info" className="h-full !p-4" /></li>
            <li><KpiCard label="Bản ghi đổi" value={formatNumber(numberOf(details.records))} icon={RefreshCw} tone="info" className="h-full !p-4" /></li>
          </ul>
          {orphans > 0 && (
            <Callout tone="warn">
              {formatNumber(orphans)} giá trị không rõ nguồn (mồ côi): giữ nguyên số cũ, hiển thị &quot;(không rõ)&quot;.
            </Callout>
          )}
          {renamed.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">Danh mục bị đổi tên do trùng ({renamed.length})</summary>
              <table className="mt-2 w-full text-left">
                <caption className="sr-only">Danh mục bị đổi tên do trùng</caption>
                <thead className="text-xs text-ink-600">
                  <tr>
                    <th scope="col" className="px-2 py-1 font-semibold">Tên cũ</th>
                    <th scope="col" className="px-2 py-1 font-semibold">Tên mới</th>
                    <th scope="col" className="px-2 py-1 font-semibold">Mã</th>
                    <th scope="col" className="px-2 py-1"><span className="sr-only">Mở</span></th>
                  </tr>
                </thead>
                <tbody>
                  {renamed.map((entry) => (
                    <tr key={entry.code} className="border-t border-line">
                      <td className="px-2 py-1">{entry.from}</td>
                      <td className="px-2 py-1">{entry.to}</td>
                      <td className="px-2 py-1 font-mono text-xs">{entry.code}</td>
                      <td className="px-2 py-1">
                        <Link to={`/admin/catalogs?c=${encodeURIComponent(entry.code)}`} aria-label={`Mở danh mục ${entry.to}`} className="text-primary-700 hover:underline">Mở</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </>
      )}
    </section>
  );
}
