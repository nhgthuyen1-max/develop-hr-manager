const numberFormat = new Intl.NumberFormat('vi-VN');

/** 1250000 → "1.250.000". */
export const formatNumber = (value: number): string => numberFormat.format(value);

/** Mã CBVC chuẩn hóa như backend: trim + IN HOA. */
export const normalizeStaffCode = (value: string): string => value.trim().toUpperCase();
