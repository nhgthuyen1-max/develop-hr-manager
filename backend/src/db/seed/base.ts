import { randomInt } from 'node:crypto';
import { getDb } from '../connection';
import { LOOKUP_TYPES } from '../../modules/lookups/types';
import { hashPassword } from '../../modules/auth/password';
import { DEFAULT_FUNCTIONS, FunctionSpec, itemOf } from './functions';
import { codeOf, LOOKUP_SEED } from './lookups-data';

export const ADMIN_USERNAME = 'admin';
const PASSWORD_LENGTH = 12;
// Bỏ ký tự dễ nhầm (0/O, 1/l/I) để người dùng gõ lại từ màn hình console.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const INSERT_CHUNK = 200;

/** Mật khẩu ngẫu nhiên (crypto) có cả chữ lẫn số, đạt quy tắc mật khẩu của hệ thống. */
export function generatePassword(): string {
  const pool = LETTERS + DIGITS;
  const chars = [LETTERS[randomInt(LETTERS.length)], DIGITS[randomInt(DIGITS.length)]];
  while (chars.length < PASSWORD_LENGTH) chars.push(pool[randomInt(pool.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/** Tạo tài khoản `admin` nếu chưa có (mật khẩu ngẫu nhiên, bắt đổi ở lần đăng nhập đầu); trả mật khẩu hoặc null nếu đã có. */
export async function seedAdmin(): Promise<string | null> {
  const db = getDb();
  const existing = await db.selectFrom('users').select('id').where('username', '=', ADMIN_USERNAME).executeTakeFirst();
  if (existing) return null;
  const password = generatePassword();
  await db
    .insertInto('users')
    .values({
      username: ADMIN_USERNAME, full_name: 'Quản trị viên', password_hash: await hashPassword(password), role: 'ADMIN', must_change_password: 1,
    })
    .execute();
  return password;
}

/** Thêm mục danh mục chung còn thiếu theo (type, code); không sửa/khôi phục mục đã có (kể cả đã ẩn/xóa). */
export async function seedLookups(): Promise<number> {
  const db = getDb();
  const existing = new Set((await db.selectFrom('lookup_items').select(['type', 'code']).execute()).map((r) => `${r.type}|${r.code.toLowerCase()}`));
  const rows: { type: string; code: string; name: string; sort_order: number }[] = [];
  for (const { type } of LOOKUP_TYPES) {
    const used = new Set<string>();
    LOOKUP_SEED[type].forEach((name, index) => {
      let code = codeOf(name);
      for (let n = 2; used.has(code); n += 1) code = `${codeOf(name)}${n}`;
      used.add(code);
      if (!existing.has(`${type}|${code.toLowerCase()}`)) rows.push({ type, code, name, sort_order: index + 1 });
    });
  }
  for (let start = 0; start < rows.length; start += INSERT_CHUNK) {
    await db.insertInto('lookup_items').values(rows.slice(start, start + INSERT_CHUNK)).execute();
  }
  return rows.length;
}

async function createFunction(spec: FunctionSpec, sortOrder: number): Promise<void> {
  await getDb().transaction().execute(async (tx) => {
    const fn = await tx.insertInto('functions')
      .values({ code: spec.code, name: spec.name, description: spec.description, sort_order: sortOrder })
      .returning('id').executeTakeFirstOrThrow();
    const catalogIds = new Map<string, number>();
    for (const catalog of spec.catalogs) {
      const row = await tx.insertInto('function_catalogs').values({ function_id: fn.id, name: catalog.name }).returning('id').executeTakeFirstOrThrow();
      catalogIds.set(catalog.name, row.id);
      await tx.insertInto('function_catalog_items')
        .values(catalog.items.map((item, index) => ({ catalog_id: row.id, sort_order: index + 1, ...itemOf(item) })))
        .execute();
    }
    for (const [index, field] of spec.fields.entries()) {
      await tx.insertInto('function_fields')
        .values({
          function_id: fn.id,
          key: field.key,
          label: field.label,
          type: field.type,
          required: field.required ? 1 : 0,
          sort_order: index + 1,
          filterable: field.filterable ? 1 : 0,
          show_in_list: index < 4 ? 1 : 0,
          options: JSON.stringify({ ...field.options, ...(field.catalog ? { catalogId: catalogIds.get(field.catalog) } : {}) }),
        })
        .execute();
    }
  });
}

/** Thêm chức năng mặc định còn thiếu (theo mã hoặc tên, kể cả đã xóa); chức năng đã có giữ nguyên mọi chỉnh sửa của ADMIN. */
export async function seedFunctions(): Promise<number> {
  const db = getDb();
  const existing = await db.selectFrom('functions').select(['code', 'name']).execute();
  const codes = new Set(existing.map((f) => f.code));
  const names = new Set(existing.map((f) => f.name));
  let added = 0;
  for (const [index, spec] of DEFAULT_FUNCTIONS.entries()) {
    if (codes.has(spec.code) || names.has(spec.name)) continue;
    await createFunction(spec, index + 1);
    added += 1;
  }
  return added;
}

export interface BaseSeedResult {
  /** Mật khẩu admin vừa tạo; null nếu tài khoản đã tồn tại. */
  adminPassword: string | null;
  lookupsAdded: number;
  functionsAdded: number;
}

/** `seed`: admin, danh mục chung, 9 chức năng mặc định — chạy lại không trùng, không ghi đè chỉnh sửa. */
export async function seedBase(): Promise<BaseSeedResult> {
  const adminPassword = await seedAdmin();
  const lookupsAdded = await seedLookups();
  const functionsAdded = await seedFunctions();
  return { adminPassword, lookupsAdded, functionsAdded };
}
