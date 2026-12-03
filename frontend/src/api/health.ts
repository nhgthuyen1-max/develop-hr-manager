import { apiFetch } from './client';

export type WriteGateState = 'OPEN' | 'IMPORTING' | 'RESTORING' | 'RESTORE_FAILED';

export interface Health {
  status: string;
  version: string;
  db: 'ok' | 'error';
  maintenance: WriteGateState;
}

/** Công khai, không cần đăng nhập — dùng cho trang đăng nhập và chân sidebar. */
export const fetchHealth = (): Promise<Health> => apiFetch<Health>('/health');
