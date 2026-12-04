import { apiFetch } from './client';
import { downloadBlob, type DownloadedFile } from './download';
import type { StandardGroup } from './positionStandards';

export type CriterionStatus = 'PASS' | 'FAIL' | 'NO_DATA' | 'NOT_REQUIRED';
export type OverallStatus = 'QUALIFIED' | 'NOT_QUALIFIED' | 'INSUFFICIENT_DATA';
export type CriterionKey = 'PRO' | 'POLITICAL' | 'MGMT_CERT' | 'EXPERIENCE';

export interface CriterionResult {
  key: CriterionKey;
  label: string;
  status: CriterionStatus;
  reason: string | null;
  warnings: string[];
}

export interface ReviewEntry {
  id: number;
  slot: number;
  positionId: number;
  positionName: string;
  departmentId: number;
  departmentName: string;
  termStartYear: number;
  termEndYear: number;
  decisionNo: string | null;
}

export interface ReviewPerson {
  employeeId: number;
  staffCode: string;
  fullName: string;
  employeeStatus: 'WORKING' | 'LEFT';
  departmentId: number;
  departmentName: string;
  entries: ReviewEntry[];
  overall: OverallStatus;
  criteria: CriterionResult[];
}

export interface ReviewResult {
  position: { id: number; code: string; name: string; rankLevel: number };
  department: { id: number; name: string };
  /** Nhóm tiêu chuẩn áp dụng cho khoa/phòng đang rà soát. */
  standard: StandardGroup;
  standardConfigured: boolean;
  qualified: { sameDepartment: ReviewPerson[]; equivalentElsewhere: ReviewPerson[] };
  notQualified: ReviewPerson[];
  warnings: { pendingRows: number; invalidRows: number };
}

export interface ReviewParams {
  positionId: number;
  departmentId: number;
  includeExpired: boolean;
  includeLeft: boolean;
}

const toQuery = (params: ReviewParams) => ({
  positionId: params.positionId,
  departmentId: params.departmentId,
  includeExpired: params.includeExpired ? 'true' : undefined,
  includeLeft: params.includeLeft ? 'true' : undefined,
});

export const fetchReview = (params: ReviewParams, signal?: AbortSignal): Promise<ReviewResult> =>
  apiFetch<ReviewResult>('/appointment/review', { query: toQuery(params), signal });

export const downloadReviewExport = (params: ReviewParams): Promise<DownloadedFile> => downloadBlob('/appointment/review/export', toQuery(params));
