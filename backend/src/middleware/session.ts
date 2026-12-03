import session, { SessionData } from 'express-session';
import type { RequestHandler } from 'express';
import { getSqlite } from '../db/connection';
import { isGateOpen } from '../lib/write-gate';

export const SESSION_COOKIE = 'hrsid';
export const SESSION_IDLE_MS = 8 * 60 * 60 * 1000; // 8 giờ không hoạt động

declare module 'express-session' {
  interface SessionData {
    userId?: number;
  }
}

const expiresAtOf = (sess: SessionData): number =>
  sess.cookie.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + SESSION_IDLE_MS;

/**
 * Lưu phiên trong bảng `sessions` (PLAN 5.1). Mọi truy vấn lấy kết nối qua getSqlite()
 * ở thời điểm gọi — không giữ tham chiếu — để dùng được sau reopenDb().
 */
export class SqliteSessionStore extends session.Store {
  get(sid: string, cb: (err?: unknown, sess?: SessionData | null) => void): void {
    try {
      const row = getSqlite()
        .prepare('SELECT data, expires_at FROM sessions WHERE sid = ?')
        .get(sid) as { data: string; expires_at: number } | undefined;
      if (!row) return cb(null, null);
      if (row.expires_at <= Date.now()) {
        this.destroy(sid, () => cb(null, null));
        return;
      }
      cb(null, JSON.parse(row.data) as SessionData);
    } catch (err) {
      cb(err);
    }
  }

  set(sid: string, sess: SessionData, cb?: (err?: unknown) => void): void {
    if (!isGateOpen()) return cb?.(null); // cổng ghi đóng: không ghi gì vào DB (PLAN 5.9.4)
    try {
      getSqlite()
        .prepare(
          `INSERT INTO sessions (sid, user_id, data, expires_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(sid) DO UPDATE SET user_id = excluded.user_id, data = excluded.data,
             expires_at = excluded.expires_at`,
        )
        .run(sid, sess.userId ?? null, JSON.stringify(sess), expiresAtOf(sess));
      cb?.(null);
    } catch (err) {
      cb?.(err);
    }
  }

  touch(sid: string, sess: SessionData, cb?: (err?: unknown) => void): void {
    if (!isGateOpen()) return cb?.(null);
    try {
      getSqlite().prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?').run(expiresAtOf(sess), sid);
      cb?.(null);
    } catch (err) {
      cb?.(err);
    }
  }

  destroy(sid: string, cb?: (err?: unknown) => void): void {
    try {
      getSqlite().prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
      cb?.(null);
    } catch (err) {
      cb?.(err);
    }
  }
}

/** Hủy mọi phiên của một tài khoản (trừ phiên `exceptSid` nếu có). Trả số phiên đã hủy. */
export function destroyUserSessions(userId: number, exceptSid?: string): number {
  return getSqlite()
    .prepare('DELETE FROM sessions WHERE user_id = ? AND sid IS NOT ?')
    .run(userId, exceptSid ?? null).changes;
}

export function purgeExpiredSessions(): number {
  return getSqlite().prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now()).changes;
}

export function createSessionMiddleware(secret: string): RequestHandler {
  return session({
    name: SESSION_COOKIE,
    secret,
    store: new SqliteSessionStore(),
    resave: false,
    saveUninitialized: false,
    rolling: true, // gia hạn 8 giờ sau mỗi request => "không hoạt động"
    cookie: { httpOnly: true, sameSite: 'strict', secure: false, maxAge: SESSION_IDLE_MS },
  });
}
