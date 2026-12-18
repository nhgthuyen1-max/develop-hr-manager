import { TriangleAlert } from 'lucide-react';
import type { BalanceItem, BnvRow } from '../../api/trainingReports';
import { cn } from '../../utils/cn';

const COST_FORMAT = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const COUNT_FORMAT = new Intl.NumberFormat('vi-VN');

/** Dòng kinh phí (triệu đồng): `1.245,500`; dòng đếm: số nguyên; tiêu đề nhóm (`null`): để trống. */
export function formatBnvCell(row: BnvRow, value: number | null): string {
  if (value === null) return '';
  return row.isCost ? COST_FORMAT.format(value) : COUNT_FORMAT.format(value);
}

const RULE_LABEL: Record<BalanceItem['rule'], string> = {
  LEADERSHIP_RANKS: 'Tổng số = Lãnh đạo, quản lý + Σ Hạng I–V',
  AGE_GROUPS: 'Tổng số = Σ nhóm tuổi',
  PARENT_CHILDREN: 'Dòng cha = Σ dòng con',
};
export const balanceRuleLabel = (rule: BalanceItem['rule']): string => RULE_LABEL[rule];

interface BnvTableProps {
  year: number;
  /** 12 cột số (C…15) theo thứ tự của API. */
  columns: { code: string; label: string }[];
  rows: BnvRow[];
  /** Phép kiểm cân đối theo mã số dòng; dòng có phép lệch hiện cảnh báo. */
  balanceByCode: ReadonlyMap<string, BalanceItem[]>;
  dimmed?: boolean;
}

const th = 'border border-line bg-surface-muted px-2 py-1 text-center text-xs font-semibold';
const codeTh = 'border border-line bg-surface-muted px-2 py-0.5 text-center text-xs font-normal text-ink-600';
const LEADER_INDEX = 1;
const RANK_FROM = 2;
const RANK_COUNT = 5;
const AGE_FROM = 7;

/**
 * Biểu 0208b (UI-SPEC 26.3.1c): bảng thật, đầu 3 tầng, cột "Nội dung" dính trái, cuộn ngang trong vùng có nhãn.
 * Nhãn dòng chép nguyên văn từ API; số 0 hiện "0"; dòng tiêu đề nhóm để trống.
 */
export function BnvTable({ year, columns, rows, balanceByCode, dimmed = false }: BnvTableProps) {
  const rankColumns = columns.slice(RANK_FROM, RANK_FROM + RANK_COUNT);
  const ageColumns = columns.slice(AGE_FROM);
  const stickyFirst = 'sticky left-0 z-10 w-[300px] min-w-[300px] border-r-2 border-line-strong';
  return (
    <div role="region" tabIndex={0} aria-label="Biểu 0208b" aria-busy={dimmed || undefined} className={cn('max-h-[70vh] overflow-auto', dimmed && 'opacity-60')}>
      <table className="w-max min-w-full border-collapse text-sm">
        <caption className="sr-only">Biểu 0208b số lượt viên chức được đào tạo, bồi dưỡng năm {year}</caption>
        <thead className="sticky top-0 z-20">
          <tr>
            <th scope="col" rowSpan={3} className={cn(th, stickyFirst, 'z-30')}>Nội dung</th>
            <th scope="col" rowSpan={3} className={cn(th, 'w-14 min-w-14')}>Mã số</th>
            <th scope="col" rowSpan={3} className={cn(th, 'w-[72px] min-w-[72px]')}>{columns[0]?.label ?? 'Tổng số'}</th>
            <th scope="colgroup" colSpan={columns.length - 1} className={th}>Trong đó</th>
          </tr>
          <tr>
            <th scope="col" rowSpan={2} className={cn(th, 'w-[104px] min-w-[104px]')}>{columns[LEADER_INDEX]?.label}</th>
            <th scope="colgroup" colSpan={rankColumns.length} className={th}>Viên chức không giữ vị trí việc làm lãnh đạo, quản lý</th>
            <th scope="colgroup" colSpan={ageColumns.length} className={th}>Chia theo nhóm tuổi</th>
          </tr>
          <tr>
            {[...rankColumns, ...ageColumns].map((column) => (
              <th key={column.code} scope="col" className={cn(th, 'w-[72px] min-w-[72px]')}>{column.label}</th>
            ))}
          </tr>
          <tr aria-hidden="true">
            <td className={cn(codeTh, stickyFirst, 'z-30')}>A</td>
            <td className={codeTh}>B</td>
            {columns.map((column) => <td key={column.code} className={codeTh}>{column.code}</td>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isGroupTitle = row.cells.every((cell) => cell === null);
            const isParent = !isGroupTitle && /^(Tổng số|[IVX]+\.)/.test(row.label.trim());
            const off = balanceByCode.get(row.code)?.filter((item) => !item.ok) ?? [];
            return (
              <tr key={row.code} className={cn(isGroupTitle && 'bg-surface-muted')}>
                <th
                  scope="row"
                  className={cn('border border-line px-2 py-1 text-left font-normal whitespace-pre-line', stickyFirst, isGroupTitle ? 'bg-surface-muted' : 'bg-surface')}
                  style={{ paddingLeft: 8 + row.indent * 16 }}
                >
                  <span className={cn((isGroupTitle || isParent || row.indent === 0) && 'font-semibold')}>{row.label}</span>
                </th>
                <td className="border border-line px-2 py-1 text-center tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    {row.code}
                    {off.length > 0 && (
                      <TriangleAlert
                        className="h-3.5 w-3.5 text-warn-800"
                        role="img"
                        aria-label="Dòng này lệch phép kiểm cân đối"
                      >
                        <title>{off.map((item) => `${balanceRuleLabel(item.rule)} (cần ${item.expected}, thực tế ${item.actual})`).join('; ')}</title>
                      </TriangleAlert>
                    )}
                  </span>
                </td>
                {row.cells.map((cell, index) => (
                  <td
                    key={columns[index]?.code ?? index}
                    className={cn('border border-line px-2 py-1 text-right tabular-nums', cell === 0 ? 'text-ink-600' : 'text-ink-900')}
                  >
                    {formatBnvCell(row, cell)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
