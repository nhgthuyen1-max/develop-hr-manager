/** Lỗi vi phạm UNIQUE của better-sqlite3 (kể cả khi được Kysely chuyển tiếp nguyên bản). */
export function isUniqueViolation(err: unknown): err is Error {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 'SQLITE_CONSTRAINT_UNIQUE' || code === 'SQLITE_CONSTRAINT_PRIMARYKEY';
}

/** True nếu lỗi UNIQUE nhắc tới `target` (vd `employees.staff_code`, tên chỉ mục). */
export function isUniqueViolationOn(err: unknown, target: string): boolean {
  return isUniqueViolation(err) && err.message.includes(target);
}
