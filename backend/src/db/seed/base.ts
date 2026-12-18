import { randomInt } from 'node:crypto';
import { getDb } from '../connection';
import { LOOKUP_TYPES } from '../../modules/lookups/types';
import { hashPassword } from '../../modules/auth/password';
import { DEFAULT_FUNCTIONS, FunctionSpec } from './functions';
import { insertFunctionSpec } from './function-insert';
import { applyDefaultReportConfig } from '../../modules/training-reports/defaults';
import { applyPlanningDefaults } from './planning-defaults';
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
      if (!existing.has(`${type}|${code.toLowerCase()}`)) rows.push({ type, code, name, sort_order: type === 'POSITION' && code === 'KHONG' ? 0 : index + 1 });
    });
  }
  for (let start = 0; start < rows.length; start += INSERT_CHUNK) {
    await db.insertInto('lookup_items').values(rows.slice(start, start + INSERT_CHUNK)).execute();
  }
  return rows.length;
}

async function createFunction(spec: FunctionSpec, sortOrder: number): Promise<void> {
  await getDb().transaction().execute((tx) => insertFunctionSpec(tx, spec, sortOrder, 'UNIFIED'));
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

/** Cấu hình báo cáo đào tạo mặc định (Q3, Q7, GA6) theo danh mục vừa seed; ADMIN đã lưu cấu hình thì giữ nguyên. Cần DB đã migrate đến 011. */
export async function seedReportConfig(): Promise<void> {
  await getDb().transaction().execute((tx) => applyDefaultReportConfig(tx));
}

/** `seed`: admin, danh mục chung, 9 chức năng mặc định + mặc định Quy hoạch (2 chức năng, cấp bậc, nguồn tiêu chí) — chạy lại không trùng, không ghi đè chỉnh sửa. */
export async function seedBase(): Promise<BaseSeedResult> {
  const adminPassword = await seedAdmin();
  const lookupsAdded = await seedLookups();
  const functionsAdded = await seedFunctions();
  await getDb().transaction().execute((tx) => applyPlanningDefaults(tx, 'UNIFIED'));
  return { adminPassword, lookupsAdded, functionsAdded };
}
