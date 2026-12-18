import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import type { PreviewRow, PreviewStatus, RowIssue } from '../../api/imports';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Card } from '../../components/ui/Card';
import { cn } from '../../utils/cn';

/** Hậu tố backend gắn vào trình độ do hệ thống đoán từ tên lớp. */
export const SUGGESTED_SUFFIX = ' (suy từ tên lớp)';
const SEPARATOR = ' — ';
const WARNINGS_COLLAPSED = 5;
const NEED_CONFIRM = /^(\d+) lớp cần xác nhận hoàn thành/;

const RESULT: Record<PreviewStatus, { label: string; tone: BadgeTone }> = {
  OK: { label: 'Sẽ thêm', tone: 'success' },
  CREATE: { label: 'Sẽ thêm', tone: 'success' },
  DUPLICATE: { label: 'Bỏ qua — trùng', tone: 'warn' },
  ERROR: { label: 'Lỗi', tone: 'danger' },
  UPDATE: { label: 'Cập nhật', tone: 'info' },
  UNCHANGED: { label: 'Không đổi', tone: 'neutral' },
};

type RowFilter = 'ALL' | 'ERROR' | 'DUPLICATE' | 'OK';
const FILTERS: Array<{ value: RowFilter; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'ERROR', label: 'Lỗi' },
  { value: 'DUPLICATE', label: 'Bỏ qua' },
  { value: 'OK', label: 'Sẽ thêm' },
];

/** Số lớp cần xác nhận hoàn thành, đọc từ dòng cảnh báo tổng hợp của máy chủ; 0 nếu không có. */
export function needConfirmCount(warnings: string[]): number {
  for (const warning of warnings) {
    const match = NEED_CONFIRM.exec(warning);
    if (match) return Number(match[1]);
  }
  return 0;
}

/** Trình độ "Thạc sĩ (suy từ tên lớp)" → tên và cờ suy đoán. */
export function splitDegree(value: string | null | undefined): { name: string; suggested: boolean } | null {
  if (!value) return null;
  return value.endsWith(SUGGESTED_SUFFIX) ? { name: value.slice(0, -SUGGESTED_SUFFIX.length), suggested: true } : { name: value, suggested: false };
}

/** "NV010 — Nguyễn Văn A — 05/03/1980" → mã đứng đầu. */
const codeOf = (matched: string): string => matched.split(SEPARATOR)[0];

function MatchedCell({ values, failed }: { values: PreviewRow['values']; failed: boolean }) {
  const matched = values.matched;
  if (!matched) return failed ? <span className="text-danger-700">Chưa khớp được</span> : <span>—</span>;
  const code = codeOf(matched);
  const rest = matched.slice(code.length);
  return (
    <span className="flex flex-col gap-0.5">
      <span>
        <a href={`/employees/code/${encodeURIComponent(code)}`} target="_blank" rel="noopener" aria-label={`Mở hồ sơ ${code} (mở tab mới)`} className="inline-flex items-center gap-1 font-mono text-primary-700 hover:underline">
          {code}<ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
        {rest}
      </span>
      <Badge size="sm">{values.staffCode ? 'theo Mã CBVC' : 'theo họ tên'}</Badge>
    </span>
  );
}

/** Họ tên trong tệp: máy chủ chưa gửi `fullName` ở xem trước, nên chỉ hiện được khi có lỗi ở ô này (lấy từ danh sách lỗi). */
function fileNameOf(row: PreviewRow, issues: RowIssue[]): string {
  return row.values.fullName ?? issues.find((issue) => issue.row === row.row && issue.key === 'fullName')?.value ?? '—';
}

interface PreviewProps {
  rows: PreviewRow[];
  errors: RowIssue[];
  totalRows: number;
}

