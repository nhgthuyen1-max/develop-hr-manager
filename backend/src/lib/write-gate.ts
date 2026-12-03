/**
 * Cổng ghi toàn hệ thống (PLAN 5.9.4), trạng thái trong bộ nhớ tiến trình:
 * OPEN → IMPORTING → OPEN; khôi phục vật lý: RESTORING; khôi phục thất bại: RESTORE_FAILED
 * (bền vững qua khởi động lại nhờ `RESTORE_REQUIRED.json`, xem restore-marker.ts).
 */
export type GateState = 'OPEN' | 'IMPORTING' | 'RESTORING' | 'RESTORE_FAILED';

export interface GateInfo {
  state: GateState;
  /** Thời điểm vào trạng thái hiện tại (ISO). */
  since?: string;
  /** Họ tên người đang nhập (IMPORTING). */
  importedBy?: string;
  userId?: number;
  /** `uuid` phiên nhập đang giữ cổng. */
  importJobId?: string;
  /** Đường dẫn bản sao lưu liên quan (chỉ ADMIN được xem qua API). */
  backupPath?: string;
}

export interface ImportLock {
  userId: number;
  importedBy: string;
  importJobId: string;
}

export const GATE_RETRY_AFTER_S = 30;

let gate: GateInfo = { state: 'OPEN' };

export const getGate = (): Readonly<GateInfo> => gate;
export const isGateOpen = (): boolean => gate.state === 'OPEN';

const enter = (info: GateInfo): void => {
  gate = { ...info, since: new Date().toISOString() };
};

/**
 * Giành khóa nhập. Kiểm tra và đặt trạng thái trong cùng một lượt đồng bộ (Node đơn luồng)
 * nên chỉ một lượt nhập giành được; thất bại trả trạng thái hiện tại.
 */
export function tryAcquireImport(lock: ImportLock): { ok: true } | { ok: false; state: GateState } {
  if (gate.state !== 'OPEN') return { ok: false, state: gate.state };
  enter({ state: 'IMPORTING', ...lock });
  return { ok: true };
}

/** Nhả khóa nhập; không đụng tới RESTORING/RESTORE_FAILED. */
export function releaseImport(): void {
  if (gate.state !== 'IMPORTING') return;
  gate = { state: 'OPEN' };
  drainWaiters();
}

export function enterRestoring(): void {
  enter({ state: 'RESTORING', importJobId: gate.importJobId, userId: gate.userId, importedBy: gate.importedBy });
}

/** Sau khôi phục vật lý thành công trở về IMPORTING (người gọi sẽ nhả khóa ở `finally`). */
export function leaveRestoring(previous: GateInfo): void {
  gate = { ...previous };
}

export function enterRestoreFailed(info: { importJobId?: string; backupPath?: string }): void {
  enter({ state: 'RESTORE_FAILED', ...info });
}

/** Đặt lại về OPEN (khởi tạo app / test). */
export function resetGate(): void {
  gate = { state: 'OPEN' };
  drainWaiters();
}

/** Cập nhật đường dẫn sao lưu của phiên đang giữ cổng (để hiện cho ADMIN). */
export function setGateBackupPath(backupPath: string): void {
  gate = { ...gate, backupPath };
}

const waiters: (() => void)[] = [];

function drainWaiters(): void {
  for (const wake of waiters.splice(0)) wake();
}

/** Chạy `task` ngay nếu cổng OPEN; nếu không thì chạy ngay khi cổng mở lại (cron sao lưu, dọn tệp). */
export function runWhenGateOpen(task: () => Promise<void>): void {
  if (isGateOpen()) {
    void task();
    return;
  }
  waiters.push(() => void task());
}
