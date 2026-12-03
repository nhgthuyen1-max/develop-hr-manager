import { normalize } from '../../lib/normalize';

export const SLUG_MAX_LENGTH = 50;

/** Khóa JSON không được trùng tên đặc biệt của JavaScript hoặc cột cố định của biểu mẫu nhập. */
const RESERVED_KEYS: ReadonlySet<string> = new Set(['constructor', 'prototype', 'staffcode']);

/** Chữ thường, bỏ dấu, ký tự lạ → `_` (vd "Năm tốt nghiệp" → `nam_tot_nghiep`). Rỗng nếu không còn ký tự hợp lệ. */
export function slugify(input: string): string {
  return normalize(input)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/_+$/, '');
}

/** `base`, nếu trùng thì `base_2`, `base_3`… (giữ trong giới hạn độ dài). */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const suffix = `_${n}`;
    const candidate = `${base.slice(0, SLUG_MAX_LENGTH - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export const FUNCTION_CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,49}$/;
export const FIELD_KEY_PATTERN = /^[a-z0-9][a-z0-9_]{0,49}$/;

export const isReservedKey = (key: string): boolean => RESERVED_KEYS.has(key);
