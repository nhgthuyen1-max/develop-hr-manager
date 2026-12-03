import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface CountItem {
  id: number;
  code: string;
  name: string;
  count: number;
}

export interface LabelCount {
  label: string;
  count: number;
}

export interface Summary {
  total: number;
  byDepartment: CountItem[];
  byEmployeeType: CountItem[];
  byGender: Array<LabelCount & { gender: string }>;
  byAgeGroup: Array<LabelCount & { key: string }>;
}

export interface FunctionFieldStats {
  field: { id: number; key: string; label: string; functionId: number; functionName: string };
  totalEmployees: number;
  items: CountItem[];
}

export const useSummary = (unitId: number | null) =>
  useQuery({ queryKey: ['stats', 'summary', unitId], queryFn: () => apiFetch<Summary>('/stats/summary', { query: { unitId } }) });

export const useFunctionFieldStats = (fieldId: number | null, unitId: number | null) =>
  useQuery({
    queryKey: ['stats', 'function-field', fieldId, unitId],
    queryFn: () => apiFetch<FunctionFieldStats>(`/stats/function-field/${fieldId}`, { query: { unitId } }),
    enabled: fieldId !== null,
  });
