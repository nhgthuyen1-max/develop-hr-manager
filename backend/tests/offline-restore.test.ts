import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assertIntegrity, restoreOffline } from '../src/lib/offline-restore';

let dir: string;
let config: { dataDir: string; dbPath: string };

function makeDb(file: string, value: string): void {
  const db = new BetterSqlite3(file);
  db.exec('CREATE TABLE users (id TEXT); CREATE TABLE employees (id TEXT); CREATE TABLE kysely_migration (name TEXT)');
  db.exec('CREATE TABLE t (v TEXT)');
  db.prepare('INSERT INTO t (v) VALUES (?)').run(value);
  db.close();
}

function readValue(file: string): string {
  const db = new BetterSqlite3(file, { readonly: true });
  try {
    return (db.prepare('SELECT v FROM t').get() as { v: string }).v;
  } finally {
    db.close();
  }
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-restore-'));
  config = { dataDir: dir, dbPath: path.join(dir, 'hr.db') };
  fs.mkdirSync(path.join(dir, 'backups', 'pre-import'), { recursive: true });
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('restoreOffline', () => {
  it('khôi phục từ backups\\pre-import, giữ DB cũ, xóa -wal/-shm và RESTORE_REQUIRED.json', () => {
    const backupFile = path.join(dir, 'backups', 'pre-import', 'hr-20260101-000000-preimport.db');
    makeDb(backupFile, 'truoc-khi-nhap');
    makeDb(config.dbPath, 'sau-khi-hong');
    fs.writeFileSync(`${config.dbPath}-wal`, 'x');
    fs.writeFileSync(`${config.dbPath}-shm`, 'x');
    fs.writeFileSync(path.join(dir, 'RESTORE_REQUIRED.json'), '{}');

    const result = restoreOffline(config, backupFile);

    expect(readValue(config.dbPath)).toBe('truoc-khi-nhap');
    expect(result.markerRemoved).toBe(true);
    expect(fs.existsSync(path.join(dir, 'RESTORE_REQUIRED.json'))).toBe(false);
    expect(fs.existsSync(`${config.dbPath}-wal`)).toBe(false);
    expect(readValue(`${config.dbPath}.before-restore`)).toBe('sau-khi-hong');
  });

  it('chạy lại không lỗi và không ghi đè bản before-restore trước đó', () => {
    const backupFile = path.join(dir, 'b.db');
    makeDb(backupFile, 'goc');
    makeDb(config.dbPath, 'cu');
    restoreOffline(config, backupFile);
    const second = restoreOffline(config, backupFile);

    expect(readValue(config.dbPath)).toBe('goc');
    expect(readValue(`${config.dbPath}.before-restore`)).toBe('cu');
    expect(second.previousDbPath).not.toBe(`${config.dbPath}.before-restore`);
    expect(readValue(second.previousDbPath as string)).toBe('goc');
  });

  it('chạy được khi chưa có hr.db', () => {
    const backupFile = path.join(dir, 'b.db');
    makeDb(backupFile, 'goc');
    expect(restoreOffline(config, backupFile).previousDbPath).toBeNull();
    expect(readValue(config.dbPath)).toBe('goc');
  });

  it('tệp hỏng: báo lỗi, không đụng hr.db và giữ RESTORE_REQUIRED.json', () => {
    const backupFile = path.join(dir, 'hong.db');
    fs.writeFileSync(backupFile, Buffer.alloc(4096, 7));
    makeDb(config.dbPath, 'dang-dung');
    fs.writeFileSync(path.join(dir, 'RESTORE_REQUIRED.json'), '{}');

    expect(() => restoreOffline(config, backupFile)).toThrow();
    expect(readValue(config.dbPath)).toBe('dang-dung');
    expect(fs.existsSync(`${config.dbPath}.before-restore`)).toBe(false);
    expect(fs.existsSync(path.join(dir, 'RESTORE_REQUIRED.json'))).toBe(true);
  });

  it('tệp không tồn tại hoặc trùng CSDL đang dùng bị từ chối', () => {
    makeDb(config.dbPath, 'x');
    expect(() => restoreOffline(config, path.join(dir, 'khong-co.db'))).toThrow(/Không tìm thấy/);
    expect(() => restoreOffline(config, config.dbPath)).toThrow(/trùng/);
    expect(() => assertIntegrity(config.dbPath)).not.toThrow();
  });
});
