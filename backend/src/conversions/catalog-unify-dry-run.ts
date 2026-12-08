import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { Kysely, sql } from 'kysely';
import { getDb, getSqlite } from '../db/connection';
import { applyPragmas, createDialect } from '../db/dialect';
import type { ConversionStatus } from '../db/schema';
import { migrateToLatest } from '../db/migrations';
import { CATALOG_UNIFY_NAME } from './catalog-unify';
import type { UnifyDetails, UnifyReport } from './catalog-unify';

/**
 * Dry-run: sao chép CSDL đang mở sang tệp tạm (API backup của SQLite, nhất quán cả khi đang có WAL), chạy các migration còn
 * thiếu (gồm 009 + chuyển đổi) trên bản sao rồi đọc kết quả và xóa bản sao. Không ghi gì vào CSDL thật.
 */
export async function dryRunCatalogUnify(): Promise<UnifyReport> {
  const current = await getDb().selectFrom('data_conversions').select('status').where('name', '=', CATALOG_UNIFY_NAME).executeTakeFirst().catch(() => undefined);
  if (current) return { status: 'ALREADY', reason: 'Đã xử lý trước đó, không chạy lại' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-dry-run-'));
  const copyPath = path.join(dir, 'copy.db');
  try {
    await getSqlite().backup(copyPath);
    const copy = new BetterSqlite3(copyPath);
    applyPragmas(copy);
    const db = new Kysely<any>({ dialect: createDialect(copy) }); // eslint-disable-line @typescript-eslint/no-explicit-any
    try {
      await migrateToLatest(db);
      const row = (await sql<{ status: ConversionStatus; details: string }>`SELECT status, details FROM data_conversions WHERE name = ${CATALOG_UNIFY_NAME}`.execute(db)).rows[0];
      return { status: row.status, details: JSON.parse(row.details) as UnifyDetails };
    } finally {
      await db.destroy();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
