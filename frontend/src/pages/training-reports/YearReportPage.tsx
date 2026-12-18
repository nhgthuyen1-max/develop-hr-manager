import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useBnv, useBoiDuong, useCheck, useChuyenMon, invalidateReports } from '../../api/trainingReports';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { panelId, tabId, Tabs, type TabItem } from '../../components/ui/Tabs';
import { TrainingFormDrawer } from '../training/TrainingFormDrawer';
import { BnvTab } from './BnvTab';
import { CheckTab } from './CheckTab';
import { ListsTab } from './ListsTab';
import { ReportNote, useReportYear, YearSelect } from './reportCommon';

const BREADCRUMB = [{ label: 'Đào tạo, bồi dưỡng' }, { label: 'Báo cáo năm' }];
const TAB_PREFIX = 'year-report';
const TABS = ['bnv', 'boi-duong', 'chuyen-mon', 'kiem-tra'] as const;
type TabKey = (typeof TABS)[number];

/** Trang `/training/reports`: biểu BNV 0208b, hai danh sách báo cáo và kiểm tra dữ liệu theo năm (UI-SPEC 26.3). */
export function YearReportPage() {
  const { year, setYear, invalidNotice, searchParams, patch } = useReportYear();
  const queryClient = useQueryClient();
  const requested = searchParams.get('tab');
  const tab: TabKey = TABS.find((key) => key === requested) ?? 'bnv';
  const [visited, setVisited] = useState<ReadonlySet<TabKey>>(new Set([tab]));
  const [courseId, setCourseId] = useState<number | null>(null);

  // Biểu BNV và kiểm tra tải ngay (badge và nhãn trạng thái phải nhất quán); hai danh sách tải lười.
  const bnv = useBnv(year);
  const check = useCheck(year);
  const boiDuong = useBoiDuong(year, visited.has('boi-duong'));
  const chuyenMon = useChuyenMon(year, visited.has('chuyen-mon'));
  const missing = check.data?.blocking.length ?? 0;

  const changeTab = (key: string) => {
    const next = key as TabKey;
    setVisited((current) => new Set([...current, next]));
    patch({ tab: next === 'bnv' ? undefined : next });
  };
  const items: TabItem[] = [
    { key: 'bnv', label: 'Biểu BNV 0208b' },
    { key: 'boi-duong', label: 'Danh sách bồi dưỡng' },
    { key: 'chuyen-mon', label: 'Danh sách đào tạo chuyên môn' },
    { key: 'kiem-tra', label: missing > 0 ? `Kiểm tra dữ liệu (${missing})` : 'Kiểm tra dữ liệu' },
  ];

  return (
    <>
      <PageHeader title="Báo cáo năm" breadcrumb={BREADCRUMB} description="Biểu số 0208b.N.CBCCVC và các danh sách báo cáo đào tạo, bồi dưỡng theo năm." />
      <div className="mb-4 flex flex-col gap-3">
        <YearSelect year={year} onChange={setYear} />
        {invalidNotice && <p role="status" className="text-sm text-ink-600">{invalidNotice}</p>}
        <ReportNote year={year} />
      </div>
      <Card as="section" aria-label="Báo cáo năm" className="mb-4 overflow-hidden">
        <Tabs items={items} value={tab} onChange={changeTab} label="Các phần của báo cáo năm" idPrefix={TAB_PREFIX} />
        <div role="tabpanel" id={panelId(TAB_PREFIX, tab)} aria-labelledby={tabId(TAB_PREFIX, tab)}>
          {tab === 'bnv' && <BnvTab year={year} query={bnv} onOpenCheck={() => changeTab('kiem-tra')} />}
          {tab === 'boi-duong' && <ListsTab kind="boi-duong" year={year} query={boiDuong} onOpenCourse={setCourseId} />}
          {tab === 'chuyen-mon' && <ListsTab kind="chuyen-mon" year={year} query={chuyenMon} onOpenCourse={setCourseId} />}
          {tab === 'kiem-tra' && <CheckTab year={year} query={check} onOpenCourse={setCourseId} onBackToBnv={() => changeTab('bnv')} />}
        </div>
      </Card>
      {courseId !== null && (
        <TrainingFormDrawer
          key={courseId}
          mode="edit"
          courseId={courseId}
          onClose={() => setCourseId(null)}
          onSaved={() => void invalidateReports(queryClient)}
          onDeleted={() => void invalidateReports(queryClient)}
        />
      )}
    </>
  );
}
