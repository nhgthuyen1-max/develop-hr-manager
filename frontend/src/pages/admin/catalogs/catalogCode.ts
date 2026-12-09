export const CATALOG_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,49}$/;

/**
 * Mã danh mục gợi ý từ tên (khớp `slugifyCatalogCode` của backend): bỏ dấu, `Đ→D`, in hoa,
 * ký tự ngoài A–Z0–9 thành `_`, gộp `_`, cắt `_` hai đầu, bắt đầu bằng số thì thêm `DM_`, tối đa 50 ký tự.
 */
export function slugifyCatalogCode(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (base === '') return '';
  const prefixed = /^[0-9]/.test(base) ? `DM_${base}` : base;
  return prefixed.slice(0, 50).replace(/_+$/g, '');
}
