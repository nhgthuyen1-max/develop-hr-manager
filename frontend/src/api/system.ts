import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';
import type { WriteGateState } from './health';

export interface SystemStatus {
  writeGate: WriteGateState;
  since?: string;
  /** Họ tên người đang nhập (chỉ khi `IMPORTING`). */
  importedBy?: string;
  retryAfterS?: number;
  /** Chỉ ADMIN. */
  importJobId?: string;
  backupPath?: string;
}

export type BackupKind = 'DAILY' | 'MANUAL' | 'PRE_IMPORT';

export interface BackupInfo {
  name: string;
  kind: BackupKind;
  sizeBytes: number;
  createdAt: string;
  importJobId: number | null;
}

export const fetchSystemStatus = (): Promise<SystemStatus> => apiFetch('/system/status');
export const fetchBackups = async (kind: BackupKind | ''): Promise<BackupInfo[]> =>
  (await apiFetch<{ data: BackupInfo[] }>('/system/backups', { query: { kind } })).data;
export const createBackup = (): Promise<BackupInfo> => apiFetch('/system/backups', { method: 'POST' });
export const backupDownloadPath = (name: string): string => `/system/backups/${encodeURIComponent(name)}/download`;

export const SYSTEM_STATUS_QUERY_KEY = ['system', 'status'] as const;

/** Trạng thái cổng ghi, thăm dò theo `intervalMs` (không thăm dò nếu không truyền). */
export const useSystemStatus = (intervalMs?: number | ((status: SystemStatus | undefined) => number | false)) =>
  useQuery({
    queryKey: SYSTEM_STATUS_QUERY_KEY,
    queryFn: fetchSystemStatus,
    refetchInterval: typeof intervalMs === 'function' ? (query) => intervalMs(query.state.data) : intervalMs,
  });
