import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, getDb, getDbPath, getSqlite, openDb, reopenDb } from '../src/db/connection';
import { migrateToLatest } from '../src/db/migrations';
import { createTestContext, TestContext } from './helpers';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.cleanup();
});

async function seedRefs() {
  const db = getDb();
  const unit = await db
    .insertInto('units')
    .values({ code: 'U1', name: 'Đơn vị 1' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const dept = await db
    .insertInto('departments')
    .values({ unit_id: unit.id, code: 'D1', name: 'Khoa 1' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const type = await db
    .insertInto('lookup_items')
    .values({ type: 'EMPLOYEE_TYPE', code: 'VC', name: 'Viên chức' })
    .returning('id')
    .executeTakeFirstOrThrow();
  return { unitId: unit.id, departmentId: dept.id, typeId: type.id };
}

const employeeRow = (refs: Awaited<ReturnType<typeof seedRefs>>, staffCode: string, extra = {}) => ({
  full_name: 'Nguyễn Văn A',
  staff_code: staffCode,
  gender: 'MALE' as const,
  date_of_birth: '1990-01-01',
  unit_id: refs.unitId,
  department_id: refs.departmentId,
  employee_type_id: refs.typeId,
  ...extra,
});

describe('B02 kết nối & PRAGMA', () => {
  it('áp PRAGMA theo PLAN 5.1', () => {
    const s = getSqlite();
    expect(s.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(s.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(s.pragma('busy_timeout', { simple: true })).toBe(5000);
    expect(s.pragma('synchronous', { simple: true })).toBe(1); // NORMAL
  });

  it('migration chạy 2 lần không lỗi và lần 2 không áp thêm gì', async () => {
    expect(await migrateToLatest(getDb())).toEqual([]);
  });

  it('reopenDb mở lại cùng tệp, dữ liệu còn nguyên, getDb() trỏ kết nối mới', async () => {
    const refs = await seedRefs().catch(() => null);
    expect(refs).not.toBeNull();
    const before = getSqlite();
    await reopenDb();
    expect(getSqlite()).not.toBe(before);
    expect(getDbPath()).toBe(ctx.config.dbPath);
    const units = await getDb().selectFrom('units').select('code').execute();
    expect(units.map((u) => u.code)).toContain('U1');
  });

  it('openDb khi đã mở ném lỗi; getDb sau closeDb ném lỗi rõ ràng', async () => {
    expect(() => openDb(':memory:')).toThrow(/đã được mở/);
    const path = getDbPath();
    await closeDb();
    expect(() => getDb()).toThrow(/chưa được mở/);
    openDb(path);
  });
});

describe('B02 ràng buộc employees', () => {
  it('UNIQUE staff_code kể cả khi 1 dòng đã xóa mềm', async () => {
    const db = getDb();
    const unit = await db
      .insertInto('units')
      .values({ code: 'U2', name: 'Đơn vị 2' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const dept = await db
      .insertInto('departments')
      .values({ unit_id: unit.id, code: 'D2', name: 'Khoa 2' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const type = await db
      .insertInto('lookup_items')
      .values({ type: 'EMPLOYEE_TYPE', code: 'HD', name: 'Hợp đồng' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const refs = { unitId: unit.id, departmentId: dept.id, typeId: type.id };

    await db
      .insertInto('employees')
      .values(employeeRow(refs, 'CB001', { deleted_at: '2026-01-01T00:00:00.000Z' }))
      .execute();
    await expect(
      db.insertInto('employees').values(employeeRow(refs, 'CB001')).execute(),
    ).rejects.toThrow(/UNIQUE/);
  });

  it('staff_code rỗng, có khoảng trắng đầu/cuối hoặc > 20 ký tự bị CHECK chặn', async () => {
    const db = getDb();
    const unit = await db.selectFrom('units').select('id').where('code', '=', 'U2').executeTakeFirstOrThrow();
    const dept = await db.selectFrom('departments').select('id').executeTakeFirstOrThrow();
    const type = await db.selectFrom('lookup_items').select('id').executeTakeFirstOrThrow();
    const refs = { unitId: unit.id, departmentId: dept.id, typeId: type.id };
    for (const bad of ['', ' CB9', 'X'.repeat(21)]) {
      await expect(db.insertInto('employees').values(employeeRow(refs, bad)).execute()).rejects.toThrow(
        /CHECK/,
      );
    }
  });

  it('CCCD trùng giữa 2 hồ sơ chưa xóa bị chặn, NULL thì không', async () => {
    const db = getDb();
    const unit = await db.selectFrom('units').select('id').where('code', '=', 'U2').executeTakeFirstOrThrow();
    const dept = await db.selectFrom('departments').select('id').executeTakeFirstOrThrow();
    const type = await db.selectFrom('lookup_items').select('id').executeTakeFirstOrThrow();
    const refs = { unitId: unit.id, departmentId: dept.id, typeId: type.id };
    await db.insertInto('employees').values(employeeRow(refs, 'CC1', { id_number: '012345678901' })).execute();
    await expect(
      db.insertInto('employees').values(employeeRow(refs, 'CC2', { id_number: '012345678901' })).execute(),
    ).rejects.toThrow(/UNIQUE/);
    await db.insertInto('employees').values(employeeRow(refs, 'CC3')).execute();
    await db.insertInto('employees').values(employeeRow(refs, 'CC4')).execute();
  });

  it('helpers.insertUser tạo tài khoản theo vai trò', async () => {
    const { id } = await ctx.insertUser('ADMIN');
    const row = await getDb().selectFrom('users').select('role').where('id', '=', id).executeTakeFirstOrThrow();
    expect(row.role).toBe('ADMIN');
  });
});
