import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { Kysely, sql } from 'kysely';
import { getDb, getSqlite } from '../db/connection';
import { applyPragmas, createDialect } from '../db/dialect';
import type { ConversionStatus } from '../db/schema';
import { migrateToLatest } from '../db/migrations';
import { TRAINING_CONVERSION_NAME } from './training-from-records';
import type { TrainingConversionDetails, TrainingConversionReport } from './training-from-records';

/**
 * Dry-run: sao chép CSDL đang mở sang tệp tạm (API backup của SQLite), chạy các migration còn thiếu (gồm 010 + chuyển đổi)
 * trên bản sao rồi đọc kết quả và xóa bản sao. Không ghi gì vào CSDL thật.
 */
export async function dryRunTrainingConversion(): Promise<TrainingConversionReport> {
  const current = await getDb().selectFrom('data_conversions').select('status').where('name', '=', TRAINING_CONVERSION_NAME).executeTakeFirst().catch(() => undefined);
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
      const row = (await sql<{ status: ConversionStatus; details: string }>`SELECT status, details FROM data_conversions WHERE name = ${TRAINING_CONVERSION_NAME}`.execute(db)).rows[0];
      const details: TrainingConversionDetails = { courses: 0, types: [], skipped: [], ...JSON.parse(row.details) };
      return { status: row.status, reason: details.reason, details };
    } finally {
      await db.destroy();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
