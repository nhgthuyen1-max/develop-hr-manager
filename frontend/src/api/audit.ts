import { apiFetch } from './client';
import type { Page } from './employees';

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'LOGIN_FAILED' | 'BACKUP' | 'IMPORT' | 'IMPORT_ROLLBACK' | 'PURGE';

export interface AuditRow {
  id: number;
  createdAt: string;
  userId: number | null;
  username: string | null;
  userFullName: string | null;
  action: AuditAction;
  entity: string;
  entityId: number | null;
  employeeId: number | null;
  staffCode: string | null;
  employeeName: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

/** Nhật ký thay đổi của một hồ sơ (chỉ ADMIN gọi được). */
export const fetchEmployeeAudit = (employeeId: number, page: number, pageSize: number): Promise<Page<AuditRow>> =>
  apiFetch('/audit', { query: { employeeId, page, pageSize } });

export interface AuditFilters {
  entity?: string;
  action?: AuditAction;
  userId?: number;
  employeeId?: number;
  staffCode?: string;
  /** `YYYY-MM-DD` giờ VN. */
  from?: string;
  to?: string;
}

/** Nhật ký toàn hệ thống (chỉ ADMIN) với bộ lọc. */
export const fetchAudit = (filters: AuditFilters, page: number, pageSize: number): Promise<Page<AuditRow>> =>
  apiFetch('/audit', { query: { ...filters, page, pageSize } });
