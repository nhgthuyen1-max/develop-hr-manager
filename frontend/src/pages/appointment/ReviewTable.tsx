import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ReviewPerson } from '../../api/appointment';
import { EmptyState } from '../../components/ui/EmptyState';
import { Table, type TableColumn } from '../../components/ui/Table';
import { TermChip } from '../../components/ui/TermChip';
import { CriteriaIcons, CriterionCell, OverallChip } from './CriteriaCell';

export const CRITERIA_ORDER = ['PRO', 'POLITICAL', 'MGMT_CERT', 'EXPERIENCE'] as const;

/** Nhóm gập/mở (mở sẵn), `aria-expanded` trên nút tiêu đề. */
export function Disclosure({ title, note, defaultOpen = true, children }: { title: string; note?: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <section className="mb-4">
      <h3 className="mb-1">
        <button type="button" aria-expanded={open} className="inline-flex items-center gap-1 font-semibold" onClick={() => setOpen((value) => !value)}>
          <Icon className="h-4 w-4" aria-hidden="true" />
          {title}
        </button>
        {note && <span className="ml-2 text-sm font-normal text-ink-600">{note}</span>}
      </h3>
      {open && children}
    </section>
  );
}

const identityColumns: TableColumn<ReviewPerson>[] = [
  {
    key: 'code',
    header: 'Mã CBVC',
    nowrap: true,
    cell: (person) => (
      <Link className="font-mono text-primary-700 hover:underline" to={`/employees/code/${encodeURIComponent(person.staffCode)}`}>
        {person.staffCode}
      </Link>
    ),
  },
  {
    key: 'name',
    header: 'Họ tên',
    cell: (person) => (
      <span className="flex flex-wrap items-center gap-2">
        {person.fullName}
        {person.employeeStatus === 'LEFT' && <span className="rounded bg-canvas px-1.5 text-xs text-ink-600">Đã nghỉ việc</span>}
      </span>
    ),
  },
];

const planningColumn: TableColumn<ReviewPerson> = {
  key: 'planning',
  header: 'Quy hoạch',
  cell: (person) => (
    <ul className="flex flex-col gap-1 py-1">
      {person.entries.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-center gap-x-2 text-sm">
          <span>
            {entry.positionName} · {entry.departmentName} · {entry.termStartYear}–{entry.termEndYear}
            {entry.decisionNo ? ` · QĐ ${entry.decisionNo}` : ''}
          </span>
          <TermChip termEndYear={entry.termEndYear} />
        </li>
      ))}
    </ul>
  ),
};

const qualifiedColumns: TableColumn<ReviewPerson>[] = [
  ...identityColumns,
  { key: 'department', header: 'Khoa/phòng công tác', cell: (person) => person.departmentName },
  planningColumn,
  { key: 'criteria', header: 'Tiêu chí', cell: (person) => <CriteriaIcons criteria={person.criteria} /> },
];

const CRITERION_HEADERS: Record<(typeof CRITERIA_ORDER)[number], string> = {
  PRO: 'Trình độ chuyên môn',
  POLITICAL: 'Lý luận chính trị',
  MGMT_CERT: 'Chứng chỉ quản lý',
  EXPERIENCE: 'Kinh nghiệm cấp liền kề',
};

const notQualifiedColumns: TableColumn<ReviewPerson>[] = [
  ...identityColumns,
  planningColumn,
  { key: 'overall', header: 'Kết luận', cell: (person) => <OverallChip overall={person.overall} /> },
  ...CRITERIA_ORDER.map((key) => ({
    key,
    header: CRITERION_HEADERS[key],
    cell: (person: ReviewPerson) => {
      const criterion = person.criteria.find((candidate) => candidate.key === key);
      return criterion ? <CriterionCell criterion={criterion} /> : '—';
    },
  })),
];

/** Bảng người ở tab "Đạt tiêu chuẩn" (1 nhóm). */
export function QualifiedTable({ caption, people }: { caption: string; people: ReviewPerson[] }) {
  return <Table caption={caption} columns={qualifiedColumns} rows={people} rowKey={(person) => person.employeeId} empty={<EmptyState title="Không có nhân sự." />} />;
}

/** Bảng người ở tab "Chưa đạt tiêu chuẩn". */
export function NotQualifiedTable({ people, emptyText }: { people: ReviewPerson[]; emptyText: string }) {
  return (
    <Table
      caption="Chưa đạt tiêu chuẩn"
      columns={notQualifiedColumns}
      rows={people}
      rowKey={(person) => person.employeeId}
      empty={<EmptyState title={emptyText} />}
    />
  );
}
