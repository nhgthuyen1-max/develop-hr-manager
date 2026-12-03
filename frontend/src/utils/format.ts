const numberFormat = new Intl.NumberFormat('vi-VN');

/** 1250000 → "1.250.000". */
export const formatNumber = (value: number): string => numberFormat.format(value);

/** Mã CBVC chuẩn hóa như backend: trim + IN HOA. */
export const normalizeStaffCode = (value: string): string => value.trim().toUpperCase();

/** Kích thước tệp: 1536 → "1,5 KB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${formatNumber(bytes)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)} ${units[unit]}`;
}
