import { describe, expect, it } from 'vitest';
import { CATALOG_CODE_PATTERN, slugifyCatalogCode } from './catalogCode';

describe('slugifyCatalogCode', () => {
  it.each([
    ['Xếp loại lương', 'XEP_LOAI_LUONG'],
    ['Đơn giá  (VNĐ)', 'DON_GIA_VND'],
    ['  --Bậc lương--  ', 'BAC_LUONG'],
    ['2024 khen thưởng', 'DM_2024_KHEN_THUONG'],
    ['', ''],
    ['!!!', ''],
  ])('%j -> %j', (name, code) => expect(slugifyCatalogCode(name)).toBe(code));

  it('cắt 50 ký tự và không để dấu _ ở cuối; kết quả hợp lệ khớp mẫu mã', () => {
    const code = slugifyCatalogCode('a'.repeat(49) + ' b c');
    expect(code.length).toBeLessThanOrEqual(50);
    expect(code.endsWith('_')).toBe(false);
    expect(CATALOG_CODE_PATTERN.test(code)).toBe(true);
  });
});
