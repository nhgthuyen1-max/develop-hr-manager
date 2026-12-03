/** Chữ thường, bỏ dấu tiếng Việt (kể cả đ/Đ), gộp khoảng trắng. Dùng cho search_text và so khớp. */
export function normalize(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