/** Bảng xem trước nhập tệp NHAP TT (UI-SPEC 26.6): cột "Khớp với", nhãn "suy từ tên lớp", lý do theo dòng. */
export function NhapTtPreviewTable({ rows, errors, totalRows }: PreviewProps) {
  const [filter, setFilter] = useState<RowFilter>('ALL');
  if (rows.length === 0) return null;
  const shown = filter === 'ALL' ? rows : rows.filter((row) => row.status === filter);
  const headers = ['Dòng', 'Họ và tên trong tệp', 'Khớp với', 'Tên lớp', 'Loại hình', 'Ngày bắt đầu', 'Ngày kết thúc', 'Phạm vi', 'Trình độ', 'Kết quả', 'Lý do / ghi chú'];
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 p-2">
        <p className="font-medium text-ink-600">Xem trước nhập tệp NHAP TT</p>
        <div role="group" aria-label="Lọc dòng xem trước" className="flex gap-1">
          {FILTERS.map((item) => (
            <Button key={item.value} size="sm" aria-pressed={filter === item.value} variant={filter === item.value ? 'primary' : 'secondary'} onClick={() => setFilter(item.value)}>{item.label}</Button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <caption className="sr-only">Xem trước nhập tệp NHAP TT</caption>
          <thead className="bg-surface-muted text-xs font-semibold text-ink-600">
            <tr>{headers.map((header, index) => <th key={header} scope="col" className={cn('px-2 py-1', index === 2 && 'min-w-[260px]')}>{header}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const degree = splitDegree(row.values.degree);
              const result = RESULT[row.status];
              return (
                <tr key={row.row} className="border-t border-line align-top">
                  <td className="px-2 py-1">{row.row}</td>
                  <td className="px-2 py-1">{fileNameOf(row, errors)}</td>
                  <td className="px-2 py-1"><MatchedCell values={row.values} failed={row.status === 'ERROR'} /></td>
                  <td className="px-2 py-1">{row.values.className ?? '—'}</td>
                  <td className="px-2 py-1">{row.values.typeName ?? '—'}</td>
                  <td className="whitespace-nowrap px-2 py-1">{row.values.startDate ?? '—'}</td>
                  <td className="whitespace-nowrap px-2 py-1">{row.values.endDate ?? '—'}</td>
                  <td className="px-2 py-1">{row.values.scope ?? (row.status === 'ERROR' ? '—' : <Badge tone="warn" size="sm">Chưa có phạm vi</Badge>)}</td>
                  <td className="px-2 py-1">
                    {degree ? (
                      <span className="flex flex-wrap items-center gap-1">
                        {degree.name}
                        {degree.suggested && <Badge tone="info" size="sm" title="Hệ thống đoán từ tên lớp, có thể sai. Kiểm tra lại ở form lớp sau khi nhập.">suy từ tên lớp</Badge>}
                      </span>
                    ) : '—'}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1"><Badge tone={result.tone}>{result.label}</Badge></td>
                  <td className="px-2 py-1">
                    {row.errors.length === 0 ? '—' : <ul>{row.errors.map((message) => <li key={message}>{message}</li>)}</ul>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && <p className="px-2 py-2 text-sm text-ink-600">Không có dòng nào thuộc nhóm này trong phần xem trước.</p>}
      {totalRows > rows.length && <p className="px-2 py-1 text-sm text-ink-600">Chỉ hiện {rows.length} dòng đầu.</p>}
    </Card>
  );
}

/** Cảnh báo của bước kiểm tra: mỗi cảnh báo một dòng, gập khi nhiều hơn 5 ("Hiện 5/12 cảnh báo"). */
export function WarningsBlock({ warnings }: { warnings: string[] }) {
  const [all, setAll] = useState(false);
  if (warnings.length === 0) return null;
  const shown = all ? warnings : warnings.slice(0, WARNINGS_COLLAPSED);
  return (
    <div className="flex flex-col gap-2">
      {shown.map((warning) => <Callout key={warning} tone="warn">{warning}</Callout>)}
      {warnings.length > WARNINGS_COLLAPSED && (
        <p className="flex items-center gap-2 text-sm text-ink-600">
          Hiện {shown.length}/{warnings.length} cảnh báo
          {!all && <Button size="sm" onClick={() => setAll(true)}>Xem thêm</Button>}
        </p>
      )}
    </div>
  );
}

interface SuccessExtraProps {
  needConfirm: number;
  backupId: string;
}

/** Phần bổ sung của kết quả NHAP TT: lớp cần xác nhận, cách quay lại (không có nút hoàn tác — chỉ khôi phục sao lưu). */
export function NhapTtSuccessExtra({ needConfirm, backupId }: SuccessExtraProps) {
  return (
    <>
      {needConfirm > 0 && (
        <p className="font-medium">
          {needConfirm} lớp cần xác nhận hoàn thành. <Link to="/training?completed=false" className="text-primary-700 underline">Xem các lớp chưa hoàn thành</Link>
        </p>
      )}
      <p className="text-sm text-ink-600">Cần quay lại trạng thái trước khi nhập? Nhờ quản trị viên khôi phục bản sao lưu {backupId} bằng restore.cmd.</p>
    </>
  );
}
