/** Bỏ dấu tiếng Việt, hạ chữ thường — dùng cho lọc không dấu (Combobox, tìm kiếm). */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}
