import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';

export type CertMode = 'NONE' | 'ANY' | 'SPECIFIC';

/** Tiêu chuẩn của một chức vụ có cấp (backend `PositionStandardDto`). `configured = false` → giá trị mặc định, `version = 0`. */
export interface PositionStandard {
  positionId: number;
  code: string;
  name: string;
  rankLevel: number;
  isActive: boolean;
  configured: boolean;
  minProItemId: number | null;
  minPoliticalItemId: number | null;
  certMode: CertMode;
  certItemIds: number[];
  requireLowerExperience: boolean;
  minLowerYears: number;
  note: string | null;
  version: number;
  updatedAt: string | null;
}

export interface PositionStandardInput {
  minProItemId: number | null;
  minPoliticalItemId: number | null;
  certMode: CertMode;
  certItemIds: number[];
  requireLowerExperience: boolean;
  minLowerYears: number;
  note: string | null;
  version?: number;
}

export const POSITION_STANDARDS_QUERY_KEY = ['position-standards'] as const;

export const fetchPositionStandards = async (): Promise<PositionStandard[]> =>
  (await apiFetch<{ data: PositionStandard[] }>('/position-standards')).data;

export const usePositionStandards = () => useQuery({ queryKey: POSITION_STANDARDS_QUERY_KEY, queryFn: fetchPositionStandards });

export const savePositionStandard = (positionId: number, input: PositionStandardInput): Promise<PositionStandard> =>
  apiFetch<PositionStandard>(`/position-standards/${positionId}`, { method: 'PUT', body: input });
