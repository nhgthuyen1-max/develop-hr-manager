export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;
export const LOCK_MS = 15 * 60 * 1000;

interface Entry {
  failures: number[];
  lockedUntil: number;
}

/** Giới hạn đăng nhập sai theo tên (không phân biệt hoa/thường): 5 lần/15 phút → khóa 15 phút. */
export class LoginThrottle {
  private readonly entries = new Map<string, Entry>();

  private static key(username: string): string {
    return username.trim().toLowerCase();
  }

  /** Số giây còn bị khóa, 0 nếu không bị khóa. */
  lockedSeconds(username: string, now = Date.now()): number {
    const entry = this.entries.get(LoginThrottle.key(username));
    if (!entry || entry.lockedUntil <= now) return 0;
    return Math.ceil((entry.lockedUntil - now) / 1000);
  }

  recordFailure(username: string, now = Date.now()): void {
    const key = LoginThrottle.key(username);
    const entry = this.entries.get(key) ?? { failures: [], lockedUntil: 0 };
    entry.failures = entry.failures.filter((t) => now - t < WINDOW_MS);
    entry.failures.push(now);
    if (entry.failures.length >= MAX_FAILURES) {
      entry.lockedUntil = now + LOCK_MS;
      entry.failures = [];
    }
    this.entries.set(key, entry);
    this.pruneIfLarge(now);
  }

  reset(username: string): void {
    this.entries.delete(LoginThrottle.key(username));
  }

  private pruneIfLarge(now: number): void {
    if (this.entries.size < 10_000) return;
    for (const [key, entry] of this.entries) {
      const stale = entry.lockedUntil <= now && entry.failures.every((t) => now - t >= WINDOW_MS);
      if (stale) this.entries.delete(key);
    }
  }
}

export const IP_MAX_FAILURES = 20;
export const IP_WINDOW_MS = 60 * 1000;

/** Giới hạn đăng nhập sai theo địa chỉ IP: 20 lần/phút (chặn đổi tên liên tục để né khóa theo tên). */
export class IpLoginThrottle {
  private readonly failuresByIp = new Map<string, number[]>();

  private recent(ip: string, now: number): number[] {
    return (this.failuresByIp.get(ip) ?? []).filter((t) => now - t < IP_WINDOW_MS);
  }

  /** Số giây phải chờ nếu IP đã sai quá ngưỡng trong cửa sổ, 0 nếu chưa bị chặn. */
  blockedSeconds(ip: string, now = Date.now()): number {
    const recent = this.recent(ip, now);
    if (recent.length < IP_MAX_FAILURES) return 0;
    return Math.ceil((recent[0] + IP_WINDOW_MS - now) / 1000);
  }

  recordFailure(ip: string, now = Date.now()): void {
    this.failuresByIp.set(ip, [...this.recent(ip, now), now]);
    this.pruneIfLarge(now);
  }

  private pruneIfLarge(now: number): void {
    if (this.failuresByIp.size < 10_000) return;
    for (const ip of this.failuresByIp.keys()) {
      if (this.recent(ip, now).length === 0) this.failuresByIp.delete(ip);
    }
  }
}
