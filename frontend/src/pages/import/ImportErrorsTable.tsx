import { useMemo, useState } from 'react';
import type { RowIssue } from '../../api/imports';
import { EmptyState } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Table, type TableColumn } from '../../components/ui/Table';

const ALL = '';
const VALUE_MAX_CHARS = 40;

const truncate = (value: string): string => (value.length > VALUE_MAX_CHARS ? `${value.slice(0, VALUE_MAX_CHARS)}…` : value);

/** Bảng lỗi theo dòng: phân trang và lọc theo cột ngay trên dữ liệu đã có. Giá trị ô luôn hiện dạng chữ (React tự escape). */
export function ImportErrorsTable({ errors }: { errors: RowIssue[] }) {
  const [column, setColumn] = useState(ALL);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const columnOptions = useMemo(() => {
    const labels = [...new Set(errors.map((issue) => issue.label || issue.column))];
    return [{ value: ALL, label: 'Tất cả' }, ...labels.map((label) => ({ value: label, label }))];
  }, [errors]);
  const filtered = column === ALL ? errors : errors.filter((issue) => (issue.label || issue.column) === column);
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize);

  const columns: TableColumn<RowIssue>[] = [
    { key: 'row', header: 'Dòng', align: 'right', cell: (issue) => issue.row },
    { key: 'column', header: 'Cột', cell: (issue) => (issue.key ? `${issue.label} (${issue.key})` : issue.label || issue.column) },
    { key: 'value', header: 'Giá trị', cell: (issue) => <span title={issue.value ?? undefined}>{issue.value === null || issue.value === '' ? '—' : truncate(issue.value)}</span> },
    { key: 'message', header: 'Lỗi', cell: (issue) => issue.message },
  ];

  return (
    <div className="flex flex-col gap-2">
      <Select label="Lọc cột" value={column} options={columnOptions} wrapperClassName="max-w-xs" onChange={(value) => { setColumn(value); setPage(1); }} />
      <Table
        caption="Lỗi theo dòng"
        columns={columns}
        rows={rows}
        rowKey={(issue) => `${issue.row}:${issue.key}:${issue.column}:${issue.message}`}
        empty={<EmptyState title="Không có lỗi ở cột này" />}
      />
      {filtered.length > 0 && <Pagination page={page} pageSize={pageSize} total={filtered.length} onChange={(nextPage, nextSize) => { setPage(nextPage); setPageSize(nextSize); }} />}
    </div>
  );
}
