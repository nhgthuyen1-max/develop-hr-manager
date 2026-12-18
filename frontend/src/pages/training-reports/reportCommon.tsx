import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { saveBlob, type DownloadedFile } from '../../api/download';
import { REPORT_YEAR_MAX, REPORT_YEAR_MIN } from '../../api/trainingReports';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/Toast';

/** Năm hiện tại theo giờ Việt Nam. */
export function currentYearVN(now: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric' }).format(now));
}

/** Hôm nay theo giờ Việt Nam, dạng `dd/MM/yyyy`. */
export function todayVN(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(now);
}

export const reportYearValid = (value: number): boolean => Number.isInteger(value) && value >= REPORT_YEAR_MIN && value <= REPORT_YEAR_MAX;

export interface ReportYear {
  year: number;
  /** Có thông báo "Năm không hợp lệ…" khi URL mang năm sai. */
  invalidNotice: string | null;
  setYear: (year: number) => void;
  searchParams: URLSearchParams;
  /** Đổi tham số URL (giá trị rỗng/`undefined` = bỏ), thay thế lịch sử. */
  patch: (patch: Record<string, string | undefined>) => void;
}

/** Năm báo cáo lấy từ `?year=`: sai hoặc thiếu → năm hiện tại (UI-SPEC 26.1). */
export function useReportYear(): ReportYear {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get('year');
  const parsed = raw !== null && /^\d{4}$/.test(raw) ? Number(raw) : NaN;
  const valid = reportYearValid(parsed);
  const year = valid ? parsed : currentYearVN();
  const patch = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };
  return {
    year,
    invalidNotice: raw !== null && !valid ? `Năm không hợp lệ, đã chuyển về năm ${year}.` : null,
    setYear: (next) => patch({ year: String(next) }),
    searchParams,
    patch,
  };
}

const yearChoices = (selected: number) => {
  const top = currentYearVN() + 1;
  const years = Array.from({ length: top - REPORT_YEAR_MIN + 1 }, (_, i) => top - i);
  if (!years.includes(selected)) years.unshift(selected);
  return years.map((value) => ({ value: String(value), label: String(value) }));
};

/** Ô "Năm báo cáo": từ (năm hiện tại + 1) giảm dần tới 2000. */
export function YearSelect({ year, onChange, error }: { year: number; onChange: (year: number) => void; error?: string }) {
  return <Select label="Năm báo cáo" wrapperClassName="w-40" options={yearChoices(year)} value={String(year)} error={error} onChange={(value) => onChange(Number(value))} />;
}

/** Chú thích GA8: thông tin nhân sự lấy theo hồ sơ hiện tại. */
export function ReportNote({ year }: { year: number }) {
  return (
    <Callout tone="info" className="p-3 text-sm">
      Thông tin nhân sự lấy theo hồ sơ hiện tại tại ngày {todayVN()}; tuổi tính đến 31/12/{year}. Số liệu năm cũ có thể thay đổi khi hồ sơ nhân sự đổi — nên lưu lại tệp đã gửi Sở.
    </Callout>
  );
}

export const EXPORT_FAILED = 'Không xuất được tệp. Hãy thử lại.';

export interface ExportOptions {
  /** Câu thêm sau "Đã tải tệp …" (vd bản nháp). */
  extraMessage?: string;
  /** Xử lý lỗi riêng; trả `true` nếu đã xử lý (không hiện toast lỗi chung). */
  onError?: (cause: unknown) => boolean;
}

/** Tải tệp xuất: trạng thái đang xuất, lưu blob, toast thành công/lỗi. */
export function useExporter() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, task: () => Promise<DownloadedFile>, fallbackName: string, options: ExportOptions = {}): Promise<void> => {
    setBusy(key);
    try {
      const { blob, fileName } = await task();
      const name = fileName ?? fallbackName;
      saveBlob(blob, name);
      toast.success(`Đã tải tệp ${name}${options.extraMessage ? `. ${options.extraMessage}` : ''}`);
    } catch (cause) {
      if (!options.onError?.(cause)) toast.error(EXPORT_FAILED);
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

/** Nút "Xuất Excel" dùng chung của các trang/tab báo cáo. */
export function ExportExcelButton({ busy, disabled, onClick, label = 'Xuất Excel' }: { busy: boolean; disabled?: boolean; onClick: () => void; label?: string }) {
  return (
    <Button icon={<Download className="h-4 w-4" aria-hidden="true" />} loading={busy} loadingText="Đang xuất…" disabled={disabled} onClick={onClick}>
      {label}
    </Button>
  );
}
