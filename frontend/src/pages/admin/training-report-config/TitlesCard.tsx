import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import type { TitleConfig } from '../../../api/trainingReports';
import { Badge } from '../../../components/ui/Badge';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Checkbox } from '../../../components/ui/Checkbox';
import { inputClass, Input } from '../../../components/ui/Input';
import { Pagination } from '../../../components/ui/Pagination';
import { normalizeText } from '../../../utils/normalize';
import type { TitleDraft } from './configDraft';
import { JOB_GROUP_OPTIONS, MARKER_OPTIONS, RANK_OPTIONS } from './constants';

const PAGE_SIZE = 50;
const PAGINATE_FROM = 100;

interface Props {
  titles: TitleConfig[];
  values: Record<number, TitleDraft>;
  errors: Record<string, string>;
  /** Đổi để xóa lọc/tìm và chuyển tới trang có chức danh này (khi cần cuộn tới lỗi). */
  reveal: { titleId: number; nonce: number } | null;
  onChange: (titleId: number, change: Partial<TitleDraft>) => void;
}

const BLANK: TitleDraft = { rank: '', jobGroup: '', marker: '' };

/** Bảng 2: hạng, nhóm vị trí việc làm, đánh dấu bác sĩ/điều dưỡng của từng chức danh nghề nghiệp. */
export function TitlesCard({ titles, values, errors, reveal, onChange }: Props) {
  const [search, setSearch] = useState('');
  const [noRank, setNoRank] = useState(false);
  const [noJob, setNoJob] = useState(false);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = normalizeText(search.trim());
    return titles.filter((title) => {
      const value = values[title.titleId] ?? BLANK;
      return (needle === '' || normalizeText(title.name).includes(needle)) && (!noRank || value.rank === '') && (!noJob || value.jobGroup === '');
    });
  }, [titles, values, search, noRank, noJob]);
  const paged = filtered.length > PAGINATE_FROM;
  const rows = paged ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : filtered;

  // Cuộn tới lỗi: bỏ lọc/tìm rồi sang trang chứa chức danh có lỗi.
  useEffect(() => {
    if (!reveal) return;
    setSearch('');
    setNoRank(false);
    setNoJob(false);
    const index = titles.findIndex((title) => title.titleId === reveal.titleId);
    setPage(index < 0 ? 1 : Math.floor(index / PAGE_SIZE) + 1);
  }, [reveal, titles]);

  const select = (title: TitleConfig, field: keyof TitleDraft, label: string, options: { value: string; label: string }[]) => {
    const error = errors[`title:${title.titleId}:${field}`];
    const value = (values[title.titleId] ?? BLANK)[field];
    const missing = field !== 'marker' && value === '';
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <select
            aria-label={`${label} của ${title.name}`}
            aria-invalid={error ? true : undefined}
            value={value}
            className={inputClass(error, 'select-arrow appearance-none pr-9')}
            onChange={(event) => onChange(title.titleId, { [field]: event.target.value } as Partial<TitleDraft>)}
          >
            {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          {missing && <TriangleAlert className="h-4 w-4 shrink-0 text-warn-800" aria-hidden="true" />}
        </div>
        {missing && <Badge tone="warn" size="sm" className="self-start">Chưa có</Badge>}
        {error && <p role="alert" className="text-sm text-danger-700">{error}</p>}
      </div>
    );
  };

  return (
    <section aria-labelledby="chuc-danh" className="scroll-mt-20">
      <Card>
        <CardHeader id="chuc-danh" title="2. Chức danh nghề nghiệp" divider />
        <CardBody className="flex flex-col gap-3">
          {titles.length === 0 ? (
            <p className="text-ink-600">Danh mục chưa có mục nào. Thêm ở <Link to="/admin/lookups" className="text-primary-700 underline">Quản trị › Danh mục</Link>.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-56 flex-1 basis-56">
                  <Input label="Tìm chức danh" type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
                </div>
                <Checkbox label="Chỉ chưa có hạng" checked={noRank} onChange={(value) => { setNoRank(value); setPage(1); }} />
                <Checkbox label="Chỉ chưa có nhóm vị trí" checked={noJob} onChange={(value) => { setNoJob(value); setPage(1); }} />
                <p className="pb-2 text-sm text-ink-600" aria-live="polite">Hiện {filtered.length}/{titles.length} chức danh</p>
              </div>
              <div role="region" tabIndex={0} aria-label="Bảng chức danh nghề nghiệp" className="max-h-[520px] overflow-auto">
                <table className="w-full min-w-[820px] text-sm">
                  <caption className="sr-only">Hạng, nhóm vị trí việc làm và đánh dấu của từng chức danh nghề nghiệp</caption>
                  <thead className="sticky top-0 z-10 bg-surface-muted text-left text-xs text-ink-600">
                    <tr>{['Chức danh nghề nghiệp', 'Hạng', 'Nhóm vị trí việc làm', 'Đánh dấu'].map((header) => <th key={header} scope="col" className="px-2 py-2 font-semibold">{header}</th>)}</tr>
                  </thead>
                  <tbody>
                    {rows.map((title) => (
                      <tr key={title.titleId} id={`title-${title.titleId}`} className="border-t border-line align-top">
                        <th scope="row" className="px-2 py-2 text-left font-medium">{title.name}</th>
                        <td className="px-2 py-2">{select(title, 'rank', 'Hạng', RANK_OPTIONS)}</td>
                        <td className="px-2 py-2">{select(title, 'jobGroup', 'Nhóm vị trí việc làm', JOB_GROUP_OPTIONS)}</td>
                        <td className="px-2 py-2">{select(title, 'marker', 'Đánh dấu', MARKER_OPTIONS)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filtered.length === 0 && <p className="text-ink-600">Không có chức danh phù hợp với điều kiện lọc.</p>}
              {paged && <Pagination page={page} pageSize={PAGE_SIZE} total={filtered.length} pageSizes={[PAGE_SIZE]} onChange={(nextPage) => setPage(nextPage)} />}
            </>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
