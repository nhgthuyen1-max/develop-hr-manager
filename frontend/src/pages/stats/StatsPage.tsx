import { useMemo, useState } from 'react';
import { useFunctions, type FunctionDefinition, type FunctionField } from '../../api/functions';
import { toOptions, useUnits } from '../../api/lookups';
import { useFunctionFieldStats, useSummary } from '../../api/stats';
import { PageHeader } from '../../components/layout/PageHeader';
import { Combobox } from '../../components/ui/Combobox';
import { Select } from '../../components/ui/Select';
import { formatNumber } from '../../utils/format';
import { StatCard } from './StatCard';

const isFilterableCatalog = (field: FunctionField): boolean => (field.type === 'catalog' || field.type === 'lookup') && field.filterable;

/** Thẻ "Thống kê theo trường của chức năng": chọn chức năng → trường danh mục cho phép lọc. */
function FunctionFieldCard({ unitId }: { unitId: number | null }) {
  const functions = useFunctions();
  const candidates = useMemo<FunctionDefinition[]>(() => (functions.data ?? []).filter((fn) => fn.fields.some(isFilterableCatalog)), [functions.data]);
  const [functionId, setFunctionId] = useState<number | null>(null);
  const [fieldId, setFieldId] = useState<number | null>(null);
  const chosen = candidates.find((fn) => fn.id === functionId) ?? candidates[0] ?? null;
  const fields = chosen?.fields.filter(isFilterableCatalog) ?? [];
  const activeField = fields.find((field) => field.id === fieldId) ?? fields[0] ?? null;
  const stats = useFunctionFieldStats(activeField?.id ?? null, unitId);

  const title = 'Thống kê theo trường của chức năng';
  if (functions.isSuccess && candidates.length === 0) {
    return <StatCard title={title} rows={[]} total={0} emptyText="Chưa có trường danh mục nào cho phép lọc" />;
  }
  const controls = (
    <div className="flex flex-wrap gap-3">
      <Select label="Chức năng" value={String(chosen?.id ?? '')} options={candidates.map((fn) => ({ value: String(fn.id), label: fn.name }))} onChange={(value) => { setFunctionId(Number(value)); setFieldId(null); }} />
      <Select label="Trường" value={String(activeField?.id ?? '')} options={fields.map((field) => ({ value: String(field.id), label: field.label }))} onChange={(value) => setFieldId(Number(value))} />
    </div>
  );
  return (
    <StatCard
      title={title}
      controls={controls}
      loading={functions.isPending || stats.isPending}
      error={functions.isError ? functions.error : stats.isError ? stats.error : undefined}
      onRetry={() => void (functions.isError ? functions.refetch() : stats.refetch())}
      rows={stats.data?.items.map((item) => ({ key: item.id, name: item.name, count: item.count }))}
      total={stats.data?.totalEmployees ?? 0}
      emptyText="Trường này chưa có mục danh mục nào"
    />
  );
}

/** `/stats`: thống kê nhân sự đang làm việc, lọc theo đơn vị. */
export function StatsPage() {
  const [unitId, setUnitId] = useState<number | null>(null);
  const units = useUnits();
  const summary = useSummary(unitId);
  const options = useMemo(() => toOptions(units.data?.filter((unit) => !unit.deleted)), [units.data]);
  const total = summary.data?.total ?? 0;
  const retry = () => void summary.refetch();
  const common = { loading: summary.isPending, error: summary.isError ? summary.error : undefined, onRetry: retry, total };

  return (
    <div>
      <PageHeader
        title="Thống kê nhân sự đang làm việc"
        breadcrumb={[{ label: 'Nhân sự' }, { label: 'Thống kê' }]}
        actions={<Combobox label="Đơn vị" className="w-64" placeholder="Tất cả" options={options} value={unitId} onChange={(value) => setUnitId(value === null ? null : Number(value))} />}
      />
      {summary.isSuccess && total === 0 && (
        <p role="status" className="mb-4 rounded border border-line bg-surface p-3 text-ink-600">Chưa có nhân sự đang làm việc{unitId !== null ? ' trong đơn vị này' : ''}.</p>
      )}
      <div className="mb-4 inline-block rounded-md border border-line bg-surface px-4 py-2 shadow-sm">
        <span className="text-ink-600">Tổng: </span>
        <strong className="text-xl tabular-nums">{summary.isSuccess ? formatNumber(total) : '—'}</strong>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <StatCard title="Theo khoa/phòng" {...common} rows={summary.data?.byDepartment.map((row) => ({ key: row.id, name: row.name, count: row.count }))} />
        <StatCard title="Theo loại nhân viên" {...common} rows={summary.data?.byEmployeeType.map((row) => ({ key: row.id, name: row.name, count: row.count }))} />
        <StatCard title="Theo giới tính" {...common} rows={summary.data?.byGender.map((row) => ({ key: row.gender, name: row.label, count: row.count }))} />
        <StatCard title="Theo nhóm tuổi" {...common} rows={summary.data?.byAgeGroup.map((row) => ({ key: row.key, name: row.label, count: row.count }))} />
        <FunctionFieldCard unitId={unitId} />
      </div>
    </div>
  );
}
