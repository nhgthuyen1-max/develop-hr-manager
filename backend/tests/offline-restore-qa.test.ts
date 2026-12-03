import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { restoreOffline } from '../src/lib/offline-restore';

// QA bổ sung cho B20: các trường hợp biên của restore ngoại tuyến.
let dir: string;
let config: { dataDir: string; dbPath: string };

function makeDb(file: string): void {
  const db = new BetterSqlite3(file);
  db.exec('CREATE TABLE users (id TEXT); CREATE TABLE employees (id TEXT); CREATE TABLE kysely_migration (name TEXT)');
  db.close();
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr restore qa (x86)-'));
  config = { dataDir: dir, dbPath: path.join(dir, 'hr.db') };
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('restoreOffline - biên (QA)', () => {
  it('đường dẫn có dấu cách và dấu ngoặc vẫn khôi phục được', () => {
    const backup = path.join(dir, 'sao luu (1)', 'a b.db');
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    makeDb(backup);
    makeDb(config.dbPath);
    expect(() => restoreOffline(config, backup)).not.toThrow();
  });

  it('thư mục không được nhận làm tệp sao lưu; hr.db giữ nguyên', () => {
    makeDb(config.dbPath);
    const before = fs.readFileSync(config.dbPath);
    expect(() => restoreOffline(config, dir)).toThrow();
    expect(fs.readFileSync(config.dbPath).equals(before)).toBe(true);
  });

  it('tệp sao lưu rỗng (0 byte) phải bị từ chối', () => {
    makeDb(config.dbPath);
    const empty = path.join(dir, 'empty.db');
    fs.writeFileSync(empty, '');
    expect(() => restoreOffline(config, empty)).toThrow();
    expect(fs.existsSync(`${config.dbPath}.before-restore`)).toBe(false);
  });

  it('CSDL SQLite hợp lệ nhưng không phải CSDL của ứng dụng (thiếu bảng users) phải bị từ chối', () => {
    makeDb(config.dbPath);
    const foreign = path.join(dir, 'foreign.db');
    const db = new BetterSqlite3(foreign);
    db.exec('CREATE TABLE t (v TEXT)');
    db.close();
    expect(() => restoreOffline(config, foreign)).toThrow();
  });
});
