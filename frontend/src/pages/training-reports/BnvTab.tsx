import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, CircleCheck, TriangleAlert } from 'lucide-react';
import { isApiError } from '../../api/client';
import { exportBnv, invalidateReports, REPORT_INCOMPLETE_CODE, type BalanceItem, type BnvReport } from '../../api/trainingReports';
import { useIsAdmin } from '../../auth/AuthProvider';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Checkbox } from '../../components/ui/Checkbox';
import { ErrorState, Skeleton } from '../../components/ui/EmptyState';
import { BnvTable, balanceRuleLabel } from './BnvTable';
import { CONFIG_PATH } from './CheckTab';
import { todayVN, useExporter } from './reportCommon';

const DRAFT_MESSAGE = 'Đây là bản nháp, chưa gửi Sở.';

interface BnvTabProps {
  year: number;
  query: { data?: BnvReport; isPending: boolean; isError: boolean; error: unknown; isFetching: boolean; refetch: () => unknown };
  onOpenCheck: () => void;
}

/** Lý do khóa "Xuất chính thức" (UI-SPEC 26.3.1a); `null` khi biểu đủ để xuất. */
export function lockReason(report: BnvReport, isAdmin: boolean): string | null {
  if (report.status === 'OK') return null;
  if (report.blockingCount > 0) {
    return `Chưa xuất chính thức được: còn ${report.blockingCount} lượt thiếu thông tin. Sửa ở tab "Kiểm tra dữ liệu", hoặc xuất bản nháp.`;
  }
  return `Chưa xuất chính thức được: ${report.configReasons.join('; ')}.${isAdmin ? '' : ' Hãy báo quản trị viên bổ sung cấu hình.'}`;
}

const isAllZero = (report: BnvReport): boolean => report.rows.every((row) => row.cells.every((cell) => cell === null || cell === 0));

/** Tab "Biểu BNV 0208b" (UI-SPEC 26.3.1): nhãn trạng thái, xuất chính thức/nháp, bảng 12 cột, đối chiếu cân đối. */
export function BnvTab({ year, query, onOpenCheck }: BnvTabProps) {
  const isAdmin = useIsAdmin();
  const queryClient = useQueryClient();
  const exporter = useExporter();
  const [conflict, setConflict] = useState<string | null>(null);
  const reasonRef = useRef<HTMLParagraphElement>(null);
  const report = query.data;
  const balanceByCode = useMemo(() => {
    const map = new Map<string, BalanceItem[]>();
    for (const item of report?.balance ?? []) map.set(item.code, [...(map.get(item.code) ?? []), item]);
    return map;
  }, [report]);

  if (query.isPending) {
    return (
      <div aria-busy="true" className="space-y-2 p-4">
        <span className="sr-only">Đang tải biểu…</span>
        <Skeleton className="h-16 w-full" />
        {Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="h-7 w-full" />)}
      </div>
    );
  }
  if (!report) return <div className="p-4"><ErrorState title="Không tải được biểu 0208b." error={query.error} onRetry={() => void query.refetch()} /></div>;

  const reason = lockReason(report, isAdmin);
  const complete = report.status === 'OK';
  const label = complete
    ? 'Đầy đủ — có thể xuất chính thức'
    : report.blockingCount > 0
      ? `Chưa đầy đủ — còn ${report.blockingCount} lượt thiếu thông tin`
      : 'Chưa đầy đủ — cấu hình báo cáo chưa đủ';

  const handleConflict = (cause: unknown): boolean => {
    if (isApiError(cause) && cause.status === 409 && cause.code === REPORT_INCOMPLETE_CODE) {
      setConflict(cause.message);
      void invalidateReports(queryClient);
      return true;
    }
    return false;
  };
  const exportOfficial = () => exporter.run('official', () => exportBnv(year, false), `bieu-0208b-dao-tao-boi-duong-${year}.xlsx`, { onError: handleConflict });
  const exportDraft = () => exporter.run('draft', () => exportBnv(year, true), `bieu-0208b-dao-tao-boi-duong-${year}-NHAP.xlsx`, { extraMessage: DRAFT_MESSAGE, onError: handleConflict });
  const clickLocked = () => reasonRef.current?.focus();

  return (
    <div className="flex flex-col gap-4 p-4">
      {conflict && <Callout tone="warn">{conflict}</Callout>}
      <section aria-label="Trạng thái biểu" className="rounded-md border border-line p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="flex items-center gap-2 font-medium">
            <Badge tone={complete ? 'success' : 'warn'} icon={complete ? <CircleCheck /> : <TriangleAlert />}>{complete ? 'Đầy đủ' : 'Chưa đầy đủ'}</Badge>
            {label}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {!complete && report.blockingCount > 0 && <Button variant="ghost" onClick={onOpenCheck}>Xem Kiểm tra dữ liệu</Button>}
            {!complete && (
              <Button loading={exporter.busy === 'draft'} loadingText="Đang xuất…" onClick={() => void exportDraft()}>Xuất bản nháp</Button>
            )}
            <Button
              variant="primary"
              aria-disabled={!complete || undefined}
              aria-describedby={reason ? 'bnv-lock-reason' : undefined}
              className={complete ? undefined : 'opacity-50'}
              loading={exporter.busy === 'official'}
              loadingText="Đang xuất…"
              onClick={() => (complete ? void exportOfficial() : clickLocked())}
            >
              Xuất chính thức
            </Button>
          </div>
        </div>
        {!complete && <p className="mt-1 text-sm text-ink-600">Biểu bên dưới đã có số của các lượt đủ dữ liệu; lượt thiếu có thể làm số chưa đúng.</p>}
        {reason && (
          <p id="bnv-lock-reason" ref={reasonRef} tabIndex={-1} role="status" className="mt-2 text-sm text-warn-800 focus:outline-none">
            {reason}
            {report.configIncomplete && report.blockingCount === 0 && isAdmin && (
              <> <Link to={CONFIG_PATH} className="underline">Mở Cấu hình báo cáo đào tạo</Link></>
            )}
          </p>
        )}
      </section>
      {report.configIncomplete && report.blockingCount > 0 && (
        <Callout tone="warn" title="Cấu hình báo cáo chưa đủ:">
          <ul className="ml-5 list-disc">{report.configReasons.map((item) => <li key={item}>{item}</li>)}</ul>
          {isAdmin && <Link to={CONFIG_PATH} className="mt-1 inline-block underline">Mở Cấu hình báo cáo đào tạo</Link>}
        </Callout>
      )}
      {complete && isAllZero(report) && (
        <Callout tone="info">
          Năm {year} chưa có lớp nào có ngày bắt đầu trong năm — biểu toàn số 0.{' '}
          <Link to="/training?course=new" className="underline">Thêm lớp</Link> · <Link to="/import" className="underline">Nhập từ Excel</Link>
        </Callout>
      )}

      <div>
        <p className="text-xs text-ink-600">Biểu số: 0208b.N.CBCCVC — Ban hành theo Thông tư số 18/2025/TT-BNV ngày 08/10/2025 của Bộ trưởng Bộ Nội vụ</p>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">SỐ LƯỢT VIÊN CHỨC ĐƯỢC ĐÀO TẠO, BỒI DƯỠNG NĂM {year}</h2>
          <p className="text-xs text-ink-600">Đơn vị tính: Số lượt; Kinh phí: Triệu đồng.</p>
        </div>
        <BnvTable year={year} columns={report.columns} rows={report.rows} balanceByCode={balanceByCode} dimmed={query.isFetching} />
        <p className="mt-2 text-xs text-ink-600">
          Thông tin nhân sự theo hồ sơ hiện tại tại ngày {todayVN()}; tuổi tính đến 31/12/{year}. Chỉ tính lượt của viên chức; người lao động không vào biểu này. ANQP đối tượng 1 luôn bằng 0 (chưa có loại hình tương ứng).
        </p>
      </div>
      <BalancePanel report={report} />
    </div>
  );
}

