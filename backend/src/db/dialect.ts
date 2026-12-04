import type Database from 'better-sqlite3';
import { Kysely, SqliteDialect, sql, RawBuilder } from 'kysely';

/**
 * Mọi khác biệt giữa SQLite và PostgreSQL gom về đây (xem PLAN 5.1: chuyển PostgreSQL
 * chỉ cần viết lại tệp này và chạy lại migration).
 */

/** PRAGMA bắt buộc cho mọi kết nối (PLAN 5.1). */
export function applyPragmas(sqlite: Database.Database): void {
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('synchronous = NORMAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
}

export function createDialect(sqlite: Database.Database): SqliteDialect {
  return new SqliteDialect({ database: sqlite });
}

/** Lấy giá trị một khóa của cột JSON text, ví dụ jsonExtract('data', 'ngay'). */
export function jsonExtract(column: string, key: string): RawBuilder<unknown> {
  if (!/^[A-Za-z0-9_]+$/.test(key)) throw new Error(`Khóa JSON không hợp lệ: ${key}`);
  return sql`json_extract(${sql.ref(column)}, ${'$.' + key})`;
}

/** Thoát ký tự đặc biệt của LIKE (dùng kèm ESCAPE '\'). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export type { Kysely };
