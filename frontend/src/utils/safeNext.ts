/** Chỉ chấp nhận đường dẫn nội bộ (bắt đầu bằng một `/`, không `//`, không có scheme). */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(next)) return null;
  return next;
}
