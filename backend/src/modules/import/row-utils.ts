import type { RawCell } from './cells';

/** Chữ cột Excel (1 → A, 27 → AA). */
export function columnLetter(index: number): string {
  let n = index;
  let letters = '';
  while (n > 0) {
    const rest = (n - 1) % 26;
    letters = String.fromCharCode(65 + rest) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** Giá trị thô của ô dạng chuỗi để hiển thị trong thông báo lỗi (null nếu trống). */
export function rawToText(raw: RawCell | undefined): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'object') {
    if (raw.type === 'date') return raw.iso.slice(0, 10);
    if (raw.type === 'formula') return rawToText(raw.result);
    return `#${raw.error}`;
  }
  const text = String(raw).trim();
  return text === '' ? null : text;
}
