import fs from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { Kysely } from 'kysely';
import { applyPragmas, createDialect } from './dialect';
import type { Database } from './schema';

interface Connection {
  sqlite: BetterSqlite3.Database;
  db: Kysely<Database>;
  filePath: string;
}

let current: Connection | null = null;

/**
 * Mở kết nối duy nhất của tiến trình. `filePath` là đường dẫn tệp hoặc ':memory:'.
 * Mọi module PHẢI lấy kết nối qua getDb()/getSqlite() (không giữ tham chiếu riêng)
 * để reopenDb() thay được kết nối khi khôi phục bản sao lưu (PLAN 5.9.4).
 */
export function openDb(filePath: string): Kysely<Database> {
  if (current) throw new Error('Kết nối CSDL đã được mở; hãy closeDb() hoặc reopenDb()');
  if (filePath !== ':memory:') fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const sqlite = new BetterSqlite3(filePath);
  applyPragmas(sqlite);
  const db = new Kysely<Database>({ dialect: createDialect(sqlite) });
  current = { sqlite, db, filePath };
  return db;
}

function requireConnection(): Connection {
  if (!current) throw new Error('CSDL chưa được mở (gọi openDb trước)');
  return current;
}

/** Kysely query builder có kiểu trên kết nối hiện tại. */
export function getDb(): Kysely<Database> {
  return requireConnection().db;
}

/** better-sqlite3 gốc: dùng cho transaction đồng bộ, online backup, PRAGMA. */
export function getSqlite(): BetterSqlite3.Database {
  return requireConnection().sqlite;
}

export function getDbPath(): string {
  return requireConnection().filePath;
}

export async function closeDb(): Promise<void> {
  if (!current) return;
  const { db } = current;
  current = null;
  await db.destroy(); // đóng luôn kết nối better-sqlite3
}

/**
 * Đóng rồi mở lại cùng một tệp (sau khi tệp DB bị thay thế). `whileClosed` chạy khi kết nối đã đóng
 * (đổi tên/chép tệp DB) — nếu nó ném lỗi thì vẫn cố mở lại tệp hiện có rồi ném lại lỗi.
 */
export async function reopenDb(whileClosed?: () => void | Promise<void>): Promise<Kysely<Database>> {
  const filePath = requireConnection().filePath;
  await closeDb();
  try {
    await whileClosed?.();
  } catch (error) {
    if (fs.existsSync(filePath)) openDb(filePath);
    throw error;
  }
  return openDb(filePath);
}
