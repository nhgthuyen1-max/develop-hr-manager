import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';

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
  /** Nhóm "Có 1 trong các chứng chỉ" (rỗng = nhóm tắt, tối đa 3). */
  certAnyItemIds: number[];
  /** Nhóm "Phải có đủ các chứng chỉ" (rỗng = nhóm tắt, tối đa 3). */
  certAllItemIds: number[];
  requireLowerExperience: boolean;
  minLowerYears: number;
  note: string | null;
  version: number;
  updatedAt: string | null;
}

export interface PositionStandardInput {
  minProItemId: number | null;
  minPoliticalItemId: number | null;
  /** Nhóm "Có 1 trong các chứng chỉ" (rỗng = nhóm tắt, tối đa 3). */
  certAnyItemIds: number[];
  /** Nhóm "Phải có đủ các chứng chỉ" (rỗng = nhóm tắt, tối đa 3). */
  certAllItemIds: number[];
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

/** Nguồn chứng chỉ: chức năng "Chứng chỉ quản lý" (backend `CertSourceDto`); `functionId = null` = chưa có chức năng. */
export interface CertSource {
  functionId: number | null;
  fieldId: number | null;
  items: Array<{ id: number; code: string; name: string; isActive: boolean }>;
}

export const CERT_SOURCE_QUERY_KEY = [...POSITION_STANDARDS_QUERY_KEY, 'cert-source'] as const;

export const useCertSource = () =>
  useQuery({ queryKey: CERT_SOURCE_QUERY_KEY, queryFn: () => apiFetch<CertSource>('/position-standards/cert-source') });