function BalancePanel({ report }: { report: BnvReport }) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const failed = report.balance.filter((item) => !item.ok);
  const items = showAll ? report.balance : failed;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section aria-label="Đối chiếu cân đối" className="rounded-md border border-line">
      <h3 className="text-sm">
        <button type="button" aria-expanded={open} aria-controls="bnv-balance" className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium" onClick={() => setOpen((value) => !value)}>
          <Chevron className="h-4 w-4" aria-hidden="true" />
          <span className="flex-1">Đối chiếu cân đối</span>
          {report.balanced ? <Badge tone="success" size="sm">Khớp ({report.balance.length} phép kiểm)</Badge> : <Badge tone="warn" size="sm">Lệch {failed.length}/{report.balance.length} phép kiểm</Badge>}
        </button>
      </h3>
      {open && (
        <div id="bnv-balance" className="border-t border-line p-3">
          <p className="mb-2 text-xs text-ink-600">Khi còn lượt thiếu dữ liệu, một số phép kiểm có thể báo lệch — hãy sửa dữ liệu thiếu trước.</p>
          <Checkbox label="Hiện cả phép khớp" checked={showAll} onChange={setShowAll} />
          {items.length === 0 ? (
            <p className="text-sm text-ink-600">Không có phép kiểm lệch.</p>
          ) : (
            <table className="mt-2 w-full text-sm">
              <caption className="sr-only">Các phép kiểm cân đối của biểu 0208b</caption>
              <thead className="text-left text-xs text-ink-600">
                <tr>{['Dòng', 'Phép kiểm', 'Phải bằng', 'Thực tế', 'Kết quả'].map((header) => <th key={header} scope="col" className="px-2 py-1 font-semibold">{header}</th>)}</tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={`${item.rule}-${item.code}`} className="border-t border-line">
                    <td className="px-2 py-1">{item.code} — {item.label}</td>
                    <td className="px-2 py-1">{balanceRuleLabel(item.rule)}</td>
                    <td className="px-2 py-1 tabular-nums">{item.expected}</td>
                    <td className="px-2 py-1 tabular-nums">{item.actual}</td>
                    <td className="px-2 py-1">{item.ok ? <Badge tone="success" size="sm">Khớp</Badge> : <Badge tone="warn" size="sm">Lệch</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
