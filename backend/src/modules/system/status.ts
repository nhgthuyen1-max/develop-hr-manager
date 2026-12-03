import type { Role } from '../../db/schema';
import { GATE_RETRY_AFTER_S, getGate, GateState } from '../../lib/write-gate';

export interface SystemStatus {
  writeGate: GateState;
  since?: string;
  /** Họ tên người đang nhập (chỉ khi IMPORTING). */
  importedBy?: string;
  retryAfterS?: number;
  /** Chỉ ADMIN. */
  importJobId?: string;
  backupPath?: string;
}

/** Trạng thái cổng ghi; `backupPath`/`importJobId` chỉ trả cho ADMIN (PLAN 5.9.5). */
export function getSystemStatus(role: Role): SystemStatus {
  const gate = getGate();
  const status: SystemStatus = { writeGate: gate.state };
  if (gate.state === 'OPEN') return status;
  status.since = gate.since;
  if (gate.state === 'IMPORTING') status.importedBy = gate.importedBy;
  if (gate.state === 'IMPORTING' || gate.state === 'RESTORING') status.retryAfterS = GATE_RETRY_AFTER_S;
  if (role === 'ADMIN') {
    status.importJobId = gate.importJobId;
    status.backupPath = gate.backupPath;
  }
  return status;
}
